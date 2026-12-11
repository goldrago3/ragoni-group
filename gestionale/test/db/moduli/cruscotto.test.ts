// Prove del cruscotto (src/server/moduli/cruscotto.ts) sul database di prova (aiuto.ts): pipeline
// per stato, offerte aperte, scadenze, cassa e capitale, cantieri attivi, ROI e ROE, esiti delle
// aste. Prima sui dati di prova, poi con uno scenario scritto apposta (comeEConferma: resta nel
// database fino alla fine del file, quindi le prove sui dati di prova vengono prima). Dove il
// numero esiste già in un'altra pagina (Cassa, scheda del cantiere, Consuntivo della scheda
// operazione) la prova lo confronta con quello calcolato dalle funzioni di quel modulo. In fondo
// chi può leggere: solo amministratore e soci con la seconda verifica; agli altri niente di altrui.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { PGlite } from "@electric-sql/pglite";
import { aggiungiMesi, calcolaConsuntivo } from "@/conti";
import { dateAndamento, inizioPeriodoEsiti } from "@/app/(interno)/_cruscotto/valori";
import { STATI_APERTI } from "@/app/(interno)/aste/_parti/regole";
import { margineCantiere } from "@/app/(interno)/cantieri/_lib/quadro";
import { mesiTra } from "@/app/(interno)/investitori/valori";
import { STATI_VIVI } from "@/app/(interno)/mercato/valori";
import { previsioneDaCalcolo } from "@/app/(interno)/operazioni/valori";
import { comeUtente } from "@/server/contesto";
import { leggiCantiere, riepilogoCantiere } from "@/server/moduli/cantieri";
import { panoramicaCassa } from "@/server/moduli/cassa";
import {
  cruscottoVuoto,
  datiCruscotto,
  indirizzoScadenza,
  leggiCantieri,
  leggiCassa,
  leggiEsitiAste,
  leggiOfferteAperte,
  leggiPipeline,
  leggiRendimenti,
  leggiScadenze,
  MAX_SCADUTE,
  type OpzioniCruscotto,
} from "@/server/moduli/cruscotto";
import { calcoliCollegati, cassaOperazione, testataOperazione } from "@/server/moduli/operazioni";
import { BENI, CANTIERI, CONTATTI, OPERAZIONI, SALVADANAI, UTENTI, come, comeEConferma } from "../aiuto";
import { chiudiModuli, preparaModuli, utenteDiProva } from "./aiuto-moduli";

let pg: PGlite;
let oggi = "";

const socio = () => utenteDiProva("socio");
const opzioni = (modifiche: Partial<OpzioniCruscotto> = {}): OpzioniCruscotto => ({ oggi, giorniScadenze: 7, esitiDal: null, ...modifiche });

function traGiorni(giorni: number): string {
  const data = new Date(`${oggi}T12:00:00Z`);
  data.setUTCDate(data.getUTCDate() + giorni);
  return data.toISOString().slice(0, 10);
}

function numeroDi(conteggi: readonly { stato: string; numero: number }[], stato: string): number | undefined {
  return conteggi.find((c) => c.stato === stato)?.numero;
}

function totale(conteggi: readonly { numero: number }[]): number {
  return conteggi.reduce((somma, c) => somma + c.numero, 0);
}

// Lo scenario: indirizzi inventati, importi tondi.
const N = {
  beneTrattativa: "c0000000-0000-4000-8000-000000000001",
  beneOffertaFatta: "c0000000-0000-4000-8000-000000000002",
  beneArchiviato: "c0000000-0000-4000-8000-000000000003",
  beneAstaOfferta: "c0000000-0000-4000-8000-000000000004",
  beneWatchlist: "c0000000-0000-4000-8000-000000000005",
  beneCensimento: "c0000000-0000-4000-8000-000000000006",
  beneAstaVecchia: "c0000000-0000-4000-8000-000000000007",
  beneChiusaDaPoco: "c0000000-0000-4000-8000-000000000008",
  beneChiusaDaTanto: "c0000000-0000-4000-8000-000000000009",
  beneAbbandonata: "c0000000-0000-4000-8000-00000000000a",
  lottoOfferta: "c1000000-0000-4000-8000-000000000001",
  lottoWatchlist: "c1000000-0000-4000-8000-000000000002",
  lottoCensimento: "c1000000-0000-4000-8000-000000000003",
  lottoVecchio: "c1000000-0000-4000-8000-000000000004",
  chiusaDaPoco: "c2000000-0000-4000-8000-000000000001",
  chiusaDaTanto: "c2000000-0000-4000-8000-000000000002",
  abbandonata: "c2000000-0000-4000-8000-000000000003",
  cantiereInRitardo: "c3000000-0000-4000-8000-000000000001",
  cantiereChiuso: "c3000000-0000-4000-8000-000000000002",
} as const;

