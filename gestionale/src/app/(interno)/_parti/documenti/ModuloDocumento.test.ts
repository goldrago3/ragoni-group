// Il modulo di caricamento nella scheda di un'operazione dice chi vedrà il documento: con la policy
// documenti_investitore (migrazione 0036) un documento senza persona lo vedono tutti gli
// investitori dell'operazione. Se l'operazione ha investitori, si sceglie a chi appartiene.
// Dopo un errore il modulo rimette ciò che era scritto: lo stato dell'azione è simulato
// (useActionState), il resto di React è quello vero.
import { createElement, useActionState } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { StatoAzione } from "@/lib/moduli";
import { ModuloDocumento, type ModuloDocumentoProps } from "./ModuloDocumento";

vi.mock("react", async (originale) => {
  const vero = await originale<typeof import("react")>();
  return { ...vero, useActionState: vi.fn(vero.useActionState) };
});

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

/** Il modulo come lo ridisegna React dopo l'azione, con lo stato che l'azione ha restituito. */
function disegnaDopo(stato: StatoAzione): string {
  vi.mocked(useActionState).mockReturnValueOnce([stato, vi.fn(), false]);
  return disegna({ visibilita: { cliente: true, investitori: true }, investitori: INVESTITORI });
}

/** Il tag di un campo, dal nome. */
function controllo(html: string, nome: string): string {
  return html.match(new RegExp(`<(?:input|select)[^>]*name="${nome}"[^>]*>`))?.[0] ?? "";
}

describe("dopo un errore il modulo rimette ciò che era scritto", () => {
  afterEach(() => {
    vi.mocked(useActionState).mockReset();
  });

  // React riporta il modulo ai valori predefiniti dopo l'azione: le caselle spuntate devono restare
  // spuntate, se no il contratto ricaricato con la persona giusta non lo vedrebbe nessuno.
  it("la persona mancante: titolo, tipo, data e caselle restano, l'errore è sulla scelta della persona", () => {
    const errore = "Scegli di quale investitore è.";
    const html = disegnaDopo({
      messaggio: errore,
      errori: { contattoId: errore },
      valori: {
        titolo: "Contratto di prova",
        tipo: "contratto",
        dataDocumento: "2026-11-02",
        visibileInvestitori: "1",
        visibileCliente: "1",
        visibileCollaboratori: "1",
      },
    });
    expect(controllo(html, "titolo")).toContain('value="Contratto di prova"');
    expect(controllo(html, "dataDocumento")).toContain('value="2026-11-02"');
    expect(controllo(html, "visibileInvestitori")).toContain('checked=""');
    expect(controllo(html, "visibileCliente")).toContain('checked=""');
    expect(controllo(html, "contattoId")).toContain('aria-invalid="true"');
    expect(html).toContain(`<option value="" selected="">Di tutta l'operazione</option>`);
    expect(html).toContain(errore);
  });

  it("la persona scelta resta scelta; una casella non spuntata resta vuota", () => {
    const [uno] = INVESTITORI;
    const html = disegnaDopo({
      messaggio: "Caricamento non riuscito: riprova.",
      valori: { titolo: "Ricevuta di prova", tipo: "contratto", contattoId: uno?.valore ?? "", visibileInvestitori: "1" },
    });
    expect(html).toContain(`<option value="${uno?.valore}" selected="">${uno?.etichetta}</option>`);
    expect(controllo(html, "visibileInvestitori")).toContain('checked=""');
    expect(controllo(html, "visibileCliente")).not.toContain("checked");
  });

  it("dopo un caricamento riuscito il modulo riparte vuoto", () => {
    const html = disegnaDopo({ ok: true, conferma: "Documento «Contratto di prova» caricato.", valori: { titolo: "Contratto di prova", visibileInvestitori: "1" } });
    expect(controllo(html, "titolo")).not.toContain("value=");
    expect(controllo(html, "visibileInvestitori")).not.toContain("checked");
    expect(html).toContain("Documento «Contratto di prova» caricato.");
  });
});
