import { describe, expect, it } from "vitest";
import { avviso, ciSonoErrori, elenco, errore, testoEuro, testoPercentuale } from "./controlli";
import { espandiImporto, eValorePerScenario, perOgniScenario, uguale } from "./scenari";
import type { Importo, ValoreScenari } from "./tipi";

describe("controlli", () => {
  it("errori e avvisi, con o senza scenario", () => {
    expect(errore("dati_mancanti", "Manca il prezzo.")).toEqual({ codice: "dati_mancanti", livello: "errore", messaggio: "Manca il prezzo." });
    expect(avviso("senza_rendita", "Manca la rendita.", "target")).toEqual({
      codice: "senza_rendita",
      livello: "avviso",
      messaggio: "Manca la rendita.",
      scenario: "target",
    });
    expect(ciSonoErrori([avviso("a", "x")])).toBe(false);
    expect(ciSonoErrori([avviso("a", "x"), errore("b", "y")])).toBe(true);
    expect(ciSonoErrori([])).toBe(false);
  });

  it("elenco leggibile", () => {
    expect(elenco([])).toBe("");
    expect(elenco(["prezzo"])).toBe("prezzo");
    expect(elenco(["prezzo", "durata"])).toBe("prezzo e durata");
    expect(elenco(["prezzo", "durata", "vendite"])).toBe("prezzo, durata e vendite");
  });

  it("percentuali all'italiana", () => {
    expect(testoPercentuale(0.2215)).toBe("22,15%");
    expect(testoPercentuale(0.25, 0)).toBe("25%");
    expect(testoPercentuale(-0.05)).toBe("-5,00%");
    expect(testoPercentuale(-0.00001)).toBe("0,00%");
    expect(testoPercentuale(12.5)).toBe("1.250,00%");
  });

  it("importi all'italiana, con l'arrotondamento commerciale", () => {
    expect(testoEuro(1234.5)).toBe("1.234,50 €");
    expect(testoEuro(1.005)).toBe("1,01 €");
    expect(testoEuro(-1234567.891)).toBe("-1.234.567,89 €");
    expect(testoEuro(0)).toBe("0,00 €");
    expect(testoEuro(999.999)).toBe("1.000,00 €");
    expect(testoEuro(1000, 0)).toBe("1.000 €");
  });
});

describe("valori per scenario", () => {
  it("uguale e perOgniScenario", () => {
    expect(uguale(5)).toEqual({ peggiore: 5, target: 5, migliore: 5 });
    expect(perOgniScenario((scenario) => scenario.length)).toEqual({ peggiore: 8, target: 6, migliore: 8 });
  });

  it("riconosce un valore per scenario", () => {
    expect(eValorePerScenario({ peggiore: 1 })).toBe(true);
    expect(eValorePerScenario({ target: null })).toBe(true);
    expect(eValorePerScenario({})).toBe(false);
    expect(eValorePerScenario({ altro: 1 })).toBe(false);
    expect(eValorePerScenario([1, 2, 3])).toBe(false);
    expect(eValorePerScenario(null)).toBe(false);
    expect(eValorePerScenario(5)).toBe(false);
  });

  it("espande un importo: un numero vale nei tre, gli scenari assenti sono mancanti", () => {
    expect(espandiImporto(5)).toEqual({ peggiore: 5, target: 5, migliore: 5 });
    expect(espandiImporto(0)).toEqual({ peggiore: 0, target: 0, migliore: 0 });
    // Dati che arrivano da fuori (es. JSON) possono non avere tutti gli scenari.
    const parziale = { peggiore: 1, target: null } as unknown as ValoreScenari<Importo>;
    expect(espandiImporto(parziale)).toEqual({ peggiore: 1, target: null, migliore: null });
    expect(espandiImporto(undefined)).toEqual({ peggiore: null, target: null, migliore: null });
    expect(espandiImporto(null)).toEqual({ peggiore: null, target: null, migliore: null });
    expect(espandiImporto(Number.NaN)).toEqual({ peggiore: null, target: null, migliore: null });
    // Un testo (es. una cella del foglio) non è un numero: mancante, non zero.
    expect(espandiImporto("12" as unknown as ValoreScenari<Importo>)).toEqual({ peggiore: null, target: null, migliore: null });
  });
});
