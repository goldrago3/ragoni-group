// I conti di un SAL: quanto vale una voce dall'avanzamento dichiarato, e quanto resta da pagare.
// Funzioni pure, provate in sal.test.ts.
//
// Nelle voci di un SAL la percentuale è l'avanzamento cumulato della lavorazione (come nei
// libretti delle misure): il SAL matura la differenza rispetto al SAL precedente, applicata
// all'importo della voce nel preventivo scelto. Esempio: voce da 10.000 €, prima 30%, ora 50%
// → questo SAL vale 2.000 €.
import { centesimi, sommaImporti } from "@/conti";
import type { StatoPagamento } from "./nomi";

export type EsitoVoceSal =
  | { ok: true; importo: number }
  | { ok: false; motivo: "sotto_precedente" | "oltre_cento" | "senza_contratto" };

/**
 * L'importo di una voce del SAL dall'avanzamento cumulato. Serve l'importo della voce nel
 * contratto; l'avanzamento non può scendere sotto quello già maturato né superare il 100%.
 */
export function importoDaAvanzamento(contratto: number | null, precedente: number | null, attuale: number): EsitoVoceSal {
  if (attuale > 100) return { ok: false, motivo: "oltre_cento" };
  if (precedente !== null && attuale < precedente) return { ok: false, motivo: "sotto_precedente" };
  if (contratto === null) return { ok: false, motivo: "senza_contratto" };
  return { ok: true, importo: centesimi((contratto * (attuale - (precedente ?? 0))) / 100) };
}

export interface PagamentoSal {
  stato: StatoPagamento;
  importo: number;
}

export interface ResiduoSal {
  /** Importo - ritenuta di garanzia: quanto va pagato all'impresa per questo SAL. */
  netto: number;
  pagato: number;
  /** Pagamenti fissati ma non ancora fatti. */
  previsto: number;
  /** Netto - pagato (mai sotto zero). */
  residuo: number;
  /** Netto - pagato - previsto: quanto non ha ancora una data. */
  daProgrammare: number;
}

export function residuoSal(sal: { importo: number; ritenuta: number }, pagamenti: readonly PagamentoSal[]): ResiduoSal {
  const netto = sal.importo - sal.ritenuta;
  const pagato = sommaImporti(pagamenti.filter((p) => p.stato === "pagato").map((p) => p.importo));
  const previsto = sommaImporti(pagamenti.filter((p) => p.stato === "previsto").map((p) => p.importo));
  return {
    netto: centesimi(netto),
    pagato: centesimi(pagato),
    previsto: centesimi(previsto),
    residuo: centesimi(Math.max(netto - pagato, 0)),
    daProgrammare: centesimi(Math.max(netto - pagato - previsto, 0)),
  };
}

/** Il SAL è pagato del tutto? (al centesimo) */
export function salSaldato(sal: { importo: number; ritenuta: number }, pagamenti: readonly PagamentoSal[]): boolean {
  const { netto, pagato } = residuoSal(sal, pagamenti);
  return netto > 0 && pagato >= netto;
}
