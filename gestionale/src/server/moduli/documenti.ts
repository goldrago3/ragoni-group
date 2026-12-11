// I documenti legati a un immobile, un'operazione, un cantiere o una persona, per la sezione
// «Documenti» delle schede. La query gira con i permessi di chi guarda: un tecnico vede solo
// quelli dei suoi cantieri, un investitore solo quelli resi visibili a lui.
import "server-only";
import { comeUtente, type Utente } from "../contesto";
import { sql } from "../db";
import type { TipoDocumento } from "../documenti";
import { eInterno } from "../ruoli";
import { eUuid } from "./conti";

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
  /** La persona a cui appartiene (un contratto, una ricevuta): con un'operazione, la vede solo lei. */
  contatto_id: string | null;
}

/** La colonna del legame e il suo valore (solo nomi fissi: niente testo dall'esterno nella query). */
export function colonnaLegame(legame: Legame): { colonna: "bene_id" | "operazione_id" | "cantiere_id" | "contatto_id"; id: string } {
  if ("beneId" in legame) return { colonna: "bene_id", id: legame.beneId };
  if ("operazioneId" in legame) return { colonna: "operazione_id", id: legame.operazioneId };
  if ("cantiereId" in legame) return { colonna: "cantiere_id", id: legame.cantiereId };
  return { colonna: "contatto_id", id: legame.contattoId };
}

const COLONNE_LEGAME = ["d.bene_id", "d.operazione_id", "d.cantiere_id", "d.contatto_id"] as const;

/**
 * I documenti legati a una scheda, con i permessi di chi guarda. Quelli d'identità solo
 * all'amministratore: la policy restrittiva del database (0040) li toglie già agli altri; il filtro
 * qui lo dice anche nel codice, come fa l'archivio (soloAmmessi in archivio-documenti.ts).
 */
export async function documentiDi(utente: Utente, legame: Legame, limite = 200): Promise<DocumentoElenco[]> {
  const { colonna, id } = colonnaLegame(legame);
  return comeUtente(utente, (tx) =>
    tx.righe<DocumentoElenco>(sql`
      select d.id, d.titolo, d.tipo, d.nome_file, d.mime, d.dimensione::integer as dimensione,
        d.data_documento::text as data_documento, d.creato_il::text as creato_il,
        d.visibile_cliente, d.visibile_investitori, d.contatto_id
      from public.documenti d
      where ${sql.colonna(`d.${colonna}`, COLONNE_LEGAME)} = ${id}
        ${utente.eAdmin ? sql.vuoto : sql`and d.tipo <> 'identita'`}
      order by coalesce(d.data_documento, d.creato_il::date) desc, d.creato_il desc
      limit ${limite}
    `),
  );
}

/**
 * Gli investitori di un'operazione, per dire a chi appartiene un contratto o una ricevuta che si
 * carica: con la policy documenti_investitore (0036) un documento dell'operazione senza persona lo
 * vedono tutti i suoi investitori. Ogni posizione conta, anche in bozza: il contratto si carica di
 * solito prima della firma. Solo per gli interni: a nessun altro si dice chi c'è nell'operazione.
 */
export async function investitoriOperazione(utente: Utente, operazioneId: string): Promise<{ id: string; nome: string }[]> {
  if (!eInterno(utente.ruolo) || !eUuid(operazioneId)) return [];
  return comeUtente(utente, (tx) =>
    tx.righe<{ id: string; nome: string }>(sql`
      select k.id, k.nome from public.contatti k
      where exists (select 1 from public.posizioni p where p.operazione_id = ${operazioneId} and p.contatto_id = k.id)
      order by lower(k.nome), k.id
      limit 200
    `),
  );
}
