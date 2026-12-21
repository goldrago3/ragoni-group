// Il giro delle pagine: parte da alcune pagine, segue i link interni e apre una pagina per forma
// di indirizzo (gli uuid diventano «:id», i codici «:codice», i numeri «:n»). Per ognuna controlla
// che si apra davvero: risposta sotto 400, nessuna pagina «non trovata» o d'errore, nessun errore
// nel browser né del server (in sviluppo Next li mostra nella sua sovrapposizione), niente
// scorrimento orizzontale. Le prove fatte con Vitest non aprono le pagine: questo sì.
//
// Il giro interno parte dalla pagina d'inizio di ogni modulo del menu (partenzeInterne), così
// arriva a tutti anche se un modulo ha centinaia di pagine sorelle; quello dell'area parte dalle
// voci del menu dell'area e lo fa chi la usa (e2e/investitore*.spec.ts): gli interni da /area
// vengono rimandati al gestionale.
import type { Page } from "@playwright/test";
import { vociPerRuolo } from "../src/ui/navigazione";
import { vociArea } from "../src/ui/area/navigazione";

/** Indirizzi da non aprire: cambiano lo stato (uscita, lingua), scaricano file o sono di servizio. */
const ESCLUSI: readonly RegExp[] = [
  /^\/esci/,
  /^\/accedi/,
  /^\/accesso/,
  /^\/area\/lingua/,
  /^\/area\/riepilogo/,
  /^\/documenti\/[^/]+\/apri/,
  // Il file FatturaPA si scarica (content-disposition: attachment): page.goto su un download non
  // apre una pagina e Playwright lo tratta come un errore. Lo prova e2e/fatture.spec.ts.
  /^\/fatture\/[^/]+\/xml/,
  /^\/investitori\/[^/]+\/riepilogo/,
  /^\/api\//,
  /^\/kit/,
];

const UUID = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi;

/**
 * La forma di un indirizzo: una pagina per forma basta. I numeri contano come gli uuid: le voci
 * del registro attività (/impostazioni/registro/726) sono centinaia di pagine uguali, e prima
 * riempivano da sole metà del giro.
 */
export function forma(percorso: string): string {
  return percorso
    .replace(UUID, ":id")
    .replace(/\/[A-Z]{2,3}-\d{2,}(?=\/|$)/g, "/:codice")
    .replace(/\/\d+(?=\/|$)/g, "/:n");
}

export interface EsitoGiro {
  aperte: string[];
  problemi: string[];
  /** Le forme trovate e non aperte perché il giro è arrivato al massimo: devono essere zero. */
  rimaste: string[];
}

/** Le pagine d'inizio di ogni modulo del menu dell'amministratore, più quelle fuori dal menu. */
export function partenzeInterne(): string[] {
  const menu = vociPerRuolo("amministratore").flatMap((sezione) => sezione.voci.map((voce) => voce.href));
  return [...menu, "/cerca?q=esempio", "/sicurezza"];
}

/** Le voci del menu dell'area di un investitore (le stesse in ogni lingua). */
export function partenzeArea(): string[] {
  return vociArea("investitore", "it").map((voce) => voce.href);
}

/**
 * `saltare`: prefissi dei moduli non ancora costruiti, i cui link ci sono già (per esempio i
 * codici OP- che portano alle Operazioni). Si svuota man mano che i moduli arrivano.
 * `massimo`: le pagine oltre cui il giro si ferma, per non girare all'infinito se una forma
 * nuova di indirizzo moltiplica le pagine; quelle trovate e non aperte tornano in `rimaste`.
 */
