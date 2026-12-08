import { describe, expect, it } from "vitest";
import { inCentesimi } from "./numeri";
import type { ParametriRenovation } from "./parametri";
import { PARAMETRI_ESEMPIO } from "./parametri-esempio";
import {
  compensoPartner,
  feeNetta,
  feeProgrammaInvestitori,
  feeProjectManagement,
  rientraNeiMesi,
  totaliConIva,
  tranche,
  vociListino,
} from "./renovation";
import { ETICHETTA_STIMA_FISCALE } from "./tipi";

// Listino di ESEMPIO: scaglioni 9% fino a 120.000, 6% fino a 320.000, 4% oltre; minimo 8.000.
const PARAMETRI = PARAMETRI_ESEMPIO.renovation;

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

describe("listino", () => {
  it("le voci con i prezzi dei parametri", () => {
    const voci = vociListino(PARAMETRI);
    expect(voci.map((voce) => voce.codice)).toEqual([
      "call",
      "advisory",
      "pacchetto",
      "project_management",
      "programma_investitori",
      "partner",
    ]);
    expect(voci.find((voce) => voce.codice === "call")?.prezzo).toBe(0);
    expect(voci.find((voce) => voce.codice === "advisory")?.prezzo).toBe(300);
    expect(voci.find((voce) => voce.codice === "pacchetto")?.prezzo).toBe(650);
    expect(voci.find((voce) => voce.codice === "project_management")?.prezzo).toBeNull();
    expect(voci.find((voce) => voce.codice === "partner")?.nota).toContain("12 mesi");
  });
});

describe("fee di project management a scaglioni marginali", () => {
  it("sotto il minimo vale il minimo", () => {
    const risultato = feeProjectManagement(50000, PARAMETRI);
    expect(risultato.feeScaglioni).toBeCloseTo(4500, 9);
    expect(risultato.minimoApplicato).toBe(true);
    expect(risultato.fee).toBe(8000);
    expect(feeProjectManagement(0, PARAMETRI).fee).toBe(8000);
  });

  it("dentro il primo scaglione", () => {
    expect(feeProjectManagement(110000, PARAMETRI)).toMatchObject({ fee: 9900, minimoApplicato: false });
    expect(feeProjectManagement(120000, PARAMETRI).fee).toBe(10800);
  });

  it("su più scaglioni ogni aliquota vale solo per la sua parte", () => {
    // 120.000 × 9% + 80.000 × 6% = 10.800 + 4.800
    const duecento = feeProjectManagement(200000, PARAMETRI);
    expect(duecento.fee).toBe(15600);
    expect(duecento.dettaglio.map((voce) => voce.imponibile)).toEqual([120000, 80000, 0]);
    // 10.800 + 200.000 × 6% + 130.000 × 4% = 10.800 + 12.000 + 5.200
    const tre = feeProjectManagement(450000, PARAMETRI);
    expect(tre.fee).toBe(28000);
    expect(tre.dettaglio).toEqual([
      { da: 0, fino: 120000, aliquota: 0.09, imponibile: 120000, fee: expect.closeTo(10800, 9) as number },
      { da: 120000, fino: 320000, aliquota: 0.06, imponibile: 200000, fee: expect.closeTo(12000, 9) as number },
      { da: 320000, fino: null, aliquota: 0.04, imponibile: 130000, fee: expect.closeTo(5200, 9) as number },
    ]);
  });

  it("al centesimo, con budget non tondi", () => {
    // 120.000 × 9% + 3.333,33 × 6% = 10.800 + 199,9998
    expect(feeProjectManagement(123333.33, PARAMETRI).fee).toBe(11000);
  });

  it("proprietà: la fee cresce col budget, senza salti ai limiti, e gli imponibili sommano al budget", () => {
    const casuale = generatore(7);
    let precedente = -1;
    const budgets = Array.from({ length: 300 }, () => Math.round(casuale() * 800000 * 100) / 100).sort((a, b) => a - b);
    for (const budget of [...budgets, 119999.99, 120000, 120000.01, 319999.99, 320000, 320000.01].sort((a, b) => a - b)) {
      const risultato = feeProjectManagement(budget, PARAMETRI);
      expect(risultato.fee).toBeGreaterThanOrEqual(precedente);
      precedente = risultato.fee;
      const somma = risultato.dettaglio.reduce((totale, voce) => totale + voce.imponibile, 0);
      expect(Math.abs(somma - budget)).toBeLessThan(1e-6);
    }
    expect(feeProjectManagement(120000.01, PARAMETRI).fee - feeProjectManagement(120000, PARAMETRI).fee).toBeLessThanOrEqual(0.01);
  });

  it("budget mancante o negativo: errore e fee zero", () => {
    expect(feeProjectManagement(null, PARAMETRI)).toMatchObject({ fee: 0, controlli: [{ codice: "dati_mancanti" }] });
    expect(feeProjectManagement(-1, PARAMETRI)).toMatchObject({ fee: 0, controlli: [{ codice: "dati_non_validi" }] });
    expect(feeProjectManagement(Number.NaN, PARAMETRI).controlli[0]?.codice).toBe("dati_mancanti");
  });
});

