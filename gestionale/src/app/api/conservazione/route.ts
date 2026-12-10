// La pulizia di conservazione, una volta al giorno: la chiama Vercel (vercel.json, «crons») con
// il segreto CRON_SECRET. Toglie le richieste dal sito chiuse e scadute, le iscrizioni disdette,
// i tentativi di accesso e i contatori vecchi, secondo i tempi del parametro «conservazione».
// Il lavoro lo fa applica_conservazione() del database (0010) con il ruolo di servizio; l'esito
// resta nel registro. Senza il segreto giusto risponde come un indirizzo che non esiste.
import { chiamataDelCron } from "@/server/cron";
import { db, servizio, sql } from "@/server/db";

export const dynamic = "force-dynamic";

const SENZA_CACHE = { "cache-control": "no-store" };

export async function GET(richiesta: Request): Promise<Response> {
  if (!chiamataDelCron(richiesta.headers.get("authorization"), process.env.CRON_SECRET)) {
    return new Response("Non trovato.", { status: 404, headers: { ...SENZA_CACHE, "content-type": "text/plain; charset=utf-8" } });
  }
  try {
    const database = await db();
    const riga = await database.come(servizio("pulizia di conservazione pianificata"), (tx) =>
      tx.una<{ esito: Record<string, unknown> }>(sql`select public.applica_conservazione() as esito`),
    );
    return Response.json({ stato: "fatto", esito: riga?.esito ?? {} }, { headers: SENZA_CACHE });
  } catch {
    return Response.json({ stato: "non_riuscito" }, { status: 500, headers: SENZA_CACHE });
  }
}
