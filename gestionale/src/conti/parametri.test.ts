import { describe, expect, it } from "vitest";
import {
  controllaParametriCalcoloRoi,
  controllaParametriMaxVeloce,
  controllaParametriRenovation,
  REGIMI_ACQUISTO,
  scegliInVigore,
  type ParametriCalcoloRoi,
  type ParametriRenovation,
  type RegimeAcquisto,
  type RegolaImposteAcquisto,
} from "./parametri";
import { PARAMETRI_ESEMPIO } from "./parametri-esempio";

const ROI: ParametriCalcoloRoi = PARAMETRI_ESEMPIO;

function conCalcolo(modifiche: Partial<ParametriCalcoloRoi["calcolo"]>): ParametriCalcoloRoi {
  return { ...ROI, calcolo: { ...ROI.calcolo, ...modifiche } };
}

function conRenovation(modifiche: Partial<ParametriRenovation>): ParametriRenovation {
  return { ...PARAMETRI_ESEMPIO.renovation, ...modifiche };
}

describe("parametri in vigore in una data", () => {
  const storico = [
    { validiDal: "2025-01-01", versione: 1 },
    { validiDal: "2026-07-01", versione: 3 },
    { validiDal: "2026-01-01", versione: 2 },
    { validiDal: "non è una data", versione: 99 },
  ];

  it("il più recente non successivo alla data, in qualsiasi ordine", () => {
    expect(scegliInVigore(storico, "2026-03-01")?.versione).toBe(2);
    expect(scegliInVigore(storico, "2026-07-01")?.versione).toBe(3);
    expect(scegliInVigore(storico, "2030-01-01")?.versione).toBe(3);
    expect(scegliInVigore(storico, "2025-06-30")?.versione).toBe(1);
  });

  it("null se nessuno era ancora in vigore o lo storico è vuoto", () => {
    expect(scegliInVigore(storico, "2024-12-31")).toBeNull();
    expect(scegliInVigore([], "2026-01-01")).toBeNull();
  });

  it("a parità di data vale l'ultimo dell'elenco", () => {
    expect(scegliInVigore([{ validiDal: "2026-01-01", versione: 1 }, { validiDal: "2026-01-01", versione: 2 }], "2026-02-01")?.versione).toBe(2);
  });
});

describe("i parametri di esempio sono validi", () => {
  it("nessun problema in nessun gruppo", () => {
    expect(controllaParametriCalcoloRoi(PARAMETRI_ESEMPIO)).toEqual([]);
    expect(controllaParametriMaxVeloce(PARAMETRI_ESEMPIO.maxVeloce)).toEqual([]);
    expect(controllaParametriRenovation(PARAMETRI_ESEMPIO.renovation)).toEqual([]);
  });

  it("ci sono tutti i regimi, e ogni gruppo ha la sua data di validità", () => {
    expect(Object.keys(PARAMETRI_ESEMPIO.imposte.regimi).sort()).toEqual([...REGIMI_ACQUISTO].sort());
    for (const gruppo of [
      PARAMETRI_ESEMPIO.calcolo,
      PARAMETRI_ESEMPIO.vendite,
      PARAMETRI_ESEMPIO.imposte,
      PARAMETRI_ESEMPIO.maxVeloce,
      PARAMETRI_ESEMPIO.renovation,
    ]) {
      expect(gruppo.validiDal).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    }
  });

  it("la prima casa usa il coefficiente di legge 115,5 (il modello del foglio usa 110: vedi LEGGIMI)", () => {
    expect(PARAMETRI_ESEMPIO.imposte.regimi.privato_prima_casa.coefficienteCatastale).toBe(115.5);
    expect(PARAMETRI_ESEMPIO.imposte.regimi.privato_seconda_casa.coefficienteCatastale).toBe(126);
  });
});