describe("fee netta, tranche e IVA", () => {
  it("dalla fee si scalano advisory e pacchetto pagati davvero", () => {
    expect(feeNetta(15600, { advisory: 300, pacchetto: 650 })).toEqual({
      fee: 15600,
      advisoryScalato: 300,
      pacchettoScalato: 650,
      feeNetta: 14650,
      controlli: [],
    });
    // Pagati quando il listino era diverso: contano gli importi pagati.
    expect(feeNetta(15600, { advisory: 250 }).feeNetta).toBe(15350);
    expect(feeNetta(15600, { advisory: null, pacchetto: -100 }).feeNetta).toBe(15600);
  });

  it("la fee netta non va mai sotto zero", () => {
    const risultato = feeNetta(500, { advisory: 300, pacchetto: 650 });
    expect(risultato.feeNetta).toBe(0);
    expect(risultato.controlli.map((controllo) => controllo.codice)).toEqual(["scalati_oltre_fee"]);
  });

  it("le tranche sommano esatte al centesimo: l'ultima prende il resto", () => {
    const risultato = tranche(10000.01, PARAMETRI.tranche);
    expect(risultato.importi).toEqual([3000, 4000, 3000.01]);
    expect(risultato.controlli).toEqual([]);
    expect(tranche(100, [1 / 3, 1 / 3, 1 / 3]).importi).toEqual([33.33, 33.33, 33.34]);
  });

  it("proprietà: per importi a caso la somma delle tranche è l'importo", () => {
    const casuale = generatore(11);
    for (let prova = 0; prova < 500; prova += 1) {
      const importo = Math.round(casuale() * 10_000_000) / 100;
      const { importi } = tranche(importo, PARAMETRI.tranche);
      expect(importi.reduce((somma, valore) => somma + inCentesimi(valore), 0)).toBe(inCentesimi(importo));
    }
  });

  it("percentuali che non fanno 100% o assenti", () => {
    const corte = tranche(1000, [0.5, 0.4]);
    expect(corte.importi).toEqual([500, 500]);
    expect(corte.controlli.map((controllo) => controllo.codice)).toEqual(["tranche_non_a_cento"]);
    expect(tranche(1000, [])).toMatchObject({ importi: [], controlli: [{ codice: "dati_mancanti", livello: "errore" }] });
  });

  it("imponibile, IVA e totale al centesimo, con l'etichetta di stima", () => {
    expect(totaliConIva(15600, PARAMETRI.iva)).toEqual({
      etichettaFiscale: ETICHETTA_STIMA_FISCALE,
      imponibile: 15600,
      aliquota: 0.22,
      iva: 3432,
      totale: 19032,
    });
    // 0,25 × 22% = 0,055 → 0,06 (arrotondamento commerciale)
    expect(totaliConIva(0.25, 0.22)).toMatchObject({ iva: 0.06, totale: 0.31 });
    expect(totaliConIva(300, 0.22)).toMatchObject({ iva: 66, totale: 366 });
  });
});

describe("programma investitori e partner", () => {
  it("programma investitori: percentuale del prezzo di vendita finale", () => {
    expect(feeProgrammaInvestitori(300000, PARAMETRI)).toBe(12000);
    expect(feeProgrammaInvestitori(333333.33, PARAMETRI)).toBe(13333.33);
  });

  it("i mesi dalla segnalazione contano compreso il giorno corrispondente", () => {
    expect(rientraNeiMesi("2026-03-15", "2026-03-15", 12)).toBe(true);
    expect(rientraNeiMesi("2026-03-15", "2027-03-15", 12)).toBe(true);
    expect(rientraNeiMesi("2026-03-15", "2027-03-16", 12)).toBe(false);
    expect(rientraNeiMesi("2026-03-15", "2026-03-14", 12)).toBe(false);
  });

  it("fine mese e anni bisestili", () => {
    expect(rientraNeiMesi("2026-01-31", "2026-02-28", 1)).toBe(true);
    expect(rientraNeiMesi("2026-01-31", "2026-03-01", 1)).toBe(false);
    expect(rientraNeiMesi("2024-02-29", "2025-02-28", 12)).toBe(true);
    expect(rientraNeiMesi("2024-02-29", "2025-03-01", 12)).toBe(false);
    expect(rientraNeiMesi("2026-02-30", "2026-03-01", 12)).toBe(false);
    expect(rientraNeiMesi("2026-03-01", "domani", 12)).toBe(false);
  });

  it("compenso del partner: percentuale della nostra fee, solo se rientra", () => {
    const dentro = compensoPartner({ feeNostra: 15600, dataSegnalazione: "2026-03-15", dataFee: "2027-03-15" }, PARAMETRI);
    expect(dentro).toEqual({ rientra: true, scadenza: "2027-03-15", compenso: 1248 });
    const fuori = compensoPartner({ feeNostra: 15600, dataSegnalazione: "2026-03-15", dataFee: "2027-04-01" }, PARAMETRI);
    expect(fuori).toEqual({ rientra: false, scadenza: "2027-03-15", compenso: 0 });
    const senzaData = compensoPartner({ feeNostra: 15600, dataSegnalazione: "", dataFee: "2027-04-01" }, PARAMETRI);
    expect(senzaData).toEqual({ rientra: false, scadenza: null, compenso: 0 });
  });

  it("i mesi del partner vengono dai parametri", () => {
    const sei: ParametriRenovation = { ...PARAMETRI, partner: { percentuale: 0.08, mesi: 6 } };
    expect(compensoPartner({ feeNostra: 10000, dataSegnalazione: "2026-01-10", dataFee: "2026-08-01" }, sei).rientra).toBe(false);
    expect(compensoPartner({ feeNostra: 10000, dataSegnalazione: "2026-01-10", dataFee: "2026-07-10" }, sei).compenso).toBe(800);
  });
});
