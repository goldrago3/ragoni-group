// Prove delle Operazioni (src/server/moduli/operazioni.ts) sul database di prova, con le policy
// RLS vere: costanti contro vincoli del database; chi vede le operazioni (interni sì, investitori
// solo dalla loro area, collaboratori no); nuova operazione con i cinque gate, abbandono ed
// eliminazione; passaggi di stato con i loro requisiti; gate; cronoprogramma e unità; libro cassa;
// prospetto di ripartizione salvato coerente col motore dei conti e le regole della migrazione 0016
// (una sola versione approvata, solo a operazione chiusa, immutabile, annullata solo dall'admin).
// Le prove di uno stesso gruppo vanno in ordine: lo scenario si costruisce passo dopo passo.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { PGlite } from "@electric-sql/pglite";
import { ripartisciOperazione, type InputRipartizione, type RisultatoRipartizione } from "@/conti";
import {
  GATE,
  leggiProspetto,
  stessaRipartizione,
  STATI_ATTIVITA,
  STATI_GATE,
  STATI_OPERAZIONE,
  STATI_UNITA,
  STRUTTURE,
  TIPI_OPERAZIONE,
  totaliVendite,
} from "@/app/(interno)/operazioni/valori";
import {
  aggiornaGate,
  annullaApprovazione,
  approvaRipartizione,
  attivitaDaId,
  attivitaOperazione,
  beniPerNuovaOperazione,
  cambiaStatoOperazione,
  cassaOperazione,
  creaOperazione,
  eliminaAttivita,
  eliminaOperazione,
  eliminaRipartizione,
  elencoPerStato,
  gateOperazione,
  operazioneDaId,
  ripartizioniSalvate,
  salvaAttivita,
  salvaRipartizione,
  salvaUnita,
  tabellone,
  testataOperazione,
  unitaOperazione,
} from "@/server/moduli/operazioni";
import { BENI, CONTATTI, OPERAZIONI, POSIZIONI, UTENTI, come, comeEConferma } from "../aiuto";
import { chiudiModuli, preparaModuli, utenteDiProva, valoriAmmessi } from "./aiuto-moduli";

let pg: PGlite;
const OGGI = new Date().toISOString().slice(0, 10);
const ADESSO = () => new Date().toISOString();

const socio = () => utenteDiProva("socio");
const admin = () => utenteDiProva("admin");
const tecnico = () => utenteDiProva("tecnico");
const investitore = () => utenteDiProva("investitore");

const O1 = OPERAZIONI.o1;
const O2 = OPERAZIONI.o2;

beforeAll(async () => {
  ({ pg } = await preparaModuli());
});

afterAll(async () => {
  await chiudiModuli();
});

/** Una riga di ripartizioni letta dal database, come la vede l'amministratore. */
async function versione(operazione: string, numero: number) {
  const { righe, errore } = await come<{
    id: string;
    stato: string;
    prospetto: { input: InputRipartizione; risultato: RisultatoRipartizione; cassa: { daRipartire: number } };
    ricavi: number;
    costi: number;
    utile: number;
    creato_da: string | null;
    approvata_da: string | null;
    approvata_il: string | null;
  }>(
    pg,
    "admin",
    `select id, stato, prospetto, ricavi::float8 as ricavi, costi::float8 as costi, utile::float8 as utile, creato_da, approvata_da, approvata_il::text
     from public.ripartizioni where operazione_id = $1 and versione = $2`,
    [operazione, numero],
  );
  expect(errore).toBeNull();
  const riga = righe[0];
  if (!riga) throw new Error(`Versione ${numero} non trovata`);
  return riga;
}

describe("le costanti del codice sono i vincoli del database", () => {
  it("stati, strutture, tipi, gate, unità e attività", async () => {
    expect(await valoriAmmessi(pg, "operazioni", "stato")).toEqual([...STATI_OPERAZIONE].sort());
    expect(await valoriAmmessi(pg, "operazioni", "struttura")).toEqual([...STRUTTURE].sort());
    expect(await valoriAmmessi(pg, "operazioni", "tipo")).toEqual([...TIPI_OPERAZIONE].sort());
    expect(await valoriAmmessi(pg, "operazioni_gate", "gate")).toEqual([...GATE].sort());
    expect(await valoriAmmessi(pg, "operazioni_gate", "stato")).toEqual([...STATI_GATE].sort());
    expect(await valoriAmmessi(pg, "unita", "stato")).toEqual([...STATI_UNITA].sort());
    expect(await valoriAmmessi(pg, "attivita", "stato")).toEqual([...STATI_ATTIVITA].sort());
  });
});