async function scriviScenario(): Promise<void> {
  const scrivi = (testo: string) => comeEConferma(pg, "servizio", testo);
  await scrivi(`insert into public.beni (id, canale, comune, via, civico) values
    ('${N.beneTrattativa}', 'mercato', 'Paese Finto', 'Via della Prova', '10'),
    ('${N.beneOffertaFatta}', 'mercato', 'Paese Finto', 'Via della Prova', '11'),
    ('${N.beneArchiviato}', 'mercato', 'Paese Finto', 'Via della Prova', '12'),
    ('${N.beneAstaOfferta}', 'asta', 'Paese Finto', 'Via delle Gare', '20'),
    ('${N.beneWatchlist}', 'asta', 'Paese Finto', 'Via delle Gare', '21'),
    ('${N.beneCensimento}', 'asta', 'Paese Finto', 'Via delle Gare', '22'),
    ('${N.beneAstaVecchia}', 'asta', 'Paese Finto', 'Via delle Gare', '23'),
    ('${N.beneChiusaDaPoco}', 'mercato', 'Paese Finto', 'Via Chiusa', '30'),
    ('${N.beneChiusaDaTanto}', 'mercato', 'Paese Finto', 'Via Chiusa', '31'),
    ('${N.beneAbbandonata}', 'mercato', 'Paese Finto', 'Via Chiusa', '32')`);
  await scrivi(`insert into public.beni_riservati (id, offerta_max, prezzo_limite, fonte_max) values
    ('${N.beneTrattativa}', 280000, 310000, 'manuale'),
    ('${N.beneAstaOfferta}', 170000, null, 'manuale')`);
  await scrivi(`insert into public.annunci (bene_id, prezzo_richiesto, stato, prossima_mossa, quando, motivo) values
    ('${N.beneTrattativa}', 300000, 'trattativa', 'Richiamare l''agente', current_date + 1, null),
    ('${N.beneOffertaFatta}', 200000, 'offerta_fatta', null, null, null),
    ('${N.beneArchiviato}', 150000, 'archiviato', null, null, 'altro')`);
  await scrivi(`insert into public.lotti (id, bene_id, prezzo_base, offerta_minima, censimento, stato, data_asta) values
    ('${N.lottoOfferta}', '${N.beneAstaOfferta}', 200000, 150000, 'promosso', 'offerta_depositata', now() + interval '5 days'),
    ('${N.lottoWatchlist}', '${N.beneWatchlist}', 90000, 67500, 'watchlist', 'da_studiare', now() + interval '40 days'),
    ('${N.lottoCensimento}', '${N.beneCensimento}', 80000, 60000, 'nuovo', 'da_studiare', now() + interval '50 days'),
    ('${N.lottoVecchio}', '${N.beneAstaVecchia}', 100000, 75000, 'chiuso', 'non_aggiudicato', now() - interval '400 days')`);
  // Una deserta (conta), un rinvio (non conta) e un'aggiudicazione di più di un anno fa.
  await scrivi(`insert into public.esiti_asta (lotto_id, esperimento, data_asta, prezzo_base, offerta_minima, nostro_max, esito, prezzo_aggiudicazione, mq) values
    ('${N.lottoOfferta}', 1, current_date - 30, 250000, 187500, 180000, 'deserta', null, 90),
    ('${N.lottoWatchlist}', 1, current_date - 10, 90000, 67500, null, 'rinviata', null, null),
    ('${N.lottoVecchio}', 1, current_date - 400, 100000, 75000, 80000, 'aggiudicato_altri', 90000, 50)`);
  // Tre calcoli per il bene di O1: vale l'ultimo definitivo, anche se c'è un preventivo.
  await scrivi(`insert into public.calcoli (bene_id, tipo, versione, dati, parametri, risultato, roi_target, roe_target, parametri_esempio) values
    ('${BENI.operazione}', 'preventivo', 1, '{}', '{}', '{"scenari": {"target": {"roi": 0.1, "roeAnnuo": 0.12, "utile": 20000}}}', 0.1, 0.12, false),
    ('${BENI.operazione}', 'definitivo', 1, '{}', '{}', '{"scenari": {"target": {"roi": 0.25, "roeAnnuo": 0.3, "utile": 50000}}}', 0.25, 0.3, false),
    ('${BENI.operazione}', 'definitivo', 2, '{}', '{}',
     '{"scenari": {"peggiore": {"roi": 0.05}, "target": {"roi": 0.22, "roeAnnuo": 0.28, "utile": 45000}}, "dettaglio": {"righe": [1, 2, 3]}}', 0.22, 0.28, true)`);
  // La vendita di O1 (ieri) e una spesa di O2 da pagare (prevista, di oggi).
  await scrivi(`insert into public.movimenti (data, salvadanaio_id, tipo, voce, descrizione, importo, previsto) values
    (current_date - 1, '${SALVADANAI.o1}', 'incasso', 'vendita', 'Rogito di prova', 120000, false),
    (current_date, '${SALVADANAI.o2}', 'spesa', 'opere', 'Impresa di prova, da pagare', 5000, true)`);
  // Sei scadenze passate e aperte, una fatta (non conta).
  await scrivi(`insert into public.scadenze (titolo, data, tipo, importo, operazione_id, stato) values
    ('Scadenza di prova 1', current_date - 1, 'pagamento', 100, '${OPERAZIONI.o1}', 'aperta'),
    ('Scadenza di prova 2', current_date - 2, 'pagamento', 100, '${OPERAZIONI.o1}', 'aperta'),
    ('Scadenza di prova 3', current_date - 3, 'documento', null, '${OPERAZIONI.o1}', 'aperta'),
    ('Scadenza di prova 4', current_date - 4, 'pagamento', 100, '${OPERAZIONI.o1}', 'aperta'),
    ('Scadenza di prova 5', current_date - 5, 'altro', null, null, 'aperta'),
    ('Scadenza di prova 6', current_date - 6, 'pagamento', 100, '${OPERAZIONI.o2}', 'aperta'),
    ('Scadenza di prova fatta', current_date - 7, 'pagamento', 100, '${OPERAZIONI.o2}', 'fatta')`);
  await scrivi(`insert into public.operazioni (id, bene_id, stato, data_chiusura) values
    ('${N.chiusaDaPoco}', '${N.beneChiusaDaPoco}', 'chiusa', current_date - 30),
    ('${N.chiusaDaTanto}', '${N.beneChiusaDaTanto}', 'chiusa', current_date - 400),
    ('${N.abbandonata}', '${N.beneAbbandonata}', 'abbandonata', null)`);
  await scrivi(`insert into public.cantieri (id, bene_id, cliente_id, stato, budget_lavori, inizio_previsto, fine_prevista) values
    ('${N.cantiereInRitardo}', '${BENI.clienteB}', '${CONTATTI.cliente2}', 'in_corso', 30000, current_date - 100, current_date - 10),
    ('${N.cantiereChiuso}', '${BENI.clienteB}', '${CONTATTI.cliente2}', 'chiuso', 10000, null, null)`);
}

