// Preventivi a confronto: per ogni voce del computo i prezzi delle imprese affiancati, il
// migliore evidenziato, i totali per impresa. Funzioni pure, provate in confronto.test.ts.
//
// Si confrontano solo i preventivi arrivati (ricevuti o scelti): quelli richiesti non hanno
// ancora prezzi, quelli scartati non contano più. Il migliore è il più basso; a pari importo
// lo sono tutti e due.
//
// Una voce del computo senza prezzo di riferimento è mancante, non zero: le imprese si
// confrontano lo stesso tra loro, ma la differenza dal computo su quella voce non c'è, e sul
// totale c'è solo quando il computo è completo (altrimenti ogni preventivo sembrerebbe caro).
import { centesimi, dividi, sommaImporti } from "@/conti";
import type { StatoPreventivo } from "./nomi";

export interface VoceComputoConfronto {
  id: string;
  quantita: number;
  /** Importo della voce nel computo; null se manca il prezzo di riferimento. */
  importo: number | null;
}

export interface PreventivoConfronto {
  id: string;
  stato: StatoPreventivo;
  /** Il totale dichiarato dall'impresa, IVA esclusa. */
  importo: number;
}

export interface VocePreventivoConfronto {
  preventivoId: string;
  computoVoceId: string | null;
  quantita: number | null;
  prezzoUnitario: number | null;
  importo: number;
}

export interface CellaConfronto {
  importo: number;
  /** Il prezzo unitario dell'impresa, o quello che si ricava dalla quantità del computo. */
  prezzoUnitario: number | null;
  /** Importo dell'impresa - importo del computo; null se la voce del computo non ha prezzo. */
  differenzaComputo: number | null;
  migliore: boolean;
}

export interface RigaConfronto {
  computoVoceId: string;
  /** Una cella per preventivo confrontato (stesso ordine di `colonne`); null se l'impresa non ha prezzato la voce. */
  celle: (CellaConfronto | null)[];
  /** Il prezzo più basso tra le imprese; null se nessuna ha prezzato la voce. */
  migliore: number | null;
}

export interface TotaleConfronto {
  preventivoId: string;
  dichiarato: number;
  sommaVoci: number;
  /** Voci del preventivo senza voce di computo corrispondente. */
  fuoriComputo: number;
  /** Quante voci del computo l'impresa ha prezzato. */
  vociPrezzate: number;
  /** Totale dichiarato - totale del computo; null se il computo è vuoto o ha voci senza prezzo. */
  differenzaComputo: number | null;
  /** Il totale più basso tra i preventivi confrontati. */
  migliore: boolean;
}

export interface Confronto {
  /** I preventivi confrontati, nell'ordine delle colonne. */
  colonne: string[];
  righe: RigaConfronto[];
  totali: TotaleConfronto[];
  /** Il totale delle voci del computo con il prezzo; null se nessuna ce l'ha. */
  computo: number | null;
  /** Voci del computo senza prezzo di riferimento: il totale del computo è parziale. */
  vociSenzaPrezzo: number;
}

/** Arrivati: ricevuti o scelti. */
export function eConfrontabile(stato: StatoPreventivo): boolean {
  return stato === "ricevuto" || stato === "scelto";
}

function cella(voce: VoceComputoConfronto, collegate: readonly VocePreventivoConfronto[]): Omit<CellaConfronto, "migliore"> | null {
  if (collegate.length === 0) return null;
  const importo = sommaImporti(collegate.map((v) => v.importo));
  const unica = collegate.length === 1 ? collegate[0] : undefined;
  const prezzoUnitario = unica?.prezzoUnitario ?? (voce.quantita > 0 ? dividi(importo, voce.quantita) : null);
  return {
    importo: centesimi(importo),
    prezzoUnitario: prezzoUnitario === null ? null : centesimi(prezzoUnitario),
    differenzaComputo: voce.importo === null ? null : centesimi(importo - voce.importo),
  };
}

export function confrontaPreventivi(
  computo: readonly VoceComputoConfronto[],
  preventivi: readonly PreventivoConfronto[],
  voci: readonly VocePreventivoConfronto[],
): Confronto {
  const confrontati = preventivi.filter((p) => eConfrontabile(p.stato));
  const colonne = confrontati.map((p) => p.id);
  const prezzate = computo.flatMap((v) => (v.importo === null ? [] : [v.importo]));
  const vociSenzaPrezzo = computo.length - prezzate.length;
  const totaleComputo = prezzate.length > 0 ? sommaImporti(prezzate) : null;
  const computoCompleto = computo.length > 0 && vociSenzaPrezzo === 0;

  const righe: RigaConfronto[] = computo.map((voce) => {
    const parziali = confrontati.map((p) => cella(voce, voci.filter((v) => v.preventivoId === p.id && v.computoVoceId === voce.id)));
    const importi = parziali.filter((c): c is NonNullable<typeof c> => c !== null).map((c) => c.importo);
    const migliore = importi.length > 0 ? Math.min(...importi) : null;
    // Il migliore ha senso solo se c'è con chi confrontarlo.
    const conConfronto = importi.length > 1;
    return {
      computoVoceId: voce.id,
      celle: parziali.map((c) => (c === null ? null : { ...c, migliore: conConfronto && c.importo === migliore })),
      migliore,
    };
  });

  const dichiarati = confrontati.map((p) => centesimi(p.importo));
  const minimo = dichiarati.length > 0 ? Math.min(...dichiarati) : null;
  const totali: TotaleConfronto[] = confrontati.map((p) => {
    const sue = voci.filter((v) => v.preventivoId === p.id);
    return {
      preventivoId: p.id,
      dichiarato: centesimi(p.importo),
      sommaVoci: centesimi(sommaImporti(sue.map((v) => v.importo))),
      fuoriComputo: centesimi(sommaImporti(sue.filter((v) => v.computoVoceId === null || !computo.some((c) => c.id === v.computoVoceId)).map((v) => v.importo))),
      vociPrezzate: computo.filter((c) => sue.some((v) => v.computoVoceId === c.id)).length,
      differenzaComputo: computoCompleto && totaleComputo !== null ? centesimi(p.importo - totaleComputo) : null,
      migliore: confrontati.length > 1 && centesimi(p.importo) === minimo,
    };
  });

  return { colonne, righe, totali, computo: totaleComputo === null ? null : centesimi(totaleComputo), vociSenzaPrezzo };
}
