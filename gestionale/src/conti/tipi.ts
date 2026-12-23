// Tipi comuni del motore dei conti.
// Il motore è TypeScript puro: niente Next, React, Node o librerie. Gira identico nel browser e sul server.

/**
 * I tre scenari di investitori, ripartizione, operazioni e Renovation.
 * Il Calcolo ROI ne usa due soli (target e migliore): vedi SCENARI_ROI.
 */
export const SCENARI = ["peggiore", "target", "migliore"] as const;
export type Scenario = (typeof SCENARI)[number];

/** Un valore per ciascuno dei tre scenari. */
export interface PerScenario<T> {
  peggiore: T;
  target: T;
  migliore: T;
}

/**
 * I due scenari del Calcolo ROI, nell'ordine del foglio: TARGET (il prezzo di chiusura realistico)
 * e BEST (se va meglio delle attese). Nel flipping non c'è uno scenario peggiore (D-066).
 */
export const SCENARI_ROI = ["target", "migliore"] as const;
export type ScenarioRoi = (typeof SCENARI_ROI)[number];

/** Come si chiamano i due scenari nel foglio e nelle schermate. */
export const ETICHETTE_SCENARI_ROI: Record<ScenarioRoi, string> = { target: "TARGET", migliore: "BEST" };

/** Un valore per ciascuno dei due scenari del Calcolo ROI. */
export interface PerScenarioRoi<T> {
  target: T;
  migliore: T;
}

/** Un valore uguale nei due scenari del Calcolo ROI oppure uno diverso per scenario. */
export type ValoreScenariRoi<T> = T | PerScenarioRoi<T>;

/** Un importo in euro. `null` vuol dire mancante: una voce vuota non vale zero. */
export type Importo = number | null;

/** Un valore uguale nei tre scenari oppure uno diverso per scenario. */
export type ValoreScenari<T> = T | PerScenario<T>;

/** Una data come nel foglio: 'AAAA-MM-GG', senza ora e senza fuso orario. */
export type DataIso = string;

/** Un importo fisso oppure una percentuale (in frazione: 0.03 = 3%) su una base che dice chi lo usa. */
export type ImportoOPercentuale = { tipo: "importo"; valore: number } | { tipo: "percentuale"; valore: number };

export type LivelloControllo = "errore" | "avviso";

/**
 * Un controllo sui dati: un codice stabile (per il codice e per le prove), il livello e un messaggio
 * in italiano semplice per chi usa il gestionale.
 */
export interface Controllo<C extends string = string> {
  codice: C;
  livello: LivelloControllo;
  messaggio: string;
  scenario?: Scenario;
}

/** L'etichetta che accompagna ogni calcolo fiscale del motore. */
export const ETICHETTA_STIMA_FISCALE = "Stima, da validare col commercialista";
export type EtichettaStimaFiscale = typeof ETICHETTA_STIMA_FISCALE;