beforeAll(async () => {
  ({ pg } = await preparaModuli());
  const { righe } = await come<{ oggi: string }>(pg, "admin", "select current_date::text as oggi");
  oggi = righe[0]?.oggi ?? "";
});

afterAll(chiudiModuli);

describe("sui dati di prova", () => {
  it("la pipeline conta gli immobili e i lotti vivi per stato, nell'ordine delle pagine", async () => {
    const { pipeline, offerte } = await datiCruscotto(socio(), opzioni());
    expect(pipeline.mercato).toEqual(STATI_VIVI.map((stato) => ({ stato, numero: stato === "da_offrire" ? 1 : 0 })));
    // Il lotto aggiudicato è chiuso: tra i vivi resta solo quello da studiare.
    expect(pipeline.aste).toEqual(STATI_APERTI.map((stato) => ({ stato, numero: stato === "da_studiare" ? 1 : 0 })));
    expect(pipeline.watchlist).toBe(0);
    expect(offerte).toEqual([]);
  });

  it("le scadenze della settimana: in ordine di data, con la scheda dove si fanno e quanto c'è da pagare", async () => {
    const { scadenze } = await datiCruscotto(socio(), opzioni());
    expect(scadenze).toMatchObject({ oggi, fino: traGiorni(7), giorni: 7, totaleScadute: 0, scadute: [], totaleProssime: 6 });
    expect(scadenze.prossime.map((r) => [r.data, r.tipo, r.importo, r.codice])).toEqual([
      [traGiorni(2), "prossima_mossa", null, "ML-001"],
      [traGiorni(3), "pagamento", 15000, "ML-002"],
      [traGiorni(3), "pagamento", 16500, null],
      [traGiorni(5), "pagamento", 20000, "RR-001"],
      [traGiorni(5), "attivita", null, "RR-001"],
      [traGiorni(7), "pagamento", 10000, "RR-002"],
    ]);
    expect(scadenze.prossime[0]?.titolo).toBe("Mandare offerta · Città Esempio - Via delle Prove 1 (Centro)");
    expect(scadenze.prossime.map((r) => r.href)).toEqual([
      `/immobili/${BENI.mercato}`,
      `/cantieri/${CANTIERI.c}`,
      expect.stringMatching(/^\/fatture\/[0-9a-f-]{36}$/),
      `/cantieri/${CANTIERI.a}`,
      `/cantieri/${CANTIERI.a}`,
      `/cantieri/${CANTIERI.b}`,
    ]);
    // Le scadenze con un importo e il verso giusto: SAL, acconti, la fattura passiva.
    expect(scadenze.daPagare).toBe(61500);
    expect(scadenze.daIncassare).toBeNull();
    // Quanti pagamenti e incassi ci sono, e quanti senza importo (fuori dalle somme).
    expect(scadenze.pagamenti).toEqual({ numero: 4, senzaImporto: 0 });
    expect(scadenze.incassi).toEqual({ numero: 0, senzaImporto: 0 });
  });

  it("con 30 giorni entrano la direzione lavori, la fattura da incassare, l'IMU e le altre attività", async () => {
    const { scadenze } = await datiCruscotto(socio(), opzioni({ giorniScadenze: 30 }));
    expect(scadenze.fino).toBe(traGiorni(30));
    expect(scadenze.totaleProssime).toBe(14);
    expect(scadenze.prossime).toHaveLength(14);
    expect(scadenze.prossime.every((r) => r.data >= oggi && r.data <= traGiorni(30))).toBe(true);
    expect(scadenze.prossime.map((r) => r.data)).toEqual([...scadenze.prossime.map((r) => r.data)].sort());
    expect(scadenze.daPagare).toBe(63500);
    expect(scadenze.daIncassare).toBe(4282.2);
    // La scadenza scritta a mano (l'IMU di O1) porta alla sua pagina, come nella pagina Scadenze;
    // la fattura alla sua scheda.
    const imu = scadenze.prossime.find((r) => r.titolo.startsWith("IMU O1"));
    expect(imu).toMatchObject({ fonte: "scadenze", riferimento: "operazione", href: `/scadenze/${imu?.fonteId ?? ""}` });
    expect(scadenze.prossime.filter((r) => r.riferimento === "fattura").every((r) => r.href === `/fatture/${r.riferimentoId}`)).toBe(true);
  });

  it("le voci di Renovation portano alla scheda dell'incarico e a quella del cliente", () => {
    const voce = (riferimento: string, fonte: string) => ({ riferimento, riferimento_id: "id-della-voce", fonte, fonte_id: "id-della-fonte" });
    expect(indirizzoScadenza(voce("incarico", "incarichi_tranche"))).toBe("/renovation/incarichi/id-della-voce");
    expect(indirizzoScadenza(voce("cliente", "clienti_renovation"))).toBe("/renovation/clienti/id-della-voce");
    expect(indirizzoScadenza(voce("scadenza", "scadenze"))).toBe("/scadenze/id-della-fonte");
    expect(indirizzoScadenza(voce("fattura", "fatture"))).toBe("/fatture/id-della-voce");
  });

  it("cassa e capitale: gli stessi numeri della pagina Cassa", async () => {
    const { cassa } = await datiCruscotto(socio(), opzioni());
    expect(cassa).toMatchObject({
      salvadanai: 4,
      sommaSalvadanai: 120000,
      movimentiScartati: 0,
      ultimaQuadratura: { data: oggi, saldoBanca: 120000, sommaSalvadanai: 120000, differenza: 0 },
      libero: 20000,
      fondiGenerali: 0,
      cassaOperazioni: 100000,
      bloccato: 0,
      // Il socio ha messo 80.000 € in O1 e pagato 1.000 € di tasca, l'investitore 60.000 €; in O2
      // l'investitrice 40.000 €. Niente è ancora tornato.
      impegnato: 181000,
    });
    expect(cassa.operazioni.map((o) => [o.operazioneId, o.codice, o.impegnato, o.saldo])).toEqual([
      [OPERAZIONI.o1, "ML-002", 141000, 90000],
      [OPERAZIONI.o2, "AS-002", 40000, 10000],
    ]);
    const pagina = await panoramicaCassa(socio(), oggi);
    expect(cassa.sommaSalvadanai).toBe(pagina.somma);
    expect(cassa.ultimaQuadratura?.differenza).toBe(pagina.ultimaQuadratura?.differenza);
    // L'andamento: dodici punti, fine di ogni mese e oggi; prima dei movimenti la somma è zero.
    expect(cassa.andamento.map((punto) => punto.data)).toEqual(dateAndamento(oggi));
    expect(cassa.andamento).toHaveLength(12);
    expect(cassa.andamento[0]?.somma).toBe(0);
    expect(cassa.andamento.at(-1)).toEqual({ data: oggi, somma: 120000 });
  });

  it("i cantieri aperti con il quadro economico della loro scheda", async () => {
    const { cantieri } = await datiCruscotto(socio(), opzioni());
    // In corso tutti e tre: per codice.
    expect(cantieri.map((c) => [c.id, c.codice, c.stato])).toEqual([
      [CANTIERI.c, "ML-002", "in_corso"],
      [CANTIERI.a, "RR-001", "in_corso"],
      [CANTIERI.b, "RR-002", "in_corso"],
    ]);
    const a = cantieri.find((c) => c.id === CANTIERI.a);
    expect(a).toMatchObject({ clienteId: CONTATTI.cliente, clienteNome: "Cliente Uno Esempio", operazioneId: null, inRitardo: false });
    expect(a?.margine).toMatchObject({ budget: 120000, computo: 10000, contratto: 95000, scostamentoContratto: 85000, margine: 25000, salApprovati: 20000 });
    expect(a?.margine.avanzamentoEconomico).toBeCloseTo(20000 / 95000, 10);
    expect(cantieri.find((c) => c.id === CANTIERI.c)?.operazioneCodice).toBe("ML-002");
    // Lo stesso margine della scheda del cantiere, calcolato con le funzioni del modulo Cantieri.
    for (const id of [CANTIERI.a, CANTIERI.b, CANTIERI.c]) {
      const cantiere = await leggiCantiere(socio(), id);
      if (!cantiere) throw new Error(`Cantiere ${id} non trovato`);
      const scheda = margineCantiere(cantiere, await riepilogoCantiere(socio(), id), oggi);
      expect(cantieri.find((c) => c.id === id)?.margine).toEqual(scheda);
    }
  });

  it("ROI e ROE: senza Calcolo ROI e senza vendite il previsto e il realizzato mancano, non sono zero", async () => {
    const { rendimenti } = await datiCruscotto(socio(), opzioni());
    // Nell'ordine del percorso: O2 è acquistata, O1 in lavori.
    expect(rendimenti.map((r) => [r.id, r.stato, r.calcolo, r.previsto, r.realizzato, r.senzaCassa])).toEqual([
      [OPERAZIONI.o2, "acquistata", null, null, null, false],
      [OPERAZIONI.o1, "in_lavori", null, null, null, false],
    ]);
  });

  it("esiti delle aste: mediana sulla base e quante volte il nostro max avrebbe vinto", async () => {
    const { esiti } = await datiCruscotto(socio(), opzioni());
    expect(esiti.statistiche).toMatchObject({ totale: 1, aggiudicate: 1, deserte: 0, percentualeDeserte: 0, vinteColNostroMax: 1 });
    expect(esiti.statistiche.medianaAggiudicazioneSuBase).toBeCloseTo(150000 / 180000, 10);
    expect(esiti).toMatchObject({ dal: null, conNostroMax: 1, aggiudicateANoi: 1 });
    expect(esiti.recenti.map((e) => [e.beneId, e.codice, e.esito, e.base, e.aggiudicazione, e.nostroMax, e.data])).toEqual([
      [BENI.operazione2, "AS-002", "aggiudicato_noi", 180000, 150000, 160000, traGiorni(-60)],
    ]);
  });

  it("dice quali gruppi di parametri in vigore sono ancora di esempio", async () => {
    const { parametriEsempio } = await datiCruscotto(socio(), opzioni());
    expect(parametriEsempio).toContain("calcolo");
  });
});

