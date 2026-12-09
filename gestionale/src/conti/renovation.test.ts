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

// Listino di ESEMPIO: scaglioni 9% fino a 120.000, 6% fino a 350.000, 4% oltre; minimo 8.000.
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
    // 120.000 × 9% + (350.000 − 120.000) × 6% + (450.000 − 350.000) × 4% = 10.800 + 13.800 + 4.000
    const tre = feeProjectManagement(450000, PARAMETRI);
    expect(tre.fee).toBe(28600);
    expect(tre.feeScaglioni).toBe(28600);
    expect(tre.dettaglio).toEqual([
      { da: 0, fino: 120000, aliquota: 0.09, imponibile: 120000, fee: 10800 },
      { da: 120000, fino: 350000, aliquota: 0.06, imponibile: 350000 - 120000, fee: 13800 },
      { da: 350000, fino: null, aliquota: 0.04, imponibile: 100000, fee: 4000 },
    ]);
  });

  it("ai confini del secondo scaglione (350.000) nessun salto", () => {
    // 10.800 + (350.000 − 120.000) × 6% = 24.600 esatti al confine; un centesimo in più o in meno sposta la fee
    // di 0,06 o 0,04 centesimi, che al centesimo non si vedono.
    expect(feeProjectManagement(349999.99, PARAMETRI).fee).toBe(24600);
    expect(feeProjectManagement(350000, PARAMETRI).fee).toBe(24600);
    expect(feeProjectManagement(350000.01, PARAMETRI).fee).toBe(24600);
    expect(feeProjectManagement(350000, PARAMETRI).dettaglio.map((voce) => voce.imponibile)).toEqual([120000, 350000 - 120000, 0]);
    expect(feeProjectManagement(350100, PARAMETRI).fee).toBe(24604);
  });

  it("il dettaglio è al centesimo e somma esattamente alla fee degli scaglioni", () => {
    // 120.000 × 9% = 10.800; 3.456,789 × 6% = 207,40734 → 207,41. Somma 11.007,41.
    const risultato = feeProjectManagement(123456.789, PARAMETRI);
    expect(risultato.dettaglio.map((voce) => voce.fee)).toEqual([10800, 207.41, 0]);
    expect(risultato.feeScaglioni).toBe(11007.41);
    expect(risultato.fee).toBe(11007.41);
    const casuale = generatore(19);
    for (let prova = 0; prova < 300; prova += 1) {
      const budget = Math.round(casuale() * 900_000_000) / 1000;
      const { dettaglio, feeScaglioni } = feeProjectManagement(budget, PARAMETRI);
      const somma = dettaglio.reduce((totale, voce) => totale + inCentesimi(voce.fee), 0);
      expect(somma).toBe(inCentesimi(feeScaglioni));
      for (const voce of dettaglio) expect(inCentesimi(voce.fee) / 100).toBe(voce.fee);
    }
  });

  it("al centesimo, con budget non tondi", () => {
    // 120.000 × 9% + 3.333,33 × 6% = 10.800 + 199,9998
    expect(feeProjectManagement(123333.33, PARAMETRI).fee).toBe(11000);
  });

  it("proprietà: la fee cresce col budget, senza salti ai limiti, e gli imponibili sommano al budget", () => {
    const casuale = generatore(7);
    let precedente = -1;
    const budgets = Array.from({ length: 300 }, () => Math.round(casuale() * 800000 * 100) / 100).sort((a, b) => a - b);
    for (const budget of [...budgets, 119999.99, 120000, 120000.01, 349999.99, 350000, 350000.01].sort((a, b) => a - b)) {
      const risultato = feeProjectManagement(budget, PARAMETRI);
      expect(risultato.fee).toBeGreaterThanOrEqual(precedente);
      precedente = risultato.fee;
      const somma = risultato.dettaglio.reduce((totale, voce) => totale + voce.imponibile, 0);
      expect(Math.abs(somma - budget)).toBeLessThan(1e-6);
    }
    expect(feeProjectManagement(120000.01, PARAMETRI).fee - feeProjectManagement(120000, PARAMETRI).fee).toBeLessThanOrEqual(0.01);
  });

  it("budget mancante, non valido o negativo: errore e fee zero", () => {
    expect(feeProjectManagement(null, PARAMETRI)).toMatchObject({ fee: 0, controlli: [{ codice: "dati_mancanti" }] });
    expect(feeProjectManagement(-1, PARAMETRI)).toMatchObject({ fee: 0, controlli: [{ codice: "dati_non_validi" }] });
    // NaN o infinito non sono «mancanti»: c'è scritto qualcosa che non è un numero.
    for (const budget of [Number.NaN, Number.POSITIVE_INFINITY]) {
      const risultato = feeProjectManagement(budget, PARAMETRI);
      expect(risultato).toMatchObject({ fee: 0, dettaglio: [], controlli: [{ codice: "dati_non_validi", livello: "errore" }] });
      expect(risultato.controlli[0]?.messaggio).toContain("non è valido");
    }
  });

  it("parametri incompleti o scritti male: errore nei controlli, fee zero, nessuna eccezione", () => {
    const rotti: unknown[] = [
      { ...PARAMETRI, projectManagement: undefined },
      { ...PARAMETRI, projectManagement: { minimo: 8000, scaglioni: "tanti" } },
      { ...PARAMETRI, projectManagement: { minimo: 8000, scaglioni: [null, { fino: null, aliquota: 0.04 }] } },
      { ...PARAMETRI, projectManagement: { minimo: -1, scaglioni: PARAMETRI.projectManagement.scaglioni } },
      { ...PARAMETRI, projectManagement: { minimo: 8000, scaglioni: [{ fino: 100000, aliquota: 0.09 }] } },
      null,
    ];
    for (const parametri of rotti) {
      const risultato = feeProjectManagement(200000, parametri as ParametriRenovation);
      expect(risultato.fee).toBe(0);
      expect(risultato.minimo).toBeNull();
      expect(risultato.dettaglio).toEqual([]);
      expect(risultato.controlli.length).toBeGreaterThan(0);
      expect(risultato.controlli.every((controllo) => controllo.codice === "parametri_non_validi")).toBe(true);
    }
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
    // Un importo pagato negativo o non valido non si scala, e lo si dice.
    const sbagliato = feeNetta(15600, { advisory: null, pacchetto: -100 });
    expect(sbagliato.feeNetta).toBe(15600);
    expect(sbagliato.controlli.map((controllo) => controllo.codice)).toEqual(["dati_non_validi"]);
    expect(feeNetta(15600, { advisory: Number.NaN }).controlli.map((controllo) => controllo.codice)).toEqual(["dati_non_validi"]);
  });

  it("importi pagati letti male dal database: non si scala niente, nessuna eccezione", () => {
    for (const pagati of [null, undefined, "advisory", 42]) {
      expect(feeNetta(1000, pagati as unknown as { advisory?: number | null })).toEqual({
        fee: 1000,
        advisoryScalato: 0,
        pacchettoScalato: 0,
        feeNetta: 1000,
        controlli: [],
      });
    }
  });

  it("una fee non valida non dà una fee netta", () => {
    for (const fee of [Number.NaN, -1, Number.POSITIVE_INFINITY]) {
      const risultato = feeNetta(fee, { advisory: 300 });
      expect(risultato.feeNetta).toBe(0);
      expect(risultato.controlli.map((controllo) => controllo.codice)).toEqual(["dati_non_validi"]);
    }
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

  it("importo o percentuali non validi: nessuna tranche e un errore, mai NaN", () => {
    expect(tranche(Number.NaN, PARAMETRI.tranche)).toMatchObject({ importi: [], controlli: [{ codice: "dati_non_validi", livello: "errore" }] });
    expect(tranche(-100, PARAMETRI.tranche)).toMatchObject({ importi: [], controlli: [{ codice: "dati_non_validi" }] });
    expect(tranche(null, PARAMETRI.tranche)).toMatchObject({ importi: [], controlli: [{ codice: "dati_mancanti" }] });
    expect(tranche(1000, [0.5, Number.NaN])).toMatchObject({ importi: [], controlli: [{ codice: "dati_non_validi" }] });
    expect(tranche(1000, [0.5, -0.2, 0.7])).toMatchObject({ importi: [], controlli: [{ codice: "dati_non_validi" }] });
    // Oltre il 100% l'ultima tranche verrebbe negativa.
    expect(tranche(1000, [0.6, 0.6, 0.3])).toMatchObject({ importi: [], controlli: [{ codice: "dati_non_validi" }] });
    expect(tranche(1000, "30/40/30" as unknown as number[])).toMatchObject({ importi: [], controlli: [{ codice: "dati_mancanti" }] });
  });

  it("imponibile, IVA e totale al centesimo, con l'etichetta di stima", () => {
    expect(totaliConIva(15600, PARAMETRI.iva)).toEqual({
      etichettaFiscale: ETICHETTA_STIMA_FISCALE,
      imponibile: 15600,
      aliquota: 0.22,
      iva: 3432,
      totale: 19032,
      controlli: [],
    });
    // 0,25 × 22% = 0,055 → 0,06 (arrotondamento commerciale)
    expect(totaliConIva(0.25, 0.22)).toMatchObject({ iva: 0.06, totale: 0.31 });
    expect(totaliConIva(300, 0.22)).toMatchObject({ iva: 66, totale: 366 });
    // Una nota di credito ha imponibile negativo.
    expect(totaliConIva(-300, 0.22)).toMatchObject({ imponibile: -300, iva: -66, totale: -366, controlli: [] });
  });

  it("imponibile o aliquota non validi: niente NaN, un errore", () => {
    expect(totaliConIva(Number.NaN, 0.22)).toMatchObject({ imponibile: null, iva: null, totale: null, controlli: [{ codice: "dati_non_validi" }] });
    expect(totaliConIva(null, 0.22)).toMatchObject({ totale: null, controlli: [{ codice: "dati_mancanti" }] });
    // 22 invece di 0,22: è un errore di battitura, non un'IVA del 2.200%.
    expect(totaliConIva(100, 22)).toMatchObject({ totale: null, controlli: [{ codice: "dati_non_validi" }] });
  });
});

