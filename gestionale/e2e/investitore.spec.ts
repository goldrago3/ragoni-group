// L'area dell'investitore nel browser, dal computer. Entra Ivo Investitore Esempio, persona finta
// della modalità dimostrativa (in italiano, senza seconda verifica), con i dati di
// src/server/demo/dati.ts: due operazioni, le stime, i contratti, una ricevuta, le foto e gli
// avvisi da leggere. Passa da ogni pagina della sua area; poi quello che non deve vedere (il
// contratto di un'altra investitrice nella stessa operazione, un'operazione che non c'è, le
// pagine interne), il giro di tutte le pagine dell'area (e2e/giro.ts) e, per ultima, l'area in
// inglese scelta dal profilo.
//
// L'area la gira l'investitore e non l'amministratore: gli interni da /area vengono rimandati al
// gestionale, quindi il giro interno (giro.spec.ts) non la vedrebbe mai.
import { expect, test, type Page } from "@playwright/test";
import { entra, ipDiProva } from "./aiuto";
import { giro, partenzeArea } from "./giro";

test.use(ipDiProva(26));

// Id fissi dei dati dimostrativi (ID_DEMO in src/server/demo/dati.ts): la prova
// src/server/demo/area.test.ts controlla che restino questi.
const ASTA = "d3000000-0000-4000-8000-000000000001";
const ACCORDO_INGRID = "dc000000-0000-4000-8000-000000000013";
/** Un id ben formato che non è di nessuno. */
const INVENTATO = "0a0a0a0a-0000-4000-8000-00000000abcd";

/**
 * Il menu dell'area che si vede: le schede sul computer (la barra in basso è nascosta). Il nome
 * segue la lingua della persona, e l'ultima prova passa all'inglese.
 */
