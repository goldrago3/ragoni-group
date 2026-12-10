// Accesso con la seconda verifica: password, codice a tempo, attivazione al primo accesso,
// ritorno alla pagina chiesta, messaggi uniformi, uscita da tutti i dispositivi.
import { expect, test } from "@playwright/test";
import { codiceAttuale } from "../src/server/auth/totp";
import { codiceNuovo, entra, ipDiProva, messaggio, PASSWORD_DEMO, scriviCredenziali, UTENTI_DEMO } from "./aiuto";

test.use(ipDiProva(1));

test("senza sessione ogni pagina interna porta all'accesso, ricordando dove si andava", async ({ page }) => {
  await page.goto("/sicurezza");
  await expect(page).toHaveURL(/\/accesso\?da=%2Fsicurezza$/);
  await expect(page.getByRole("heading", { name: "Accedi" })).toBeVisible();
});

test("password sbagliata ed email inesistente danno lo stesso messaggio", async ({ page }) => {
  await page.goto("/accesso");
  await scriviCredenziali(page, UTENTI_DEMO.socia.email, "password-sbagliata");
  const avviso = messaggio(page);
  await expect(avviso).toBeVisible();
  const primo = await avviso.innerText();

  await page.goto("/accesso");
  await scriviCredenziali(page, "nessuno@esempio.test", "password-sbagliata");
  await expect(avviso).toBeVisible();
  const secondo = await avviso.innerText();

  expect(primo.trim()).not.toBe("");
  expect(secondo).toBe(primo);
});

test("amministratore: password, codice sbagliato rifiutato, codice giusto e ritorno alla pagina chiesta", async ({ page }) => {
  const admin = UTENTI_DEMO.amministratore;
  await page.goto(`/accesso?da=${encodeURIComponent("/sicurezza")}`);
  await scriviCredenziali(page, admin.email, PASSWORD_DEMO);
  await expect(page.getByRole("heading", { name: "Seconda verifica" })).toBeVisible();

  // Un codice sbagliato non passa e non fa uscire dalla pagina.
  const sbagliato = codiceAttuale(admin.totp!) === "000000" ? "111111" : "000000";
  await page.getByLabel("Codice di 6 cifre").fill(sbagliato);
  await page.getByRole("button", { name: "Conferma" }).click();
  // Si aspetta la risposta del server prima di scrivere il codice giusto: il modulo si svuota.
  await expect(messaggio(page)).toContainText("Codice non valido");
  await expect(page).toHaveURL(/\/accesso\/verifica/);

  await page.getByLabel("Codice di 6 cifre").fill(await codiceNuovo(admin.totp!, "amministratore"));
  await page.getByRole("button", { name: "Conferma" }).click();
  await expect(page).toHaveURL(/\/sicurezza$/);
  await expect(page.getByRole("heading", { name: "Sicurezza", level: 1 })).toBeVisible();
  await expect(page.getByText("Attiva", { exact: true })).toBeVisible();
});

test("socio al primo accesso: deve attivare la seconda verifica prima di entrare", async ({ page }) => {
  const nuovo = UTENTI_DEMO.nuovo;
  await page.goto(`/accesso?da=${encodeURIComponent("/sicurezza")}`);
  await scriviCredenziali(page, nuovo.email, PASSWORD_DEMO);
  await expect(page).toHaveURL(/\/accesso\/mfa/);

  // Senza la seconda verifica le pagine interne non si aprono; uscire invece si può già da qui.
  await page.goto("/sicurezza");
  await expect(page).toHaveURL(/\/accesso\/mfa/);
  await expect(page.getByRole("button", { name: "Esci", exact: true })).toBeVisible();

  await page.getByRole("button", { name: "Inizia" }).click();
  const chiave = (await page.locator("p", { hasText: /^[A-Z2-7]{4}( [A-Z2-7]{1,4})+$/ }).first().innerText()).replace(/\s+/g, "");
  expect(chiave.length).toBeGreaterThanOrEqual(16);
  await page.getByLabel("Codice di 6 cifre").fill(await codiceNuovo(chiave, "nuovo"));
  await page.getByRole("button", { name: "Attiva" }).click();

  await expect(page).toHaveURL(/\/sicurezza$/);
  await expect(page.getByText("Attiva", { exact: true })).toBeVisible();
});

test("«Esci da tutti i dispositivi» chiude la sessione", async ({ page }) => {
  await entra(page, "socia", "/sicurezza");
  await expect(page).toHaveURL(/\/sicurezza$/);
  await page.getByRole("button", { name: "Esci da tutti i dispositivi" }).click();
  await expect(page).toHaveURL(/\/accesso/);

  await page.goto("/sicurezza");
  await expect(page).toHaveURL(/\/accesso\?da=%2Fsicurezza$/);
});

test("«Esci» dalla seconda verifica chiude la sessione", async ({ page }) => {
  await page.goto("/accesso");
  await scriviCredenziali(page, UTENTI_DEMO.amministratore.email, PASSWORD_DEMO);
  await expect(page.getByRole("heading", { name: "Seconda verifica" })).toBeVisible();
  await page.getByRole("button", { name: "Esci", exact: true }).click();
  await expect(page).toHaveURL(/\/accesso\?esito=uscito$/);
  await expect(page.getByText("Sei uscito dal gestionale.")).toBeVisible();

  await page.goto("/sicurezza");
  await expect(page).toHaveURL(/\/accesso\?da=%2Fsicurezza$/);
});

test("dopo una sessione scaduta la pagina d'accesso lo dice", async ({ page }) => {
  await page.goto("/accesso?motivo=scaduta");
  await expect(page.getByText("Sessione scaduta: entra di nuovo")).toBeVisible();
});
