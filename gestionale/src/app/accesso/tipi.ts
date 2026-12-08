// Gli stati dei moduli dell'accesso, condivisi tra le azioni ("use server" esporta solo
// funzioni asincrone) e i componenti client.
import type { AttivazioneMfa } from "@/server/auth/tipi";

export interface StatoModulo {
  /** Il messaggio d'errore, uguale per tutti i casi di credenziali sbagliate. */
  messaggio?: string;
  /** L'email scritta, per non doverla riscrivere dopo un errore (mai la password). */
  email?: string;
}

export type StatoAttivazione =
  | { fase: "inizio"; messaggio?: string }
  | { fase: "codice"; attivazione: AttivazioneMfa; messaggio?: string; codiceDimostrativo?: string };

export interface StatoRecupero {
  messaggio?: string;
  inviato: boolean;
  /** Solo in modalità dimostrativa: il link che in produzione arriverebbe per email. */
  linkDimostrativo?: string;
}