function menu(page: Page) {
  return page.getByRole("navigation", { name: /^(Menu dell'area riservata|Private area menu)$/ });
}

test("panoramica: le sue cifre, il risultato previsto e il grafico", async ({ page }) => {
  await entra(page, "investitore");
  await expect(page).toHaveURL(/\/area$/);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(/^Oggi hai .+ in due operazioni aperte\.$/);

  const sintesi = page.getByRole("region", { name: "In sintesi" });
  await expect(sintesi).toContainText("Capitale investito oggi");
  // 50.000 € del prestito sull'asta più 250.000 € del conto sul frazionamento.
  await expect(sintesi).toContainText("300.000");

  // Con le stime dei dati dimostrativi il risultato previsto c'è, in due scenari. Il nome esatto:
  // senza, «Previsto» prende anche i due blocchi dentro («Risultato previsto…», «Prossimo incasso
  // previsto»), e un'asserzione su più regioni insieme viola la strict mode.
  const previsto = page.getByRole("region", { name: "Previsto", exact: true });
  await expect(previsto.getByRole("heading", { name: "Risultato previsto delle operazioni aperte" })).toBeVisible();
  await expect(previsto).not.toContainText("La stima non è ancora pronta");

  const grafico = page.getByRole("region", { name: "Versato e rientrato" });
  await expect(grafico).toBeVisible();
  await grafico.getByText("Vedi i dati del grafico").click();
  await expect(grafico.getByRole("table")).toBeVisible();

  const operazioni = page.getByRole("region", { name: "Le tue operazioni" });
  await expect(operazioni.getByRole("link", { name: /AS-001/ })).toBeVisible();
  await expect(operazioni.getByRole("link", { name: /ML-001/ })).toBeVisible();
});

test("le sue operazioni e la scheda dell'asta: lavori, aggiornamenti, foto e i suoi documenti", async ({ page }) => {
  await entra(page, "investitore", "/area/operazioni");
  await expect(page.getByRole("heading", { level: 1, name: "Le mie operazioni" })).toBeVisible();
  await page.getByRole("listitem").filter({ hasText: "AS-001" }).getByRole("link", { name: "Apri la scheda" }).click();
  await expect(page).toHaveURL(new RegExp(`/area/operazioni/${ASTA}$`));

  await expect(page.getByRole("region", { name: "I numeri" })).toBeVisible();
  const cantiere = page.getByRole("region", { name: "Dal cantiere" });
  await expect(cantiere).toContainText("Pavimenti al 60%");
  await expect(cantiere.getByRole("listitem")).toHaveCount(3);
  // Una foto prima dei lavori e una durante, quelle dell'operazione segnate per gli investitori.
  await expect(page.getByRole("region", { name: "Foto" }).locator("img")).toHaveCount(2);

  const documenti = page.getByRole("region", { name: "Documenti" });
  await expect(documenti).toContainText("Contratto di prestito – Ivo Investitore Esempio");
  await expect(documenti).toContainText("Ricevuta del versamento – Ivo Investitore Esempio");
  // Nella stessa operazione c'è anche il contratto di Ingrid: è suo, qui non compare.
  await expect(documenti).not.toContainText("Ingrid");
});

test("movimenti con un filtro: l'indirizzo lo ricorda e la tabella mostra solo quelli", async ({ page }) => {
  await entra(page, "investitore", "/area/movimenti");
  await expect(page.getByRole("heading", { level: 1, name: "Movimenti" })).toBeVisible();
  const tipo = page.getByRole("group", { name: "Tipo" });

  // Nessun interesse è ancora arrivato: il filtro lo dice e offre di toglierlo.
  await tipo.getByText("Interessi", { exact: true }).click();
  await expect(page).toHaveURL(/\/area\/movimenti\?tipo=interessi$/);
  await expect(page.getByText("Nessun movimento con questi filtri.")).toBeVisible();
  await expect(page.getByRole("link", { name: "Togli i filtri" })).toBeVisible();

  // I versamenti: tre (uno sul prestito, due sul conto del frazionamento).
  await tipo.getByText("Versamenti", { exact: true }).click();
  await expect(page).toHaveURL(/\/area\/movimenti\?tipo=versamento$/);
  await expect(page.getByText("Con i filtri scelti")).toBeVisible();
  const tabella = page.getByRole("table", { name: "Movimenti, dal più recente" });
  await expect(tabella.getByRole("row").filter({ hasText: "Versamento" })).toHaveCount(3);
  await expect(tabella).not.toContainText("Interessi");
});

test("documenti: «Scarica» apre il suo contratto, che è un PDF", async ({ page }) => {
  await entra(page, "investitore", "/area/documenti");
  await expect(page.getByRole("heading", { level: 1, name: "Documenti" })).toBeVisible();
  for (const gruppo of ["Contratti", "Rendiconti", "Ricevute"]) {
    await expect(page.getByRole("region", { name: gruppo }).getByRole("link", { name: /^Scarica / }).first()).toBeVisible();
  }
  await expect(page.getByRole("main")).not.toContainText("Accordo di partecipazione all'utile – Ingrid Investor Example");

  const scarica = page.getByRole("region", { name: "Contratti" }).getByRole("link", { name: /^Scarica Contratto di prestito/ });
  const indirizzo = await scarica.getAttribute("href");
  expect(indirizzo).toMatch(/^\/documenti\/[0-9a-f-]{36}\/apri$/);
  // Il link porta (303) al file firmato dell'archivio: si segue come farebbe il browser.
  const risposta = await page.request.get(indirizzo ?? "");
  expect(risposta.status()).toBe(200);
  expect(risposta.headers()["content-type"]).toBe("application/pdf");
  expect((await risposta.body()).subarray(0, 5).toString()).toBe("%PDF-");
});

test("avvisi: il numero accanto ad «Avvisi» nel menu, poi «Segna tutti come letti» lo toglie", async ({ page }) => {
  await entra(page, "investitore", "/area/avvisi");
  await expect(page.getByRole("heading", { level: 1, name: "Avvisi" })).toBeVisible();
  const voce = menu(page).getByRole("link", { name: /^Avvisi/ });
  const daLeggere = page.getByText(/\d+ da leggere/);
  const n = (await daLeggere.count()) > 0 ? Number(/(\d+) da leggere/.exec((await daLeggere.first().textContent()) ?? "")?.[1]) : 0;
  // I dati dimostrativi hanno sempre avvisi da leggere (src/server/demo/area.test.ts) e il database
  // delle prove riparte da capo a ogni avvio del server (playwright.config.ts). Se sono già letti,
  // li ha letti questa prova in un giro precedente: sul server riusato fuori dalla CI la prova si
  // salta, e lo dice; in CI (dove il server non si riusa) fallisce, perché un secondo tentativo che
  // guardasse solo lo stato finale passerebbe senza aver controllato il contatore.
  test.skip(n === 0 && !process.env.CI, "Avvisi di Ivo già letti da un giro precedente: ferma il server delle prove, così .demo/e2e riparte da capo.");
  expect(n, "Ivo deve avere avvisi da leggere: il database delle prove riparte da capo a ogni avvio del server.").toBeGreaterThan(0);
  await expect(voce).toContainText(n === 1 ? "1 nuovo" : `${n} nuovi`);
  await page.getByRole("button", { name: "Segna tutti come letti" }).click();
  await expect(page.getByText("Avvisi segnati come letti")).toBeVisible();
  // Il menu si ridisegna subito: niente più numero, e nessun avviso da segnare.
  await expect(voce).not.toContainText(/nuov/);
  await expect(page.getByRole("button", { name: "Segna tutti come letti" })).toHaveCount(0);
  await expect(page.getByText(/\d+ da leggere/)).toHaveCount(0);
  // La pagina resta piena: gli avvisi letti restano, senza l'etichetta «Nuovo».
  await expect(page.getByRole("main").getByRole("listitem").first()).toBeVisible();
});

test("profilo: i suoi dati e come chiederci di cambiarli", async ({ page }) => {
  await entra(page, "investitore", "/area/profilo");
  await expect(page.getByRole("heading", { level: 1, name: "Profilo e sicurezza" })).toBeVisible();
  const dati = page.getByRole("region", { name: "Dati personali" });
  await expect(dati).toContainText("Ivo Investitore Esempio");
  await expect(dati).toContainText("investitore@esempio.test");
  await expect(dati.getByRole("link", { name: "Scrivici" })).toHaveAttribute("href", "https://ragonigroup.com/contatti");
});

test("non vede quello degli altri: stessa risposta per l'altrui e per ciò che non esiste", async ({ page }) => {
  await entra(page, "investitore");
  // Il contratto di Ingrid sta nell'operazione dell'asta, che è anche di Ivo: resta suo.
  const altrui = await page.request.get(`/documenti/${ACCORDO_INGRID}/apri`, { maxRedirects: 0 });
  const inventato = await page.request.get(`/documenti/${INVENTATO}/apri`, { maxRedirects: 0 });
  expect(altrui.status()).toBe(404);
  expect(inventato.status()).toBe(404);
  expect(await altrui.text()).toBe(await inventato.text());

  for (const id of [INVENTATO, "non-un-id"]) {
    const risposta = await page.goto(`/area/operazioni/${id}`);
    expect(risposta?.status()).toBe(404);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Pagina non trovata");
    // Dentro la sua area, con il suo menu e la strada per tornare.
    await expect(menu(page)).toBeVisible();
    await expect(page.getByRole("link", { name: "Torna alla panoramica" })).toHaveAttribute("href", "/area");
  }
});

test("le pagine interne lo rimandano alla sua area", async ({ page }) => {
  await entra(page, "investitore");
  for (const interna of ["/", "/mercato", "/investitori", "/cassa", `/operazioni/${ASTA}`]) {
    await page.goto(interna);
    await expect(page, interna).toHaveURL(/\/area$/);
    await expect(menu(page)).toBeVisible();
  }
});

test("giro dell'area: ogni pagina si apre senza errori e nessun link porta fuori dall'area", async ({ page }) => {
  test.setTimeout(10 * 60_000);
  await entra(page, "investitore");
  const esito = await giro(page, partenzeArea());
  console.log(`Pagine dell'area aperte: ${esito.aperte.length}\n${esito.aperte.join("\n")}`);
  // Le sei voci del menu più almeno la scheda di un'operazione.
  expect(esito.aperte.length).toBeGreaterThan(partenzeArea().length);
  expect(esito.aperte.filter((percorso) => !percorso.startsWith("/area"))).toEqual([]);
  expect(esito.rimaste).toEqual([]);
  expect(esito.problemi, esito.problemi.join("\n")).toEqual([]);
});

test("in inglese: la lingua scelta nel profilo vale per tutta l'area", async ({ page }) => {
  await entra(page, "investitore", "/area/profilo");
  try {
    const lingua = page.getByRole("region", { name: "Lingua" });
    await lingua.getByText("English", { exact: true }).click();
    await lingua.getByRole("button", { name: "Salva" }).click();
    await expect(page.getByText("Language saved")).toBeVisible();
    await expect(page.getByRole("heading", { level: 1, name: "Profile and security" })).toBeVisible();

    await menu(page).getByRole("link", { name: "Overview" }).click();
    await expect(page).toHaveURL(/\/area$/);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(/^Today you have .+ in two open deals\.$/);
    await expect(page.getByRole("region", { name: "At a glance" })).toBeVisible();
    await expect(page.locator("[lang='en']").first()).toBeVisible();

    await page.goto("/area/documenti");
    await expect(page.getByRole("heading", { level: 1, name: "Documents" })).toBeVisible();
    await expect(page.getByRole("link", { name: /^Download Contratto di prestito/ })).toBeVisible();

    // E un indirizzo che non è suo risponde nella sua lingua.
    const risposta = await page.goto(`/area/operazioni/${INVENTATO}`);
    expect(risposta?.status()).toBe(404);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Page not found");
  } finally {
    // Ivo torna all'italiano anche se la prova si ferma a metà: le altre contano su questo.
    await page.goto("/area/lingua?lingua=it&torna=/area/profilo");
  }
  await expect(page.getByRole("heading", { level: 1, name: "Profilo e sicurezza" })).toBeVisible();
});
