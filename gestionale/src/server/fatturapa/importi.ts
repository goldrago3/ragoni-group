// Conti esatti per la fattura: ogni importo è un BigInt in cento milionesimi (8 decimali, il massimo
// che il formato ammette per prezzi e quantità). Niente virgola mobile, così 0,1 + 0,2 fa 0,30.
// Gli arrotondamenti sono commerciali: dal mezzo centesimo in su, lontano da zero.

import type { Importo } from "./tipi";

/** Decimali interni. */
export const SCALA = 8;
const UNO = 10n ** BigInt(SCALA);
const CENTESIMO = 10n ** BigInt(SCALA - 2);

/** Il limite delle 11 cifre intere degli importi FatturaPA (99.999.999.999,99). */
export const MASSIMO_IMPORTO = 10n ** 11n * UNO;

/** Converte un importo del modello; null se non è un numero decimale valido. */
export function leggiImporto(valore: Importo | undefined | null): bigint | null {
  let testo: string;
  if (typeof valore === "number") {
    if (!Number.isFinite(valore) || Math.abs(valore) >= 1e15) return null;
    testo = String(valore);
    // I numeri piccolissimi diventano "1e-7": li si riscrive in forma decimale.
    if (/e/i.test(testo)) testo = valore.toFixed(12);
  } else if (typeof valore === "string") {
    testo = valore.trim();
  } else {
    return null;
  }
  const parti = /^([+-]?)(\d+)(?:\.(\d+))?$/.exec(testo);
  if (!parti) return null;
  const [, segno = "", intera = "0", decimali = ""] = parti;
  let unita = BigInt(intera) * UNO + BigInt(decimali.slice(0, SCALA).padEnd(SCALA, "0"));
  // Oltre l'ottavo decimale si arrotonda, come per gli altri importi.
  if (decimali.charAt(SCALA) >= "5") unita += 1n;
  return segno === "-" ? -unita : unita;
}

/** Quanti decimali significativi ha un importo (0-8). */
export function decimaliUsati(unita: bigint): number {
  let resto = (unita < 0n ? -unita : unita) % UNO;
  if (resto === 0n) return 0;
  let decimali = SCALA;
  while (resto % 10n === 0n) {
    resto /= 10n;
    decimali -= 1;
  }
  return decimali;
}

/** Divisione intera con arrotondamento commerciale (il divisore è positivo). */
function dividiArrotondando(dividendo: bigint, divisore: bigint): bigint {
  const assoluto = dividendo < 0n ? -dividendo : dividendo;
  const quoziente = (assoluto * 2n + divisore) / (2n * divisore);
  return dividendo < 0n ? -quoziente : quoziente;
}

/** Arrotonda a un certo numero di decimali (da 0 a 8). */
export function arrotonda(unita: bigint, decimali: number): bigint {
  const passo = 10n ** BigInt(SCALA - decimali);
  return dividiArrotondando(unita, passo) * passo;
}

/** Quantità per prezzo, arrotondato al centesimo in un solo passaggio. */
export function prodottoAlCentesimo(quantita: bigint, prezzo: bigint): bigint {
  return dividiArrotondando(quantita * prezzo, UNO * CENTESIMO) * CENTESIMO;
}

/** La percentuale di un importo, al centesimo: per l'IVA e la ritenuta. */
export function percentualeAlCentesimo(importo: bigint, percentuale: bigint): bigint {
  return dividiArrotondando(importo * percentuale, 100n * UNO * CENTESIMO) * CENTESIMO;
}

/** Scrive un importo con il punto e tra `minimo` e `massimo` decimali: 1250 -> "1250.00". */
export function formatta(unita: bigint, minimo = 2, massimo = SCALA): string {
  const valore = arrotonda(unita, massimo);
  const negativo = valore < 0n;
  const assoluto = negativo ? -valore : valore;
  let decimali = (assoluto % UNO).toString().padStart(SCALA, "0").slice(0, massimo);
  while (decimali.length > minimo && decimali.endsWith("0")) decimali = decimali.slice(0, -1);
  const intera = (assoluto / UNO).toString();
  return `${negativo ? "-" : ""}${intera}${decimali ? `.${decimali}` : ""}`;
}

/** Un importo per i messaggi: "1.234,56 €". */
export function formattaEuro(unita: bigint): string {
  const [intera = "0", decimali = "00"] = formatta(unita, 2, 2).split(".");
  return `${intera.replace(/\B(?=(\d{3})+(?!\d))/g, ".")},${decimali} €`;
}

/** Un numero intero di unità interne: 77,47 € -> euro(7747, 2). */
export function euro(valore: number, decimali = 0): bigint {
  return (BigInt(valore) * UNO) / 10n ** BigInt(decimali);
}
