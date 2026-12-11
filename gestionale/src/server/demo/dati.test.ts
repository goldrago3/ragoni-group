// Prove dei dati dimostrativi: si caricano su un database nuovo con tutte le migrazioni, una
// volta sola, riempiono ogni modulo, sono palesemente finti e i file hanno l'impronta salvata.
import { createHash } from "node:crypto";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import type { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { preparaPglite } from "../db/pglite";
import { preparaDemo, seminaFileDemo } from "./avvio";
import { fileDemo, ID_DEMO } from "./dati";
import { UTENTI_DEMO } from "./utenti";

let pg: PGlite;

beforeAll(async () => {
  pg = await preparaPglite();
  await preparaDemo(pg);
}, 180_000);

afterAll(async () => {
  await pg.close();
});

async function conta(tabella: string, dove = "true"): Promise<number> {
  // Nomi di tabella scritti qui sotto, mai presi da fuori.
  const r = await pg.query<{ n: number }>(`select count(*)::int as n from public.${tabella} where ${dove}`);
  return r.rows[0]?.n ?? 0;
}

describe("dati dimostrativi", () => {
  it("riempiono ogni modulo", async () => {
    const tabelle = [
      "contatti", "beni", "annunci", "lotti", "esiti_asta", "calcoli", "checklist_voci",
      "operazioni", "operazioni_gate", "unita", "salvadanai", "movimenti", "quadrature",
      "posizioni", "flussi", "cantieri", "computo_voci", "preventivi", "prezziario", "sal",
      "pagamenti", "diario", "attivita", "clienti_renovation", "offerte_renovation", "offerte_righe", "incarichi",
      "incarichi_tranche", "fatture", "fatture_righe", "fatture_interne", "scadenze", "documenti", "beni_riservati",
      "posizioni_note", "flussi_note", "stime_posizioni", "avvisi",
    ];
    for (const tabella of tabelle) {
      expect(await conta(tabella), tabella).toBeGreaterThan(0);
    }
  });

  it("Renovation: l'offerta del cliente del cantiere viene dal listino e l'incarico la fattura in tranche", async () => {
    const { rows: offerte } = await pg.query<{ id: string; stato: string; imponibile: number; voci: string[] }>(
      `select o.id, o.stato, o.imponibile::float8 as imponibile, array_agg(r.servizio order by r.posizione) as voci
       from public.offerte_renovation o join public.offerte_righe r on r.offerta_id = o.id
       where o.cliente_id = $1 group by o.id order by o.data`,
      [ID_DEMO.clientiRenovation.chloe],
    );
    // Prima advisory e pacchetto, poi il project management che li scala: tutte e due accettate.
    expect(offerte.map((o) => [o.id, o.stato, o.voci])).toEqual([
      [ID_DEMO.offerte.chloeAdvisory, "accettata", ["advisory", "pacchetto_preventivi"]],
      [ID_DEMO.offerte.chloe, "accettata", ["project_management"]],
    ]);
    const { rows: incarichi } = await pg.query<{ cantiere_id: string; offerta_id: string; fee_concordata: number; data_firma: string | null; stato: string }>(
      "select cantiere_id, offerta_id, fee_concordata::float8 as fee_concordata, data_firma::text as data_firma, stato from public.incarichi where id = $1",
      [ID_DEMO.incarichi.chloe],
    );
    expect(incarichi[0]).toMatchObject({ cantiere_id: ID_DEMO.cantieri.renovation, offerta_id: ID_DEMO.offerte.chloe, stato: "attivo" });
    expect(incarichi[0]?.data_firma).toBeTruthy();
    // L'incarico fattura tutta l'offerta: fee concordata = imponibile = somma delle tranche.
    expect(incarichi[0]?.fee_concordata).toBe(offerte[1]?.imponibile);
    const { rows: tranche } = await pg.query<{ stato: string; importo: number; fattura: string | null }>(
      `select t.stato, t.importo::float8 as importo, f.stato as fattura
       from public.incarichi_tranche t left join public.fatture f on f.id = t.fattura_id
       where t.incarico_id = $1 order by t.numero`,
      [ID_DEMO.incarichi.chloe],
    );
    expect(tranche.map((t) => [t.stato, t.fattura])).toEqual([
      ["incassata", "pagata"],
      ["fatturata", "consegnata"],
      ["da_fatturare", null],
    ]);
    expect(Math.round(tranche.reduce((s, t) => s + t.importo, 0) * 100) / 100).toBe(incarichi[0]?.fee_concordata);
  });

  it("fatture e scadenze: sulle tre operazioni, con una scaduta, una pagata e una bozza, e la nota interna a parte", async () => {
    const { rows } = await pg.query<{ dove: string; stati: string[]; scadute: number }>(
      `select coalesce(o.id::text, c.id::text) as dove, array_agg(distinct f.stato order by f.stato) as stati,
         count(*) filter (where f.scadenza < current_date and f.stato not in ('bozza', 'pagata', 'annullata'))::int as scadute
       from public.fatture f
       left join public.operazioni o on o.id = f.operazione_id
       left join public.cantieri c on c.id = f.cantiere_id and f.operazione_id is null
       where coalesce(o.id, c.id) is not null group by 1`,
    );
    const di = (dove: string) => rows.find((r) => r.dove === dove);
    expect(di(ID_DEMO.operazioni.asta)?.stati).toEqual(expect.arrayContaining(["pagata", "ricevuta"]));
    expect(di(ID_DEMO.operazioni.asta)?.scadute).toBeGreaterThan(0);
    expect(di(ID_DEMO.operazioni.frazionamento)?.stati).toEqual(expect.arrayContaining(["bozza", "pagata", "ricevuta"]));
    expect(di(ID_DEMO.operazioni.frazionamento)?.scadute).toBeGreaterThan(0);
    expect(di(ID_DEMO.cantieri.renovation)?.stati).toEqual(["consegnata", "pagata"]);
    // Le fatture scadute e da incassare stanno nello scadenzario, con il loro numero.
    const { rows: scadenzario } = await pg.query<{ riferimento_id: string }>(
      "select riferimento_id from public.scadenzario where riferimento = 'fattura'",
    );
    expect(scadenzario.map((r) => r.riferimento_id)).toEqual(
      expect.arrayContaining([ID_DEMO.fatture.impiantiScaduta, ID_DEMO.fatture.provvigioneScaduta, ID_DEMO.fatture.tranche2Chloe]),
    );
    expect(scadenzario.map((r) => r.riferimento_id)).not.toContain(ID_DEMO.fatture.bozzaGestione);
    // La nota interna non è più sulla fattura (0040): sta in fatture_interne.
    const nota = await pg.query<{ note: string }>("select note from public.fatture_interne where id = $1", [ID_DEMO.fatture.impiantiScaduta]);
    expect(nota.rows[0]?.note).toMatch(/SAL 2/);
  });

  it("l'archivio ha documenti per immobile, operazione, cantiere e persona, non solo d'identità", async () => {
    for (const colonna of ["bene_id", "operazione_id", "cantiere_id", "contatto_id"]) {
      expect(await conta("documenti", `${colonna} is not null and tipo <> 'identita'`), colonna).toBeGreaterThan(0);
    }
    const { rows } = await pg.query<{ id: string; cantiere_id: string | null; visibile_collaboratori: boolean }>(
      "select id, cantiere_id, visibile_collaboratori from public.documenti where id = any($1::uuid[]) order by id",
      [[ID_DEMO.documenti.progettoAsta, ID_DEMO.documenti.planimetriaRenovation]],
    );
    expect(rows).toEqual([
      { id: ID_DEMO.documenti.progettoAsta, cantiere_id: ID_DEMO.cantieri.asta, visibile_collaboratori: true },
      { id: ID_DEMO.documenti.planimetriaRenovation, cantiere_id: ID_DEMO.cantieri.renovation, visibile_collaboratori: true },
    ]);
  });

  it("le prove nel browser di Renovation, fatture e archivio trovano gli id che scrivono per esteso", async () => {
    // e2e/archivio.spec.ts, e2e/fatture.spec.ts ed e2e/renovation.spec.ts non possono importare
    // questi dati (tirano dentro il server): se un id cambia, deve fallire qui e non nel browser.
    expect(ID_DEMO.cantieri.asta).toBe("d4000000-0000-4000-8000-000000000001");
    expect(ID_DEMO.documenti.progettoAsta).toBe("dc000000-0000-4000-8000-000000000023");
    expect(ID_DEMO.documenti.planimetriaRenovation).toBe("dc000000-0000-4000-8000-000000000024");
    expect(ID_DEMO.contatti.costruzioni).toBe("d5000000-0000-4000-8000-000000000012");
    expect(ID_DEMO.fatture.impiantiScaduta).toBe("db000000-0000-4000-8000-000000000007");
    expect(ID_DEMO.clientiRenovation.emma).toBe("e0000000-0000-4000-8000-000000000003");
    // Quello che le prove danno per scontato: la fattura nuova va a un'impresa con il codice
    // destinatario, la scaduta è la 45 di Impianti Finti Srl ancora da pagare, Emma è una cliente
    // di Renovation senza offerte e Tito lavora solo sul cantiere dell'asta.
    const impresa = await pg.query<{ nome: string; codice_destinatario: string | null }>(
      "select nome, codice_destinatario from public.contatti where id = $1",
      [ID_DEMO.contatti.costruzioni],
    );
    expect(impresa.rows[0]).toEqual({ nome: "Costruzioni Prova Srl", codice_destinatario: "PROVA12" });
    const scaduta = await pg.query<{ numero: string; nome: string; stato: string; scaduta: boolean }>(
      `select f.numero, k.nome, f.stato, f.scadenza < current_date as scaduta
       from public.fatture f join public.contatti k on k.id = f.controparte_id where f.id = $1`,
      [ID_DEMO.fatture.impiantiScaduta],
    );
    expect(scaduta.rows[0]).toMatchObject({ nome: "Impianti Finti Srl", scaduta: true });
    expect(scaduta.rows[0]?.numero).toMatch(/^45\/\d{4}$/);
    expect(["bozza", "pagata", "annullata"]).not.toContain(scaduta.rows[0]?.stato);
    expect(await conta("offerte_renovation", `cliente_id = '${ID_DEMO.clientiRenovation.emma}'`)).toBe(0);
    const cantieriTito = await pg.query<{ cantiere_id: string }>(
      "select cantiere_id from public.cantieri_assegnazioni where utente_id = $1",
      [UTENTI_DEMO.tecnico.id],
    );
    expect(cantieriTito.rows.map((r) => r.cantiere_id)).toEqual([ID_DEMO.cantieri.asta]);
  });

  it("le tre operazioni di esempio ci sono, con il codice dato dai trigger", async () => {
    const operazioni = await pg.query<{ id: string; codice: string; nome: string }>(
      "select id, codice, nome from public.operazioni where id = any($1::uuid[]) order by codice",
      [[ID_DEMO.operazioni.asta, ID_DEMO.operazioni.frazionamento]],
    );
    expect(operazioni.rows).toHaveLength(2);
    for (const o of operazioni.rows) {
      expect(o.codice).toMatch(/^[A-Z]{2}-\d{3}$/);
      expect(o.nome).toMatch(/ - /);
    }
    const cantiere = await pg.query<{ cliente_id: string | null }>(
      "select cliente_id from public.cantieri where id = $1",
      [ID_DEMO.cantieri.renovation],
    );
    expect(cantiere.rows[0]?.cliente_id).toBeTruthy();
  });

  it("sono palesemente finti: email nel dominio riservato, niente persone vere", async () => {
    const email = await pg.query<{ email: string }>(
      "select email from public.contatti where email is not null union all select email from public.profili",
    );
    expect(email.rows.length).toBeGreaterThan(0);
    for (const { email: indirizzo } of email.rows) {
      expect(indirizzo, indirizzo).toMatch(/@esempio\.test$/);
    }
  });

  it("la cassa quadra: l'ultima quadratura ha differenza zero", async () => {
    const q = await pg.query<{ differenza: string }>(
      "select differenza::text from public.quadrature order by data desc, creato_il desc limit 1",
    );
    expect(Number(q.rows[0]?.differenza)).toBe(0);
  });

  it("si caricano una volta sola: una seconda chiamata non duplica niente", async () => {
    const prima = await conta("movimenti");
    await preparaDemo(pg);
    expect(await conta("movimenti")).toBe(prima);
  });

  it("i file dei documenti hanno l'impronta salvata nella scheda", async () => {
    const file = await fileDemo();
    expect(file.length).toBeGreaterThan(0);
    const righe = await pg.query<{ percorso: string; impronta: string }>(
      "select percorso, impronta from public.documenti",
    );
    const impronte = new Map(righe.rows.map((r) => [r.percorso, r.impronta]));
    for (const f of file) {
      const attesa = impronte.get(f.percorso);
      expect(attesa, f.percorso).toBeDefined();
      expect(createHash("sha256").update(f.contenuto).digest("hex"), f.percorso).toBe(attesa);
    }
    // Uguali byte per byte a ogni chiamata.
    const ancora = await fileDemo();
    expect(ancora.map((f) => createHash("sha256").update(f.contenuto).digest("hex"))).toEqual(
      file.map((f) => createHash("sha256").update(f.contenuto).digest("hex")),
    );
  });

  it("i file finiscono nell'archivio locale, una volta sola e senza sovrascrivere", async () => {
    const cartella = await mkdtemp(path.join(tmpdir(), "demo-archivio-"));
    vi.stubEnv("GESTIONALE_DEMO_CARTELLA", cartella);
    try {
      await seminaFileDemo();
      // La seconda volta trova i file e non li tocca.
      await seminaFileDemo();
      for (const f of await fileDemo()) {
        const scritto = await readFile(path.join(cartella, "archivio", f.percorso));
        expect(createHash("sha256").update(scritto).digest("hex"), f.percorso).toBe(
          createHash("sha256").update(f.contenuto).digest("hex"),
        );
      }
    } finally {
      vi.unstubAllEnvs();
      await rm(cartella, { recursive: true, force: true });
    }
  });
});
