// La vetrina del sito nel browser: un immobile nuovo nasce in bozza, si corregge, va online con
// un tocco e torna in bozza; le foto si caricano, si descrivono, si spostano e si tolgono; la
// richiesta di prova si lavora e cambia stato.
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

  // Due foto vere (PNG 2×2): il browser le riduce in JPEG e le manda una alla volta.
  const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAIAAAD91JpzAAAAEElEQVR4nGM40OAARAwQCgAsDgYB7KiQrwAAAABJRU5ErkJggg==", "base64");
  await page.getByLabel("Aggiungi foto").setInputFiles([
    { name: "cucina.png", mimeType: "image/png", buffer: png },
    { name: "bagno.png", mimeType: "image/png", buffer: png },
  ]);
  await expect(page.getByRole("status").filter({ hasText: "2 foto caricate." })).toBeVisible();
  const foto = page.locator("#foto ol > li");
  await expect(foto).toHaveCount(2);
  await expect(foto.first().getByText("Copertina")).toBeVisible();
  await expect(foto.first().locator("img")).toHaveJSProperty("naturalWidth", 2);
  await foto.nth(1).getByLabel("Che cosa si vede").fill("Bagno con doccia");
  await foto.nth(1).getByRole("button", { name: "Salva la descrizione" }).click();
  await expect(page.getByText("Descrizione della foto salvata.")).toBeVisible();
  await page.getByRole("button", { name: "Sposta la foto 2 prima" }).click();
  await expect(page.getByText("Ordine delle foto aggiornato.")).toBeVisible();
  await expect(page.locator("#foto ol > li").first().getByLabel("Che cosa si vede")).toHaveValue("Bagno con doccia");
  await page.locator("#foto ol > li").nth(1).getByRole("button", { name: "Togli" }).click();
  await page.getByRole("button", { name: "Togli la foto" }).click();
  await expect(page.getByText("Foto tolta dalla scheda e dal sito.")).toBeVisible();
  await expect(page.locator("#foto ol > li")).toHaveCount(1);

  await page.goto("/sito/richieste");
  await page.getByRole("link", { name: /Sergio Venditore Prova/ }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Sergio Venditore Prova" })).toBeVisible();
  await page.getByRole("combobox", { name: "Stato" }).selectOption("in_corso");
  await page.getByLabel("Note").fill("Richiamata, vuole vedere un bilocale.");
  await page.getByRole("button", { name: "Salva" }).click();
  await expect(page.getByText("Richiesta di Sergio Venditore Prova: in corso.")).toBeVisible();
});
