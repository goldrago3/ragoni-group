// Le piccole regole delle Impostazioni: schede, nomi del registro, campi prima e dopo, valori
// leggibili, collegamenti dei dettagli, istruzioni per collegare Claude con un token.
import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { ASSENTE } from "@/lib/formato";
import {
  campiDelRegistro,
  collegamentoDettaglio,
  collegamentoRiga,
  cosaESuccesso,
  etichettaCampo,
  eStruttura,
  EVENTO_RICHIESTA_DATI,
  istruzioniMcp,
  NOMI_EVENTI,
  nomeEvento,
  nomeTabella,
  schedeImpostazioni,
  testoValore,
} from "./valori";

const MIGRAZIONI = new URL("../../../../../../supabase/migrations/", import.meta.url);

/** Gli eventi dell'ultima versione di registra_evento nelle migrazioni, in ordine di nome. */
function eventiDelDatabase(): string[] {
  const ultima = readdirSync(MIGRAZIONI)
    .filter((nome) => nome.endsWith(".sql"))
    .sort()
    .map((nome) => readFileSync(new URL(nome, MIGRAZIONI), "utf8"))
    .filter((testo) => testo.includes("function public.registra_evento("))
    .at(-1);
  const elenco = /p_evento not in \(([^)]*)\)/.exec(ultima ?? "")?.[1] ?? "";
  return [...elenco.matchAll(/'([a-z_]+)'/g)].map((m) => m[1] ?? "");
}

const ID = "11111111-2222-4333-8444-555555555555";

describe("schede delle impostazioni", () => {
  it("utenti e inviti solo per l'amministratore, il resto per tutti gli interni", () => {
    expect(schedeImpostazioni(true).map((s) => s.href)).toEqual([
      "/impostazioni/parametri",
      "/impostazioni/utenti",
      "/impostazioni/token",
      "/impostazioni/registro",
      "/impostazioni/privacy",
      "/impostazioni/chiavi",
    ]);
    expect(schedeImpostazioni(false).map((s) => s.href)).not.toContain("/impostazioni/utenti");
    expect(schedeImpostazioni(false).map((s) => s.href)).not.toContain("/impostazioni/chiavi");
  });
});

describe("nomi del registro", () => {
  it("tabelle ed eventi noti hanno il loro nome, gli altri uno ricavato dalla chiave", () => {
    expect(nomeTabella("beni")).toBe("Immobili");
    expect(nomeTabella("tabella_nuova")).toBe("Tabella nuova");
    expect(nomeEvento("token_creato")).toBe("Token MCP creato");
    expect(nomeEvento("evento_nuovo")).toBe("Evento nuovo");
    expect(nomeEvento(null)).toBe("Evento");
  });

  it("ogni evento che il database accetta ha il suo nome, e quindi il suo filtro nel registro", () => {
    const eventi = eventiDelDatabase();
    expect(eventi.length).toBeGreaterThan(20);
    expect(eventi).toContain(EVENTO_RICHIESTA_DATI);
    expect(eventi.filter((evento) => !(evento in NOMI_EVENTI))).toEqual([]);
    expect(nomeEvento(EVENTO_RICHIESTA_DATI)).toBe("Richiesta dei propri dati");
  });

  it("che cosa è successo: l'evento per nome, le modifiche con azione e tabella", () => {
    expect(cosaESuccesso({ azione: "evento", evento: "esportazione_dati", tabella: "eventi" })).toBe("Esportazione di dati personali");
    expect(cosaESuccesso({ azione: "modifica", evento: null, tabella: "parametri" })).toBe("Modifica · Parametri");
  });

  it("le etichette dei dettagli più comuni sono in italiano chiaro", () => {
    expect(etichettaCampo("contatto_id")).toBe("Scheda in rubrica");
    expect(etichettaCampo("prezzo_base")).toBe("Prezzo base");
  });
});

