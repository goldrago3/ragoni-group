// Il prezziario dei cantieri: prezzi unitari IVA esclusa, una riga per lavorazione e impresa.
// Non si sovrascrive mai (la tabella non ha nemmeno il permesso di update): un prezzo nuovo è
// una riga nuova con la sua data, così si vede l'andamento. Il Prezzario regionale entra come
// riferimento (fonte «prezzario_regionale», senza impresa). Lo leggono e lo scrivono solo gli
// interni (policy prezziario_interni): per i collaboratori la tabella è vuota.
//
// Una lavorazione si riconosce dal testo normalizzato e dall'unità di misura (CHIAVE): «Demolizione
// tramezzi» e «demolizione  tramezzi» in mq sono la stessa voce. Il raggruppamento per impresa,
// l'ultimo prezzo e gli scarti stanno in src/app/(interno)/cantieri/_lib/prezzi.ts (funzioni pure).
import "server-only";
import type { FontePrezzo } from "@/app/(interno)/cantieri/_lib/nomi";
import type { PrezzoStorico } from "@/app/(interno)/cantieri/_lib/prezzi";
import { modelloLike, preparaRicerca } from "@/lib/ricerca";
import { comeUtente, type Utente } from "../contesto";
import { ErroreDati, sql, type Frammento } from "../db";
import { eId } from "./cantieri";

/** La chiave di una lavorazione (riga z della tabella prezziario). */
const CHIAVE = sql`(public.normalizza(z.lavorazione) || '|' || public.normalizza(z.unita_misura))`;

export interface PrezzoRegistrato extends PrezzoStorico {
  preventivoId: string | null;
  cantiereId: string | null;
  cantiereCodice: string | null;
  note: string | null;
}

type RigaPrezzo = {
  id: string;
  chiave: string;
  lavorazione: string;
  categoria: string;
  unita_misura: string;
  prezzo_unitario: number;
  impresa_id: string | null;
  impresa_nome: string | null;
  fonte: FontePrezzo;
  codice_regionale: string | null;
  data: string;
  creato_il: string;
  preventivo_id: string | null;
  cantiere_id: string | null;
  cantiere_codice: string | null;
  note: string | null;
};

const SELEZIONE = sql`
  select z.id, ${CHIAVE} as chiave, z.lavorazione, z.categoria, z.unita_misura, z.prezzo_unitario::float8 as prezzo_unitario,
    z.impresa_id, k.nome as impresa_nome, z.fonte, z.codice_regionale, z.data::text as data, z.creato_il::text as creato_il,
    z.preventivo_id, z.cantiere_id, c.codice as cantiere_codice, z.note
  from public.prezziario z
  left join public.contatti k on k.id = z.impresa_id
  left join public.cantieri c on c.id = z.cantiere_id
`;

function daRiga(r: RigaPrezzo): PrezzoRegistrato {
  return {
    id: r.id,
    chiave: r.chiave,
    lavorazione: r.lavorazione,
    categoria: r.categoria,
    unitaMisura: r.unita_misura,
    prezzoUnitario: r.prezzo_unitario,
    impresaId: r.impresa_id,
    impresaNome: r.impresa_nome,
    fonte: r.fonte,
    codiceRegionale: r.codice_regionale,
    data: r.data,
    creatoIl: r.creato_il,
    preventivoId: r.preventivo_id,
    cantiereId: r.cantiere_id,
    cantiereCodice: r.cantiere_codice,
    note: r.note,
  };
}

// ─── Elenco: le lavorazioni, ognuna con tutti i suoi prezzi ─────────────────────────────

export interface FiltriPrezziario {
  testo?: string;
  categoria?: string;
  impresaId?: string;
  fonte?: FontePrezzo;
  pagina: number;
  perPagina: number;
}

/**
 * Quando una riga fa entrare la sua lavorazione nell'elenco. I filtri scelgono le lavorazioni;
 * di ogni lavorazione scelta si mostrano poi tutti i prezzi, per confrontarli.
 */
