// Prova delle migrazioni su un Postgres in memoria (PGlite): nessun Docker, nessun
// account, nessun dato vero. Ricostruisce il minimo di Supabase che le migrazioni si
// aspettano (supabase/prove/supabase-minimo.sql: ruoli anon/authenticated/service_role,
// auth.uid(), auth.jwt(), schema storage), applica tutti i file di supabase/migrations e
// controlla permessi e vincoli delle tabelle del sito. Le tabelle del gestionale hanno le
// loro prove, più fitte, in gestionale/test/db (npm run prova:db dentro gestionale/).
//
// Uso: npm run db:prova
import { mkdtemp, readFile, readdir, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { PGlite } from "@electric-sql/pglite";
import { opzioniTlsSupabase } from "./db.mjs";

const CARTELLA = path.join(process.cwd(), "supabase", "migrations");
const db = new PGlite();

let falliti = 0;
function verifica(nome, condizione, dettaglio = "") {
  console.log(`${condizione ? "  ok      " : "  FALLITA "} ${nome}${condizione ? "" : `  ${dettaglio}`}`);
  if (!condizione) falliti += 1;
}

/**
 * Esegue `sql` con un ruolo e, se serve, con l'utente indicato; poi annulla tutto.
 * I claims sono quelli che mette il server del gestionale: la seconda verifica fatta (`aal2`),
 * senza la quale l'amministratore non conta (migrazione 0004), e il canale «web», senza il quale
 * il database non risponde a nessuna persona (0031). `aal` e `canale` (null = il token di
 * Supabase così com'è, come lo riceverebbe la Data API) permettono di provare il contrario.
 */
async function come(ruolo, utente, sql, parametri = [], aal = "aal2", canale = "web") {
  await db.exec("begin");
  try {
    const claims = utente
      ? JSON.stringify({ sub: utente, role: ruolo, aal, ...(canale ? { canale } : {}) })
      : JSON.stringify({ role: ruolo });
    await db.query("select set_config('request.jwt.claims', $1, true)", [claims]);
    await db.exec(`set local role ${ruolo}`);
    const esito = await db.query(sql, parametri);
    return { righe: esito.rows, toccate: esito.affectedRows ?? 0, errore: null };
  } catch (errore) {
    return { righe: [], toccate: 0, errore: String(errore.message ?? errore) };
  } finally {
    await db.exec("rollback");
  }
}

// --- Il minimo di Supabase ---
await db.exec(await readFile(path.join(process.cwd(), "supabase", "prove", "supabase-minimo.sql"), "utf8"));

// --- Le migrazioni, in ordine ---
const file = (await readdir(CARTELLA)).filter((nome) => nome.endsWith(".sql")).sort();
for (const nome of file) {
  try {
    await db.exec("begin");
    await db.exec(await readFile(path.join(CARTELLA, nome), "utf8"));
    await db.exec("commit");
    verifica(`migrazione ${nome}`, true);
  } catch (errore) {
    await db.exec("rollback").catch(() => {});
    verifica(`migrazione ${nome}`, false, String(errore.message ?? errore));
    process.exit(1);
  }
}

// --- Dati di prova ---
const ADMIN = "00000000-0000-4000-8000-000000000001";
const ESTRANEO = "00000000-0000-4000-8000-000000000002";
await db.exec(`
  insert into auth.users (id) values ('${ADMIN}'), ('${ESTRANEO}');
  insert into public.amministratori (id, nome) values ('${ADMIN}', 'Admin di prova');
  insert into public.richieste (tipo, nome, telefono) values ('richiamata', 'Persona di prova', '070 000000');
  insert into public.iscritti (email) values ('lista@esempio.it');
  insert into public.immobili (slug, pubblicato, titolo, contratto, citta, tipo, mq, sintesi)
    values ('pubblicato', true, 'Pubblicato', 'vendita', 'Cagliari', 'appartamento', 60, 'Prova'),
           ('bozza', false, 'Bozza', 'vendita', 'Cagliari', 'appartamento', 60, 'Prova');
  insert into public.immobili_foto (immobile_id, percorso)
    select id, slug || '/01.jpg' from public.immobili;
`);

let r;

// Il sito (chiave segreta): scrive come nel codice di src/lib/server/archivio.ts.
r = await come("service_role", null, "insert into public.richieste (tipo, nome, email, lingua, sospetta) values ('contatto', 'Dal sito', 'a@b.it', 'en', false) returning id");
verifica("il sito salva una richiesta", r.righe.length === 1, r.errore);
r = await come("service_role", null, "insert into public.iscritti (email, cerco) values ('lista@esempio.it', 'affitto') on conflict (email) do update set cerco = excluded.cerco, disiscritto_il = null returning cerco");
verifica("il sito aggiorna un iscritto che c'è già", r.righe[0]?.cerco === "affitto", r.errore);

// Chi visita il sito non legge e non scrive le richieste.
r = await come("anon", null, "select * from public.richieste");
verifica("anon non legge le richieste", r.errore !== null && /permission denied/.test(r.errore), JSON.stringify(r));
r = await come("anon", null, "insert into public.richieste (tipo, nome, telefono) values ('richiamata', 'x', '070 000000')");
verifica("anon non scrive le richieste", r.errore !== null && /permission denied/.test(r.errore), JSON.stringify(r));
r = await come("anon", null, "select * from public.iscritti");
verifica("anon non legge gli iscritti", r.errore !== null && /permission denied/.test(r.errore), JSON.stringify(r));

// Chi visita il sito legge solo gli immobili pubblicati, con le loro foto.
r = await come("anon", null, "select slug from public.immobili");
verifica("anon vede solo l'immobile pubblicato", r.righe.length === 1 && r.righe[0].slug === "pubblicato", JSON.stringify(r));
r = await come("anon", null, "select percorso from public.immobili_foto");
verifica("anon vede solo le foto dell'immobile pubblicato", r.righe.length === 1 && r.righe[0].percorso === "pubblicato/01.jpg", JSON.stringify(r));
r = await come("anon", null, "update public.immobili set titolo = 'x'");
verifica("anon non modifica gli immobili", r.errore !== null && /permission denied/.test(r.errore), JSON.stringify(r));

// Un utente che ha fatto il login ma non è admin: vede zero righe, non modifica nulla.
r = await come("authenticated", ESTRANEO, "select * from public.richieste");
verifica("utente non admin: nessuna richiesta", r.errore === null && r.righe.length === 0, JSON.stringify(r));
r = await come("authenticated", ESTRANEO, "update public.richieste set stato = 'chiusa'");
verifica("utente non admin: non modifica le richieste", r.errore === null && r.toccate === 0, JSON.stringify(r));
r = await come("authenticated", ESTRANEO, "select slug from public.immobili");
verifica("utente non admin: solo l'immobile pubblicato", r.righe.length === 1, JSON.stringify(r));
r = await come("authenticated", ESTRANEO, "insert into public.immobili (slug, titolo, contratto, citta, tipo, mq, sintesi) values ('abuso', 'x', 'vendita', 'x', 'box', 1, 'x')");
verifica("utente non admin: non crea immobili", r.errore !== null && /row-level security/.test(r.errore), JSON.stringify(r));

// L'admin legge tutto e cambia solo la lavorazione.
r = await come("authenticated", ADMIN, "select * from public.richieste");
verifica("admin legge le richieste", r.righe.length === 1, JSON.stringify(r));
r = await come("authenticated", ADMIN, "update public.richieste set stato = 'contattata', note = 'Richiamata' returning stato, aggiornato_il > creato_il as toccata");
verifica("admin cambia stato e note", r.righe[0]?.stato === "contattata", JSON.stringify(r));
r = await come("authenticated", ADMIN, "update public.richieste set nome = 'Altro nome'");
verifica("admin non riscrive i dati della persona", r.errore !== null && /permission denied/.test(r.errore), JSON.stringify(r));
r = await come("authenticated", ADMIN, "select * from public.richieste", [], "aal1");
verifica("admin senza la seconda verifica (MFA): nessuna richiesta", r.errore === null && r.righe.length === 0, JSON.stringify(r));
r = await come("authenticated", ADMIN, "select slug from public.immobili order by slug");
verifica("admin vede anche le bozze", r.righe.length === 2, JSON.stringify(r));
r = await come("authenticated", ADMIN, "update public.immobili set pubblicato = true where slug = 'bozza' returning slug");
verifica("admin pubblica un immobile", r.righe.length === 1, JSON.stringify(r));

// Con il token di Supabase usato direttamente (Data API, GraphQL), senza il server del gestionale:
// nemmeno l'amministratore legge o scrive, e nessuno scrive eventi nel registro (0031).
r = await come("authenticated", ADMIN, "select * from public.richieste", [], "aal2", null);
verifica("token senza canale: l'admin non legge le richieste", r.errore === null && r.righe.length === 0, JSON.stringify(r));
r = await come("authenticated", ADMIN, "update public.immobili set pubblicato = true where slug = 'bozza' returning slug", [], "aal2", null);
verifica("token senza canale: l'admin non pubblica immobili", r.errore === null && r.righe.length === 0, JSON.stringify(r));
r = await come("authenticated", ESTRANEO, "select public.registra_evento('accesso', null)", [], "aal2", null);
verifica("token senza canale: nessun evento finto nel registro", r.errore !== null && /server del gestionale/.test(r.errore), JSON.stringify(r));

// Vincoli sui dati.
r = await come("service_role", null, "insert into public.richieste (tipo, nome) values ('richiamata', 'Senza recapito')");
verifica("una richiesta senza telefono né email è rifiutata", r.errore !== null && /richieste_recapito/.test(r.errore), JSON.stringify(r));
r = await come("service_role", null, "insert into public.richieste (tipo, nome, telefono) values ('lista', 'x', '070')");
verifica("un tipo sconosciuto è rifiutato", r.errore !== null && /check constraint/.test(r.errore), JSON.stringify(r));
r = await come("service_role", null, "insert into public.iscritti (email) values ('Maiuscole@Esempio.it')");
verifica("un'email non in minuscolo è rifiutata", r.errore !== null && /check constraint/.test(r.errore), JSON.stringify(r));
r = await come("service_role", null, "insert into public.immobili (slug, titolo, contratto, citta, tipo, mq, sintesi) values ('Slug Sbagliato', 'x', 'vendita', 'x', 'box', 1, 'x')");
verifica("uno slug con spazi o maiuscole è rifiutato", r.errore !== null && /check constraint/.test(r.errore), JSON.stringify(r));

// Le colonne che il sito scrive (src/lib/server/richieste.ts e archivio.ts) esistono davvero.
const scritte = {
  richieste: ["tipo", "nome", "telefono", "email", "messaggio", "interesse", "immobile_slug", "indirizzo", "stato_immobile", "mq", "lingua", "pagina", "informativa_versione", "ip_impronta", "user_agent", "sospetta", "creato_il"],
  iscritti: ["email", "cerco", "lingua", "informativa_versione", "ip_impronta", "consenso_il", "disiscritto_il", "aggiornato_il"],
};
for (const [tabella, colonne] of Object.entries(scritte)) {
  r = await db.query("select column_name from information_schema.columns where table_schema = 'public' and table_name = $1", [tabella]);
  const presenti = new Set(r.rows.map((riga) => riga.column_name));
  const mancanti = colonne.filter((colonna) => !presenti.has(colonna));
  verifica(`le colonne scritte dal sito esistono in «${tabella}»`, mancanti.length === 0, mancanti.join(", "));
}

// Archivio delle foto.
r = await db.query("select public, file_size_limit from storage.buckets where id = 'foto'");
verifica("il bucket «foto» esiste ed è pubblico", r.rows[0]?.public === true, JSON.stringify(r.rows));

// Nessuna tabella di public senza RLS.
r = await db.query("select relname from pg_class c join pg_namespace n on n.oid = c.relnamespace where n.nspname = 'public' and c.relkind = 'r' and not c.relrowsecurity");
verifica("RLS attiva su tutte le tabelle di public", r.rows.length === 0, JSON.stringify(r.rows));

await db.close();

// La connessione di npm run db:migra verso il pooler di Supabase (scripts/db.mjs): verificata con il
// certificato della CA, altrimenti nessuna connessione (la password del database non parte). Senza
// rete: si guardano solo le opzioni TLS. Il certificato qui è finto.
const PEM_FINTO = "-----BEGIN CERTIFICATE-----\nY2VydGlmaWNhdG8gZmludG8=\n-----END CERTIFICATE-----\n";
const erroreDi = (variabili) => {
  try {
    opzioniTlsSupabase(variabili);
    return null;
  } catch (errore) {
    return String(errore.message ?? errore);
  }
};
verifica("db:migra senza certificato della CA: nessuna connessione", /certificato della CA/.test(erroreDi({}) ?? ""), String(erroreDi({})));
let tls = opzioniTlsSupabase({ DATABASE_CA_CERT: PEM_FINTO });
verifica("db:migra con DATABASE_CA_CERT: connessione verificata", tls.rejectUnauthorized === true && tls.ca === PEM_FINTO, JSON.stringify(tls));
const cartella = await mkdtemp(path.join(os.tmpdir(), "prova-ca-"));
try {
  await writeFile(path.join(cartella, "ca.crt"), PEM_FINTO);
  tls = opzioniTlsSupabase({ SUPABASE_CA_CERT_FILE: path.join(cartella, "ca.crt") });
  verifica("db:migra con SUPABASE_CA_CERT_FILE: connessione verificata", tls.rejectUnauthorized === true && tls.ca === PEM_FINTO, JSON.stringify(tls));
  const mancante = erroreDi({ SUPABASE_CA_CERT_FILE: path.join(cartella, "non-esiste.crt") });
  verifica("db:migra con un file del certificato che non c'è: si ferma", /non si legge/.test(mancante ?? ""), String(mancante));
} finally {
  await rm(cartella, { recursive: true, force: true });
}

console.log(falliti === 0 ? "\nTutto a posto." : `\n${falliti} prove fallite.`);
process.exit(falliti === 0 ? 0 : 1);
