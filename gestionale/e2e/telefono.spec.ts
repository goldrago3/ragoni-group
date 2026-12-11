// Dal telefono (iPhone 15, progetto «telefono» di playwright.config.ts): ogni pagina interna si
// apre senza errori e non scorre di lato. Lo stesso giro del computer (e2e/giro.ts), dalle
// stesse partenze: la pagina d'inizio di ogni modulo del menu.
import { expect, test } from "@playwright/test";
import { entra, ipDiProva } from "./aiuto";
import { giro, NON_ANCORA, partenzeInterne } from "./giro";

test.use(ipDiProva(21));

test("amministratore dal telefono: ogni pagina si apre senza errori e senza scorrere di lato", async ({ page }) => {
  test.setTimeout(20 * 60_000);
  await entra(page, "amministratore", "/");
  const esito = await giro(page, ["/", ...partenzeInterne()], { saltare: NON_ANCORA });
  console.log(`Pagine aperte dal telefono: ${esito.aperte.length}`);
  expect(esito.aperte.length).toBeGreaterThan(60);
  expect(esito.rimaste, `Forme non aperte (massimo raggiunto): ${esito.rimaste.join(", ")}`).toEqual([]);
  expect(esito.problemi, esito.problemi.join("\n")).toEqual([]);
});
