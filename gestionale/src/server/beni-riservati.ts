// I dati riservati di un immobile: offerta max e prezzo limite (con la loro fonte e la data) e le
// Note mie. Stanno in public.beni_riservati (migrazione 0030), una riga per bene con la stessa
// chiave, che leggono e scrivono solo amministratore e soci: collaboratori e clienti leggono i
// beni dei loro cantieri, non questi dati. Qui le scritture comuni a gestionale e server MCP, con
// le precedenze di sempre: il max veloce non scavalca né un Calcolo ROI né un max scritto a mano,
// un Calcolo ROI non scavalca un max scritto a mano. Le Note mie le scrive solo l'amministratore
// dal gestionale: lo controlla il database (trigger proteggi_note_mie).
//
// Per leggerli: `left join public.beni_riservati br on br.id = b.id` (CON_RISERVATI); per chi
// non è interno le colonne arrivano null.
import "server-only";
import { sql } from "./db/sql";
import type { Transazione } from "./db/tipi";

export type FonteMax = "veloce" | "calcolo" | "manuale";

/** Il join dei dati riservati accanto al bene `b`, con alias `br`. */
export const CON_RISERVATI = sql.grezzo("left join public.beni_riservati br on br.id = b.id");

/**
 * Scrive offerta max e prezzo limite di un bene, se la loro fonte lo permette:
 * - «veloce»: solo se non c'è ancora un max o se anche quello era veloce;
 * - «calcolo»: se il max non è scritto a mano;
 * - «manuale» (o null, quando chi lavora a mano li svuota): sempre.
 * Restituisce true se ha scritto.
 */
export async function scriviMax(
  tx: Transazione,
  beneId: string,
  max: { offertaMax: number | null; prezzoLimite: number | null; fonte: FonteMax | null },
): Promise<boolean> {
  const permesso =
    max.fonte === "veloce"
      ? sql`r.fonte_max is null or r.fonte_max = 'veloce'`
      : max.fonte === "calcolo"
        ? sql`r.fonte_max is distinct from 'manuale'`
        : sql`true`;
  const toccate = await tx.esegui(sql`
    insert into public.beni_riservati as r (id, offerta_max, prezzo_limite, fonte_max, max_aggiornato_il)
    values (${beneId}, ${max.offertaMax}, ${max.prezzoLimite}, ${max.fonte}, now())
    on conflict (id) do update set offerta_max = excluded.offerta_max, prezzo_limite = excluded.prezzo_limite,
      fonte_max = excluded.fonte_max, max_aggiornato_il = excluded.max_aggiornato_il
    where ${permesso}
  `);
  return toccate > 0;
}

/** Le Note mie di un bene: il testo dato le sostituisce, null le svuota. Uguali, non si tocca niente. */
export async function scriviNoteMie(tx: Transazione, beneId: string, testo: string | null): Promise<void> {
  if (testo === null) {
    await tx.esegui(sql`update public.beni_riservati set note_mie = null where id = ${beneId} and note_mie is not null`);
    return;
  }
  await tx.esegui(sql`
    insert into public.beni_riservati as r (id, note_mie) values (${beneId}, ${testo})
    on conflict (id) do update set note_mie = excluded.note_mie where r.note_mie is distinct from excluded.note_mie
  `);
}

/**
 * Aggiunge un testo in fondo alle Note mie di un bene, staccato da una riga vuota; se c'è già,
 * non lo ripete. Oltre gli 8000 caratteri si tronca.
 */
export async function aggiungiNoteMie(tx: Transazione, beneId: string, nota: string): Promise<void> {
  await tx.esegui(sql`
    insert into public.beni_riservati as r (id, note_mie) values (${beneId}, left(${nota}::text, 8000))
    on conflict (id) do update set note_mie = case
      when coalesce(r.note_mie, '') = '' then excluded.note_mie
      else left(r.note_mie || E'\n\n' || excluded.note_mie, 8000)
    end
    where r.note_mie is null or position(excluded.note_mie in r.note_mie) = 0
  `);
}