function corrisponde(f: Omit<FiltriPrezziario, "pagina" | "perPagina">): Frammento {
  const condizioni: Frammento[] = [];
  const { termini } = preparaRicerca(f.testo ?? "");
  for (const t of termini) {
    condizioni.push(sql`(z.testo_ricerca like ${modelloLike(t)} or public.normalizza(coalesce(k.nome, '')) like ${modelloLike(t)})`);
  }
  if (f.categoria) condizioni.push(sql`z.categoria = ${f.categoria}`);
  if (f.impresaId && eId(f.impresaId)) condizioni.push(sql`z.impresa_id = ${f.impresaId}`);
  if (f.fonte) condizioni.push(sql`z.fonte = ${f.fonte}`);
  return condizioni.length > 0 ? sql.unisci(condizioni, " and ") : sql`true`;
}

export async function elencoPrezziario(utente: Utente, f: FiltriPrezziario): Promise<{ prezzi: PrezzoRegistrato[]; lavorazioni: number }> {
  const perPagina = Math.min(Math.max(Math.trunc(f.perPagina), 1), 100);
  const pagina = Math.max(Math.trunc(f.pagina), 1);
  const condizione = corrisponde(f);
  return comeUtente(utente, async (tx) => {
    const gruppi = sql`
      with r as (
        select ${CHIAVE} as chiave, z.categoria, z.lavorazione, z.data, z.creato_il, (${condizione}) as scelta
        from public.prezziario z left join public.contatti k on k.id = z.impresa_id
      )
      select chiave,
        (array_agg(categoria order by data desc, creato_il desc))[1] as categoria,
        (array_agg(lavorazione order by data desc, creato_il desc))[1] as lavorazione
      from r group by chiave having bool_or(scelta)
    `;
    const conta = await tx.una<{ n: number }>(sql`select count(*)::int as n from (${gruppi}) g`);
    const scelte = await tx.righe<{ chiave: string }>(sql`
      select chiave from (${gruppi}) g order by lower(categoria), lower(lavorazione), chiave
      limit ${perPagina} offset ${(pagina - 1) * perPagina}
    `);
    if (scelte.length === 0) return { prezzi: [], lavorazioni: conta?.n ?? 0 };
    const righe = await tx.righe<RigaPrezzo>(sql`
      ${SELEZIONE} where ${CHIAVE} = any(${scelte.map((s) => s.chiave)}::text[])
      order by z.data, z.creato_il
    `);
    // Nell'ordine delle lavorazioni scelte: raggruppaPrezzi tiene l'ordine di arrivo dei gruppi.
    const posizione = new Map(scelte.map((s, i) => [s.chiave, i]));
    const prezzi = righe.map(daRiga).sort((a, b) => (posizione.get(a.chiave) ?? 0) - (posizione.get(b.chiave) ?? 0));
    return { prezzi, lavorazioni: conta?.n ?? 0 };
  });
}

export type OpzioniPrezziario = {
  categorie: string[];
  imprese: { id: string; nome: string }[];
  righe: number;
};

/** Le scelte dei filtri: categorie e imprese che hanno prezzi. */
export async function opzioniPrezziario(utente: Utente): Promise<OpzioniPrezziario> {
  return comeUtente(utente, async (tx) => {
    const categorie = await tx.righe<{ categoria: string }>(sql`
      select distinct categoria from public.prezziario order by categoria limit 300
    `);
    const imprese = await tx.righe<{ id: string; nome: string }>(sql`
      select distinct k.id, k.nome from public.prezziario z join public.contatti k on k.id = z.impresa_id order by k.nome limit 500
    `);
    const conta = await tx.una<{ n: number }>(sql`select count(*)::int as n from public.prezziario`);
    return { categorie: categorie.map((c) => c.categoria), imprese, righe: conta?.n ?? 0 };
  });
}

