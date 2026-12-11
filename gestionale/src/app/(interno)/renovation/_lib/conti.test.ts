// Prove dei conti del modulo Renovation sui parametri di esempio: ogni atteso si ricava dal motore
// (@/conti) e dagli stessi parametri, così le prove restano vere se i valori di esempio cambiano.
import { describe, expect, it } from "vitest";
import {
  aggiungiMesi,
  feeNetta,
  feeProgrammaInvestitori,
  feeProjectManagement,
  PARAMETRI_ESEMPIO,
  totaliConIva,
  tranche,
  type ParametriRenovation,
} from "@/conti";
import {
  calcolaFee,
  compensiPartner,
  controllaVoci,
  feeDiListino,
  fuoriListinoDi,
  imponibileDi,
  incaricoDaOfferta,
  NESSUN_ACQUISTO,
  percentualeDi,
  prezzoDiListino,
  primoErrore,
  regolaProjectManagement,
  rigaDiListino,
  righeDiListino,
  riepilogoTranche,
  scalatiDa,
  scostamentoFee,
  servizioIncaricoDa,
  totaliOfferta,
  trancheDiFee,
  verificaProjectManagement,
  vociDaOffrire,
  type RigaPerConti,
} from "./conti";

const R: ParametriRenovation = PARAMETRI_ESEMPIO.renovation;
const ADVISORY = R.advisoryPreliminare;
const PACCHETTO = R.pacchettoPreventiviComputo;
/** Un budget sopra la prima soglia degli scaglioni, così la fee non è la minima. */
const BUDGET = (R.projectManagement.scaglioni[0]?.fino ?? 100_000) + 100_000;

describe("voci del listino", () => {
  it("la call è gratuita: zero vero, non un dato mancante", () => {
    const { riga, controlli } = rigaDiListino("call", { budgetLavori: null, prezzoVendita: null, scalati: NESSUN_ACQUISTO }, R);
    expect(controlli).toEqual([]);
    expect(riga).toMatchObject({ servizio: "call", importo: 0, scalabile: false });
  });

  it("advisory e pacchetto hanno il prezzo del listino e si scalano dalla fee", () => {
    const advisory = rigaDiListino("advisory", { budgetLavori: null, prezzoVendita: null, scalati: NESSUN_ACQUISTO }, R).riga;
    const pacchetto = rigaDiListino("pacchetto", { budgetLavori: null, prezzoVendita: null, scalati: NESSUN_ACQUISTO }, R).riga;
    expect(advisory).toMatchObject({ servizio: "advisory", importo: ADVISORY, scalabile: true });
    expect(pacchetto).toMatchObject({ servizio: "pacchetto_preventivi", importo: PACCHETTO, scalabile: true });
    expect(prezzoDiListino(R, "advisory")).toBe(ADVISORY);
  });

  it("il project management senza budget non inventa una fee", () => {
    const esito = rigaDiListino("project_management", { budgetLavori: null, prezzoVendita: null, scalati: NESSUN_ACQUISTO }, R);
    expect(esito.riga).toBeNull();
    expect(primoErrore(esito.controlli)).toMatch(/budget lavori/);
  });

  it("il project management porta la fee a scaglioni già scalata", () => {
    const scalati = { advisory: ADVISORY, pacchetto: PACCHETTO };
    const esito = rigaDiListino("project_management", { budgetLavori: BUDGET, prezzoVendita: null, scalati }, R);
    const attesa = feeNetta(feeProjectManagement(BUDGET, R).fee, scalati).feeNetta;
    expect(esito.riga?.importo).toBe(attesa);
    expect(esito.riga?.scalabile).toBe(false);
    expect(esito.riga?.descrizione).toMatch(/meno advisory e pacchetto/);
  });

  it("il programma investitori vuole il prezzo di vendita stimato", () => {
    expect(primoErrore(rigaDiListino("programma_investitori", { budgetLavori: null, prezzoVendita: null, scalati: NESSUN_ACQUISTO }, R).controlli)).toMatch(
      /prezzo di vendita/,
    );
    const esito = rigaDiListino("programma_investitori", { budgetLavori: null, prezzoVendita: 300_000, scalati: NESSUN_ACQUISTO }, R);
    expect(esito.riga?.importo).toBe(feeProgrammaInvestitori(300_000, R));
  });

  it("con il listino rotto nessuna riga e un errore chiaro, mai un'eccezione", () => {
    const rotto = { ...R, projectManagement: { scaglioni: [], minimo: -1 } } as unknown as ParametriRenovation;
    const esito = rigaDiListino("project_management", { budgetLavori: BUDGET, prezzoVendita: null, scalati: NESSUN_ACQUISTO }, rotto);
    expect(esito.riga).toBeNull();
    expect(primoErrore(esito.controlli)).not.toBeNull();
    const senzaPrezzo = { ...R, advisoryPreliminare: undefined } as unknown as ParametriRenovation;
    expect(rigaDiListino("advisory", { budgetLavori: null, prezzoVendita: null, scalati: NESSUN_ACQUISTO }, senzaPrezzo).riga).toBeNull();
  });
});

