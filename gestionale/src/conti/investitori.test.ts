import { describe, expect, it } from "vitest";
import {
  MESI_MASSIMI_PRESTITO,
  pianoPrestito,
  rendimentoDaImporti,
  rendimentoPosizione,
  type PeriodicitaInteressi,
  type PosizioneInvestitore,
} from "./investitori";
import { inCentesimi } from "./numeri";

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

describe("piano di un prestito a rendimento fisso", () => {
  it("interessi alla scadenza: una sola riga", () => {
    const piano = pianoPrestito({ capitale: 50000, tassoAnnuo: 0.08, dataInizio: "2026-01-15", mesi: 18, interessi: "scadenza" });
    expect(piano.righe).toEqual([
      { numero: 1, data: "2027-07-15", mesi: 18, quotaInteressi: 6000, quotaCapitale: 50000, totale: 56000 },
    ]);
    expect(piano).toMatchObject({ dataScadenza: "2027-07-15", totaleInteressi: 6000, totaleCapitale: 50000, totale: 56000, controlli: [] });
  });

  it("trimestrale su dodici mesi, partendo da fine mese: le date non scivolano", () => {
    const piano = pianoPrestito({ capitale: 100000, tassoAnnuo: 0.07, dataInizio: "2026-03-31", mesi: 12, interessi: "trimestrale" });
    expect(piano.righe.map((voce) => voce.data)).toEqual(["2026-06-30", "2026-09-30", "2026-12-31", "2027-03-31"]);
    expect(piano.righe.map((voce) => voce.quotaInteressi)).toEqual([1750, 1750, 1750, 1750]);
    expect(piano.righe.map((voce) => voce.quotaCapitale)).toEqual([0, 0, 0, 100000]);
    expect(piano.righe[3]?.totale).toBe(101750);
    expect(piano.totaleInteressi).toBe(7000);
  });

  it("dieci mesi trimestrali: l'ultima riga è più corta", () => {
    const piano = pianoPrestito({ capitale: 30000, tassoAnnuo: 0.05, dataInizio: "2026-01-01", mesi: 10, interessi: "trimestrale" });
    expect(piano.righe.map((voce) => voce.mesi)).toEqual([3, 3, 3, 1]);
    expect(piano.righe.map((voce) => voce.quotaInteressi)).toEqual([375, 375, 375, 125]);
    expect(piano.righe.map((voce) => voce.data)).toEqual(["2026-04-01", "2026-07-01", "2026-10-01", "2026-11-01"]);
    expect(piano.dataScadenza).toBe("2026-11-01");
  });

  it("semestrale e annuale su diciotto mesi", () => {
    const semestrale = pianoPrestito({ capitale: 20000, tassoAnnuo: 0.06, dataInizio: "2026-02-28", mesi: 18, interessi: "semestrale" });
    expect(semestrale.righe.map((voce) => [voce.data, voce.quotaInteressi])).toEqual([
      ["2026-08-28", 600],
      ["2027-02-28", 600],
      ["2027-08-28", 600],
    ]);
    const annuale = pianoPrestito({ capitale: 20000, tassoAnnuo: 0.06, dataInizio: "2026-02-28", mesi: 18, interessi: "annuale" });
    expect(annuale.righe.map((voce) => [voce.mesi, voce.quotaInteressi])).toEqual([
      [12, 1200],
      [6, 600],
    ]);
  });

  it("si arrotondano gli interessi maturati: la somma è esatta al centesimo", () => {
    // 1.000 × 1,01% × 3 / 12 = 2,525 a trimestre. Maturati al centesimo: 2,53 · 5,05 · 7,58 · 10,10;
    // le righe sono le differenze: 2,53 · 2,52 · 2,53 · 2,52. L'anno intero fa 10,10.
    const piano = pianoPrestito({ capitale: 1000, tassoAnnuo: 0.0101, dataInizio: "2026-01-01", mesi: 12, interessi: "trimestrale" });
    expect(piano.righe.map((voce) => voce.quotaInteressi)).toEqual([2.53, 2.52, 2.53, 2.52]);
    expect(piano.totaleInteressi).toBe(10.1);
    for (const interessi of ["scadenza", "trimestrale", "semestrale", "annuale"] as const) {
      for (const mesi of [1, 5, 7, 13, 25, 37]) {
        const altro = pianoPrestito({ capitale: 12345.67, tassoAnnuo: 0.0789, dataInizio: "2024-01-31", mesi, interessi });
        const somma = altro.righe.reduce((totale, voce) => totale + inCentesimi(voce.quotaInteressi), 0);
        expect(somma).toBe(inCentesimi(altro.totaleInteressi));
        expect(altro.righe.reduce((totale, voce) => totale + voce.mesi, 0)).toBe(mesi);
        expect(altro.righe.at(-1)?.quotaCapitale).toBe(12345.67);
      }
    }
  });

  it("importi piccoli e tante righe: nessuna riga va sotto zero", () => {
    // 1 € al 2% per 36 mesi: mezzo centesimo a trimestre, 6 centesimi in tutto. Arrotondando riga per
    // riga sarebbero 11 righe da 0,01 e un'ultima da -0,05.
    const piano = pianoPrestito({ capitale: 1, tassoAnnuo: 0.02, dataInizio: "2026-01-01", mesi: 36, interessi: "trimestrale" });
    expect(piano.righe.map((voce) => voce.quotaInteressi)).toEqual([0.01, 0, 0.01, 0, 0.01, 0, 0.01, 0, 0.01, 0, 0.01, 0]);
    expect(piano.totaleInteressi).toBe(0.06);
  });

  it("proprietà: per prestiti a caso nessuna riga è negativa e la somma è il totale", () => {
    const casuale = generatore(23);
    const periodicita = ["scadenza", "trimestrale", "semestrale", "annuale"] as const;
    for (let prova = 0; prova < 400; prova += 1) {
      const capitale = Math.round(casuale() * (casuale() < 0.3 ? 500 : 5_000_000)) / 100;
      const tassoAnnuo = Math.round(casuale() * 15000) / 100000;
      const mesi = 1 + Math.floor(casuale() * 120);
      const interessi = periodicita[Math.floor(casuale() * periodicita.length)] ?? "scadenza";
      const piano = pianoPrestito({ capitale, tassoAnnuo, dataInizio: "2026-01-31", mesi, interessi });
      expect(piano.controlli).toEqual([]);
      for (const riga of piano.righe) expect(riga.quotaInteressi).toBeGreaterThanOrEqual(0);
      const somma = piano.righe.reduce((totale, voce) => totale + inCentesimi(voce.quotaInteressi), 0);
      expect(somma).toBe(inCentesimi(piano.totaleInteressi));
      expect(inCentesimi(piano.totaleInteressi)).toBe(inCentesimi((capitale * tassoAnnuo * mesi) / 12));
    }
  });

  it("durata e tasso hanno un tetto: oltre 600 mesi o oltre il 100% l'anno è un errore di battitura", () => {
    const base = { capitale: 1000, tassoAnnuo: 0.05, dataInizio: "2026-01-01", interessi: "trimestrale" as PeriodicitaInteressi };
    expect(pianoPrestito({ ...base, mesi: MESI_MASSIMI_PRESTITO }).righe).toHaveLength(MESI_MASSIMI_PRESTITO / 3);
    expect(pianoPrestito({ ...base, mesi: MESI_MASSIMI_PRESTITO + 1 })).toMatchObject({
      righe: [],
      controlli: [{ codice: "dati_non_validi", livello: "errore" }],
    });
    expect(pianoPrestito({ ...base, mesi: 1e9 }).righe).toEqual([]);
    expect(pianoPrestito({ ...base, mesi: 12, tassoAnnuo: 1 }).controlli).toEqual([]);
    const otto = pianoPrestito({ ...base, mesi: 12, tassoAnnuo: 8 });
    expect(otto).toMatchObject({ righe: [], controlli: [{ codice: "dati_non_validi" }] });
    expect(otto.controlli[0]?.messaggio).toContain("100%");
  });

  it("fine febbraio negli anni bisestili", () => {
    expect(pianoPrestito({ capitale: 1000, tassoAnnuo: 0.1, dataInizio: "2024-01-31", mesi: 1, interessi: "scadenza" }).dataScadenza).toBe(
      "2024-02-29",
    );
    expect(pianoPrestito({ capitale: 1000, tassoAnnuo: 0.1, dataInizio: "2026-01-31", mesi: 1, interessi: "scadenza" }).dataScadenza).toBe(
      "2026-02-28",
    );
  });

  it("tasso zero: solo il capitale alla scadenza", () => {
    const piano = pianoPrestito({ capitale: 5000, tassoAnnuo: 0, dataInizio: "2026-01-01", mesi: 6, interessi: "trimestrale" });
    expect(piano.righe.map((voce) => voce.totale)).toEqual([0, 5000]);
  });

  it("dati sbagliati: nessuna riga, errori", () => {
    const sbagliati = [
      { capitale: -1, tassoAnnuo: 0.05, dataInizio: "2026-01-01", mesi: 12, interessi: "scadenza" as PeriodicitaInteressi },
      { capitale: 1000, tassoAnnuo: -0.05, dataInizio: "2026-01-01", mesi: 12, interessi: "scadenza" as PeriodicitaInteressi },
      { capitale: 1000, tassoAnnuo: 0.05, dataInizio: "2026-01-01", mesi: 0, interessi: "scadenza" as PeriodicitaInteressi },
      { capitale: 1000, tassoAnnuo: 0.05, dataInizio: "2026-01-01", mesi: 1.5, interessi: "scadenza" as PeriodicitaInteressi },
      { capitale: 1000, tassoAnnuo: 0.05, dataInizio: "", mesi: 12, interessi: "scadenza" as PeriodicitaInteressi },
      { capitale: 1000, tassoAnnuo: 0.05, dataInizio: "2026-01-01", mesi: 12, interessi: "mensile" as string as PeriodicitaInteressi },
      { capitale: Number.NaN, tassoAnnuo: 0.05, dataInizio: "2026-01-01", mesi: 12, interessi: "scadenza" as PeriodicitaInteressi },
      { capitale: 1000, tassoAnnuo: Number.POSITIVE_INFINITY, dataInizio: "2026-01-01", mesi: 12, interessi: "scadenza" as PeriodicitaInteressi },
      { capitale: null as unknown as number, tassoAnnuo: 0.05, dataInizio: "2026-01-01", mesi: 12, interessi: "scadenza" as PeriodicitaInteressi },
    ];
    for (const input of sbagliati) {
      const piano = pianoPrestito(input);
      expect(piano.righe).toEqual([]);
      expect(piano.dataScadenza).toBeNull();
      expect(piano.controlli.length).toBeGreaterThan(0);
    }
  });
});