describe("con uno scenario aggiunto", () => {
  beforeAll(scriviScenario);

  it("la pipeline conta trattative, offerte fatte e depositate; archivio, censimento e watchlist restano fuori", async () => {
    const { pipeline } = await datiCruscotto(socio(), opzioni());
    expect(pipeline.mercato).toEqual([
      { stato: "da_chiamare", numero: 0 },
      { stato: "da_vedere", numero: 0 },
      { stato: "da_offrire", numero: 1 },
      { stato: "offerta_fatta", numero: 1 },
      { stato: "trattativa", numero: 1 },
    ]);
    expect(numeroDi(pipeline.aste, "offerta_depositata")).toBe(1);
    expect(numeroDi(pipeline.aste, "da_studiare")).toBe(1);
    expect(totale(pipeline.aste)).toBe(2);
    expect(pipeline.watchlist).toBe(1);
  });

  it("le offerte aperte, dalla prossima mossa più vicina, con prezzo, base e offerta max", async () => {
    const { offerte } = await datiCruscotto(socio(), opzioni());
    expect(offerte.map((o) => [o.tipo, o.beneId, o.stato, o.prezzo, o.base, o.offertaMax, o.prezzoLimite])).toEqual([
      ["mercato", N.beneTrattativa, "trattativa", 300000, null, 280000, 310000],
      ["asta", N.beneAstaOfferta, "offerta_depositata", 150000, 200000, 170000, null],
      // Senza data: in fondo.
      ["mercato", N.beneOffertaFatta, "offerta_fatta", 200000, null, null, null],
    ]);
    expect(offerte[0]).toMatchObject({ quando: traGiorni(1), prossimaMossa: "Richiamare l'agente", dataAsta: null });
    expect(offerte[1]?.id).toBe(N.lottoOfferta);
    expect(offerte[1]?.dataAsta).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/);
    expect(offerte[0]?.codice).toMatch(/^ML-\d{3}$/);
    expect(offerte[0]?.nome).toBe("Paese Finto - Via della Prova 10");
  });

  it("le scadute aperte, dalla più vecchia, al massimo MAX_SCADUTE; quelle fatte no", async () => {
    const { scadenze } = await datiCruscotto(socio(), opzioni());
    expect(scadenze.totaleScadute).toBe(6);
    expect(scadenze.scadute).toHaveLength(MAX_SCADUTE);
    expect(scadenze.scadute.map((r) => r.data)).toEqual([traGiorni(-6), traGiorni(-5), traGiorni(-4), traGiorni(-3), traGiorni(-2)]);
    expect(scadenze.scadute.map((r) => r.titolo)).toEqual(
      [6, 5, 4, 3, 2].map((n) => expect.stringContaining(`Scadenza di prova ${n}`) as unknown),
    );
    // Le scadute non entrano nei totali della settimana.
    expect(scadenze.daPagare).not.toBeNull();
  });

  it("nella settimana entrano la prossima mossa della trattativa e la gara del lotto, con l'ora", async () => {
    const { scadenze } = await datiCruscotto(socio(), opzioni());
    const mossa = scadenze.prossime.find((r) => r.tipo === "prossima_mossa" && r.riferimentoId === N.beneTrattativa);
    expect(mossa).toMatchObject({ data: traGiorni(1), href: `/immobili/${N.beneTrattativa}` });
    const gara = scadenze.prossime.find((r) => r.tipo === "asta_gara");
    expect(gara?.ora).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/);
    expect(gara?.href).not.toBeNull();
  });

  it("la cassa conta la vendita e blocca la spesa prevista, senza toccare l'ultima quadratura", async () => {
    const { cassa } = await datiCruscotto(socio(), opzioni());
    expect(cassa).toMatchObject({
      sommaSalvadanai: 240000,
      cassaOperazioni: 220000,
      libero: 20000,
      bloccato: 5000,
      impegnato: 181000,
      ultimaQuadratura: { data: oggi, saldoBanca: 120000, differenza: 0 },
    });
    expect(cassa.sommaSalvadanai).toBe((await panoramicaCassa(socio(), oggi)).somma);
  });

  it("ROI e ROE: previsto dall'ultimo definitivo, realizzato uguale al Consuntivo della scheda operazione", async () => {
    const { rendimenti } = await datiCruscotto(socio(), opzioni());
    const o1 = rendimenti.find((r) => r.id === OPERAZIONI.o1);
    expect(o1?.calcolo).toEqual({ tipo: "definitivo", versione: 2, parametriEsempio: true });
    expect(o1?.previsto).toEqual({ utile: 45000, roi: 0.22, roeAnnuo: 0.28 });
    expect(o1?.realizzato).toMatchObject({ speso: 51000, incassato: 120000, utile: 69000, avvisi: [] });

    // Come operazioni/_parti/Consuntivo.tsx, con i dati letti dalle funzioni del modulo Operazioni.
    const scheda = await testataOperazione(socio(), OPERAZIONI.o1);
    const cassa = await cassaOperazione(socio(), OPERAZIONI.o1);
    const calcoli = await calcoliCollegati(socio(), BENI.operazione);
    if (!scheda || !cassa?.stato) throw new Error("Scheda o cassa di O1 mancante");
    const inizio = scheda.dataAcquisto ?? cassa.primaData;
    const fine = scheda.dataChiusura ?? oggi;
    const mesi = inizio && inizio <= fine ? Math.round(mesiTra(inizio, fine) * 10) / 10 : null;
    const calcolo = calcoli.definitivo ?? calcoli.preventivo;
    const atteso = calcolaConsuntivo(
      { speseTotali: cassa.stato.speso, incassi: cassa.stato.incassato, cashOut: cassa.cashOut, mesi },
      { impostaUtile: 0 },
      calcolo ? previsioneDaCalcolo(calcolo) : undefined,
    );
    expect(atteso.roi).not.toBeNull();
    expect(o1?.realizzato).toMatchObject({ roi: atteso.roi, roeAnnuo: atteso.roeAnnuo, utile: atteso.utile, mesi });
    // O2 non ha vendite: il realizzato manca ancora.
    expect(rendimenti.find((r) => r.id === OPERAZIONI.o2)?.realizzato).toBeNull();
  });

  it("le operazioni chiuse nell'ultimo anno ci sono (in fondo), quelle più vecchie e le abbandonate no", async () => {
    const { rendimenti } = await datiCruscotto(socio(), opzioni());
    const ids = rendimenti.map((r) => r.id);
    expect(ids).toEqual([OPERAZIONI.o2, OPERAZIONI.o1, N.chiusaDaPoco]);
    // Senza salvadanaio il realizzato non si può calcolare: lo dice, non mette zero.
    expect(rendimenti.at(-1)).toMatchObject({ stato: "chiusa", senzaCassa: true, realizzato: null, calcolo: null, previsto: null });
  });

  it("esiti: rinvii fuori, deserte contate; tutti o solo l'ultimo anno", async () => {
    const tutti = (await datiCruscotto(socio(), opzioni())).esiti;
    expect(tutti.statistiche).toMatchObject({ totale: 3, aggiudicate: 2, deserte: 1, vinteColNostroMax: 1 });
    expect(tutti.statistiche.percentualeDeserte).toBeCloseTo(1 / 3, 10);
    expect(tutti.statistiche.medianaAggiudicazioneSuBase).toBeCloseTo((150000 / 180000 + 90000 / 100000) / 2, 10);
    // Nell'aggiudicazione di altri il nostro max (80.000 €) era sotto i 90.000 €: non avrebbe vinto.
    expect(tutti).toMatchObject({ conNostroMax: 2, aggiudicateANoi: 1 });
    // Le recenti sono solo le aggiudicate (la deserta non ha percentuale sulla base), dalla più nuova.
    expect(tutti.recenti.map((e) => [e.lottoId === N.lottoVecchio, e.esito, e.analisi.nostroMaxAvrebbeVinto])).toEqual([
      [false, "aggiudicato_noi", true],
      [true, "aggiudicato_altri", false],
    ]);

    const dal = inizioPeriodoEsiti("12mesi", oggi);
    const anno = (await datiCruscotto(socio(), opzioni({ esitiDal: dal }))).esiti;
    expect(anno.dal).toBe(aggiungiMesi(oggi, -12));
    expect(anno.statistiche).toMatchObject({ totale: 2, aggiudicate: 1, deserte: 1, percentualeDeserte: 0.5, vinteColNostroMax: 1 });
    expect(anno).toMatchObject({ conNostroMax: 1, aggiudicateANoi: 1 });
  });

  it("i cantieri: quello oltre la fine prevista è in ritardo, quello chiuso non c'è", async () => {
    const { cantieri } = await datiCruscotto(socio(), opzioni());
    expect(cantieri.some((c) => c.id === N.cantiereChiuso)).toBe(false);
    const inRitardo = cantieri.find((c) => c.id === N.cantiereInRitardo);
    expect(inRitardo).toMatchObject({ inRitardo: true, inizio: traGiorni(-100), finePrevista: traGiorni(-10), clienteNome: "Cliente Due Esempio" });
    expect(inRitardo?.margine.avanzamentoTemporale).toBe(1);
    // Senza preventivi né computo la spesa prevista manca: niente avanzamento economico, non zero.
    expect(inRitardo?.margine.avanzamentoEconomico).toBeNull();
  });

  it("le opzioni sbagliate si rifiutano; i giorni stanno tra 1 e 90", async () => {
    await expect(datiCruscotto(socio(), opzioni({ oggi: "10/12/2026" }))).rejects.toThrow(RangeError);
    await expect(datiCruscotto(socio(), opzioni({ esitiDal: "ieri" }))).rejects.toThrow(RangeError);
    expect((await datiCruscotto(socio(), opzioni({ giorniScadenze: 400 }))).scadenze.giorni).toBe(90);
    expect((await datiCruscotto(socio(), opzioni({ giorniScadenze: 0 }))).scadenze.giorni).toBe(1);
  });
});