describe("offerta dal listino", () => {
  const tutte = ["programma_investitori", "project_management", "pacchetto", "advisory", "call"] as const;

  it("le voci stanno nell'ordine del listino, qualunque sia l'ordine scelto", () => {
    const { righe, controlli } = righeDiListino(tutte, { budgetLavori: BUDGET, prezzoVendita: 200_000, acquistati: NESSUN_ACQUISTO }, R);
    expect(primoErrore(controlli)).toBeNull();
    expect(righe.map((r) => r.servizio)).toEqual(["call", "advisory", "pacchetto_preventivi", "project_management", "programma_investitori"]);
  });

  it("advisory, pacchetto e project management insieme fanno la fee di listino: niente si paga due volte", () => {
    const { righe } = righeDiListino(["advisory", "pacchetto", "project_management"], { budgetLavori: BUDGET, prezzoVendita: null, acquistati: NESSUN_ACQUISTO }, R);
    expect(imponibileDi(righe)).toBe(feeProjectManagement(BUDGET, R).fee);
  });

  it("si scala anche ciò che il cliente ha già acquistato in un'offerta di prima", () => {
    const acquistati = { advisory: ADVISORY, pacchetto: 0 };
    const { righe } = righeDiListino(["project_management"], { budgetLavori: BUDGET, prezzoVendita: null, acquistati }, R);
    expect(righe[0]?.importo).toBe(feeNetta(feeProjectManagement(BUDGET, R).fee, acquistati).feeNetta);
  });

  it("totali con l'IVA del listino, con l'etichetta della stima fiscale", () => {
    const righe = [{ importo: 1000 }, { importo: 250.5 }];
    const totali = totaliOfferta(righe, R.iva);
    expect(totali).toEqual(totaliConIva(1250.5, R.iva));
    expect(totali.etichettaFiscale).toMatch(/commercialista/);
    expect(totaliOfferta([], R.iva).imponibile).toBe(0);
  });

  it("la verifica dice quando la voce di project management non torna più col budget", () => {
    const { righe } = righeDiListino(["advisory", "project_management"], { budgetLavori: BUDGET, prezzoVendita: null, acquistati: NESSUN_ACQUISTO }, R);
    expect(verificaProjectManagement(righe, BUDGET, NESSUN_ACQUISTO, R)).toMatchObject({ coerente: true, scalati: ADVISORY });
    const cambiato = verificaProjectManagement(righe, BUDGET + 50_000, NESSUN_ACQUISTO, R);
    expect(cambiato?.coerente).toBe(false);
    expect(cambiato?.attesa).toBe(feeNetta(feeProjectManagement(BUDGET + 50_000, R).fee, { advisory: ADVISORY, pacchetto: 0 }).feeNetta);
    expect(verificaProjectManagement(righe, null, NESSUN_ACQUISTO, R)?.attesa).toBeNull();
    expect(verificaProjectManagement([{ servizio: "call", importo: 0, scalabile: false }], BUDGET, NESSUN_ACQUISTO, R)).toBeNull();
  });

  it("una sola voce di project management; il programma investitori senza altre voci a pagamento", () => {
    const pm: RigaPerConti = { servizio: "project_management", importo: 10_000, scalabile: false };
    const programma: RigaPerConti = { servizio: "programma_investitori", importo: 8000, scalabile: false };
    const call: RigaPerConti = { servizio: "call", importo: 0, scalabile: false };
    expect(controllaVoci([pm, { servizio: "advisory", importo: ADVISORY, scalabile: true }, call])).toEqual([]);
    expect(primoErrore(controllaVoci([pm, { ...pm, importo: 500 }]))).toMatch(/una sola/);
    expect(controllaVoci([programma, call])).toEqual([]);
    expect(primoErrore(controllaVoci([programma, { servizio: "advisory", importo: ADVISORY, scalabile: true }]))).toMatch(/offerta a sé/);
    expect(primoErrore(controllaVoci([programma, pm]))).toMatch(/offerta a sé/);
    expect(primoErrore(controllaVoci([programma, { ...programma, importo: 100 }]))).toMatch(/una sola/);
  });

  it("gli scalati sommano le righe scalabili e gli acquisti di prima", () => {
    const righe: RigaPerConti[] = [
      { servizio: "advisory", importo: 300, scalabile: true },
      { servizio: "advisory", importo: 100, scalabile: false },
      { servizio: "pacchetto_preventivi", importo: 650, scalabile: true },
    ];
    expect(scalatiDa(righe, { advisory: 50, pacchetto: 0 })).toEqual({ advisory: 350, pacchetto: 650 });
  });
});

