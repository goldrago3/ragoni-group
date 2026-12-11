// Da dove si arriva al modulo del cantiere nuovo: dalla scheda di un'operazione (?operazione=),
// di un immobile (?bene=) o di un cliente di Ragoni Renovation (?cliente=, «Apri un cantiere»).
// Il modulo parte già scelto. Puro, per le prove: gli id scritti male o che non sono tra le
// scelte si ignorano, come un indirizzo scritto a mano.
import { z } from "zod";

const ID = z.uuid();
const eId = (valore: string | undefined): valore is string => valore !== undefined && ID.safeParse(valore).success;

export interface DaDoveArrivo {
  operazione?: string | undefined;
  bene?: string | undefined;
  cliente?: string | undefined;
}

/**
 * I valori iniziali del modulo. Con un'operazione il committente è l'operazione; con un cliente
 * (il contatto, solo se è tra i clienti che si possono scegliere: non archiviato né cancellato)
 * il committente è il cliente, già scelto. L'immobile resta da scegliere, se non arriva con ?bene=.
 */
export function inizialiNuovoCantiere(da: DaDoveArrivo, clienti: readonly { id: string }[]): Record<string, string> {
  const operazioneId = eId(da.operazione) ? da.operazione : "";
  const clienteId = eId(da.cliente) && clienti.some((c) => c.id === da.cliente) ? da.cliente : "";
  return {
    committente: operazioneId ? "operazione" : "cliente",
    operazioneId,
    clienteId: operazioneId ? "" : clienteId,
    beneId: eId(da.bene) ? da.bene : "",
    stato: "preparazione",
  };
}
