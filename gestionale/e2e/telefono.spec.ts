// Dal telefono (iPhone 15, progetto «telefono» di playwright.config.ts): ogni pagina interna si
// apre senza errori e non scorre di lato. Lo stesso giro del computer (e2e/giro.ts).
import { expect, test } from "@playwright/test";
import { entra, ipDiProva } from "./aiuto";
import { giro, NON_ANCORA } from "./giro";

test.use(ipDiProva(21));

test("amministratore dal telefono: ogni pagina si apre senza errori e senza scorrere di lato", async ({ page }) => {
  test.setTimeout(20 * 60_000);
  await entra(page, "amministratore", "/mercato");
  const esito = await giro(page, ["/mercato", "/aste", "/conti", "/investitori", "/cerca?q=esempio", "/sicurezza"], { saltare: NON_ANCORA });
  console.log(`Pagine aperte dal telefono: ${esito.aperte.length}`);
  expect(esito.aperte.length).toBeGreaterThan(20);
  expect(esito.problemi, esito.problemi.join("\n")).toEqual([]);
});