describe("incarico dall'offerta accettata", () => {
  it("project management con l'advisory nella stessa offerta: la fee concordata è tutta l'offerta, nelle tranche del listino", () => {
    const { righe } = righeDiListino(["advisory", "project_management"], { budgetLavori: BUDGET, prezzoVendita: null, acquistati: NESSUN_ACQUISTO }, R);
    const incarico = incaricoDaOfferta(righe, { budgetLavori: BUDGET, acquistati: NESSUN_ACQUISTO }, R);
    if (incarico.servizio === null) throw new Error("atteso un incarico");
    const fee = feeProjectManagement(BUDGET, R).fee;
    expect(incarico.servizio).toBe("project_management");
    expect(incarico.feeCalcolata).toBe(fee);
    // L'advisory di questa offerta non è «già pagato»: lo fatturano le tranche, dentro la fee.
    expect(incarico.scomputo).toBe(0);
    expect(incarico.feeConcordata).toBe(imponibileDi(righe));
    expect(incarico.feeConcordata).toBe(fee);
    expect(incarico.tranche.map((t) => t.importo)).toEqual(tranche(fee, R.tranche).importi);
    expect(incarico.tranche.map((t) => t.percentuale)).toEqual(R.tranche);
    expect(imponibileDi(incarico.tranche)).toBe(imponibileDi(righe));
    expect(scostamentoFee({ ...incarico, fuoriListino: fuoriListinoDi(righe, "project_management") })).toBeNull();
  });

  it("project management con l'advisory comprato prima: scomputo e fee netta", () => {
    const acquistati = { advisory: ADVISORY, pacchetto: 0 };
    const { righe } = righeDiListino(["project_management"], { budgetLavori: BUDGET, prezzoVendita: null, acquistati }, R);
    const incarico = incaricoDaOfferta(righe, { budgetLavori: BUDGET, acquistati }, R);
    if (incarico.servizio === null) throw new Error("atteso un incarico");
    const fee = feeProjectManagement(BUDGET, R).fee;
    const netta = feeNetta(fee, acquistati).feeNetta;
    expect(incarico).toMatchObject({ feeCalcolata: fee, scomputo: ADVISORY, feeConcordata: netta });
    expect(incarico.tranche.map((t) => t.importo)).toEqual(tranche(netta, R.tranche).importi);
    expect(scostamentoFee({ ...incarico, fuoriListino: fuoriListinoDi(righe, "project_management") })).toBeNull();
  });

  it("project management e una voce scritta a mano: la voce sta nella fee concordata e nelle tranche", () => {
    const { righe: listino } = righeDiListino(["project_management"], { budgetLavori: BUDGET, prezzoVendita: null, acquistati: NESSUN_ACQUISTO }, R);
    const righe: RigaPerConti[] = [...listino, { servizio: "altro", importo: 200, scalabile: false }];
    const incarico = incaricoDaOfferta(righe, { budgetLavori: BUDGET, acquistati: NESSUN_ACQUISTO }, R);
    if (incarico.servizio === null) throw new Error("atteso un incarico");
    const fee = feeProjectManagement(BUDGET, R).fee;
    expect(incarico).toMatchObject({ servizio: "project_management", feeCalcolata: fee, scomputo: 0, feeConcordata: imponibileDi(righe) });
    expect(imponibileDi(incarico.tranche)).toBe(imponibileDi(righe));
    expect(incarico.tranche.map((t) => t.importo)).toEqual(tranche(imponibileDi(righe), R.tranche).importi);
    // Listino meno scalati, più la voce fuori listino, è la fee concordata: nessuno scostamento.
    expect(fuoriListinoDi(righe, "project_management")).toBe(200);
    expect(scostamentoFee({ ...incarico, fuoriListino: 200 })).toBeNull();
    // Una fee concordata diversa (un accordo firmato) si segnala, con quanto dà il listino.
    expect(scostamentoFee({ ...incarico, feeConcordata: fee, fuoriListino: 200 })).toBe(imponibileDi(righe));
    expect(scostamentoFee({ ...incarico, feeCalcolata: null, fuoriListino: 200 })).toBeNull();
  });

  it("advisory e pacchetto insieme: un incarico che li fattura tutti e due", () => {
    const { righe } = righeDiListino(["advisory", "pacchetto"], { budgetLavori: null, prezzoVendita: null, acquistati: NESSUN_ACQUISTO }, R);
    const incarico = incaricoDaOfferta(righe, { budgetLavori: null, acquistati: NESSUN_ACQUISTO }, R);
    if (incarico.servizio === null) throw new Error("atteso un incarico");
    const tutto = imponibileDi([{ importo: ADVISORY }, { importo: PACCHETTO }]);
    expect(incarico).toMatchObject({ servizio: "pacchetto_preventivi", feeCalcolata: tutto, scomputo: 0, feeConcordata: tutto });
    expect(incarico.tranche).toEqual([{ numero: 1, descrizione: "Saldo della fee", percentuale: 1, importo: tutto }]);
    expect(fuoriListinoDi(righe, "pacchetto_preventivi")).toBe(0);
  });

  it("advisory da sola: una tranche con tutto il prezzo", () => {
    const incarico = incaricoDaOfferta([{ servizio: "advisory", importo: ADVISORY, scalabile: true }], { budgetLavori: null, acquistati: NESSUN_ACQUISTO }, R);
    if (incarico.servizio === null) throw new Error("atteso un incarico");
    expect(incarico).toMatchObject({ servizio: "advisory", feeCalcolata: ADVISORY, scomputo: 0, feeConcordata: ADVISORY });
    expect(incarico.tranche).toEqual([{ numero: 1, descrizione: "Saldo della fee", percentuale: 1, importo: ADVISORY }]);
  });

  it("voci che l'incarico non saprebbe fatturare: nessun incarico e la regola", () => {
    const pm: RigaPerConti = { servizio: "project_management", importo: 10_000, scalabile: false };
    const due = incaricoDaOfferta([pm, pm], { budgetLavori: BUDGET, acquistati: NESSUN_ACQUISTO }, R);
    expect(due.servizio).toBeNull();
    expect(primoErrore(due.controlli)).toMatch(/una sola/);
    const misto = incaricoDaOfferta(
      [{ servizio: "programma_investitori", importo: 8000, scalabile: false }, { servizio: "advisory", importo: ADVISORY, scalabile: true }],
      { budgetLavori: null, acquistati: NESSUN_ACQUISTO },
      R,
    );
    expect(misto.servizio).toBeNull();
    expect(primoErrore(misto.controlli)).toMatch(/offerta a sé/);
  });

  it("programma investitori: la fee si conosce con il prezzo finale, niente tranche per ora", () => {
    const incarico = incaricoDaOfferta([{ servizio: "programma_investitori", importo: 8000, scalabile: false }], { budgetLavori: null, acquistati: NESSUN_ACQUISTO }, R);
    expect(incarico).toMatchObject({ servizio: "programma_investitori", feeCalcolata: 8000, feeConcordata: null, tranche: [] });
  });

  it("un'offerta con la sola call non dà un incarico", () => {
    const incarico = incaricoDaOfferta([{ servizio: "call", importo: 0, scalabile: false }], { budgetLavori: null, acquistati: NESSUN_ACQUISTO }, R);
    expect(incarico.servizio).toBeNull();
    expect(primoErrore(incarico.controlli)).toMatch(/servizi da incarico/);
    expect(servizioIncaricoDa([{ servizio: "altro" }])).toBeNull();
  });

  it("fee di listino: dal budget, dal prezzo di vendita, o quella dell'offerta", () => {
    expect(feeDiListino("project_management", { budgetLavori: BUDGET, prezzoVendita: null, attuale: null }, R).fee).toBe(feeProjectManagement(BUDGET, R).fee);
    expect(feeDiListino("project_management", { budgetLavori: null, prezzoVendita: null, attuale: 5 }, R).fee).toBeNull();
    expect(feeDiListino("programma_investitori", { budgetLavori: null, prezzoVendita: 250_000, attuale: null }, R).fee).toBe(feeProgrammaInvestitori(250_000, R));
    expect(feeDiListino("advisory", { budgetLavori: null, prezzoVendita: null, attuale: 300 }, R).fee).toBe(300);
  });

  it("le tranche vogliono la fee: senza, un errore e nessuna tranche", () => {
    const esito = trancheDiFee(null, "project_management", R);
    expect(esito.tranche).toEqual([]);
    expect(primoErrore(esito.controlli)).toMatch(/fee concordata/);
  });

  it("la frazione di una tranche scritta a mano, solo se ha senso", () => {
    expect(percentualeDi(3000, 10000)).toBe(0.3);
    expect(percentualeDi(1, 3)).toBe(0.333333);
    expect(percentualeDi(12000, 10000)).toBeNull();
    expect(percentualeDi(100, null)).toBeNull();
    expect(percentualeDi(100, 0)).toBeNull();
  });

  it("il riepilogo delle tranche confronta la somma con la fee concordata", () => {
    const righe = [
      { importo: 3000, stato: "incassata" },
      { importo: 4000, stato: "fatturata" },
      { importo: 2500, stato: "da_fatturare" },
    ];
    expect(riepilogoTranche(righe, 10000)).toEqual({ totale: 9500, incassato: 3000, fatturato: 4000, daFatturare: 2500, daIncassare: 6500, differenza: 500 });
    // Al centesimo, senza gli errori della virgola mobile.
    expect(riepilogoTranche([{ importo: 0.1, stato: "incassata" }, { importo: 0.2, stato: "fatturata" }, { importo: 0.1, stato: "da_fatturare" }], 0.4).daIncassare).toBe(0.3);
    expect(riepilogoTranche(righe, null).differenza).toBeNull();
  });
});

