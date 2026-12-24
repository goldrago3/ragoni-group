// Prima di ogni pagina: Content Security Policy con un nonce nuovo per richiesta, controllo
// dell'origine sulle richieste che scrivono (difesa dal CSRF, oltre a quella delle Server
// Actions di Next), rinnovo della sessione di Supabase Auth nei cookie e scadenza delle sessioni:
// 60 minuti senza attività, 12 ore al massimo (le regole in src/server/auth/scadenza.ts).
//
// Il proxy non decide chi può vedere cosa: lo fanno le pagine, le azioni e le policy del
// database. Qui si manda al login chi non ha una sessione o ce l'ha scaduta (tranne che dalle
// pagine dei link delle email, che si aprono senza la sessione vecchia: PAGINE_DEI_LINK).
import { NextResponse, type NextRequest } from "next/server";
import { createServerClient, type CookieOptions } from "@supabase/ssr";
import { COOKIE_PERMESSO_PASSWORD } from "@/server/auth/permesso-password";
import {
  adesso,
  controllaSessione,
  COOKIE_ATTIVITA,
  COOKIE_DEMO,
  DURATA_MASSIMA_SECONDI,
  leggiCookieDemo,
  MOTIVO_SCADUTA,
  oraAccessoDaAmr,
  SEGRETO_DIMOSTRATIVO,
  valoreCookieAttivita,
} from "@/server/auth/scadenza";

// «/accedi» è l'indirizzo del bottone «Accedi» del sito pubblico: rimanda ad /accesso.
// «/founder» è l'ingresso riservato, fuori dai menu del sito: rimanda ad /accesso anche lui.
const PUBBLICHE = ["/accesso", "/accedi", "/founder", "/api/salute"];
/**
 * Le rotte con un token loro (intestazione del server MCP, segreto del cron, link firmati
 * dell'archivio dimostrativo; il controllo di salute non ne vuole): la sessione del browser non
 * c'entra, quindi né rinnovo né scadenza.
 */
const CON_TOKEN_PROPRIO = ["/api/mcp", "/api/conservazione", "/api/salute", "/api/archivio"];
const SENZA_CONTROLLO_ORIGINE = ["/api/mcp"];
/**
 * Le pagine dei link delle email (invito e password nuova, con token_hash e type nell'indirizzo) e
 * quella per chiedere un link nuovo: nessuna ha bisogno della sessione di prima. I cookie di
 * Supabase restano per mesi e il rinnovo tiene l'ora dell'accesso, quindi chi è entrato tempo fa
 * senza premere «Esci» arriva qui con una sessione scaduta: mandarlo all'accesso come dalle altre
 * pagine perderebbe il link (la persona leggerebbe «sessione scaduta» invece di scegliere la
 * password). La sessione vecchia si chiude lo stesso e la pagina si apre con l'indirizzo intero.
 */
const PAGINE_DEI_LINK = ["/accesso/invito", "/accesso/nuova-password", "/accesso/recupero"];
/** Le intestazioni che il proxy scrive per le pagine: quelle mandate dal browser non passano mai. */
const INTESTAZIONI_INTERNE = ["x-nonce", "x-percorso", "content-security-policy"];
/**
 * Alla scadenza della sessione il browser butta cache e cookie (V14.3.1), non la memoria del sito.
 * Lì il sopralluogo tiene le foto non ancora caricate (IndexedDB, 14 giorni) e le bozze del taccuino
 * (localStorage, 7 giorni), ciascuna legata a chi l'ha fatta (src/lib/sul-telefono.ts): chi ha
 * lavorato a lungo senza rete e trova la sessione scaduta deve ritrovarle dopo essere rientrato.
 * «storage» resta all'uscita volontaria (/esci), che prima avvisa se c'è lavoro in sospeso, anche
 * quando la sessione è già scaduta (uscitaSenzaSessione).
 * I cookie della sessione chiudiSessione li toglie già uno per uno; «cookies» vale per tutto il
 * dominio registrabile (ragonigroup.com e i sottodomini, non solo app.) e il sito pubblico oggi non
 * scrive cookie (DECISIONI.md).
 */
