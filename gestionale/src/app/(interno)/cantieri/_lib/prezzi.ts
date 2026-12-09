// Il prezziario con lo storico: le righe non si sovrascrivono mai, quindi l'andamento di un
// prezzo è la serie delle righe della stessa lavorazione e impresa, in ordine di data. Qui si
// raggruppano le righe per lavorazione e impresa, si prende l'ultimo prezzo e lo si confronta
// con il primo e con il Prezzario regionale. Funzioni pure, provate in prezzi.test.ts.
import { centesimi, confrontaDate, dividi, type DataIso } from "@/conti";
import type { FontePrezzo } from "./nomi";

export interface PrezzoStorico {
  id: string;
  /** Lavorazione e unità normalizzate: la stessa chiave per «Demolizione tramezzi» e «demolizione  tramezzi». */
  chiave: string;
  lavorazione: string;
  categoria: string;
  unitaMisura: string;
  prezzoUnitario: number;
  impresaId: string | null;
  impresaNome: string | null;
  fonte: FontePrezzo;
  codiceRegionale: string | null;
  data: DataIso;
  creatoIl: string;
}

export interface SeriePrezzi {
  /** null = Prezzario regionale (riferimento). */
  impresaId: string | null;
  impresaNome: string | null;
  /** Dal più vecchio al più recente. */
  prezzi: PrezzoStorico[];
  ultimo: PrezzoStorico;
  /** Ultimo / primo - 1: l'andamento del prezzo di questa impresa. Null con un prezzo solo. */
  variazione: number | null;
  /** Ultimo / riferimento regionale - 1. Null senza riferimento. */
  scartoRiferimento: number | null;
}

export interface GruppoLavorazione {
  chiave: string;
  /** Il nome più recente usato per la lavorazione. */
  lavorazione: string;
  categoria: string;
  unitaMisura: string;
  /** L'ultimo prezzo del Prezzario regionale, se c'è. */
  riferimento: SeriePrezzi | null;
  /** Le imprese, dal prezzo più basso al più alto. */
  imprese: SeriePrezzi[];
  /** Il prezzo più basso tra gli ultimi delle imprese. */
  minimo: number | null;
  aggiornato: DataIso;
}

/** Dal più vecchio al più recente; a parità di data conta l'ordine di inserimento. */
export function perData(a: PrezzoStorico, b: PrezzoStorico): number {
  return confrontaDate(a.data, b.data) || a.creatoIl.localeCompare(b.creatoIl);
}

function serie(prezzi: PrezzoStorico[], riferimento: number | null): SeriePrezzi {
  const ordinati = [...prezzi].sort(perData);
  const primo = ordinati[0] as PrezzoStorico;
  const ultimo = ordinati[ordinati.length - 1] as PrezzoStorico;
  const rapporto = ordinati.length > 1 ? dividi(ultimo.prezzoUnitario, primo.prezzoUnitario) : null;
  const rispetto = riferimento !== null ? dividi(ultimo.prezzoUnitario, riferimento) : null;
  return {
    impresaId: ultimo.impresaId,
    impresaNome: ultimo.impresaNome,
    prezzi: ordinati,
    ultimo,
    variazione: rapporto === null ? null : rapporto - 1,
    scartoRiferimento: rispetto === null ? null : rispetto - 1,
  };
}

/** Raggruppa le righe per lavorazione (nell'ordine in cui arrivano i gruppi) e, dentro, per impresa. */
export function raggruppaPrezzi(righe: readonly PrezzoStorico[]): GruppoLavorazione[] {
  const gruppi = new Map<string, PrezzoStorico[]>();
  for (const riga of righe) {
    const elenco = gruppi.get(riga.chiave);
    if (elenco) elenco.push(riga);
    else gruppi.set(riga.chiave, [riga]);
  }

  return [...gruppi.entries()].map(([chiave, prezzi]) => {
    const ordinati = [...prezzi].sort(perData);
    const recente = ordinati[ordinati.length - 1] as PrezzoStorico;
    const regionali = ordinati.filter((p) => p.impresaId === null && p.fonte === "prezzario_regionale");
    const riferimento = regionali.length > 0 ? serie(regionali, null) : null;
    const valoreRiferimento = riferimento?.ultimo.prezzoUnitario ?? null;

    const perImpresa = new Map<string, PrezzoStorico[]>();
    for (const prezzo of ordinati) {
      if (prezzo.impresaId === null) continue;
      const elenco = perImpresa.get(prezzo.impresaId);
      if (elenco) elenco.push(prezzo);
      else perImpresa.set(prezzo.impresaId, [prezzo]);
    }
    const imprese = [...perImpresa.values()]
      .map((elenco) => serie(elenco, valoreRiferimento))
      .sort((a, b) => a.ultimo.prezzoUnitario - b.ultimo.prezzoUnitario || (a.impresaNome ?? "").localeCompare(b.impresaNome ?? "", "it"));

    return {
      chiave,
      lavorazione: recente.lavorazione,
      categoria: recente.categoria,
      unitaMisura: recente.unitaMisura,
      riferimento,
      imprese,
      minimo: imprese.length > 0 ? centesimi(Math.min(...imprese.map((s) => s.ultimo.prezzoUnitario))) : null,
      aggiornato: recente.data,
    };
  });
}
