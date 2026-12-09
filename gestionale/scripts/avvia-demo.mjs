// Avvia il gestionale in modalità dimostrativa: database PGlite in .demo/ con i dati inventati
// delle tre operazioni di esempio e accesso finto con una persona per ruolo. Serve a provarlo in
// locale senza Supabase: il build di produzione si ferma se GESTIONALE_DEMO è attiva.
//
// Uso (nella cartella gestionale):
//   npm run demo                apre http://localhost:3000
//   npm run demo -- --nuovo     ricomincia da un database nuovo (cancella .demo/)
//   PORT=3005 npm run demo      su un'altra porta
//
// La pagina di accesso dimostrativa mostra le persone di prova, la password e il codice a tempo
// del momento per chi ha la seconda verifica attiva.
import { spawn } from "node:child_process";
import { rmSync } from "node:fs";
import path from "node:path";

const porta = process.env.PORT ?? "3000";
const cartella = path.resolve(process.cwd(), process.env.GESTIONALE_DEMO_CARTELLA ?? ".demo");

if (process.argv.includes("--nuovo")) {
  rmSync(cartella, { recursive: true, force: true });
  console.log(`Database dimostrativo cancellato (${cartella}): si ricrea alla prima pagina.`);
}

console.log(`
Gestionale dimostrativo: http://localhost:${porta}
Dati inventati, accesso finto: la pagina di accesso dice con chi entrare.
Per fermarlo: Ctrl+C.
`);

const figlio = spawn("npx", ["next", "dev", "--port", porta], {
  stdio: "inherit",
  env: {
    ...process.env,
    GESTIONALE_DEMO: "1",
    GESTIONALE_URL: process.env.GESTIONALE_URL ?? `http://localhost:${porta}`,
    NEXT_TELEMETRY_DISABLED: "1",
  },
  shell: process.platform === "win32",
});

for (const segnale of ["SIGINT", "SIGTERM"]) {
  process.on(segnale, () => figlio.kill(segnale));
}
figlio.on("exit", (codice) => process.exit(codice ?? 0));