/** Tutti i prezzi di una lavorazione, dal più vecchio: l'andamento. */
export async function storicoLavorazione(utente: Utente, chiave: string): Promise<PrezzoRegistrato[]> {
  if (!chiave || chiave.length > 400) return [];
  return comeUtente(utente, async (tx) => {
    const righe = await tx.righe<RigaPrezzo>(sql`${SELEZIONE} where ${CHIAVE} = ${chiave} order by z.data, z.creato_il`);
    return righe.map(daRiga);
  });
}

export async function leggiPrezzo(utente: Utente, id: string): Promise<PrezzoRegistrato | null> {
  if (!eId(id)) return null;
  const riga = await comeUtente(utente, (tx) => tx.una<RigaPrezzo>(sql`${SELEZIONE} where z.id = ${id}`));
  return riga ? daRiga(riga) : null;
}

/** L'ultimo prezzo di ogni lavorazione per impresa (e del Prezzario regionale): per il computo. */
export async function prezziRecenti(utente: Utente, limite = 400): Promise<PrezzoRegistrato[]> {
  const righe = await comeUtente(utente, (tx) =>
    tx.righe<RigaPrezzo>(sql`
      select * from (
        select distinct on (${CHIAVE}, coalesce(z.impresa_id::text, z.fonte))
          z.id, ${CHIAVE} as chiave, z.lavorazione, z.categoria, z.unita_misura, z.prezzo_unitario::float8 as prezzo_unitario,
          z.impresa_id, k.nome as impresa_nome, z.fonte, z.codice_regionale, z.data::text as data, z.creato_il::text as creato_il,
          z.preventivo_id, z.cantiere_id, null::text as cantiere_codice, z.note
        from public.prezziario z left join public.contatti k on k.id = z.impresa_id
        order by ${CHIAVE}, coalesce(z.impresa_id::text, z.fonte), z.data desc, z.creato_il desc
      ) ultimi
      order by lower(categoria), lower(lavorazione), prezzo_unitario
      limit ${Math.min(Math.max(limite, 1), 1000)}
    `),
  );
  return righe.map(daRiga);
}

// ─── Scrittura: solo righe nuove ────────────────────────────────────────────────────────

export interface DatiPrezzoDb {
  lavorazione: string;
  categoria: string;
  unitaMisura: string;
  prezzoUnitario: number;
  fonte: FontePrezzo;
  impresaId?: string | undefined;
  codiceRegionale?: string | undefined;
  data: string;
  cantiereId?: string | undefined;
  note?: string | undefined;
}

/** Un prezzo nuovo: sempre una riga nuova, anche se la lavorazione e l'impresa ci sono già. */
export async function registraPrezzo(utente: Utente, d: DatiPrezzoDb): Promise<{ id: string; chiave: string }> {
  if (d.fonte === "prezzario_regionale" && d.impresaId) {
    throw new ErroreDati("regola", "Un prezzo del Prezzario regionale non ha impresa.");
  }
  if (d.fonte !== "prezzario_regionale" && !d.impresaId) {
    throw new ErroreDati("regola", "Scegli l'impresa che ha fatto il prezzo.");
  }
  const riga = await comeUtente(utente, (tx) =>
    tx.una<{ id: string; chiave: string }>(sql`
      insert into public.prezziario as z (lavorazione, categoria, unita_misura, prezzo_unitario, impresa_id, fonte, codice_regionale, data, cantiere_id, note)
      values (${d.lavorazione}, ${d.categoria}, ${d.unitaMisura}, ${d.prezzoUnitario}, ${d.impresaId ?? null}, ${d.fonte},
        ${d.codiceRegionale ?? null}, ${d.data}, ${d.cantiereId ?? null}, ${d.note ?? null})
      returning z.id, ${CHIAVE} as chiave
    `),
  );
  if (!riga) throw new ErroreDati("permesso", "Non puoi aggiungere prezzi.");
  return riga;
}