describe("campi di una voce", () => {
  it("una modifica: i campi della voce con prima e dopo, senza le colonne tecniche", () => {
    const campi = campiDelRegistro({ zona: "Centro", aggiornato_il: "x" }, { zona: "Marina", aggiornato_il: "y", testo_ricerca: "z" });
    expect(campi).toEqual([{ campo: "zona", etichetta: "Zona", prima: "Centro", dopo: "Marina" }]);
  });

  it("un inserimento ha solo il dopo, una cancellazione solo il prima; un valore non oggetto non dà campi", () => {
    expect(campiDelRegistro(null, { nome: "***" })).toEqual([{ campo: "nome", etichetta: "Nome", prima: undefined, dopo: "***" }]);
    expect(campiDelRegistro({ titolo: "Prova" }, null)).toEqual([{ campo: "titolo", etichetta: "Titolo", prima: "Prova", dopo: undefined }]);
    expect(campiDelRegistro("testo", [1, 2])).toEqual([]);
  });
});

describe("valori leggibili", () => {
  it("mancante, nascosto, sì e no, numeri all'italiana, strutture impaginate", () => {
    expect(testoValore(null)).toBe(ASSENTE);
    expect(testoValore("")).toBe(ASSENTE);
    expect(testoValore(undefined)).toBe(ASSENTE);
    expect(testoValore("***")).toBe("nascosto (dato personale)");
    expect(testoValore(true)).toBe("sì");
    expect(testoValore(false)).toBe("no");
    expect(testoValore(0)).toBe("0");
    expect(testoValore(12345.5)).toBe("12.345,5");
    expect(testoValore({ a: 1 })).toBe('{\n  "a": 1\n}');
    expect(eStruttura({ a: 1 })).toBe(true);
    expect(eStruttura([1])).toBe(true);
    expect(eStruttura("x")).toBe(false);
  });
});

describe("collegamenti", () => {
  it("la scheda della riga toccata, se c'è", () => {
    expect(collegamentoRiga({ tipoRiga: "bene", rigaId: ID })).toBe(`/immobili/${ID}`);
    expect(collegamentoRiga({ tipoRiga: "contatto", rigaId: ID })).toBe(`/rubrica/${ID}`);
    expect(collegamentoRiga({ tipoRiga: null, rigaId: ID })).toBeNull();
  });

  it("i dettagli che sono chiavi di altre schede; la persona con accesso solo per l'amministratore", () => {
    expect(collegamentoDettaglio("contatto_id", ID, false)).toBe(`/rubrica/${ID}`);
    expect(collegamentoDettaglio("bene_id", ID, false)).toBe(`/immobili/${ID}`);
    expect(collegamentoDettaglio("utente", ID, true)).toBe(`/impostazioni/utenti/${ID}`);
    expect(collegamentoDettaglio("utente", ID, false)).toBeNull();
    expect(collegamentoDettaglio("contatto_id", "non un id", true)).toBeNull();
    expect(collegamentoDettaglio("nota", ID, true)).toBeNull();
  });
});

describe("istruzioni per collegare Claude", () => {
  it("indirizzo /api/mcp, intestazione Bearer, comando e configurazione con lo stesso token", () => {
    const istruzioni = istruzioniMcp("https://gestionale.esempio.test/", "rg_prova");
    expect(istruzioni.url).toBe("https://gestionale.esempio.test/api/mcp");
    expect(istruzioni.intestazione).toBe("Authorization: Bearer rg_prova");
    expect(istruzioni.comando).toContain("--transport http");
    expect(istruzioni.comando).toContain('"Authorization: Bearer rg_prova"');
    const configurazione = JSON.parse(istruzioni.configurazione) as { mcpServers: Record<string, { url: string; headers: Record<string, string> }> };
    expect(configurazione.mcpServers["ragoni-gestionale"]?.url).toBe(istruzioni.url);
    expect(configurazione.mcpServers["ragoni-gestionale"]?.headers.Authorization).toBe("Bearer rg_prova");
  });
});
