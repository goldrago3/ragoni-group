// Ricerca numerica per bisezione.
// Serve per l'offerta max, il prezzo limite e il prezzo massimo del preliminare: le imposte e le
// provvigioni possono dipendere dal prezzo (minimi, percentuali), quindi niente formula inversa.

export interface OpzioniRicerca {
  /** Il valore più basso ammesso (di solito 0: un prezzo non è negativo). */
  minimo?: number;
  /** Precisione assoluta sul risultato (predefinita 1e-6, molto sotto il centesimo). */
  tolleranza?: number;
  /** Tetto ai passi, espansione compresa (predefinito 200). */
  iterazioniMassime?: number;
  /** Oltre questo valore si rinuncia: la funzione non scende mai sotto la soglia. */
  limiteSuperiore?: number;
}

/**
 * Cerca il valore più alto di x (x ≥ minimo) per cui f(x) ≥ soglia, con f che scende al crescere
 * di x: il ROI al crescere del prezzo d'acquisto, l'utile al crescere del prezzo del preliminare.
 *
 * Prima raddoppia un passo finché f scende sotto la soglia, poi divide a metà l'intervallo.
 * Restituisce l'estremo basso dell'intervallo finale: lì f è ancora ≥ soglia (il risultato non
 * promette mai più del dovuto). Null se già al minimo f è sotto la soglia o non si calcola, oppure
 * se f non scende sotto la soglia entro il limite superiore.
 */
export function cercaUltimoSopraSoglia(
  funzione: (x: number) => number | null,
  soglia: number,
  opzioni: OpzioniRicerca = {},
): number | null {
  const minimo = opzioni.minimo ?? 0;
  const tolleranza = opzioni.tolleranza ?? 1e-6;
  const iterazioniMassime = opzioni.iterazioniMassime ?? 200;
  const limiteSuperiore = opzioni.limiteSuperiore ?? 1e12;

  const sopra = (x: number): boolean => {
    const valore = funzione(x);
    return valore !== null && Number.isFinite(valore) && valore >= soglia;
  };

  if (!Number.isFinite(soglia) || !sopra(minimo)) return null;

  let iterazioni = 0;
  let basso = minimo;
  let passo = 1;
  let alto = minimo + passo;
  while (sopra(alto)) {
    basso = alto;
    passo *= 2;
    alto = minimo + passo;
    iterazioni += 1;
    if (alto > limiteSuperiore || iterazioni >= iterazioniMassime) return null;
  }

  while (iterazioni < iterazioniMassime) {
    // Ci si ferma alla tolleranza o quando i double tra basso e alto sono finiti.
    if (alto - basso <= Math.max(tolleranza, Math.abs(alto) * 1e-15)) break;
    const medio = (basso + alto) / 2;
    if (medio <= basso || medio >= alto) break;
    if (sopra(medio)) basso = medio;
    else alto = medio;
    iterazioni += 1;
  }
  return basso;
}
