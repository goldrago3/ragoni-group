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

// ─── Le voci di un SAL dal modulo ───────────────────────────────────────────────────────

/** Una riga del modulo del SAL, come la legge lo schema (schemi.ts). */
export interface RigaModuloSal {
  /** La posizione nel modulo: l'errore torna sulla riga giusta («percentuale.3»). */
  indice: number;
  computoVoceId?: string | undefined;
  descrizione: string;
  /** Avanzamento cumulato, da 0 a 100. */
  percentuale?: number | undefined;
  /** Importo scritto a mano: serve per le voci fuori dai preventivi scelti. */
  importoVoce?: number | undefined;
}

/** Di una voce del computo, quello che serve per maturare il SAL. */
export interface BaseVoce {
  computoVoceId: string;
  /** Importo della voce nei preventivi scelti dell'impresa. */
  contratto: number | null;
  /** Avanzamento cumulato già dichiarato negli altri SAL. */
  precedente: number | null;
}

export interface VoceMaturata {
  computoVoceId?: string | undefined;
  descrizione: string;
  percentuale?: number | undefined;
  importo: number;
}

export type EsitoVociSal = { ok: true; voci: VoceMaturata[]; totale: number } | { ok: false; errori: Record<string, string> };

function percento(valore: number): string {
  return `${String(Math.round(valore * 100) / 100).replace(".", ",")}%`;
}

/**
 * Dalle righe del modulo alle voci del SAL: con l'avanzamento, l'importo matura dal contratto
 * (importoDaAvanzamento); senza contratto, o per le voci fuori computo, l'importo va scritto.
 * Le voci che non maturano niente (stesso avanzamento del SAL prima) si saltano.
 */
export function vociDelSal(righe: readonly RigaModuloSal[], base: readonly BaseVoce[]): EsitoVociSal {
  const perVoce = new Map(base.map((b) => [b.computoVoceId, b]));
  const errori: Record<string, string> = {};
  const voci: VoceMaturata[] = [];
  for (const r of righe) {
    const b = r.computoVoceId ? perVoce.get(r.computoVoceId) : undefined;
    if (b && r.percentuale !== undefined) {
      const esito = importoDaAvanzamento(b.contratto, b.precedente, r.percentuale);
      if (!esito.ok && esito.motivo === "oltre_cento") {
        errori[`percentuale.${r.indice}`] = "L'avanzamento arriva al massimo a 100%.";
        continue;
      }
      if (!esito.ok && esito.motivo === "sotto_precedente") {
        errori[`percentuale.${r.indice}`] = `Non può scendere sotto l'avanzamento già dichiarato (${percento(b.precedente ?? 0)}).`;
        continue;
      }
      const importo = r.importoVoce ?? (esito.ok ? esito.importo : undefined);
      if (importo === undefined) {
        errori[`importoVoce.${r.indice}`] = "La lavorazione non è nei preventivi scelti dell'impresa: scrivi l'importo maturato.";
        continue;
      }
      if (importo === 0 && r.importoVoce === undefined) continue;
      voci.push({ computoVoceId: b.computoVoceId, descrizione: r.descrizione, percentuale: r.percentuale, importo });
      continue;
    }
    if (r.importoVoce === undefined) {
      errori[`importoVoce.${r.indice}`] = "Scrivi l'importo maturato della voce.";
      continue;
    }
    voci.push({ computoVoceId: b ? b.computoVoceId : undefined, descrizione: r.descrizione, percentuale: r.percentuale, importo: r.importoVoce });
  }
  if (Object.keys(errori).length > 0) return { ok: false, errori };
  return { ok: true, voci, totale: centesimi(sommaImporti(voci.map((v) => v.importo))) };
}
