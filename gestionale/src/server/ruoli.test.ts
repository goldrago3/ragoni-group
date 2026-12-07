import { describe, expect, it } from "vitest";
import { casaDi, destinazioneSicura, eInterno } from "./ruoli";

describe("ruoli", () => {
  it("ogni ruolo ha la sua pagina di partenza", () => {
    expect(casaDi("amministratore")).toBe("/");
    expect(casaDi("socio")).toBe("/");
    expect(casaDi("collaboratore")).toBe("/cantieri");
    expect(casaDi("investitore")).toBe("/area");
    expect(casaDi("cliente")).toBe("/area");
    expect(eInterno("socio")).toBe(true);
    expect(eInterno("collaboratore")).toBe(false);
  });

  it("dopo l'accesso si torna solo dentro il gestionale", () => {
    expect(destinazioneSicura("/mercato/pipeline?stato=trattativa", "/")).toBe("/mercato/pipeline?stato=trattativa");
    for (const cattiva of [
      "https://altro.sito/",
      "//altro.sito/percorso",
      "/\\altro.sito",
      "javascript:alert(1)",
      "/accesso",
      "/accesso/verifica",
      "/api/mcp",
      "/percorso\u0000",
      "",
      null,
      undefined,
      `/${"a".repeat(400)}`,
    ]) {
      expect(destinazioneSicura(cattiva, "/")).toBe("/");
    }
  });
});
