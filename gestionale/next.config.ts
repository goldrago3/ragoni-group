// Configurazione di Next.js per il gestionale (app.ragonigroup.com).
//
// - La modalità dimostrativa (GESTIONALE_DEMO=1: PGlite e accesso finto) esiste solo in sviluppo:
//   se è accesa, `next build` e `next start` si fermano con un errore.
// - Le intestazioni di sicurezza fisse stanno qui; la CSP con il nonce, che cambia a ogni
//   richiesta, la scrive src/proxy.ts. Qui ce n'è una seconda con il solo frame-ancestors, per le
//   risposte che il proxy non tocca (file statici, prefetch).
import path from "node:path";
import type { NextConfig } from "next";
import { PHASE_PRODUCTION_BUILD, PHASE_PRODUCTION_SERVER } from "next/constants";

// La cartella del gestionale. Nel repository c'è anche il package-lock.json del sito, un livello
// sopra: senza questa indicazione Next prenderebbe come radice il repository intero.
const RADICE = path.resolve(__dirname);

const INTESTAZIONI = [
  // Due anni di HTTPS obbligatorio, anche per i sottodomini.
  { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains; preload" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "DENY" },
  // Il gestionale non si mostra dentro le pagine di altri siti, nemmeno i file statici (V3.4.6).
  // Solo frame-ancestors: se una risposta ha anche la CSP del proxy, il browser le applica tutte e
  // due (ognuna può solo restringere), quindi qui non va nient'altro o toglierebbe il nonce agli
  // script. Con `next start` la CSP del proxy, scritta dopo, sostituisce questa.
  { key: "Content-Security-Policy", value: "frame-ancestors 'none'" },
  { key: "Referrer-Policy", value: "same-origin" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), payment=(), usb=(), interest-cohort=()" },
  { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
  { key: "Cross-Origin-Resource-Policy", value: "same-origin" },
  { key: "X-Permitted-Cross-Domain-Policies", value: "none" },
  // Il gestionale non va nei motori di ricerca (anche robots.txt lo chiede).
  { key: "X-Robots-Tag", value: "noindex, nofollow" },
];

export default function configurazione(fase: string): NextConfig {
  const demo = process.env.GESTIONALE_DEMO === "1";
  if (demo && (fase === PHASE_PRODUCTION_BUILD || fase === PHASE_PRODUCTION_SERVER)) {
    throw new Error(
      "GESTIONALE_DEMO=1 è attiva: la modalità dimostrativa (database in memoria e accesso finto) " +
        "non può finire in un build di produzione. Togli la variabile e rifai il build.",
    );
  }

  return {
    // Le prove nel browser possono girare accanto a un server di sviluppo già acceso: usano una
    // cartella di build tutta loro, perché Next non ne lascia usare una a due processi.
    ...(process.env.GESTIONALE_CARTELLA_NEXT ? { distDir: process.env.GESTIONALE_CARTELLA_NEXT } : {}),
    // Il gestionale non usa file fuori dalla sua cartella (le migrazioni le legge solo la
    // modalità dimostrativa, da disco): build ermetico.
    turbopack: { root: RADICE },
    outputFileTracingRoot: RADICE,
    // Gli schemi XSD ufficiali di FatturaPA si leggono da disco al momento della validazione:
    // vanno portati nel pacchetto delle pagine delle fatture, che li usano.
    outputFileTracingIncludes: { "/fatture": ["./src/server/fatturapa/schema/**/*"] },
    poweredByHeader: false,
    reactStrictMode: true,
    // Pacchetti che usano file nativi o WebAssembly: si caricano con require di Node, non nel bundle.
    serverExternalPackages: ["@electric-sql/pglite", "pg", "xmllint-wasm"],
    experimental: {
      serverActions: {
        // I file grandi non passano dal server: vanno direttamente in Supabase Storage con un
        // indirizzo firmato. Qui passano solo moduli e file piccoli (CSV degli estratti conto).
        bodySizeLimit: "4mb",
      },
    },
    async headers() {
      return [{ source: "/:path*", headers: INTESTAZIONI }];
    },
  };
}
