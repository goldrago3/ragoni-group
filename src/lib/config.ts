// Indirizzi, dati societari e interruttori del sito stanno qui.

/** Indirizzo pubblico del sito, usato per meta tag, mappa del sito e indirizzi canonici. */
export const SITE_URL = "https://ragonigroup.com";

export const NOME = "Ragoni Group";

/**
 * Dati societari: compaiono nel piede e nelle pagine legali.
 * Vuoto = non ancora disponibile: sul sito la riga non compare (nelle pagine legali resta un segnaposto).
 */
export const SOCIETA = {
  ragioneSociale: "",
  partitaIva: "",
  /** Via e numero civico, senza la città. */
  indirizzo: "",
  citta: "Cagliari",
};

/** Recapiti pubblici: pagina Contatti, piede, informativa privacy. Vuoto = la riga non compare. */
export const CONTATTI = {
  email: "",
  telefono: "",
};

/**
 * L'accesso al gestionale. Sul sito non c'è nessun collegamento: ci si arriva scrivendo /founder.
 * Con AREA_RISERVATA_ATTIVA = true (gestionale online) /founder porta dritto alla pagina di accesso.
 * La protezione vera è l'accesso del gestionale, non l'indirizzo nascosto.
 */
export const AREA_RISERVATA_URL = "https://app.ragonigroup.com/accedi";
export const AREA_RISERVATA_ATTIVA: boolean = false;

/** Che cosa manca, qui sopra, prima di aprire il sito ai motori di ricerca. */
export const MANCANO = [
  ["la ragione sociale", SOCIETA.ragioneSociale],
  ["la partita IVA", SOCIETA.partitaIva],
  ["l'indirizzo della sede", SOCIETA.indirizzo],
  ["l'email", CONTATTI.email],
]
  .filter(([, valore]) => !valore)
  .map(([nome]) => nome);

/**
 * false = noindex su tutte le pagine e robots.txt chiuso.
 * Va messo a true quando il sito va online: se manca un dato obbligatorio il build si ferma e dice quale.
 */
export const INDICIZZABILE: boolean = false;
if (INDICIZZABILE && MANCANO.length > 0) {
  throw new Error(`INDICIZZABILE è true ma in src/lib/config.ts mancano: ${MANCANO.join(", ")}.`);
}

/**
 * Versione dell'informativa privacy mostrata sotto i moduli. Viene salvata con ogni
 * richiesta: quando il testo cambia, si cambia anche questa.
 */
export const INFORMATIVA_VERSIONE = "bozza-2026-12-23";

/**
 * Interruttori per le prove, mai accesi nel sito pubblicato:
 * - PUBLIC_COPIA_LOCALE=1 costruisce la copia da guardare senza server (i moduli fingono l'invio);
 * - PUBLIC_MOSTRA_ESEMPI=1 mostra immobili, progetti e articoli di esempio anche fuori da `npm run dev`.
 * Le anteprime di Vercel mostrano sempre gli esempi, con l'etichetta: il sito vero no.
 */
export const COPIA_LOCALE = import.meta.env.PUBLIC_COPIA_LOCALE === "1";
const ANTEPRIMA = typeof process !== "undefined" && process.env.VERCEL_ENV === "preview";
export const MOSTRA_ESEMPI = import.meta.env.DEV || ANTEPRIMA || import.meta.env.PUBLIC_MOSTRA_ESEMPI === "1";
