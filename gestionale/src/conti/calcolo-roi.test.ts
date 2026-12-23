import { describe, expect, it } from "vitest";
import { calcolaRoi, esitoDaRoi, ETICHETTE_ESITO, type InputCalcoloRoi, type RisultatoCalcoloRoi } from "./calcolo-roi";
import { REGIMI_ACQUISTO, type AccontoOpere, type ParametriCalcoloRoi } from "./parametri";
import { PARAMETRI_ESEMPIO } from "./parametri-esempio";
import { ETICHETTA_STIMA_FISCALE, SCENARI_ROI } from "./tipi";
import type { UnitaFinale } from "./vendite";

const PARAMETRI: ParametriCalcoloRoi = PARAMETRI_ESEMPIO;

// Un caso inventato, diverso dalle prove di accettazione. Con i parametri di esempio: provvigioni
// 3% e 2%, tasso 3,5%, acconto opere 80%, soglie 22% e 18%, imposta sull'utile 24%, BEST +3% ai 2.500.
const BASE: InputCalcoloRoi = {
  immobile: "Quadrilocale di prova, Via Finta 3",
  superfici: { commerciali: 100 },
  regime: "privato_seconda_casa",
  renditaCatastale: 800,
  canale: "mercato_libero",
  prezzoAcquisto: 100000,
  durataMesi: { target: 12, migliore: 10 },
  notaioOneriAsta: 2000,
  opere: 80000,
  imprevisti: { target: 6000, migliore: 4000 },
  tecnicoPratiche: 6000,
  altriCosti: {
    condominio: 500,
    comuneCatasto: 300,
    costiMutuo: 0,
    utenzeVolture: 200,
    assicurazione: 200,
    avvocato: 0,
    stagingRenderPulizie: 800,
    altroForfait: 1000,
  },
  unitaFinali: [{ nome: "Unità unica", mq: 100, prezzo: 260000 }],
};

const codici = (risultato: RisultatoCalcoloRoi): string[] => risultato.controlli.map((controllo) => controllo.codice);
const errori = (risultato: RisultatoCalcoloRoi): string[] =>
  risultato.controlli.filter((controllo) => controllo.livello === "errore").map((controllo) => controllo.messaggio);

