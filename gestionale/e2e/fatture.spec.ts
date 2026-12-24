// Le fatture nel browser: l'amministratore scrive una fattura da emettere con una riga, la emette
// (prende il numero della serie), scarica il file FatturaPA con quel numero e la invia allo SDI
// finto della modalità dimostrativa, che risponde come quello vero. Poi lo scadenzario: una
// fattura ricevuta e scaduta dei dati dimostrativi sta tra le scadute e porta alla sua scheda.
// Dati inventati, sul database PGlite delle prove nel browser (ricreato a ogni avvio).
import { expect, test } from "@playwright/test";
import { entra, ipDiProva } from "./aiuto";

test.use(ipDiProva(28));

// Id fissi dei dati dimostrativi (ID_DEMO in src/server/demo/dati.ts; li controlla
// src/server/demo/dati.test.ts): Costruzioni Prova Srl ha partita IVA, codice destinatario e
// sede, quindi il file si fa senza dati riservati; la fattura 45 di Impianti Finti Srl è
// ricevuta, scaduta da sei giorni e non pagata.
const COSTRUZIONI = "d5000000-0000-4000-8000-000000000012";
const IMPIANTI_SCADUTA = "db000000-0000-4000-8000-000000000007";
const RIGA = "Coordinamento della sicurezza, prova nel browser";

test("una fattura nuova si emette con il suo numero, il file XML lo porta e lo SDI simulato risponde", async ({ page }) => {
  test.setTimeout(5 * 60_000);
  const nuova = `/fatture/nuova?direzione=attiva&societa=renovation&controparte=${COSTRUZIONI}`;
  await entra(page, "amministratore", nuova);
  await page.goto(nuova);
  await expect(page.getByRole("heading", { level: 1, name: "Nuova fattura da emettere" })).toBeVisible();
  await expect(page.getByLabel("A chi la emettiamo")).toHaveValue(COSTRUZIONI);

  // 1. Una riga, e la bozza.
  const riga = page.getByRole("group", { name: "Riga 1" });
  await riga.getByLabel("Descrizione", { exact: true }).fill(RIGA);
  await riga.getByLabel("Quantità", { exact: true }).fill("1");
  await riga.getByLabel("Prezzo unitario", { exact: true }).fill("1000");
  await riga.getByLabel("IVA", { exact: true }).fill("22");
  await page.getByRole("button", { name: "Salva la bozza" }).click();
  await expect(page).toHaveURL(/\/fatture\/[0-9a-f-]{36}$/);
  await expect(page.getByRole("status").filter({ hasText: "Bozza salvata." })).toBeVisible();
  await expect(page.getByRole("heading", { level: 1, name: "Bozza di fattura per Costruzioni Prova Srl" })).toBeVisible();
  const scheda = new URL(page.url()).pathname;
  // In bozza il file non si scarica: il numero ancora non c'è.
  await expect(page.getByRole("link", { name: "Scarica il file XML" })).toHaveCount(0);

  // 2. L'emissione: il numero lo dice la conferma, e diventa il titolo della scheda.
  await page.getByRole("button", { name: "Emetti la fattura" }).click();
  const conferma = page.getByRole("dialog", { name: /^Emettere la fattura con il numero .+\?$/ });
  await expect(conferma).toBeVisible();
  const titoloConferma = (await conferma.getByRole("heading").first().textContent()) ?? "";
  const numero = /con il numero (.+)\?$/.exec(titoloConferma.trim())?.[1] ?? "";
  expect(numero, titoloConferma).not.toBe("");
  expect(numero).not.toMatch(/^BOZZA-/);
  await conferma.getByRole("button", { name: "Emetti", exact: true }).click();
  await expect(page.getByRole("status").filter({ hasText: `Fattura emessa con il numero ${numero}.` })).toBeVisible();
  await expect(page.getByRole("heading", { level: 1, name: `Fattura ${numero}` })).toBeVisible();

  // 3. Il file FatturaPA: si scarica dalla scheda, con il numero e il totale giusti.
  const collegamento = page.getByRole("link", { name: "Scarica il file XML" }).first();
  await expect(collegamento).toHaveAttribute("href", `${scheda}/xml`);
  const file = await page.request.get(`${scheda}/xml`, { maxRedirects: 0 });
  expect(file.status()).toBe(200);
  expect(file.headers()["content-type"]).toContain("application/xml");
  expect(file.headers()["content-disposition"]).toMatch(/^attachment; filename="IT[0-9A-Za-z]+_[0-9A-Z]{5}\.xml"$/);
  const xml = await file.text();
  expect(xml).toContain('versione="FPR12"');
  expect(xml).toContain(`<Numero>${numero}</Numero>`);
  expect(xml).toContain("<Denominazione>Costruzioni Prova Srl</Denominazione>");
  expect(xml).toContain(RIGA);
  expect(xml).toContain("<ImportoTotaleDocumento>1220.00</ImportoTotaleDocumento>");

  // 4. L'invio allo SDI, in simulazione: l'esito arriva nel messaggio e nello stato dell'invio.
  await page.getByRole("button", { name: "Invia allo SDI (simulato)" }).click();
  const invio = page.getByRole("dialog", { name: `Inviare allo SDI la fattura ${numero}?` });
  await expect(invio).toContainText("È una simulazione");
  await invio.getByRole("button", { name: "Invia", exact: true }).click();
  await expect(page.getByRole("status").filter({ hasText: /\[Simulazione\] Inviata allo SDI finto: inviata allo sdi\./ })).toBeVisible();
  const sdi = page.locator("#sdi");
  await expect(sdi.getByRole("definition").filter({ hasText: "Inviata, in attesa dell'esito" })).toBeVisible();
  await expect(sdi.getByRole("definition").filter({ hasText: "Non ancora inviata" })).toHaveCount(0);
  // Una volta inviata, non si rimanda.
  await expect(page.getByRole("button", { name: "Invia allo SDI (simulato)" })).toHaveCount(0);
});

test("una fattura ricevuta e scaduta sta tra le scadute dello scadenzario e porta alla sua scheda", async ({ page }) => {
  await entra(page, "amministratore", "/scadenze");
  await page.goto("/scadenze");
  await expect(page.getByRole("heading", { level: 1, name: "Scadenzario" })).toBeVisible();
  const scadute = page.locator("#scadute");
  await expect(scadute.getByRole("heading", { name: /^Scadute: \d+$/ })).toBeVisible();
  // Nell'agenda il titolo è il numero della fattura; di chi è sta sotto, in piccolo.
  const voce = scadute.getByRole("link", { name: /^Fattura 45\/\d{4}$/ });
  await expect(voce).toHaveAttribute("href", `/fatture/${IMPIANTI_SCADUTA}`);
  await expect(scadute.getByText("Impianti Finti Srl", { exact: true })).toBeVisible();
  await voce.click();
  await expect(page).toHaveURL(new RegExp(`/fatture/${IMPIANTI_SCADUTA}$`));
  await expect(page.getByRole("heading", { level: 1, name: /^Fattura 45\/\d{4}$/ })).toBeVisible();
  // L'avviso ha davanti «Attenzione:» per chi usa un lettore di schermo (src/ui/avvisi.tsx).
  await expect(page.getByRole("paragraph").filter({ hasText: /^Attenzione: Scaduta da \d+ giorni$/ })).toBeVisible();
});