describe("compenso del partner", () => {
  it("la percentuale della nostra fee per le tranche entro i mesi dalla segnalazione", () => {
    const segnalazione = "2026-03-15";
    const limite = aggiungiMesi(segnalazione, R.partner.mesi);
    const righe = [
      { numero: 1, importo: 3000, scadenza: "2026-04-01" },
      { numero: 2, importo: 4000, scadenza: limite },
      { numero: 3, importo: 3000, scadenza: aggiungiMesi(limite, 1) },
      { numero: 4, importo: 1000, scadenza: null },
    ];
    const esito = compensiPartner(righe, segnalazione, R);
    expect(esito.scadenza).toBe(limite);
    expect(esito.righe.map((r) => r.rientra)).toEqual([true, true, false, null]);
    expect(esito.righe[3]?.compenso).toBeNull();
    expect(esito.righe[2]?.compenso).toBe(0);
    expect(esito.totale).toBe(imponibileDi([{ importo: 3000 * R.partner.percentuale }, { importo: 4000 * R.partner.percentuale }]));
    expect(esito.percentuale).toBe(R.partner.percentuale);
    expect(esito.mesi).toBe(R.partner.mesi);
  });

  it("senza data di segnalazione non si giudica nessuna tranche", () => {
    const esito = compensiPartner([{ numero: 1, importo: 3000, scadenza: "2026-04-01" }], null, R);
    expect(esito.righe[0]).toEqual({ numero: 1, compenso: null, rientra: null });
    expect(esito.totale).toBe(0);
    expect(esito.scadenza).toBeNull();
  });
});

