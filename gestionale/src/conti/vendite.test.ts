import { describe, expect, it } from "vitest";
import type { ParametriVendite } from "./parametri";
import { PARAMETRI_ESEMPIO } from "./parametri-esempio";
import { calcolaVendite, prezzoListino, prezzoPeggiore, type UnitaFinale } from "./vendite";

const VENDITE = PARAMETRI_ESEMPIO.vendite;

describe("vendite nei tre scenari", () => {
  it("peggiore per difetto, listino per eccesso, al multiplo dei parametri", () => {
    // 152.000 × 0,93 = 141.360 → 140.000; 152.000 × 1,03 = 156.560 → 157.500.
    expect(prezzoPeggiore(152000, VENDITE)).toBe(140000);
    expect(prezzoListino(152000, VENDITE)).toBe(157500);
  });

  it("somma le unità per scenario", () => {
    const risultato = calcolaVendite(
      [
        { nome: "A", mq: 70, prezzo: 204000 },
        { nome: "B", mq: 50, prezzo: 152000 },
      ],
      VENDITE,
    );
    expect(risultato.totali).toEqual({ peggiore: 327500, target: 356000, migliore: 370000 });
    expect(risultato.unita[0]).toMatchObject({ peggiore: 187500, listino: 212500 });
    expect(risultato.unita[1]?.euroMq).toBe(3040);
    expect(risultato.unitaSenzaPrezzo).toEqual([]);
  });

  it("il rumore del binario non sposta il multiplo", () => {
    const parametri: ParametriVendite = {
      validiDal: "2026-01-01",
      coefficientePeggiore: 1.15,
      arrotondamentoPeggiore: 2500,
      coefficienteListino: 1.1,
      arrotondamentoListino: 1000,
    };
    // 50.000 × 1,15 = 57.499,99999999999 → deve restare 57.500; 50.000 × 1,1 = 55.000,00000000001 → 55.000.
    expect(prezzoPeggiore(50000, parametri)).toBe(57500);
    expect(prezzoListino(50000, parametri)).toBe(55000);
  });

  it("senza arrotondamento (multiplo 0) il prezzo resta quello del coefficiente", () => {
    const parametri: ParametriVendite = { ...VENDITE, arrotondamentoPeggiore: 0, arrotondamentoListino: 0 };
    expect(prezzoPeggiore(100000, parametri)).toBeCloseTo(93000, 9);
    expect(prezzoListino(100000, parametri)).toBeCloseTo(103000, 9);
  });

  it("le unità senza prezzo o con prezzo negativo non contano e vengono elencate", () => {
    const risultato = calcolaVendite(
      [
        { nome: "A", prezzo: 100000 },
        { nome: "B", prezzo: null },
        { nome: "C", prezzo: -5 },
      ],
      VENDITE,
    );
    expect(risultato.totali.target).toBe(100000);
    expect(risultato.unitaSenzaPrezzo).toEqual(["B"]);
    expect(risultato.unitaConPrezzoNegativo).toEqual(["C"]);
    expect(risultato.unita[1]).toMatchObject({ peggiore: null, listino: null, euroMq: null });
  });

  it("nessuna unità con prezzo: vendita mancante (null), non zero", () => {
    expect(calcolaVendite([], VENDITE).totali).toEqual({ peggiore: null, target: null, migliore: null });
    expect(calcolaVendite([{ nome: "A", prezzo: null }], VENDITE).totali.target).toBeNull();
  });

  it("elenco scritto male (voci null, non un elenco) o prezzi non numerici: si saltano e si elencano, niente eccezioni", () => {
    const risultato = calcolaVendite(
      [{ nome: "A", prezzo: 100000 }, null, { nome: "B", prezzo: Number.NaN }, "C", { nome: "", prezzo: 50000 }] as unknown as UnitaFinale[],
      VENDITE,
    );
    expect(risultato.unitaNonValide).toEqual(["unità 2", "unità 4"]);
    expect(risultato.unitaConPrezzoNonValido).toEqual(["B"]);
    expect(risultato.totali.target).toBe(100000 + 50000);
    expect(risultato.unita.map((unita) => unita.nome)).toEqual(["A", "B", "Unità 5"]);
    expect(calcolaVendite(undefined as unknown as UnitaFinale[], VENDITE).totali).toEqual({ peggiore: null, target: null, migliore: null });
  });

  it("parametri delle vendite mancanti o non validi: si somma solo il target, peggiore e listino restano null", () => {
    for (const parametri of [null, { ...VENDITE, coefficientePeggiore: -1 }, {} as ParametriVendite]) {
      const risultato = calcolaVendite([{ nome: "A", prezzo: 100000 }], parametri);
      expect(risultato.totali).toEqual({ peggiore: null, target: 100000, migliore: null });
      expect(risultato.unita[0]).toMatchObject({ peggiore: null, listino: null });
    }
  });

  it("un'unità a prezzo zero conta (è un prezzo, non un dato mancante)", () => {
    expect(calcolaVendite([{ nome: "Box", prezzo: 0 }], VENDITE).totali).toEqual({ peggiore: 0, target: 0, migliore: 0 });
  });
});
