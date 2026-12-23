// Configurazione di Astro. Le pagine sono statiche; solo /api/richiesta gira sul server.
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
      i18n: { defaultLocale: "it", locales: { it: "it-IT", en: "en-GB" } },
      // Fuori dalla mappa: pagine di conferma, pagine legali in bozza e l'accesso di servizio.
      filter: (pagina) =>
        !/\/(founder|grazie|thank-you|privacy|cookie|cookies)\/?$/.test(new URL(pagina).pathname),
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
  server: { port: 4321 },
  devToolbar: { enabled: false },
});