describe("calcolatore della fee", () => {
  it("scaglioni, minimo, scalati, tranche e IVA dal motore", () => {
    const conto = calcolaFee(BUDGET, { advisory: true, pacchetto: true }, R);
    const fee = feeProjectManagement(BUDGET, R);
    expect(conto.fee).toEqual(fee);
    expect(conto.netta).toEqual(feeNetta(fee.fee, { advisory: ADVISORY, pacchetto: PACCHETTO }));
    expect(conto.scalati).toBe(imponibileDi([{ importo: ADVISORY }, { importo: PACCHETTO }]));
    expect(conto.rate.map((r) => r.importo)).toEqual(tranche(conto.netta?.feeNetta ?? null, R.tranche).importi);
    expect(conto.totali?.imponibile).toBe(conto.netta?.feeNetta);
    expect(conto.rate[0]?.totali.iva).toBe(totaliConIva(conto.rate[0]?.importo ?? null, R.iva).iva);
  });

  it("i totali sono la somma delle tranche, ognuna con la sua IVA: la riga dei totali torna al centesimo", () => {
    // Budget diversi, perché l'arrotondamento dell'IVA tranche per tranche cambia con gli importi.
    for (const budget of [BUDGET, BUDGET + 12_345.67, 271_828.18, 1_000_003]) {
      const conto = calcolaFee(budget, { advisory: true, pacchetto: false }, R);
      const somma = (valori: (number | null)[]) => Math.round(valori.reduce<number>((s, v) => s + (v ?? 0), 0) * 100);
      expect(Math.round((conto.totali?.iva ?? Number.NaN) * 100), `budget ${budget}`).toBe(somma(conto.rate.map((r) => r.totali.iva)));
      expect(Math.round((conto.totali?.totale ?? Number.NaN) * 100), `budget ${budget}`).toBe(somma(conto.rate.map((r) => r.totali.totale)));
      expect(Math.round((conto.totali?.imponibile ?? Number.NaN) * 100), `budget ${budget}`).toBe(somma(conto.rate.map((r) => r.importo)));
    }
  });

  it("un budget piccolo prende la fee minima", () => {
    const conto = calcolaFee(1000, { advisory: false, pacchetto: false }, R);
    expect(conto.fee.minimoApplicato).toBe(true);
    expect(conto.fee.fee).toBe(R.projectManagement.minimo);
  });

  it("senza budget: niente fee, niente tranche, l'errore del motore", () => {
    const conto = calcolaFee(null, { advisory: false, pacchetto: false }, R);
    expect(conto.netta).toBeNull();
    expect(conto.scalati).toBeNull();
    expect(conto.rate).toEqual([]);
    expect(primoErrore(conto.controlli)).toMatch(/budget/);
  });
});

