// I totali di una fattura dalle sue righe, come li calcola il file FatturaPA (e come li ricalcola
// lo SDI): l'importo di ogni riga è quantità per prezzo arrotondato al centesimo; l'IVA si calcola
// una volta per ogni gruppo di righe con la stessa aliquota (o natura, e riferimento normativo),
// sull'imponibile del gruppo, non riga per riga. Tutto in interi (millesimi di quantità, centesimi
// di euro, centesimi di punto percentuale), così 0,1 + 0,2 non fa 0,30000000000000004.
// Puro: lo usano il server (per scrivere imponibile e IVA della fattura), il modulo nel browser
// (per mostrarli mentre si scrive) e le prove. Il generatore FatturaPA ricontrolla gli stessi totali
// al centesimo (totaliAttesi): se un giorno i due conti divergessero, la fattura non partirebbe.

export interface RigaPerTotali {
  quantita: number;
  /** Euro, al centesimo; negativo per uno sconto. */
  prezzoUnitario: number;
  /** In percento: 22, 10, 4; 0 con la natura. */
  aliquotaIva: number;
  natura?: string | null | undefined;
  riferimentoNormativo?: string | null | undefined;
}

export interface RiepilogoIva {
  aliquota: number;
  natura: string | null;
  riferimentoNormativo: string | null;
  imponibile: number;
  imposta: number;
}

export interface TotaliFattura {
  /** L'importo di ogni riga, nello stesso ordine. */
  importi: number[];
  riepiloghi: RiepilogoIva[];
  imponibile: number;
  iva: number;
  /** Imponibile più IVA. */
  totale: number;
  ritenuta: number;
  /** Quello che si incassa o si paga davvero: il totale meno la ritenuta. */
  nettoAPagare: number;
}

/** Divisione arrotondata a metà lontano da zero, come round() di Postgres e il generatore FatturaPA. */
function dividiArrotondando(dividendo: bigint, divisore: bigint): bigint {
  const assoluto = dividendo < 0n ? -dividendo : dividendo;
  const quoziente = (assoluto * 2n + divisore) / (2n * divisore);
  return dividendo < 0n ? -quoziente : quoziente;
}

/** Un numero in unità intere (scala = 100 per i centesimi): mai NaN dentro i conti. */
function intero(valore: number, scala: number): bigint {
  if (!Number.isFinite(valore)) return 0n;
  return BigInt(Math.round(valore * scala));
}

const euro = (centesimi: bigint): number => Number(centesimi) / 100;

/**
 * Le cifre dopo la virgola che il database tiene: centesimi per prezzi e importi (numeric(14, 2)),
 * millesimi per le quantità (numeric(12, 3)), centesimi di punto per le aliquote (numeric(5, 2)).
 * Un numero con più decimali non si salverebbe com'è scritto (e i conti qui sotto, che lavorano
 * sugli stessi interi, non tornerebbero con quelli del database): si rifiuta, non si arrotonda.
 */
export const DECIMALI = { importo: 2, quantita: 3, aliquota: 2 } as const;

/**
 * Quante cifre dopo la virgola ha un numero come l'ha scritto chi compila: 1,255 → 3, 0,29 → 2.
 * Si legge dalla forma più corta che JavaScript dà del numero, che è quella scritta, anche con
 * l'esponente (1e-7 → 7).
 */
export function decimali(valore: number): number {
  if (!Number.isFinite(valore)) return 0;
  const [mantissa = "", esponente = "0"] = Math.abs(valore).toString().split("e");
  const dopoLaVirgola = mantissa.split(".")[1]?.length ?? 0;
  return Math.max(0, dopoLaVirgola - Number(esponente));
}

/** L'importo di una riga: quantità per prezzo, al centesimo. */
export function importoRiga(riga: Pick<RigaPerTotali, "quantita" | "prezzoUnitario">): number {
  return euro(dividiArrotondando(intero(riga.quantita, 1000) * intero(riga.prezzoUnitario, 100), 1000n));
}

/**
 * I totali della fattura. `ritenuta` è l'importo della ritenuta d'acconto (per le fatture ricevute
 * si copia da quella del fornitore): si toglie dal netto, non dal totale.
 */
export function calcolaTotali(righe: readonly RigaPerTotali[], ritenuta = 0): TotaliFattura {
  const importi: bigint[] = [];
  const gruppi = new Map<string, { aliquota: bigint; natura: string | null; riferimentoNormativo: string | null; imponibile: bigint }>();
  for (const riga of righe) {
    const importo = dividiArrotondando(intero(riga.quantita, 1000) * intero(riga.prezzoUnitario, 100), 1000n);
    importi.push(importo);
    const aliquota = intero(riga.aliquotaIva, 100);
    const natura = aliquota === 0n ? (riga.natura ?? null) : null;
    const riferimentoNormativo = natura ? (riga.riferimentoNormativo?.trim() || null) : null;
    const chiave = `${aliquota}|${natura ?? ""}|${riferimentoNormativo ?? ""}`;
    const gruppo = gruppi.get(chiave);
    if (gruppo) gruppo.imponibile += importo;
    else gruppi.set(chiave, { aliquota, natura, riferimentoNormativo, imponibile: importo });
  }
  let imponibile = 0n;
  let iva = 0n;
  const riepiloghi: RiepilogoIva[] = [];
  for (const gruppo of gruppi.values()) {
    // Imponibile in centesimi per aliquota in centesimi di punto: si divide per 100 × 100.
    const imposta = dividiArrotondando(gruppo.imponibile * gruppo.aliquota, 10_000n);
    imponibile += gruppo.imponibile;
    iva += imposta;
    riepiloghi.push({
      aliquota: Number(gruppo.aliquota) / 100,
      natura: gruppo.natura,
      riferimentoNormativo: gruppo.riferimentoNormativo,
      imponibile: euro(gruppo.imponibile),
      imposta: euro(imposta),
    });
  }
  const trattenuta = intero(ritenuta, 100);
  return {
    importi: importi.map(euro),
    riepiloghi,
    imponibile: euro(imponibile),
    iva: euro(iva),
    totale: euro(imponibile + iva),
    ritenuta: euro(trattenuta),
    nettoAPagare: euro(imponibile + iva - trattenuta),
  };
}
