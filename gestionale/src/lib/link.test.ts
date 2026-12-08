import { describe, expect, it } from "vitest";
import { normalizzaLink } from "./link";

describe("normalizzaLink", () => {
  it("due link alla stessa pagina diventano uguali", () => {
    const a = normalizzaLink("https://www.annunci.esempio.test/annunci/12345/?utm_source=newsletter&utm_medium=email#foto");
    const b = normalizzaLink("annunci.esempio.test/annunci/12345");
    const c = normalizzaLink("HTTP://WWW.Annunci.Esempio.test/annunci/12345?fbclid=abc");
    expect(a).toBe("https://annunci.esempio.test/annunci/12345");
    expect(b).toBe(a);
    expect(c).toBe(a);
  });

  it("tiene i parametri che identificano la pagina, in ordine", () => {
    expect(normalizzaLink("https://pvp.esempio.test/scheda?lotto=2&id=99&utm_campaign=x")).toBe(
      "https://pvp.esempio.test/scheda?id=99&lotto=2",
    );
  });

  it("rifiuta ciò che non è un indirizzo web", () => {
    expect(normalizzaLink("")).toBeNull();
    expect(normalizzaLink("javascript:alert(1)")).toBeNull();
    expect(normalizzaLink("ftp://file.esempio.test/a")).toBeNull();
    expect(normalizzaLink("non è un link")).toBeNull();
  });
});
