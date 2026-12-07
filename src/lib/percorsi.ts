// Gli indirizzi di ogni pagina nelle due lingue. L'italiano sta alla radice, l'inglese sotto /en.

export type Lingua = "it" | "en";
export const LINGUE: Lingua[] = ["it", "en"];

export const PERCORSI = {
  home: { it: "/", en: "/en" },
  casa: { it: "/casa-chiavi-in-mano", en: "/en/turnkey-home" },
  ristrutturazioni: { it: "/ristrutturazioni", en: "/en/renovations" },
  aste: { it: "/aste", en: "/en/auctions" },
  investimenti: { it: "/investimenti", en: "/en/investments" },
  immobili: { it: "/immobili", en: "/en/properties" },
  progetti: { it: "/progetti", en: "/en/projects" },
  vendi: { it: "/vendi-a-noi", en: "/en/sell-to-us" },
  chiSiamo: { it: "/chi-siamo", en: "/en/about" },
  journal: { it: "/journal", en: "/en/journal" },
  contatti: { it: "/contatti", en: "/en/contact" },
  privacy: { it: "/privacy", en: "/en/privacy" },
  cookie: { it: "/cookie", en: "/en/cookies" },
  grazie: { it: "/grazie", en: "/en/thank-you" },
  areaRiservata: { it: "/area-riservata", en: "/en/private-area" },
} as const;

export type Pagina = keyof typeof PERCORSI;

export function percorso(pagina: Pagina, lingua: Lingua): string {
  return PERCORSI[pagina][lingua];
}

/** Indirizzo di una scheda (immobile, progetto, articolo) sotto la sua pagina elenco. */
export function percorsoScheda(pagina: "immobili" | "progetti" | "journal", lingua: Lingua, slug: string): string {
  return `${PERCORSI[pagina][lingua]}/${slug}`;
}

export function altraLingua(lingua: Lingua): Lingua {
  return lingua === "it" ? "en" : "it";
}

/** Le quattro pagine dei servizi, nell'ordine del menu. */
export const SERVIZI = ["casa", "ristrutturazioni", "aste", "investimenti"] as const;
export type Servizio = (typeof SERVIZI)[number];