describe("controlli dei parametri del Calcolo ROI", () => {
  it("percentuali scritte come numeri interi (3 invece di 0.03)", () => {
    const problemi = controllaParametriCalcoloRoi(conCalcolo({ provvigioneAcquisto: 3 }));
    expect(problemi).toHaveLength(1);
    expect(problemi[0]).toMatchObject({ codice: "parametri_non_validi", livello: "errore" });
    expect(problemi[0]?.messaggio).toContain("provvigione d'acquisto");
  });

  it("prezzo limite oltre l'offerta max, ROI sotto -100%, date sbagliate", () => {
    expect(controllaParametriCalcoloRoi(conCalcolo({ roiPrezzoLimite: 0.3 }))).toHaveLength(1);
    expect(controllaParametriCalcoloRoi(conCalcolo({ obiettivoRoi: -1 }))).toHaveLength(1);
    expect(controllaParametriCalcoloRoi(conCalcolo({ validiDal: "01/01/2026" }))).toHaveLength(1);
    expect(controllaParametriCalcoloRoi(conCalcolo({ tassoDenaroAnnuo: Number.NaN }))).toHaveLength(1);
    expect(controllaParametriCalcoloRoi(conCalcolo({ sogliaLavoriEuroMq: -1 }))).toHaveLength(1);
  });

  it("acconto opere: percentuale tra 0 e 1, oppure importo non negativo", () => {
    expect(controllaParametriCalcoloRoi(conCalcolo({ accontoOpere: { tipo: "percentuale", valore: 1.2 } }))).toHaveLength(1);
    expect(controllaParametriCalcoloRoi(conCalcolo({ accontoOpere: { tipo: "importo", valore: -1 } }))).toHaveLength(1);
    expect(controllaParametriCalcoloRoi(conCalcolo({ accontoOpere: { tipo: "importo", valore: 50000 } }))).toEqual([]);
  });

  it("vendite: coefficienti positivi, arrotondamenti non negativi", () => {
    const vendite = { ...ROI.vendite, coefficientePeggiore: 0, arrotondamentoListino: -1 };
    expect(controllaParametriCalcoloRoi({ ...ROI, vendite })).toHaveLength(2);
  });

  it("imposte: regime mancante, valore catastale senza coefficiente, importi negativi", () => {
    const senzaSocieta: Partial<Record<RegimeAcquisto, RegolaImposteAcquisto>> = { ...ROI.imposte.regimi };
    delete senzaSocieta.societa;
    const mancante = controllaParametriCalcoloRoi({
      ...ROI,
      imposte: { ...ROI.imposte, regimi: senzaSocieta as Record<RegimeAcquisto, RegolaImposteAcquisto> },
    });
    expect(mancante).toHaveLength(1);
    expect(mancante[0]?.messaggio).toContain("Acquisto come società");

    const regimi = {
      ...ROI.imposte.regimi,
      privato_seconda_casa: { ...ROI.imposte.regimi.privato_seconda_casa, coefficienteCatastale: null },
      societa: { ...ROI.imposte.regimi.societa, minimo: -1, fisse: [{ nome: "Ipotecaria", importo: -50 }] },
    };
    expect(controllaParametriCalcoloRoi({ ...ROI, imposte: { ...ROI.imposte, regimi } })).toHaveLength(3);
  });
});

