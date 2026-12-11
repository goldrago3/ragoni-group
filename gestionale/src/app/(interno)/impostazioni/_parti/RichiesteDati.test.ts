// Il filtro rapido delle richieste dei propri dati nel registro: solo per l'amministratore, che
// le deve evadere entro 30 giorni; con il filtro attivo, l'avviso dice il termine e dove si risponde.
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { RichiesteDati } from "./RichiesteDati";

const PERCORSO = "/impostazioni/registro";

function disegna(eAdmin: boolean, evento?: string): string {
  return renderToStaticMarkup(createElement(RichiesteDati, { eAdmin, evento, percorso: PERCORSO })).replaceAll("&#x27;", "'");
}

describe("richieste dei propri dati nel registro", () => {
  it("l'amministratore ha il filtro rapido, con l'evento nell'indirizzo", () => {
    const html = disegna(true);
    expect(html).toContain('href="/impostazioni/registro?evento=richiesta_dati"');
    expect(html).toContain("Richieste dei propri dati");
  });

  it("con il filtro attivo: il termine dei 30 giorni e dove si risponde", () => {
    const html = disegna(true, "richiesta_dati");
    expect(html).toContain("da evadere entro 30 giorni");
    expect(html).toContain('href="/impostazioni/privacy"');
    expect(html).not.toContain("?evento=richiesta_dati");
  });

  it("un altro filtro sull'evento lascia il comando rapido", () => {
    expect(disegna(true, "accesso")).toContain('href="/impostazioni/registro?evento=richiesta_dati"');
  });

  it("un socio non lo vede, con o senza filtro", () => {
    expect(disegna(false)).toBe("");
    expect(disegna(false, "richiesta_dati")).toBe("");
  });
});