const DATI_DEL_SITO = '"cache", "cookies"';
/** All'uscita chiesta dalla persona, anche la memoria del sito: come src/app/esci/route.ts (uscitaSenzaSessione). */
const DATI_DEL_SITO_ALL_USCITA = '"cache", "cookies", "storage"';
/**
 * La CSP delle risposte che non sono pagine (il prefetch): solo frame-ancestors (V3.4.6).
 * next.config.ts scrive la stessa solo per i percorsi che il proxy non vede.
 */
const CSP_SENZA_PAGINA = "frame-ancestors 'none'";
/** Le risposte che scrivono cookie di sessione non si conservano in nessuna cache (come vuole @supabase/ssr). */
const SENZA_CACHE: Record<string, string> = {
  "cache-control": "private, no-cache, no-store, must-revalidate, max-age=0",
  expires: "0",
  pragma: "no-cache",
};
/** Come OPZIONI_COOKIE di src/server/auth/supabase.ts: mai leggibili da JavaScript, HTTPS in produzione. */
const OPZIONI_COOKIE = {
  httpOnly: true,
  secure: process.env.NODE_ENV === "production",
  sameSite: "lax",
  path: "/",
} as const;

interface Scrittura {
  nome: string;
  /** "" con maxAge 0 toglie il cookie. */
  valore: string;
  opzioni: CookieOptions;
}

interface SessioneProxy {
  id: string;
  /** L'ora dell'accesso, in secondi; null se la sessione non lo dice. */
  accessoIl: number | null;
  /** L'uscita da Supabase (revoca del refresh token); i cookie li toglie comunque il proxy. */
  esci(): Promise<void>;
}

function costruisciCsp(nonce: string): string {
  const sviluppo = process.env.NODE_ENV === "development";
  const supabase = process.env.NEXT_PUBLIC_SUPABASE_URL ? new URL(process.env.NEXT_PUBLIC_SUPABASE_URL).origin : "";
  return [
    "default-src 'self'",
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'${sviluppo ? " 'unsafe-eval'" : ""}`,
    // In sviluppo Next inserisce gli stili da JavaScript; in produzione sono file.
    `style-src 'self' 'nonce-${nonce}'${sviluppo ? " 'unsafe-inline'" : ""}`,
    `img-src 'self' blob: data:${supabase ? ` ${supabase}` : ""}`,
    `media-src 'self' blob:${supabase ? ` ${supabase}` : ""}`,
    "font-src 'self'",
    `connect-src 'self'${supabase ? ` ${supabase}` : ""}`,
    "object-src 'none'",
    "base-uri 'none'",
    "form-action 'self'",
    "frame-ancestors 'none'",
    "frame-src 'none'",
    "worker-src 'self' blob:",
    "manifest-src 'self'",
    ...(sviluppo ? [] : ["upgrade-insecure-requests"]),
  ].join("; ");
}

/** Il nonce della CSP: 16 byte (128 bit) da un generatore sicuro, in base64 (V11.5.1). */
function nuovoNonce(): string {
  return btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(16))));
}

/** L'origine ammessa: quella configurata, altrimenti quella della richiesta stessa. */
function origineAmmessa(request: NextRequest): string {
  if (process.env.GESTIONALE_URL) return new URL(process.env.GESTIONALE_URL).origin;
  return request.nextUrl.origin;
}

/** Il percorso è `base` o sta sotto (`/api/mcp` sì, `/api/mcpx` no). */
function sotto(percorso: string, base: string): boolean {
  return percorso === base || percorso.startsWith(`${base}/`);
}

function demo(): boolean {
  return process.env.GESTIONALE_DEMO === "1" && process.env.NODE_ENV !== "production";
}

/** Lo stesso segreto di segreto() in src/server/ambiente.ts (il proxy legge da process.env). */
function segretoFirme(): string | null {
  return process.env.GESTIONALE_SEGRETO || (demo() ? SEGRETO_DIMOSTRATIVO : null);
}

/** Le intestazioni della richiesta senza quelle che solo il proxy può scrivere. */
function senzaInterne(origine: Headers): Headers {
  const intestazioni = new Headers(origine);
  for (const nome of INTESTAZIONI_INTERNE) intestazioni.delete(nome);
  return intestazioni;
}