/** Togliere una riga sbagliata (un errore di battitura): l'unico modo di correggere il prezziario. */
export async function eliminaPrezzo(utente: Utente, id: string): Promise<{ lavorazione: string; chiave: string }> {
  if (!eId(id)) throw new ErroreDati("non_trovato", "Prezzo non trovato.");
  const riga = await comeUtente(utente, (tx) =>
    tx.una<{ lavorazione: string; chiave: string }>(sql`
      delete from public.prezziario z where z.id = ${id} returning z.lavorazione, ${CHIAVE} as chiave
    `),
  );
  if (!riga) throw new ErroreDati("non_trovato", "Prezzo non trovato, o non puoi toglierlo.");
  return riga;
}

/**
 * I prezzi unitari delle voci di un preventivo arrivato, nel prezziario: una riga per voce, con
 * la data del preventivo. La lavorazione prende il nome della voce del computo, se c'è, così i
 * prezzi delle imprese si confrontano. Le voci senza unità o senza prezzo (né quantità da cui
 * ricavarlo) si saltano; quelle già registrate da questo preventivo pure: ripetere non raddoppia.
 */
export async function registraPrezziDaPreventivo(utente: Utente, cantiereId: string, preventivoId: string): Promise<{ registrati: number; saltati: number }> {
  if (!eId(cantiereId) || !eId(preventivoId)) throw new ErroreDati("non_trovato", "Preventivo non trovato.");
  return comeUtente(utente, async (tx) => {
    const preventivo = await tx.una<{ stato: string; voci: number }>(sql`
      select p.stato, (select count(*)::int from public.preventivi_voci v where v.preventivo_id = p.id) as voci
      from public.preventivi p where p.id = ${preventivoId} and p.cantiere_id = ${cantiereId}
    `);
    if (!preventivo) throw new ErroreDati("non_trovato", "Preventivo non trovato.");
    if (preventivo.stato !== "ricevuto" && preventivo.stato !== "scelto") {
      throw new ErroreDati("regola", "Si registrano i prezzi di un preventivo arrivato (ricevuto o scelto).");
    }
    if (preventivo.voci === 0) throw new ErroreDati("regola", "Il preventivo non ha voci: scrivile prima di registrare i prezzi.");
    const registrati = await tx.esegui(sql`
      with voci as (
        select left(coalesce(c.descrizione, v.descrizione), 300) as lavorazione,
          left(coalesce(c.categoria, 'Altro'), 80) as categoria,
          coalesce(nullif(trim(v.unita_misura), ''), c.unita_misura) as unita,
          coalesce(v.prezzo_unitario,
            case when v.quantita > 0 then round(v.importo / v.quantita, 2) end,
            case when c.quantita > 0 then round(v.importo / c.quantita, 2) end) as prezzo,
          c.codice as codice_regionale, p.impresa_id, coalesce(p.data, current_date) as data, p.id as preventivo_id, p.cantiere_id
        from public.preventivi_voci v
        join public.preventivi p on p.id = v.preventivo_id
        left join public.computo_voci c on c.id = v.computo_voce_id
        where p.id = ${preventivoId} and p.cantiere_id = ${cantiereId}
      )
      insert into public.prezziario (lavorazione, categoria, unita_misura, prezzo_unitario, impresa_id, fonte, codice_regionale, data, preventivo_id, cantiere_id)
      select distinct x.lavorazione, x.categoria, x.unita, x.prezzo, x.impresa_id, 'preventivo', x.codice_regionale, x.data, x.preventivo_id, x.cantiere_id
      from voci x
      where x.unita is not null and x.prezzo is not null and x.prezzo >= 0 and x.prezzo < 10000000000
        and not exists (
          select 1 from public.prezziario z
          where z.preventivo_id = x.preventivo_id and public.normalizza(z.lavorazione) = public.normalizza(x.lavorazione)
            and public.normalizza(z.unita_misura) = public.normalizza(x.unita) and z.prezzo_unitario = x.prezzo)
    `);
    return { registrati, saltati: Math.max(preventivo.voci - registrati, 0) };
  });
}
