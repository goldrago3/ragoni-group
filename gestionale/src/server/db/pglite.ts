// Lo stesso database, in memoria o in una cartella locale, con PGlite: serve alle prove e
// alla modalità dimostrativa. Si applicano l'emulazione minima di Supabase
// (supabase/prove/supabase-minimo.sql) e tutte le migrazioni, nello stesso ordine di
// produzione: le policy provate sono esattamente quelle vere.
import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import type { PGlite, Transaction as TransazionePglite } from "@electric-sql/pglite";
import { compila, type Frammento } from "./sql";
import { claimsDi, ruoloDi, type Database, type Riga, type Transazione } from "./tipi";
import { rilancia } from "./errori";

/** La cartella `supabase` del repository (le migrazioni sono condivise con il sito). */
export function cartellaSupabase(): string {
  return process.env.SUPABASE_CARTELLA ?? path.resolve(process.cwd(), "..", "supabase");
}

function transazione(tx: TransazionePglite): Transazione {
  const esegui = (query: Frammento) => {
    const { testo, valori } = compila(query);
    return tx.query(testo, valori);
  };
  return {
    async righe<T extends Riga>(query: Frammento) {
      return (await esegui(query)).rows as T[];
    },
    async una<T extends Riga>(query: Frammento) {
      return ((await esegui(query)).rows[0] as T | undefined) ?? null;
    },
    async esegui(query: Frammento) {
      return (await esegui(query)).affectedRows ?? 0;
    },
  };
}

export function databasePglite(pg: PGlite): Database {
  return {
    async come(identita, lavoro) {
      try {
        // PGlite esegue una transazione alla volta: le altre aspettano il loro turno.
        return await pg.transaction(async (tx) => {
          await tx.query("select set_config('request.jwt.claims', $1, true)", [JSON.stringify(claimsDi(identita))]);
          await tx.exec(`set local role ${ruoloDi(identita)}`);
          return lavoro(transazione(tx));
        });
      } catch (errore) {
        return rilancia(errore);
      }
    },
    async chiudi() {
      await pg.close();
    },
  };
}

export interface OpzioniPreparazione {
  /** Cartella dove PGlite tiene i dati; senza, il database vive solo in memoria. */
  cartellaDati?: string;
  /** Applica solo le migrazioni fino a questa (compresa), per esempio "0006". */
  fino?: string;
}

/** Crea un PGlite con l'emulazione di Supabase e le migrazioni applicate (solo se è nuovo). */
export async function preparaPglite(opzioni: OpzioniPreparazione = {}): Promise<PGlite> {
  const { PGlite } = await import("@electric-sql/pglite");
  const pg = opzioni.cartellaDati ? new PGlite(opzioni.cartellaDati) : new PGlite();
  await pg.waitReady;

  const gia = await pg.query<{ esiste: boolean }>(
    "select to_regclass('public._migrazioni') is not null as esiste",
  );
  const cartella = cartellaSupabase();
  if (!gia.rows[0]?.esiste) {
    await pg.exec(await readFile(path.join(cartella, "prove", "supabase-minimo.sql"), "utf8"));
    await pg.exec(`
      create table public._migrazioni (nome text primary key, applicata_il timestamptz not null default now());
      alter table public._migrazioni enable row level security;
      revoke all on public._migrazioni from anon, authenticated;
    `);
  }

  const applicate = new Set(
    (await pg.query<{ nome: string }>("select nome from public._migrazioni")).rows.map((r) => r.nome),
  );
  const file = (await readdir(path.join(cartella, "migrations")))
    .filter((nome) => nome.endsWith(".sql"))
    .sort()
    .filter((nome) => !opzioni.fino || nome.slice(0, 4) <= opzioni.fino);

  for (const nome of file) {
    if (applicate.has(nome)) continue;
    const testo = await readFile(path.join(cartella, "migrations", nome), "utf8");
    try {
      await pg.exec("begin");
      await pg.exec(testo);
      await pg.query("insert into public._migrazioni (nome) values ($1)", [nome]);
      await pg.exec("commit");
    } catch (errore) {
      await pg.exec("rollback").catch(() => {});
      const messaggio = errore instanceof Error ? errore.message : String(errore);
      throw new Error(`Migrazione ${nome} non applicata: ${messaggio}`);
    }
  }
  return pg;
}
