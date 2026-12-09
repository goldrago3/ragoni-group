// Prima di ogni pagina: Content Security Policy con un nonce nuovo per richiesta, controllo
// dell'origine sulle richieste che scrivono (difesa dal CSRF, oltre a quella delle Server
// Actions di Next) e rinnovo della sessione di Supabase Auth nei cookie.
//
// Il proxy non decide chi può vedere cosa: lo fanno le pagine, le azioni e le policy del
// database. Qui si manda al login solo chi non ha proprio una sessione.
import { NextResponse, type NextRequest } from "next/server";
import { createServerClient } from "@supabase/ssr";

// «/accedi» è l'indirizzo del bottone «Accedi» del sito pubblico: rimanda ad /accesso.
const PUBBLICHE = ["/accesso", "/accedi", "/api/salute"];
const SENZA_CONTROLLO_ORIGINE = ["/api/mcp"];
const COOKIE_DEMO = "rg_demo_sessione";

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

/** L'origine ammessa: quella configurata, altrimenti quella della richiesta stessa. */
function origineAmmessa(request: NextRequest): string {
  if (process.env.GESTIONALE_URL) return new URL(process.env.GESTIONALE_URL).origin;
  return request.nextUrl.origin;
}

function rifiuta(stato: number, testo: string): NextResponse {
  return new NextResponse(testo, { status: stato, headers: { "content-type": "text/plain; charset=utf-8" } });
}

export async function proxy(request: NextRequest) {
  const percorso = request.nextUrl.pathname;

  // CSRF: chi scrive deve arrivare dalle nostre pagine. Il server MCP usa un token
  // nell'intestazione (niente cookie), quindi non è esposto a questo attacco.
  const scrive = !["GET", "HEAD", "OPTIONS"].includes(request.method);
  if (scrive && !SENZA_CONTROLLO_ORIGINE.some((p) => percorso.startsWith(p))) {
    const origine = request.headers.get("origin");
    if (!origine || origine !== origineAmmessa(request)) {
      return rifiuta(403, "Richiesta non consentita.");
    }
  }

  const nonce = Buffer.from(crypto.randomUUID()).toString("base64");
  const csp = costruisciCsp(nonce);
  const intestazioni = new Headers(request.headers);
  intestazioni.set("x-nonce", nonce);
  intestazioni.set("content-security-policy", csp);
  // La pagina chiesta, per i layout (che non la conoscono): dopo l'accesso o la seconda
  // verifica si torna lì. Chi la legge la passa sempre da destinazioneSicura.
  intestazioni.set("x-percorso", `${percorso}${request.nextUrl.search}`.slice(0, 300));

  let risposta = NextResponse.next({ request: { headers: intestazioni } });

  // Sessione: in produzione Supabase rinnova i token scaduti e riscrive i cookie.
  let haSessione = false;
  const demo = process.env.GESTIONALE_DEMO === "1" && process.env.NODE_ENV !== "production";
  if (demo) {
    haSessione = request.cookies.has(COOKIE_DEMO);
  } else if (process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY) {
    const supabase = createServerClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL,
      process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
      {
        cookies: {
          getAll: () => request.cookies.getAll(),
          setAll: (daImpostare) => {
            for (const { name, value } of daImpostare) request.cookies.set(name, value);
            risposta = NextResponse.next({ request: { headers: intestazioni } });
            for (const { name, value, options } of daImpostare) {
              risposta.cookies.set(name, value, {
                ...options,
                httpOnly: true,
                secure: process.env.NODE_ENV === "production",
                sameSite: "lax",
                path: "/",
              });
            }
          },
        },
      },
    );
    const { data } = await supabase.auth.getClaims();
    haSessione = Boolean(data?.claims?.sub);
  }

  const pubblica = PUBBLICHE.some((p) => percorso === p || percorso.startsWith(`${p}/`));
  if (!haSessione && !pubblica && !percorso.startsWith("/api/")) {
    const destinazione = request.nextUrl.clone();
    destinazione.pathname = "/accesso";
    destinazione.search = percorso === "/" ? "" : `?da=${encodeURIComponent(percorso)}`;
    const rimando = NextResponse.redirect(destinazione);
    rimando.headers.set("content-security-policy", csp);
    return rimando;
  }

  risposta.headers.set("content-security-policy", csp);
  return risposta;
}

export const config = {
  matcher: [
    {
      source: "/((?!_next/static|_next/image|favicon.ico|icona|robots.txt|manifest.webmanifest).*)",
      missing: [
        { type: "header", key: "next-router-prefetch" },
        { type: "header", key: "purpose", value: "prefetch" },
      ],
    },
  ],
};