describe("chi vede le operazioni", () => {
  it("amministratore e soci (con la seconda verifica) vedono tabellone e scheda", async () => {
    for (const utente of [socio(), admin()]) {
      const t = await tabellone(utente, {}, OGGI);
      expect(t.carte.map((c) => c.id).sort()).toEqual([O1, O2].sort());
      expect(t.conteggi).toMatchObject({ in_lavori: 1, acquistata: 1, chiusa: 0 });
    }
    const scheda = await testataOperazione(socio(), O1);
    expect(scheda).toMatchObject({ id: O1, beneId: BENI.operazione, stato: "in_lavori", tipo: "frazionamento", prezzoAcquisto: 200000 });
    expect(scheda?.conteggi).toMatchObject({ unita: 2, attivita: 1, posizioni: 2, ripartizioni: 1 });
    expect(scheda?.salvadanaioId).not.toBeNull();
    const o2 = await testataOperazione(socio(), O2);
    expect(o2?.bene.lottoId).not.toBeNull();
  });

  it("la ricerca trova per codice e per parole; l'elenco per stato va a pagine", async () => {
    const scheda = await testataOperazione(socio(), O1);
    const perCodice = await tabellone(socio(), { ricerca: scheda?.codice ?? "" }, OGGI);
    expect(perCodice.carte.map((c) => c.id)).toEqual([O1]);
    const perParole = await tabellone(socio(), { ricerca: "borgo finto" }, OGGI);
    expect(perParole.carte.map((c) => c.id)).toEqual([O1]);
    const elenco = await elencoPerStato(socio(), "in_lavori", {}, { chiave: "codice", verso: "asc" }, 1, OGGI);
    expect(elenco).toMatchObject({ totale: 1 });
    expect(elenco.righe[0]).toMatchObject({ id: O1, unita: 2, unitaVendute: 0, gateChiusi: 0 });
  });

  it("senza seconda verifica, o con il profilo disattivato, non si vede niente", async () => {
    for (const utente of [utenteDiProva("socio", { aal: "aal1" }), utenteDiProva("disattivato")]) {
      expect((await tabellone(utente, {}, OGGI)).carte).toEqual([]);
      expect(await testataOperazione(utente, O1)).toBeNull();
    }
  });

  it("collaboratori e clienti non vedono le operazioni, né dal gestionale né dal database", async () => {
    for (const chi of ["tecnico", "direttore", "impresa", "cliente"] as const) {
      const utente = utenteDiProva(chi);
      expect((await tabellone(utente, {}, OGGI)).carte).toEqual([]);
      expect(await testataOperazione(utente, O1)).toBeNull();
      expect(await gateOperazione(utente, O1)).toEqual([]);
      expect(await cassaOperazione(utente, O1)).toBeNull();
      expect(await ripartizioniSalvate(utente, O1)).toEqual([]);
      for (const tabella of ["operazioni", "operazioni_gate", "unita", "ripartizioni"]) {
        const { righe, errore } = await come(pg, chi, `select id from public.${tabella}`);
        expect(errore).toBeNull();
        expect(righe, `${chi} su ${tabella}`).toEqual([]);
      }
    }
  });

  it("gli investitori vedono le loro operazioni solo dalla loro area, non qui", async () => {
    expect(await testataOperazione(investitore(), O1)).toBeNull();
    expect((await tabellone(investitore(), {}, OGGI)).carte).toEqual([]);
    expect(await cassaOperazione(investitore(), O1)).toBeNull();
    for (const tabella of ["operazioni", "operazioni_gate", "unita", "ripartizioni"]) {
      const { righe, errore } = await come(pg, "investitore", `select id from public.${tabella}`);
      expect(errore).toBeNull();
      expect(righe, `investitore su ${tabella}`).toEqual([]);
    }
    const { righe } = await come<{ operazione_id: string }>(pg, "investitore", "select operazione_id from public.area_mie_operazioni()");
    expect(righe.map((r) => r.operazione_id)).toEqual([O1]);
  });

  it("chi non è interno non scrive: né nuove operazioni, né passaggi, né prospetti", async () => {
    for (const utente of [tecnico(), investitore(), utenteDiProva("socio", { aal: "aal1" })]) {
      await expect(creaOperazione(utente, { beneId: BENI.mercato, struttura: "acquisto" })).rejects.toThrow();
      await expect(cambiaStatoOperazione(utente, O2, "in_lavori", {}, OGGI)).rejects.toMatchObject({ codice: "non_trovato" });
      await expect(aggiornaGate(utente, O2, "conformita", { stato: "chiuso" })).rejects.toMatchObject({ codice: "non_trovato" });
      await expect(salvaRipartizione(utente, O1, null, ADESSO())).rejects.toMatchObject({ codice: "non_trovato" });
    }
    expect((await testataOperazione(socio(), O2))?.stato).toBe("acquistata");
  });
});