describe("parametri troncati o di forma sbagliata (JSON dal database): problemi, mai eccezioni", () => {
  it("Calcolo ROI: gruppi mancanti, acconto senza tipo, regimi senza imposte fisse", () => {
    const { regimi } = ROI.imposte;
    const rotti: unknown[] = [
      undefined,
      null,
      "parametri",
      [],
      {},
      { ...ROI, calcolo: undefined },
      { ...ROI, calcolo: { ...ROI.calcolo, accontoOpere: undefined } },
      { ...ROI, calcolo: { ...ROI.calcolo, accontoOpere: { valore: 0.8 } } },
      { ...ROI, vendite: [] },
      { ...ROI, imposte: null },
      { ...ROI, imposte: { validiDal: "2026-01-01" } },
      { ...ROI, imposte: { validiDal: "2026-01-01", regimi: { ...regimi, societa: "9%" } } },
      { ...ROI, imposte: { validiDal: "2026-01-01", regimi: { ...regimi, societa: { ...regimi.societa, fisse: undefined } } } },
      { ...ROI, imposte: { validiDal: "2026-01-01", regimi: { ...regimi, societa: { ...regimi.societa, fisse: [null, 50] } } } },
    ];
    for (const parametri of rotti) {
      const problemi = controllaParametriCalcoloRoi(parametri);
      expect(problemi.length).toBeGreaterThan(0);
      expect(problemi.every((problema) => problema.codice === "parametri_non_validi" && problema.livello === "errore")).toBe(true);
    }
    expect(controllaParametriCalcoloRoi({ ...ROI, calcolo: { ...ROI.calcolo, accontoOpere: undefined } })[0]?.messaggio).toContain(
      "acconto opere",
    );
  });

  it("max veloce e Ragoni Renovation: gruppi e campi mancanti", () => {
    const MAX = PARAMETRI_ESEMPIO.maxVeloce;
    for (const parametri of [null, {}, { ...MAX, lavoriEuroMq: undefined }, { ...MAX, uscitePerZona: null }, { ...MAX, roiLimite: 0.5 }]) {
      expect(controllaParametriMaxVeloce(parametri).length).toBeGreaterThan(0);
    }
    const RENOVATION = PARAMETRI_ESEMPIO.renovation;
    for (const parametri of [
      null,
      {},
      { ...RENOVATION, projectManagement: null },
      { ...RENOVATION, projectManagement: { minimo: 8000, scaglioni: [null] } },
      { ...RENOVATION, tranche: "30/40/30" },
      { ...RENOVATION, tranche: [0.3, "0.4", 0.3] },
      { ...RENOVATION, partner: undefined },
      { ...RENOVATION, partner: { percentuale: 0.08, mesi: 12.5 } },
    ]) {
      expect(controllaParametriRenovation(parametri).length).toBeGreaterThan(0);
    }
  });
});

describe("controlli dei parametri del max veloce", () => {
  const MAX = PARAMETRI_ESEMPIO.maxVeloce;

  it("intervallo dei lavori al contrario, zone negative, percentuali fuori scala", () => {
    expect(controllaParametriMaxVeloce({ ...MAX, lavoriEuroMq: { minimo: 650, massimo: 550 } })).toHaveLength(1);
    expect(controllaParametriMaxVeloce({ ...MAX, uscitePerZona: { Centro: -1 } })).toHaveLength(1);
    expect(controllaParametriMaxVeloce({ ...MAX, imposte: 9 })).toHaveLength(1);
    expect(controllaParametriMaxVeloce({ ...MAX, roiMax: -1.5 })).toHaveLength(1);
  });
});

describe("controlli dei parametri di Ragoni Renovation", () => {
  const SCAGLIONI = PARAMETRI_ESEMPIO.renovation.projectManagement.scaglioni;
  const conScaglioni = (scaglioni: { fino: number | null; aliquota: number }[]): ParametriRenovation =>
    conRenovation({ projectManagement: { scaglioni, minimo: 1000 } });

  it("scaglioni: limiti crescenti, solo l'ultimo senza limite, e l'ultimo deve esserlo", () => {
    expect(controllaParametriRenovation(conScaglioni([{ fino: 100, aliquota: 0.1 }, { fino: 50, aliquota: 0.1 }, { fino: null, aliquota: 0.1 }]))).toHaveLength(1);
    expect(controllaParametriRenovation(conScaglioni([{ fino: null, aliquota: 0.1 }, { fino: null, aliquota: 0.1 }]))).toHaveLength(1);
    expect(controllaParametriRenovation(conScaglioni([{ fino: 100, aliquota: 0.1 }]))).toHaveLength(1);
    expect(controllaParametriRenovation(conScaglioni([]))).toHaveLength(1);
    expect(controllaParametriRenovation(conScaglioni([...SCAGLIONI]))).toEqual([]);
  });

  it("tranche che non fanno 100%, partner con mesi non interi", () => {
    expect(controllaParametriRenovation(conRenovation({ tranche: [0.5, 0.4] }))).toHaveLength(1);
    expect(controllaParametriRenovation(conRenovation({ tranche: [] }))).toHaveLength(1);
    expect(controllaParametriRenovation(conRenovation({ partner: { percentuale: 0.08, mesi: 1.5 } }))).toHaveLength(1);
    expect(controllaParametriRenovation(conRenovation({ partner: { percentuale: 8, mesi: 12 } }))).toHaveLength(1);
  });
});
