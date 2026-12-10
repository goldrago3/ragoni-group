// La Pipeline del mercato libero nel browser: un annuncio nuovo con il suo contatto, il doppione
// per link, l'archivio con il motivo obbligatorio e il ritorno in Pipeline allo stato di prima.
// Le Note mie: solo l'amministratore apre la loro pagina. Dati inventati, sul database PGlite
// delle prove nel browser (ricreato a ogni avvio).
import { expect, test } from "@playwright/test";
import { entra, ipDiProva, messaggio } from "./aiuto";

test.use(ipDiProva(22));

const LINK = "https://annunci.esempio.test/giro-pipeline-1";

test("annuncio nuovo, doppione, archivio con motivo e ritorno in Pipeline", async ({ page }) => {
  test.setTimeout(5 * 60_000);
  await entra(page, "amministratore", "/mercato/nuovo");
  await page.goto("/mercato/nuovo");
  await expect(page.getByRole("heading", { level: 1, name: "Nuovo annuncio" })).toBeVisible();

  // 1. Annuncio nuovo, con un contatto che in rubrica non c'è.
  await page.getByLabel("Link dell'annuncio (facoltativo)").fill(LINK);
  await page.getByRole("combobox", { name: "Comune" }).fill("Comune di Prova");
  await page.getByLabel("Via (facoltativo)").fill("Via del Giro");
  await page.getByLabel("Civico (facoltativo)").fill("7");
  await page.getByLabel("Superficie commerciale (facoltativo)").fill("88");
  await page.getByLabel("Prezzo richiesto (facoltativo)").fill("123.000");
  await page.getByRole("combobox", { name: "Stato" }).selectOption({ label: "Da vedere" });
  await page.getByRole("radio", { name: "Acquisto" }).check();
  await page.getByLabel("Prossima mossa (facoltativo)").fill("Fissare la visita");
  await page.getByLabel("Nome (facoltativo)").fill("Agente Giro Finto");
  await page.getByLabel("Telefono (facoltativo)").fill("+39 000 000 0999");
  await page.getByRole("button", { name: "Aggiungi alla Pipeline" }).click();

  await expect(page).toHaveURL(/\/immobili\/[0-9a-f-]{36}$/);
  const scheda = page.url();
  const conferma = page.getByRole("status").getByText(/ML-\d+ aggiunto alla Pipeline\./);
  await expect(conferma).toBeVisible();
  const codice = ((await conferma.textContent()) ?? "").match(/ML-\d+/)?.[0] ?? "";
  expect(codice).toMatch(/^ML-\d+$/);
  await expect(page.getByRole("heading", { level: 1 })).toContainText("Comune di Prova - Via del Giro 7");

  // In Pipeline, con stato e contatto.
  await page.goto("/mercato");
  const riga = page.getByRole("row").filter({ has: page.getByRole("link", { name: new RegExp(`^${codice} `) }) });
  await expect(riga).toContainText("Da vedere");
  await expect(riga).toContainText("Agente Giro Finto");

  // 2. Lo stesso link una seconda volta: il gestionale lo riconosce e non crea niente.
  await page.goto("/mercato/nuovo");
  await page.getByLabel("Link dell'annuncio (facoltativo)").fill(LINK);
  await page.getByRole("combobox", { name: "Comune" }).fill("Altro Comune di Prova");
  await page.getByRole("button", { name: "Aggiungi alla Pipeline" }).click();
  await expect(messaggio(page)).toContainText(`Questo annuncio c'è già: ${codice}, con lo stesso link.`);
  await expect(page).toHaveURL(/\/mercato\/nuovo/);

  // 3. In archivio serve il motivo; poi l'immobile sta nell'Archivio, con fin dove eravamo arrivati.
  await page.goto(`${scheda}/archivia`);
  await expect(page.getByRole("heading", { level: 1, name: `Archiviare ${codice}?` })).toBeVisible();
  await page.getByRole("button", { name: `Archivia ${codice}` }).click();
  await expect(page).toHaveURL(/\/archivia/);
  await page.getByRole("radio", { name: "Prezzo / numeri" }).check();
  await page.getByRole("button", { name: `Archivia ${codice}` }).click();
  await expect(page).not.toHaveURL(/\/archivia/);

  await page.goto("/mercato/archivio");
  const archiviata = page.getByRole("row").filter({ has: page.getByRole("link", { name: new RegExp(`^${codice} `) }) });
  await expect(archiviata).toContainText("Prezzo / numeri");
  await expect(archiviata).toContainText("Da vedere");

  // 4. «Rimetti in Pipeline» lo riporta allo stato di prima.
  await archiviata.getByRole("button", { name: `Rimetti in Pipeline ${codice}` }).click();
  await expect(page.getByText(`${codice} è tornato in Pipeline: «Da vedere».`)).toBeVisible();
  await page.goto("/mercato");
  await expect(page.getByRole("row").filter({ has: page.getByRole("link", { name: new RegExp(`^${codice} `) }) })).toContainText("Da vedere");
});

test("le Note mie le apre solo l'amministratore: un socio viene rimandato altrove", async ({ page }) => {
  await entra(page, "socia", "/mercato");
  await page.goto("/mercato");
  const primo = page.getByRole("main").getByRole("link", { name: /^ML-\d+ / }).first();
  const scheda = (await primo.getAttribute("href")) ?? "";
  expect(scheda).toMatch(/^\/immobili\//);
  await page.goto(`${scheda}/note`);
  await expect(page).not.toHaveURL(/\/note$/);
});
