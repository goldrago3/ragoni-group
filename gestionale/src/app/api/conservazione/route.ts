// La pulizia di conservazione, una volta al giorno: la chiama Vercel (vercel.json, «crons») con
// il segreto CRON_SECRET. Toglie le richieste dal sito chiuse e scadute, le iscrizioni disdette,
// i tentativi di accesso e i contatori vecchi, secondo i tempi del parametro «conservazione».
// Il lavoro lo fa applica_conservazione() del database (0010) con il ruolo di servizio; l'esito
// resta nel registro. Poi toglie dall'archivio i file mandati con il link firmato e mai
// confermati (togliFileMaiConfermati, 0035): a parte, così un archivio che non risponde non fa
// fallire il resto, e quelli rimasti si tolgono la notte dopo; resta una riga nei log, perché
// l'esito lo legge solo il cron.
// Senza il segreto giusto risponde come un indirizzo che non esiste.
import { chiamataDelCron } from "@/server/cron";
import { db, servizio, sql } from "@/server/db";
import { togliFileMaiConfermati } from "@/server/documenti";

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
    const file = await togliFileMaiConfermati().catch((errore: unknown) => {
      // Senza questa riga un archivio che non risponde per giorni non lo vedrebbe nessuno. Solo il
      // nome dell'errore: il messaggio può portare i percorsi, cioè i nomi dei file (dati personali).
      console.error("[conservazione] file mai confermati non tolti:", errore instanceof Error ? errore.name : typeof errore);
      return "non_riuscito" as const;
    });
    return Response.json({ stato: "fatto", esito: { ...(riga?.esito ?? {}), fileMaiConfermati: file } }, { headers: SENZA_CACHE });
  } catch {
    return Response.json({ stato: "non_riuscito" }, { status: 500, headers: SENZA_CACHE });
  }
}
