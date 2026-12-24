// Prove dei dati dimostrativi nell'area dell'investitore: con Ivo (in italiano) e Ingrid (in
// inglese) l'area mostra davvero qualcosa (stime, contratti, ricevuta, foto, aggiornamenti dal
// cantiere, avvisi da leggere) e ognuno vede solo il suo. Le funzioni sono quelle delle pagine
// (src/server/moduli/area.ts), con le policy del database. Le prove nel browser
// (e2e/investitore*.spec.ts) contano su questi dati e scrivono per esteso alcuni id: qui si
// controlla anche che non cambino senza che se ne accorgano.
import type { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { noteStime, numeriPanoramica } from "@/app/area/_parti/calcoli";
import { VOCI_PER_FORMULA } from "@/app/(interno)/investitori/valori";
import type { Utente } from "../contesto";
import { databasePglite, preparaPglite } from "../db/pglite";
import type { Database } from "../db/tipi";
import { contaAvvisiNonLetti, datiArea, documentiArea, schedaArea } from "../moduli/area";
import { preparaDemo } from "./avvio";
import { ID_DEMO } from "./dati";
import { UTENTI_DEMO } from "./utenti";

const CHIAVE = Symbol.for("ragoni.gestionale.database");
type ConDatabase = typeof globalThis & { [CHIAVE]?: Promise<Database> };

let pg: PGlite;
let database: Database;

beforeAll(async () => {
  pg = await preparaPglite();
  await preparaDemo(pg);
  database = databasePglite(pg);
  (globalThis as ConDatabase)[CHIAVE] = Promise.resolve(database);
}, 180_000);

afterAll(async () => {
  delete (globalThis as ConDatabase)[CHIAVE];
  await database.chiudi();
});

/** I numeri scritti in un testo, senza separatori delle migliaia: «87.500 €» e «87,500» danno 87500. */
function numeriNelTesto(testo: string): number[] {
  return [...testo.matchAll(/\d{1,3}(?:[.,\u00a0\u202f]\d{3})+(?!\d)|\d+/g)].map(([n]) => Number(n.replace(/\D/g, "")));
}

/** L'Utente che il gestionale costruirebbe per la persona finta, entrata con la verifica fatta. */
function investitore(chi: "investitore" | "investitrice"): Utente {
  const p = UTENTI_DEMO[chi];
  return {
    id: p.id,
    email: p.email,
    nome: p.nome,
    ruolo: "investitore",
    lingua: p.lingua,
    contattoId: p.contattoId,
    aal: "aal2",
    mfaAttiva: Boolean(p.totp),
    sessioneId: `sessione-${chi}`,
    identita: { tipo: "utente", utenteId: p.id, aal: "aal2", mfaAttiva: Boolean(p.totp), canale: "web" },
    eAdmin: false,
  };
}

const IVO = investitore("investitore");
const INGRID = investitore("investitrice");
const D = ID_DEMO.documenti;
const O = ID_DEMO.operazioni;

describe("dati dimostrativi dell'area dell'investitore", () => {
  it("le prove nel browser trovano le persone e gli id che si aspettano", () => {
    // e2e/investitore.spec.ts entra come Ivo (italiano, senza seconda verifica) e
    // e2e/investitore-telefono.spec.ts come Ingrid (inglese, con la seconda verifica).
    expect(UTENTI_DEMO.investitore).toMatchObject({ lingua: "it", nome: "Ivo Investitore Esempio" });
    expect(UTENTI_DEMO.investitore.totp).toBeFalsy();
    expect(UTENTI_DEMO.investitrice).toMatchObject({ lingua: "en", nome: "Ingrid Investor Example" });
    expect(UTENTI_DEMO.investitrice.totp).toBeTruthy();
    // Gli id che le prove nel browser scrivono per esteso.
    expect(O.asta).toBe("d3000000-0000-4000-8000-000000000001");
    expect(O.frazionamento).toBe("d3000000-0000-4000-8000-000000000002");
    expect(D.contrattoIvo).toBe("dc000000-0000-4000-8000-000000000012");
    expect(D.accordoIngrid).toBe("dc000000-0000-4000-8000-000000000013");
  });

  it("ogni partecipazione ha le stime in vigore di tutte le voci della sua formula", async () => {
    for (const persona of [IVO, INGRID]) {
      const dati = await datiArea(persona);
      expect(dati?.partecipazioni.length, persona.nome).toBeGreaterThan(0);
      for (const p of dati?.partecipazioni ?? []) {
        expect(Object.keys(p.stimeInVigore).sort(), `${persona.nome}, ${p.posizione.formula}`).toEqual(
          [...VOCI_PER_FORMULA[p.posizione.formula]].sort(),
        );
        for (const stima of Object.values(p.stimeInVigore)) expect(stima?.avvio).toBe(false);
      }
    }
  });

  it("la verifica incrociata della panoramica torna: movimenti e contratti dicono lo stesso capitale", async () => {
    for (const persona of [IVO, INGRID]) {
      const dati = await datiArea(persona);
      const numeri = numeriPanoramica(dati?.partecipazioni ?? []);
      expect(numeri.verifica.torna, persona.nome).toBe(true);
      expect(numeri.investitoOggi, persona.nome).toBeGreaterThan(0);
    }
  });

  it("Ivo ha due operazioni e vede i suoi contratti, la ricevuta e i rendiconti, non l'accordo di Ingrid", async () => {
    const dati = await datiArea(IVO);
    expect(Object.keys(dati?.operazioni ?? {}).sort()).toEqual([O.asta, O.frazionamento]);
    const documenti = (await documentiArea(IVO)).map((d) => d.id);
    expect(documenti).toEqual(expect.arrayContaining([D.contrattoIvo, D.mandatoIvo, D.ricevutaIvo]));
    expect(documenti).not.toContain(D.accordoIngrid);
    const gruppi = new Set((await documentiArea(IVO)).map((d) => d.gruppo));
    expect([...gruppi].sort()).toEqual(["contratti", "rendiconti", "ricevute"]);
  });

  it("Ingrid vede il suo accordo e non i documenti personali di Ivo, né l'operazione dove non ha parte", async () => {
    const documenti = (await documentiArea(INGRID)).map((d) => d.id);
    expect(documenti).toContain(D.accordoIngrid);
    for (const altrui of [D.contrattoIvo, D.mandatoIvo, D.ricevutaIvo]) expect(documenti).not.toContain(altrui);
    expect(await schedaArea(INGRID, O.frazionamento)).toBeNull();
    expect(await schedaArea(INGRID, O.asta)).not.toBeNull();
  });

  it("la scheda dell'asta ha le foto prima e durante i lavori e gli aggiornamenti dal cantiere", async () => {
    const scheda = await schedaArea(IVO, O.asta);
    expect(scheda?.foto.map((f) => f.id)).toEqual([D.fotoPrima, D.fotoDurante]);
    const inizio = scheda?.operazione.inizioLavori ?? "";
    expect(inizio).not.toBe("");
    expect((scheda?.foto[0]?.data ?? "") < inizio).toBe(true);
    expect((scheda?.foto[1]?.data ?? "") > inizio).toBe(true);
    expect(scheda?.operazione.aggiornamenti).toHaveLength(3);
    // Le foto del diario restano della squadra: nella scheda ci sono solo quelle dell'operazione.
    expect(scheda?.documenti.every((d) => d.tipo !== "foto")).toBe(true);
  });

  it("entrambi hanno avvisi da leggere: il numero nel menu ha qualcosa da contare", async () => {
    expect(await contaAvvisiNonLetti(IVO)).toBeGreaterThan(1);
    expect(await contaAvvisiNonLetti(INGRID)).toBeGreaterThan(0);
  });

  it("i testi che l'investitore legge non riportano i prezzi attesi interni delle unità", async () => {
    // L'area mostra il prezzo di vendita o quello di listino, mai il prezzo atteso interno (0036).
    // Le note delle stime e gli aggiornamenti dal cantiere però sono testo libero scritto da noi:
    // un prezzo interno ci finirebbe senza che il codice se ne accorga. I dati dimostrativi danno
    // l'esempio, e questa prova lo tiene.
    const unita = await pg.query<{ operazione_id: string; prezzo: number }>(
      "select operazione_id, prezzo_atteso::float8 as prezzo from public.unita where prezzo_atteso is not null",
    );
    let confronti = 0;
    for (const persona of [IVO, INGRID]) {
      const dati = await datiArea(persona);
      const operazioni = Object.values(dati?.operazioni ?? {});
      // Un prezzo atteso uguale a uno che l'area mostra già (vendita o listino) non è un segreto.
      const mostrati = new Set(operazioni.flatMap((o) => o.unita.map((u) => u.prezzo)));
      const sue = new Set(operazioni.map((o) => o.id));
      const attesi = unita.rows.filter((u) => sue.has(u.operazione_id) && !mostrati.has(u.prezzo)).map((u) => u.prezzo);
      const testi = [
        ...(dati?.partecipazioni ?? []).flatMap((p) => [...noteStime(p.stimeInVigore), ...noteStime(p.stimeAvvio)]),
        ...operazioni.flatMap((o) => o.aggiornamenti.map((a) => a.testo)),
      ];
      for (const testo of testi) {
        for (const numero of numeriNelTesto(testo)) expect(attesi, `${persona.nome}: «${testo}»`).not.toContain(numero);
      }
      confronti += attesi.length * testi.length;
    }
    // Non è una prova vuota: Ivo ha le unità del frazionamento e le note delle sue stime.
    expect(confronti).toBeGreaterThan(0);
  });

  it("le voci del diario per gli investitori sono solo del cantiere dell'asta", async () => {
    const r = await pg.query<{ cantiere_id: string; n: number }>(
      "select cantiere_id, count(*)::int as n from public.diario where visibile_investitori group by cantiere_id",
    );
    expect(r.rows).toEqual([{ cantiere_id: ID_DEMO.cantieri.asta, n: 3 }]);
  });
});