describe("programma investitori e partner", () => {
  it("programma investitori: percentuale del prezzo di vendita finale", () => {
    expect(feeProgrammaInvestitori(300000, PARAMETRI)).toBe(12000);
    expect(feeProgrammaInvestitori(333333.33, PARAMETRI)).toBe(13333.33);
    expect(feeProgrammaInvestitori(null, PARAMETRI)).toBeNull();
    expect(feeProgrammaInvestitori(-1, PARAMETRI)).toBeNull();
    expect(feeProgrammaInvestitori(300000, { ...PARAMETRI, programmaInvestitori: Number.NaN })).toBeNull();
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

  it("mesi non interi o negativi: falso, senza eccezioni", () => {
    expect(rientraNeiMesi("2026-03-15", "2026-04-01", 12.5)).toBe(false);
    expect(rientraNeiMesi("2026-03-15", "2026-04-01", -1)).toBe(false);
    expect(rientraNeiMesi("2026-03-15", "2026-04-01", Number.NaN)).toBe(false);
  });

  it("compenso del partner: percentuale della nostra fee, solo se rientra", () => {
    const dentro = compensoPartner({ feeNostra: 15600, dataSegnalazione: "2026-03-15", dataFee: "2027-03-15" }, PARAMETRI);
    expect(dentro).toEqual({ rientra: true, scadenza: "2027-03-15", compenso: 1248, controlli: [] });
    const fuori = compensoPartner({ feeNostra: 15600, dataSegnalazione: "2026-03-15", dataFee: "2027-04-01" }, PARAMETRI);
    expect(fuori).toEqual({ rientra: false, scadenza: "2027-03-15", compenso: 0, controlli: [] });
    const senzaData = compensoPartner({ feeNostra: 15600, dataSegnalazione: "", dataFee: "2027-04-01" }, PARAMETRI);
    expect(senzaData).toMatchObject({ rientra: false, scadenza: null, compenso: 0, controlli: [{ codice: "dati_mancanti" }] });
    const dataSbagliata = compensoPartner({ feeNostra: 15600, dataSegnalazione: "2026-03-15", dataFee: "2027-02-30" }, PARAMETRI);
    expect(dataSbagliata).toMatchObject({ rientra: false, compenso: 0, controlli: [{ codice: "dati_non_validi" }] });
    const feeSbagliata = compensoPartner({ feeNostra: Number.NaN, dataSegnalazione: "2026-03-15", dataFee: "2026-05-01" }, PARAMETRI);
    expect(feeSbagliata).toMatchObject({ rientra: true, compenso: 0, controlli: [{ codice: "dati_non_validi" }] });
  });

  it("dati del partner letti male dal database: errori nei controlli, nessuna eccezione", () => {
    type DatiPartner = Parameters<typeof compensoPartner>[0];
    const senzaDati = compensoPartner(null as unknown as DatiPartner, PARAMETRI);
    expect(senzaDati).toMatchObject({ rientra: false, scadenza: null, compenso: 0 });
    expect(senzaDati.controlli.map((controllo) => [controllo.codice, controllo.livello])).toEqual([
      ["dati_mancanti", "errore"],
      ["dati_mancanti", "errore"],
      ["dati_mancanti", "errore"],
    ]);
    // Una data che non è un testo è scritta male, non mancante; nessuna scadenza senza la segnalazione.
    const dateNumeriche = compensoPartner({ feeNostra: 1000, dataSegnalazione: 20260315, dataFee: "2026-05-01" } as unknown as DatiPartner, PARAMETRI);
    expect(dateNumeriche).toMatchObject({ rientra: false, scadenza: null, compenso: 0, controlli: [{ codice: "dati_non_validi" }] });
  });

  it("partner con mesi non interi o parametri incompleti: un errore nei controlli, nessuna eccezione", () => {
    const dati = { feeNostra: 10000, dataSegnalazione: "2026-01-10", dataFee: "2026-07-10" };
    const rotti: unknown[] = [
      { ...PARAMETRI, partner: { percentuale: 0.08, mesi: 12.5 } },
      { ...PARAMETRI, partner: { percentuale: 0.08, mesi: 0 } },
      { ...PARAMETRI, partner: { percentuale: 8, mesi: 12 } },
      { ...PARAMETRI, partner: undefined },
      undefined,
    ];
    for (const parametri of rotti) {
      const risultato = compensoPartner(dati, parametri as ParametriRenovation);
      expect(risultato).toMatchObject({ rientra: false, scadenza: null, compenso: 0 });
      expect(risultato.controlli.map((controllo) => controllo.codice)).toContain("parametri_non_validi");
      // Anche il listino si legge senza eccezioni: i mesi che non vanno non si scrivono.
      const voci = vociListino(parametri as ParametriRenovation);
      expect(voci.find((voce) => voce.codice === "partner")?.nota).toContain("da impostare nei parametri");
    }
    const senzaPrezzi = vociListino({ ...PARAMETRI, advisoryPreliminare: Number.NaN } as ParametriRenovation);
    expect(senzaPrezzi.find((voce) => voce.codice === "advisory")?.prezzo).toBeNull();
  });

  it("i mesi del partner vengono dai parametri", () => {
    const sei: ParametriRenovation = { ...PARAMETRI, partner: { percentuale: 0.08, mesi: 6 } };
    expect(compensoPartner({ feeNostra: 10000, dataSegnalazione: "2026-01-10", dataFee: "2026-08-01" }, sei).rientra).toBe(false);
    expect(compensoPartner({ feeNostra: 10000, dataSegnalazione: "2026-01-10", dataFee: "2026-07-10" }, sei).compenso).toBe(800);
  });
});
