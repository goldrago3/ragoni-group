// Date come testo 'AAAA-MM-GG'. Niente oggetti Date: niente fusi orari, niente sorprese a mezzanotte.
import type { DataIso } from "./tipi";

const FORMATO = /^(\d{4})-(\d{2})-(\d{2})$/;

export interface PartiData {
  anno: number;
  mese: number;
  giorno: number;
}

function bisestile(anno: number): boolean {
  return (anno % 4 === 0 && anno % 100 !== 0) || anno % 400 === 0;
}

/** Quanti giorni ha un mese (1 = gennaio). */
export function giorniNelMese(anno: number, mese: number): number {
  if (mese === 2) return bisestile(anno) ? 29 : 28;
  return [4, 6, 9, 11].includes(mese) ? 30 : 31;
}

/** Le parti di una data 'AAAA-MM-GG', oppure null se il testo non è una data vera (es. 2026-02-30). */
export function scomponiData(data: string): PartiData | null {
  const trovato = FORMATO.exec(data);
  if (!trovato) return null;
  const anno = Number(trovato[1]);
  const mese = Number(trovato[2]);
  const giorno = Number(trovato[3]);
  if (mese < 1 || mese > 12 || giorno < 1 || giorno > giorniNelMese(anno, mese)) return null;
  return { anno, mese, giorno };
}

/** Vero se il testo è una data 'AAAA-MM-GG' esistente. */
export function eDataIso(data: unknown): data is DataIso {
  return typeof data === "string" && scomponiData(data) !== null;
}

/** Compone 'AAAA-MM-GG' dalle parti. */
export function componiData({ anno, mese, giorno }: PartiData): DataIso {
  return `${String(anno).padStart(4, "0")}-${String(mese).padStart(2, "0")}-${String(giorno).padStart(2, "0")}`;
}

/**
 * Aggiunge (o toglie) mesi interi. Se il giorno non esiste nel mese d'arrivo si va all'ultimo giorno:
 * 31 gennaio + 1 mese = 28 febbraio (29 negli anni bisestili).
 */
export function aggiungiMesi(data: DataIso, mesi: number): DataIso {
  const parti = scomponiData(data);
  if (!parti) throw new RangeError(`aggiungiMesi: '${data}' non è una data AAAA-MM-GG.`);
  if (!Number.isInteger(mesi)) throw new RangeError(`aggiungiMesi: i mesi vanno interi, non ${mesi}.`);
  const indice = parti.anno * 12 + (parti.mese - 1) + mesi;
  const anno = Math.floor(indice / 12);
  const mese = indice - anno * 12 + 1;
  const giorno = Math.min(parti.giorno, giorniNelMese(anno, mese));
  return componiData({ anno, mese, giorno });
}

/** Confronta due date valide: negativo se a viene prima, zero se sono uguali, positivo se viene dopo. */
export function confrontaDate(a: DataIso, b: DataIso): number {
  // Nel formato AAAA-MM-GG l'ordine alfabetico è l'ordine del calendario.
  return a < b ? -1 : a > b ? 1 : 0;
}