describe("chi può leggere il cruscotto", () => {
  const vuoto = () => cruscottoVuoto(opzioni());

  /** Tutte le letture del cruscotto in una transazione di chi chiede, senza il controllo del ruolo. */
  async function letture(chi: keyof typeof UTENTI) {
    return comeUtente(utenteDiProva(chi), async (tx) => ({
      pipeline: await leggiPipeline(tx),
      offerte: await leggiOfferteAperte(tx),
      scadenze: await leggiScadenze(tx, oggi, 30),
      cassa: await leggiCassa(tx, oggi),
      cantieri: await leggiCantieri(tx, oggi),
      rendimenti: await leggiRendimenti(tx, oggi),
      esiti: await leggiEsitiAste(tx, null),
    }));
  }

  it("amministratore e soci con la seconda verifica leggono tutto", async () => {
    for (const chi of ["admin", "socio"] as const) {
      const dati = await datiCruscotto(utenteDiProva(chi), opzioni());
      expect(dati.offerte).toHaveLength(3);
      expect(dati.cassa.salvadanai).toBe(4);
      expect(dati.cantieri.length).toBeGreaterThanOrEqual(4);
    }
  });

  it("collaboratori, investitori, clienti ed estranei ricevono il cruscotto vuoto", async () => {
    for (const chi of ["tecnico", "direttore", "impresa", "tecnico_b", "investitore", "investitore2", "cliente", "cliente2", "estraneo"] as const) {
      expect(await datiCruscotto(utenteDiProva(chi), opzioni())).toEqual(vuoto());
    }
  });

  it("senza la seconda verifica o con l'accesso tolto le policy non lasciano leggere niente", async () => {
    expect(await datiCruscotto(utenteDiProva("socio", { aal: "aal1" }), opzioni())).toEqual(vuoto());
    expect(await datiCruscotto(utenteDiProva("admin", { aal: "aal1" }), opzioni())).toEqual(vuoto());
    expect(await datiCruscotto(utenteDiProva("disattivato"), opzioni())).toEqual(vuoto());
  });

  it("con le stesse letture un collaboratore vede al massimo i suoi cantieri: niente cassa, offerte, pipeline, rendimenti, esiti", async () => {
    for (const [chi, cantiere] of [
      ["tecnico", CANTIERI.a],
      ["direttore", CANTIERI.a],
      ["tecnico_b", CANTIERI.b],
    ] as const) {
      const r = await letture(chi);
      expect(r.cantieri.map((c) => c.id)).toEqual([cantiere]);
      // Solo le scadenze del suo cantiere.
      expect(r.scadenze.prossime.length).toBeGreaterThan(0);
      expect(r.scadenze.prossime.every((s) => s.riferimento === "cantiere" && s.riferimentoId === cantiere)).toBe(true);
      expect(r.scadenze.scadute).toEqual([]);
      expect(r.offerte).toEqual([]);
      expect(totale(r.pipeline.mercato) + totale(r.pipeline.aste) + r.pipeline.watchlist).toBe(0);
      expect(r.cassa).toEqual(vuoto().cassa);
      expect(r.rendimenti).toEqual([]);
      expect(r.esiti.statistiche.totale).toBe(0);
    }
    // L'impresa non legge la riga del cantiere: niente quadro economico.
    expect((await letture("impresa")).cantieri).toEqual([]);
  });

  it("con le stesse letture investitori ed estranei non vedono niente; il cliente solo il suo cantiere", async () => {
    for (const chi of ["investitore", "investitore2", "estraneo", "disattivato"] as const) {
      const r = await letture(chi);
      expect(r.cantieri).toEqual([]);
      expect(r.scadenze.prossime).toEqual([]);
      expect(r.scadenze.scadute).toEqual([]);
      expect(r.offerte).toEqual([]);
      expect(totale(r.pipeline.mercato) + totale(r.pipeline.aste) + r.pipeline.watchlist).toBe(0);
      expect(r.cassa).toEqual(vuoto().cassa);
      expect(r.rendimenti).toEqual([]);
      expect(r.esiti.statistiche.totale).toBe(0);
    }
    const cliente = await letture("cliente");
    expect(cliente.cantieri.map((c) => c.id)).toEqual([CANTIERI.a]);
    expect(cliente.scadenze.prossime.every((s) => s.riferimentoId === CANTIERI.a)).toBe(true);
    expect(cliente.offerte).toEqual([]);
    expect(cliente.cassa).toEqual(vuoto().cassa);
    expect(cliente.rendimenti).toEqual([]);
  });
});
