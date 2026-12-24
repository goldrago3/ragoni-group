import { describe, expect, it } from "vitest";
import type { ParametriVendite } from "./parametri";
import { PARAMETRI_ESEMPIO } from "./parametri-esempio";
import { calcolaVendite, prezzoListino, prezzoMigliore, prezzoPeggiore, type UnitaFinale } from "./vendite";

const VENDITE = PARAMETRI_ESEMPIO.vendite;

describe("vendite nei due scenari del Calcolo ROI", () => {
  it("il BEST è il prezzo × fattore, per eccesso al multiplo dei parametri", () => {
    // 152.000 × 1,03 = 156.560 → 157.500.
    expect(prezzoMigliore(152000, VENDITE)).toBe(157500);
    expect(prezzoListino(152000, VENDITE)).toBe(157500);
    // Già un multiplo: resta com'è (100.000 × 1,03 = 103.000 → 105.000; 97.087,38 × 1,03 ≈ 100.000).
    expect(prezzoMigliore(100000, VENDITE)).toBe(105000);
    expect(prezzoMigliore(250000, { ...VENDITE, coefficienteListino: 1.02, arrotondamentoListino: 5000 })).toBe(255000);
  });

  it("il peggiore (per difetto) resta per le vendite delle operazioni", () => {
    // 152.000 × 0,93 = 141.360 → 140.000.
    expect(prezzoPeggiore(152000, VENDITE)).toBe(140000);
  });

  it("somma le unità per scenario: TARGET = i prezzi scritti, BEST = quelli calcolati", () => {
    const risultato = calcolaVendite(
      [
        { nome: "A", mq: 70, prezzo: 204000 },
        { nome: "B", mq: 50, prezzo: 152000 },
      ],
      VENDITE,
    );
    expect(risultato.totali).toEqual({ target: 356000, migliore: 370000 });
    expect(risultato.unita[0]).toMatchObject({ target: 204000, migliore: 212500, miglioreScrittoAMano: false });
    expect(risultato.unita[1]?.euroMq).toBe(3040);
    expect(risultato.mq).toBe(120);
    expect(risultato.euroMq.target).toBeCloseTo(356000 / 120, 9);
    expect(risultato.euroMq.migliore).toBeCloseTo(370000 / 120, 9);
    expect(risultato.unitaSenzaPrezzo).toEqual([]);
  });

  it("il BEST scritto a mano vale al posto della formula, unità per unità", () => {
    const risultato = calcolaVendite(
      [
        { nome: "A", mq: 70, prezzo: 204000, prezzoMigliore: 220000 },
        { nome: "B", mq: 50, prezzo: 152000 },
        { nome: "C", mq: 40, prezzo: 100000, prezzoMigliore: 95000 },
      ],
      VENDITE,
    );
    expect(risultato.unita.map((unita) => unita.migliore)).toEqual([220000, 157500, 95000]);
    expect(risultato.unita.map((unita) => unita.miglioreScrittoAMano)).toEqual([true, false, true]);
    expect(risultato.totali.migliore).toBe(220000 + 157500 + 95000);
    // Più basso del TARGET: si usa lo stesso, ma si segnala.
    expect(risultato.unitaConMiglioreSottoTarget).toEqual(["C"]);
  });

  it("un BEST scritto male (testo, negativo) non vale: resta quello calcolato e si elenca", () => {
    const risultato = calcolaVendite(
      [
        { nome: "A", prezzo: 204000, prezzoMigliore: "tanto" as unknown as number },
        { nome: "B", prezzo: 152000, prezzoMigliore: -1 },
      ],
      VENDITE,
    );
    expect(risultato.unita.map((unita) => unita.migliore)).toEqual([212500, 157500]);
    expect(risultato.unitaConMiglioreNonValido).toEqual(["A", "B"]);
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

  it("senza arrotondamento (multiplo 0) il prezzo resta quello del fattore", () => {
    const parametri: ParametriVendite = { ...VENDITE, arrotondamentoPeggiore: 0, arrotondamentoListino: 0 };
    expect(prezzoPeggiore(100000, parametri)).toBeCloseTo(93000, 9);
    expect(prezzoListino(100000, parametri)).toBeCloseTo(103000, 9);
  });

  it("le unità senza prezzo (vuoto o zero) o con prezzo negativo non contano e vengono elencate", () => {
    const risultato = calcolaVendite(
      [
        { nome: "A", mq: 60, prezzo: 100000 },
        { nome: "B", mq: 40, prezzo: null },
        { nome: "C", prezzo: -5 },
        { nome: "Box", prezzo: 0 },
      ],
      VENDITE,
    );
    expect(risultato.totali).toEqual({ target: 100000, migliore: 105000 });
    expect(risultato.unitaSenzaPrezzo).toEqual(["B", "Box"]);
    expect(risultato.unitaConPrezzoNegativo).toEqual(["C"]);
    // Come nel foglio: senza prezzo le colonne TARGET e BEST restano vuote, ma i mq si sommano.
    expect(risultato.unita[1]).toMatchObject({ target: null, migliore: null, euroMq: null });
    expect(risultato.unita[3]).toMatchObject({ prezzo: 0, target: null, migliore: null });
    expect(risultato.mq).toBe(100);
  });

  it("nessuna unità con prezzo: vendita mancante (null), non zero", () => {
    expect(calcolaVendite([], VENDITE).totali).toEqual({ target: null, migliore: null });
    expect(calcolaVendite([{ nome: "A", prezzo: null }], VENDITE).totali.target).toBeNull();
    expect(calcolaVendite([{ nome: "A", prezzo: 0 }], VENDITE).totali).toEqual({ target: null, migliore: null });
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
    expect(calcolaVendite(undefined as unknown as UnitaFinale[], VENDITE).totali).toEqual({ target: null, migliore: null });
  });

  it("parametri delle vendite mancanti o non validi: il BEST si conosce solo dove è scritto a mano", () => {
    for (const parametri of [null, { ...VENDITE, coefficienteListino: -1 }, {} as ParametriVendite]) {
      const risultato = calcolaVendite([{ nome: "A", prezzo: 100000 }], parametri);
      expect(risultato.totali).toEqual({ target: 100000, migliore: null });
      expect(risultato.unita[0]).toMatchObject({ target: 100000, migliore: null });
      const aMano = calcolaVendite([{ nome: "A", prezzo: 100000, prezzoMigliore: 110000 }], parametri);
      expect(aMano.totali).toEqual({ target: 100000, migliore: 110000 });
    }
  });
});
