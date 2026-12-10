// Dal telefono (progetto «telefono» di playwright.config.ts): «Esci» del menu con una bozza propria
// del sopralluogo apre il dialogo sopra il menu; «Aspetta» lo chiude e lascia il menu aperto,
// «Esci lo stesso» esce. È la sonda del revisore dell'integrazione. Entra il tecnico, che non ha
// la seconda verifica: niente attese del codice a tempo.
import { expect, test } from "@playwright/test";
import { entra, ipDiProva, UTENTI_DEMO } from "./aiuto";

test.use(ipDiProva(25));

test("dal telefono «Esci» del menu con una bozza propria avvisa; «Aspetta» lascia il menu aperto", async ({ page }) => {
  await entra(page, "tecnico", "/sicurezza");
  const chiave = `ragoni:sopralluogo:${UTENTI_DEMO.tecnico.id}:e0000000-0000-4000-8000-000000000999`;
  const bozza = JSON.stringify({ campi: ["note"], valori: { note: "Nota finta della prova", presenti: "", voci: {} }, scrittaIl: Date.now() });
  await page.evaluate(([k, v]) => localStorage.setItem(k, v), [chiave, bozza] as const);

  // Il «Menu» della barra in alto (ce n'è un altro nella barra rapida in basso).
  await page.getByRole("banner").getByRole("button", { name: "Menu" }).click();
  const pannello = page.getByRole("dialog", { name: "Menu" });
  await expect(pannello).toBeVisible();
  await pannello.getByRole("button", { name: "Esci", exact: true }).click();
  const dialogo = page.getByRole("dialog", { name: "Uscire senza salvare la bozza?" });
  await expect(dialogo).toBeVisible();
  await dialogo.getByRole("button", { name: "Aspetta" }).click();
  await expect(dialogo).toBeHidden();
  await expect(pannello).toBeVisible();

  await pannello.getByRole("button", { name: "Esci", exact: true }).click();
  await expect(dialogo).toBeVisible();
  await dialogo.getByRole("button", { name: "Esci lo stesso" }).click();
  await expect(page).toHaveURL(/\/accesso\?esito=uscito$/);
  expect(await page.evaluate((k) => localStorage.getItem(k), chiave)).toBeNull();
});
