// La password scelta senza scrivere quella attuale (SICUREZZA.md, lacuna C24): si può solo nella
// sessione aperta da un link dell'email, invito o recupero, finché vale il permesso che il server
// scrive in quel momento. Con una sessione normale le due pagine non si aprono; senza il permesso
// l'azione rifiuta anche a chi ha la pagina già aperta; salvata la password si esce da tutti i
// dispositivi e si rientra con quella nuova.
//
// E la sessione che il link apre (lacuna C38) serve a scegliere la password, non a lavorare: nel
// gestionale si entra con la password. Chi ha l'app di autenticazione scrive il codice prima di
// scegliere la password nuova, e di nuovo quando rientra.
//
// La persona è inventata e nasce qui, da un invito: le persone della dimostrazione tengono la loro
// password, che serve agli altri file di prove.
import { expect, test, type Browser, type Page } from "@playwright/test";
import { COOKIE_PERMESSO_PASSWORD } from "../src/server/auth/permesso-password";
import { COOKIE_DEMO } from "../src/server/auth/scadenza";
import { codiceNuovo, entra, ipDiProva, messaggio, scriviCredenziali } from "./aiuto";

test.use(ipDiProva(43));
// Le prove qui sotto sono una storia sola: l'invito, il primo accesso, due recuperi, l'app di
// autenticazione e un terzo recupero. Tre recuperi in un quarto d'ora sono il massimo per un'email:
// un quarto, in questo file, vuole un'altra persona.
test.describe.configure({ mode: "serial" });

const LINK_SCADUTO = "Il link non è valido o è scaduto. Chiedine uno nuovo.";
const INVITO_SCADUTO = "Il link dell'invito non è valido o è scaduto. Chiedi un nuovo invito.";

// Un indirizzo nuovo a ogni giro: in locale il server delle prove può restare acceso tra un giro e l'altro.
const EMAIL = `nora.c24.${Date.now()}@esempio.test`;
const NOME = "Nora Invitata Finta";
const PRIMA_PASSWORD = "tre gatti sul tetto di casa";
const SECONDA_PASSWORD = "quattro barche nel porto vecchio";
const TERZA_PASSWORD = "sei fari accesi lungo la costa";

/** La chiave dell'app di autenticazione che la persona attiva più sotto: da lì si calcolano i codici. */
let chiaveApp = "";
/** Un codice vale una volta sola: se serve, aspetta quello dopo. */
const codiceApp = () => codiceNuovo(chiaveApp, EMAIL);

/** Un browser pulito, come quello di chi apre il link dall'email: nessuna sessione, nessun cookie. */
async function browserPulito(browser: Browser): Promise<Page> {
  const contesto = await browser.newContext();
  return contesto.newPage();
}

const cookieDi = async (page: Page, nome: string) => (await page.context().cookies()).find((cookie) => cookie.name === nome);
const permesso = (page: Page) => cookieDi(page, COOKIE_PERMESSO_PASSWORD);
/** Il cookie della sessione, nella dimostrazione. */
const sessione = (page: Page) => cookieDi(page, COOKIE_DEMO);

/** La sessione di un link dell'email non apre le pagine di lavoro: si finisce all'accesso, come senza sessione. */
async function nonEntra(page: Page, pagina: string): Promise<void> {
  await page.goto(pagina);
  await expect(page).toHaveURL(new RegExp(`/accesso\\?da=${encodeURIComponent(pagina)}$`));
  await expect(page.getByRole("heading", { name: "Accedi" })).toBeVisible();
}

async function scriviPasswordNuova(page: Page, password: string): Promise<void> {
  await page.getByLabel("Password nuova").fill(password);
  await page.getByLabel("Ripeti la password").fill(password);
  await page.getByRole("button", { name: "Salva la password" }).click();
}

/** Chiede il link di recupero e lo apre con il suo pulsante (in dimostrazione il link è sulla pagina). */
async function apriLinkDiRecupero(page: Page): Promise<void> {
  await page.goto("/accesso/recupero");
  await page.getByLabel("Email").fill(EMAIL);
  await page.getByRole("button", { name: "Mandami il link" }).click();
  await page.getByRole("link", { name: "Apri il link per la password nuova" }).click();
  await expect(page).toHaveURL(/\/accesso\/nuova-password\?token_hash=/);
  await page.getByRole("button", { name: "Continua" }).click();
}

/** Il recupero di chi non ha l'app di autenticazione: dal link alla pagina della scelta. */
async function apriRecupero(page: Page): Promise<void> {
  await apriLinkDiRecupero(page);
  await expect(page).toHaveURL(/\/accesso\/nuova-password\/scegli$/);
  await expect(page.getByRole("heading", { name: "Scegli la password nuova" })).toBeVisible();
}

