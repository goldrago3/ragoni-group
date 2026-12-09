import { describe, expect, it } from "vitest";
import { calcolaCessionePreliminare, type CostoDenaroCessione, type InputCessionePreliminare } from "./cessione-preliminare";
import type { ImportoOPercentuale } from "./tipi";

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

describe("cessione del preliminare: dati scritti male", () => {
  const messaggi = (input: InputCessionePreliminare): string[] =>
    calcolaCessionePreliminare(input).controlli.map((c) => `${c.livello} ${c.codice}: ${c.messaggio}`);
  const senzaConto = (input: InputCessionePreliminare): void => {
    const risultato = calcolaCessionePreliminare(input);
    expect(risultato.conto).toBeNull();
    expect(risultato.prezzoMaxPreliminare).toBeNull();
  };

  it("obbligatori non numerici: «non validi», non «mancano»", () => {
    for (const prezzoPreliminare of [Number.NaN, Number.POSITIVE_INFINITY, "duecentomila" as unknown as number]) {
      senzaConto({ ...BASE, prezzoPreliminare });
      expect(messaggi({ ...BASE, prezzoPreliminare })).toEqual([
        "errore dati_non_validi: Non sono numeri validi: prezzo del preliminare.",
      ]);
    }
    expect(messaggi({ ...BASE, caparra: Number.NaN, valoreCessione: null })).toEqual([
      "errore dati_mancanti: Mancano: valore di cessione.",
      "errore dati_non_validi: Non sono numeri validi: caparra.",
    ]);
  });

  it("voci facoltative negative o non numeriche: errore, non «non compilate»", () => {
    const input: InputCessionePreliminare = { ...BASE, notaioRegistrazione: -2000, lavori: Number.NaN, utileMinimo: -1 };
    senzaConto(input);
    expect(messaggi(input)).toEqual([
      "errore dati_non_validi: Non sono numeri validi: lavori.",
      "errore dati_non_validi: Non possono essere negativi: notaio e registrazione e utile minimo.",
    ]);
    // Utile minimo zero: si cerca il pareggio, va bene.
    const pareggio = calcolaCessionePreliminare({ ...BASE, utileMinimo: 0 });
    expect(pareggio.controlli).toEqual([]);
    const alPareggio = calcolaCessionePreliminare({ ...BASE, prezzoPreliminare: pareggio.prezzoMaxPreliminare });
    expect(Math.abs(alPareggio.conto?.utile ?? 1)).toBeLessThan(1e-6);
  });

  it("agenzia e provvigione: percentuale tra 0 e 1, importo non negativo", () => {
    const sbagliate: [ImportoOPercentuale, ImportoOPercentuale][] = [
      [{ tipo: "percentuale", valore: 3 }, { tipo: "importo", valore: -100 }], // 3 invece di 0,03
      [{ tipo: "percentuale", valore: -0.01 }, { tipo: "percentuale", valore: Number.NaN }],
      [{ tipo: "forfait", valore: 100 } as unknown as ImportoOPercentuale, null as unknown as ImportoOPercentuale],
    ];
    for (const [agenziaPreliminare, provvigioneCessione] of sbagliate) {
      const input: InputCessionePreliminare = { ...BASE, agenziaPreliminare, provvigioneCessione };
      const codici = calcolaCessionePreliminare(input).controlli.map((c) => c.codice);
      expect(codici).toContain("dati_non_validi");
      senzaConto(input);
    }
    expect(messaggi({ ...BASE, agenziaPreliminare: { tipo: "percentuale", valore: 3 } })).toEqual([
      "errore dati_non_validi: Non valide: agenzia al preliminare. Una percentuale va tra 0% e 100% (frazione: 0.03 = 3%), un importo non può essere negativo.",
    ]);
    // Al 100% e a importo zero vanno bene.
    const limite = calcolaCessionePreliminare({
      ...BASE,
      agenziaPreliminare: { tipo: "percentuale", valore: 1 },
      provvigioneCessione: { tipo: "importo", valore: 0 },
    });
    expect(limite.controlli).toEqual([]);
    expect(limite.conto?.agenziaPreliminare).toBe(200000);
  });

  it("costo del denaro: tasso fino al 100% l'anno, mesi ed esposizione non negativi", () => {
    const sbagliati: [CostoDenaroCessione, string][] = [
      [{ tipo: "tasso", tassoAnnuo: 5, mesi: 6 }, "100%"], // 5 invece di 0,05
      [{ tipo: "tasso", tassoAnnuo: Number.NaN, mesi: 6 }, "100%"],
      [{ tipo: "tasso", tassoAnnuo: 0.05, mesi: -1 }, "mesi"],
      [{ tipo: "tasso", tassoAnnuo: 0.05, mesi: Number.POSITIVE_INFINITY }, "mesi"],
      [{ tipo: "tasso", tassoAnnuo: 0.05, mesi: 6, esposizione: -50000 }, "esposizione"],
      [{ tipo: "importo", valore: -1200 }, "importo non negativo"],
      [{ tipo: "importo", valore: Number.NaN }, "importo non negativo"],
      [{ tipo: "mutuo", valore: 1 } as unknown as CostoDenaroCessione, "tasso (con i mesi) oppure un importo"],
    ];
    for (const [costoDenaro, testo] of sbagliati) {
      const input: InputCessionePreliminare = { ...BASE, costoDenaro };
      senzaConto(input);
      const controlli = calcolaCessionePreliminare(input).controlli;
      expect(controlli.map((c) => c.codice)).toEqual(["dati_non_validi"]);
      expect(controlli[0]?.messaggio).toContain(testo);
    }
    // Dentro un costo del denaro scritto a tasso, tasso e mesi vuoti mancano (non contano zero).
    const vuoto = { tipo: "tasso", tassoAnnuo: null, mesi: null } as unknown as CostoDenaroCessione;
    expect(messaggi({ ...BASE, costoDenaro: vuoto })).toEqual([
      "errore dati_mancanti: Manca il tasso del costo del denaro.",
      "errore dati_mancanti: Mancano i mesi del costo del denaro.",
    ]);
    // Al 100% l'anno il conto si fa ancora: 100% × 38.000 × 6 / 12.
    const alTetto = calcolaCessionePreliminare({ ...BASE, costoDenaro: { tipo: "tasso", tassoAnnuo: 1, mesi: 6 } });
    expect(alTetto.controlli).toEqual([]);
    expect(alTetto.conto?.costoDenaro).toBeCloseTo(19000, 9);
  });
});
