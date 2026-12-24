import { describe, expect, it } from "vitest";
import { righeRisultato } from "./valori";

// Che la vista dia davvero queste parole, valore per valore, lo prova test/db/ricerca.test.ts.
describe("righeRisultato: le due righe di un risultato", () => {
  it("immobili, operazioni, cantieri, rubrica e documenti: il dettaglio della vista passa com'è", () => {
    expect(righeRisultato({ tipo: "bene", titolo: "Città Esempio - Via delle Prove 1", dettaglio: "Mercato libero" })).toEqual({
      titolo: "Città Esempio - Via delle Prove 1",
      dettaglio: "Mercato libero",
    });
    expect(righeRisultato({ tipo: "operazione", titolo: "Via delle Prove 1", dettaglio: "In lavori" }).dettaglio).toBe("In lavori");
    expect(righeRisultato({ tipo: "cantiere", titolo: "Via delle Prove 1", dettaglio: "In corso" }).dettaglio).toBe("In corso");
    expect(righeRisultato({ tipo: "contatto", titolo: "Marta Agente Esempio", dettaglio: "Agente immobiliare, Impresa" }).dettaglio).toBe(
      "Agente immobiliare, Impresa",
    );
    expect(righeRisultato({ tipo: "documento", titolo: "Avviso del lotto 1", dettaglio: "Avviso di vendita" }).dettaglio).toBe("Avviso di vendita");
  });

  it("senza dettaglio niente seconda riga", () => {
    expect(righeRisultato({ tipo: "contatto", titolo: "Persona Finta", dettaglio: null }).dettaglio).toBeNull();
    expect(righeRisultato({ tipo: "bene", titolo: "Via delle Prove 1", dettaglio: "" }).dettaglio).toBeNull();
    expect(righeRisultato({ tipo: "documento", titolo: "Foglio senza tipo", dettaglio: "  " }).dettaglio).toBeNull();
  });

  it("fatture, offerte e incarichi: la cosa sopra, la controparte e il resto sotto, senza puntini", () => {
    expect(righeRisultato({ tipo: "fattura", titolo: "Fattura 45/2026 · Impianti Finti Srl", dettaglio: "Ricevuta il 17/11/2026" })).toEqual({
      titolo: "Fattura 45/2026",
      dettaglio: "Impianti Finti Srl, Ricevuta il 17/11/2026",
    });
    expect(righeRisultato({ tipo: "offerta", titolo: "Offerta 2026-004 · Franco Cliente Finto", dettaglio: "Rifiutata · 04/10/2026" })).toEqual({
      titolo: "Offerta 2026-004",
      dettaglio: "Franco Cliente Finto, Rifiutata, 04/10/2026",
    });
    expect(
      righeRisultato({
        tipo: "incarico",
        titolo: "Incarico di project management · Chloe Client Example",
        dettaglio: "Attivo · firmato il 04/09/2026 · RR-001",
      }),
    ).toEqual({ titolo: "Incarico di project management", dettaglio: "Chloe Client Example, Attivo, firmato il 04/09/2026, RR-001" });
    expect(righeRisultato({ tipo: "fattura", titolo: "Fattura 7/2026", dettaglio: null })).toEqual({ titolo: "Fattura 7/2026", dettaglio: null });
  });
});
