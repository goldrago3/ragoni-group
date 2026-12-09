import { describe, expect, it } from "vitest";
import { calcolaMaxVeloce, formulaMaxVeloce } from "./max-veloce";
import type { ParametriMaxVeloce } from "./parametri";
import { PARAMETRI_ESEMPIO } from "./parametri-esempio";
import { ETICHETTA_STIMA_FISCALE } from "./tipi";

const PARAMETRI = PARAMETRI_ESEMPIO.maxVeloce;

describe("max veloce da annuncio", () => {
  // 80 mq in Semicentro (2.400 €/mq nel peggiore): V = 192.000. Pratiche 5.000.
  const risultato = calcolaMaxVeloce({ mq: 80, zona: "Semicentro", pratiche: 5000 }, PARAMETRI);

  it("uscita del peggiore = mq × €/mq della zona", () => {
    expect(risultato.uscitaEuroMq).toBe(2400);
    expect(risultato.uscita).toBe(192000);
    expect(risultato.etichettaFiscale).toBe(ETICHETTA_STIMA_FISCALE);
  });

  it("la formula, con i lavori al minimo e al massimo dell'intervallo", () => {
    const costiSenzaLavori = 5000 + 2500 + 192000 * 0.02;
    const divisore = 1 + 0.09 + 0.03;
    expect(risultato.conLavoriMinimi?.lavori).toBe(80 * 550);
    expect(risultato.conLavoriMinimi?.prezzoMax).toBeCloseTo((192000 / 1.22 - 44000 * 1.12 - costiSenzaLavori) / divisore, 6);
    expect(risultato.conLavoriMinimi?.prezzoLimite).toBeCloseTo((192000 / 1.18 - 44000 * 1.12 - costiSenzaLavori) / divisore, 6);
    expect(risultato.conLavoriMassimi?.lavori).toBe(80 * 650);
    expect(risultato.conLavoriMassimi?.prezzoMax).toBeCloseTo((192000 / 1.22 - 52000 * 1.12 - costiSenzaLavori) / divisore, 6);
    expect(risultato.conLavoriMassimi?.prezzoMax ?? 0).toBeLessThan(risultato.conLavoriMinimi?.prezzoMax ?? 0);
    expect(risultato.controlli).toEqual([]);
  });

  it("al prezzo max il ROI del modello semplificato vale il ROI max (proprietà)", () => {
    for (const estremo of [risultato.conLavoriMinimi, risultato.conLavoriMassimi]) {
      const prezzo = estremo?.prezzoMax ?? 0;
      const lavori = estremo?.lavori ?? 0;
      const costi = prezzo * (1 + 0.09 + 0.03) + lavori * 1.12 + 5000 + 2500 + 192000 * 0.02;
      expect(Math.abs(192000 / costi - 1 - 0.22)).toBeLessThan(1e-9);
    }
  });

  it("asta o privato senza agenzia: niente provvigione d'acquisto, prezzo più alto", () => {
    const senza = calcolaMaxVeloce({ mq: 80, zona: "Semicentro", pratiche: 5000, senzaProvvigioneAcquisto: true }, PARAMETRI);
    expect(senza.conLavoriMinimi?.prezzoMax ?? 0).toBeGreaterThan(risultato.conLavoriMinimi?.prezzoMax ?? 0);
  });

  it("la zona si trova anche con maiuscole e spazi diversi; l'uscita scritta a mano vale più della zona", () => {
    expect(calcolaMaxVeloce({ mq: 50, zona: "  periferia " }, PARAMETRI).uscitaEuroMq).toBe(1700);
    expect(calcolaMaxVeloce({ mq: 50, zona: "Centro", uscitaEuroMq: 2000 }, PARAMETRI).uscitaEuroMq).toBe(2000);
  });

  it("dati mancanti o sbagliati: errori, niente prezzi", () => {
    const senzaMq = calcolaMaxVeloce({ mq: null, zona: "Centro", pratiche: 0 }, PARAMETRI);
    expect(senzaMq.controlli.map((c) => c.codice)).toContain("dati_mancanti");
    expect(senzaMq.conLavoriMinimi).toBeNull();
    const mqZero = calcolaMaxVeloce({ mq: 0, zona: "Centro", pratiche: 0 }, PARAMETRI);
    expect(mqZero.uscita).toBeNull();
    const zona = calcolaMaxVeloce({ mq: 60, zona: "Atlantide", pratiche: 0 }, PARAMETRI);
    expect(zona.controlli.map((c) => c.codice)).toContain("zona_sconosciuta");
    const senzaZona = calcolaMaxVeloce({ mq: 60, pratiche: 0 }, PARAMETRI);
    expect(senzaZona.controlli.map((c) => c.codice)).toContain("dati_mancanti");
  });

  it("una zona col nome di una proprietà di ogni oggetto è sconosciuta: non pesca dal prototipo", () => {
    for (const zona of ["constructor", "toString", "__proto__", "hasOwnProperty"]) {
      const conti = calcolaMaxVeloce({ mq: 60, zona, pratiche: 0 }, PARAMETRI);
      expect(conti.controlli.map((c) => c.codice)).toEqual(["zona_sconosciuta"]);
      expect(conti.uscita).toBeNull();
      expect(conti.conLavoriMinimi).toBeNull();
    }
  });

  it("pratiche non indicate: contano zero, con avviso", () => {
    const risultatoSenza = calcolaMaxVeloce({ mq: 80, zona: "Semicentro" }, PARAMETRI);
    expect(risultatoSenza.controlli.map((c) => c.codice)).toEqual(["pratiche_non_indicate"]);
    expect(risultatoSenza.conLavoriMinimi?.prezzoMax ?? 0).toBeCloseTo((risultato.conLavoriMinimi?.prezzoMax ?? 0) + 5000 / 1.12, 6);
  });

  it("quando non regge: prezzi null e avviso", () => {
    const povero = calcolaMaxVeloce({ mq: 40, zona: "Hinterland", pratiche: 30000 }, PARAMETRI);
    expect(povero.conLavoriMassimi?.prezzoMax).toBeNull();
    expect(povero.controlli.map((c) => c.codice)).toContain("non_regge");
  });

  it("parametri non validi: errore e niente prezzi", () => {
    const sbagliati: ParametriMaxVeloce = { ...PARAMETRI, lavoriEuroMq: { minimo: 650, massimo: 550 } };
    const conti = calcolaMaxVeloce({ mq: 80, zona: "Centro", pratiche: 0 }, sbagliati);
    expect(conti.controlli.map((c) => c.codice)).toContain("parametri_non_validi");
    expect(conti.conLavoriMinimi).toBeNull();
  });

  it("pratiche o uscita negative o non numeriche: errore e niente prezzi (non un prezzo più alto)", () => {
    // Pratiche negative farebbero salire il prezzo massimo: sono un errore, non «non regge».
    const casi = [
      { mq: 80, zona: "Semicentro", pratiche: -50000 },
      { mq: 80, zona: "Semicentro", pratiche: Number.NaN },
      { mq: 80, zona: "Semicentro", pratiche: 5000, uscitaEuroMq: -2000 },
      { mq: 80, zona: "Semicentro", pratiche: 5000, uscitaEuroMq: Number.POSITIVE_INFINITY },
      { mq: -100, zona: "Semicentro", pratiche: 5000 },
      { mq: Number.NaN, zona: "Semicentro", pratiche: 5000 },
    ];
    for (const input of casi) {
      const conti = calcolaMaxVeloce(input, PARAMETRI);
      expect(conti.controlli.map((c) => c.codice)).toEqual(["dati_non_validi"]);
      expect(conti.controlli[0]?.livello).toBe("errore");
      expect(conti.conLavoriMinimi).toBeNull();
      expect(conti.conLavoriMassimi).toBeNull();
    }
    expect(calcolaMaxVeloce({ mq: 80, zona: "Semicentro", pratiche: -1 }, PARAMETRI).controlli[0]?.messaggio).toContain("pratiche");
    expect(calcolaMaxVeloce({ mq: -100, zona: "Semicentro", pratiche: 1 }, PARAMETRI).controlli[0]?.messaggio).toContain("non sono validi");
  });

  it("parametri incompleti o scritti male: errore nei controlli, nessuna eccezione", () => {
    const rotti: unknown[] = [
      null,
      { ...PARAMETRI, uscitePerZona: undefined },
      { ...PARAMETRI, lavoriEuroMq: null },
      { ...PARAMETRI, roiLimite: 0.3 },
      { ...PARAMETRI, imprevisti: "12%" },
      { ...PARAMETRI, validiDal: "ieri" },
      { validiDal: "2026-01-01" },
    ];
    for (const parametri of rotti) {
      const conti = calcolaMaxVeloce({ mq: 80, zona: "Semicentro", pratiche: 5000 }, parametri as ParametriMaxVeloce);
      expect(conti.controlli.map((c) => c.codice)).toContain("parametri_non_validi");
      expect(conti.conLavoriMinimi).toBeNull();
      expect(conti.conLavoriMassimi).toBeNull();
    }
    expect(calcolaMaxVeloce({ mq: 80, zona: "Semicentro" }, { ...PARAMETRI, validiDal: "ieri" }).validiDal).toBeNull();
  });

  it("la formula da sola può venire negativa", () => {
    expect(
      formulaMaxVeloce({ uscita: 50000, roi: 0.22, lavori: 60000, pratiche: 0, senzaProvvigioneAcquisto: false, parametri: PARAMETRI }),
    ).toBeLessThan(0);
  });
});
