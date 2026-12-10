// Connessione diretta al database per gli script (migrazioni). Mai dal sito, mai dal browser.
//
// Due modi:
// - Supabase: pooler in modalità sessione, raggiungibile in IPv4, con la password del
//   database letta da .env.local (SUPABASE_DB_PASSWORD) e il certificato della CA di Supabase
//   (SUPABASE_CA_CERT_FILE o DATABASE_CA_CERT): connessione TLS verificata;
// - un Postgres qualsiasi: DATABASE_URL (utile per provare le migrazioni in locale).
import { readFileSync } from "node:fs";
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

/**
 * Le opzioni TLS verso il pooler di Supabase: con il certificato della CA del progetto (pannello di
 * Supabase, Database › SSL Configuration › Download certificate) e verifica obbligatoria, come il
 * gestionale in produzione (opzioniTls in gestionale/src/server/db/postgres.ts). Senza certificato
 * lo script si ferma: la password del database non parte verso un server che non si è fatto
 * riconoscere (con rejectUnauthorized: false chiunque in mezzo alla rete l'avrebbe letta).
 * Il certificato si indica con SUPABASE_CA_CERT_FILE (il percorso del file scaricato, comodo in
 * .env.local) oppure con DATABASE_CA_CERT (il testo PEM, lo stesso del gestionale).
 */
export function opzioniTlsSupabase(variabili = process.env) {
  let pem = variabili.DATABASE_CA_CERT ?? "";
  if (variabili.SUPABASE_CA_CERT_FILE) {
    try {
      pem = readFileSync(variabili.SUPABASE_CA_CERT_FILE, "utf8");
    } catch {
      throw new Error("SUPABASE_CA_CERT_FILE non si legge: controlla il percorso del certificato.");
    }
  }
  if (!pem.includes("BEGIN CERTIFICATE")) {
    throw new Error(
      "Manca il certificato della CA di Supabase: scaricalo da Database › SSL Configuration e scrivi il percorso in SUPABASE_CA_CERT_FILE (.env.local).",
    );
  }
  return { ca: pem, rejectUnauthorized: true };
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
  const ssl = opzioniTlsSupabase();

  let ultimoErrore = null;
  for (const prefisso of ["aws-1", "aws-0"]) {
    const client = new pg.Client({
      host: `${prefisso}-${REGIONE}.pooler.supabase.com`,
      port: 5432,
      user: `postgres.${riferimento}`,
      password,
      database: "postgres",
      ssl,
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
