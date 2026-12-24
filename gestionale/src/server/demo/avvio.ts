// Avvio della modalità dimostrativa: un PGlite in gestionale/.demo/db con tutte le migrazioni
// vere, le persone finte (una per ruolo) e i dati inventati delle tre operazioni di esempio.
// Si prepara una volta sola; per ripartire da zero basta cancellare la cartella .demo.
//
// Lo schema `demo` esiste solo qui: tiene password e codici a tempo dell'accesso finto, che
// in produzione sono di Supabase Auth. Lo legge solo il ruolo di servizio.
import { mkdir } from "node:fs/promises";
import path from "node:path";
import type { PGlite } from "@electric-sql/pglite";
import { databasePglite, preparaPglite } from "../db/pglite";
import type { Database } from "../db/tipi";
import { impronta } from "./password";
import { ELENCO_UTENTI_DEMO, PASSWORD_DEMO } from "./utenti";
import { archivioLocaleDemo } from "../archivio";
import { fileDemo, seminaDati } from "./dati";

const SCHEMA_DEMO = `
  create schema demo;
  revoke all on schema demo from public;
  grant usage on schema demo to service_role;

  create table demo.credenziali (
    utente_id uuid primary key references auth.users (id) on delete cascade,
    password text,
    totp_segreto text,
    totp_in_attesa text,
    -- L'ultimo passo di 30 secondi usato: un codice non vale due volte.
    ultimo_passo bigint not null default 0
  );

  create table demo.sessioni (
    id uuid primary key default gen_random_uuid(),
    utente_id uuid not null references auth.users (id) on delete cascade,
    aal text not null default 'aal1' check (aal in ('aal1', 'aal2')),
    -- Nata scrivendo la password (true) o da un link d'invito o di recupero (false): come il
    -- metodo «password» nel claim amr di Supabase.
    con_password boolean not null default false,
    creata_il timestamptz not null default now(),
    scade_il timestamptz not null,
    revocata_il timestamptz
  );

  grant select, insert, update, delete on all tables in schema demo to service_role;
  -- Come l'API di amministrazione di Supabase: inviti e cancellazioni creano e tolgono utenti.
  grant select, insert, update, delete on auth.users to service_role;
`;

function testo(valore: string | null | undefined): string {
  return valore == null ? "null" : `'${valore.replaceAll("'", "''")}'`;
}

async function seminaUtenti(pg: PGlite): Promise<void> {
  const righe = await Promise.all(
    ELENCO_UTENTI_DEMO.map(async (u) => ({ ...u, password: await impronta(PASSWORD_DEMO) })),
  );
  const valori = (fn: (u: (typeof righe)[number]) => string) => righe.map(fn).join(",\n");
  await pg.exec(`
    insert into auth.users (id, email) values
    ${valori((u) => `(${testo(u.id)}, ${testo(u.email)})`)};

    insert into public.contatti (id, tipo, nome, categorie, email) values
    ${valori(
      (u) =>
        `(${testo(u.contattoId)}, ${testo(u.contatto?.tipo ?? "persona")}, ${testo(u.contatto?.nome ?? u.nome)}, ` +
        `array[${u.categorie.map(testo).join(", ")}]::text[], ${testo(u.email)})`,
    )};

    insert into public.profili (id, nome, email, ruolo, lingua, contatto_id) values
    ${valori((u) => `(${testo(u.id)}, ${testo(u.nome)}, ${testo(u.email)}, ${testo(u.ruolo)}, ${testo(u.lingua)}, ${testo(u.contattoId)})`)};

    insert into demo.credenziali (utente_id, password, totp_segreto) values
    ${valori((u) => `(${testo(u.id)}, ${testo(u.password)}, ${testo(u.totp)})`)};
  `);
}

/**
 * Quello che lo schema demo ha avuto dopo la sua prima versione, per i database dimostrativi già
 * creati (le migrazioni vere si aggiornano da sole, questo schema no). Le sessioni aperte prima
 * restano «non dalla password»: chi era dentro rientra.
 */
const AGGIORNAMENTI_DEMO = `
  alter table demo.sessioni add column if not exists con_password boolean not null default false;
`;

/** Prepara lo schema demo, le persone e i dati, se il database è nuovo; se c'è già, lo aggiorna. */
export async function preparaDemo(pg: PGlite): Promise<void> {
  const gia = await pg.query<{ esiste: boolean }>("select to_regclass('demo.credenziali') is not null as esiste");
  if (gia.rows[0]?.esiste) {
    await pg.exec(AGGIORNAMENTI_DEMO);
    return;
  }
  await pg.exec("begin");
  try {
    await pg.exec(SCHEMA_DEMO);
    await seminaUtenti(pg);
    await seminaDati(pg);
    await pg.exec("commit");
  } catch (errore) {
    await pg.exec("rollback").catch(() => {});
    throw errore;
  }
}

export function cartellaDemo(): string {
  return process.env.GESTIONALE_DEMO_CARTELLA ?? path.resolve(process.cwd(), ".demo");
}

/**
 * I file dei documenti finti (PDF e foto) nell'archivio locale, .demo/archivio: le schede dei
 * documenti ci sono già nel database, senza i file le foto del diario non si vedono e i PDF non
 * si aprono. Scrive solo quelli che mancano: un file dell'archivio non si sovrascrive mai.
 */
export async function seminaFileDemo(): Promise<void> {
  for (const file of await fileDemo()) {
    try {
      await archivioLocaleDemo.salva(file.percorso, file.contenuto);
    } catch (errore) {
      if ((errore as NodeJS.ErrnoException).code !== "EEXIST") throw errore;
    }
  }
}

export async function avviaDatabaseDemo(): Promise<Database> {
  const cartella = path.join(cartellaDemo(), "db");
  await mkdir(cartella, { recursive: true });
  const pg = await preparaPglite({ cartellaDati: cartella });
  await preparaDemo(pg);
  await seminaFileDemo();
  return databasePglite(pg);
}