describe("voci da offrire", () => {
  it("tutte le voci dell'offerta, nell'ordine del listino, con il prezzo scritto", () => {
    const voci = vociDaOffrire(R);
    expect(voci.map((v) => v.voce)).toEqual(["call", "advisory", "pacchetto", "project_management", "programma_investitori"]);
    expect(voci.every((v) => v.disponibile)).toBe(true);
    expect(voci[0]?.prezzo).toBe("Gratuita");
    expect(voci[1]?.prezzo).toContain("IVA");
  });

  it("gli scaglioni in parole sono quelli dei parametri, marginali, con il minimo", () => {
    const conScaglioni: ParametriRenovation = {
      ...R,
      projectManagement: { minimo: 1000, scaglioni: [{ fino: 100_000, aliquota: 0.1 }, { fino: 200_000, aliquota: 0.05 }, { fino: null, aliquota: 0.02 }] },
    };
    // Gli importi hanno lo spazio che non va a capo prima di «€»: si confronta con gli spazi normali.
    const piano = (testo: string | null) => testo?.replace(/[\u00a0\u202f]/g, " ") ?? null;
    expect(piano(regolaProjectManagement(conScaglioni))).toBe("10% fino a 100.000 €, 5% da 100.000 € a 200.000 €, 2% oltre 200.000 €; minimo 1.000 €");
    expect(piano(regolaProjectManagement({ ...R, projectManagement: { minimo: 500, scaglioni: [{ fino: null, aliquota: 0.07 }] } }))).toBe("7% di tutto il budget; minimo 500 €");
  });

  it("con i parametri che mancano la voce non si offre (mai un prezzo inventato)", () => {
    const rotti = { ...R, advisoryPreliminare: undefined, projectManagement: { minimo: 1000, scaglioni: [] }, programmaInvestitori: 2 } as unknown as ParametriRenovation;
    const voci = vociDaOffrire(rotti);
    const di = (voce: string) => voci.find((v) => v.voce === voce);
    expect(di("advisory")).toMatchObject({ disponibile: false, prezzo: "Prezzo mancante" });
    expect(di("project_management")).toMatchObject({ disponibile: false, prezzo: "Scaglioni mancanti" });
    expect(di("programma_investitori")).toMatchObject({ disponibile: false, prezzo: "Percentuale mancante" });
    expect(di("pacchetto")?.disponibile).toBe(true);
    expect(regolaProjectManagement(rotti)).toBeNull();
  });
});
