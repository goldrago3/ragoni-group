// La scadenza delle sessioni (ASVS V7.1.1, V7.3.1, V7.3.2), uguale per tutti i ruoli: la sessione
// finisce dopo 60 minuti senza attività e comunque 12 ore dopo l'accesso. La fa valere src/proxy.ts
// a ogni richiesta (tranne le rotte con un token loro), che chiude la sessione e manda all'accesso;
// utenteCorrente (src/server/contesto.ts) la ricontrolla per le richieste che il proxy lascia
// passare senza guardarle (il prefetch dei collegamenti). Qui c'è la logica, che si prova da sola.
//
// - L'ora dell'accesso viene dalla sessione e il browser non la può cambiare. Con Supabase è il
//   momento più vecchio nel claim «amr» del token, firmato da Supabase e verificato da getClaims():
//   resta lo stesso quando il token si rinnova. Nella modalità dimostrativa sta nel cookie della
//   sessione, firmato con GESTIONALE_SEGRETO insieme all'id della sessione.
// - L'ultima attività sta in un cookie HttpOnly firmato con GESTIONALE_SEGRETO (HMAC-SHA-256) e
//   legato alla sessione (session_id): cambiato, o copiato da un'altra sessione, non vale. Un cookie
//   che manca o non vale conta come «nessuna attività dopo l'accesso»: chi lo toglie o lo falsifica
//   non allunga la sessione, la accorcia.
// - Il cookie si riscrive al massimo una volta al minuto: un minuto d'errore su sessanta, e niente
//   Set-Cookie a ogni richiesta.
//
// Niente "server-only" né moduli di Node: lo importa anche il proxy. Le firme usano Web Crypto.

/**
 * Inattività massima. NIST SP 800-63B-4 indica per l'AAL2 (password più seconda verifica, il livello
 * di amministratore e soci) una nuova autenticazione dopo un'ora senza attività; la revisione
 * precedente (800-63B-3) diceva 30 minuti. Un'ora per tutti i ruoli: anche chi entra con la sola
 * password vede dati riservati, e un'ora basta a non far rientrare chi lavora in cantiere o al
 * telefono tra una pagina e l'altra.
 */
export const INATTIVITA_MASSIMA_SECONDI = 60 * 60;

/**
 * Durata massima della sessione, attiva o no. Per l'AAL2 la stessa norma chiede di rientrare almeno
 * ogni 24 ore (12 nella revisione precedente): qui 12, una giornata di lavoro, così una sessione non
 * resta aperta da un giorno all'altro su un computer o un telefono dimenticato.
 */
export const DURATA_MASSIMA_SECONDI = 12 * 60 * 60;

/** Ogni quanto, al massimo, si riscrive il cookie dell'ultima attività. */
export const AGGIORNAMENTO_ATTIVITA_SECONDI = 60;

export const COOKIE_ATTIVITA = "rg_attivita";

/** Il cookie della sessione della modalità dimostrativa (src/server/auth/demo.ts). */
export const COOKIE_DEMO = "rg_demo_sessione";

/**
 * Il segreto delle firme della modalità dimostrativa, fisso e dichiarato: firma solo sessioni di
 * persone inventate, su un computer di sviluppo. Lo usano segreto() (src/server/ambiente.ts) e il
 * proxy, che non può importare ambiente.ts.
 */
export const SEGRETO_DIMOSTRATIVO = "segreto-solo-per-la-modalita-dimostrativa-0000";

/** Il valore di «motivo» nell'indirizzo di /accesso dopo una sessione chiusa per scadenza. */
export const MOTIVO_SCADUTA = "scaduta";

const testo = new TextEncoder();
const FIRMA = /^[A-Za-z0-9_-]{43}$/;
const ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

let chiaveInMemoria: { segreto: string; chiave: Promise<CryptoKey> } | null = null;

