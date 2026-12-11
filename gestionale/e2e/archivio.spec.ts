// L'archivio documenti di un collaboratore, dal computer. Entra Tito Tecnico Finto, persona finta
// della modalità dimostrativa (senza seconda verifica), assegnato al solo cantiere dell'asta
// (src/server/demo/dati.ts). Nel menu ha «Archivio» e l'archivio gli mostra solo i documenti di
// quel cantiere; un documento del cantiere di Chloe, dove non lavora, risponde come uno che non
// esiste: stessa pagina 404 e, per il file, la stessa risposta. Così dall'esterno non si capisce
// quali documenti ci sono.
import { expect, test } from "@playwright/test";
import { entra, ipDiProva } from "./aiuto";

test.use(ipDiProva(30));

// Id fissi dei dati dimostrativi (ID_DEMO in src/server/demo/dati.ts): la prova
// src/server/demo/dati.test.ts controlla che i documenti restino sui loro cantieri.
const CANTIERE_ASTA = "d4000000-0000-4000-8000-000000000001";
/** «Progetto architettonico», sul cantiere dell'asta: Tito lo vede. */
const PROGETTO_ASTA = "dc000000-0000-4000-8000-000000000023";
/** «Planimetria di progetto», sul cantiere di Chloe: Tito non ci lavora. */
const PLANIMETRIA_RENOVATION = "dc000000-0000-4000-8000-000000000024";
/** Un id ben formato che non è di nessuno. */
const INVENTATO = "0a0a0a0a-0000-4000-8000-00000000abcd";

test("il collaboratore ha «Archivio» nel menu e vede solo i documenti del suo cantiere", async ({ page }) => {
  await entra(page, "tecnico", "/documenti");
  const voce = page.getByRole("navigation", { name: "Menu principale" }).getByRole("link", { name: "Archivio", exact: true });
  await expect(voce).toBeVisible();
  await expect(voce).toHaveAttribute("href", "/documenti");
  await expect(voce).toHaveAttribute("aria-current", "page");
  await expect(page.getByRole("heading", { level: 1, name: "Archivio documenti" })).toBeVisible();
  await expect(page.getByText("I documenti dei cantieri a cui sei assegnato.")).toBeVisible();

  const elenco = page.getByRole("table", { name: /^Archivio: \d+ / });
  await expect(elenco.locator(`a[href="/documenti/${PROGETTO_ASTA}"]`)).toBeVisible();
  await expect(elenco.locator(`a[href="/documenti/${PLANIMETRIA_RENOVATION}"]`)).toHaveCount(0);
  // Ogni documento elencato che riguarda un cantiere riguarda il suo: nessun collegamento a un
  // altro cantiere (quello di Chloe ha planimetria, computo e foto che lui non deve vedere).
  await expect(elenco.locator(`a[href="/cantieri/${CANTIERE_ASTA}"]`).first()).toBeVisible();
  await expect(elenco.locator(`a[href^="/cantieri/"]:not([href="/cantieri/${CANTIERE_ASTA}"])`)).toHaveCount(0);
  await expect(page.getByRole("main")).not.toContainText("Planimetria di progetto");
});

test("un documento di un altro cantiere dà lo stesso 404 di uno inventato", async ({ page }) => {
  await entra(page, "tecnico");

  // Il suo si apre: il 404 qui sotto non è una pagina che non funziona per nessuno.
  const suo = await page.goto(`/documenti/${PROGETTO_ASTA}`);
  expect(suo?.status()).toBe(200);
  await expect(page.getByRole("heading", { level: 1, name: "Progetto architettonico" })).toBeVisible();

  const pagine: string[] = [];
  for (const id of [PLANIMETRIA_RENOVATION, INVENTATO]) {
    const risposta = await page.goto(`/documenti/${id}`);
    expect(risposta?.status(), id).toBe(404);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Pagina non trovata");
    pagine.push(await page.getByRole("main").innerText());
  }
  expect(pagine[0]).toBe(pagine[1]);
  expect(pagine[0]).not.toContain("Planimetria di progetto");

  // Il file: stessa risposta, senza dire se il documento c'è.
  const altrui = await page.request.get(`/documenti/${PLANIMETRIA_RENOVATION}/apri`, { maxRedirects: 0 });
  const inventato = await page.request.get(`/documenti/${INVENTATO}/apri`, { maxRedirects: 0 });
  expect(altrui.status()).toBe(404);
  expect(inventato.status()).toBe(404);
  expect(await altrui.text()).toBe(await inventato.text());
  expect(await altrui.text()).toBe("Documento non trovato.");
});
