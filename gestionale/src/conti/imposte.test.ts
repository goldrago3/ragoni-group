import { describe, expect, it } from "vitest";
import { calcolaImposteAcquisto } from "./imposte";
import type { ParametriImposte } from "./parametri";
import { PARAMETRI_ESEMPIO } from "./parametri-esempio";
import { ETICHETTA_STIMA_FISCALE } from "./tipi";

const IMPOSTE = PARAMETRI_ESEMPIO.imposte;

describe("imposte d'acquisto", () => {
  it("seconda casa: 9% sul prezzo-valore (rendita × 126) più 50 + 50", () => {
    const risultato = calcolaImposteAcquisto({ regime: "privato_seconda_casa", prezzo: 120000, renditaCatastale: 1000 }, IMPOSTE);
    // 1.000 × 126 = 126.000; × 9% = 11.340; + 100 = 11.440.
    expect(risultato.tipoBase).toBe("valore_catastale");
    expect(risultato.base).toBe(126000);
    expect(risultato.proporzionale).toBeCloseTo(11340, 9);
    expect(risultato.totale).toBeCloseTo(11440, 9);
    expect(risultato.stimataSulPrezzo).toBe(false);
    expect(risultato.avvisi).toEqual([]);
    expect(risultato.etichetta).toBe(ETICHETTA_STIMA_FISCALE);
  });

  it("col prezzo-valore il prezzo non conta", () => {
    const basso = calcolaImposteAcquisto({ regime: "privato_seconda_casa", prezzo: 50000, renditaCatastale: 1000 }, IMPOSTE);
    const alto = calcolaImposteAcquisto({ regime: "privato_seconda_casa", prezzo: 500000, renditaCatastale: 1000 }, IMPOSTE);
    expect(basso.totale).toBe(alto.totale);
  });

  it("minimo di 1.000 € di registro", () => {
    const risultato = calcolaImposteAcquisto({ regime: "privato_seconda_casa", prezzo: 30000, renditaCatastale: 50 }, IMPOSTE);
    // 50 × 126 × 9% = 567, sotto il minimo: 1.000 + 100.
    expect(risultato.minimoApplicato).toBe(true);
    expect(risultato.totale).toBe(1100);
  });

  it("senza rendita: 9% sul prezzo come stima, con avviso", () => {
    for (const rendita of [null, 0, -10]) {
      const risultato = calcolaImposteAcquisto(
        { regime: "privato_seconda_casa", prezzo: 200000, renditaCatastale: rendita },
        IMPOSTE,
      );
      expect(risultato.stimataSulPrezzo).toBe(true);
      expect(risultato.tipoBase).toBe("prezzo");
      expect(risultato.totale).toBeCloseTo(18100, 9);
      expect(risultato.avvisi[0]).toContain("Manca la rendita catastale");
    }
  });

  it("prima casa: 2% su rendita × 115,5, minimo 1.000, più 50 + 50", () => {
    const risultato = calcolaImposteAcquisto({ regime: "privato_prima_casa", prezzo: 200000, renditaCatastale: 1000 }, IMPOSTE);
    // 1.000 × 115,5 = 115.500; × 2% = 2.310; + 100 = 2.410.
    expect(risultato.base).toBe(115500);
    expect(risultato.totale).toBeCloseTo(2410, 9);
    const minimo = calcolaImposteAcquisto({ regime: "privato_prima_casa", prezzo: 90000, renditaCatastale: 300 }, IMPOSTE);
    // 300 × 115,5 × 2% = 693, sotto il minimo.
    expect(minimo.totale).toBe(1100);
  });

  it("da impresa con IVA: IVA 10% sul prezzo più tre fisse da 200", () => {
    const risultato = calcolaImposteAcquisto({ regime: "impresa_iva", prezzo: 200000, renditaCatastale: 1000 }, IMPOSTE);
    expect(risultato.iva).toBeCloseTo(20000, 9);
    expect(risultato.proporzionale).toBe(0);
    expect(risultato.minimoApplicato).toBe(false);
    expect(risultato.fisse.map((fissa) => fissa.importo)).toEqual([200, 200, 200]);
    expect(risultato.totale).toBeCloseTo(20600, 9);
  });

  it("società: 9% sul prezzo anche con la rendita, minimo 1.000", () => {
    const risultato = calcolaImposteAcquisto({ regime: "societa", prezzo: 200000, renditaCatastale: 1000 }, IMPOSTE);
    expect(risultato.tipoBase).toBe("prezzo");
    expect(risultato.stimataSulPrezzo).toBe(false);
    expect(risultato.totale).toBeCloseTo(18100, 9);
    const piccolo = calcolaImposteAcquisto({ regime: "societa", prezzo: 5000, renditaCatastale: null }, IMPOSTE);
    expect(piccolo.totale).toBe(1100);
  });

  it("i regimi sono parametri: cambiando i numeri cambia il risultato, non il codice", () => {
    const nuova: ParametriImposte = {
      validiDal: "2030-01-01",
      regimi: {
        ...IMPOSTE.regimi,
        privato_seconda_casa: { ...IMPOSTE.regimi.privato_seconda_casa, aliquota: 0.08, minimo: 1500, fisse: [] },
      },
    };
    const risultato = calcolaImposteAcquisto({ regime: "privato_seconda_casa", prezzo: 100000, renditaCatastale: 1000 }, nuova);
    expect(risultato.totale).toBeCloseTo(10080, 9);
  });

  it("prezzo zero o non valido conta zero; un regime che manca nei parametri non fa esplodere", () => {
    const zero = calcolaImposteAcquisto({ regime: "societa", prezzo: Number.NaN, renditaCatastale: null }, IMPOSTE);
    expect(zero.totale).toBe(1100);
    const incompleti = { validiDal: "2026-01-01", regimi: {} } as unknown as ParametriImposte;
    const vuoto = calcolaImposteAcquisto({ regime: "societa", prezzo: 100000, renditaCatastale: null }, incompleti);
    expect(vuoto.totale).toBe(0);
    expect(vuoto.avvisi[0]).toContain("Mancano i parametri");
  });
});
