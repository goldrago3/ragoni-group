// Il database vero: Postgres di Supabase, raggiunto dal server con DATABASE_URL (il pooler
// in modalità transazione, porta 6543). Il ruolo di connessione non legge nulla da solo:
// ogni transazione prende il ruolo `authenticated` (con i claims dell'utente) o
// `service_role`, quindi valgono le policy RLS. Vedi DECISIONI.md, D-003.
import pg from "pg";
import { compila, type Frammento } from "./sql";
import { claimsDi, ruoloDi, type Database, type Identita, type Riga, type Transazione } from "./tipi";
import { ErroreDati, rilancia } from "./errori";

export interface OpzioniPostgres {
  url: string;
  /** Certificato della CA di Supabase (PEM): con questo la connessione TLS è verificata. */
  certificatoCa?: string;
  massimoConnessioni?: number;
  /** In produzione la connessione si verifica sempre (opzioniTls). Di default: NODE_ENV=production. */
  produzione?: boolean;
}

/**
 * I parametri dell'indirizzo con cui node-postgres decide il TLS. Valgono più delle opzioni
 * scritte qui (li copia sopra la configurazione): un «sslmode=no-verify» o «ssl=0» in
 * DATABASE_URL toglierebbe la verifica o la cifratura, un «sslmode=require» il nostro certificato.
 */
const PARAMETRI_TLS = ["ssl", "sslmode", "sslcert", "sslkey", "sslrootcert", "sslnegotiation", "uselibpqcompat"];

/**
 * Le opzioni TLS della connessione (ASVS V12.3.2, V12.3.4). In produzione: solo con il
 * certificato della CA di Supabase e verifica obbligatoria, e DATABASE_URL non può cambiarle;
 * altrimenti il server non si collega. In sviluppo, senza certificato, la connessione resta
 * cifrata ma non verificata (Supabase locale o un progetto di prova).
 */
export function opzioniTls(url: string, certificatoCa: string | undefined, produzione: boolean): pg.PoolConfig["ssl"] {
  if (!produzione) return certificatoCa ? { ca: certificatoCa, rejectUnauthorized: true } : { rejectUnauthorized: false };
  if (!certificatoCa?.includes("BEGIN CERTIFICATE")) {
    throw new Error("In produzione serve DATABASE_CA_CERT: la connessione al database va verificata.");
  }
  let parametri: URLSearchParams;
  try {
    // Come node-postgres (pg-connection-string): i parametri sono quelli della query dell'indirizzo.
    parametri = new URL(url, "postgres://base").searchParams;
  } catch {
    throw new Error("DATABASE_URL non è un indirizzo valido.");
  }
  const vietati = PARAMETRI_TLS.filter((nome) => parametri.has(nome));
  if (vietati.length > 0) {
    // Solo i nomi dei parametri: l'indirizzo contiene la password.
    throw new Error(`In produzione DATABASE_URL non deve avere ${vietati.join(", ")}: il TLS lo decide il gestionale.`);
  }
  return { ca: certificatoCa, rejectUnauthorized: true };
}

function transazione(client: pg.PoolClient): Transazione {
  const esegui = async (query: Frammento) => {
    const { testo, valori } = compila(query);
    return client.query(testo, valori);
  };
  return {
    async righe<T extends Riga>(query: Frammento) {
      return (await esegui(query)).rows as T[];
    },
    async una<T extends Riga>(query: Frammento) {
      return ((await esegui(query)).rows[0] as T | undefined) ?? null;
    },
    async esegui(query: Frammento) {
      return (await esegui(query)).rowCount ?? 0;
    },
  };
}

export function databasePostgres(opzioni: OpzioniPostgres): Database {
  const pool = new pg.Pool({
    connectionString: opzioni.url,
    max: opzioni.massimoConnessioni ?? 4,
    idleTimeoutMillis: 10_000,
    connectionTimeoutMillis: 10_000,
    ssl: opzioniTls(opzioni.url, opzioni.certificatoCa, opzioni.produzione ?? process.env.NODE_ENV === "production"),
  });
  // Un errore su una connessione inattiva non deve far cadere il server.
  pool.on("error", (errore) => console.error("[db] connessione persa:", errore.message));

  return {
    async come(identita: Identita, lavoro) {
      let client: pg.PoolClient;
      try {
        client = await pool.connect();
      } catch (errore) {
        console.error("[db] connessione non riuscita:", errore instanceof Error ? errore.message : "errore");
        throw new ErroreDati("non_disponibile");
      }
      try {
        await client.query("begin");
        // I claims e il ruolo valgono solo dentro questa transazione (set local): la
        // connessione torna al pool pulita. Il testo delle query è sempre nostro (sql.ts):
        // nessun valore dell'utente può cambiare ruolo o claims.
        await client.query("select set_config('request.jwt.claims', $1, true)", [JSON.stringify(claimsDi(identita))]);
        await client.query(`set local role ${ruoloDi(identita)}`);
        const esito = await lavoro(transazione(client));
        await client.query("commit");
        return esito;
      } catch (errore) {
        await client.query("rollback").catch(() => {});
        return rilancia(errore);
      } finally {
        client.release();
      }
    },
    async chiudi() {
      await pool.end();
    },
  };
}