test("con una sessione normale le pagine della password senza quella attuale non si aprono", async ({ page }) => {
  await entra(page, "tecnico", "/sicurezza");

  await page.goto("/accesso/nuova-password/scegli");
  await expect(page).toHaveURL(/\/accesso\/nuova-password\?errore=link$/);
  await expect(messaggio(page)).toContainText(LINK_SCADUTO);
  await expect(page.getByLabel("Password nuova")).toHaveCount(0);

  await page.goto("/accesso/invito/password");
  await expect(page).toHaveURL(/\/accesso\/invito\?errore=link$/);
  await expect(messaggio(page)).toContainText(INVITO_SCADUTO);
  await expect(page.getByLabel("Password nuova")).toHaveCount(0);

  // La sessione resta quella di prima: da Sicurezza la password si cambia scrivendo quella attuale.
  await page.goto("/sicurezza");
  await expect(page.getByRole("heading", { name: "Sicurezza", level: 1 })).toBeVisible();
  await expect(page.getByLabel("Password attuale")).toBeVisible();
});

test("invito: il link apre la scelta della password, poi si entra con email e password", async ({ page, browser }) => {
  // L'amministratore invita una collaboratrice: in dimostrazione il link compare da copiare.
  await entra(page, "amministratore", "/impostazioni/utenti/invita");
  await page.getByLabel("Email").fill(EMAIL);
  await page.getByLabel("Nome e cognome").fill(NOME);
  await page.getByRole("radio", { name: /^Collaboratore/ }).check();
  await page.getByRole("button", { name: "Manda l'invito" }).click();
  const link = (await page.getByLabel("Link dell'invito").innerText()).trim();
  expect(link).toMatch(/\/accesso\/invito\?token_hash=.+&type=invite$/);

  // Chi riceve il link lo apre in un browser suo.
  const sua = await browserPulito(browser);
  await sua.goto(link);
  await sua.getByRole("button", { name: "Continua" }).click();
  await expect(sua).toHaveURL(/\/accesso\/invito\/password$/);
  await expect(sua.getByText(`Per ${EMAIL}.`)).toBeVisible();
  // Il permesso è un cookie che JavaScript non legge e che non parte dalle richieste di altri siti.
  expect(await permesso(sua)).toMatchObject({ httpOnly: true, sameSite: "Lax", path: "/" });
  expect(await sua.evaluate(() => document.cookie)).not.toContain(COOKIE_PERMESSO_PASSWORD);

  await scriviPasswordNuova(sua, PRIMA_PASSWORD);
  await expect(sua).toHaveURL(/\/accesso\?esito=invito-accettato$/);
  await expect(sua.getByText("Password salvata. Entra con la tua email e la password scelta.")).toBeVisible();
  // Il permesso è consumato e la sessione del link è chiusa: prima di lavorare si entra davvero.
  expect(await permesso(sua)).toBeUndefined();
  await sua.goto("/cantieri");
  await expect(sua).toHaveURL(/\/accesso\?da=%2Fcantieri$/);
  await sua.goto("/accesso/invito/password");
  await expect(sua).toHaveURL(/\/accesso\/invito\?errore=link$/);

  await sua.goto("/accesso");
  await scriviCredenziali(sua, EMAIL, PRIMA_PASSWORD);
  await expect(sua).toHaveURL(/\/cantieri$/);
  await sua.context().close();
});

test("recupero: la sessione del link serve solo a scegliere la password, e senza il suo permesso nemmeno a quello", async ({ browser }) => {
  const sua = await browserPulito(browser);
  await apriRecupero(sua);
  expect(await permesso(sua)).toMatchObject({ httpOnly: true, sameSite: "Lax", path: "/" });
  expect(await sessione(sua)).toBeDefined();

  await test.step("non apre il gestionale: lì si entra con la password", async () => {
    await nonEntra(sua, "/cantieri");
    await nonEntra(sua, "/sicurezza");
    // Nemmeno la pagina dove si attiva un'app di autenticazione: basterebbe la casella di posta per metterci la propria.
    await sua.goto("/accesso/mfa");
    await expect(sua).toHaveURL(/\/accesso\?errore=sessione$/);
    // Senza app non c'è un codice da scrivere: la seconda verifica rimanda alla scelta, che funziona ancora.
    await sua.goto("/accesso/verifica");
    await expect(sua).toHaveURL(/\/accesso\/nuova-password\/scegli$/);
    await expect(sua.getByLabel("Password nuova")).toBeVisible();
    expect(await sessione(sua)).toBeDefined();
  });

  // Il permesso sparisce (scaduto, o tolto a mano): la sessione del link da sola non serve più a niente.
  await sua.context().clearCookies({ name: COOKIE_PERMESSO_PASSWORD });
  await scriviPasswordNuova(sua, "cinque lune sopra il mare calmo");
  await expect(sua).toHaveURL(/\/accesso\/nuova-password\?errore=link$/);
  await expect(messaggio(sua)).toContainText(LINK_SCADUTO);
  // Al rifiuto si chiude: nel browser non resta nemmeno il suo cookie.
  expect(await sessione(sua)).toBeUndefined();
  // Nemmeno riaprendo la pagina: senza permesso non c'è il modulo.
  await sua.goto("/accesso/nuova-password/scegli");
  await expect(sua).toHaveURL(/\/accesso\/nuova-password\?errore=link$/);
  await sua.context().close();

  // La password è rimasta quella di prima.
  const altra = await browserPulito(browser);
  await altra.goto("/accesso");
  await scriviCredenziali(altra, EMAIL, PRIMA_PASSWORD);
  await expect(altra).toHaveURL(/\/cantieri$/);
  await altra.context().close();
});

