// La sezione «Documenti» di una scheda disegnata sul server, con i dati simulati: accanto a ogni
// documento per gli investitori l'interno legge chi lo vedrà, «Solo per <nome>» se è di una
// persona, «Investitori» se è di tutta l'operazione. Un esterno non vede queste etichette, e a lui
// non si chiede chi c'è nell'operazione.
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Utente } from "@/server/contesto";
import { documentiDi, investitoriOperazione, type DocumentoElenco } from "@/server/moduli/documenti";
import { SezioneDocumenti, type SezioneDocumentiProps } from "./SezioneDocumenti";

vi.mock("@/server/moduli/documenti", () => ({ documentiDi: vi.fn(), investitoriOperazione: vi.fn() }));

const OPERAZIONE = "30000000-0000-4000-8000-000000000001";
const UNO = "10000000-0000-4000-8000-000000000007";
const USCITO = "10000000-0000-4000-8000-000000000098";

function utente(ruolo: Utente["ruolo"]): Utente {
  const id = "20000000-0000-4000-8000-000000000002";
  return {
    id,
    email: `${ruolo}@esempio.test`,
    nome: "Persona Esempio",
    ruolo,
    lingua: "it",
    contattoId: null,
    aal: "aal2",
    mfaAttiva: true,
    sessioneId: "sessione-prova",
    identita: { tipo: "utente", utenteId: id, aal: "aal2", mfaAttiva: true, canale: "web" },
    eAdmin: false,
  };
}

function documento(numero: number, titolo: string, altro: Partial<DocumentoElenco>): DocumentoElenco {
  return {
    id: `40000000-0000-4000-8000-00000000000${numero}`,
    titolo,
    tipo: "contratto",
    nome_file: "prova.pdf",
    mime: "application/pdf",
    dimensione: 2048,
    data_documento: "2026-11-02",
    creato_il: "2026-11-02T10:00:00+00:00",
    visibile_cliente: false,
    visibile_investitori: false,
    contatto_id: null,
    ...altro,
  };
}

const DOCUMENTI = [
  documento(1, "Contratto di Uno", { visibile_investitori: true, contatto_id: UNO }),
  documento(2, "Rendiconto per tutti", { tipo: "rendiconto", visibile_investitori: true }),
  documento(3, "Contratto di chi è uscito", { visibile_investitori: true, contatto_id: USCITO }),
  documento(4, "Perizia interna", { tipo: "perizia" }),
];

async function disegna(props: Partial<SezioneDocumentiProps> = {}): Promise<string> {
  const proprieta: SezioneDocumentiProps = {
    utente: utente("socio"),
    legame: { operazioneId: OPERAZIONE },
    percorso: `/operazioni/${OPERAZIONE}`,
    visibilita: { investitori: true },
    ...props,
  };
  return renderToStaticMarkup(await SezioneDocumenti(proprieta)).replaceAll("&#x27;", "'");
}

/** La voce di un documento nell'elenco, dal titolo alla fine della voce. */
function voce(html: string, titolo: string): string {
  return html.match(new RegExp(`<li[^>]*>(?:(?!</li>).)*${titolo}.*?</li>`))?.[0] ?? "";
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(documentiDi).mockResolvedValue(DOCUMENTI);
  vi.mocked(investitoriOperazione).mockResolvedValue([{ id: UNO, nome: "Investitore Uno Esempio" }]);
});

describe("documenti di un'operazione: chi li vede, detto all'interno", () => {
  it("«Solo per» la persona del documento, «Investitori» per tutta l'operazione, niente se è interno", async () => {
    const html = await disegna();
    expect(voce(html, "Contratto di Uno")).toContain("Solo per Investitore Uno Esempio");
    expect(voce(html, "Rendiconto per tutti")).toContain(">Investitori<");
    expect(voce(html, "Rendiconto per tutti")).not.toContain("Solo per");
    // Una persona che non ha più una posizione: il documento resta suo, il nome non c'è più.
    expect(voce(html, "Contratto di chi è uscito")).toContain("Solo per una persona");
    expect(voce(html, "Perizia interna")).not.toMatch(/Solo per|Investitori/);
    expect(investitoriOperazione).toHaveBeenCalledWith(expect.objectContaining({ ruolo: "socio" }), OPERAZIONE);
  });

  it("a un collaboratore niente etichette, e nessuna domanda su chi c'è nell'operazione", async () => {
    const html = await disegna({ utente: utente("collaboratore") });
    expect(voce(html, "Contratto di Uno")).not.toBe("");
    expect(html).not.toMatch(/Solo per|>Investitori</);
    expect(investitoriOperazione).not.toHaveBeenCalled();
  });

  it("fuori da un'operazione non si chiede chi sono gli investitori: l'etichetta resta «Investitori»", async () => {
    const html = await disegna({ legame: { beneId: "60000000-0000-4000-8000-000000000001" } });
    expect(investitoriOperazione).not.toHaveBeenCalled();
    expect(voce(html, "Contratto di Uno")).toContain(">Investitori<");
    expect(html).not.toContain("Solo per");
  });

  it("niente stili in linea (la CSP li blocca)", async () => {
    expect(await disegna()).not.toContain(" style=");
  });
});

describe("il tipo «Documento d'identità» nel modulo", () => {
  const PERSONA = { contattoId: UNO };

  it("a chi non è amministratore non si propone, nemmeno come tipo predefinito", async () => {
    const html = await disegna({ legame: PERSONA, percorso: `/rubrica/${UNO}`, visibilita: undefined, tipoPredefinito: "identita" });
    expect(html).toContain('value="perizia"');
    expect(html).not.toContain('value="identita"');
    expect(html).not.toContain("Documento d'identità");
  });

  it("all'amministratore sì", async () => {
    const html = await disegna({ utente: { ...utente("amministratore"), eAdmin: true }, legame: PERSONA, percorso: `/rubrica/${UNO}`, visibilita: undefined, tipoPredefinito: "identita" });
    expect(html).toContain('value="identita"');
    expect(html).toContain("Documento d'identità");
  });
});
