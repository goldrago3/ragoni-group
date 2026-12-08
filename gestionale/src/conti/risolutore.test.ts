import { describe, expect, it } from "vitest";
import { cercaUltimoSopraSoglia } from "./risolutore";

describe("ricerca per bisezione", () => {
  it("trova il punto di una retta che scende", () => {
    const x = cercaUltimoSopraSoglia((valore) => 1000 - 2 * valore, 400);
    expect(x).not.toBeNull();
    expect(x ?? 0).toBeCloseTo(300, 6);
    expect(1000 - 2 * (x ?? 0)).toBeGreaterThanOrEqual(400);
  });

  it("restituisce l'estremo dove la funzione è ancora sopra la soglia", () => {
    const f = (valore: number): number => 1 / (1 + valore);
    const x = cercaUltimoSopraSoglia(f, 0.25) ?? 0;
    expect(f(x)).toBeGreaterThanOrEqual(0.25);
    expect(Math.abs(x - 3)).toBeLessThan(1e-6);
  });

  it("funziona con minimi e scalini (come il registro con il minimo di 1.000)", () => {
    const f = (prezzo: number): number => 100000 - prezzo - Math.max(1000, prezzo * 0.09);
    // Sopra il minimo: 100.000 - 1,09 P = 50.000 → P = 45.871,56…
    const x = cercaUltimoSopraSoglia(f, 50000) ?? 0;
    expect(x).toBeCloseTo(50000 / 1.09, 5);
    const scalino = (valore: number): number => (valore < 10 ? 1 : 0);
    expect(cercaUltimoSopraSoglia(scalino, 0.5) ?? 0).toBeCloseTo(10, 5);
  });

  it("null se già al minimo la funzione è sotto la soglia", () => {
    expect(cercaUltimoSopraSoglia((valore) => 10 - valore, 20)).toBeNull();
  });

  it("null se la funzione non scende mai sotto la soglia o non si calcola", () => {
    expect(cercaUltimoSopraSoglia(() => 5, 1)).toBeNull();
    expect(cercaUltimoSopraSoglia(() => null, 1)).toBeNull();
    expect(cercaUltimoSopraSoglia((valore) => 10 - valore, Number.NaN)).toBeNull();
  });

  it("rispetta il minimo e il tetto ai passi", () => {
    const chiamate: number[] = [];
    const f = (valore: number): number => {
      chiamate.push(valore);
      return 1_000_000 - valore;
    };
    const x = cercaUltimoSopraSoglia(f, 0, { minimo: 100 }) ?? 0;
    expect(x).toBeCloseTo(1_000_000, 5);
    expect(Math.min(...chiamate)).toBeGreaterThanOrEqual(100);
    expect(chiamate.length).toBeLessThanOrEqual(201);
    const poche = cercaUltimoSopraSoglia(f, 0, { iterazioniMassime: 5 });
    expect(poche).toBeNull(); // in 5 raddoppi non arriva a un milione
  });

  it("precisione sotto il centesimo anche su importi grandi", () => {
    const x = cercaUltimoSopraSoglia((valore) => 12_345_678.91 - valore, 0) ?? 0;
    expect(Math.abs(x - 12_345_678.91)).toBeLessThan(0.001);
  });
});
