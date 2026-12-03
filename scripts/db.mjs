// Connessione diretta al database per gli script (migrazioni). Mai dal sito, mai dal browser.
//
// Due modi:
// - Supabase: pooler in modalità sessione, raggiungibile in IPv4, con la password del
//   database letta da .env.local (SUPABASE_DB_PASSWORD);
// - un Postgres qualsiasi: DATABASE_URL (utile per provare le migrazioni in locale).
import pg from "pg";

const REGIONE = process.env.SUPABASE_REGIONE || "eu-central-1";

/** Il riferimento del progetto, ricavato da SUPABASE_URL. */
export function riferimentoProgetto() {
  const url = process.env.SUPABASE_URL ?? process.env.NEXT_PUBLIC_SUPABASE_URL ?? "";
  const riferimento = /^https:\/\/([a-z0-9]{20})\.supabase\.co\/?$/.exec(url)?.[1];
  if (!riferimento) {
    throw new Error("SUPABASE_URL non è l'indirizzo di un progetto Supabase.");
  }
  return riferimento;
}

/** Le ultime quattro lettere del progetto: abbastanza per riconoscerlo, non per usarlo. */
export function codaProgetto() {
  if (process.env.DATABASE_URL) return "locale (DATABASE_URL)";
  return `…${riferimentoProgetto().slice(-4)}`;
}

/** Apre una connessione. Il pooler di Supabase ha due nomi possibili: si provano entrambi. */
export async function connetti() {
  if (process.env.DATABASE_URL) {
    const client = new pg.Client({ connectionString: process.env.DATABASE_URL, connectionTimeoutMillis: 15_000 });
    await client.connect();
    return client;
  }

  const password = process.env.SUPABASE_DB_PASSWORD;
  if (!password) throw new Error("Manca SUPABASE_DB_PASSWORD in .env.local.");
  const riferimento = riferimentoProgetto();

  let ultimoErrore = null;
  for (const prefisso of ["aws-1", "aws-0"]) {
    const client = new pg.Client({
      host: `${prefisso}-${REGIONE}.pooler.supabase.com`,
      port: 5432,
      user: `postgres.${riferimento}`,
      password,
      database: "postgres",
      ssl: { rejectUnauthorized: false },
      connectionTimeoutMillis: 15_000,
    });
    try {
      await client.connect();
      return client;
    } catch (errore) {
      ultimoErrore = errore;
      await client.end().catch(() => {});
    }
  }
  // Solo il codice dell'errore: il messaggio può contenere dettagli della connessione.
  throw new Error(`Connessione al database non riuscita (${ultimoErrore?.code ?? "sconosciuto"}).`);
}
