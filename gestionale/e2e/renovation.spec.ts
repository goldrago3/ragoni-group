// Ragoni Renovation nel browser: un'offerta nuova per una cliente dimostrativa, fatta dalle voci del
// listino (project management, con la fee a scaglioni sul budget lavori), inviata e accettata;
// dall'offerta accettata nasce l'incarico con le tranche del listino; il foglio da stampare si
// apre con il numero e il nome della cliente. Dati inventati, sul database PGlite delle prove nel
// browser (ricreato a ogni avvio).
import { expect, test } from "@playwright/test";
import { entra, ipDiProva } from "./aiuto";

test.use(ipDiProva(29));

// Id fisso dei dati dimostrativi (ID_DEMO.clientiRenovation.emma in src/server/demo/dati.ts; lo
// controlla src/server/demo/dati.test.ts): Emma Example Client ha una call fissata e nessuna
// offerta, quindi niente da scalare e nessun incarico già fatto.
const EMMA = "e0000000-0000-4000-8000-000000000003";
const NOME = "Emma Example Client";

test("offerta dal listino con la fee, inviata e accettata; l'incarico nasce con le tranche; il foglio da stampare si apre", async ({ page }) => {
  test.setTimeout(5 * 60_000);
  const nuova = `/renovation/offerte/nuova?cliente=${EMMA}`;
  await entra(page, "socia", nuova);
  await page.goto(nuova);
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await expect(page.getByLabel("Cliente")).toHaveValue(EMMA);

  // 1. Le voci del listino: il project management, sul budget lavori della cliente.
  await page.getByRole("checkbox", { name: "Project management", exact: true }).check();
  await page.getByLabel("Budget lavori").fill("90000");
  await page.getByRole("button", { name: "Prepara l'offerta" }).click();
  await expect(page).toHaveURL(/\/renovation\/offerte\/[0-9a-f-]{36}$/);
  const titolo = page.getByRole("heading", { level: 1, name: /^Offerta \d{4}-\d{3,}$/ });
  await expect(titolo).toBeVisible();
  const numero = ((await titolo.textContent()) ?? "").trim().replace(/^Offerta /, "");
  await expect(page.getByRole("status").filter({ hasText: `Offerta ${numero} creata in bozza.` })).toBeVisible();
  const offerta = new URL(page.url()).pathname;

  // La fee: calcolata dal listino (nessun avviso che non torna), con le sue tranche.
  const fee = page.locator("#fee");
  await expect(fee.getByRole("heading", { name: "Fee di project management" })).toBeVisible();
  await expect(fee.getByText("La voce non torna con il listino")).toHaveCount(0);
  await expect(fee.getByText("La fee non si calcola")).toHaveCount(0);
  await expect(fee.locator('dl[aria-label="Come si calcola la fee"]').getByText("Fee netta")).toBeVisible();
  const rate = fee.locator('dl[aria-label="Tranche della fee"] dt');
  await expect(rate.first()).toBeVisible();
  const quanteRate = await rate.count();
  await expect(page.locator("#voci")).toContainText("Project management");

  // 2. Inviata, poi accettata.
  await page.getByRole("button", { name: "Segna come inviata" }).click();
  await expect(page.getByRole("status").filter({ hasText: `L'offerta ${numero} ora è «Inviata».` })).toBeVisible();
  await page.getByRole("button", { name: "Segna come accettata" }).click();
  await expect(page.getByRole("status").filter({ hasText: `L'offerta ${numero} ora è «Accettata».` })).toBeVisible();

  // 3. L'incarico, con le tranche del listino: tante quante ne mostrava l'offerta.
  await page.getByRole("button", { name: "Crea l'incarico" }).click();
  await expect(page).toHaveURL(/\/renovation\/incarichi\/[0-9a-f-]{36}$/);
  const incarico = new URL(page.url()).pathname;
  await expect(page.getByRole("status").filter({ hasText: "Incarico creato in bozza, con le tranche del listino." })).toBeVisible();
  await expect(page.getByRole("heading", { level: 1, name: "Project management" })).toBeVisible();
  const tranche = page.getByRole("table", { name: `Tranche dell'incarico di ${NOME}` });
  await expect(tranche).toBeVisible();
  await expect(tranche.locator("tbody tr")).toHaveCount(quanteRate);
  await expect(page.getByText("Nessuna tranche")).toHaveCount(0);

  // L'offerta ora porta al suo incarico, e non ne crea un secondo. I collegamenti «Apri l'incarico»
  // sono due, tutti e due visibili: il comando principale nella testa e il dato «Incarico» della
  // scheda; vanno tutti e due all'incarico appena creato.
  await page.goto(offerta);
  const apri = page.getByRole("link", { name: "Apri l'incarico" });
  await expect(apri).toHaveCount(2);
  for (const collegamento of await apri.all()) {
    await expect(collegamento).toBeVisible();
    await expect(collegamento).toHaveAttribute("href", incarico);
  }
  await expect(page.getByRole("button", { name: "Crea l'incarico" })).toHaveCount(0);

  // 4. Il foglio da stampare, dal menu dell'offerta: numero, cliente e niente avviso di bozza.
  await page.locator("summary", { hasText: "Altri comandi" }).click();
  await page.getByRole("link", { name: "Versione da stampare" }).click();
  await expect(page).toHaveURL(new RegExp(`${offerta}/stampa$`));
  await expect(page.getByRole("heading", { level: 1, name: "Versione da stampare" })).toBeVisible();
  const foglio = page.getByRole("article", { name: `Offerta ${numero}` });
  await expect(foglio).toContainText(`Offerta n. ${numero}`);
  await expect(foglio).toContainText(NOME);
  await expect(foglio).toContainText("Project management");
  await expect(page.getByText("È ancora una bozza")).toHaveCount(0);
});
