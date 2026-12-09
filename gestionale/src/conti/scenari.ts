// Comodità per i valori per scenario (peggiore, target, migliore).
import { numeroValido, statoNumero, type StatoNumero } from "./numeri";
import { SCENARI, type Importo, type PerScenario, type Scenario, type ValoreScenari } from "./tipi";

/** Lo stesso valore nei tre scenari. */
export function uguale<T>(valore: T): PerScenario<T> {
  return { peggiore: valore, target: valore, migliore: valore };
}

/** Un valore per scenario, calcolato da una funzione. */
export function perOgniScenario<T>(calcola: (scenario: Scenario) => T): PerScenario<T> {
  return { peggiore: calcola("peggiore"), target: calcola("target"), migliore: calcola("migliore") };
}

/** Vero se il valore è un oggetto con le chiavi degli scenari (anche solo alcune: le altre mancano). */
export function eValorePerScenario(valore: unknown): valore is Partial<Record<Scenario, unknown>> {
  return (
    typeof valore === "object" &&
    valore !== null &&
    !Array.isArray(valore) &&
    SCENARI.some((scenario) => scenario in valore)
  );
}

/**
 * Porta un importo nella forma per scenario: un numero vale nei tre scenari, un oggetto dà il suo valore
 * a ogni scenario. Vuoto, null, testo o scenario assente valgono null (mancante, non zero).
 */
export function espandiImporto(valore: ValoreScenari<Importo> | undefined): PerScenario<Importo> {
  if (eValorePerScenario(valore)) return perOgniScenario((scenario) => numeroValido(valore[scenario]));
  return uguale(numeroValido(valore));
}

/**
 * Per ogni scenario, com'era il dato: valido, mancante (vuoto) o non valido (testo, NaN, infinito,
 * un oggetto senza gli scenari). Va con espandiImporto, che per i due ultimi casi dà null.
 */
export function statoPerScenario(valore: unknown): PerScenario<StatoNumero> {
  if (eValorePerScenario(valore)) return perOgniScenario((scenario) => statoNumero(valore[scenario]));
  return uguale(statoNumero(valore));
}
