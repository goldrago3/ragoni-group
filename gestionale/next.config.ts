// Configurazione di Next.js per il gestionale (app.ragonigroup.com).
//
// - La modalità dimostrativa (GESTIONALE_DEMO=1: PGlite e accesso finto) esiste solo in sviluppo:
//   se è accesa, `next build` e `next start` si fermano con un errore.
// - Le intestazioni di sicurezza fisse stanno qui; la CSP con il nonce, che cambia a ogni
//   richiesta, la scrive src/proxy.ts. Qui ce n'è una con il solo frame-ancestors, ma solo per i
//   percorsi che il proxy non vede (file statici, icone, robots.txt, manifesto).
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
  { key: "Referrer-Policy", value: "same-origin" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), payment=(), usb=(), interest-cohort=()" },
  { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
  { key: "Cross-Origin-Resource-Policy", value: "same-origin" },
  { key: "X-Permitted-Cross-Domain-Policies", value: "none" },
  // Il gestionale non va nei motori di ricerca (anche robots.txt lo chiede).
  { key: "X-Robots-Tag", value: "noindex, nofollow" },
];

/**
 * I percorsi che il proxy non vede: gli stessi esclusi da config.matcher in src/proxy.ts (che
 * deve restare scritto per esteso, Next lo legge senza eseguirlo), cioè quelli che cominciano così.
 * Solo qui la CSP con il solo frame-ancestors: anche i file statici non si mostrano dentro le
 * pagine di altri siti (V3.4.6). Sulle pagine la CSP la scrive il proxy, con il nonce: una seconda
 * intestazione con lo stesso nome dipenderebbe dall'ordine in cui la piattaforma le scrive (con
 * `next start` vince il proxy, su Vercel non è verificato), e senza quella del proxy le pagine
 * resterebbero senza script-src. src/configurazione.test.ts controlla che i due insiemi non si
 * sovrappongano e non lascino buchi.
 */
const SENZA_PROXY = "/:escluso((?:_next/static|_next/image|favicon.ico|icona|robots.txt|manifest.webmanifest).*)";

/**
 * Gli schemi XSD ufficiali di FatturaPA si leggono da disco quando si valida un file, e il
 * tracciamento dei file di Next non li vede (il percorso si costruisce a runtime): vanno aggiunti a
 * mano al pacchetto di ogni rotta che valida. Sono la scheda della fattura (/fatture/[id]: il
 * controllo del file e le azioni Emetti e Invia allo SDI, che passano anche dallo SDI simulato), il
 * download (/fatture/[id]/xml) e, per non dimenticarne una quando il modulo cresce, tutte le altre
 * rotte sotto /fatture (elenco, nuova, modifica), che importano le stesse azioni.
 *
 * Le chiavi sono glob confrontati con il percorso della rotta: "/fatture" per l'elenco e
 * "/fatture/**" per tutto ciò che sta sotto. Niente segmenti dinamici scritti per esteso: in un
 * glob «[id]» è una classe di caratteri (i oppure d), non il nome della cartella. Il build con
 * webpack confronta «contiene» (picomatch con contains, sul nome della voce «/app/fatture/[id]»); i
 * documenti di Next dicono picomatch su tutto il percorso della rotta («/fatture/[id]»), ed è
 * quello che dovrebbe fare Turbopack, il build di `next build` in Next 16. Con picomatch basterebbe
 * "/fatture/**", che prende anche "/fatture"; la seconda chiave serve se il motore dei glob vuole
 * almeno un segmento dopo «/**», come node:path. src/configurazione.test.ts lo controlla voce per
 * voce, con il picomatch di Next; per Turbopack lo dicono solo i .nft.json dopo un build.
 */
export const SCHEMA_FATTURAPA = ["./src/server/fatturapa/schema/**/*"];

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
    // Gli schemi XSD di FatturaPA nelle rotte che validano un file: vedi SCHEMA_FATTURAPA.
    outputFileTracingIncludes: { "/fatture": SCHEMA_FATTURAPA, "/fatture/**": SCHEMA_FATTURAPA },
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
      return [
        { source: "/:path*", headers: INTESTAZIONI },
        { source: SENZA_PROXY, headers: [{ key: "Content-Security-Policy", value: "frame-ancestors 'none'" }] },
      ];
    },
  };
}
