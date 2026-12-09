import { describe, expect, it } from "vitest";
import {
  arrotonda,
  arrotondaPerDifetto,
  arrotondaPerEccesso,
  centesimi,
  daCentesimi,
  dividi,
  inCentesimi,
  numeroValido,
  ripartisciCentesimi,
  sommaImporti,
} from "./numeri";

// Generatore pseudo-casuale con seme fisso: le prove di proprietà danno sempre lo stesso risultato.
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

describe("numeroValido", () => {
  it("accetta solo numeri finiti", () => {
    expect(numeroValido(12.5)).toBe(12.5);
    expect(numeroValido(0)).toBe(0);
    expect(numeroValido(-3)).toBe(-3);
    expect(numeroValido(null)).toBeNull();
    expect(numeroValido(undefined)).toBeNull();
    expect(numeroValido("12")).toBeNull();
    expect(numeroValido(Number.NaN)).toBeNull();
    expect(numeroValido(Number.POSITIVE_INFINITY)).toBeNull();
  });
});

describe("arrotonda e centesimi (arrotondamento commerciale)", () => {
  it("1,005 diventa 1,01 come sulla carta, non 1,00 come in binario", () => {
    expect(Math.round(1.005 * 100) / 100).toBe(1); // il problema che arrotonda risolve
    expect(arrotonda(1.005, 2)).toBe(1.01);
    expect(centesimi(1.005)).toBe(1.01);
  });

  it("la metà va lontano da zero, anche per i negativi", () => {
    expect(arrotonda(2.675, 2)).toBe(2.68);
    expect(arrotonda(0.125, 2)).toBe(0.13);
    expect(arrotonda(-1.005, 2)).toBe(-1.01);
    expect(arrotonda(-0.5, 0)).toBe(-1);
    expect(arrotonda(0.5, 0)).toBe(1);
    expect(arrotonda(1.45, 1)).toBe(1.5);
  });

  it("non tocca quello che è già al centesimo e non arrotonda all'insù per sbaglio", () => {
    expect(centesimi(0.1 + 0.2)).toBe(0.3);
    expect(centesimi(1.0049)).toBe(1);
    expect(centesimi(123456789.994)).toBe(123456789.99);
    expect(centesimi(19999.995)).toBe(20000);
    expect(arrotonda(123.456, 0)).toBe(123);
    expect(arrotonda(5, 2)).toBe(5);
  });

  it("niente zero negativo", () => {
    expect(Object.is(arrotonda(-0.001, 2), 0)).toBe(true);
    expect(Object.is(centesimi(-0), 0)).toBe(true);
  });

  it("NaN e infiniti restano come sono; decimali non validi sono un errore di chi chiama", () => {
    expect(arrotonda(Number.NaN, 2)).toBeNaN();
    expect(arrotonda(Number.POSITIVE_INFINITY, 2)).toBe(Number.POSITIVE_INFINITY);
    expect(() => arrotonda(1, -1)).toThrow(RangeError);
    expect(() => arrotonda(1, 1.5)).toThrow(RangeError);
  });

  it("è idempotente (proprietà)", () => {
    const caso = generatore(7);
    for (let i = 0; i < 2000; i += 1) {
      const valore = (caso() - 0.5) * 2_000_000;
      const una = centesimi(valore);
      expect(centesimi(una)).toBe(una);
      expect(Math.abs(una - valore)).toBeLessThanOrEqual(0.005 + 1e-9);
    }
  });
});

describe("inCentesimi e daCentesimi", () => {
  it("vanno e tornano", () => {
    expect(inCentesimi(1234.56)).toBe(123456);
    expect(inCentesimi(1.005)).toBe(101);
    expect(inCentesimi(-2.5)).toBe(-250);
    expect(daCentesimi(123456)).toBe(1234.56);
    expect(daCentesimi(1)).toBe(0.01);
  });
});

