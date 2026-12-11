// L'area dell'investitore dal telefono (iPhone 15, progetto «telefono» di playwright.config.ts).
// Entra Ingrid Investor Example, persona finta della modalità dimostrativa che ha scelto
// l'inglese e ha la seconda verifica. Il menu è la barra in basso; le pagine parlano inglese;
// l'operazione di Ivo (dove lei non ha parte) e il contratto di Ivo rispondono come un indirizzo
// che non esiste. Poi il giro di tutte le pagine dell'area dal telefono (e2e/giro.ts).
import { expect, test } from "@playwright/test";
import { entra, ipDiProva } from "./aiuto";
import { giro, partenzeArea } from "./giro";

test.use(ipDiProva(27));

// Id fissi dei dati dimostrativi (ID_DEMO in src/server/demo/dati.ts; li controlla
// src/server/demo/area.test.ts): il frazionamento è solo di Ivo, il contratto di prestito pure.
const FRAZIONAMENTO = "d3000000-0000-4000-8000-000000000002";
const CONTRATTO_IVO = "dc000000-0000-4000-8000-000000000012";

test("in inglese dal telefono: panoramica, barra in basso, i suoi documenti e niente di Ivo", async ({ page }) => {
  await entra(page, "investitrice");
  await expect(page).toHaveURL(/\/area$/);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(/^Today you have .+ in one open deal\.$/);

  const barra = page.getByRole("navigation", { name: "Private area menu" });
  await expect(barra).toBeVisible();
  for (const voce of ["Overview", "My deals", "Transactions", "Documents", "Notifications", "Profile and security"]) {
    await expect(barra.getByRole("link", { name: new RegExp(`^${voce}`) })).toBeVisible();
  }
  // Gli avvisi da leggere: il numero accanto a «Notifications», letto «N new».
  await expect(barra.getByRole("link", { name: /^Notifications/ })).toContainText(/\d+ new/);
  // La barra sta in fondo allo schermo, dove arriva il pollice.
  const riquadro = await barra.boundingBox();
  const finestra = page.viewportSize();
  expect(riquadro && finestra ? Math.abs(riquadro.y + riquadro.height - finestra.height) : Number.NaN).toBeLessThan(40);

  await barra.getByRole("link", { name: "Documents" }).click();
  await expect(page).toHaveURL(/\/area\/documenti$/);
  await expect(page.getByRole("heading", { level: 1, name: "Documents" })).toBeVisible();
  await expect(page.getByRole("link", { name: /^Download Accordo di partecipazione/ })).toBeVisible();
  await expect(page.getByRole("main")).not.toContainText("Ivo Investitore Esempio");

  // L'operazione di Ivo: la stessa risposta di un indirizzo che non esiste, nella sua lingua.
  const risposta = await page.goto(`/area/operazioni/${FRAZIONAMENTO}`);
  expect(risposta?.status()).toBe(404);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Page not found");
  expect(await page.content()).not.toContain("ML-001");

  // Il contratto di Ivo: 404, come un documento che non c'è.
  const documento = await page.request.get(`/documenti/${CONTRATTO_IVO}/apri`, { maxRedirects: 0 });
  expect(documento.status()).toBe(404);
  expect(await documento.text()).toBe("Documento non trovato.");
});

test("giro dell'area dal telefono: ogni pagina si apre, senza scorrere di lato e senza uscire dall'area", async ({ page }) => {
  test.setTimeout(10 * 60_000);
  await entra(page, "investitrice");
  const esito = await giro(page, partenzeArea());
  console.log(`Pagine dell'area aperte dal telefono: ${esito.aperte.length}`);
  expect(esito.aperte.length).toBeGreaterThan(partenzeArea().length);
  expect(esito.aperte.filter((percorso) => !percorso.startsWith("/area"))).toEqual([]);
  expect(esito.rimaste).toEqual([]);
  expect(esito.problemi, esito.problemi.join("\n")).toEqual([]);
});
