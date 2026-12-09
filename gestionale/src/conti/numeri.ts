// Numeri e arrotondamenti.
// Si calcola in double come fa un foglio Google e si arrotonda solo in uscita, dove serve.
import type { Importo } from "./tipi";

/** Un numero vero e finito, altrimenti null (mancante). Testi, NaN e infiniti non sono numeri. */
export function numeroValido(valore: unknown): number | null {
  return typeof valore === "number" && Number.isFinite(valore) ? valore : null;
}

/** Come si presenta un dato che dovrebbe essere un numero. */
export type StatoNumero = "valido" | "mancante" | "non_valido";

/**
 * Distingue un dato mancante da uno non valido, per dire la cosa giusta a chi lo ha scritto:
 * null, undefined o testo vuoto sono «mancante» (la cella è vuota); testi, NaN e infiniti sono
 * «non_valido» (c'è scritto qualcosa, ma non un numero). Nei conti valgono null tutti e due.
 */
export function statoNumero(valore: unknown): StatoNumero {
  if (valore === null || valore === undefined || valore === "") return "mancante";
  return typeof valore === "number" && Number.isFinite(valore) ? "valido" : "non_valido";
}

/**
 * Arrotondamento commerciale (la metà va lontano da zero) a `decimali` cifre.
 * 1.005 in binario è 1.00499999999999989…: moltiplicato per 100 dà 100.49999999999999.
 * Prima di arrotondare si riporta il prodotto a 15 cifre significative (100.5), così 1.005 → 1.01
 * come sulla carta. Le cifre oltre la quindicesima, nei nostri importi, sono solo rumore del binario.
 */
export function arrotonda(valore: number, decimali = 2): number {
  if (!Number.isInteger(decimali) || decimali < 0 || decimali > 12) {
    throw new RangeError(`arrotonda: i decimali vanno da 0 a 12, non ${decimali}.`);
  }
  if (!Number.isFinite(valore)) return valore;
  const fattore = 10 ** decimali;
  const scalato = Number((Math.abs(valore) * fattore).toPrecision(15));
  const risultato = (Math.sign(valore) * Math.round(scalato)) / fattore;
  // Evita lo zero negativo (-0), che nelle prove e nelle esportazioni dà fastidio.
  return risultato === 0 ? 0 : risultato;
}

/** Arrotonda al centesimo (arrotondamento commerciale). */
export function centesimi(valore: number): number {
  return arrotonda(valore, 2);
}

/** Da euro a centesimi interi (arrotondamento commerciale). Serve dove i totali devono tornare esatti. */
export function inCentesimi(valore: number): number {
  return Math.round(centesimi(valore) * 100);
}

/** Da centesimi interi a euro. */
export function daCentesimi(valore: number): number {
  return centesimi(valore / 100);
}

// Margine contro il rumore del binario prima di floor e ceil. Il valore è già portato al centesimo
// (così 50000 × 1.1 = 55000.00000000001 diventa 55000), quindi resta solo il rumore della divisione
// e del multiplo con la virgola (0.15 / 0.05 = 2.9999999999999996): qualche ULP del quoziente.
// Quattro ULP lo coprono e restano sotto il centesimo fino a importi di decine di miliardi; un
// margine relativo più largo (1e-9) a 12.345.678,99 valeva già più di un centesimo.
const ULP_DI_MARGINE = 4 * Number.EPSILON;

function margine(quoziente: number): number {
  return ULP_DI_MARGINE * Math.max(1, Math.abs(quoziente));
}

/**
 * Arrotonda per difetto al multiplo indicato (es. 141360 a 2.500 → 140.000).
 * Con multiplo zero, negativo o non valido il valore resta com'è.
 */
export function arrotondaPerDifetto(valore: number, multiplo: number): number {
  if (!Number.isFinite(valore) || !Number.isFinite(multiplo) || multiplo <= 0) return valore;
  const quoziente = centesimi(valore) / multiplo;
  return Math.floor(quoziente + margine(quoziente)) * multiplo;
}

/**
 * Arrotonda per eccesso al multiplo indicato (es. 156.560 a 2.500 → 157.500).
 * Con multiplo zero, negativo o non valido il valore resta com'è.
 */
export function arrotondaPerEccesso(valore: number, multiplo: number): number {
  if (!Number.isFinite(valore) || !Number.isFinite(multiplo) || multiplo <= 0) return valore;
  const quoziente = centesimi(valore) / multiplo;
  return Math.ceil(quoziente - margine(quoziente)) * multiplo;
}

/** Somma di importi: nel totale una voce mancante conta zero (chi chiama segnala che manca). */
export function sommaImporti(valori: readonly Importo[]): number {
  let totale = 0;
  for (const valore of valori) totale += valore ?? 0;
  return totale;
}

/** Divisione che non esplode: con un denominatore zero o non valido dà null, come #DIV/0! nel foglio. */
export function dividi(numeratore: number, denominatore: number): number | null {
  if (!Number.isFinite(numeratore) || !Number.isFinite(denominatore) || denominatore === 0) return null;
  return numeratore / denominatore;
}

/**
 * Divide un totale in centesimi interi secondo dei pesi, con il metodo dei resti maggiori:
 * ognuno prende la sua parte per difetto e i centesimi che avanzano vanno, uno a testa, a chi ha
 * il resto più grande (a parità, a chi viene prima nell'elenco). La somma torna sempre esatta.
 * Pesi negativi valgono zero; se sono tutti zero il totale si divide in parti uguali.
 */
export function ripartisciCentesimi(totale: number, pesi: readonly number[]): number[] {
  if (!Number.isInteger(totale)) {
    throw new RangeError(`ripartisciCentesimi: il totale va in centesimi interi, non ${totale}.`);
  }
  if (pesi.length === 0) return [];
  if (totale < 0) return ripartisciCentesimi(-totale, pesi).map((parte) => (parte === 0 ? 0 : -parte));

  const puliti = pesi.map((peso) => (Number.isFinite(peso) && peso > 0 ? peso : 0));
  const sommaPesi = puliti.reduce((somma, peso) => somma + peso, 0);
  const pesiUsati = sommaPesi > 0 ? puliti : puliti.map(() => 1);
  const sommaUsata = sommaPesi > 0 ? sommaPesi : pesiUsati.length;

  // La quota esatta si pulisce a 9 decimali: 0.29 * 100 = 28.999999999999996 deve valere 29.
  const quote = pesiUsati.map((peso) => arrotonda((totale * peso) / sommaUsata, 9));
  const parti = quote.map((quota) => Math.floor(quota));
  let avanzo = totale - parti.reduce((somma, parte) => somma + parte, 0);

  const ordine = quote
    .map((quota, indice) => ({ indice, resto: quota - Math.floor(quota) }))
    .sort((a, b) => b.resto - a.resto || a.indice - b.indice);
  for (const { indice } of ordine) {
    if (avanzo <= 0) break;
    parti[indice] = (parti[indice] ?? 0) + 1;
    avanzo -= 1;
  }
  return parti;
}