export async function giro(page: Page, partenze: readonly string[], opzioni: { saltare?: readonly string[]; massimo?: number } = {}): Promise<EsitoGiro> {
  const { saltare = [], massimo = 400 } = opzioni;
  const daSaltare = (percorso: string) => saltare.some((prefisso) => percorso === prefisso || percorso.startsWith(`${prefisso}/`));
  const viste = new Set<string>();
  const coda = [...partenze];
  const aperte: string[] = [];
  const problemi: string[] = [];
  let erroriPagina: string[] = [];
  // Le violazioni della CSP si leggono dall'evento del browser, che dice quale elemento è stato
  // bloccato: quelle della sovrapposizione di sviluppo di Next (che non esiste in produzione) non
  // contano, tutte le altre sì.
  await page.addInitScript(() => {
    const registro: string[] = [];
    Object.defineProperty(window, "__violazioniCsp", { value: registro });
    document.addEventListener("securitypolicyviolation", (evento) => {
      const bersaglio = evento.target instanceof Element ? evento.target : null;
      if (bersaglio?.closest("nextjs-portal, [data-nextjs-dev-overlay]")) return;
      if (/next-devtools/.test(evento.sourceFile)) return;
      const elemento = bersaglio ? bersaglio.tagName.toLowerCase() : "documento";
      registro.push(`${evento.effectiveDirective} su ${elemento} (${evento.sourceFile}:${evento.lineNumber}) ${evento.sample}`.slice(0, 300));
    });
  });
  page.on("console", (messaggio) => {
    if (messaggio.type() !== "error") return;
    if (/favicon\.ico/.test(messaggio.location().url)) return;
    if (/Content Security Policy/.test(messaggio.text())) return;
    erroriPagina.push(messaggio.text().slice(0, 300));
  });
  page.on("pageerror", (errore) => erroriPagina.push(errore.message.slice(0, 300)));

  // Un errore del browser può arrivare dopo i controlli (l'idratazione di React finisce più
  // tardi): va alla pagina che l'ha dato, non alla successiva.
  let precedente: string | null = null;
  const erroriInRitardo = () => {
    if (precedente && erroriPagina.length > 0) problemi.push(`${precedente}: errori nel browser arrivati dopo i controlli: ${erroriPagina.join(" | ")}`);
  };

  while (coda.length > 0 && aperte.length < massimo) {
    const percorso = coda.shift() as string;
    const chiave = forma(percorso);
    if (viste.has(chiave)) continue;
    viste.add(chiave);
    if (daSaltare(percorso)) continue;
    erroriInRitardo();
    erroriPagina = [];
    const risposta = await page.goto(percorso, { waitUntil: "load" });
    aperte.push(percorso);
    const stato = risposta?.status() ?? 0;
    const segnala = (cosa: string) => problemi.push(`${percorso} (${chiave}): ${cosa}`);
    if (stato >= 400) segnala(`risposta ${stato}`);
    const titolo = page.getByRole("heading", { level: 1 }).first();
    const testoTitolo = (await titolo.count()) > 0 ? ((await titolo.textContent()) ?? "").trim() : "";
    if (!testoTitolo) segnala("nessun titolo h1");
    // Anche in inglese: l'area parla la lingua di chi la usa.
    if (/^(Pagina non trovata|Qualcosa non ha funzionato|Page not found)$/.test(testoTitolo)) segnala(`pagina «${testoTitolo}»`);
    // La sovrapposizione di Next (solo in sviluppo): errori del server e del browser.
    const problemiNext = await page.locator("nextjs-portal").getByText(/^\d+ Issues?$/).count();
    if (problemiNext > 0) segnala("Next segnala errori (sovrapposizione di sviluppo)");
    if (await page.getByRole("dialog", { name: /Error/ }).count()) segnala("finestra d'errore di Next aperta");
    if (erroriPagina.length > 0) segnala(`errori nel browser: ${erroriPagina.join(" | ")}`);
    erroriPagina = [];
    precedente = `${percorso} (${chiave})`;
    // Un link dentro un altro link: il browser li separa e React rifà la pagina nel browser.
    if (await page.locator("a a").count()) segnala("un link dentro un altro link");
    const violazioni = await page.evaluate(() => (window as unknown as { __violazioniCsp?: string[] }).__violazioniCsp ?? []);
    if (violazioni.length > 0) segnala(`CSP: ${violazioni.join(" | ")}`);
    const larghezze = await page.evaluate(() => ({ contenuto: document.documentElement.scrollWidth, finestra: window.innerWidth }));
    if (larghezze.contenuto > larghezze.finestra + 1) segnala(`più larga dello schermo (${larghezze.contenuto} px su ${larghezze.finestra})`);

    const collegamenti = await page.locator("a[href^='/']").evaluateAll((elementi) => elementi.map((a) => a.getAttribute("href") ?? ""));
    for (const href of collegamenti) {
      const nuovo = href.split("#")[0]?.split("?")[0] ?? "";
      if (!nuovo || ESCLUSI.some((regola) => regola.test(nuovo))) continue;
      if (!viste.has(forma(nuovo))) coda.push(nuovo);
    }
  }
  await page.waitForTimeout(1000);
  erroriInRitardo();
  const rimaste = [...new Set(coda.filter((percorso) => !daSaltare(percorso)).map(forma))].filter((f) => !viste.has(f));
  return { aperte, problemi, rimaste };
}

// Moduli non ancora costruiti o in costruzione: i loro link ci sono già. Si toglie una voce
// quando il modulo arriva (docs/PROGRESSO.md). Sono arrivati il cruscotto («/»), l'area, Ragoni
// Renovation e documenti, fatture e scadenze: il giro apre anche le loro pagine.
export const NON_ANCORA: readonly string[] = ["/sito/immobili", "/sito/progetti"];
