// I parametri iniziali coincidono con quelli del motore dei conti, e il gestionale li ricostruisce
// uguali leggendoli dal database. Il regime «Impresa IVA 4%» non c'era nei parametri della 0011: lo
// aggiunge la 0047 con una versione nuova del gruppo «imposte» (D-074). In fondo si prova quella
// migrazione sui casi che un database vero può avere: parametri già cambiati, regime già scritto.
import { readFile } from "node:fs/promises";
import path from "node:path";
import type { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { PARAMETRI_ESEMPIO, regolaDelRegime, type ParametriImposte } from "@/conti";
import { cartellaSupabase, preparaPglite } from "@/server/db/pglite";
import { come, creaDatabaseDiProva } from "./aiuto";

let pg: PGlite;

beforeAll(async () => {
  pg = await creaDatabaseDiProva();
}, 60_000);

afterAll(async () => {
  await pg.close();
});

function senzaData<T extends { validiDal: string }>(gruppo: T): Omit<T, "validiDal"> {
  const { validiDal: _data, ...resto } = gruppo;
  return resto;
}

async function inVigore(chiave: string) {
  const esito = await come<{ valore: unknown; valido_dal: string; esempio: boolean }>(
    pg,
    "socio",
    `select valore, valido_dal::text as valido_dal, esempio from public.parametri
     where chiave = $1 order by valido_dal desc, creato_il desc limit 1`,
    [chiave],
  );
  expect(esito.errore).toBeNull();
  const riga = esito.righe[0];
  if (!riga) throw new Error(`Manca il gruppo di parametri ${chiave}`);
  return riga;
}

interface VersioneImposte {
  valore: Omit<ParametriImposte, "validiDal">;
  valido_dal: string;
  esempio: boolean;
  nota: string | null;
  dopo_la_prima: boolean;
}

/** Tutte le versioni delle imposte nel database, dalla prima scritta all'ultima. */
async function versioniImposte(db: PGlite): Promise<VersioneImposte[]> {
  const esito = await db.query<VersioneImposte>(
    `select valore, valido_dal::text as valido_dal, esempio, nota,
       creato_il > min(creato_il) over () as dopo_la_prima
     from public.parametri where chiave = 'imposte' order by creato_il`,
  );
  return esito.rows;
}

const DESCRIZIONE_IVA_4 = "IVA 4% sul prezzo, più registro, ipotecaria e catastale fisse";

describe("parametri iniziali", () => {
  it("i gruppi dei conti coincidono con PARAMETRI_ESEMPIO", async () => {
    const attesi: Record<string, { validiDal: string }> = {
      calcolo: PARAMETRI_ESEMPIO.calcolo,
      vendite: PARAMETRI_ESEMPIO.vendite,
      imposte: PARAMETRI_ESEMPIO.imposte,
      max_veloce: PARAMETRI_ESEMPIO.maxVeloce,
      renovation: PARAMETRI_ESEMPIO.renovation,
    };
    for (const [chiave, atteso] of Object.entries(attesi)) {
      const riga = await inVigore(chiave);
      expect(riga.valore, chiave).toEqual(senzaData(atteso));
      expect(riga.valido_dal, chiave).toBe(atteso.validiDal);
    }
  });

  it("«Impresa IVA 4%» arriva con una versione nuova delle imposte: la prima resta com'era (0047)", async () => {
    const versioni = await versioniImposte(pg);
    expect(versioni).toHaveLength(2);
    const [prima, seconda] = versioni;
    if (!prima || !seconda) throw new Error("Mancano le due versioni delle imposte");

    // La prima è quella della 0011: quattro regimi, senza «Impresa IVA 4%».
    const { impresa_iva_4: agevolata, ...altri } = PARAMETRI_ESEMPIO.imposte.regimi;
    expect(prima.valore.regimi).toEqual(altri);
    // La seconda ha tutto della prima, più il regime: è quella in vigore.
    expect(seconda.valore).toEqual({ ...prima.valore, regimi: { ...altri, impresa_iva_4: agevolata } });
    expect(seconda.valido_dal).toBe(prima.valido_dal);
    expect(seconda.esempio).toBe(prima.esempio);
    expect(seconda.dopo_la_prima).toBe(true);
    expect(seconda.nota).toContain("Impresa IVA 4%");
    expect(seconda.nota).toContain("da validare col commercialista");
    const funzione = await come<{ v: unknown }>(pg, "socio", "select public.parametro('imposte') as v");
    expect(funzione.righe[0]?.v).toEqual(seconda.valore);
  });

  it("il regime scritto dalla migrazione è lo stesso che il motore ricava dove manca", async () => {
    const [prima, seconda] = await versioniImposte(pg);
    expect(seconda?.valore.regimi.impresa_iva_4).toEqual(regolaDelRegime(prima?.valore, "impresa_iva_4"));
    expect(seconda?.valore.regimi.impresa_iva_4).toEqual({
      ...prima?.valore.regimi.impresa_iva,
      descrizione: DESCRIZIONE_IVA_4,
      iva: 0.04,
    });
  });

  it("solo le regole di legge non sono di esempio", async () => {
    for (const chiave of ["calcolo", "vendite", "max_veloce", "renovation", "conservazione", "societa"]) {
      expect((await inVigore(chiave)).esempio, chiave).toBe(true);
    }
    for (const chiave of ["imposte", "aste"]) {
      expect((await inVigore(chiave)).esempio, chiave).toBe(false);
    }
  });

  it("parametro() restituisce il gruppo in vigore", async () => {
    const esito = await come<{ v: { ribasso: number; offertaMinima: number } }>(
      pg,
      "socio",
      "select public.parametro('aste') as v",
    );
    expect(esito.righe[0]?.v).toEqual({ offertaMinima: 0.75, ribasso: 0.25 });
  });

  it("investitori, clienti e collaboratori non leggono i parametri", async () => {
    for (const chi of ["investitore", "cliente", "tecnico"] as const) {
      const esito = await come(pg, chi, "select count(*)::int as n from public.parametri");
      expect(esito.righe[0]).toEqual({ n: 0 });
    }
  });
});

// La 0047 su un database che ha già una storia. Si parte dalle migrazioni fino alla 0041 e si
// esegue il file a mano, come farebbe chi migra. Le prove sono in fila sullo stesso database: ognuna
// parte da dove è arrivata la precedente.
describe("la migrazione 0047 e le imposte già nel database", () => {
  let vecchio: PGlite;
  let migrazione: string;

  async function applica(): Promise<void> {
    await vecchio.exec("begin");
    try {
      await vecchio.exec(migrazione);
      await vecchio.exec("commit");
    } catch (errore) {
      await vecchio.exec("rollback").catch(() => {});
      throw errore;
    }
  }

  /** Scrive una versione delle imposte come proprietario, più tarda di tutte quelle che ci sono. */
  async function scrivi(valore: unknown, validoDal: string): Promise<void> {
    await vecchio.query(
      `insert into public.parametri (chiave, valore, valido_dal, esempio, nota, creato_il)
       select 'imposte', $1::jsonb, ${validoDal}, false, 'Versione di prova',
         coalesce(max(creato_il), now()) + interval '1 second'
       from public.parametri where chiave = 'imposte'`,
      [JSON.stringify(valore)],
    );
  }

  async function valoreInVigore(): Promise<Omit<ParametriImposte, "validiDal"> | null> {
    const esito = await vecchio.query<{ v: Omit<ParametriImposte, "validiDal"> | null }>("select public.parametro('imposte') as v");
    return esito.rows[0]?.v ?? null;
  }

  beforeAll(async () => {
    vecchio = await preparaPglite({ fino: "0041" });
    const cartella = path.join(cartellaSupabase(), "migrations");
    migrazione = await readFile(path.join(cartella, "0047_gestionale_ricerca_in_parole_iva_4.sql"), "utf8");
  }, 120_000);

  afterAll(async () => {
    await vecchio.close();
  });

  it("prima della migrazione il regime non c'è; dopo sì, e rifarla non aggiunge niente", async () => {
    expect(await versioniImposte(vecchio)).toHaveLength(1);
    expect((await valoreInVigore())?.regimi).not.toHaveProperty("impresa_iva_4");

    await applica();
    expect(await versioniImposte(vecchio)).toHaveLength(2);
    expect((await valoreInVigore())?.regimi.impresa_iva_4?.iva).toBe(0.04);

    await applica();
    expect(await versioniImposte(vecchio)).toHaveLength(2);
  });

  it("parte dalla versione in vigore oggi, con le sue imposte fisse; quelle future non le tocca", async () => {
    const base = senzaData(PARAMETRI_ESEMPIO.imposte);
    const { impresa_iva_4: _agevolata, ...quattro } = base.regimi;
    // Imposte fisse cambiate a mano dopo i parametri iniziali, e una versione che parte tra un mese.
    const fisse = [
      { nome: "Registro", importo: 310 },
      { nome: "Ipotecaria", importo: 320 },
      { nome: "Catastale", importo: 330 },
    ];
    const cambiata = { ...base, regimi: { ...quattro, impresa_iva: { ...quattro.impresa_iva, fisse } } };
    const futura = { ...base, regimi: { ...quattro, societa: { ...quattro.societa, minimo: 1234 } } };
    await scrivi(cambiata, "current_date");
    await scrivi(futura, "current_date + 30");
    expect(await versioniImposte(vecchio)).toHaveLength(4);

    await applica();
    const versioni = await versioniImposte(vecchio);
    expect(versioni).toHaveLength(5);
    const attesa = {
      ...cambiata,
      regimi: { ...cambiata.regimi, impresa_iva_4: { ...cambiata.regimi.impresa_iva, descrizione: DESCRIZIONE_IVA_4, iva: 0.04 } },
    };
    expect(await valoreInVigore()).toEqual(attesa);
    // Le versioni scritte dalla migrazione si riconoscono dalla nota: quella di prima e questa.
    const dellaMigrazione = versioni.filter((v) => v.nota?.includes("Impresa IVA 4%"));
    expect(dellaMigrazione).toHaveLength(2);
    expect(dellaMigrazione[1]?.valore).toEqual(attesa);
    const date = await vecchio.query<{ oggi: string; tra_un_mese: string }>(
      "select current_date::text as oggi, (current_date + 30)::text as tra_un_mese",
    );
    expect(dellaMigrazione[1]?.valido_dal).toBe(date.rows[0]?.oggi);
    // La versione futura è rimasta l'unica con quella data, e senza il regime.
    const future = versioni.filter((v) => v.valido_dal === date.rows[0]?.tra_un_mese);
    expect(future.map((v) => v.valore)).toEqual([futura]);

    await applica();
    expect(await versioniImposte(vecchio)).toHaveLength(5);
  });

  it("se il regime c'è già, con un'IVA scritta a mano, resta quello", async () => {
    const inVigoreOra = await valoreInVigore();
    if (!inVigoreOra) throw new Error("Mancano le imposte in vigore");
    const aMano = { ...inVigoreOra, regimi: { ...inVigoreOra.regimi, impresa_iva_4: { ...inVigoreOra.regimi.impresa_iva, iva: 0.05 } } };
    await scrivi(aMano, "current_date");
    const prima = await versioniImposte(vecchio);

    await applica();
    expect(await versioniImposte(vecchio)).toEqual(prima);
    expect((await valoreInVigore())?.regimi.impresa_iva_4?.iva).toBe(0.05);
  });

  it("senza «Impresa IVA 10%» da cui partire, o senza imposte in vigore, non scrive e non si ferma", async () => {
    const inVigoreOra = await valoreInVigore();
    if (!inVigoreOra) throw new Error("Mancano le imposte in vigore");
    const { impresa_iva: _ordinaria, impresa_iva_4: _agevolata, ...resto } = inVigoreOra.regimi;
    await scrivi({ ...inVigoreOra, regimi: resto }, "current_date");
    const prima = await versioniImposte(vecchio);
    await applica();
    expect(await versioniImposte(vecchio)).toEqual(prima);

    await vecchio.exec("delete from public.parametri where chiave = 'imposte' and valido_dal <= current_date");
    await applica();
    const rimaste = await versioniImposte(vecchio);
    expect(rimaste).toHaveLength(1);
    expect(rimaste[0]?.valore.regimi).not.toHaveProperty("impresa_iva_4");
  });
});
