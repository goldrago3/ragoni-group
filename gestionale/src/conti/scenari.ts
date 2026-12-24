// Comodità per i valori per scenario: i tre di operazioni e investitori (peggiore, target, migliore)
// e i due del Calcolo ROI (target, migliore).
import { numeroValido, statoNumero, type StatoNumero } from "./numeri";
import {
  SCENARI,
  SCENARI_ROI,
  type Importo,
  type PerScenario,
  type PerScenarioRoi,
  type Scenario,
  type ScenarioRoi,
  type ValoreScenari,
  type ValoreScenariRoi,
} from "./tipi";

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

// ── I due scenari del Calcolo ROI ───────────────────────────────────────────────────────────────

/** Lo stesso valore nei due scenari del Calcolo ROI. */
export function ugualeRoi<T>(valore: T): PerScenarioRoi<T> {
  return { target: valore, migliore: valore };
}

/** Un valore per ciascuno dei due scenari del Calcolo ROI, calcolato da una funzione. */
export function perOgniScenarioRoi<T>(calcola: (scenario: ScenarioRoi) => T): PerScenarioRoi<T> {
  return { target: calcola("target"), migliore: calcola("migliore") };
}

/** Vero se il valore è un oggetto con le chiavi dei due scenari (anche una sola: l'altra manca). */
export function eValorePerScenarioRoi(valore: unknown): valore is Partial<Record<ScenarioRoi, unknown>> {
  return (
    typeof valore === "object" &&
    valore !== null &&
    !Array.isArray(valore) &&
    SCENARI_ROI.some((scenario) => scenario in valore)
  );
}

/**
 * Porta un importo nella forma dei due scenari: un numero vale in tutti e due, un oggetto dà il suo
 * valore a ciascuno. Vuoto, null, testo o scenario assente valgono null (mancante, non zero).
 */
export function espandiImportoRoi(valore: ValoreScenariRoi<Importo> | undefined): PerScenarioRoi<Importo> {
  if (eValorePerScenarioRoi(valore)) return perOgniScenarioRoi((scenario) => numeroValido(valore[scenario]));
  return ugualeRoi(numeroValido(valore));
}

/** Per ciascuno dei due scenari, com'era il dato: valido, mancante (vuoto) o non valido. */
export function statoPerScenarioRoi(valore: unknown): PerScenarioRoi<StatoNumero> {
  if (eValorePerScenarioRoi(valore)) return perOgniScenarioRoi((scenario) => statoNumero(valore[scenario]));
  return ugualeRoi(statoNumero(valore));
}
