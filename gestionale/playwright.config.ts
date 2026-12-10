// Prove nel browser del gestionale (Playwright): accesso con la seconda verifica, area
// dell'investitore, Pipeline, SAL. Girano sulla modalità dimostrativa, con un database PGlite
// tutto loro (.demo/e2e, ricreato a ogni avvio) e le persone finte di src/server/demo/utenti.ts.
//
//   npm run prova:e2e            avvia il server e fa le prove
//   npx playwright test --ui     le stesse, guardandole
//
// La modalità dimostrativa esiste solo con `next dev`: per questo il server è quello di sviluppo,
// con una cartella di build separata (.next/e2e) così può girare accanto a un altro.
import { defineConfig, devices } from "@playwright/test";

const PORTA = Number(process.env.E2E_PORTA ?? 3100);
const INDIRIZZO = `http://127.0.0.1:${PORTA}`;

export default defineConfig({
  testDir: "./e2e",
  // Le prove condividono un database e alcune cambiano dati: una alla volta, in ordine.
  fullyParallel: false,
  workers: 1,
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 1 : 0,
  // Il server di sviluppo compila le pagine alla prima visita: i tempi sono larghi.
  timeout: 120_000,
  expect: { timeout: 20_000 },
  reporter: process.env.CI ? [["list"], ["html", { open: "never" }]] : [["list"]],
  use: {
    baseURL: INDIRIZZO,
    locale: "it-IT",
    timezoneId: "Europe/Rome",
    navigationTimeout: 90_000,
    trace: "off",
    screenshot: "only-on-failure",
  },
  projects: [
    { name: "computer", use: { ...devices["Desktop Chrome"] }, testIgnore: /telefono\.spec\.ts/ },
    { name: "telefono", use: { ...devices["iPhone 15"], defaultBrowserType: "chromium" }, testMatch: /telefono\.spec\.ts/ },
  ],
  webServer: {
    command:
      "node -e \"require('node:fs').rmSync('.demo/e2e',{recursive:true,force:true})\" && " +
      `next dev --port ${PORTA} --hostname 127.0.0.1`,
    url: `${INDIRIZZO}/api/salute`,
    timeout: 240_000,
    reuseExistingServer: !process.env.CI,
    env: {
      GESTIONALE_DEMO: "1",
      GESTIONALE_DEMO_CARTELLA: ".demo/e2e",
      GESTIONALE_CARTELLA_NEXT: ".next/e2e",
      GESTIONALE_URL: INDIRIZZO,
      NEXT_TELEMETRY_DISABLED: "1",
    },
    stdout: "ignore",
    stderr: "pipe",
  },
});
