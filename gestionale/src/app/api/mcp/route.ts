// L'indirizzo del server MCP: https://app.ragonigroup.com/api/mcp, con il token personale
// nell'intestazione «Authorization: Bearer rg_…». Senza sessione e senza cookie: ogni richiesta
// porta il token e apre un server nuovo (mcp/http.ts).
import { rifiutoMcp, rispondiMcp } from "../../../../mcp/http";
import { db } from "@/server/db";

export const dynamic = "force-dynamic";

export async function POST(richiesta: Request): Promise<Response> {
  return rispondiMcp(await db(), richiesta);
}

// Senza sessioni non ci sono flussi da riaprire né sessioni da chiudere.
export async function GET(): Promise<Response> {
  return rifiutoMcp(405, "Usa POST: il server non tiene sessioni.");
}

export async function DELETE(): Promise<Response> {
  return rifiutoMcp(405, "Usa POST: il server non tiene sessioni.");
}
