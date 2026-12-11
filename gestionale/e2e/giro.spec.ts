// Ogni pagina interna si apre senza errori, per l'amministratore: il giro parte dalla pagina
// d'inizio di ogni modulo del menu e segue i link (e2e/giro.ts), finché non restano forme di
// indirizzo da aprire.
import { expect, test } from "@playwright/test";
import { entra, ipDiProva } from "./aiuto";
import { forma, giro, NON_ANCORA, partenzeInterne } from "./giro";

test.use(ipDiProva(20));

test("la forma degli indirizzi: uuid, codici e numeri contano una pagina sola", () => {
  expect(forma("/impostazioni/registro/726")).toBe("/impostazioni/registro/:n");
  expect(forma("/operazioni/d3000000-0000-4000-8000-000000000001/gate/conformita")).toBe("/operazioni/:id/gate/conformita");
  expect(forma("/mercato/ML-031")).toBe("/mercato/:codice");
  expect(forma("/impostazioni/parametri/fisco")).toBe("/impostazioni/parametri/fisco");
});

test("amministratore: ogni pagina raggiungibile dal menu si apre senza errori", async ({ page }) => {
  test.setTimeout(20 * 60_000);
  await entra(page, "amministratore", "/");
  const esito = await giro(page, ["/", ...partenzeInterne()], { saltare: NON_ANCORA });
  console.log(`Pagine aperte: ${esito.aperte.length}\n${esito.aperte.join("\n")}`);
  expect(esito.aperte.length).toBeGreaterThan(60);
  expect(esito.rimaste, `Forme non aperte (massimo raggiunto): ${esito.rimaste.join(", ")}`).toEqual([]);
  expect(esito.problemi, esito.problemi.join("\n")).toEqual([]);
});
