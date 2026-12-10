// «Esci» con il lavoro del sopralluogo rimasto sul telefono (ModuloUscita e src/lib/sul-telefono.ts):
// con la sola bozza di un'altra persona si esce subito, e la memoria del sito si cancella tutta
// (anche il lavoro dell'altra: su un telefono condiviso è così, e il dialogo lo dice); con una bozza
// propria il dialogo avvisa, «Aspetta» resta e «Esci lo stesso» esce e la cancella; lo stesso con
// «Esci da tutti i dispositivi»; con la sessione già scaduta «Esci lo stesso» la cancella lo stesso
// (prima il proxy rispondeva senza «storage» e la bozza restava). Sono le sonde del revisore
// dell'integrazione. Entra il tecnico, che non ha la seconda verifica: niente attese del codice.
import { expect, test, type Page } from "@playwright/test";
import { adesso, COOKIE_ATTIVITA, COOKIE_DEMO, SEGRETO_DIMOSTRATIVO, valoreCookieAttivita, valoreCookieDemo } from "../src/server/auth/scadenza";
import { entra, ipDiProva, UTENTI_DEMO } from "./aiuto";

test.use(ipDiProva(24));

const SOPRALLUOGO = "e0000000-0000-4000-8000-000000000999";
const TECNICO = UTENTI_DEMO.tecnico.id;
const chiave = (utenteId: string) => `ragoni:sopralluogo:${utenteId}:${SOPRALLUOGO}`;

/** Una bozza del taccuino nel telefono, come la scrive il sopralluogo (solo le note, non salvate). */
async function semina(page: Page, utenteId: string): Promise<void> {
  const bozza = JSON.stringify({ campi: ["note"], valori: { note: "Nota finta della prova", presenti: "", voci: {} }, scrittaIl: Date.now() });
  await page.evaluate(([k, v]) => localStorage.setItem(k, v), [chiave(utenteId), bozza] as const);
}

const bozzaRimasta = (page: Page, utenteId: string) => page.evaluate((k) => localStorage.getItem(k) !== null, chiave(utenteId));

/** «Esci» del guscio: in vista, oppure nella tendina della persona. */
async function esciDalGuscio(page: Page): Promise<void> {
  const esci = page.getByRole("button", { name: "Esci", exact: true });
  if (!(await esci.isVisible())) await page.locator("header details summary").click();
  await esci.click();
}

const dialogoBozza = (page: Page) => page.getByRole("dialog", { name: "Uscire senza salvare la bozza?" });

test("con la sola bozza di un'altra persona «Esci» esce subito, e la memoria del sito si cancella tutta", async ({ page }) => {
  await entra(page, "tecnico", "/sicurezza");
  await semina(page, UTENTI_DEMO.amministratore.id);
  await esciDalGuscio(page);
  await expect(page).toHaveURL(/\/accesso\?esito=uscito$/);
  expect(await bozzaRimasta(page, UTENTI_DEMO.amministratore.id)).toBe(false);
});

test("con una bozza propria il dialogo avvisa: «Aspetta» resta, «Esci lo stesso» esce e la cancella", async ({ page }) => {
  await entra(page, "tecnico", "/sicurezza");
  await semina(page, TECNICO);
  await esciDalGuscio(page);
  const dialogo = dialogoBozza(page);
  await expect(dialogo).toBeVisible();
  await expect(dialogo).toContainText("1 bozza del taccuino non salvata");
  await expect(dialogo).toContainText("anche le loro foto e bozze non inviate");
  await dialogo.getByRole("button", { name: "Aspetta" }).click();
  await expect(dialogo).toBeHidden();
  // Un attimo per vedere che non parte nessuna uscita.
  await page.waitForTimeout(500);
  await expect(page).toHaveURL(/\/sicurezza$/);
  expect(await bozzaRimasta(page, TECNICO)).toBe(true);

  await esciDalGuscio(page);
  await expect(dialogo).toBeVisible();
  await dialogo.getByRole("button", { name: "Esci lo stesso" }).click();
  await expect(page).toHaveURL(/\/accesso\?esito=uscito$/);
  expect(await bozzaRimasta(page, TECNICO)).toBe(false);
});

test("«Esci da tutti i dispositivi» con una bozza propria avvisa, poi esce ovunque", async ({ page }) => {
  await entra(page, "tecnico", "/sicurezza");
  await semina(page, TECNICO);
  await page.getByRole("button", { name: "Esci da tutti i dispositivi" }).click();
  const dialogo = dialogoBozza(page);
  await expect(dialogo).toBeVisible();
  await dialogo.getByRole("button", { name: "Esci lo stesso" }).click();
  await expect(page).toHaveURL(/\/accesso\?esito=uscito-ovunque$/);
  expect(await bozzaRimasta(page, TECNICO)).toBe(false);
});

test("con la sessione già scaduta «Esci lo stesso» esce e cancella lo stesso la bozza", async ({ page, context, baseURL }) => {
  await entra(page, "tecnico", "/sicurezza");
  await semina(page, TECNICO);
  // Accesso due ore fa, ultima attività 61 minuti fa: la prossima richiesta trova la sessione scaduta.
  const id = ((await context.cookies()).find((c) => c.name === COOKIE_DEMO)?.value ?? "").split(".")[0] ?? "";
  const ora = adesso();
  const indirizzo = baseURL ?? "";
  await context.addCookies([
    { name: COOKIE_DEMO, value: await valoreCookieDemo(SEGRETO_DIMOSTRATIVO, id, ora - 2 * 60 * 60), url: indirizzo, httpOnly: true, sameSite: "Lax" },
    { name: COOKIE_ATTIVITA, value: await valoreCookieAttivita(SEGRETO_DIMOSTRATIVO, id, ora - 61 * 60), url: indirizzo, httpOnly: true, sameSite: "Lax" },
  ]);
  await esciDalGuscio(page);
  const dialogo = dialogoBozza(page);
  await expect(dialogo).toBeVisible();
  await dialogo.getByRole("button", { name: "Esci lo stesso" }).click();
  // Prima della correzione: /accesso?motivo=scaduta e la bozza ancora nel telefono.
  await expect(page).toHaveURL(/\/accesso\?esito=uscito$/);
  expect(await bozzaRimasta(page, TECNICO)).toBe(false);
  expect((await context.cookies()).map((c) => c.name)).not.toContain(COOKIE_DEMO);
});
