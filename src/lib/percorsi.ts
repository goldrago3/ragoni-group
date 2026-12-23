// Gli indirizzi di ogni pagina nelle due lingue. L'italiano sta alla radice, l'inglese sotto /en.

export type Lingua = "it" | "en";
export const LINGUE: Lingua[] = ["it", "en"];

export const PERCORSI = {
  home: { it: "/", en: "/en" },
  vendita: { it: "/in-vendita", en: "/en/for-sale" },
  affitto: { it: "/in-affitto", en: "/en/to-rent" },
  servizi: { it: "/servizi", en: "/en/services" },
  aste: { it: "/servizi/aste-giudiziarie", en: "/en/services/court-auctions" },
  analisi: { it: "/servizi/analisi-di-investimento", en: "/en/services/investment-analysis" },
  investimenti: { it: "/servizi/investimenti", en: "/en/services/investments" },
  chiSiamo: { it: "/chi-siamo", en: "/en/about" },
  contatti: { it: "/contatti", en: "/en/contact" },
  vendi: { it: "/vendi-a-noi", en: "/en/sell-to-us" },
  progetti: { it: "/progetti", en: "/en/projects" },
  journal: { it: "/journal", en: "/en/journal" },
  privacy: { it: "/privacy", en: "/en/privacy" },
  cookie: { it: "/cookie", en: "/en/cookies" },
  grazie: { it: "/grazie", en: "/en/thank-you" },
} as const;

/** Le schede stanno qui sotto. La radice da sola rimanda a «In vendita» (astro.config.mjs). */
const SCHEDE = {
  immobili: { it: "/immobili", en: "/en/properties" },
  progetti: PERCORSI.progetti,
  journal: PERCORSI.journal,
} as const;

export type Pagina = keyof typeof PERCORSI;

export function percorso(pagina: Pagina, lingua: Lingua): string {
  return PERCORSI[pagina][lingua];
}

/** Indirizzo di una scheda (immobile, progetto, articolo). */
export function percorsoScheda(tipo: keyof typeof SCHEDE, lingua: Lingua, slug: string): string {
  return `${SCHEDE[tipo][lingua]}/${slug}`;
}

export function altraLingua(lingua: Lingua): Lingua {
  return lingua === "it" ? "en" : "it";
}

/** Le voci del menu, nell'ordine in cui si leggono. */
export const MENU = ["vendita", "affitto", "servizi", "chiSiamo", "contatti"] as const;

/** Le pagine dei servizi, nell'ordine in cui compaiono. */
export const SERVIZI = ["aste", "analisi", "investimenti"] as const;
export type Servizio = (typeof SERVIZI)[number];
