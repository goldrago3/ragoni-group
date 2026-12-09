// Costruzione dei controlli (errori e avvisi) restituiti dai calcoli.
import { arrotonda } from "./numeri";
import type { Controllo, Scenario } from "./tipi";

export function errore<C extends string>(codice: C, messaggio: string, scenario?: Scenario): Controllo<C> {
  return scenario === undefined ? { codice, livello: "errore", messaggio } : { codice, livello: "errore", messaggio, scenario };
}

export function avviso<C extends string>(codice: C, messaggio: string, scenario?: Scenario): Controllo<C> {
  return scenario === undefined ? { codice, livello: "avviso", messaggio } : { codice, livello: "avviso", messaggio, scenario };
}

/** Vero se tra i controlli c'è almeno un errore. */
export function ciSonoErrori(controlli: readonly Controllo[]): boolean {
  return controlli.some((controllo) => controllo.livello === "errore");
}

/**
 * Vero se il valore è un oggetto (non null, non un elenco). Parametri e dati arrivano anche come JSON
 * dal database: prima di leggerne i campi si controlla che ci siano, così niente eccezioni.
 */
export function eOggetto(valore: unknown): valore is Record<string, unknown> {
  return typeof valore === "object" && valore !== null && !Array.isArray(valore);
}

/**
 * Tetto di buon senso ai tassi annui scritti a mano (prestiti, costo del denaro): oltre il 100% l'anno
 * è quasi sempre un errore di battitura (8 invece di 0,08). Non è un parametro del conto, è un controllo.
 */
export const TASSO_ANNUO_MASSIMO = 1;

/** Elenco leggibile: "a, b e c". */
export function elenco(voci: readonly string[]): string {
  if (voci.length <= 1) return voci.join("");
  return `${voci.slice(0, -1).join(", ")} e ${voci[voci.length - 1]}`;
}

/** Percentuale leggibile per i messaggi: 0.2215 → "22,15%". */
export function testoPercentuale(frazione: number, decimali = 2): string {
  return `${formattaNumero(frazione * 100, decimali)}%`;
}

/** Importo leggibile per i messaggi: 1234.5 → "1.234,50 €". */
export function testoEuro(importo: number, decimali = 2): string {
  return `${formattaNumero(importo, decimali)} €`;
}

// Formattazione all'italiana senza Intl: il risultato è identico su ogni motore JavaScript.
// Si arrotonda prima con arrotonda(), perché toFixed da solo scrive 1.005 come "1.00".
function formattaNumero(valore: number, decimali: number): string {
  const fisso = arrotonda(Math.abs(valore), decimali).toFixed(decimali);
  const [intera = "0", decimale] = fisso.split(".");
  const conPunti = intera.replace(/\B(?=(\d{3})+(?!\d))/g, ".");
  const segno = valore < 0 && Number(fisso) !== 0 ? "-" : "";
  return decimale === undefined ? `${segno}${conPunti}` : `${segno}${conPunti},${decimale}`;
}
