// Lo scadenzario letto in un posto solo, per la pagina Scadenze e per lo strumento «scadenze della
// settimana» del server MCP: la stessa vista (public.scadenzario, che gira con i permessi di chi
// guarda), le stesse regole per le scadute, per la fine del periodo e per l'ordine. Prima lo
// strumento aveva una sua query (scadute solo degli ultimi 30 giorni, «oggi più n giorni» al posto
// della settimana da lunedì a domenica, le voci senza ora in fondo): Claude e la pagina davano
// voci diverse per la stessa settimana. Qui niente comeUtente: la transazione la apre chi chiama,
// con l'identità della persona (la pagina con la sessione, il server MCP con il token).
import "server-only";
import { lunediDi, piuGiorni } from "@/app/(interno)/scadenze/_lib/settimane";
import {
  GRUPPI_SCADENZARIO,
  TIPI_DA_INCASSARE,
  TIPI_DA_PAGARE,
  type GruppoScadenzario,
  type SommeScadenzario,
  type VoceScadenzario,
} from "@/app/(interno)/scadenze/tipi";
import { ErroreDati } from "./db/errori";
import { sql } from "./db/sql";
import type { Transazione } from "./db/tipi";

/** Quante scadute si mostrano al massimo (il numero vero lo dice `scadute`). */
export const MASSIMO_SCADUTE = 200;

export interface OpzioniScadenzario {
  /** Oggi a Roma, 'AAAA-MM-GG' (lo calcola chi chiama: le prove lo fissano). */
  oggi: string;
  /** Fino alla domenica di quante settimane, contando questa (1 = fino a domenica). */
  settimane: number;
  gruppo?: GruppoScadenzario | undefined;
}

export interface Scadenzario {
  voci: VoceScadenzario[];
  /** Tutte le scadute ancora aperte, anche oltre le MASSIMO_SCADUTE mostrate. */
  scadute: number;
  /** La domenica dell'ultima settimana. */
  fine: string;
  somme: SommeScadenzario;
}

const COLONNE = sql`s.data::text as data, to_char(s.ora at time zone 'Europe/Rome', 'HH24:MI') as ora, s.tipo, s.titolo,
  s.importo::float8 as importo, s.codice, coalesce(o.nome, c.nome, b.nome) as nome, s.riferimento, s.riferimento_id, s.fonte, s.fonte_id`;

/** La vista con il nome della cosa a cui la voce è legata: il codice da solo non si riconosce. */
const DA = sql`public.scadenzario s
  left join public.operazioni o on s.riferimento = 'operazione' and o.id = s.riferimento_id
  left join public.cantieri c on s.riferimento = 'cantiere' and c.id = s.riferimento_id
  left join public.beni b on s.riferimento = 'bene' and b.id = s.riferimento_id`;

/** Da 1 a 53 settimane: oltre l'anno lo scadenzario non serve, sotto la settimana non esiste. */
export function settimaneValide(settimane: number): number {
  return Math.min(Math.max(Math.trunc(settimane), 1), 53);
}

/** La domenica dell'ultima delle `settimane` settimane, contando quella di `oggi`. */
export function fineScadenzario(oggi: string, settimane: number): string {
  return piuGiorni(lunediDi(oggi), settimaneValide(settimane) * 7 - 1);
}

/**
 * Le voci dello scadenzario: quelle ancora aperte prima di oggi (le scadute, dalla più vecchia, al
 * massimo 200) e quelle da oggi fino alla domenica di `settimane` settimane dopo questa. Il numero
 * delle scadute e le somme da pagare (fisco compreso) e da incassare le fa il database su tutte le
 * voci fino a quella domenica, anche oltre le 200 scadute mostrate; le voci senza importo restano
 * fuori dalle somme e si contano a parte.
 */
export async function leggiScadenzario(tx: Transazione, opzioni: OpzioniScadenzario): Promise<Scadenzario> {
  const { oggi } = opzioni;
  const fine = fineScadenzario(oggi, opzioni.settimane);
  const tipi = opzioni.gruppo ? sql`and s.tipo = any(${[...GRUPPI_SCADENZARIO[opzioni.gruppo]]}::text[])` : sql.vuoto;
  const pagare = [...TIPI_DA_PAGARE];
  const incassare = [...TIPI_DA_INCASSARE];
  const conti = await tx.una<{
    scadute: number;
    pagare: number;
    pagare_con: number;
    pagare_senza: number;
    incassare: number;
    incassare_con: number;
    incassare_senza: number;
  }>(sql`
    select count(*) filter (where s.data < ${oggi}::date)::int as scadute,
      coalesce(sum(s.importo) filter (where s.tipo = any(${pagare}::text[])), 0)::float8 as pagare,
      count(s.importo) filter (where s.tipo = any(${pagare}::text[]))::int as pagare_con,
      count(*) filter (where s.tipo = any(${pagare}::text[]) and s.importo is null)::int as pagare_senza,
      coalesce(sum(s.importo) filter (where s.tipo = any(${incassare}::text[])), 0)::float8 as incassare,
      count(s.importo) filter (where s.tipo = any(${incassare}::text[]))::int as incassare_con,
      count(*) filter (where s.tipo = any(${incassare}::text[]) and s.importo is null)::int as incassare_senza
    from public.scadenzario s
    where s.data <= ${fine}::date ${tipi}`);
  if (!conti) throw new ErroreDati("sconosciuto");
  const scadute = await tx.righe<VoceScadenzario>(sql`
    select ${COLONNE} from ${DA}
    where s.data < ${oggi}::date ${tipi}
    order by s.data, s.ora nulls first, s.titolo limit ${MASSIMO_SCADUTE}`);
  const prossime = await tx.righe<VoceScadenzario>(sql`
    select ${COLONNE} from ${DA}
    where s.data between ${oggi}::date and ${fine}::date ${tipi}
    order by s.data, s.ora nulls first, s.titolo limit 1000`);
  return {
    voci: [...scadute, ...prossime],
    scadute: conti.scadute,
    fine,
    somme: {
      daPagare: { importo: conti.pagare, conImporto: conti.pagare_con, senzaImporto: conti.pagare_senza },
      daIncassare: { importo: conti.incassare, conImporto: conti.incassare_con, senzaImporto: conti.incassare_senza },
    },
  };
}