describe("arrotondaPerDifetto e arrotondaPerEccesso", () => {
  it("arrotondano al multiplo", () => {
    expect(arrotondaPerDifetto(141360, 2500)).toBe(140000);
    expect(arrotondaPerEccesso(156560, 2500)).toBe(157500);
    expect(arrotondaPerDifetto(140000, 2500)).toBe(140000);
    expect(arrotondaPerEccesso(140000, 2500)).toBe(140000);
  });

  it("non si fanno ingannare dal rumore del binario", () => {
    // 50000 × 1.1 = 55000.00000000001: per eccesso a 1.000 deve restare 55.000, non salire a 56.000.
    expect(50000 * 1.1).not.toBe(55000);
    expect(arrotondaPerEccesso(50000 * 1.1, 1000)).toBe(55000);
    // 50000 × 1.15 = 57499.99999999999: per difetto a 2.500 deve restare 57.500, non scendere a 55.000.
    expect(50000 * 1.15).not.toBe(57500);
    expect(arrotondaPerDifetto(50000 * 1.15, 2500)).toBe(57500);
    // Multipli con la virgola: 0.15 / 0.05 = 2.9999999999999996 in binario.
    expect(arrotondaPerDifetto(0.15, 0.05)).toBeCloseTo(0.15, 12);
  });

  it("con multiplo zero, negativo o non valido il valore resta com'è", () => {
    expect(arrotondaPerDifetto(1234.5, 0)).toBe(1234.5);
    expect(arrotondaPerEccesso(1234.5, -10)).toBe(1234.5);
    expect(arrotondaPerEccesso(1234.5, Number.NaN)).toBe(1234.5);
  });

  it("funzionano anche sotto zero", () => {
    expect(arrotondaPerDifetto(-1200, 1000)).toBe(-2000);
    expect(arrotondaPerEccesso(-1200, 1000)).toBe(-1000);
  });

  it("con importi grandi il margine contro il rumore resta sotto il centesimo", () => {
    // Un margine relativo di 1e-9 a 12.345.678,99 valeva più di un centesimo e mandava 12.345.678,99
    // a 12.345.679 «per difetto».
    expect(arrotondaPerDifetto(12345678.99, 1)).toBe(12345678);
    expect(arrotondaPerEccesso(12345678.01, 1)).toBe(12345679);
    expect(arrotondaPerDifetto(1e12 + 0.5, 1)).toBe(1e12);
    expect(arrotondaPerEccesso(1e12 + 0.01, 1)).toBe(1e12 + 1);
    expect(arrotondaPerDifetto(99999999.99, 2500)).toBe(99997500);
    expect(arrotondaPerEccesso(100000000.01, 2500)).toBe(100002500);
  });

  it("proprietà: fino a dieci miliardi, al centesimo, danno lo stesso risultato dei conti in interi", () => {
    const casuale = generatore(1e7);
    for (let prova = 0; prova < 2000; prova += 1) {
      // L'importo in centesimi interi (esatti), poi in euro come arriva dal foglio.
      const centesimiInteri = Math.floor(casuale() * 1e12);
      const euro = centesimiInteri / 100;
      for (const multiplo of [1, 2500]) {
        const passo = multiplo * 100;
        const sotto = ((centesimiInteri - (centesimiInteri % passo)) / passo) * multiplo;
        const sopra = centesimiInteri % passo === 0 ? sotto : sotto + multiplo;
        expect(arrotondaPerDifetto(euro, multiplo)).toBe(sotto);
        expect(arrotondaPerEccesso(euro, multiplo)).toBe(sopra);
      }
    }
  });
});

describe("sommaImporti e dividi", () => {
  it("una voce mancante conta zero nella somma", () => {
    expect(sommaImporti([100, null, 50.5])).toBe(150.5);
    expect(sommaImporti([])).toBe(0);
    expect(sommaImporti([null, null])).toBe(0);
  });

  it("dividere per zero dà null, non Infinity", () => {
    expect(dividi(10, 4)).toBe(2.5);
    expect(dividi(10, 0)).toBeNull();
    expect(dividi(0, 0)).toBeNull();
    expect(dividi(Number.NaN, 2)).toBeNull();
  });
});

describe("ripartisciCentesimi (resti maggiori)", () => {
  it("i centesimi che avanzano vanno a chi ha il resto più grande, a parità al primo", () => {
    expect(ripartisciCentesimi(100, [1, 1, 1])).toEqual([34, 33, 33]);
    expect(ripartisciCentesimi(2, [1, 1, 1])).toEqual([1, 1, 0]);
    expect(ripartisciCentesimi(1000, [0.29, 0.71])).toEqual([290, 710]);
    expect(ripartisciCentesimi(101, [3, 1])).toEqual([76, 25]);
  });

  it("casi limite: totale zero, negativo, pesi zero o negativi, elenco vuoto", () => {
    expect(ripartisciCentesimi(0, [1, 2])).toEqual([0, 0]);
    expect(ripartisciCentesimi(-100, [1, 1, 1])).toEqual([-34, -33, -33]);
    expect(ripartisciCentesimi(10, [0, 0])).toEqual([5, 5]);
    expect(ripartisciCentesimi(10, [-5, 5])).toEqual([0, 10]);
    expect(ripartisciCentesimi(10, [])).toEqual([]);
    expect(() => ripartisciCentesimi(10.5, [1])).toThrow(RangeError);
  });

  it("la somma torna sempre esatta e nessuno si allontana più di un centesimo dalla sua quota (proprietà)", () => {
    const caso = generatore(42);
    for (let i = 0; i < 1000; i += 1) {
      const totale = Math.floor(caso() * 10_000_000);
      const pesi = Array.from({ length: 1 + Math.floor(caso() * 6) }, () => caso() * 1000);
      const parti = ripartisciCentesimi(totale, pesi);
      expect(parti.reduce((somma, parte) => somma + parte, 0)).toBe(totale);
      const sommaPesi = pesi.reduce((somma, peso) => somma + peso, 0);
      parti.forEach((parte, indice) => {
        expect(Number.isInteger(parte)).toBe(true);
        expect(Math.abs(parte - (totale * (pesi[indice] ?? 0)) / sommaPesi)).toBeLessThan(1 + 1e-6);
      });
    }
  });
});
