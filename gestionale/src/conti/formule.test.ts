import { describe, expect, it } from "vitest";
import { annualizza, lavoriNonAnticipati, oneriFinanziari, roeAnnuo, roiDa, utileNetto } from "./formule";

describe("formule di base", () => {
  it("ROI = utile / spese, null se le spese sono zero o mancano", () => {
    expect(roiDa(20, 100)).toBe(0.2);
    expect(roiDa(-50, 100)).toBe(-0.5);
    expect(roiDa(10, 0)).toBeNull();
    expect(roiDa(null, 100)).toBeNull();
    expect(roiDa(10, null)).toBeNull();
  });

  it("annualizza con l'interesse composto", () => {
    expect(annualizza(0.21, 24)).toBeCloseTo(0.1, 12); // 1,21^(1/2) = 1,1
    expect(annualizza(0.1, 12)).toBeCloseTo(0.1, 12);
    expect(annualizza(0.1, 6)).toBeCloseTo(0.21, 12);
    expect(annualizza(0, 7)).toBe(0);
    expect(annualizza(-1, 12)).toBe(-1); // tutto perso
  });

  it("annualizza: mesi zero, negativi o mancanti e perdite oltre il 100% danno null", () => {
    expect(annualizza(0.1, 0)).toBeNull();
    expect(annualizza(0.1, -3)).toBeNull();
    expect(annualizza(0.1, null)).toBeNull();
    expect(annualizza(null, 12)).toBeNull();
    expect(annualizza(-1.2, 12)).toBeNull();
    expect(annualizza(Number.NaN, 12)).toBeNull();
  });

  it("ROE annuo = (1 + utile / cash out)^(12 / mesi) - 1", () => {
    expect(roeAnnuo(44000, 200000, 24)).toBeCloseTo(Math.sqrt(1.22) - 1, 12);
    expect(roeAnnuo(10000, 0, 12)).toBeNull();
    expect(roeAnnuo(10000, -5000, 12)).toBeNull();
    expect(roeAnnuo(10000, 100000, 0)).toBeNull();
    expect(roeAnnuo(null, 100000, 12)).toBeNull();
  });

  it("utile netto: l'imposta si paga solo sull'utile positivo", () => {
    expect(utileNetto(10000, 0.24)).toBeCloseTo(7600, 9);
    expect(utileNetto(-10000, 0.24)).toBe(-10000);
    expect(utileNetto(0, 0.24)).toBe(0);
  });

  it("lavori non anticipati: al 100% zero, in percentuale il resto, a importo fisso quello che supera l'acconto", () => {
    expect(lavoriNonAnticipati(100000, { tipo: "percentuale", valore: 1 })).toBe(0);
    expect(lavoriNonAnticipati(100000, { tipo: "percentuale", valore: 0.8 })).toBeCloseTo(20000, 9);
    expect(lavoriNonAnticipati(100000, { tipo: "percentuale", valore: 0 })).toBe(100000);
    expect(lavoriNonAnticipati(100000, { tipo: "importo", valore: 30000 })).toBe(70000);
    expect(lavoriNonAnticipati(20000, { tipo: "importo", valore: 30000 })).toBe(0);
    // Valori fuori scala vengono tenuti nei limiti.
    expect(lavoriNonAnticipati(100000, { tipo: "percentuale", valore: 1.5 })).toBe(0);
    expect(lavoriNonAnticipati(-5000, { tipo: "percentuale", valore: 0.5 })).toBe(0);
  });

  it("oneri finanziari: interesse semplice, zero col tasso zero", () => {
    expect(oneriFinanziari(0.035, 100000, 18)).toBeCloseTo(5250, 9);
    expect(oneriFinanziari(0, 100000, 18)).toBe(0);
    expect(oneriFinanziari(0.05, 100000, 0)).toBe(0);
  });
});