describe("nuova operazione, abbandono ed eliminazione", () => {
  let nuova = "";

  it("i beni da cui aprire: senza operazione e non dei clienti", async () => {
    const beni = (await beniPerNuovaOperazione(socio())).map((b) => b.id);
    expect(beni).toEqual(expect.arrayContaining([BENI.mercato, BENI.asta]));
    expect(beni).not.toContain(BENI.operazione);
    expect(beni).not.toContain(BENI.clienteA);
  });

  it("nasce «Da offrire» con codice e nome del bene e i cinque gate aperti", async () => {
    const creata = await creaOperazione(socio(), { beneId: BENI.mercato, struttura: "acquisto", tipo: "frazionamento", durataPrevistaMesi: 18 });
    nuova = creata.id;
    expect(creata.codice).toMatch(/\S/);
    expect(creata.nome).toMatch(/Città Esempio/);
    const op = await operazioneDaId(socio(), nuova);
    expect(op).toMatchObject({ stato: "da_offrire", struttura: "acquisto", tipo: "frazionamento", durataPrevistaMesi: 18, beneId: BENI.mercato });
    const gate = await gateOperazione(socio(), nuova);
    expect(gate.map((g) => g.gate)).toEqual([...GATE]);
    expect(gate.every((g) => g.stato === "aperto" && g.chiusoDa === null)).toBe(true);
  });

  it("un'operazione per immobile; gli immobili dei clienti non diventano operazioni", async () => {
    await expect(creaOperazione(socio(), { beneId: BENI.mercato, struttura: "acquisto" })).rejects.toMatchObject({
      codice: "regola",
      message: expect.stringMatching(/ha già la sua operazione/),
    });
    await expect(creaOperazione(socio(), { beneId: BENI.clienteA, struttura: "acquisto" })).rejects.toMatchObject({ codice: "regola" });
  });

  it("si abbandona con un motivo, che resta nelle note; poi si riprende", async () => {
    await expect(cambiaStatoOperazione(socio(), nuova, "abbandonata", {}, OGGI)).rejects.toMatchObject({ codice: "regola" });
    await cambiaStatoOperazione(socio(), nuova, "abbandonata", { motivo: "Prezzo troppo alto, prova" }, OGGI);
    const abbandonata = await operazioneDaId(socio(), nuova);
    expect(abbandonata?.stato).toBe("abbandonata");
    expect(abbandonata?.note).toMatch(/^Abbandonata il \d{2}\/\d{2}\/\d{4}: Prezzo troppo alto, prova$/);
    const esito = await cambiaStatoOperazione(socio(), nuova, "da_offrire", {}, OGGI);
    expect(esito).toMatchObject({ da: "abbandonata", verso: "da_offrire" });
  });

  it("si elimina solo un'operazione senza storia; con lei se ne vanno i gate", async () => {
    await expect(eliminaOperazione(socio(), O1)).rejects.toMatchObject({ codice: "regola", message: expect.stringMatching(/Si elimina solo/) });
    await eliminaOperazione(socio(), nuova);
    expect(await testataOperazione(socio(), nuova)).toBeNull();
    const { righe } = await come<{ n: number }>(pg, "admin", "select count(*)::int as n from public.operazioni_gate where operazione_id = $1", [nuova]);
    expect(righe[0]?.n).toBe(0);
  });
});

