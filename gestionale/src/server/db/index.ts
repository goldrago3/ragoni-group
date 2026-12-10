// Il database del gestionale, uno per processo: Postgres di Supabase in produzione, PGlite in
// una cartella locale in modalità dimostrativa. Si tiene su globalThis perché in sviluppo
// Next ricarica i moduli a ogni modifica e un pool (o un PGlite) nuovo a ogni ricarica
// esaurirebbe le connessioni.
import "server-only";
import { ambiente, modalitaDemo, richiesta } from "../ambiente";
import type { Database, Identita, Transazione } from "./tipi";

export { sql } from "./sql";
export type { Frammento } from "./sql";
export type { Database, Identita, IdentitaServizio, IdentitaUtente, Riga, Transazione } from "./tipi";
export { ErroreDati } from "./errori";

const CHIAVE = Symbol.for("ragoni.gestionale.database");
type ConDatabase = typeof globalThis & { [CHIAVE]?: Promise<Database> };

async function crea(): Promise<Database> {
  if (modalitaDemo()) {
    const { avviaDatabaseDemo } = await import("../demo/avvio");
    return avviaDatabaseDemo();
  }
  const { databasePostgres } = await import("./postgres");
  const a = ambiente();
  return databasePostgres({
    url: richiesta("DATABASE_URL"),
    certificatoCa: a.DATABASE_CA_CERT,
    produzione: a.NODE_ENV === "production",
  });
}

export function db(): Promise<Database> {
  const globale = globalThis as ConDatabase;
  globale[CHIAVE] ??= crea().catch((errore: unknown) => {
    // Un avvio fallito (database irraggiungibile) non resta in memoria: si riprova alla prossima richiesta.
    delete globale[CHIAVE];
    throw errore;
  });
  return globale[CHIAVE];
}

/** Scorciatoia: esegue `lavoro` in una transazione con l'identità indicata. */
export async function come<T>(identita: Identita, lavoro: (tx: Transazione) => Promise<T>): Promise<T> {
  return (await db()).come(identita, lavoro);
}

/** Il ruolo di servizio, sempre con il motivo: solo per ciò che non appartiene a un utente. */
export function servizio(motivo: string): Identita {
  return { tipo: "servizio", motivo };
}