describe("rendimento", () => {
  it("da importi: guadagno, rendimento, annuo composto e semplice", () => {
    const risultato = rendimentoDaImporti(100000, 120000, 24);
    expect(risultato.guadagno).toBe(20000);
    expect(risultato.rendimento).toBeCloseTo(0.2, 12);
    expect(risultato.rendimentoAnnuo).toBeCloseTo(Math.sqrt(1.2) - 1, 12);
    expect(risultato.tassoAnnuoSemplice).toBeCloseTo(0.1, 12);
    expect(rendimentoDaImporti(100000, 80000, 12)).toMatchObject({ guadagno: -20000, rendimento: -0.2 });
  });

  it("capitale zero o mesi mancanti: null, non zero", () => {
    expect(rendimentoDaImporti(0, 1000, 12)).toMatchObject({ guadagno: 1000, rendimento: null, rendimentoAnnuo: null });
    expect(rendimentoDaImporti(1000, 1100, null)).toMatchObject({ rendimento: 0.1, rendimentoAnnuo: null, tassoAnnuoSemplice: null });
    expect(rendimentoDaImporti(1000, 1100, 0).rendimentoAnnuo).toBeNull();
  });

  it("importi non validi: tutto null e un errore, mai NaN", () => {
    expect(rendimentoDaImporti(Number.NaN, 1100, 12)).toMatchObject({ guadagno: null, rendimento: null, controlli: [{ codice: "dati_non_validi" }] });
    expect(rendimentoDaImporti(-1000, 1100, 12)).toMatchObject({ guadagno: null, controlli: [{ codice: "dati_non_validi" }] });
    expect(rendimentoDaImporti(1000, null as unknown as number, 12)).toMatchObject({ guadagno: null, controlli: [{ codice: "dati_mancanti" }] });
  });

  it("prestito fisso: il tasso semplice è il tasso del prestito", () => {
    const risultato = rendimentoPosizione({ formula: "prestito_fisso", capitale: 50000, tassoAnnuo: 0.08, mesi: 18 });
    expect(risultato.guadagno).toBeCloseTo(6000, 9);
    expect(risultato.rendimento).toBeCloseTo(0.12, 12);
    expect(risultato.tassoAnnuoSemplice).toBeCloseTo(0.08, 12);
  });

  it("quota dell'utile e socio: utile × quota", () => {
    for (const formula of ["quota_utile", "socio"] as const) {
      const risultato = rendimentoPosizione({ formula, capitale: 40000, quota: 0.4, utileOperazione: 30000, mesi: 12 });
      expect(risultato.guadagno).toBeCloseTo(12000, 9);
      expect(risultato.rendimentoAnnuo).toBeCloseTo(0.3, 12);
    }
  });

  it("per conto dell'investitore: utile meno il nostro compenso, mai oltre l'utile", () => {
    const percentuale = rendimentoPosizione({
      formula: "conto_investitore",
      capitale: 100000,
      utileOperazione: 30000,
      compensoGestione: { tipo: "percentuale", valore: 0.2 },
      mesi: 12,
    });
    expect(percentuale.guadagno).toBeCloseTo(24000, 9);
    const importo = rendimentoPosizione({
      formula: "conto_investitore",
      capitale: 100000,
      utileOperazione: 30000,
      compensoGestione: { tipo: "importo", valore: 5000 },
      mesi: 12,
    });
    expect(importo.guadagno).toBe(25000);
    const oltre = rendimentoPosizione({
      formula: "conto_investitore",
      capitale: 100000,
      utileOperazione: 30000,
      compensoGestione: { tipo: "importo", valore: 50000 },
      mesi: 12,
    });
    expect(oltre.guadagno).toBe(0);
    const perdita = rendimentoPosizione({
      formula: "conto_investitore",
      capitale: 100000,
      utileOperazione: -10000,
      compensoGestione: { tipo: "percentuale", valore: 0.2 },
      mesi: 12,
    });
    expect(perdita.guadagno).toBe(-10000);
    const mezzaQuota = rendimentoPosizione({
      formula: "conto_investitore",
      capitale: 50000,
      utileOperazione: 30000,
      quota: 0.5,
      compensoGestione: null,
      mesi: 6,
    });
    expect(mezzaQuota.guadagno).toBe(15000);
  });

  it("compenso di gestione fuori misura: errore e nessun guadagno, mai un guadagno negativo in silenzio", () => {
    const base = { formula: "conto_investitore" as const, capitale: 100000, utileOperazione: 30000, mesi: 12 };
    // 1,5 vorrebbe dire trattenere il 150% dell'utile; 20 è «20%» scritto senza la virgola.
    for (const valore of [1.5, 20, -0.1, Number.NaN]) {
      const risultato = rendimentoPosizione({ ...base, compensoGestione: { tipo: "percentuale", valore } });
      expect(risultato).toMatchObject({ guadagno: null, rendimento: null, controlli: [{ codice: "dati_non_validi", livello: "errore" }] });
    }
    const negativo = rendimentoPosizione({ ...base, compensoGestione: { tipo: "importo", valore: -5000 } });
    expect(negativo).toMatchObject({ guadagno: null, controlli: [{ codice: "dati_non_validi" }] });
    const sconosciuto = rendimentoPosizione({ ...base, compensoGestione: { tipo: "forfait", valore: 1 } as unknown as { tipo: "importo"; valore: number } });
    expect(sconosciuto).toMatchObject({ guadagno: null, controlli: [{ codice: "dati_non_validi" }] });
    // Al limite: il 100% dell'utile lascia all'investitore solo il capitale.
    expect(rendimentoPosizione({ ...base, compensoGestione: { tipo: "percentuale", valore: 1 } })).toMatchObject({ guadagno: 0, controlli: [] });
  });

  it("tasso, quota, utile e durata non validi: errore e null", () => {
    const sbagliate: PosizioneInvestitore[] = [
      { formula: "prestito_fisso", capitale: 50000, tassoAnnuo: 8, mesi: 12 },
      { formula: "prestito_fisso", capitale: 50000, tassoAnnuo: -0.01, mesi: 12 },
      { formula: "prestito_fisso", capitale: 50000, tassoAnnuo: 0.08, mesi: 0 },
      { formula: "prestito_fisso", capitale: -1, tassoAnnuo: 0.08, mesi: 12 },
      { formula: "quota_utile", capitale: 40000, quota: 1.4, utileOperazione: 30000, mesi: 12 },
      { formula: "socio", capitale: 40000, quota: 0.4, utileOperazione: Number.NaN, mesi: 12 },
      { formula: "conto_investitore", capitale: 40000, quota: 2, utileOperazione: 30000, compensoGestione: null, mesi: 12 },
    ];
    for (const posizione of sbagliate) {
      const risultato = rendimentoPosizione(posizione);
      expect(risultato.guadagno).toBeNull();
      expect(risultato.controlli.length).toBeGreaterThan(0);
      expect(risultato.controlli.every((controllo) => controllo.livello === "errore")).toBe(true);
    }
  });
});