describe("passaggi di stato, da «Da offrire» a «Chiusa»", () => {
  let id = "";

  beforeAll(async () => {
    ({ id } = await creaOperazione(socio(), { beneId: BENI.asta, struttura: "acquisto", tipo: "ristrutturazione" }));
  });

  it("non si salta: da «Da offrire» non si compra", async () => {
    await expect(cambiaStatoOperazione(socio(), id, "acquistata", {}, OGGI)).rejects.toMatchObject({
      codice: "regola",
      message: expect.stringMatching(/non si passa/),
    });
  });

  it("l'offerta vuole data e importo", async () => {
    await expect(cambiaStatoOperazione(socio(), id, "offerta_fatta", {}, OGGI)).rejects.toMatchObject({
      codice: "regola",
      message: expect.stringMatching(/data dell'offerta/),
    });
    const esito = await cambiaStatoOperazione(socio(), id, "offerta_fatta", { dataOfferta: OGGI, importoOfferta: 100000 }, OGGI);
    expect(esito).toMatchObject({ da: "da_offrire", verso: "offerta_fatta" });
    expect(await operazioneDaId(socio(), id)).toMatchObject({ dataOfferta: OGGI, importoOfferta: 100000 });
  });

  it("accettata: con l'acquisto non si vende il preliminare", async () => {
    await cambiaStatoOperazione(socio(), id, "accettata", { dataPreliminare: OGGI }, OGGI);
    expect((await operazioneDaId(socio(), id))?.dataPreliminare).toBe(OGGI);
    await expect(cambiaStatoOperazione(socio(), id, "in_vendita", {}, OGGI)).rejects.toMatchObject({
      message: expect.stringMatching(/cessione del preliminare/),
    });
  });

  it("si compra solo con i cinque gate chiusi: una condizione sospensiva va sciolta prima", async () => {
    const rogito = { dataAcquisto: OGGI, prezzoAcquisto: 95000 };
    await expect(cambiaStatoOperazione(socio(), id, "acquistata", rogito, OGGI)).rejects.toMatchObject({
      codice: "regola",
      message: expect.stringMatching(/gate devono essere tutti chiusi/),
    });
    await expect(aggiornaGate(socio(), id, "occupazione", { stato: "condizione_sospensiva" })).rejects.toMatchObject({ codice: "regola" });
    await aggiornaGate(socio(), id, "occupazione", { stato: "condizione_sospensiva", note: "Liberazione entro il rogito (prova)" });
    for (const gate of GATE.filter((g) => g !== "occupazione")) await aggiornaGate(socio(), id, gate, { stato: "chiuso" });
    await expect(cambiaStatoOperazione(socio(), id, "acquistata", rogito, OGGI)).rejects.toMatchObject({ message: expect.stringMatching(/Occupazione/) });
    await aggiornaGate(socio(), id, "occupazione", { stato: "chiuso", note: "Immobile libero (prova)" });
    await cambiaStatoOperazione(socio(), id, "acquistata", rogito, OGGI);
    expect(await operazioneDaId(socio(), id)).toMatchObject({ stato: "acquistata", dataAcquisto: OGGI, prezzoAcquisto: 95000 });
  });

  it("dopo l'acquisto non si abbandona: si va avanti fino a chiudere, con la data di chiusura", async () => {
    await expect(cambiaStatoOperazione(socio(), id, "abbandonata", { motivo: "prova" }, OGGI)).rejects.toMatchObject({
      message: expect.stringMatching(/non si abbandona/),
    });
    await cambiaStatoOperazione(socio(), id, "in_lavori", {}, OGGI);
    await cambiaStatoOperazione(socio(), id, "in_vendita", {}, OGGI);
    await cambiaStatoOperazione(socio(), id, "chiusa", {}, OGGI);
    expect(await operazioneDaId(socio(), id)).toMatchObject({ stato: "chiusa", dataChiusura: OGGI });
  });

  it("riaperta, la data di chiusura si toglie", async () => {
    await cambiaStatoOperazione(socio(), id, "in_vendita", {}, OGGI);
    expect(await operazioneDaId(socio(), id)).toMatchObject({ stato: "in_vendita", dataChiusura: null });
  });
});

describe("gate", () => {
  it("chi lo chiude e quando lo scrive il database; riaperto, si cancella", async () => {
    await aggiornaGate(socio(), O2, "conformita", { stato: "chiuso", note: "Conforme, verificato in prova", responsabileId: CONTATTI.tecnico });
    const chiuso = (await gateOperazione(socio(), O2)).find((g) => g.gate === "conformita");
    expect(chiuso).toMatchObject({ stato: "chiuso", chiusoDa: "Socio Esempio", responsabileId: CONTATTI.tecnico, note: "Conforme, verificato in prova" });
    expect(chiuso?.chiusoIl).toMatch(/^\d{4}-\d{2}-\d{2}T/);
    await aggiornaGate(socio(), O2, "conformita", { stato: "aperto" });
    const riaperto = (await gateOperazione(socio(), O2)).find((g) => g.gate === "conformita");
    expect(riaperto).toMatchObject({ stato: "aperto", chiusoDa: null, chiusoIl: null, responsabileId: null });
  });

  it("i gate nascono con l'operazione: non si creano né si cancellano a mano", async () => {
    const inserimento = await come(pg, "socio", "insert into public.operazioni_gate (operazione_id, gate) values ($1, 'conformita')", [O2]);
    expect(inserimento.codice).toBe("42501");
    const cancellazione = await come(pg, "socio", "delete from public.operazioni_gate where operazione_id = $1", [O2]);
    expect(cancellazione.codice).toBe("42501");
  });
});

describe("cronoprogramma e vendite", () => {
  it("un'attività fatta è al 100% e non si vede dal cliente; la fine non viene prima dell'inizio", async () => {
    expect((await attivitaOperazione(socio(), O1)).map((a) => a.titolo)).toContain("Pratica di frazionamento");
    const { id } = await salvaAttivita(socio(), O1, undefined, { titolo: "Rilievo di prova", stato: "fatta", completamento: 40, inizio: OGGI, fine: OGGI });
    expect(await attivitaDaId(socio(), O1, id)).toMatchObject({ titolo: "Rilievo di prova", stato: "fatta", completamento: 100 });
    const { righe } = await come<{ visibile_cliente: boolean }>(pg, "admin", "select visibile_cliente from public.attivita where id = $1", [id]);
    expect(righe[0]?.visibile_cliente).toBe(false);
    await expect(salvaAttivita(socio(), O1, id, { titolo: "Rilievo di prova", stato: "in_corso", inizio: OGGI, fine: "2000-01-01" })).rejects.toMatchObject({
      codice: "regola",
    });
    await expect(eliminaAttivita(tecnico(), O1, id)).rejects.toMatchObject({ codice: "non_trovato" });
    await eliminaAttivita(socio(), O1, id);
    expect(await attivitaDaId(socio(), O1, id)).toBeNull();
  });

  it("unità: nomi unici nell'operazione, il rogito vuole il prezzo; i totali contro il previsto", async () => {
    const prima = await unitaOperazione(socio(), O1);
    expect(prima.map((u) => u.nome)).toEqual(["Unità A", "Unità B"]);
    expect(totaliVendite(prima)).toMatchObject({ previsto: 340000, realizzato: null, vendute: 0 });
    await expect(salvaUnita(socio(), O1, undefined, { nome: "Unità A", stato: "progetto" })).rejects.toMatchObject({
      codice: "doppione",
      message: expect.stringMatching(/già un'unità «Unità A»/),
    });
    const a = prima[0];
    if (!a) throw new Error("Unità A mancante");
    await expect(salvaUnita(socio(), O1, a.id, { nome: "Unità A", stato: "venduta", prezzoAtteso: 160000 })).rejects.toMatchObject({ codice: "regola" });
    await salvaUnita(socio(), O1, a.id, {
      nome: "Unità A",
      mq: 70,
      prezzoAtteso: 160000,
      stato: "venduta",
      prezzoVendita: 165000,
      dataPreliminare: OGGI,
      dataRogito: OGGI,
      acquirenteId: CONTATTI.cliente,
    });
    const dopo = await unitaOperazione(socio(), O1);
    expect(dopo[0]).toMatchObject({ stato: "venduta", prezzoVendita: 165000, acquirente: expect.any(String) });
    expect(totaliVendite(dopo)).toMatchObject({ vendute: 1, realizzato: 165000, previstoVendute: 160000, scostamento: 5000 });
  });
});

describe("libro cassa dell'operazione", () => {
  it("saldo, speso, budget residuo e margine dal motore; le spese di tasca sono prestiti", async () => {
    const cassa = await cassaOperazione(socio(), O1);
    expect(cassa?.salvadanaio?.budget).toBe(290000);
    // Dentro: 80.000 dal socio e 60.000 dall'investitore; fuori: 50.000 di acquisto. Di tasca: 1.000.
    expect(cassa?.stato).toMatchObject({ saldo: 90000, speso: 51000, incassato: 0, bloccato: 0, disponibile: 90000, budgetResiduo: 239000, margine: -149000 });
    expect(cassa?.prestitiDiTasca).toEqual([{ contattoId: CONTATTI.socio, nome: expect.any(String), importo: 1000 }]);
    expect(cassa?.senzaPosizione).toEqual([]);
    expect(cassa?.libro).toEqual({ saldo: 90000, bloccato: 0, disponibile: 90000, speso: 51000, incassato: 0 });
    expect(cassa?.movimenti.map((m) => m.verso)).toEqual(["uscita", "uscita", "entrata", "entrata"]);
    expect(cassa?.movimenti.find((m) => m.fuoriBanca)).toMatchObject({ importo: 1000, personaId: CONTATTI.socio, effettoBanca: 0 });
  });
});

describe("prospetto di ripartizione", () => {
  let v2 = "";

  it("si salva con l'operazione in vendita o chiusa", async () => {
    await expect(salvaRipartizione(socio(), O1, null, ADESSO())).rejects.toMatchObject({
      codice: "regola",
      message: expect.stringMatching(/in vendita o chiusa/),
    });
    await cambiaStatoOperazione(socio(), O1, "in_vendita", {}, OGGI);
    const esito = await salvaRipartizione(socio(), O1, null, ADESSO());
    expect(esito.versione).toBe(2);
  });

  it("la versione salvata è quella del motore dei conti, rifatta sui suoi stessi dati", async () => {
    const riga = await versione(O1, 2);
    v2 = riga.id;
    expect(riga).toMatchObject({ stato: "bozza", ricavi: 0, costi: 51000, utile: -51000, creato_da: UTENTI.socio, approvata_da: null, approvata_il: null });
    const { input, risultato } = riga.prospetto;
    expect(input.cassaFinale).toBe(90000);
    expect(input.partecipanti.map((p) => p.id).sort()).toEqual([POSIZIONI.investitoreO1, POSIZIONI.socioO1, `tasca:${CONTATTI.socio}`].sort());
    const rifatto = ripartisciOperazione(input);
    expect(rifatto).toEqual(risultato);
    expect(stessaRipartizione(rifatto, risultato)).toBe(true);
    expect(leggiProspetto(riga.prospetto).coerente).toBe(true);
    // La cassa (90.000) non copre i capitali (140.000): prima la spesa di tasca, poi pro quota.
    expect(risultato.righe.find((r) => r.id === `tasca:${CONTATTI.socio}`)).toMatchObject({ capitaleRestituito: 1000, totale: 1000 });
    expect(Math.round(risultato.righe.reduce((t, r) => t + r.totale, 0) * 100) / 100).toBe(90000);
    expect(risultato.perditaTotale).toBe(51000);
    expect(risultato.controlli.map((c) => c.codice)).toContain("cassa_insufficiente");
  });

  it("con la cassa scritta a mano c'è la rettifica, e l'utile si divide per quote", async () => {
    const { versione: numero } = await salvaRipartizione(socio(), O1, 200000, ADESSO());
    expect(numero).toBe(3);
    const riga = await versione(O1, 3);
    expect(riga.prospetto.cassa.daRipartire).toBe(200000);
    const { risultato } = riga.prospetto;
    expect(risultato.utile).toBe(59000);
    expect(risultato.righe.find((r) => r.id === POSIZIONI.socioO1)).toMatchObject({ capitaleRestituito: 80000, quotaUtile: 29500, totale: 109500 });
    expect(risultato.righe.find((r) => r.id === POSIZIONI.investitoreO1)).toMatchObject({ capitaleRestituito: 60000, quotaUtile: 29500, totale: 89500 });
    await eliminaRipartizione(socio(), O1, riga.id);
  });

  it("si approva solo a operazione chiusa; chi approva e quando li scrive il database", async () => {
    await expect(approvaRipartizione(socio(), O1, v2)).rejects.toMatchObject({ codice: "regola", message: expect.stringMatching(/operazione chiusa/) });
    await cambiaStatoOperazione(socio(), O1, "chiusa", {}, OGGI);
    expect(await approvaRipartizione(socio(), O1, v2)).toMatchObject({ versione: 2 });
    const riga = await versione(O1, 2);
    expect(riga).toMatchObject({ stato: "approvata", approvata_da: UTENTI.socio });
    expect(riga.approvata_il).not.toBeNull();
    expect((await testataOperazione(socio(), O1))?.versioneApprovata).toBe(2);
  });

  it("una sola versione approvata; quella approvata non si elimina e l'operazione non si riapre", async () => {
    const v1 = await versione(O1, 1);
    await expect(approvaRipartizione(socio(), O1, v1.id)).rejects.toMatchObject({ message: expect.stringMatching(/versione 2 approvata/) });
    await expect(eliminaRipartizione(socio(), O1, v2)).rejects.toMatchObject({ codice: "regola" });
    await expect(cambiaStatoOperazione(socio(), O1, "in_vendita", {}, OGGI)).rejects.toMatchObject({ message: expect.stringMatching(/approvato/) });
  });

  it("anche scrivendo direttamente nel database (migrazione 0016)", async () => {
    const modifica = await come(pg, "socio", "update public.ripartizioni set utile = 1 where id = $1", [v2]);
    expect(modifica.errore).toMatch(/non cambia/);
    const annullaDaSocio = await come(pg, "socio", "update public.ripartizioni set stato = 'bozza' where id = $1", [v2]);
    expect(annullaDaSocio.codice).toBe("42501");
    const cancella = await come(pg, "admin", "delete from public.ripartizioni where id = $1", [v2]);
    expect(cancella.errore).toMatch(/non si elimina/);
    const seconda = await come(pg, "admin", "update public.ripartizioni set stato = 'approvata' where operazione_id = $1 and versione = 1", [O1]);
    expect(seconda.codice).toBe("23505");
    const nonChiusa = await come(
      pg,
      "admin",
      "insert into public.ripartizioni (operazione_id, versione, prospetto, ricavi, costi, utile, stato) values ($1, 1, '{}'::jsonb, 0, 0, 0, 'approvata')",
      [O2],
    );
    expect(nonChiusa.errore).toMatch(/operazione chiusa/);
    const finta = await come(pg, "admin", "update public.ripartizioni set approvata_da = $2, approvata_il = now() where id = $1 returning approvata_il", [
      (await versione(O1, 1)).id,
      UTENTI.admin,
    ]);
    expect(finta.errore).toBeNull();
    expect(finta.righe).toEqual([{ approvata_il: null }]);
  });

  it("l'approvazione la annulla solo l'amministratore; poi la bozza si elimina", async () => {
    await expect(annullaApprovazione(socio(), O1, v2)).rejects.toMatchObject({ codice: "permesso" });
    expect(await annullaApprovazione(admin(), O1, v2)).toMatchObject({ versione: 2 });
    expect(await versione(O1, 2)).toMatchObject({ stato: "bozza", approvata_da: null, approvata_il: null });
    await eliminaRipartizione(socio(), O1, v2);
    expect((await ripartizioniSalvate(socio(), O1)).map((v) => v.versione)).toEqual([1]);
    await cambiaStatoOperazione(socio(), O1, "in_vendita", {}, OGGI);
  });

  it("eliminando l'operazione se ne va anche il prospetto approvato (cascata)", async () => {
    const bene = "20000000-0000-4000-8000-0000000000f1";
    const operazione = "30000000-0000-4000-8000-0000000000f1";
    await comeEConferma(pg, "servizio", "insert into public.beni (id, canale, comune, via, civico) values ($1, 'mercato', 'Paese Finto', 'Via Prova', '9')", [bene]);
    await comeEConferma(pg, "servizio", "insert into public.operazioni (id, bene_id, stato) values ($1, $2, 'chiusa')", [operazione, bene]);
    await comeEConferma(
      pg,
      "servizio",
      "insert into public.ripartizioni (operazione_id, versione, prospetto, ricavi, costi, utile, stato) values ($1, 1, '{}'::jsonb, 0, 0, 0, 'approvata')",
      [operazione],
    );
    const cancella = await come(pg, "admin", "delete from public.operazioni where id = $1", [operazione]);
    expect(cancella.errore).toBeNull();
    expect(cancella.toccate).toBe(1);
  });
});