function rifiuta(stato: number, testo: string): NextResponse {
  return new NextResponse(testo, {
    status: stato,
    headers: {
      "content-type": "text/plain; charset=utf-8",
      // Anche il rifiuto non si mostra dentro le pagine di altri siti (V3.4.6).
      "content-security-policy": "default-src 'none'; frame-ancestors 'none'",
    },
  });
}

/**
 * Manda a un'altra pagina. Una Server Action chiamata dal browser (intestazione next-action) aspetta
 * il rimando in x-action-redirect, come lo scrive Next: con un 303 fetch lo seguirebbe e riceverebbe
 * una pagina al posto della risposta dell'azione. Le altre richieste, anche i moduli mandati senza
 * JavaScript, ricevono un 303: dopo una POST si arriva con una GET.
 */
function rimando(request: NextRequest, destinazione: string): NextResponse {
  if (request.method === "POST" && request.headers.has("next-action")) {
    return new NextResponse(null, {
      status: 200,
      headers: { "x-action-redirect": `${destinazione};replace`, "content-type": "text/plain; charset=utf-8" },
    });
  }
  return NextResponse.redirect(new URL(destinazione, request.nextUrl.origin), 303);
}

/**
 * Dove va chi ha la sessione scaduta (già chiusa): /accesso con il motivo (la pagina lo spiega) e
 * la pagina da cui veniva, per tornarci dopo. null = la pagina chiesta si apre, senza la sessione:
 * l'accesso con il motivo (è già lì) e, in lettura, le pagine dei link. Chi scrive da una pagina
 * dei link (il suo pulsante, da una scheda rimasta aperta) ci torna con la query intera: il link
 * non si perde, e la GET che segue si apre comunque, senza rimandi in cerchio.
 */
function indirizzoScaduta(request: NextRequest, legge: boolean): string | null {
  const percorso = request.nextUrl.pathname;
  // «Esci» con la sessione scaduta: non qui, lo chiude uscitaSenzaSessione.
  if (percorso === "/esci" && request.method === "POST") return null;
  if (percorso === "/accesso" && request.nextUrl.searchParams.get("motivo") === MOTIVO_SCADUTA) return null;
  if (PAGINE_DEI_LINK.some((p) => sotto(percorso, p))) return legge ? null : `${percorso}${request.nextUrl.search}`;
  const da = sotto(percorso, "/accesso")
    ? request.nextUrl.searchParams.get("da")
    : percorso === "/" || percorso === "/esci" || percorso.startsWith("/api/")
      ? null
      : percorso;
  return `/accesso?motivo=${MOTIVO_SCADUTA}${da ? `&da=${encodeURIComponent(da.slice(0, 300))}` : ""}`;
}

/**
 * «Esci» (POST /esci) quando la sessione non c'è più: scaduta e chiusa qui, o chiusa prima da
 * un'altra scheda. La route non la vedrebbe (si andrebbe all'accesso senza buttare la memoria del
 * sito), ma la persona ha chiesto di uscire e il dialogo le ha appena detto che foto e bozze non
 * inviate si cancellano: si risponde come la route, memoria compresa, con l'esito dell'uscita.
 * «Esci da tutti i dispositivi» senza sessione non si può fare (non si sa più chi è): dopo
 * l'accesso si torna a Sicurezza, per ripeterlo.
 */
async function uscitaSenzaSessione(
  request: NextRequest,
  scritture: Scrittura[],
  cache: Record<string, string>,
  csp: string,
  scaduta: boolean,
): Promise<NextResponse> {
  let ovunque = false;
  try {
    ovunque = (await request.formData()).get("ovunque") === "1";
  } catch {
    // Un corpo che non è un modulo vale «solo questo dispositivo», come nella route.
  }
  const destinazione = ovunque
    ? `/accesso?${scaduta ? `motivo=${MOTIVO_SCADUTA}&` : ""}da=${encodeURIComponent("/sicurezza")}`
    : "/accesso?esito=uscito";
  const risposta = concludi(rimando(request, destinazione), scritture, cache, csp, false);
  risposta.headers.set("clear-site-data", DATI_DEL_SITO_ALL_USCITA);
  return risposta;
}

