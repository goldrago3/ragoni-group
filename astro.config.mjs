// Configurazione di Astro. Le pagine sono statiche; solo /api/richiesta gira sul server.
import { defineConfig } from "astro/config";
import vercel from "@astrojs/vercel";
import sitemap from "@astrojs/sitemap";

// Stesso indirizzo di SITE_URL in src/lib/config.ts.
const SITO = "https://ragonigroup.com";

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
  integrations: [
    sitemap({
      i18n: { defaultLocale: "it", locales: { it: "it-IT", en: "en-GB" } },
      // Fuori dalla mappa: pagine di conferma, pagine legali in bozza e ingresso all'area riservata.
      filter: (pagina) =>
        !/\/(grazie|thank-you|privacy|cookie|cookies|area-riservata|private-area)\/?$/.test(new URL(pagina).pathname),
    }),
  ],
  server: { port: 4321 },
  devToolbar: { enabled: false },
});
