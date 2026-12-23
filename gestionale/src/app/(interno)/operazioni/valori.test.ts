// Prove delle regole pure delle operazioni (valori.ts): passaggi di stato e loro requisiti, gate,
// unità in vendita, cronoprogramma, check list, cassa e prospetto di ripartizione. I numeri sono
// tondi e inventati; i nomi sono finti.
import { describe, expect, it } from "vitest";
import { ripartisciOperazione, type ApportoPersona, type MovimentoCassa, type PartecipanteRipartizione } from "@/conti";
import {
  avanzamentoAttivita,
  campiDelPassaggio,
  campiRichiesti,
  capitaliSenzaPosizione,
  cashOutDaMovimenti,
  completamentoCoerente,
  componiProspetto,
  comandoPassaggio,
  confrontoCapitali,
  controllaPassaggio,
  controllaUnita,
  GATE,
  inRitardo,
  leggiProspetto,
  opzioniContatti,
  passaggiAmmessi,
  passoDelPercorso,
  PERCORSO,
  previsioneDaCalcolo,
  prestitiDiTasca,
  prospettoDaSalvare,
  prossimoPasso,
  riepilogoChecklist,
  riepilogoGate,
  scenariDaRisultato,
  siSalvaIlProspetto,
  STATI_OPERAZIONE,
  totaliVendite,
  versoMovimento,
  type OperazionePerPassaggio,
} from "./valori";

const OGGI = "2026-06-15";

function operazione(campi: Partial<OperazionePerPassaggio> = {}): OperazionePerPassaggio {
  return {
    stato: "da_offrire",
    struttura: "acquisto",
    dataOfferta: null,
    importoOfferta: null,
    dataPreliminare: null,
    dataAcquisto: null,
    prezzoAcquisto: null,
    dataChiusura: null,
    note: null,
    ...campi,
  };
}

const tuttiChiusi = GATE.map((gate) => ({ gate, stato: "chiuso" }));
const tuttiAperti = GATE.map((gate) => ({ gate, stato: "aperto" }));
const contesto = (c: Partial<{ gate: { gate: string; stato: string }[]; ripartizioneApprovata: boolean }> = {}) => ({
  gate: tuttiAperti,
  ripartizioneApprovata: false,
  oggi: OGGI,
  ...c,
});