/** La sessione di Supabase Auth: getClaims verifica il token e, se serve, lo rinnova nei cookie. */
async function sessioneSupabase(
  request: NextRequest,
  url: string,
  chiave: string,
  scritture: Scrittura[],
  cache: Record<string, string>,
): Promise<SessioneProxy | null> {
  const supabase = createServerClient(url, chiave, {
    cookies: {
      getAll: () => request.cookies.getAll(),
      setAll: (daImpostare, intestazioni) => {
        for (const { name, value, options } of daImpostare) {
          // Anche nella richiesta: la pagina deve vedere i token rinnovati (o tolti).
          if (value) request.cookies.set(name, value);
          else request.cookies.delete(name);
          scritture.push({ nome: name, valore: value, opzioni: options });
        }
        Object.assign(cache, intestazioni);
      },
    },
  });
  const { data } = await supabase.auth.getClaims();
  const claims = data?.claims as Record<string, unknown> | undefined;
  if (!claims?.sub) return null;
  return {
    id: typeof claims.session_id === "string" ? claims.session_id : "",
    accessoIl: oraAccessoDaAmr(claims.amr),
    esci: async () => {
      await supabase.auth.signOut({ scope: "local" });
    },
  };
}

async function leggiSessione(request: NextRequest, scritture: Scrittura[], cache: Record<string, string>): Promise<SessioneProxy | null> {
  if (demo()) {
    // La sessione dimostrativa vive nel suo cookie firmato, con l'ora dell'accesso dentro.
    const segreto = segretoFirme();
    const letta = segreto ? await leggiCookieDemo(segreto, request.cookies.get(COOKIE_DEMO)?.value) : null;
    return letta ? { id: letta.id, accessoIl: letta.accessoIl, esci: async () => {} } : null;
  }
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const chiave = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  return url && chiave ? sessioneSupabase(request, url, chiave, scritture, cache) : null;
}

/**
 * Uscita locale (solo questa sessione) e via tutti i cookie della sessione, dalla risposta e dalla
 * richiesta: anche il permesso di scegliere la password, che vale solo per la sessione che si chiude.
 */
async function chiudiSessione(sessione: SessioneProxy, request: NextRequest, scritture: Scrittura[]): Promise<void> {
  try {
    await sessione.esci();
  } catch {
    // Supabase non risponde: i cookie si tolgono lo stesso, e la sessione resta scaduta per le regole qui sopra.
  }
  for (const { name } of request.cookies.getAll()) {
    if (name === COOKIE_ATTIVITA || name === COOKIE_DEMO || name === COOKIE_PERMESSO_PASSWORD || name.startsWith("sb-")) {
      request.cookies.delete(name);
      scritture.push({ nome: name, valore: "", opzioni: { maxAge: 0 } });
    }
  }
}

/** Cookie scritti o tolti, niente cache se ce ne sono, CSP; e il browser pulito se la sessione è stata chiusa qui. */
function concludi(risposta: NextResponse, scritture: Scrittura[], cache: Record<string, string>, csp: string, chiusa: boolean): NextResponse {
  for (const { nome, valore, opzioni } of scritture) {
    risposta.cookies.set(nome, valore, { ...opzioni, ...OPZIONI_COOKIE });
  }
  if (scritture.length > 0) {
    for (const [nome, valore] of Object.entries({ ...SENZA_CACHE, ...cache })) risposta.headers.set(nome, valore);
  }
  if (chiusa) risposta.headers.set("clear-site-data", DATI_DEL_SITO);
  risposta.headers.set("content-security-policy", csp);
  return risposta;
}

