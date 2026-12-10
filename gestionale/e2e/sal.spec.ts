// Il SAL nel browser: l'impresa lo presenta, il direttore dei lavori non lo rimanda senza una
// nota e poi lo approva; l'impresa non decide sul suo SAL e lo vede approvato. Dati inventati,
// sul database PGlite delle prove nel browser (ricreato a ogni avvio).
import { expect, test, type Page } from "@playwright/test";
import { entra, ipDiProva, messaggio, type ChiaveDemo } from "./aiuto";

test.use(ipDiProva(23));

// AS-001, il cantiere dell'asta dei dati dimostrativi (src/server/demo/dati.ts): l'impresa
// Edilizia Esempio Srl ha già i SAL n. 1 e n. 2, Dora Direttrice Finta dirige i lavori.
const CANTIERE = "d4000000-0000-4000-8000-000000000001";
const LAVORO = "Ripristino intonaci del vano scala";

/** Esce chi c'era (i cookie della sessione) ed entra un'altra persona, sulla pagina indicata. */
async function cambiaPersona(page: Page, chi: ChiaveDemo, indirizzo: string): Promise<void> {
  await page.context().clearCookies();
  await entra(page, chi, indirizzo);
  await page.goto(indirizzo);
}

test("l'impresa presenta il SAL, il direttore dei lavori lo approva", async ({ page }) => {
  test.setTimeout(5 * 60_000);
  const nuovo = `/cantieri/${CANTIERE}/sal/nuovo`;
  await entra(page, "impresa", nuovo);
  await page.goto(nuovo);
  await expect(page.getByRole("heading", { level: 1, name: "Nuovo SAL di Edilizia Esempio Srl" })).toBeVisible();
  await expect(page.getByLabel("Numero del SAL")).toHaveValue("3");

  // 1. L'impresa dichiara un lavoro fuori computo e presenta.
  await page.getByLabel("Lavoro fuori computo (facoltativo)").first().fill(LAVORO);
  await page.getByLabel(`Importo maturato di ${LAVORO}`).fill("1.500");
  await page.getByRole("button", { name: "Presenta al direttore dei lavori" }).click();
  await expect(page).toHaveURL(new RegExp(`/cantieri/${CANTIERE}/sal/[0-9a-f-]{36}$`));
  await expect(page.getByRole("status").filter({ hasText: "SAL n. 3 presentato." })).toBeVisible();
  const sal = new URL(page.url()).pathname;
  await expect(page.getByText("In attesa del direttore dei lavori")).toBeVisible();
  // L'impresa non decide sul suo SAL.
  await expect(page.getByRole("heading", { name: "Approva o rimanda" })).toHaveCount(0);

  // 2. Il direttore dei lavori: rimandarlo senza una nota non si può.
  await cambiaPersona(page, "direttore", sal);
  await expect(page.getByRole("heading", { name: "Approva o rimanda" })).toBeVisible();
  await page.getByRole("radio", { name: /^Rimanda all'impresa/ }).check();
  await page.getByRole("button", { name: "Conferma la decisione" }).click();
  await expect(messaggio(page)).toBeVisible();
  await expect(page).toHaveURL(new RegExp(`${sal}$`));

  // 3. Lo approva.
  await page.getByRole("radio", { name: /^Approva il SAL/ }).check();
  await page.getByRole("button", { name: "Conferma la decisione" }).click();
  await expect(page.getByRole("status").filter({ hasText: "SAL approvato." })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Approva o rimanda" })).toHaveCount(0);
  await expect(page.getByText("da Dora Direttrice Finta")).toBeVisible();

  // 4. L'impresa lo trova approvato.
  await cambiaPersona(page, "impresa", sal);
  await expect(page.getByText("da Dora Direttrice Finta")).toBeVisible();
  await expect(page.getByText("In attesa del direttore dei lavori")).toHaveCount(0);
});
