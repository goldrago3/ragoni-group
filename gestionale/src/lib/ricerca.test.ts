import { describe, expect, it } from "vitest";
import { modelloLike, normalizza, preparaRicerca } from "./ricerca";

/** Lo stesso controllo che fa il database: ogni termine deve comparire nel testo. */
function trova(testo: string, ricerca: string): boolean {
  const normale = normalizza(testo);
  const { termini } = preparaRicerca(ricerca);
  return termini.length > 0 && termini.every((t) => normale.includes(t));
}

describe("ricerca globale", () => {
  const immobile = "Quartu Sant'Elena - Via Roma 10 (Lungomare)";

  it("trova con le parole in qualsiasi ordine", () => {
    expect(trova(immobile, "roma quartu")).toBe(true);
    expect(trova(immobile, "10 via roma")).toBe(true);
    expect(trova(immobile, "lungomare roma 10")).toBe(true);
  });

  it("ignora via, di, del e simili", () => {
    expect(preparaRicerca("via del Corso di Cagliari").termini).toEqual(["cors", "cagliar"]);
    expect(trova(immobile, "via di roma del quartu")).toBe(true);
  });

  it("«quarto» vale Quartu, gli accenti non contano", () => {
    expect(trova(immobile, "quarto roma")).toBe(true);
    expect(trova("Cagliari - Via Università 3 (Castello)", "universita")).toBe(true);
    expect(trova("Città di Selargius", "citta selargio")).toBe(true);
  });

  it("le parole lunghe trovano anche il plurale o il singolare", () => {
    expect(trova("Viale dei Giardini 4", "giardino")).toBe(true);
    expect(trova("Piazza Marina 1", "marine")).toBe(true);
  });

  it("non trova se manca una parola", () => {
    expect(trova(immobile, "roma cagliari")).toBe(false);
    expect(trova(immobile, "via di")).toBe(false);
  });

  it("riconosce i codici brevi scritti in vari modi", () => {
    expect(preparaRicerca("ML-031").codice).toBe("ML-031");
    expect(preparaRicerca("ml31").codice).toBe("ML-031");
    expect(preparaRicerca("as 10").codice).toBe("AS-010");
    expect(preparaRicerca("RR-004/2").codice).toBe("RR-004/2");
    expect(preparaRicerca("roma 10").codice).toBeNull();
  });

  it("normalizza come il database e non lascia caratteri speciali nei modelli", () => {
    expect(normalizza("  Sant'Elena, n° 12/B  ")).toBe("sant elena n 12 b");
    expect(modelloLike("roma")).toBe("%roma%");
    expect(modelloLike("a%b_c")).toBe("%abc%");
  });
});
