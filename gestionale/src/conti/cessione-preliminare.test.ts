import { describe, expect, it } from "vitest";
import { calcolaCessionePreliminare, type InputCessionePreliminare } from "./cessione-preliminare";

// Caso inventato: preliminare a 200.000 con caparra 20.000, ceduto a chi accetta di pagare 260.000.
const BASE: InputCessionePreliminare = {
  prezzoPreliminare: 200000,
  caparra: 20000,
  notaioRegistrazione: 2000,
  utileMinimo: 20000,
  agenziaPreliminare: { tipo: "percentuale", valore: 0.03 },
  lavori: 10000,
  valoreCessione: 260000,
  provvigioneCessione: { tipo: "percentuale", valore: 0.02 },
  costoDenaro: { tipo: "tasso", tassoAnnuo: 0.05, mesi: 6 },
};

describe("cessione del preliminare", () => {
  const { conto, prezzoMaxPreliminare, controlli } = calcolaCessionePreliminare(BASE);

  it("versato, incasso, provvigione, costo del denaro e utile", () => {
    expect(controlli).toEqual([]);
    expect(conto?.agenziaPreliminare).toBeCloseTo(6000, 9); // 3% di 200.000
    expect(conto?.versatoAlPreliminare).toBeCloseTo(28000, 9); // 20.000 + 2.000 + 6.000
    expect(conto?.incassoAllaCessione).toBe(80000); // 260.000 - (200.000 - 20.000)
    expect(conto?.provvigione).toBeCloseTo(5200, 9); // 2% di 260.000
    expect(conto?.esposizione).toBeCloseTo(38000, 9); // versato + lavori
    expect(conto?.costoDenaro).toBeCloseTo(950, 9); // 5% × 38.000 × 6 / 12
    expect(conto?.utile).toBeCloseTo(80000 - 28000 - 10000 - 5200 - 950, 9); // 35.850
    expect(conto?.roi).toBeCloseTo(35850 / (28000 + 10000 + 5200 + 950), 12);
  });

  it("prezzo massimo del preliminare per l'utile minimo", () => {
    // utile(P) = 260.000 - P - 2.000 - 3% P - 10.000 - 5.200 - 2,5% × (32.000 + 3% P) = 242.000 - 1,03075 P
    expect(prezzoMaxPreliminare ?? 0).toBeCloseTo((242000 - 20000) / 1.03075, 4);
    const al = calcolaCessionePreliminare({ ...BASE, prezzoPreliminare: prezzoMaxPreliminare });
    expect(Math.abs((al.conto?.utile ?? 0) - 20000)).toBeLessThan(1e-6);
  });

  it("importi fissi al posto delle percentuali, esposizione scritta a mano", () => {
    const fissi = calcolaCessionePreliminare({
      ...BASE,
      agenziaPreliminare: { tipo: "importo", valore: 4000 },
      provvigioneCessione: { tipo: "importo", valore: 3000 },
      costoDenaro: { tipo: "tasso", tassoAnnuo: 0.06, mesi: 12, esposizione: 50000 },
    });
    expect(fissi.conto?.versatoAlPreliminare).toBe(26000);
    expect(fissi.conto?.costoDenaro).toBeCloseTo(3000, 9);
    expect(fissi.conto?.utile).toBeCloseTo(80000 - 26000 - 10000 - 3000 - 3000, 9);
    // Con l'agenzia a importo fisso l'utile scende di 1 € per ogni euro di prezzo.
    expect(fissi.prezzoMaxPreliminare ?? 0).toBeCloseTo(200000 + (38000 - 20000), 4);
    const importo = calcolaCessionePreliminare({ ...BASE, costoDenaro: { tipo: "importo", valore: 1200 } });
    expect(importo.conto?.costoDenaro).toBe(1200);
    expect(importo.conto?.esposizione).toBeNull();
  });

  it("voci vuote: contano zero, con avviso", () => {
    const risultato = calcolaCessionePreliminare({
      prezzoPreliminare: 100000,
      caparra: 10000,
      valoreCessione: 130000,
    });
    expect(risultato.controlli.map((c) => c.codice)).toEqual(["voci_non_compilate"]);
    expect(risultato.conto?.utile).toBe(130000 - 90000 - 10000);
    expect(risultato.prezzoMaxPreliminare).toBeNull(); // senza utile minimo
  });

  it("dati obbligatori mancanti o negativi: niente conto", () => {
    const mancanti = calcolaCessionePreliminare({ ...BASE, caparra: null, valoreCessione: null });
    expect(mancanti.conto).toBeNull();
    expect(mancanti.controlli[0]?.messaggio).toContain("caparra e valore di cessione");
    const negativo = calcolaCessionePreliminare({ ...BASE, prezzoPreliminare: -1 });
    expect(negativo.conto).toBeNull();
    expect(negativo.controlli.map((c) => c.codice)).toContain("dati_non_validi");
    const tasso = calcolaCessionePreliminare({ ...BASE, costoDenaro: { tipo: "tasso", tassoAnnuo: -0.01, mesi: 6 } });
    expect(tasso.controlli.map((c) => c.codice)).toContain("dati_non_validi");
  });

  it("caparra oltre il prezzo: avviso; utile minimo irraggiungibile: null con avviso", () => {
    expect(calcolaCessionePreliminare({ ...BASE, caparra: 250000 }).controlli.map((c) => c.codice)).toContain(
      "caparra_oltre_prezzo",
    );
    const troppo = calcolaCessionePreliminare({ ...BASE, utileMinimo: 500000 });
    expect(troppo.prezzoMaxPreliminare).toBeNull();
    expect(troppo.controlli.map((c) => c.codice)).toContain("utile_minimo_non_raggiungibile");
  });
});
