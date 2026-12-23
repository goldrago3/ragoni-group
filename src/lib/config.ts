// Indirizzi, dati societari e interruttori del sito stanno qui.

/** Indirizzo pubblico del sito, usato per meta tag, mappa del sito e indirizzi canonici. */
export const SITE_URL = "https://ragonigroup.com";

export const NOME = "Ragoni Group";

/**
 * false = noindex su tutte le pagine e robots.txt chiuso.
 * Va messo a true solo quando i segnaposto tra parentesi quadre sono stati sostituiti.
 */
export const INDICIZZABILE = false;

/** Dati societari: compaiono nel piede e nelle pagine legali. */
export const SOCIETA = {
  ragioneSociale: "[RAGIONE SOCIALE]",
  partitaIva: "[P.IVA]",
  sede: "[INDIRIZZO SEDE], Cagliari",
};

/** Recapiti pubblici: pagina Contatti e messaggi di errore dei moduli. */
export const CONTATTI = {
  email: "[EMAIL]",
  telefono: "[TELEFONO]",
};

/**
 * Indirizzo dell'accesso all'area riservata, che vive nel gestionale (app.ragonigroup.com).
 * Lo usa il bottone «Accedi» della pagina Area riservata.
 */
export const AREA_RISERVATA_URL = "https://app.ragonigroup.com/accedi";

/**
 * Versione dell'informativa privacy mostrata sotto i moduli. Viene salvata con ogni
 * richiesta: quando il testo cambia, si cambia anche questa.
 */
export const INFORMATIVA_VERSIONE = "bozza-2026-12-02";

/**
 * La sezione «Prezzi» nelle pagine dei servizi. Spenta il 03/12/2026 su richiesta di Luca, «per ora»:
 * voci e importi restano in `src/lib/contenuti/`. Per rimetterla basta `true`.
 */
export const MOSTRA_PREZZI = false;

/**
 * Interruttori per le prove, mai accesi nel sito pubblicato:
 * - PUBLIC_COPIA_LOCALE=1 costruisce la copia da guardare senza server (i moduli fingono l'invio);
 * - PUBLIC_PROVA_CARATTERI=1 mostra il selettore dei caratteri (in `npm run dev` c'è sempre);
 * - PUBLIC_MOSTRA_ESEMPI=1 mostra immobili, progetti e articoli di esempio anche fuori da `npm run dev`.
 */
export const COPIA_LOCALE = import.meta.env.PUBLIC_COPIA_LOCALE === "1";
export const PROVA_CARATTERI = import.meta.env.DEV || import.meta.env.PUBLIC_PROVA_CARATTERI === "1";
export const MOSTRA_ESEMPI = import.meta.env.DEV || import.meta.env.PUBLIC_MOSTRA_ESEMPI === "1";
