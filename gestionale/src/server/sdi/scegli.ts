// Quale InvioSdi usare, da SDI_FORNITORE. Per ora c'è solo la simulazione: gli intermediari veri
// si aggiungono qui quando Luca ne avrà scelto uno (vedi LEGGIMI.md).

import { ambiente } from "../ambiente";
import { creaSdiFinto } from "./finto";
import { ErroreSdi, type InvioSdi } from "./tipi";

/** Gli intermediari accreditati presi in considerazione; nessuno è ancora collegato. */
export const INTERMEDIARI_PREVISTI = ["aruba", "fatture-in-cloud", "a-cube", "openapi"] as const;

// La simulazione tiene gli invii in memoria: una sola per processo, anche se Next carica il modulo
// più volte (ricaricamenti in sviluppo, azioni e rotte in pacchetti diversi).
const globale = globalThis as typeof globalThis & { sdiFintoDelGestionale?: InvioSdi };

export interface OpzioniScelta {
  /** Se si è in produzione; predefinito: NODE_ENV. */
  produzione?: boolean;
}

/** L'InvioSdi da usare: quello chiesto, o quello di SDI_FORNITORE, o la simulazione. */
export function scegliInvioSdi(nome?: string, opzioni: OpzioniScelta = {}): InvioSdi {
  const scelto = (nome ?? ambiente().SDI_FORNITORE ?? "").trim().toLowerCase() || "finto";
  if (scelto === "finto") {
    // In produzione la simulazione farebbe credere inviate fatture che non sono partite.
    if (opzioni.produzione ?? ambiente().NODE_ENV === "production") {
      throw new ErroreSdi(
        "In produzione le fatture non si inviano con la simulazione: serve un intermediario vero, da indicare in SDI_FORNITORE (vedi src/server/sdi/LEGGIMI.md).",
      );
    }
    globale.sdiFintoDelGestionale ??= creaSdiFinto();
    return globale.sdiFintoDelGestionale;
  }
  if ((INTERMEDIARI_PREVISTI as readonly string[]).includes(scelto)) {
    throw new ErroreSdi(
      `L'invio allo SDI tramite «${scelto}» non è ancora collegato: manca l'implementazione per questo intermediario (vedi src/server/sdi/LEGGIMI.md).`,
    );
  }
  throw new ErroreSdi(`Intermediario SDI sconosciuto: «${scelto}». Quelli previsti sono: finto, ${INTERMEDIARI_PREVISTI.join(", ")}.`);
}
