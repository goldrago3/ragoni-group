// Il giro completo come lo fa un client MCP: richieste JSON-RPC in POST, con il token
// nell'intestazione, fino al JSON di risposta.
import type { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { UTENTI, creaDatabaseDiProva } from "../test/db/aiuto";
import { databasePglite } from "@/server/db/pglite";
import type { Database } from "@/server/db/tipi";
import { rispondiMcp } from "./http";
import { nuovoToken } from "./token";

/** Quel che serve alle prove di una risposta JSON-RPC del server. */
interface CorpoJsonRpc {
  result: {
    serverInfo: { name: string };
    instructions: string;
    tools: { name: string; inputSchema: { type: string; properties?: Record<string, unknown> } }[];
    isError?: boolean;
    content: { type: string; text: string }[];
  };
  error: { message: string };
}

let pg: PGlite;
let database: Database;
let tokenAdmin = "";
let tokenLettura = "";
let progressivo = 0;

async function token(utente: string, permesso: "lettura" | "scrittura"): Promise<string> {
  const nuovo = nuovoToken();
  await pg.query(
    `insert into public.token_mcp (utente_id, nome, impronta, inizio, permesso, scade_il) values ($1, $2, $3, $4, $5, now() + interval '30 days')`,
    [utente, `Prova ${permesso}`, nuovo.impronta, nuovo.inizio, permesso],
  );
  return nuovo.token;
}

async function invia(valore: string | null, metodo: string, parametri: Record<string, unknown> = {}) {
  const intestazioni: Record<string, string> = {
    "content-type": "application/json",
    accept: "application/json, text/event-stream",
    "mcp-protocol-version": "2025-06-18",
  };
  if (valore) intestazioni.authorization = `Bearer ${valore}`;
  const risposta = await rispondiMcp(
    database,
    new Request("https://app.esempio.test/api/mcp", {
      method: "POST",
      headers: intestazioni,
      body: JSON.stringify({ jsonrpc: "2.0", id: ++progressivo, method: metodo, params: parametri }),
    }),
  );
  return { stato: risposta.status, intestazioni: risposta.headers, corpo: (await risposta.json()) as CorpoJsonRpc };
}

beforeAll(async () => {
  pg = await creaDatabaseDiProva();
  database = databasePglite(pg);
  tokenAdmin = await token(UTENTI.admin, "scrittura");
  tokenLettura = await token(UTENTI.socio, "lettura");
}, 60_000);

afterAll(async () => {
  await pg?.close();
});

describe("server MCP via HTTP", () => {
  it("senza token risponde 401 con l'intestazione WWW-Authenticate", async () => {
    const { stato, intestazioni, corpo } = await invia(null, "tools/list");
    expect(stato).toBe(401);
    expect(intestazioni.get("www-authenticate")).toContain("Bearer");
    expect(corpo.error.message).toBe("Token mancante, scaduto o revocato.");
  });

  it("si inizializza e si presenta con le istruzioni", async () => {
    const { stato, corpo } = await invia(tokenAdmin, "initialize", {
      protocolVersion: "2025-06-18",
      capabilities: {},
      clientInfo: { name: "prova", version: "1.0.0" },
    });
    expect(stato).toBe(200);
    expect(corpo.result.serverInfo.name).toBe("ragoni-gestionale");
    expect(corpo.result.instructions).toContain("Note mie");
  });

  it("elenca gli strumenti con schemi JSON validi, diversi per lettura e scrittura", async () => {
    const tutti = await invia(tokenAdmin, "tools/list");
    expect(tutti.stato).toBe(200);
    const strumenti = tutti.corpo.result.tools;
    expect(strumenti.map((s) => s.name).sort()).toEqual(
      [
        "aggiorna_immobile",
        "aggiungi_annuncio",
        "aggiungi_nota_ai",
        "archivia_immobile",
        "calcola_max_veloce",
        "calcola_roi",
        "cerca_immobile",
        "registra_movimento",
        "scadenze_settimana",
        "scheda_immobile",
      ].sort(),
    );
    for (const s of strumenti) {
      expect(s.inputSchema.type).toBe("object");
      expect(Object.keys(s.inputSchema.properties ?? {})).not.toContain("noteMie");
    }
    const archivia = strumenti.find((s) => s.name === "archivia_immobile");
    expect(JSON.stringify(archivia?.inputSchema)).toContain("prezzo_numeri");

    const lettura = await invia(tokenLettura, "tools/list");
    expect(lettura.corpo.result.tools.map((s) => s.name)).not.toContain("registra_movimento");
  });

  it("chiama uno strumento e restituisce il risultato come testo JSON", async () => {
    const { stato, corpo } = await invia(tokenLettura, "tools/call", { name: "cerca_immobile", arguments: { testo: "via delle prove" } });
    expect(stato).toBe(200);
    expect(corpo.result.isError).toBeFalsy();
    const dati = JSON.parse(corpo.result.content[0]?.text ?? "{}") as { risultati: { nome: string }[] };
    expect(dati.risultati[0]?.nome).toBe("Città Esempio - Via delle Prove 1 (Centro)");
  });

  it("valida gli argomenti: un codice malformato è rifiutato prima di toccare il database", async () => {
    const { corpo } = await invia(tokenAdmin, "tools/call", { name: "scheda_immobile", arguments: { codice: "'; drop table beni; --" } });
    expect(corpo.result?.isError ?? Boolean(corpo.error)).toBe(true);
  });

  it("un token di sola lettura non può chiamare uno strumento che scrive", async () => {
    const { corpo } = await invia(tokenLettura, "tools/call", {
      name: "registra_movimento",
      arguments: { salvadanaio: "Socio Esempio", tipo: "versamento", importo: 10, descrizione: "Prova" },
    });
    expect(corpo.result?.isError ?? Boolean(corpo.error)).toBe(true);
    const movimenti = await pg.query(`select 1 from public.movimenti where descrizione = 'Prova'`);
    expect(movimenti.rows).toHaveLength(0);
  });
});
