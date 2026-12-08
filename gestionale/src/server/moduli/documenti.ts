// I documenti legati a un immobile, un'operazione, un cantiere o una persona, per la sezione
// «Documenti» delle schede. La query gira con i permessi di chi guarda: un tecnico vede solo
// quelli dei suoi cantieri, un investitore solo quelli resi visibili a lui.
import "server-only";
import { comeUtente, type Utente } from "../contesto";
import { sql } from "../db";
import type { TipoDocumento } from "../documenti";

export type Legame =
  | { beneId: string }
  | { operazioneId: string }
  | { cantiereId: string }
  | { contattoId: string };

export interface DocumentoElenco {
  [chiave: string]: unknown;
  id: string;
  titolo: string;
  tipo: TipoDocumento;
  nome_file: string;
  mime: string;
  dimensione: number;
  data_documento: string | null;
  creato_il: string;
  visibile_cliente: boolean;
  visibile_investitori: boolean;
}

/** La colonna del legame e il suo valore (solo nomi fissi: niente testo dall'esterno nella query). */
export function colonnaLegame(legame: Legame): { colonna: "bene_id" | "operazione_id" | "cantiere_id" | "contatto_id"; id: string } {
  if ("beneId" in legame) return { colonna: "bene_id", id: legame.beneId };
  if ("operazioneId" in legame) return { colonna: "operazione_id", id: legame.operazioneId };
  if ("cantiereId" in legame) return { colonna: "cantiere_id", id: legame.cantiereId };
  return { colonna: "contatto_id", id: legame.contattoId };
}

const COLONNE_LEGAME = ["d.bene_id", "d.operazione_id", "d.cantiere_id", "d.contatto_id"] as const;

export async function documentiDi(utente: Utente, legame: Legame, limite = 200): Promise<DocumentoElenco[]> {
  const { colonna, id } = colonnaLegame(legame);
  return comeUtente(utente, (tx) =>
    tx.righe<DocumentoElenco>(sql`
      select d.id, d.titolo, d.tipo, d.nome_file, d.mime, d.dimensione::integer as dimensione,
        d.data_documento::text as data_documento, d.creato_il::text as creato_il,
        d.visibile_cliente, d.visibile_investitori
      from public.documenti d
      where ${sql.colonna(`d.${colonna}`, COLONNE_LEGAME)} = ${id}
      order by coalesce(d.data_documento, d.creato_il::date) desc, d.creato_il desc
      limit ${limite}
    `),
  );
}
