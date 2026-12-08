// Il controllo di salute per il monitoraggio: risponde «ok» se il database risponde. Non dice
// niente su versioni, configurazione o dati.
import { db, sql } from "@/server/db";

export const dynamic = "force-dynamic";

export async function GET(): Promise<Response> {
  try {
    const database = await db();
    await database.come({ tipo: "servizio", motivo: "controllo di salute" }, (tx) => tx.una(sql`select 1 as ok`));
    return Response.json({ stato: "ok" }, { headers: { "cache-control": "no-store" } });
  } catch {
    return Response.json({ stato: "non_disponibile" }, { status: 503, headers: { "cache-control": "no-store" } });
  }
}