export async function proxy(request: NextRequest): Promise<NextResponse> {
  const percorso = request.nextUrl.pathname;
  const legge = request.method === "GET" || request.method === "HEAD";

  // Il prefetch dei collegamenti di Next salta CSP e sessione (non è una pagina mostrata, né
  // un'attività della persona), ma solo in lettura: una richiesta che scrive con questa
  // intestazione passa da tutti i controlli, altrimenti l'intestazione basterebbe a saltarli. Le
  // intestazioni interne mandate dal browser si tolgono anche qui. Una sessione scaduta non vede
  // comunque niente: la ricontrolla utenteCorrente (src/server/contesto.ts). La CSP del prefetch
  // ha solo frame-ancestors: non è una pagina, ma nessuna risposta si mostra dentro altri siti.
  if (legge && request.headers.has("next-router-prefetch")) {
    const risposta = NextResponse.next({ request: { headers: senzaInterne(request.headers) } });
    risposta.headers.set("content-security-policy", CSP_SENZA_PAGINA);
    return risposta;
  }

  // CSRF: chi scrive deve arrivare dalle nostre pagine. Il server MCP usa un token
  // nell'intestazione (niente cookie), quindi non è esposto a questo attacco.
  if (!legge && request.method !== "OPTIONS" && !SENZA_CONTROLLO_ORIGINE.some((p) => sotto(percorso, p))) {
    const origine = request.headers.get("origin");
    if (!origine || origine !== origineAmmessa(request)) {
      // Una riga nei log per chi indaga: metodo e percorso, niente che arrivi dal browser (V16.3.3).
      console.warn(`proxy: 403, origine non ammessa: ${request.method} ${percorso.slice(0, 200)}`);
      return rifiuta(403, "Richiesta non consentita.");
    }
  }

  const nonce = nuovoNonce();
  const csp = costruisciCsp(nonce);
  const scritture: Scrittura[] = [];
  const cache: Record<string, string> = {};

  let sessione = CON_TOKEN_PROPRIO.some((p) => sotto(percorso, p)) ? null : await leggiSessione(request, scritture, cache);
  /** La sessione è stata chiusa qui per scadenza: ogni risposta da qui in poi pulisce il browser. */
  let chiusa = false;
  if (sessione) {
    const segreto = segretoFirme();
    // Senza segreto il cookie dell'attività non si verifica: la sessione si chiude (meglio fuori che dentro senza controllo).
    const esito = segreto
      ? await controllaSessione(segreto, sessione, request.cookies.get(COOKIE_ATTIVITA)?.value)
      : ({ scaduta: true, motivo: "incompleta" } as const);
    if (esito.scaduta) {
      await chiudiSessione(sessione, request, scritture);
      sessione = null;
      chiusa = true;
      const destinazione = indirizzoScaduta(request, legge);
      if (destinazione) return concludi(rimando(request, destinazione), scritture, cache, csp, chiusa);
    } else if (esito.aggiornaAttivita && segreto) {
      const valore = await valoreCookieAttivita(segreto, sessione.id, adesso());
      request.cookies.set(COOKIE_ATTIVITA, valore);
      scritture.push({ nome: COOKIE_ATTIVITA, valore, opzioni: { maxAge: DURATA_MASSIMA_SECONDI } });
    }
  }

  // «Esci» senza più la sessione (scaduta qui sopra o chiusa da un'altra scheda): uscitaSenzaSessione.
  if (!sessione && percorso === "/esci" && request.method === "POST") return uscitaSenzaSessione(request, scritture, cache, csp, chiusa);

  const pubblica = PUBBLICHE.some((p) => sotto(percorso, p));
  if (!sessione && !pubblica && !percorso.startsWith("/api/")) {
    return concludi(rimando(request, `/accesso${percorso === "/" ? "" : `?da=${encodeURIComponent(percorso)}`}`), scritture, cache, csp, chiusa);
  }

  // Le intestazioni per la pagina si copiano adesso, dopo i cookie: vede quelli rinnovati o tolti.
  const intestazioni = senzaInterne(request.headers);
  intestazioni.set("x-nonce", nonce);
  intestazioni.set("content-security-policy", csp);
  // La pagina chiesta, per i layout (che non la conoscono): dopo l'accesso o la seconda
  // verifica si torna lì. Chi la legge la passa sempre da destinazioneSicura.
  intestazioni.set("x-percorso", `${percorso}${request.nextUrl.search}`.slice(0, 300));
  return concludi(NextResponse.next({ request: { headers: intestazioni } }), scritture, cache, csp, chiusa);
}

export const config = {
  // Il prefetch non si esclude più qui con «missing»: il matcher non conosce il metodo, e
  // l'eccezione vale solo per GET e HEAD (controllo dentro proxy()).
  matcher: [{ source: "/((?!_next/static|_next/image|favicon.ico|icona|robots.txt|manifest.webmanifest).*)" }],
};
