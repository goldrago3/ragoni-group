// Le formule di base, le stesse per il Calcolo ROI, il consuntivo e gli investitori.
import { dividi } from "./numeri";
import type { AccontoOpere } from "./parametri";

/** ROI = utile / spese totali. Null se le spese sono zero (come #DIV/0! nel foglio). */
export function roiDa(utile: number | null, speseTotali: number | null): number | null {
  if (utile === null || speseTotali === null) return null;
  return dividi(utile, speseTotali);
}

/**
 * Porta un rendimento di `mesi` mesi su base annua, con l'interesse composto: (1 + r)^(12 / mesi) - 1.
 * Null se i mesi non sono positivi o se 1 + r è negativo (si perde più di quanto messo: non ha un
 * valore annuo, come POWER di un numero negativo nel foglio).
 */
export function annualizza(rendimento: number | null, mesi: number | null): number | null {
  if (rendimento === null || mesi === null || !Number.isFinite(rendimento) || !Number.isFinite(mesi)) return null;
  if (mesi <= 0) return null;
  const base = 1 + rendimento;
  if (base < 0) return null;
  return base ** (12 / mesi) - 1;
}

/** ROE annuo = (1 + utile / cash out)^(12 / mesi) - 1. Null con cash out non positivo o mesi non positivi. */
export function roeAnnuo(utile: number | null, cashOut: number | null, mesi: number | null): number | null {
  if (utile === null || cashOut === null || !(cashOut > 0)) return null;
  return annualizza(utile / cashOut, mesi);
}

/** Utile netto = utile - max(0, utile) × imposta sull'utile. Una perdita non paga imposte. */
export function utileNetto(utile: number, impostaUtile: number): number {
  return utile - Math.max(0, utile) * impostaUtile;
}

/**
 * Lavori che non anticipiamo (si pagano col ricavo della vendita, quindi non sono cash out).
 * Acconto in percentuale p: lavori × (1 - p). Acconto a importo fisso A: max(0, lavori - A).
 */
export function lavoriNonAnticipati(lavori: number, acconto: AccontoOpere): number {
  if (acconto.tipo === "percentuale") {
    const quota = Math.min(1, Math.max(0, acconto.valore));
    return Math.max(0, lavori * (1 - quota));
  }
  return Math.max(0, lavori - Math.max(0, acconto.valore));
}

/**
 * Oneri finanziari = tasso annuo × capitale impiegato × mesi / 12 (interesse semplice).
 * Con tasso zero valgono zero.
 */
export function oneriFinanziari(tassoAnnuo: number, capitale: number, mesi: number): number {
  if (tassoAnnuo === 0) return 0;
  return (tassoAnnuo * capitale * mesi) / 12;
}