test("recupero: salvata la password si esce da tutti i dispositivi e si rientra con quella nuova", async ({ browser }) => {
  // Un altro dispositivo della stessa persona, già dentro con la password di prima.
  const telefono = await browserPulito(browser);
  await telefono.goto("/accesso");
  await scriviCredenziali(telefono, EMAIL, PRIMA_PASSWORD);
  await expect(telefono).toHaveURL(/\/cantieri$/);

  const sua = await browserPulito(browser);
  await apriRecupero(sua);
  await expect(sua.getByText("Salvandola esci da tutti i dispositivi")).toBeVisible();
  await scriviPasswordNuova(sua, SECONDA_PASSWORD);
  await expect(sua).toHaveURL(/\/accesso\?esito=password-cambiata$/);
  await expect(sua.getByText("Password cambiata. Entra con quella nuova.")).toBeVisible();
  expect(await permesso(sua)).toBeUndefined();

  // Fuori anche dall'altro dispositivo e dalla sessione del link.
  await telefono.goto("/cantieri");
  await expect(telefono).toHaveURL(/\/accesso\?/);
  await telefono.context().close();
  await sua.goto("/cantieri");
  await expect(sua).toHaveURL(/\/accesso\?da=%2Fcantieri$/);

  // La password di prima non vale più; quella nuova sì.
  await sua.goto("/accesso");
  await scriviCredenziali(sua, EMAIL, PRIMA_PASSWORD);
  await expect(messaggio(sua)).toContainText("Email o password non corretti.");
  await scriviCredenziali(sua, EMAIL, SECONDA_PASSWORD);
  await expect(sua).toHaveURL(/\/cantieri$/);
  await sua.context().close();
});

test("chi è entrato con la password attiva l'app di autenticazione", async ({ browser }) => {
  const sua = await browserPulito(browser);
  await sua.goto("/accesso");
  await scriviCredenziali(sua, EMAIL, SECONDA_PASSWORD);
  await expect(sua).toHaveURL(/\/cantieri$/);

  await sua.goto("/accesso/mfa");
  await sua.getByRole("button", { name: "Inizia" }).click();
  chiaveApp = (await sua.locator("p", { hasText: /^[A-Z2-7]{4}( [A-Z2-7]{1,4})+$/ }).first().innerText()).replace(/\s+/g, "");
  expect(chiaveApp.length).toBeGreaterThanOrEqual(16);
  await sua.getByLabel("Codice di 6 cifre").fill(await codiceApp());
  await sua.getByRole("button", { name: "Attiva" }).click();
  await expect(sua).toHaveURL(/\/cantieri$/);
  await sua.context().close();
});

test("recupero con l'app di autenticazione: prima il codice, poi la password nuova, e nel gestionale si entra solo dopo", async ({ browser }) => {
  const sua = await browserPulito(browser);
  await apriLinkDiRecupero(sua);
  // Il link dell'email da solo non basta a scegliere la password: prima il codice dell'app.
  await expect(sua).toHaveURL(/\/accesso\/verifica\?da=%2Faccesso%2Fnuova-password%2Fscegli$/);
  await expect(sua.getByRole("heading", { name: "Seconda verifica" })).toBeVisible();
  await nonEntra(sua, "/cantieri");
  await sua.goto("/accesso/nuova-password/scegli");
  await expect(sua).toHaveURL(/\/accesso\/verifica\?da=%2Faccesso%2Fnuova-password%2Fscegli$/);

  await sua.getByLabel("Codice di 6 cifre").fill(await codiceApp());
  await sua.getByRole("button", { name: "Conferma" }).click();
  await expect(sua).toHaveURL(/\/accesso\/nuova-password\/scegli$/);
  await expect(sua.getByRole("heading", { name: "Scegli la password nuova" })).toBeVisible();

  // Con il codice scritto resta la sessione di un link: nel gestionale non entra, e il codice non lo richiede due volte.
  await nonEntra(sua, "/cantieri");
  await sua.goto("/accesso/verifica");
  await expect(sua).toHaveURL(/\/accesso\/nuova-password\/scegli$/);

  await scriviPasswordNuova(sua, TERZA_PASSWORD);
  await expect(sua).toHaveURL(/\/accesso\?esito=password-cambiata$/);
  expect(await permesso(sua)).toBeUndefined();
  await nonEntra(sua, "/cantieri");

  // Si rientra con la password nuova e, come sempre, con il codice.
  await sua.goto("/accesso");
  await scriviCredenziali(sua, EMAIL, TERZA_PASSWORD);
  await expect(sua.getByRole("heading", { name: "Seconda verifica" })).toBeVisible();
  await sua.getByLabel("Codice di 6 cifre").fill(await codiceApp());
  await sua.getByRole("button", { name: "Conferma" }).click();
  await expect(sua).toHaveURL(/\/cantieri$/);
  await sua.context().close();
});
