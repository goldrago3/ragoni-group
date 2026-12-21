// La vetrina del sito nel browser: un immobile nuovo nasce in bozza, si corregge, va online con
// un tocco e torna in bozza; la richiesta di prova si lavora e cambia stato.
import { expect, test } from "@playwright/test";
import { entra, ipDiProva } from "./aiuto";

test.use(ipDiProva(41));

test("immobile della vetrina: nuovo, online, togli; richiesta lavorata", async ({ page }) => {
  test.setTimeout(5 * 60_000);
  await entra(page, "amministratore", "/sito/immobili/nuovo");
  await page.goto("/sito/immobili/nuovo");
  await page.getByLabel("Titolo", { exact: true }).fill("Trilocale di prova nel browser");
  await page.getByLabel("Città").fill("Cagliari");
  await page.getByLabel("Superficie").fill("80");
  await page.getByLabel("Sintesi", { exact: true }).fill("Trilocale luminoso, appena ristrutturato.");
  await page.getByRole("button", { name: "Aggiungi alla vetrina" }).click();
  await expect(page.getByRole("heading", { name: "Trilocale di prova nel browser" })).toBeVisible();
  await expect(page.getByText("/immobili/trilocale-di-prova-nel-browser")).toBeVisible();
  await page.getByRole("button", { name: "Metti online" }).click();
  await expect(page.getByText("è online sul sito")).toBeVisible();
  await page.getByRole("button", { name: "Togli dal sito" }).click();
  await expect(page.getByText("tolto dal sito")).toBeVisible();

  await page.goto("/sito/richieste");
  await page.getByRole("link", { name: /Sergio Venditore Prova/ }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Sergio Venditore Prova" })).toBeVisible();
  await page.getByRole("combobox", { name: "Stato" }).selectOption("in_corso");
  await page.getByLabel("Note").fill("Richiamata, vuole vedere un bilocale.");
  await page.getByRole("button", { name: "Salva" }).click();
  await expect(page.getByText("Richiesta di Sergio Venditore Prova: in corso.")).toBeVisible();
});
