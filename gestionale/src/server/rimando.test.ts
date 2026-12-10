// Rimandi dopo un modulo POST (src/server/rimando.ts): solo il percorso nella Location, mai un
// indirizzo assoluto, e mai fuori dal gestionale.
import { describe, expect, it } from "vitest";
import { percorsoInterno, rimandoInterno } from "./rimando";

describe("rimandoInterno", () => {
  it("303 con il solo percorso, query compresa", () => {
    const risposta = rimandoInterno("/accesso?esito=uscito");
    expect(risposta.status).toBe(303);
    expect(risposta.headers.get("location")).toBe("/accesso?esito=uscito");
  });

  it("un indirizzo assoluto o che il browser leggerebbe come un altro sito porta alla pagina iniziale", () => {
    for (const fuori of ["https://altro.esempio/", "//altro.esempio/x", "/\\altro.esempio", "accesso", ""]) {
      expect(percorsoInterno(fuori), fuori).toBe(false);
      expect(rimandoInterno(fuori).headers.get("location"), fuori).toBe("/");
    }
  });
});
