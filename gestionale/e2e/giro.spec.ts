// Ogni pagina interna si apre senza errori, per l'amministratore: il giro parte dalle voci del
// menu e segue i link (e2e/giro.ts).
import { expect, test } from "@playwright/test";
import { entra, ipDiProva } from "./aiuto";
import { giro, NON_ANCORA } from "./giro";

test.use(ipDiProva(20));

test("amministratore: ogni pagina raggiungibile dal menu si apre senza errori", async ({ page }) => {
  test.setTimeout(20 * 60_000);
  await entra(page, "amministratore", "/mercato");
  const partenze = await page.locator("nav a[href^='/']").evaluateAll((elementi) => elementi.map((a) => a.getAttribute("href") ?? ""));
  const esito = await giro(page, ["/mercato", ...partenze, "/cerca?q=esempio"], { saltare: NON_ANCORA });
  console.log(`Pagine aperte: ${esito.aperte.length}\n${esito.aperte.join("\n")}`);
  expect(esito.aperte.length).toBeGreaterThan(20);
  expect(esito.problemi, esito.problemi.join("\n")).toEqual([]);
});
