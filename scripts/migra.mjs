// Applica al database le migrazioni di supabase/migrations, in ordine di nome.
// Ogni file gira una volta sola, dentro una transazione; quelli già applicati
// sono segnati nella tabella `_migrazioni`.
//
// Uso: npm run db:migra             applica le migrazioni mancanti
//      npm run db:migra -- --stato  elenca cosa è applicato, senza modificare nulla
import { readFile, readdir } from "node:fs/promises";
import path from "node:path";
import { codaProgetto, connetti } from "./db.mjs";

const CARTELLA = path.join(process.cwd(), "supabase", "migrations");
const soloStato = process.argv.includes("--stato");

const client = await connetti();
try {
  const versione = await client.query("select current_setting('server_version') as versione");
  console.log(`Database raggiunto (Postgres ${versione.rows[0].versione}) · progetto ${codaProgetto()}`);

  await client.query(`
    create table if not exists public._migrazioni (
      nome text primary key,
      applicata_il timestamptz not null default now()
    );
    alter table public._migrazioni enable row level security;
  `);

  const applicate = new Set(
    (await client.query("select nome from public._migrazioni")).rows.map((riga) => riga.nome),
  );
  const file = (await readdir(CARTELLA)).filter((nome) => nome.endsWith(".sql")).sort();

  for (const nome of file) {
    if (applicate.has(nome)) {
      console.log(`  già applicata  ${nome}`);
      continue;
    }
    if (soloStato) {
      console.log(`  DA APPLICARE   ${nome}`);
      continue;
    }
    const sql = await readFile(path.join(CARTELLA, nome), "utf8");
    try {
      await client.query("begin");
      await client.query(sql);
      await client.query("insert into public._migrazioni (nome) values ($1)", [nome]);
      await client.query("commit");
      console.log(`  applicata      ${nome}`);
    } catch (errore) {
      await client.query("rollback").catch(() => {});
      console.error(`  FALLITA        ${nome}: ${errore.message}`);
      process.exitCode = 1;
      break;
    }
  }
} finally {
  await client.end();
}
