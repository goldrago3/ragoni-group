// L'importazione nel browser: righe incollate dal foglio Pipeline, prova senza scrivere (niente
// in Pipeline), poi «Importa» e l'immobile in Pipeline; reimportando, «C'era già». Dati inventati,
// sul database PGlite delle prove nel browser.
import { expect, test } from "@playwright/test";
import { entra, ipDiProva } from "./aiuto";

test.use(ipDiProva(40));

const RIGHE = [
  ["Immobile", "Link annuncio", "Agenzia", "MQ", "Prezzo richiesto", "Stato", "Comune"].join("\t"),
  ["Importopoli - Via del Foglio 3 (Centro)", "https://annunci.esempio.test/importa-1", "Agenzia Importa Finta", "75", "99.000 €", "Da chiamare", "Importopoli"].join("\t"),
].join("\n");

test("prova senza scrivere, importazione e doppione", async ({ page }) => {
  test.setTimeout(5 * 60_000);
  await entra(page, "amministratore", "/importa");
  await page.goto("/importa");
  await expect(page.getByRole("heading", { level: 1, name: "Importa" })).toBeVisible();
  const importa = page.getByRole("button", { name: "Importa", exact: true });
  await expect(importa).toBeDisabled();

  await page.getByLabel("Oppure incolla le righe (facoltativo)").fill(RIGHE);
  await page.getByRole("button", { name: "Prova senza scrivere" }).click();
  await expect(page.getByText("Prova: niente è stato salvato")).toBeVisible();
  await expect(page.getByRole("cell", { name: "Si crea" })).toBeVisible();

  await page.goto("/mercato?q=Importopoli");
  await expect(page.getByText("Via del Foglio")).toHaveCount(0);

  await page.goto("/importa");
  await page.getByLabel("Oppure incolla le righe (facoltativo)").fill(RIGHE);
  await page.getByRole("button", { name: "Prova senza scrivere" }).click();
  await expect(importa).toBeEnabled();
  await importa.click();
  await expect(page.getByText("Importazione fatta")).toBeVisible();

  await page.goto("/mercato?q=Importopoli");
  await expect(page.getByText(/Via del Foglio 3/).first()).toBeVisible();

  await page.goto("/importa");
  await page.getByLabel("Oppure incolla le righe (facoltativo)").fill(RIGHE);
  await page.getByRole("button", { name: "Prova senza scrivere" }).click();
  await expect(page.getByRole("cell", { name: "C'è già" })).toBeVisible();
  await expect(importa).toBeDisabled();
});
