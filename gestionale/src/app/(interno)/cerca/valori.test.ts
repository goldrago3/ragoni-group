import { describe, expect, it } from "vitest";
import { righeRisultato } from "./valori";

const DOCUMENTI = { avviso_vendita: "Avviso di vendita", perizia: "Perizia" };

describe("righeRisultato: quello che la vista salva diventa testo in chiaro", () => {
  it("immobili, operazioni e cantieri: canale e stato con il loro nome", () => {
    expect(righeRisultato({ tipo: "bene", titolo: "Città Esempio - Via delle Prove 1", dettaglio: "mercato" }, DOCUMENTI)).toEqual({
      titolo: "Città Esempio - Via delle Prove 1",
      dettaglio: "Mercato libero",
    });
    expect(righeRisultato({ tipo: "operazione", titolo: "Via delle Prove 1", dettaglio: "in_lavori" }, DOCUMENTI).dettaglio).toBe("In lavori");
    expect(righeRisultato({ tipo: "cantiere", titolo: "Via delle Prove 1", dettaglio: "in_corso" }, DOCUMENTI).dettaglio).toBe("In corso");
  });

  it("un valore che non conosce resta com'è, uno vuoto sparisce", () => {
    expect(righeRisultato({ tipo: "operazione", titolo: "Via delle Prove 1", dettaglio: "stato_nuovo" }, DOCUMENTI).dettaglio).toBe("stato_nuovo");
    expect(righeRisultato({ tipo: "bene", titolo: "Via delle Prove 1", dettaglio: null }, DOCUMENTI).dettaglio).toBeNull();
  });

  it("rubrica: le categorie in chiaro, nell'ordine della rubrica; senza categorie niente riga", () => {
    expect(righeRisultato({ tipo: "contatto", titolo: "Marta Agente Esempio", dettaglio: "impresa, agente" }, DOCUMENTI).dettaglio).toBe(
      "Agente immobiliare, Impresa",
    );
    expect(righeRisultato({ tipo: "contatto", titolo: "Persona Finta", dettaglio: "" }, DOCUMENTI).dettaglio).toBeNull();
  });

  it("documenti: il tipo con il nome che gli passa chi chiama", () => {
    expect(righeRisultato({ tipo: "documento", titolo: "Avviso del lotto 1", dettaglio: "avviso_vendita" }, DOCUMENTI).dettaglio).toBe("Avviso di vendita");
  });

  it("fatture, offerte e incarichi: la cosa sopra, la controparte e il resto sotto, senza puntini", () => {
    expect(
      righeRisultato({ tipo: "fattura", titolo: "Fattura 45/2026 · Impianti Finti Srl", dettaglio: "Ricevuta il 17/11/2026" }, DOCUMENTI),
    ).toEqual({ titolo: "Fattura 45/2026", dettaglio: "Impianti Finti Srl, Ricevuta il 17/11/2026" });
    expect(
      righeRisultato({ tipo: "offerta", titolo: "Offerta 2026-004 · Franco Cliente Finto", dettaglio: "Rifiutata · 04/10/2026" }, DOCUMENTI),
    ).toEqual({ titolo: "Offerta 2026-004", dettaglio: "Franco Cliente Finto, Rifiutata, 04/10/2026" });
    expect(
      righeRisultato(
        { tipo: "incarico", titolo: "Incarico di project management · Chloe Client Example", dettaglio: "Attivo · firmato il 04/09/2026 · RR-001" },
        DOCUMENTI,
      ),
    ).toEqual({ titolo: "Incarico di project management", dettaglio: "Chloe Client Example, Attivo, firmato il 04/09/2026, RR-001" });
    expect(righeRisultato({ tipo: "fattura", titolo: "Fattura 7/2026", dettaglio: null }, DOCUMENTI)).toEqual({ titolo: "Fattura 7/2026", dettaglio: null });
  });
});