// Numeri a caso ma ripetibili (sempre gli stessi a ogni giro): se una prova fallisce, si rifà uguale.
function generatore(seme: number): () => number {
  let stato = seme >>> 0;
  return () => {
    stato = (stato + 0x6d2b79f5) >>> 0;
    let t = stato;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Un valore che nella prova deve esserci: se è null la prova fallisce dicendo quale. */
function presente(valore: number | null | undefined, cosa = "il valore"): number {
  if (valore === null || valore === undefined) throw new Error(`${cosa} è null: doveva essere calcolato`);
  return valore;
}

describe("Calcolo ROI: le voci e le formule del foglio", () => {
  const risultato = calcolaRoi(BASE, PARAMETRI);
  const target = risultato.scenari.target;
  const migliore = risultato.scenari.migliore;
  // Imposte: rendita 800 × 126 × 9% = 9.072, più 100 di fisse.
  const IMPOSTE = 800 * 126 * 0.09 + 100;
  // Quello che si anticipa nel TARGET: prezzo, imposte, agenzia, notaio, l'80% del cantiere (92.000), altri costi.
  const ANTICIPATO = 100000 + IMPOSTE + 3000 + 2000 + 92000 * 0.8 + 3000;

  it("i due scenari sono TARGET e BEST: il BEST è 260.000 × 1,03 per eccesso ai 2.500 = 270.000", () => {
    expect(Object.keys(risultato.scenari)).toEqual(["target", "migliore"]);
    expect(risultato.vendite.totali).toEqual({ target: 260000, migliore: 270000 });
    expect(target.vendita).toBe(260000);
    expect(migliore.vendita).toBe(270000);
  });

  it("le voci dello scenario TARGET", () => {
    expect(target.voci.prezzoAcquisto).toBe(100000);
    expect(target.voci.imposte).toBeCloseTo(IMPOSTE, 9); // 9.172
    expect(target.voci.provvigioneAcquisto).toBeCloseTo(100000 * 0.03, 9);
    expect(target.voci.notaioOneriAsta).toBe(2000);
    expect(target.voci.opere).toBe(80000);
    expect(target.voci.imprevisti).toBe(6000);
    expect(target.voci.tecnicoPratiche).toBe(6000);
    expect(target.voci.altriCosti).toBe(3000);
    expect(target.voci.provvigioneVendita).toBeCloseTo(260000 * 0.02, 9);
    expect(risultato.altriCosti.totale).toBe(3000);
  });

  it("acconto opere: pesa su opere, imprevisti e tecnico; gli altri costi restano al 100%", () => {
    expect(target.cantiere).toBe(92000);
    expect(target.accontoApplicato).toBe(0.8);
    expect(target.cantiereNonAnticipato).toBeCloseTo(92000 * 0.2, 9);
    // Oneri finanziari = quello che si anticipa × tasso × mesi / 12.
    expect(target.voci.oneriFinanziari).toBeCloseTo((ANTICIPATO * 0.035 * 12) / 12, 9);
  });

  it("spese totali = tutte le voci; utile = vendita − spese; ROI = utile / spese", () => {
    const somma = Object.entries(target.voci).reduce((totale, [nome, voce]) => totale + presente(voce, nome), 0);
    const spese = presente(target.speseTotali, "spese totali");
    expect(spese).toBeCloseTo(somma, 9);
    expect(spese).toBeCloseTo(100000 + IMPOSTE + 3000 + 2000 + 92000 + 3000 + 5200 + ANTICIPATO * 0.035, 9);
    expect(target.utile).toBeCloseTo(260000 - spese, 9);
    expect(target.roi).toBeCloseTo((260000 - spese) / spese, 12);
  });

  it("SERVONO (cash out) = quello che si anticipa + oneri: senza provvigione di vendita e senza il cantiere pagato dopo", () => {
    const oneri = presente(target.voci.oneriFinanziari);
    expect(target.cashOut).toBeCloseTo(ANTICIPATO + oneri, 9);
    expect(target.cashOut).toBeCloseTo(presente(target.speseTotali) - 5200 - 92000 * 0.2, 9);
  });

  it("ROE sul periodo, ROE annuo e ROE annuo netto dopo l'imposta sull'utile", () => {
    const utile = presente(migliore.utile, "utile");
    const cashOut = presente(migliore.cashOut, "cash out");
    expect(migliore.roePeriodo).toBeCloseTo(utile / cashOut, 12);
    expect(migliore.roeAnnuo).toBeCloseTo((1 + utile / cashOut) ** (12 / 10) - 1, 12);
    expect(migliore.impostaUtile).toBeCloseTo(utile * 0.24, 9);
    expect(migliore.utileNetto).toBeCloseTo(utile * 0.76, 9);
    expect(migliore.roeNettoAnnuo).toBeCloseTo((1 + (utile * 0.76) / cashOut) ** (12 / 10) - 1, 12);
    // Con 12 mesi il ROE annuo è quello del periodo.
    expect(target.roeAnnuo).toBeCloseTo(presente(target.roePeriodo), 12);
  });

  it("le due colonne usano i loro imprevisti, durate e vendite", () => {
    expect(migliore.voci.imprevisti).toBe(4000);
    expect(migliore.durataMesi).toBe(10);
    expect(migliore.voci.provvigioneVendita).toBeCloseTo(270000 * 0.02, 9);
    const anticipato = 100000 + IMPOSTE + 3000 + 2000 + 90000 * 0.8 + 3000;
    expect(migliore.voci.oneriFinanziari).toBeCloseTo((anticipato * 0.035 * 10) / 12, 9);
  });

  it("prezzo d'acquisto e durata si possono scrivere per scenario; un numero solo vale in tutti e due", () => {
    const perScenario = calcolaRoi({ ...BASE, prezzoAcquisto: { target: 100000, migliore: 95000 }, durataMesi: 9 }, PARAMETRI);
    expect(perScenario.scenari.target.voci.prezzoAcquisto).toBe(100000);
    expect(perScenario.scenari.migliore.voci.prezzoAcquisto).toBe(95000);
    expect(perScenario.scenari.migliore.voci.provvigioneAcquisto).toBeCloseTo(95000 * 0.03, 9);
    for (const scenario of SCENARI_ROI) expect(perScenario.scenari[scenario].durataMesi).toBe(9);
    expect(perScenario.indicatori.prezzoAcquistoEuroMq).toEqual({ target: 1000, migliore: 950 });
  });

  it("porta l'etichetta fiscale, le date dei parametri e i parametri usati", () => {
    expect(risultato.etichettaFiscale).toBe(ETICHETTA_STIMA_FISCALE);
    expect(target.dettaglioImposte?.etichetta).toBe(ETICHETTA_STIMA_FISCALE);
    expect(risultato.parametriValidiDal).toEqual({ calcolo: "2026-01-01", vendite: "2026-01-01", imposte: "2026-01-01" });
    expect(risultato.parametri).toEqual({
      provvigioneAcquisto: 0.03,
      provvigioneVendita: 0.02,
      tassoDenaroAnnuo: 0.035,
      accontoOperePercentuale: 0.8,
      accontoOpereEuro: null,
      roiOffertaMax: 0.22,
      roiPrezzoLimite: 0.18,
      impostaUtile: 0.24,
      sogliaLavoriEuroMq: 750,
    });
  });

  it("dati completi: nessun errore; l'esito del calcolo è quello del TARGET", () => {
    expect(errori(risultato)).toEqual([]);
    // TARGET al 17,6%: sotto il 18%. BEST al 23,8%: sopra il 22%.
    expect(target.esito).toBe("sotto_target");
    expect(migliore.esito).toBe("in_target");
    expect(risultato.esito).toBe("sotto_target");
  });
});

describe("Calcolo ROI: i parametri di ogni calcolo", () => {
  it("quello che il calcolo non scrive viene dai predefiniti; quello che scrive li sostituisce", () => {
    const risultato = calcolaRoi(
      { ...BASE, parametri: { provvigioneVendita: 0, tassoDenaroAnnuo: 0, accontoOperePercentuale: 1, roiOffertaMax: 0.25 } },
      PARAMETRI,
    );
    const target = risultato.scenari.target;
    expect(target.voci.provvigioneVendita).toBe(0);
    expect(target.voci.oneriFinanziari).toBe(0);
    expect(target.accontoApplicato).toBe(1);
    // Tutto anticipato e senza provvigione di vendita: SERVONO = spese totali.
    expect(target.cashOut).toBeCloseTo(presente(target.speseTotali), 9);
    expect(target.voci.provvigioneAcquisto).toBeCloseTo(3000, 9);
    expect(risultato.parametri).toMatchObject({ provvigioneAcquisto: 0.03, provvigioneVendita: 0, roiOffertaMax: 0.25, roiPrezzoLimite: 0.18 });
  });

  it("acconto opere in euro: vince sulla percentuale, al più il 100% del cantiere", () => {
    const inEuro = calcolaRoi({ ...BASE, parametri: { accontoOpereEuro: 46000 } }, PARAMETRI).scenari;
    expect(inEuro.target.accontoApplicato).toBeCloseTo(46000 / 92000, 12);
    expect(inEuro.migliore.accontoApplicato).toBeCloseTo(46000 / 90000, 12);
    expect(inEuro.target.cantiereNonAnticipato).toBeCloseTo(46000, 9);
    const oltre = calcolaRoi({ ...BASE, parametri: { accontoOpereEuro: 500000 } }, PARAMETRI).scenari.target;
    expect(oltre.accontoApplicato).toBe(1);
    // Zero euro non sostituisce la percentuale; senza cantiere l'acconto in euro dà zero.
    expect(calcolaRoi({ ...BASE, parametri: { accontoOpereEuro: 0 } }, PARAMETRI).scenari.target.accontoApplicato).toBe(0.8);
    const senzaCantiere = calcolaRoi(
      { ...BASE, opere: 0, imprevisti: 0, tecnicoPratiche: 0, parametri: { accontoOpereEuro: 10000 } },
      PARAMETRI,
    );
    expect(senzaCantiere.scenari.target.accontoApplicato).toBe(0);
  });

  it("acconto opere predefinito a importo fisso: vale finché il calcolo non scrive una percentuale", () => {
    const parametri: ParametriCalcoloRoi = {
      ...PARAMETRI,
      calcolo: { ...PARAMETRI.calcolo, accontoOpere: { tipo: "importo", valore: 23000 } },
    };
    expect(calcolaRoi(BASE, parametri).scenari.target.accontoApplicato).toBeCloseTo(23000 / 92000, 12);
    expect(calcolaRoi({ ...BASE, parametri: { accontoOperePercentuale: 0.5 } }, parametri).scenari.target.accontoApplicato).toBe(0.5);
  });

  it("all'asta la provvigione d'acquisto predefinita è zero, ma il calcolo può scriverla", () => {
    expect(calcolaRoi({ ...BASE, canale: "asta" }, PARAMETRI).scenari.target.voci.provvigioneAcquisto).toBe(0);
    const scritta = calcolaRoi({ ...BASE, canale: "asta", parametri: { provvigioneAcquisto: 0.01 } }, PARAMETRI);
    expect(scritta.scenari.target.voci.provvigioneAcquisto).toBeCloseTo(1000, 9);
  });

  it("un parametro del calcolo scritto male è un errore: vale il predefinito e l'esito è incompleto", () => {
    const risultato = calcolaRoi({ ...BASE, parametri: { provvigioneVendita: 2, impostaUtile: "tanto" as never } }, PARAMETRI);
    expect(errori(risultato)).toEqual([
      "La provvigione di vendita di questo calcolo non è valida: deve essere una percentuale tra 0% e 100%. Vale il predefinito.",
      "L'aliquota dell'imposta sull'utile di questo calcolo non è valida: deve essere una percentuale tra 0% e 100%. Vale il predefinito.",
    ]);
    expect(risultato.parametri?.provvigioneVendita).toBe(0.02);
    expect(risultato.esito).toBe("incompleto");
    const soglie = calcolaRoi({ ...BASE, parametri: { roiPrezzoLimite: 0.3 } }, PARAMETRI);
    expect(errori(soglie)).toEqual(["In questo calcolo la soglia ROI del prezzo limite supera quella dell'offerta max."]);
  });
});

describe("Calcolo ROI: regimi e imposte", () => {
  it("senza regime vale privato seconda casa; un regime sconosciuto è un errore", () => {
    const { regime: _regime, ...senzaRegime } = BASE;
    expect(calcolaRoi(senzaRegime, PARAMETRI).regime).toBe("privato_seconda_casa");
    const sbagliato = calcolaRoi({ ...BASE, regime: "castello" as never }, PARAMETRI);
    expect(codici(sbagliato)).toContain("dati_non_validi");
    expect(sbagliato.esito).toBe("incompleto");
  });

  it("senza rendita le imposte sono stimate sul prezzo (senza minimo), con avviso", () => {
    const risultato = calcolaRoi({ ...BASE, renditaCatastale: null }, PARAMETRI);
    expect(risultato.scenari.target.voci.imposte).toBeCloseTo(100000 * 0.09 + 100, 9);
    expect(codici(risultato)).toContain("senza_rendita");
    // Su un prezzo piccolo il 9% sta sotto i 1.000 € del minimo: il foglio non lo applica alla stima.
    const piccolo = calcolaRoi({ ...BASE, renditaCatastale: null, prezzoAcquisto: 5000 }, PARAMETRI);
    expect(piccolo.scenari.target.voci.imposte).toBeCloseTo(5000 * 0.09 + 100, 9);
  });

  it("i quattro regimi del foglio", () => {
    const imposte = (regime: InputCalcoloRoi["regime"], renditaCatastale: number | null): number | null =>
      calcolaRoi({ ...BASE, regime, renditaCatastale }, PARAMETRI).scenari.target.voci.imposte;
    expect(imposte("privato_seconda_casa", 800)).toBeCloseTo(800 * 126 * 0.09 + 100, 9);
    expect(imposte("privato_seconda_casa", 50)).toBeCloseTo(1000 + 100, 9); // sotto il minimo
    expect(imposte("privato_prima_casa", 800)).toBeCloseTo(800 * 115.5 * 0.02 + 100, 9);
    expect(imposte("privato_prima_casa", null)).toBeCloseTo(100000 * 0.02 + 100, 9);
    expect(imposte("impresa_iva", 800)).toBeCloseTo(100000 * 0.1 + 600, 9);
    expect(imposte("impresa_iva_4", null)).toBeCloseTo(100000 * 0.04 + 600, 9);
  });

  it("«Impresa IVA 4%» funziona anche con parametri salvati prima che esistesse", () => {
    const { impresa_iva_4: _nuovo, ...vecchi } = PARAMETRI.imposte.regimi;
    const parametri = { ...PARAMETRI, imposte: { ...PARAMETRI.imposte, regimi: vecchi } } as ParametriCalcoloRoi;
    const risultato = calcolaRoi({ ...BASE, regime: "impresa_iva_4" }, parametri);
    expect(errori(risultato)).toEqual([]);
    expect(risultato.scenari.target.voci.imposte).toBeCloseTo(100000 * 0.04 + 600, 9);
  });

  it("a prezzo zero le imposte sono zero, come nel foglio", () => {
    const gratis = calcolaRoi({ ...BASE, prezzoAcquisto: 0 }, PARAMETRI);
    expect(gratis.scenari.target.voci.imposte).toBe(0);
    expect(gratis.scenari.target.roi).not.toBeNull();
  });
});

describe("Calcolo ROI: offerta max e prezzo limite (forma chiusa sul TARGET)", () => {
  const risultato = calcolaRoi(BASE, PARAMETRI);

  it("all'offerta max il ROI del TARGET vale la soglia", () => {
    const offertaMax = presente(risultato.offertaMax, "offerta max");
    const al = calcolaRoi({ ...BASE, prezzoAcquisto: offertaMax }, PARAMETRI);
    expect(Math.abs(presente(al.scenari.target.roi) - 0.22)).toBeLessThan(1e-12);
    expect(al.esito).toBe("in_target");
  });

  it("al prezzo limite il ROI del TARGET vale la soglia del limite, e il limite sta sopra l'offerta max", () => {
    const prezzoLimite = presente(risultato.prezzoLimite, "prezzo limite");
    const al = calcolaRoi({ ...BASE, prezzoAcquisto: prezzoLimite }, PARAMETRI);
    expect(Math.abs(presente(al.scenari.target.roi) - 0.18)).toBeLessThan(1e-12);
    expect(prezzoLimite).toBeGreaterThan(presente(risultato.offertaMax));
  });

  it("è la formula del foglio: con la rendita le imposte sono fisse, senza crescono col prezzo", () => {
    // mm = tasso × mesi / 12; con la rendita: aliquota 0, fisse 9.072 + 100.
    const mm = (0.035 * 12) / 12;
    const numeratore = 260000 / 1.22 - 92000 * (1 + mm * 0.8) - 3000 * (1 + mm) - 260000 * 0.02 - (1 + mm) * (9172 + 2000);
    expect(risultato.offertaMax).toBeCloseTo(numeratore / ((1 + mm) * (1 + 0 + 0.03)), 9);
    const senzaRendita = calcolaRoi({ ...BASE, renditaCatastale: null }, PARAMETRI);
    const numeratoreStima = 260000 / 1.22 - 92000 * (1 + mm * 0.8) - 3000 * (1 + mm) - 260000 * 0.02 - (1 + mm) * (100 + 2000);
    expect(senzaRendita.offertaMax).toBeCloseTo(numeratoreStima / ((1 + mm) * (1 + 0.09 + 0.03)), 9);
  });

  it("vale anche col registro sul prezzo e un minimo (società): sopra e sotto il minimo", () => {
    const input: InputCalcoloRoi = { ...BASE, regime: "societa", canale: "asta", renditaCatastale: null };
    const conti = calcolaRoi(input, PARAMETRI);
    for (const [prezzo, soglia] of [
      [conti.offertaMax, 0.22],
      [conti.prezzoLimite, 0.18],
    ] as const) {
      const al = calcolaRoi({ ...input, prezzoAcquisto: prezzo }, PARAMETRI);
      expect(Math.abs(presente(al.scenari.target.roi) - soglia)).toBeLessThan(1e-12);
    }
    // Un affare piccolo: l'offerta max cade dove il 9% è sotto i 1.000 € del minimo.
    const piccolo: InputCalcoloRoi = {
      ...input,
      opere: 20000,
      imprevisti: 2000,
      tecnicoPratiche: 2000,
      unitaFinali: [{ nome: "Box", prezzo: 45000 }],
    };
    const offertaMax = presente(calcolaRoi(piccolo, PARAMETRI).offertaMax);
    expect(offertaMax * 0.09).toBeLessThan(1000);
    const alPiccolo = calcolaRoi({ ...piccolo, prezzoAcquisto: offertaMax }, PARAMETRI).scenari.target;
    expect(alPiccolo.dettaglioImposte?.minimoApplicato).toBe(true);
    expect(Math.abs(presente(alPiccolo.roi) - 0.22)).toBeLessThan(1e-12);
  });

  it("non dipende dal prezzo inserito, e si calcola anche se il prezzo manca", () => {
    const senzaPrezzo = calcolaRoi({ ...BASE, prezzoAcquisto: null }, PARAMETRI);
    expect(senzaPrezzo.offertaMax).toBe(risultato.offertaMax);
    expect(senzaPrezzo.prezzoLimite).toBe(risultato.prezzoLimite);
    expect(senzaPrezzo.esito).toBe("incompleto");
    expect(codici(senzaPrezzo)).toContain("dati_mancanti");
    // Guarda il TARGET: cambiare il prezzo o i costi del BEST non la sposta.
    const altroBest = calcolaRoi({ ...BASE, imprevisti: { target: 6000, migliore: 0 }, durataMesi: { target: 12, migliore: 3 } }, PARAMETRI);
    expect(altroBest.offertaMax).toBe(risultato.offertaMax);
  });

  it("il ROI scende al crescere del prezzo (proprietà)", () => {
    let precedente = Number.POSITIVE_INFINITY;
    for (let prezzo = 1; prezzo <= 400000; prezzo += 12345) {
      const roi = calcolaRoi({ ...BASE, prezzoAcquisto: prezzo }, PARAMETRI).scenari.target.roi ?? Number.NaN;
      expect(roi).toBeLessThan(precedente);
      precedente = roi;
    }
  });

  it("se nemmeno gratis si arriva alla soglia il prezzo viene negativo, con l'avviso", () => {
    const caro = calcolaRoi({ ...BASE, opere: 400000 }, PARAMETRI);
    expect(presente(caro.offertaMax)).toBeLessThan(0);
    expect(presente(caro.prezzoLimite)).toBeLessThan(0);
    expect(codici(caro).filter((codice) => codice === "soglia_non_raggiungibile")).toHaveLength(1);
  });

  it("senza la durata del TARGET gli oneri contano zero, come una cella vuota nel foglio", () => {
    const senzaDurata = calcolaRoi({ ...BASE, durataMesi: { target: null, migliore: 10 } }, PARAMETRI);
    const tassoZero = calcolaRoi({ ...BASE, parametri: { tassoDenaroAnnuo: 0 } }, PARAMETRI);
    expect(senzaDurata.offertaMax).toBe(tassoZero.offertaMax);
    expect(senzaDurata.esito).toBe("incompleto");
  });

  it("senza vendita niente offerta max", () => {
    expect(calcolaRoi({ ...BASE, unitaFinali: [] }, PARAMETRI).offertaMax).toBeNull();
    expect(calcolaRoi({ ...BASE, unitaFinali: [{ nome: "X", prezzo: 0 }] }, PARAMETRI).prezzoLimite).toBeNull();
  });
});

describe("Calcolo ROI: esito", () => {
  const { offertaMax, prezzoLimite } = calcolaRoi(BASE, PARAMETRI);
  const esitoA = (prezzo: number): string => calcolaRoi({ ...BASE, prezzoAcquisto: prezzo }, PARAMETRI).esito;

  it("PASSA fino all'offerta max, BORDERLINE fino al prezzo limite, poi SOTTO TARGET", () => {
    expect(esitoA(presente(offertaMax))).toBe("in_target");
    expect(esitoA(presente(offertaMax) - 1000)).toBe("in_target");
    expect(esitoA(presente(offertaMax) + 1)).toBe("borderline");
    expect(esitoA(presente(prezzoLimite))).toBe("borderline");
    expect(esitoA(presente(prezzoLimite) + 1)).toBe("sotto_target");
    expect(ETICHETTE_ESITO).toEqual({ in_target: "PASSA", borderline: "BORDERLINE", sotto_target: "SOTTO TARGET" });
  });

  it("le soglie sono quelle del calcolo, non solo quelle predefinite", () => {
    expect(esitoDaRoi(0.2, { roiOffertaMax: 0.22, roiPrezzoLimite: 0.18 })).toBe("borderline");
    expect(esitoDaRoi(0.2, { roiOffertaMax: 0.2, roiPrezzoLimite: 0.15 })).toBe("in_target");
    const stretto = calcolaRoi({ ...BASE, parametri: { roiOffertaMax: 0.15, roiPrezzoLimite: 0.1 } }, PARAMETRI);
    expect(stretto.scenari.target.esito).toBe("in_target");
    expect(stretto.esito).toBe("in_target");
  });

  it("dati obbligatori mancanti: incompleto, e lo scenario senza prezzo non ha esito", () => {
    const senzaPrezzo = calcolaRoi({ ...BASE, prezzoAcquisto: { target: null, migliore: 100000 } }, PARAMETRI);
    expect(senzaPrezzo.esito).toBe("incompleto");
    expect(senzaPrezzo.scenari.target.esito).toBeNull();
    expect(senzaPrezzo.scenari.migliore.esito).toBe("in_target");
    expect(calcolaRoi({ ...BASE, unitaFinali: [{ nome: "X", prezzo: null }] }, PARAMETRI).esito).toBe("incompleto");
    expect(calcolaRoi({ ...BASE, durataMesi: null }, PARAMETRI).esito).toBe("incompleto");
  });

  it("parametri non validi: incompleto, con l'errore dei parametri", () => {
    const sbagliati: ParametriCalcoloRoi = {
      ...PARAMETRI,
      calcolo: { ...PARAMETRI.calcolo, roiPrezzoLimite: 0.3, provvigioneVendita: 2 },
    };
    const risultato = calcolaRoi(BASE, sbagliati);
    expect(risultato.esito).toBe("incompleto");
    expect(codici(risultato).filter((codice) => codice === "parametri_non_validi").length).toBe(2);
    expect(risultato.offertaMax).toBeNull();
    expect(risultato.parametri).toBeNull();
  });
});

describe("Calcolo ROI: i tre controlli del foglio", () => {
  it("altri costi: completo, voci vuote, solo forfait, dettaglio vuoto (uno zero scritto conta come compilato)", () => {
    expect(calcolaRoi(BASE, PARAMETRI).controlliFoglio.altriCosti).toEqual({ stato: "completo", vuote: 0, testo: "OK: completo" });
    const dueVuote = calcolaRoi({ ...BASE, altriCosti: { ...BASE.altriCosti, condominio: null, avvocato: undefined } }, PARAMETRI);
    expect(dueVuote.controlliFoglio.altriCosti).toEqual({ stato: "voci_vuote", vuote: 2, testo: "PARZIALE: 2 voci vuote" });
    expect(dueVuote.altriCosti.totale).toBe(2500);
    const soloForfait = calcolaRoi({ ...BASE, altriCosti: { altroForfait: 4000 } }, PARAMETRI);
    expect(soloForfait.controlliFoglio.altriCosti.testo).toBe("PARZIALE: solo forfait");
    expect(soloForfait.scenari.target.voci.altriCosti).toBe(4000);
    const vuoto = calcolaRoi({ ...BASE, altriCosti: undefined }, PARAMETRI);
    expect(vuoto.controlliFoglio.altriCosti.testo).toBe("MANCA: dettaglio vuoto");
    expect(vuoto.scenari.target.voci.altriCosti).toBe(0);
    // Una sola voce che non è il forfait: sette vuote.
    const unaVoce = calcolaRoi({ ...BASE, altriCosti: { condominio: 0 } }, PARAMETRI);
    expect(unaVoce.controlliFoglio.altriCosti.testo).toBe("PARZIALE: 7 voci vuote");
  });

  it("lavori €/mq: (opere + imprevisti) del TARGET sui mq commerciali, contro la soglia", () => {
    const sopra = calcolaRoi(BASE, PARAMETRI);
    expect(sopra.controlliFoglio.lavori).toEqual({ euroMq: 860, soglia: 750, sottoSoglia: false });
    expect(codici(sopra)).not.toContain("computo_da_verificare");
    const sotto = calcolaRoi({ ...BASE, superfici: { commerciali: 130 } }, PARAMETRI);
    // 86.000 / 130 = 661,5 €/mq, sotto i 750: il computo va verificato prima di fidarsi del ROI.
    expect(sotto.controlliFoglio.lavori.sottoSoglia).toBe(true);
    const controllo = sotto.controlli.find((voce) => voce.codice === "computo_da_verificare");
    expect(controllo?.scenario).toBe("target");
    expect(controllo?.messaggio).toContain("662 €/mq");
    // La soglia è un parametro del calcolo.
    const sogliaBassa = calcolaRoi({ ...BASE, superfici: { commerciali: 130 }, parametri: { sogliaLavoriEuroMq: 600 } }, PARAMETRI);
    expect(sogliaBassa.controlliFoglio.lavori).toEqual({ euroMq: 86000 / 130, soglia: 600, sottoSoglia: false });
    // Senza opere o senza mq il controllo resta vuoto, come nel foglio.
    expect(calcolaRoi({ ...BASE, opere: 0 }, PARAMETRI).controlliFoglio.lavori.euroMq).toBeNull();
    expect(calcolaRoi({ ...BASE, superfici: {} }, PARAMETRI).controlliFoglio.lavori.euroMq).toBeNull();
  });

  it("dati obbligatori: otto, guardati sul TARGET (uno zero scritto conta)", () => {
    expect(calcolaRoi(BASE, PARAMETRI).controlliFoglio.datiObbligatori).toEqual({
      inseriti: 8,
      totale: 8,
      mancanti: [],
      testo: "OK: tutti (8)",
    });
    const mancano = calcolaRoi(
      { ...BASE, superfici: {}, notaioOneriAsta: { target: null, migliore: 2000 }, tecnicoPratiche: 0, durataMesi: { target: null, migliore: 10 } },
      PARAMETRI,
    );
    expect(mancano.controlliFoglio.datiObbligatori).toEqual({
      inseriti: 5,
      totale: 8,
      mancanti: ["mq commerciali", "spese notaio", "durata"],
      testo: "MANCA: 3 dati",
    });
    const vuoto = calcolaRoi({ unitaFinali: [], prezzoAcquisto: null, durataMesi: null }, PARAMETRI);
    expect(vuoto.controlliFoglio.datiObbligatori.testo).toBe("MANCA: 8 dati");
    // Gli imprevisti non sono tra gli obbligatori.
    expect(calcolaRoi({ ...BASE, imprevisti: null }, PARAMETRI).controlliFoglio.datiObbligatori.testo).toBe("OK: tutti (8)");
  });
});

describe("Calcolo ROI: valori vuoti, zero e casi limite", () => {
  it("una voce vuota conta zero nel totale, come una cella vuota, ma genera l'avviso", () => {
    const risultato = calcolaRoi(
      { ...BASE, altriCosti: { ...BASE.altriCosti, condominio: null, avvocato: undefined } },
      PARAMETRI,
    );
    expect(risultato.scenari.target.voci.altriCosti).toBe(2500);
    expect(risultato.altriCosti.dettaglio.condominio).toBeNull();
    const controllo = risultato.controlli.find((voce) => voce.codice === "altri_costi_non_compilati");
    expect(controllo?.livello).toBe("avviso");
    expect(controllo?.messaggio).toContain("Condominio (arretrati, anno in corso) e Avvocato");
  });

  it("uno zero scritto è un valore: nessun avviso", () => {
    const tuttiZero = calcolaRoi(
      {
        ...BASE,
        altriCosti: {
          condominio: 0,
          comuneCatasto: 0,
          costiMutuo: 0,
          utenzeVolture: 0,
          assicurazione: 0,
          avvocato: 0,
          stagingRenderPulizie: 0,
          altroForfait: 0,
        },
      },
      PARAMETRI,
    );
    expect(codici(tuttiZero)).not.toContain("altri_costi_non_compilati");
    expect(tuttiZero.scenari.target.voci.altriCosti).toBe(0);
  });

  it("senza altri costi né voci principali: avvisi, non errori", () => {
    const vuoto = calcolaRoi(
      { ...BASE, altriCosti: undefined, opere: null, imprevisti: undefined, notaioOneriAsta: null, tecnicoPratiche: null },
      PARAMETRI,
    );
    expect(codici(vuoto)).toEqual(expect.arrayContaining(["altri_costi_non_compilati", "voci_non_compilate"]));
    expect(errori(vuoto)).toEqual([]);
    expect(vuoto.esito).not.toBe("incompleto");
    expect(vuoto.scenari.target.cantiere).toBe(0);
  });

  it("valore per scenario incompleto: lo scenario che manca vale mancante (null nella voce, zero nel totale)", () => {
    const risultato = calcolaRoi({ ...BASE, imprevisti: { target: 6000 } as never }, PARAMETRI);
    const migliore = risultato.scenari.migliore;
    expect(migliore.voci.imprevisti).toBeNull();
    expect(migliore.lavori).toBe(80000);
    expect(migliore.speseTotali).not.toBeNull();
    expect(codici(risultato)).toContain("voci_non_compilate");
  });

  it("durata zero, negativa o vuota: errore; gli oneri contano zero e il ROE annuo non si calcola", () => {
    const risultato = calcolaRoi({ ...BASE, durataMesi: { target: 0, migliore: -2 } }, PARAMETRI);
    expect(codici(risultato)).toContain("durata_non_positiva");
    expect(risultato.scenari.target.voci.oneriFinanziari).toBe(0);
    expect(risultato.scenari.target.roi).not.toBeNull();
    expect(risultato.scenari.target.roePeriodo).not.toBeNull();
    expect(risultato.scenari.target.roeAnnuo).toBeNull();
    expect(risultato.scenari.migliore.roeNettoAnnuo).toBeNull();
    expect(risultato.esito).toBe("incompleto");
    const mancanti = calcolaRoi({ ...BASE, durataMesi: { target: null, migliore: null } }, PARAMETRI);
    const messaggi = mancanti.controlli.filter((controllo) => controllo.codice === "dati_mancanti");
    expect(messaggi).toHaveLength(1);
    expect(messaggi[0]?.messaggio).toContain("TARGET e BEST");
  });

  it("spese a zero: ROI e ROE non calcolabili (null), esito incompleto", () => {
    const zero = calcolaRoi(
      {
        unitaFinali: [{ nome: "A", prezzo: 1000 }],
        prezzoAcquisto: 0,
        durataMesi: 12,
        notaioOneriAsta: 0,
        opere: 0,
        imprevisti: 0,
        tecnicoPratiche: 0,
        parametri: { provvigioneVendita: 0 },
      },
      PARAMETRI,
    );
    expect(zero.scenari.target.speseTotali).toBe(0);
    expect(zero.scenari.target.roi).toBeNull();
    expect(zero.scenari.target.roeAnnuo).toBeNull();
    expect(zero.scenari.target.esito).toBeNull();
    expect(zero.esito).toBe("incompleto");
  });

  it("perdita: nessuna imposta sull'utile, ROE negativo; perdita oltre il capitale: ROE annuo −100% come nel foglio", () => {
    const perdita = calcolaRoi({ ...BASE, unitaFinali: [{ nome: "A", prezzo: 200000 }] }, PARAMETRI);
    const target = perdita.scenari.target;
    expect(presente(target.utile)).toBeLessThan(0);
    expect(target.impostaUtile).toBe(0);
    expect(target.utileNetto).toBe(target.utile);
    expect(presente(target.roeAnnuo)).toBeLessThan(0);
    expect(target.roeNettoAnnuo).toBeCloseTo(presente(target.roeAnnuo), 12);
    // Si incassa meno della provvigione: la perdita supera i soldi messi.
    const disastro = calcolaRoi(
      { ...BASE, unitaFinali: [{ nome: "A", prezzo: 1000 }], parametri: { provvigioneVendita: 1, accontoOperePercentuale: 0 } },
      PARAMETRI,
    );
    expect(presente(disastro.scenari.target.roePeriodo)).toBeLessThan(-1);
    expect(disastro.scenari.target.roeAnnuo).toBe(-1);
    expect(disastro.scenari.target.roeNettoAnnuo).toBe(-1);
    expect(disastro.esito).toBe("sotto_target");
  });

  it("prezzo negativo e unità con prezzo negativo: errori", () => {
    expect(codici(calcolaRoi({ ...BASE, prezzoAcquisto: -1 }, PARAMETRI))).toContain("dati_non_validi");
    const unita = calcolaRoi({ ...BASE, unitaFinali: [{ nome: "A", prezzo: 250000 }, { nome: "B", prezzo: -10 }] }, PARAMETRI);
    expect(codici(unita)).toContain("dati_non_validi");
    expect(unita.vendite.totali.target).toBe(250000);
  });

  it("unità senza prezzo: avviso, la vendita conta le altre", () => {
    const risultato = calcolaRoi({ ...BASE, unitaFinali: [{ nome: "A", prezzo: 260000 }, { nome: "Box", prezzo: null }] }, PARAMETRI);
    expect(codici(risultato)).toContain("unita_senza_prezzo");
    expect(risultato.vendite.totali).toEqual({ target: 260000, migliore: 270000 });
  });

  it("BEST scritto a mano: vale al posto della formula; più basso del TARGET dà un avviso", () => {
    const aMano = calcolaRoi({ ...BASE, unitaFinali: [{ nome: "A", mq: 100, prezzo: 260000, prezzoMigliore: 281000 }] }, PARAMETRI);
    expect(aMano.vendite.totali.migliore).toBe(281000);
    expect(aMano.scenari.migliore.vendita).toBe(281000);
    expect(codici(aMano)).not.toContain("best_da_controllare");
    const basso = calcolaRoi({ ...BASE, unitaFinali: [{ nome: "A", mq: 100, prezzo: 260000, prezzoMigliore: 250000 }] }, PARAMETRI);
    expect(codici(basso)).toContain("best_da_controllare");
    expect(basso.scenari.migliore.vendita).toBe(250000);
  });

  it("importi negativi nelle voci: avviso", () => {
    expect(codici(calcolaRoi({ ...BASE, tecnicoPratiche: -500 }, PARAMETRI))).toContain("importo_negativo");
  });

  it("testo e NaN non sono numeri: errore (non «manca»), e i totali non si calcolano", () => {
    const risultato = calcolaRoi({ ...BASE, opere: "80000" as never, prezzoAcquisto: Number.NaN }, PARAMETRI);
    expect(risultato.scenari.target.voci.opere).toBeNull();
    expect(risultato.scenari.target.speseTotali).toBeNull();
    expect(risultato.scenari.target.utile).toBeNull();
    expect(codici(risultato)).not.toContain("voci_non_compilate");
    expect(codici(risultato)).not.toContain("dati_mancanti");
    expect(errori(risultato)).toEqual(
      expect.arrayContaining([
        "Il prezzo d'acquisto non è un numero valido: scenario TARGET e BEST.",
        expect.stringContaining("Valori che non sono numeri in: Opere / ristrutturazione."),
      ]),
    );
    expect(risultato.offertaMax).toBeNull();
    expect(risultato.esito).toBe("incompleto");
  });
});

describe("Calcolo ROI: obiettivi", () => {
  it("ROI e ROE del TARGET sotto gli obiettivi: avvisi", () => {
    const risultato = calcolaRoi(BASE, PARAMETRI);
    expect(risultato.obiettivi.target).toEqual({ roi: false, roeAnnuo: false });
    expect(codici(risultato)).toEqual(expect.arrayContaining(["roi_sotto_obiettivo", "roe_sotto_obiettivo"]));
    const buono = calcolaRoi({ ...BASE, prezzoAcquisto: 60000 }, PARAMETRI);
    expect(buono.obiettivi.target).toEqual({ roi: true, roeAnnuo: true });
    expect(codici(buono)).not.toContain("roi_sotto_obiettivo");
  });
});

describe("Calcolo ROI: prezzo mancante o non valido", () => {
  it("prezzo mancante: gli scenari non si calcolano a prezzo zero; vendite, offerta max e limite sì", () => {
    const risultato = calcolaRoi({ ...BASE, prezzoAcquisto: null }, PARAMETRI);
    for (const scenario of SCENARI_ROI) {
      const conti = risultato.scenari[scenario];
      expect(conti.voci.prezzoAcquisto).toBeNull();
      expect(conti.voci.imposte).toBeNull();
      expect(conti.voci.provvigioneAcquisto).toBeNull();
      expect(conti.dettaglioImposte).toBeNull();
      for (const valore of [conti.speseTotali, conti.utile, conti.roi, conti.cashOut, conti.roeAnnuo, conti.utileNetto, conti.roeNettoAnnuo]) {
        expect(valore).toBeNull();
      }
      // Quello che non dipende dal prezzo resta.
      expect(conti.vendita).not.toBeNull();
      expect(conti.voci.opere).toBe(80000);
    }
    expect(risultato.offertaMax).not.toBeNull();
    expect(risultato.prezzoLimite).not.toBeNull();
    expect(risultato.indicatori.prezzoAcquistoEuroMq).toEqual({ target: null, migliore: null });
    expect(risultato.controlli.find((controllo) => controllo.codice === "dati_mancanti")?.messaggio).toBe(
      "Manca il prezzo d'acquisto: scenario TARGET e BEST.",
    );
  });

  it("prezzo infinito, testo o negativo: «non valido», non «manca»; niente conti a prezzo zero", () => {
    const casi: [unknown, string][] = [
      [Number.POSITIVE_INFINITY, "Il prezzo d'acquisto non è un numero valido: scenario TARGET e BEST."],
      ["centomila", "Il prezzo d'acquisto non è un numero valido: scenario TARGET e BEST."],
      [-1, "Il prezzo d'acquisto non può essere negativo: scenario TARGET e BEST."],
    ];
    for (const [prezzoAcquisto, messaggio] of casi) {
      const risultato = calcolaRoi({ ...BASE, prezzoAcquisto: prezzoAcquisto as number }, PARAMETRI);
      expect(codici(risultato)).not.toContain("dati_mancanti");
      expect(risultato.controlli).toEqual(expect.arrayContaining([expect.objectContaining({ codice: "dati_non_validi", messaggio })]));
      expect(risultato.scenari.target.roi).toBeNull();
      expect(risultato.scenari.migliore.utile).toBeNull();
      expect(risultato.esito).toBe("incompleto");
      expect(risultato.offertaMax).not.toBeNull();
    }
  });
});

describe("Calcolo ROI: dati scritti male", () => {
  it("rendita negativa o non numerica: errore che lo dice (non «manca la rendita»), imposte non calcolate", () => {
    for (const renditaCatastale of [-100, Number.NaN, "ottocento" as unknown as number]) {
      const risultato = calcolaRoi({ ...BASE, renditaCatastale }, PARAMETRI);
      expect(risultato.controlli.filter((controllo) => controllo.livello === "errore")).toEqual([
        expect.objectContaining({ codice: "dati_non_validi", messaggio: expect.stringContaining("La rendita catastale non è valida") }),
      ]);
      expect(codici(risultato)).not.toContain("senza_rendita");
      expect(risultato.scenari.target.voci.imposte).toBeNull();
      expect(risultato.scenari.target.roi).toBeNull();
      expect(risultato.offertaMax).toBeNull();
      expect(risultato.esito).toBe("incompleto");
    }
    // Zero e vuoto vogliono dire che la rendita non c'è: stima sul prezzo, con avviso.
    for (const renditaCatastale of [0, null]) {
      expect(codici(calcolaRoi({ ...BASE, renditaCatastale }, PARAMETRI))).toContain("senza_rendita");
    }
    // Per l'impresa la rendita non serve: nessun avviso.
    expect(codici(calcolaRoi({ ...BASE, regime: "impresa_iva", renditaCatastale: null }, PARAMETRI))).not.toContain("senza_rendita");
  });

  it("mq commerciali negativi o non numerici: avviso che dice «non validi», non «mancano»", () => {
    for (const commerciali of [-100, Number.NaN, 0]) {
      const risultato = calcolaRoi({ ...BASE, superfici: { commerciali } }, PARAMETRI);
      expect(codici(risultato)).toContain("mq_commerciali_non_validi");
      expect(codici(risultato)).not.toContain("mq_commerciali_mancanti");
      expect(risultato.controlliFoglio.lavori.euroMq).toBeNull();
      expect(risultato.indicatori.prezzoAcquistoEuroMq.target).toBeNull();
    }
    expect(codici(calcolaRoi({ ...BASE, superfici: {} }, PARAMETRI))).toContain("mq_commerciali_mancanti");
  });

  it("unità finali scritte male (null, non un elenco): niente eccezioni, errore che lo dice", () => {
    const unitaFinali = [{ nome: "Unità unica", mq: 100, prezzo: 260000 }, null] as unknown as UnitaFinale[];
    const risultato = calcolaRoi({ ...BASE, unitaFinali }, PARAMETRI);
    expect(risultato.vendite.totali.target).toBe(260000);
    expect(risultato.controlli).toEqual(
      expect.arrayContaining([expect.objectContaining({ codice: "dati_non_validi", messaggio: expect.stringContaining("unità 2") })]),
    );
    expect(risultato.esito).toBe("incompleto");
    const senzaElenco = calcolaRoi({ ...BASE, unitaFinali: undefined as unknown as UnitaFinale[] }, PARAMETRI);
    expect(senzaElenco.vendite.totali.target).toBeNull();
    expect(codici(senzaElenco)).toContain("dati_mancanti");
  });

  it("parametri troncati o di forma sbagliata: «parametri non validi», niente eccezioni, niente conti", () => {
    const { regimi } = PARAMETRI.imposte;
    const rotti: unknown[] = [
      null,
      {},
      { ...PARAMETRI, calcolo: null },
      { ...PARAMETRI, calcolo: { ...PARAMETRI.calcolo, accontoOpere: null } },
      { ...PARAMETRI, calcolo: { ...PARAMETRI.calcolo, accontoOpere: { tipo: "rate", valore: 3 } } },
      { ...PARAMETRI, vendite: undefined },
      { ...PARAMETRI, imposte: { validiDal: "2026-01-01" } },
      { ...PARAMETRI, imposte: { validiDal: "2026-01-01", regimi: {} } },
      { ...PARAMETRI, imposte: { ...PARAMETRI.imposte, regimi: { ...regimi, privato_seconda_casa: { base: "prezzo", aliquota: 0.09 } } } },
      { ...PARAMETRI, imposte: { ...PARAMETRI.imposte, regimi: { ...regimi, societa: { ...regimi.societa, fisse: [null] } } } },
      { ...PARAMETRI, imposte: { ...PARAMETRI.imposte, regimi: { ...regimi, impresa_iva: { ...regimi.impresa_iva, fisse: "200" } } } },
    ];
    for (const parametri of rotti) {
      const risultato = calcolaRoi(BASE, parametri as ParametriCalcoloRoi);
      expect(codici(risultato)).toContain("parametri_non_validi");
      expect(risultato.esito).toBe("incompleto");
      expect(risultato.offertaMax).toBeNull();
      expect(risultato.prezzoLimite).toBeNull();
      for (const scenario of SCENARI_ROI) expect(risultato.scenari[scenario].speseTotali).toBeNull();
      // I dati si leggono lo stesso: il TARGET (i prezzi scritti) non dipende dai parametri.
      expect(risultato.vendite.totali.target).toBe(260000);
    }
    expect(calcolaRoi(BASE, null as unknown as ParametriCalcoloRoi).parametriValidiDal).toEqual({ calcolo: null, vendite: null, imposte: null });
  });

  it("dati arrivati da un salvataggio vecchio (tre scenari, sovrascritture): niente eccezioni", () => {
    const vecchio = {
      ...BASE,
      durataMesi: { peggiore: 15, target: 12, migliore: 10 },
      imprevisti: { peggiore: 8000, target: 6000, migliore: 4000 },
      sovrascritture: { imposte: 7000 },
      vendutoDaPrivatoSenzaAgenzia: true,
    } as unknown as InputCalcoloRoi;
    const risultato = calcolaRoi(vecchio, PARAMETRI);
    expect(errori(risultato)).toEqual([]);
    expect(risultato.scenari.target.voci.imprevisti).toBe(6000);
  });
});

describe("Calcolo ROI: proprietà dell'offerta max e del prezzo limite, su casi a caso ripetibili", () => {
  it("al prezzo trovato il ROI del TARGET vale la soglia; un euro più su è sotto la soglia", () => {
    const casuale = generatore(2026);
    const tra = (minimo: number, massimo: number): number => minimo + casuale() * (massimo - minimo);
    const intero = (minimo: number, massimo: number): number => Math.floor(tra(minimo, massimo + 1));
    let verificati = 0;
    let conMinimoImposte = 0;
    let nonRaggiungibili = 0;
    for (let prova = 0; prova < 160; prova += 1) {
      const opere = Math.round(tra(0, 160000));
      // Cantiere pagato prima tutto, in parte o per nulla: percentuale 0-100% o importo fisso anche oltre il cantiere.
      const sceltaAcconto = casuale();
      const accontoOpere: AccontoOpere =
        sceltaAcconto < 0.15
          ? { tipo: "percentuale", valore: 1 }
          : sceltaAcconto < 0.3
            ? { tipo: "percentuale", valore: 0 }
            : sceltaAcconto < 0.65
              ? { tipo: "percentuale", valore: Math.round(tra(0, 100)) / 100 }
              : { tipo: "importo", valore: Math.round(tra(0, opere * 1.3)) };
      const roiOffertaMax = Math.round(tra(5, 40)) / 100;
      const roiPrezzoLimite = roiOffertaMax - Math.round(tra(0, 10)) / 100;
      const parametri: ParametriCalcoloRoi = {
        ...PARAMETRI,
        calcolo: {
          ...PARAMETRI.calcolo,
          provvigioneAcquisto: Math.round(tra(0, 50)) / 1000,
          provvigioneVendita: Math.round(tra(0, 50)) / 1000,
          tassoDenaroAnnuo: casuale() < 0.2 ? 0 : Math.round(tra(0, 1200)) / 10000,
          accontoOpere,
          roiOffertaMax,
          roiPrezzoLimite,
        },
      };
      const regime = REGIMI_ACQUISTO[intero(0, REGIMI_ACQUISTO.length - 1)] ?? "privato_seconda_casa";
      // Rendite piccole (registro sotto il minimo), normali o assenti (stima sul prezzo).
      const sceltaRendita = casuale();
      const renditaCatastale = sceltaRendita < 0.25 ? null : sceltaRendita < 0.45 ? Math.round(tra(20, 80)) : Math.round(tra(200, 2000));
      // Affari grandi e piccoli: i piccoli fanno scattare il minimo del registro sul prezzo.
      const piccolo = casuale() < 0.25;
      const unitaFinali = Array.from({ length: intero(1, 3) }, (_, indice) => ({
        nome: `Unità ${indice + 1}`,
        prezzo: Math.round(piccolo ? tra(8000, 40000) : tra(20000, 400000)),
      }));
      const input: InputCalcoloRoi = {
        ...BASE,
        regime,
        renditaCatastale,
        canale: casuale() < 0.4 ? "asta" : "mercato_libero",
        durataMesi: { target: intero(4, 24), migliore: intero(3, 18) },
        notaioOneriAsta: Math.round(tra(0, 6000)),
        opere: piccolo ? Math.round(opere / 20) : opere,
        imprevisti: { target: Math.round(opere * 0.1), migliore: Math.round(opere * 0.05) },
        tecnicoPratiche: Math.round(tra(0, 12000)),
        unitaFinali,
      };
      const risultato = calcolaRoi(input, parametri);
      expect(errori(risultato)).toEqual([]);
      const roiAl = (prezzo: number): number =>
        presente(calcolaRoi({ ...input, prezzoAcquisto: prezzo }, parametri).scenari.target.roi, `ROI al prezzo ${prezzo}`);

      for (const [trovato, soglia] of [
        [presente(risultato.offertaMax, "offerta max"), roiOffertaMax],
        [presente(risultato.prezzoLimite, "prezzo limite"), roiPrezzoLimite],
      ] as const) {
        if (trovato <= 0) {
          // Negativo solo se nemmeno quasi gratis il TARGET arriva alla soglia.
          expect(roiAl(0.01)).toBeLessThan(soglia);
          nonRaggiungibili += 1;
          continue;
        }
        expect(Math.abs(roiAl(trovato) - soglia)).toBeLessThan(1e-9);
        expect(roiAl(trovato + 1)).toBeLessThan(soglia);
        verificati += 1;
        const imposte = calcolaRoi({ ...input, prezzoAcquisto: trovato }, parametri).scenari.target.dettaglioImposte;
        if (imposte?.minimoApplicato === true) conMinimoImposte += 1;
      }
      expect(presente(risultato.prezzoLimite)).toBeGreaterThanOrEqual(presente(risultato.offertaMax));
      if (presente(risultato.prezzoLimite) < 0) expect(codici(risultato)).toContain("soglia_non_raggiungibile");
      if (presente(risultato.offertaMax) > 0) {
        expect(calcolaRoi({ ...input, prezzoAcquisto: presente(risultato.offertaMax) }, parametri).esito).toBe("in_target");
      }
    }
    // I casi a caso coprono davvero quello che si vuole provare.
    expect(verificati).toBeGreaterThan(160);
    expect(conMinimoImposte).toBeGreaterThan(0);
    expect(nonRaggiungibili).toBeGreaterThan(0);
  });
});
