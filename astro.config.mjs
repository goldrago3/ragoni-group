// Configurazione di Astro. Le pagine sono statiche; solo /api/richiesta gira sul server.
import { existsSync, readdirSync } from "node:fs";
import { defineConfig } from "astro/config";
import vercel from "@astrojs/vercel";
import sitemap from "@astrojs/sitemap";
import { loadEnv } from "vite";

// Stesso indirizzo di SITE_URL in src/lib/config.ts.
const SITO = "https://ragonigroup.com";

// L'host delle foto del gestionale: quello del progetto Supabase (src/lib/vetrina.ts), o i
// progetti *.supabase.co se SUPABASE_URL non c'è. Astro scarica solo da qui.
const ambiente = { ...loadEnv(process.env.NODE_ENV ?? "production", process.cwd(), ""), ...process.env };
function hostFoto() {
  try {
    return new URL(ambiente.SUPABASE_URL ?? ambiente.PUBLIC_SUPABASE_URL ?? ambiente.NEXT_PUBLIC_SUPABASE_URL ?? "").hostname;
  } catch {
    return "**.supabase.co";
  }
}

// Gli elenchi di articoli e progetti entrano nella mappa del sito solo se hanno almeno una pagina
// sotto: vuoti, sono anche «noindex» (src/viste/Journal.astro e Progetti.astro). La mappa si scrive
// a pagine già costruite, quindi basta guardare la cartella.
const ELENCHI = ["/journal", "/progetti", "/en/journal", "/en/projects"];
function elencoVuoto(percorso) {
  if (!ELENCHI.includes(percorso)) return false;
  const cartella = new URL(`./dist/client${percorso}/`, import.meta.url);
  return !existsSync(cartella) || readdirSync(cartella).every((nome) => nome === "index.html");
}

export default defineConfig({
  site: SITO,
  output: "static",
  // Indirizzi senza barra finale, uguali a quelli canonici e a quelli della mappa del sito.
  trailingSlash: "never",
  adapter: vercel(),
  i18n: {
    locales: ["it", "en"],
    defaultLocale: "it",
    routing: { prefixDefaultLocale: false },
  },
  // La cartella delle schede da sola non è una pagina: rimanda all'elenco.
  redirects: { "/immobili": "/in-vendita", "/en/properties": "/en/for-sale" },
  integrations: [
    sitemap({
      // Le stesse sigle degli hreflang scritti nelle pagine (src/layouts/Base.astro).
      i18n: { defaultLocale: "it", locales: { it: "it", en: "en" } },
      // Fuori dalla mappa: pagine di conferma, pagine legali in bozza e l'accesso di servizio.
      filter: (pagina) => {
        const percorso = new URL(pagina).pathname.replace(/\/$/, "");
        return !/\/(founder|grazie|thank-you|privacy|cookie|cookies)$/.test(percorso) && !elencoVuoto(percorso);
      },
    }),
  ],
  // Le foto degli immobili pubblicati dal gestionale stanno nel bucket pubblico «foto» di
  // Supabase: Astro le scarica al build e ne fa le versioni ridotte, come per quelle in src/assets.
  image: { remotePatterns: [{ protocol: "https", hostname: hostFoto(), pathname: "/storage/v1/object/public/foto/**" }] },
  // Content Security Policy: Astro scrive in ogni pagina le impronte dei propri script e stili.
  // Le regole che un <meta> non può dare (frame-ancestors e simili) sono in vercel.json.
  // Nella copia senza server (file://) «self» non vale niente: lì resta spenta.
  security:
    process.env.PUBLIC_COPIA_LOCALE === "1"
      ? undefined
      : { csp: { directives: ["default-src 'self'", "img-src 'self' data:", "font-src 'self'", "connect-src 'self'"] } },
  // Negli articoli non c'è codice da colorare, e i colori di Shiki sarebbero stili in linea che la CSP rifiuta.
  markdown: { syntaxHighlight: false },
  server: { port: 4321 },
  devToolbar: { enabled: false },
});
