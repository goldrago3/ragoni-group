// Regole del caricamento dei documenti, senza dati né permessi: le applica l'azione (azioni.ts)
// con gli investitori veri dell'operazione; le provano valori.test.ts e azioni.test.ts.
import type { TipoDocumento } from "@/server/documenti";

/**
 * I tipi che riguardano una persona sola: nell'area dell'investitore finiscono tra i suoi
 * contratti e le sue ricevute (GRUPPO_PER_TIPO in src/server/moduli/area.ts).
 */
export const TIPI_PERSONALI: readonly TipoDocumento[] = ["contratto", "ricevuta", "estratto_conto"];

export const ERRORI_PERSONA = {
  scegli: "Scegli di quale investitore è: un contratto, una ricevuta o un estratto conto visibile agli investitori deve vederlo solo la sua persona.",
  estranea: "Questa persona non ha una posizione nell'operazione: scegline una dall'elenco.",
} as const;

export interface DatiPersona {
  tipo: TipoDocumento;
  operazioneId?: string;
  contattoId?: string;
  visibileInvestitori: boolean;
}

/**
 * Di chi è un documento caricato nella scheda di un'operazione. Con la policy
 * documenti_investitore (0036) un documento dell'operazione senza persona lo vedono tutti i suoi
 * investitori, anche chi entra dopo: lo prevede la policy, quindi la svista si ferma qui. Un
 * contratto, una ricevuta o un estratto conto visibile agli investitori va legato alla sua
 * persona, se l'operazione ne ha; la persona scelta deve avere una posizione nell'operazione,
 * altrimenti il documento non lo vedrebbe nessuno senza che chi carica se ne accorga.
 * `investitori`: gli id dei contatti con una posizione (investitoriOperazione). Null se va bene,
 * se no il messaggio per il campo «Di quale investitore è».
 */
export function erroreInvestitore(d: DatiPersona, investitori: readonly string[]): string | null {
  // Senza operazione il contatto è il legame della scheda (un documento in rubrica): niente da controllare.
  if (!d.operazioneId) return null;
  if (d.contattoId) return investitori.includes(d.contattoId) ? null : ERRORI_PERSONA.estranea;
  if (d.visibileInvestitori && investitori.length > 0 && TIPI_PERSONALI.includes(d.tipo)) return ERRORI_PERSONA.scegli;
  return null;
}
