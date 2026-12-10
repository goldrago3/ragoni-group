import { describe, expect, it } from "vitest";
import { importoDaAvanzamento, residuoSal, salSaldato, vociDelSal } from "./sal";

describe("voce del SAL dall'avanzamento cumulato", () => {
  it("matura la differenza rispetto al SAL precedente", () => {
    expect(importoDaAvanzamento(10_000, 30, 50)).toEqual({ ok: true, importo: 2_000 });
    expect(importoDaAvanzamento(10_000, null, 25)).toEqual({ ok: true, importo: 2_500 });
    expect(importoDaAvanzamento(1_234.56, 10, 10)).toEqual({ ok: true, importo: 0 });
  });

  it("arrotonda al centesimo", () => {
    expect(importoDaAvanzamento(1_000, 0, 33.33)).toEqual({ ok: true, importo: 333.3 });
    expect(importoDaAvanzamento(999.99, null, 12.5)).toEqual({ ok: true, importo: 125 });
  });

  it("non scende sotto il precedente, non supera il 100%, vuole il prezzo del contratto", () => {
    expect(importoDaAvanzamento(10_000, 40, 30)).toEqual({ ok: false, motivo: "sotto_precedente" });
    expect(importoDaAvanzamento(10_000, 40, 101)).toEqual({ ok: false, motivo: "oltre_cento" });
    expect(importoDaAvanzamento(null, null, 30)).toEqual({ ok: false, motivo: "senza_contratto" });
  });
});

describe("residuo da pagare di un SAL", () => {
  it("netto di ritenuta, meno il pagato; gli annullati non contano", () => {
    const r = residuoSal({ importo: 20_000, ritenuta: 1_000 }, [
      { stato: "pagato", importo: 10_000 },
      { stato: "previsto", importo: 5_000 },
      { stato: "annullato", importo: 9_000 },
    ]);
    expect(r).toEqual({ netto: 19_000, pagato: 10_000, previsto: 5_000, residuo: 9_000, daProgrammare: 4_000 });
  });

  it("saldato quando il pagato copre il netto", () => {
    expect(salSaldato({ importo: 20_000, ritenuta: 1_000 }, [{ stato: "pagato", importo: 19_000 }])).toBe(true);
    expect(salSaldato({ importo: 20_000, ritenuta: 0 }, [{ stato: "pagato", importo: 19_999.99 }])).toBe(false);
    expect(salSaldato({ importo: 0, ritenuta: 0 }, [])).toBe(false);
  });
});

describe("voci del SAL dal modulo", () => {
  const base = [
    { computoVoceId: "a", contratto: 10_000, precedente: 30 },
    { computoVoceId: "b", contratto: null, precedente: null },
    { computoVoceId: "c", contratto: 4_000, precedente: 50 },
  ];

  it("matura dal contratto, accetta l'importo scritto e somma il totale", () => {
    const esito = vociDelSal(
      [
        { indice: 0, computoVoceId: "a", descrizione: "Demolizioni", percentuale: 50 },
        { indice: 1, computoVoceId: "b", descrizione: "Impianto", percentuale: 20, importoVoce: 1_500 },
        { indice: 2, descrizione: "Lavoro fuori computo", importoVoce: 300 },
      ],
      base,
    );
    expect(esito).toEqual({
      ok: true,
      totale: 3_800,
      voci: [
        { computoVoceId: "a", descrizione: "Demolizioni", percentuale: 50, importo: 2_000 },
        { computoVoceId: "b", descrizione: "Impianto", percentuale: 20, importo: 1_500 },
        { computoVoceId: undefined, descrizione: "Lavoro fuori computo", percentuale: undefined, importo: 300 },
      ],
    });
  });

  it("salta le voci che non maturano niente", () => {
    const esito = vociDelSal([{ indice: 0, computoVoceId: "c", descrizione: "Pavimenti", percentuale: 50 }], base);
    expect(esito).toEqual({ ok: true, voci: [], totale: 0 });
  });

  it("dice che cosa correggere, riga per riga", () => {
    const esito = vociDelSal(
      [
        { indice: 0, computoVoceId: "a", descrizione: "Demolizioni", percentuale: 20 },
        { indice: 1, computoVoceId: "b", descrizione: "Impianto", percentuale: 20 },
        { indice: 2, computoVoceId: "c", descrizione: "Pavimenti", percentuale: 120 },
        { indice: 3, descrizione: "Fuori computo" },
      ],
      base,
    );
    expect(esito.ok).toBe(false);
    if (esito.ok) return;
    expect(Object.keys(esito.errori).sort()).toEqual(["importoVoce.1", "importoVoce.3", "percentuale.0", "percentuale.2"]);
    expect(esito.errori["percentuale.0"]).toContain("30%");
  });
});