describe("passaggi di stato", () => {
  it("il percorso ha sette passi, più l'abbandono", () => {
    expect(PERCORSO).toEqual(["da_offrire", "offerta_fatta", "accettata", "acquistata", "in_lavori", "in_vendita", "chiusa"]);
    expect(STATI_OPERAZIONE).toHaveLength(8);
    expect(passoDelPercorso("acquistata")).toEqual({ passo: 4, di: 7 });
    expect(passoDelPercorso("abbandonata")).toBeNull();
  });

  it("da ogni stato si va avanti di un passo, indietro di uno, e si abbandona solo prima dell'acquisto", () => {
    expect(passaggiAmmessi("da_offrire", "acquisto")).toEqual(["offerta_fatta", "abbandonata"]);
    expect(passaggiAmmessi("acquistata", "acquisto")).not.toContain("abbandonata");
    expect(passaggiAmmessi("in_vendita", "acquisto")).toEqual(["chiusa", "in_lavori"]);
    expect(passaggiAmmessi("chiusa", "acquisto")).toEqual(["in_vendita"]);
    expect(passaggiAmmessi("abbandonata", "acquisto")).toEqual(["da_offrire"]);
  });

  it("si vende senza comprare solo con la cessione del preliminare", () => {
    expect(passaggiAmmessi("accettata", "acquisto")).not.toContain("in_vendita");
    expect(passaggiAmmessi("accettata", "cessione_preliminare")).toContain("in_vendita");
    expect(prossimoPasso("accettata", "cessione_preliminare", null)).toBe("in_vendita");
    expect(prossimoPasso("accettata", "acquisto", null)).toBe("acquistata");
  });

  it("cessione del preliminare: da «In vendita» si torna ad «Accettata» (mai «In lavori») e si può abbandonare", () => {
    expect(passaggiAmmessi("in_vendita", "cessione_preliminare")).toEqual(["chiusa", "accettata", "abbandonata"]);
    expect(passaggiAmmessi("in_vendita", "acquisto")).not.toContain("accettata");
    const cessione = operazione({ stato: "in_vendita", struttura: "cessione_preliminare", dataOfferta: OGGI, importoOfferta: 100000 });
    expect(controllaPassaggio(cessione, "in_lavori", {}, contesto())[0]).toMatch(/non si passa/);
    expect(controllaPassaggio(cessione, "accettata", {}, contesto())).toEqual([]);
    expect(controllaPassaggio(cessione, "abbandonata", { motivo: "Preliminare non ceduto, prova" }, contesto())).toEqual([]);
    expect(comandoPassaggio("in_vendita", "accettata")).toBe("Torna a «Accettata»");
    // Chiusa non si abbandona, qualunque sia la struttura: il messaggio non parla di acquisto.
    const chiusa = operazione({ stato: "chiusa", struttura: "cessione_preliminare", dataChiusura: OGGI });
    expect(controllaPassaggio(chiusa, "abbandonata", { motivo: "prova" }, contesto())).toEqual(["Un'operazione chiusa non si abbandona: si può solo riaprire."]);
  });

  it("il passo naturale: senza lavori si mette in vendita subito", () => {
    expect(prossimoPasso("acquistata", "acquisto", "rivendita")).toBe("in_vendita");
    expect(prossimoPasso("acquistata", "acquisto", "frazionamento")).toBe("in_lavori");
    expect(prossimoPasso("chiusa", "acquisto", null)).toBeNull();
    expect(prossimoPasso("abbandonata", "acquisto", null)).toBe("da_offrire");
  });

  it("il comando ha il nome del passaggio", () => {
    expect(comandoPassaggio("da_offrire", "offerta_fatta")).toBe("Segna l'offerta fatta");
    expect(comandoPassaggio("in_lavori", "acquistata")).toBe("Torna a «Acquistata»");
    expect(comandoPassaggio("chiusa", "in_vendita")).toBe("Riapri l'operazione");
    expect(comandoPassaggio("offerta_fatta", "abbandonata")).toBe("Abbandona l'operazione");
  });

  it("l'offerta vuole data e importo, l'acquisto data e prezzo, l'abbandono un motivo", () => {
    expect(Object.keys(campiRichiesti(operazione(), "offerta_fatta", {}))).toEqual(["dataOfferta", "importoOfferta"]);
    expect(campiRichiesti(operazione({ dataOfferta: OGGI, importoOfferta: 100000 }), "offerta_fatta", {})).toEqual({});
    expect(Object.keys(campiRichiesti(operazione({ stato: "accettata" }), "acquistata", {}))).toEqual(["dataAcquisto", "prezzoAcquisto"]);
    expect(campiRichiesti(operazione(), "abbandonata", { motivo: "   " })).toHaveProperty("motivo");
  });

  it("le date stanno in ordine: rogito dopo l'offerta, chiusura dopo il rogito", () => {
    const op = operazione({ stato: "accettata", dataOfferta: "2026-03-01", importoOfferta: 100000 });
    expect(campiRichiesti(op, "acquistata", { dataAcquisto: "2026-02-01", prezzoAcquisto: 100000 }).dataAcquisto).toMatch(/prima dell'offerta/);
    const comprata = operazione({ stato: "in_vendita", dataAcquisto: "2026-04-01", prezzoAcquisto: 100000 });
    expect(campiRichiesti(comprata, "chiusa", { dataChiusura: "2026-03-31" }).dataChiusura).toMatch(/prima dell'acquisto/);
    expect(campiRichiesti(comprata, "chiusa", { dataChiusura: "2026-04-01" })).toEqual({});
  });

  it("controllaPassaggio: stesso stato, passaggio non ammesso, abbandono dopo l'acquisto", () => {
    expect(controllaPassaggio(operazione(), "da_offrire", {}, contesto())).toEqual(["L'operazione è già «Da offrire»."]);
    expect(controllaPassaggio(operazione(), "acquistata", {}, contesto())[0]).toMatch(/non si passa/);
    expect(controllaPassaggio(operazione({ stato: "in_lavori" }), "abbandonata", { motivo: "prova" }, contesto())[0]).toMatch(/non si abbandona/);
    expect(controllaPassaggio(operazione({ stato: "accettata" }), "in_vendita", {}, contesto())[0]).toMatch(/cessione del preliminare/);
  });

  it("per segnare l'acquisto i cinque gate sono chiusi: una condizione sospensiva non basta", () => {
    const op = operazione({ stato: "accettata", dataOfferta: "2026-03-01", importoOfferta: 100000 });
    const dati = { dataAcquisto: "2026-05-01", prezzoAcquisto: 100000 };
    const problemi = controllaPassaggio(op, "acquistata", dati, contesto());
    expect(problemi).toHaveLength(1);
    expect(problemi[0]).toMatch(/gate devono essere tutti chiusi/);
    const unoSospeso = tuttiChiusi.map((g) => (g.gate === "occupazione" ? { ...g, stato: "condizione_sospensiva" } : g));
    expect(controllaPassaggio(op, "acquistata", dati, contesto({ gate: unoSospeso }))[0]).toMatch(/Occupazione/);
    expect(controllaPassaggio(op, "acquistata", dati, contesto({ gate: tuttiChiusi }))).toEqual([]);
  });

  it("un'operazione chiusa col prospetto approvato non si riapre", () => {
    const chiusa = operazione({ stato: "chiusa", dataChiusura: OGGI });
    expect(controllaPassaggio(chiusa, "in_vendita", {}, contesto({ ripartizioneApprovata: true }))[0]).toMatch(/annulla prima l'approvazione/);
    expect(controllaPassaggio(chiusa, "in_vendita", {}, contesto())).toEqual([]);
  });

  it("chiudere scrive la data (oggi se non c'è), riaprire la toglie", () => {
    const inVendita = operazione({ stato: "in_vendita" });
    expect(campiDelPassaggio(inVendita, "chiusa", {}, OGGI).dataChiusura).toBe(OGGI);
    expect(campiDelPassaggio(inVendita, "chiusa", { dataChiusura: "2026-06-01" }, OGGI).dataChiusura).toBe("2026-06-01");
    expect(campiDelPassaggio(operazione({ stato: "chiusa", dataChiusura: OGGI }), "in_vendita", {}, OGGI).dataChiusura).toBeNull();
  });

  it("l'abbandono lascia il motivo nelle note, con la data", () => {
    const campi = campiDelPassaggio(operazione({ note: "Nota di prova" }), "abbandonata", { motivo: "offerta rifiutata" }, OGGI);
    expect(campi.note).toBe("Nota di prova\nAbbandonata il 15/06/2026: offerta rifiutata");
    expect(campiDelPassaggio(operazione(), "offerta_fatta", { dataOfferta: OGGI, importoOfferta: 90000 }, OGGI)).toMatchObject({
      dataOfferta: OGGI,
      importoOfferta: 90000,
    });
  });
});

describe("gate", () => {
  it("conta chiusi, sospesi e aperti; un gate che manca è da chiudere", () => {
    const r = riepilogoGate([
      { gate: "conformita", stato: "chiuso" },
      { gate: "frazionabilita", stato: "condizione_sospensiva" },
      { gate: "occupazione", stato: "aperto" },
    ]);
    expect(r).toEqual({
      chiusi: 1,
      sospesi: 1,
      aperti: 3,
      daChiudere: ["Frazionabilità o cambio d'uso", "Occupazione", "Titolo e vincoli", "Condominio"],
    });
  });
});

describe("unità in vendita", () => {
  it("ogni stato vuole la sua data; il rogito vuole il prezzo", () => {
    expect(controllaUnita({ nome: "Unità A", stato: "proposta" })).toHaveProperty("dataProposta");
    expect(controllaUnita({ nome: "Unità A", stato: "preliminare" })).toHaveProperty("dataPreliminare");
    expect(Object.keys(controllaUnita({ nome: "Unità A", stato: "venduta" }))).toEqual(["prezzoVendita", "dataRogito"]);
    expect(controllaUnita({ nome: "Unità A", stato: "venduta", prezzoVendita: 150000, dataRogito: "2026-05-01", dataPreliminare: "2026-06-01" })).toHaveProperty(
      "dataRogito",
    );
    expect(controllaUnita({ nome: "Unità A", stato: "in_vendita" })).toEqual({});
  });

  it("i totali: venduto contro previsto, trattative e proiezione", () => {
    const t = totaliVendite([
      { stato: "venduta", prezzoAtteso: 160000, prezzoListino: 170000, prezzoVendita: 165000 },
      { stato: "preliminare", prezzoAtteso: 180000, prezzoListino: 190000, prezzoVendita: 175000 },
      { stato: "in_vendita", prezzoAtteso: 100000, prezzoListino: null, prezzoVendita: null },
    ]);
    expect(t).toMatchObject({
      unita: 3,
      vendute: 1,
      inTrattativa: 1,
      previsto: 440000,
      listino: 360000,
      realizzato: 165000,
      previstoVendute: 160000,
      scostamento: 5000,
      proiezione: 440000,
      senzaPrezzoAtteso: 0,
    });
  });

  it("senza rogiti il realizzato manca (non è zero); senza prezzo atteso la proiezione manca", () => {
    const t = totaliVendite([{ stato: "in_vendita", prezzoAtteso: null, prezzoListino: null, prezzoVendita: null }]);
    expect(t.realizzato).toBeNull();
    expect(t.scostamento).toBeNull();
    expect(t.proiezione).toBeNull();
    expect(t.previsto).toBeNull();
    expect(t.senzaPrezzoAtteso).toBe(1);
  });
});

describe("cronoprogramma", () => {
  it("in ritardo: fine passata e non fatta", () => {
    expect(inRitardo({ stato: "in_corso", fine: "2026-06-14" }, OGGI)).toBe(true);
    expect(inRitardo({ stato: "fatta", fine: "2026-06-14" }, OGGI)).toBe(false);
    expect(inRitardo({ stato: "da_fare", fine: OGGI }, OGGI)).toBe(false);
    expect(inRitardo({ stato: "da_fare", fine: null }, OGGI)).toBe(false);
  });

  it("avanzamento medio in frazione, attività fatte, in ritardo e bloccate", () => {
    const a = avanzamentoAttivita(
      [
        { stato: "fatta", fine: "2026-06-01", completamento: 100 },
        { stato: "in_corso", fine: "2026-06-10", completamento: 50 },
        { stato: "bloccata", fine: null, completamento: 0 },
      ],
      OGGI,
    );
    expect(a).toEqual({ totale: 3, fatte: 1, inRitardo: 1, bloccate: 1, media: 0.5 });
    expect(avanzamentoAttivita([], OGGI).media).toBeNull();
  });

  it("un'attività fatta è al 100%; il completamento sta tra 0 e 100", () => {
    expect(completamentoCoerente("fatta", 40)).toBe(100);
    expect(completamentoCoerente("in_corso", 140)).toBe(100);
    expect(completamentoCoerente("da_fare", undefined)).toBe(0);
  });
});

describe("check list del bene", () => {
  it("per sezione: verificate, ricevute, mancanti e problemi", () => {
    const { righe, totale } = riepilogoChecklist([
      { sezione: "catasto", stato: "ricevuto" },
      { sezione: "catasto", stato: "verificato" },
      { sezione: "urbanistica", stato: "richiesto" },
      { sezione: "urbanistica", stato: "problema" },
      { sezione: "urbanistica", stato: "da_chiedere" },
    ]);
    expect(righe.find((r) => r.sezione === "catasto")).toMatchObject({ totale: 2, verificate: 1, ricevute: 1, mancanti: 0, problemi: 0 });
    expect(righe.find((r) => r.sezione === "urbanistica")).toMatchObject({ totale: 3, mancanti: 2, problemi: 1 });
    expect(totale).toEqual({ totale: 5, verificate: 1, ricevute: 1, mancanti: 2, problemi: 1, nonServe: 0 });
  });
});

describe("Calcolo ROI collegato", () => {
  it("legge gli scenari senza fidarsi della forma", () => {
    expect(scenariDaRisultato({ esito: "borderline" })).toBeNull();
    expect(scenariDaRisultato(null)).toBeNull();
    const s = scenariDaRisultato({ scenari: { target: { roi: 0.2, roeAnnuo: "x", utile: 40000 } } });
    expect(s?.target).toEqual({ roi: 0.2, roeAnnuo: null, utile: 40000, vendita: null, speseTotali: null });
    // Il calcolo ha solo gli scenari che ha: il peggiore c'era nei calcoli vecchi, a tre scenari.
    expect(s?.peggiore).toBeUndefined();
    expect(s?.migliore).toBeUndefined();
    const due = scenariDaRisultato({ scenari: { target: { roi: 0.25 }, migliore: { roi: 0.31, utile: 52000 } } });
    expect(Object.keys(due ?? {})).toEqual(["target", "migliore"]);
    expect(due?.migliore?.utile).toBe(52000);
  });

  it("il previsto è lo scenario target, o le colonne salvate se il JSON manca", () => {
    expect(previsioneDaCalcolo({ roiTarget: 0.3, roeTarget: 0.25, risultato: {} })).toEqual({ utile: null, roi: 0.3, roeAnnuo: 0.25 });
    expect(previsioneDaCalcolo({ roiTarget: 0.3, roeTarget: 0.25, risultato: { scenari: { target: { roi: 0.2, roeAnnuo: 0.18, utile: 40000 } } } })).toEqual({
      utile: 40000,
      roi: 0.2,
      roeAnnuo: 0.18,
    });
  });
});

const S_OP = "salvadanaio-op";

function apporto(persona: string, a: Partial<ApportoPersona> = {}): ApportoPersona {
  return {
    persona,
    operazione: "op",
    salvadanaio: S_OP,
    versamenti: 0,
    spostamentiDentro: 0,
    speseFuoriBanca: 0,
    restituzioni: 0,
    spostamentiFuori: 0,
    incassiFuoriBanca: 0,
    netto: 0,
    ...a,
  };
}

describe("libro cassa dell'operazione", () => {
  it("entrate e uscite dal punto di vista del salvadanaio", () => {
    expect(versoMovimento({ tipo: "spostamento", salvadanaioId: "altro", versoSalvadanaioId: S_OP }, S_OP)).toBe("entrata");
    expect(versoMovimento({ tipo: "spostamento", salvadanaioId: S_OP, versoSalvadanaioId: "altro" }, S_OP)).toBe("uscita");
    expect(versoMovimento({ tipo: "incasso", salvadanaioId: S_OP, versoSalvadanaioId: null }, S_OP)).toBe("entrata");
    expect(versoMovimento({ tipo: "spesa", salvadanaioId: S_OP, versoSalvadanaioId: null }, S_OP)).toBe("uscita");
  });

  it("il cash out è il punto più basso di incassi meno spese (anche quelle di tasca)", () => {
    const movimenti: MovimentoCassa[] = [
      { data: "2026-01-10", tipo: "spesa", importo: 100000, salvadanaio: S_OP, voce: "acquisto" },
      { data: "2026-02-10", tipo: "spesa", importo: 20000, salvadanaio: S_OP, voce: "opere", fuoriBanca: true, persona: "p1" },
      { data: "2026-05-10", tipo: "incasso", importo: 90000, salvadanaio: S_OP, voce: "vendita" },
      { data: "2026-06-10", tipo: "spesa", importo: 10000, salvadanaio: S_OP, voce: "provvigione_vendita" },
    ];
    expect(cashOutDaMovimenti(movimenti, S_OP)).toBe(120000);
    expect(cashOutDaMovimenti([], S_OP)).toBeNull();
  });

  it("le spese di tasca sono prestiti all'operazione; a chi non ha posizioni si toglie quello che gli è già tornato", () => {
    const nomi = new Map([
      ["p1", "Socio Esempio"],
      ["p2", "Amico Finto"],
    ]);
    const apporti = [apporto("p1", { speseFuoriBanca: 1000, restituzioni: 500 }), apporto("p2", { speseFuoriBanca: 800, restituzioni: 300 })];
    expect(prestitiDiTasca(apporti, nomi, new Set(["p1"]))).toEqual([
      { contattoId: "p2", nome: "Amico Finto", importo: 500 },
      { contattoId: "p1", nome: "Socio Esempio", importo: 1000 },
    ]);
  });

  it("capitale senza posizione e differenze tra posizioni e libro cassa", () => {
    const nomi = new Map([["p3", "Prova Senza Posizione"]]);
    const apporti = [apporto("p1", { spostamentiDentro: 80000 }), apporto("p2", { versamenti: 50000 }), apporto("p3", { versamenti: 10000 })];
    expect(capitaliSenzaPosizione(apporti, nomi, new Set(["p1", "p2"]))).toEqual([{ contattoId: "p3", nome: "Prova Senza Posizione", importo: 10000 }]);
    const posizioni = [
      { contattoId: "p1", nome: "Socio Esempio", capitale: 80000 },
      { contattoId: "p2", nome: "Investitore Finto", capitale: 60000 },
    ];
    expect(confrontoCapitali(posizioni, apporti)).toEqual([{ contattoId: "p2", nome: "Investitore Finto", posizioni: 60000, libroCassa: 50000 }]);
  });
});

describe("prospetto di ripartizione", () => {
  const partecipanti: PartecipanteRipartizione[] = [
    { id: "pos-1", nome: "Socio Esempio · Quota dell'utile", formula: "quota_utile", capitaleVersato: 80000, quota: 0.5 },
    { id: "pos-2", nome: "Investitore Finto · Quota dell'utile", formula: "quota_utile", capitaleVersato: 60000, quota: 0.5 },
  ];
  const libro = { saldo: 200000, bloccato: 10000, disponibile: 190000, speso: 210000, incassato: 260000 };
  const prestiti = [{ contattoId: "p1", nome: "Socio Esempio", importo: 1000 }];

  it("la cassa è il disponibile del libro cassa; le spese di tasca rientrano per prime, senza interessi", () => {
    const p = componiProspetto({ partecipanti, prestitiDiTasca: prestiti, libro, cassaScritta: null, impostaUtile: 0.24 });
    expect(p.fonteCassa).toBe("libro_cassa");
    expect(p.cassaDaRipartire).toBe(190000);
    expect(p.rettifica).toBeNull();
    expect(p.input?.partecipanti.map((x) => x.id)).toEqual(["pos-1", "pos-2", "tasca:p1"]);
    expect(p.risultato).toEqual(ripartisciOperazione({ cassaFinale: 190000, partecipanti: p.input?.partecipanti ?? [] }));
    const tasca = p.risultato?.righe.find((r) => r.id === "tasca:p1");
    expect(tasca).toMatchObject({ capitaleRestituito: 1000, interessi: 0, quotaUtile: 0, totale: 1000 });
    // 190.000 - 1.000 di tasca - 140.000 di capitali = 49.000 di utile, metà per uno.
    expect(p.risultato?.utile).toBe(49000);
    expect(p.risultato?.righe.find((r) => r.id === "pos-1")).toMatchObject({ capitaleRestituito: 80000, quotaUtile: 24500, totale: 104500 });
  });

  it("utile dell'operazione dal libro cassa e imposta stimata dall'aliquota dei parametri", () => {
    const p = componiProspetto({ partecipanti, prestitiDiTasca: [], libro, cassaScritta: null, impostaUtile: 0.24 });
    expect(p.utileOperazione).toBe(50000);
    expect(p.imposta).toBe(12000);
    expect(p.utileNetto).toBe(38000);
    const senzaParametri = componiProspetto({ partecipanti, prestitiDiTasca: [], libro, cassaScritta: null, impostaUtile: null });
    expect(senzaParametri.imposta).toBeNull();
    expect(senzaParametri.utileNetto).toBeNull();
  });

  it("la cassa scritta a mano porta la rettifica; senza libro cassa e senza cassa non si calcola", () => {
    const p = componiProspetto({ partecipanti, prestitiDiTasca: [], libro, cassaScritta: 200000, impostaUtile: 0.24 });
    expect(p.fonteCassa).toBe("scritta");
    expect(p.rettifica).toBe(10000);
    const vuoto = componiProspetto({ partecipanti, prestitiDiTasca: [], libro: null, cassaScritta: null, impostaUtile: 0.24 });
    expect(vuoto.input).toBeNull();
    expect(vuoto.risultato).toBeNull();
    expect(vuoto.utileOperazione).toBeNull();
  });

  it("salvato e riletto dal database (JSON), il motore di oggi dà lo stesso risultato", () => {
    const p = componiProspetto({ partecipanti, prestitiDiTasca: prestiti, libro, cassaScritta: null, impostaUtile: 0.24 });
    const salvato = JSON.parse(JSON.stringify(prospettoDaSalvare(p, { libro, prestitiDiTasca: prestiti, parametriEsempio: true, calcolatoIl: "2026-06-15T10:00:00Z" })));
    const letto = leggiProspetto(salvato);
    expect(letto.coerente).toBe(true);
    expect(letto.cassaDaRipartire).toBe(190000);
    expect(letto.libro).toEqual(libro);
    expect(letto.prestitiDiTasca).toEqual(prestiti);
    expect(letto.imposte).toEqual({ aliquota: 0.24, imposta: 12000, utileNetto: 38000, parametriEsempio: true });
    expect(letto.ipotesi.length).toBeGreaterThan(0);
  });

  it("un risultato salvato diverso da quello del motore non è coerente; senza risultato si rifà", () => {
    const p = componiProspetto({ partecipanti, prestitiDiTasca: [], libro, cassaScritta: null, impostaUtile: 0.24 });
    const salvato = JSON.parse(JSON.stringify(prospettoDaSalvare(p, { libro, prestitiDiTasca: [], parametriEsempio: false, calcolatoIl: "2026-06-15T10:00:00Z" })));
    salvato.risultato.righe[0].quotaUtile += 100;
    expect(leggiProspetto(salvato).coerente).toBe(false);
    delete salvato.risultato;
    const rifatto = leggiProspetto(salvato);
    expect(rifatto.coerente).toBeNull();
    expect(rifatto.risultato?.utile).toBe(50000);
    expect(leggiProspetto({ righe: [] }).risultato).toBeNull();
    expect(leggiProspetto("non è un oggetto").risultato).toBeNull();
  });

  it("si salva con l'operazione in vendita o chiusa", () => {
    expect(STATI_OPERAZIONE.filter(siSalvaIlProspetto)).toEqual(["in_vendita", "chiusa"]);
  });
});

describe("rubrica per le scelte", () => {
  it("le persone in gruppi per categoria, le altre in fondo", () => {
    const gruppi = opzioniContatti([
      { id: "1", nome: "Geometra Finto", categorie: ["tecnico"] },
      { id: "2", nome: "Notaio Esempio", categorie: ["notaio"] },
      { id: "3", nome: "Persona Prova", categorie: [] },
    ]);
    expect(gruppi[0]).toEqual({
      gruppo: "Tecnici, notai e professionisti",
      opzioni: [
        { valore: "1", etichetta: "Geometra Finto" },
        { valore: "2", etichetta: "Notaio Esempio" },
      ],
    });
    expect(gruppi.at(-1)?.opzioni).toEqual([{ valore: "3", etichetta: "Persona Prova" }]);
  });
});