function chiaveHmac(segreto: string): Promise<CryptoKey> {
  if (chiaveInMemoria?.segreto !== segreto) {
    const chiave = crypto.subtle.importKey("raw", testo.encode(segreto), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
    chiaveInMemoria = { segreto, chiave };
  }
  return chiaveInMemoria.chiave;
}

function base64url(byte: Uint8Array): string {
  let binario = "";
  for (const b of byte) binario += String.fromCharCode(b);
  return btoa(binario).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

/** HMAC-SHA-256 di «scopo:valore» in base64url: lo scopo separa le firme dei vari cookie. */
export async function firma(segreto: string, scopo: string, valore: string): Promise<string> {
  const byte = await crypto.subtle.sign("HMAC", await chiaveHmac(segreto), testo.encode(`${scopo}:${valore}`));
  return base64url(new Uint8Array(byte));
}

/** Confronto a tempo costante: il tempo della risposta non dice quanti caratteri erano giusti. */
function uguali(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diversi = 0;
  for (let i = 0; i < a.length; i++) diversi |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diversi === 0;
}

/** La firma ricevuta è quella di «scopo:valore»? Lo usa anche il permesso della password (permesso-password.ts). */
export async function firmaValida(segreto: string, scopo: string, valore: string, ricevuta: string): Promise<boolean> {
  return FIRMA.test(ricevuta) && uguali(await firma(segreto, scopo, valore), ricevuta);
}

/** Adesso, in secondi (come i timestamp del token). */
export function adesso(): number {
  return Math.floor(Date.now() / 1000);
}

/**
 * L'ora dell'accesso dal claim «amr» di Supabase: un elenco di { method, timestamp }, uno per ogni
 * metodo usato nella sessione (password, poi codice TOTP...). Il più vecchio è l'accesso. null se il
 * claim manca o non ha questa forma: la sessione allora si considera scaduta.
 */
export function oraAccessoDaAmr(amr: unknown): number | null {
  if (!Array.isArray(amr)) return null;
  const istanti = amr
    .map((voce: unknown) => (typeof voce === "object" && voce !== null ? (voce as { timestamp?: unknown }).timestamp : undefined))
    .filter((t): t is number => typeof t === "number" && Number.isSafeInteger(t) && t > 0);
  return istanti.length > 0 ? Math.min(...istanti) : null;
}

/**
 * La sessione è nata scrivendo la password? Nel claim «amr» di Supabase c'è allora il metodo
 * «password», che resta quando il token si rinnova e quando si aggiunge il codice dell'app («totp»).
 * Una sessione aperta dal link di un'email (invito, recupero, link magico) ha «otp», «recovery»,
 * «invite» o «magiclink»; altri accessi che il gestionale non offre hanno il loro nome. Conta solo
 * la presenza di «password»: tutto il resto, anche un claim che manca o ha un'altra forma, vale
 * «non dalla password» (SICUREZZA.md, lacuna C38).
 */
export function conPasswordDaAmr(amr: unknown): boolean {
  return (
    Array.isArray(amr) &&
    amr.some((voce: unknown) => typeof voce === "object" && voce !== null && (voce as { method?: unknown }).method === "password")
  );
}

/** Il valore del cookie dell'ultima attività: «istante.firma», con la firma legata alla sessione. */
export async function valoreCookieAttivita(segreto: string, sessioneId: string, istante: number): Promise<string> {
  return `${istante}.${await firma(segreto, "attivita", `${sessioneId}.${istante}`)}`;
}

/** L'ultima attività scritta nel cookie, se il cookie è di questa sessione e nessuno l'ha cambiato. */
export async function leggiCookieAttivita(segreto: string, sessioneId: string, valore: string | undefined): Promise<number | null> {
  const parti = /^(\d{1,12})\.([A-Za-z0-9_-]+)$/.exec(valore ?? "");
  if (!parti || !sessioneId) return null;
  const [, istante = "", ricevuta = ""] = parti;
  return (await firmaValida(segreto, "attivita", `${sessioneId}.${istante}`, ricevuta)) ? Number(istante) : null;
}

/** Il cookie della sessione dimostrativa: id della sessione, ora dell'accesso e firma di tutti e due. */
export async function valoreCookieDemo(segreto: string, id: string, accessoIl: number): Promise<string> {
  return `${id}.${accessoIl}.${await firma(segreto, "sessione", `${id}.${accessoIl}`)}`;
}

/** Id e ora dell'accesso della sessione dimostrativa, se il cookie è firmato da noi. */
export async function leggiCookieDemo(segreto: string, valore: string | undefined): Promise<{ id: string; accessoIl: number } | null> {
  const parti = /^([0-9a-f-]{36})\.(\d{1,12})\.([A-Za-z0-9_-]+)$/.exec(valore ?? "");
  if (!parti) return null;
  const [, id = "", accesso = "", ricevuta = ""] = parti;
  if (!ID.test(id) || !(await firmaValida(segreto, "sessione", `${id}.${accesso}`, ricevuta))) return null;
  return { id, accessoIl: Number(accesso) };
}

export type Valutazione =
  | { scaduta: false; /** Il cookie dell'ultima attività va riscritto con l'ora di adesso. */ aggiornaAttivita: boolean }
  | { scaduta: true; motivo: "inattivita" | "durata" | "incompleta" };

/**
 * Decide se la sessione è ancora valida. `ultimaAttivita` è quella del cookie (null se manca o non
 * vale): senza, l'ultima attività nota è l'accesso. Un'attività prima dell'accesso o nel futuro
 * (orologi un po' diversi tra i server) si riporta dentro l'intervallo.
 */
export function valutaSessione(ora: number, accessoIl: number, ultimaAttivita: number | null): Valutazione {
  if (ora - accessoIl >= DURATA_MASSIMA_SECONDI) return { scaduta: true, motivo: "durata" };
  const ultima = ultimaAttivita === null ? accessoIl : Math.min(Math.max(ultimaAttivita, accessoIl), ora);
  if (ora - ultima >= INATTIVITA_MASSIMA_SECONDI) return { scaduta: true, motivo: "inattivita" };
  return { scaduta: false, aggiornaAttivita: ultimaAttivita === null || ora - ultimaAttivita >= AGGIORNAMENTO_ATTIVITA_SECONDI };
}

/**
 * Il controllo intero, uguale nel proxy e nel server: id della sessione e ora dell'accesso (dalla
 * sessione) più il cookie dell'ultima attività così come arriva dal browser. Una sessione che non
 * dice quando è cominciata, o senza id a cui legare il cookie, non si tiene aperta.
 */
export async function controllaSessione(
  segreto: string,
  sessione: { id: string; accessoIl: number | null },
  cookieAttivita: string | undefined,
  ora: number = adesso(),
): Promise<Valutazione> {
  if (!sessione.id || sessione.accessoIl === null) return { scaduta: true, motivo: "incompleta" };
  const ultima = await leggiCookieAttivita(segreto, sessione.id, cookieAttivita);
  return valutaSessione(ora, sessione.accessoIl, ultima);
}
