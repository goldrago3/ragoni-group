// Dallo stato dell'invio (quello dell'intermediario, StatoInvio) allo stato della fattura nel
// gestionale (colonna fatture.stato). In fatture.sdi_stato resta lo stato dell'invio così com'è:
// i due insieme dicono tutto, per esempio «emessa» con sdi_stato «non_consegnata».

import { ErroreSdi, type StatoInvio } from "./tipi";

/** Gli stati di una fattura nel gestionale: gli stessi del vincolo su fatture.stato (migrazione 0009). */
export const STATI_FATTURA = ["bozza", "emessa", "inviata", "consegnata", "scartata", "ricevuta", "pagata", "annullata"] as const;
export type StatoFattura = (typeof STATI_FATTURA)[number];

// Una fattura non recapitata (MC) è comunque emessa: il cliente la trova nella sua area riservata
// del sito dell'Agenzia delle Entrate, e non va rimandata (lo SDI la scarterebbe come doppione).
// Accettata, rifiutata e decorrenza termini valgono solo per la pubblica amministrazione: la
// fattura è stata recapitata; un rifiuto si sistema con una nota di credito, non con un nuovo invio.
const DOPO_INVIO = new Map<string, StatoFattura>([
  ["inviata", "inviata"],
  ["scartata", "scartata"],
  ["consegnata", "consegnata"],
  ["non_consegnata", "emessa"],
  ["accettata", "consegnata"],
  ["rifiutata", "consegnata"],
  ["decorrenza_termini", "consegnata"],
] satisfies [StatoInvio, StatoFattura][]);

/**
 * Lo stato da scrivere in fatture.stato dopo un esito dello SDI. Una fattura già pagata o annullata
 * resta com'è (pagamento e annullamento sono fatti successivi); in sdi_stato si vede comunque
 * l'esito, per esempio uno scarto da sistemare. Uno stato dell'invio sconosciuto è un ErroreSdi.
 */
export function statoFatturaDopoInvio(invio: StatoInvio, attuale?: StatoFattura): StatoFattura {
  const nuovo = DOPO_INVIO.get(invio);
  if (nuovo === undefined) throw new ErroreSdi(`Stato dell'invio allo SDI sconosciuto: «${String(invio).slice(0, 40)}».`);
  if (attuale === "pagata" || attuale === "annullata") return attuale;
  return nuovo;
}
