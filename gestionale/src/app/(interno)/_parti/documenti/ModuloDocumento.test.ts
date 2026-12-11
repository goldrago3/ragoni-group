// Il modulo di caricamento nella scheda di un'operazione dice chi vedrà il documento: con la policy
// documenti_investitore (migrazione 0036) un documento senza persona lo vedono tutti gli
// investitori dell'operazione. Se l'operazione ha investitori, si sceglie a chi appartiene.
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { ModuloDocumento, type ModuloDocumentoProps } from "./ModuloDocumento";

const OPERAZIONE = "30000000-0000-4000-8000-000000000001";
const BASE: ModuloDocumentoProps = {
  legame: { operazioneId: OPERAZIONE },
  tipi: [{ valore: "contratto", etichetta: "Contratto" }],
  tipoPredefinito: "contratto",
  percorso: `/operazioni/${OPERAZIONE}/documenti`,
};
const INVESTITORI = [
  { valore: "10000000-0000-4000-8000-000000000007", etichetta: "Investitore Uno Esempio" },
  { valore: "10000000-0000-4000-8000-000000000008", etichetta: "Investitrice Due Esempio" },
];

/** Il modulo come lo riceve il browser, con gli apostrofi in chiaro per leggere le prove. */
function disegna(props: Partial<ModuloDocumentoProps>): string {
  return renderToStaticMarkup(createElement(ModuloDocumento, { ...BASE, ...props })).replaceAll("&#x27;", "'");
}

describe("caricare un documento nella scheda di un'operazione", () => {
  it("con gli investitori: si sceglie la persona, e vuoto vuol dire tutta l'operazione", () => {
    const html = disegna({ visibilita: { investitori: true }, investitori: INVESTITORI });
    expect(html).toMatch(/<select[^>]*name="contattoId"/);
    expect(html).toContain("Di quale investitore è");
    // Proposta per prima, e scelta se non si tocca niente.
    expect(html).toContain(`<option value="" selected="">Di tutta l'operazione</option>`);
    for (const k of INVESTITORI) expect(html).toContain(`<option value="${k.valore}">${k.etichetta}</option>`);
    expect(html).toContain("Senza una persona scelta qui sotto, lo vedono tutti gli investitori dell'operazione, anche chi entra dopo.");
    expect(html).toContain("nella sua area lo vedrà solo lei");
    // Il legame resta quello della scheda: l'operazione, nascosta.
    expect(html).toContain(`<input type="hidden" name="operazioneId" value="${OPERAZIONE}"/>`);
  });

  it("senza investitori ancora: niente scelta, ma il testo dice che lo vedranno tutti", () => {
    const html = disegna({ visibilita: { investitori: true }, investitori: [] });
    expect(html).not.toContain('name="contattoId"');
    expect(html).toContain("Lo vedono tutti gli investitori con una posizione firmata nell'operazione, anche chi entra dopo.");
  });

  it("senza la casella degli investitori (un collaboratore, un'altra scheda) niente scelta né testo", () => {
    const html = disegna({ investitori: INVESTITORI });
    expect(html).not.toContain('name="visibileInvestitori"');
    expect(html).not.toContain('name="contattoId"');
    expect(html).not.toContain("lo vedono tutti gli investitori");
  });

  it("niente stili in linea (la CSP li blocca)", () => {
    expect(disegna({ visibilita: { investitori: true }, investitori: INVESTITORI })).not.toContain(" style=");
  });
});
