// I parametri iniziali (migrazione 0011) coincidono con quelli del motore dei conti, e il
// gestionale li ricostruisce uguali leggendoli dal database. Una sola differenza, voluta: il regime
// «Impresa IVA 4%» è arrivato dopo la migrazione, e dove manca lo ricava il motore.
import type { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { completaParametriImposte, PARAMETRI_ESEMPIO, type ParametriImposte } from "@/conti";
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
      // Le imposte si confrontano completate dal motore, come le legge il gestionale (vedi sotto).
      const valore = chiave === "imposte" ? completaParametriImposte(riga.valore as ParametriImposte) : riga.valore;
      expect(valore, chiave).toEqual(senzaData(atteso));
      expect(riga.valido_dal, chiave).toBe(atteso.validiDal);
    }
  });

  it("alle imposte del database manca solo «Impresa IVA 4%», che il motore ricava da «Impresa IVA 10%»", async () => {
    const riga = await inVigore("imposte");
    const salvati = (riga.valore as ParametriImposte).regimi;
    const { impresa_iva_4: agevolata, ...altri } = PARAMETRI_ESEMPIO.imposte.regimi;
    expect(salvati).toEqual(altri);
    expect(agevolata).toEqual({ ...salvati.impresa_iva, descrizione: "IVA 4% sul prezzo, più registro, ipotecaria e catastale fisse", iva: 0.04 });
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
