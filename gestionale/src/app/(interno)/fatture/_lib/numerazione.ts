// La numerazione delle fatture emesse: una serie per società e per anno solare, con il prefisso
// della società preso dai parametri («G» per Group, «R» per Renovation): R1/2026, R2/2026… Il
// numero si dà quando la fattura si emette, non quando si scrive la bozza: una bozza buttata non
// lascia buchi nella serie. Puro, per le prove.

/** Il numero n-esimo della serie: «R12/2026». */
export function numeroDellaSerie(prefisso: string, anno: number, n: number): string {
  return `${prefisso}${n}/${anno}`;
}

/** Il posto di un numero nella serie (12 per «R12/2026»), o null se è di un'altra serie. */
export function postoNellaSerie(numero: string, prefisso: string, anno: number): number | null {
  const pulito = prefisso.replace(/[^A-Za-z0-9]/g, "");
  if (pulito !== prefisso) return null;
  const esito = new RegExp(`^${pulito}([1-9][0-9]{0,8})/${anno}$`).exec(numero.trim());
  return esito?.[1] ? Number(esito[1]) : null;
}

/**
 * Il prossimo numero libero della serie: uno più del più alto già usato. I numeri scritti in
 * un'altra forma (fatture registrate prima del gestionale) non contano.
 */
export function prossimoNumero(prefisso: string, anno: number, esistenti: readonly string[]): string {
  let massimo = 0;
  for (const numero of esistenti) {
    const posto = postoNellaSerie(numero, prefisso, anno);
    if (posto !== null && posto > massimo) massimo = posto;
  }
  return numeroDellaSerie(prefisso, anno, massimo + 1);
}

/** Il numero provvisorio di una bozza: unico, riconoscibile, mai nel file FatturaPA. */
export function numeroBozza(id: string): string {
  return `BOZZA-${id.replace(/-/g, "").slice(0, 8).toUpperCase()}`;
}
