import { describe, expect, it } from "vitest";
import { notaSomma, riassuntoAgenda, valoreSomma } from "./riassunto";
import { dividiPerSettimana } from "./settimane";

describe("riassunto dello scadenzario", () => {
  it("conta le scadute in agenda e le voci di questa settimana", () => {
    const voci = [
      { data: "2026-12-01", tipo: "pagamento", importo: 1000 },
      { data: "2026-12-10", tipo: "incasso", importo: 0.1 },
      { data: "2026-12-11", tipo: "incasso", importo: 0.2 },
      { data: "2026-12-12", tipo: "asta_termine", importo: 50000 },
      { data: "2026-12-13", tipo: "fiscale", importo: 300 },
      { data: "2026-12-20", tipo: "pagamento", importo: 2500.5 },
      { data: "2026-12-21", tipo: "pagamento", importo: null },
    ];
    // Questa settimana: 11, 12 e 13 dicembre (le scadute stanno a parte).
    expect(riassuntoAgenda(dividiPerSettimana(voci, "2026-12-11", 4))).toEqual({ scadute: 2, questaSettimana: 3 });
  });

  it("agenda vuota: tutto a zero", () => {
    expect(riassuntoAgenda(dividiPerSettimana([], "2026-12-11", 4))).toEqual({ scadute: 0, questaSettimana: 0 });
  });
});

describe("somme dello scadenzario", () => {
  it("se nessuna voce ha l'importo la somma è mancante, non zero", () => {
    expect(valoreSomma({ importo: 0, conImporto: 0, senzaImporto: 2 })).toBeNull();
    // Nessuna voce: zero vero.
    expect(valoreSomma({ importo: 0, conImporto: 0, senzaImporto: 0 })).toBe(0);
    expect(valoreSomma({ importo: 1500.5, conImporto: 3, senzaImporto: 1 })).toBe(1500.5);
  });

  it("la nota dice quante voci restano fuori dalla somma", () => {
    const base = "fino a dom 10 gen, scadute comprese";
    expect(notaSomma({ importo: 100, conImporto: 1, senzaImporto: 0 }, base)).toBe(base);
    expect(notaSomma({ importo: 100, conImporto: 1, senzaImporto: 1 }, base)).toBe(`${base}; 1 voce senza importo, fuori dalla somma`);
    expect(notaSomma({ importo: 0, conImporto: 0, senzaImporto: 3 }, base)).toBe(`${base}; 3 voci senza importo, fuori dalla somma`);
  });
});
