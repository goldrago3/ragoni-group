// Lo stato del modulo di una versione nuova: errori per campo come ogni modulo, più l'anteprima
// delle differenze (calcolata dall'azione) e i nomi leggibili dei campi per il riepilogo.
import type { StatoAzione } from "@/lib/moduli";
import type { Differenza } from "./valori";

export interface Anteprima {
  cambi: Differenza[];
  /** Quante voci restano uguali. */
  invariati: number;
  /** La versione non si può salvare finché ci sono. */
  errori: string[];
  /** Si può salvare, ma vanno lette. */
  avvisi: string[];
  /** L'impronta di valori, data e nota mostrati: «Salva» vale solo per quelli. */
  impronta: string;
  validoDal: string;
  /** Nessuna versione in vigore: è la prima del gruppo. */
  primaVersione: boolean;
}

export type StatoVersione = StatoAzione & { anteprima?: Anteprima; nomi?: Record<string, string> };
