// La richiesta HTTP al server MCP, dall'intestazione al JSON di risposta. Sta qui e non nella
// rotta di Next perché così si prova con un database qualsiasi (PGlite nelle prove).
import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js";
import type { Database } from "@/server/db/tipi";
import { creaServerMcp } from "./server";
import { autentica } from "./token";

// Le richieste MCP sono piccole: un tetto basso limita gli abusi.
const DIMENSIONE_MASSIMA = 256 * 1024;

export function rifiutoMcp(stato: 401 | 405 | 429, messaggio: string): Response {
  const intestazioni: Record<string, string> = { "content-type": "application/json", "cache-control": "no-store" };
  if (stato === 401) intestazioni["www-authenticate"] = 'Bearer realm="gestionale-ragoni-group"';
  if (stato === 429) intestazioni["retry-after"] = "60";
  return new Response(JSON.stringify({ jsonrpc: "2.0", error: { code: -32001, message: messaggio }, id: null }), {
    status: stato,
    headers: intestazioni,
  });
}

/** Autentica il token, apre un server MCP nuovo per questa sola richiesta e lo chiude alla fine. */
export async function rispondiMcp(database: Database, richiesta: Request): Promise<Response> {
  const esito = await autentica(database, richiesta.headers.get("authorization"));
  if (!esito.ok) return rifiutoMcp(esito.stato, esito.messaggio);

  const server = creaServerMcp(database, esito.contesto);
  const trasporto = new WebStandardStreamableHTTPServerTransport({
    sessionIdGenerator: undefined,
    enableJsonResponse: true,
    maxRequestBodySize: DIMENSIONE_MASSIMA,
  });
  await server.connect(trasporto);
  try {
    const risposta = await trasporto.handleRequest(richiesta);
    risposta.headers.set("cache-control", "no-store");
    return risposta;
  } finally {
    await server.close().catch(() => {});
  }
}
