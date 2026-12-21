import "server-only";
// Il sito pubblico dentro il gestionale: le richieste arrivate dai moduli del sito e gli iscritti
// agli avvisi. Le scrive il server del sito con la chiave segreta (src/pages/api alla radice);
// qui si leggono e si lavorano: stato e note, la revoca del consenso, e una richiesta che diventa
// una persona della rubrica. La RLS lascia leggere e cambiare solo agli interni (0004), e solo le
// colonne con il grant (stato, note, disiscritto_il).
import {
  STATI_ISCRITTO,
  STATI_RICHIESTA,
  type Cerco,
  type Consenso,
  type StatoIscritto,
  type StatoRichiesta,
  type TipoRichiesta,
} from "@/app/(interno)/sito/valori";
import { modelloLike, preparaRicerca } from "@/lib/ricerca";
import { cercaContattoEsistente } from "@/server/annunci";
import { comeUtente, type Utente } from "@/server/contesto";
import { ErroreDati, sql, type Frammento } from "@/server/db";

const ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function dove(condizioni: readonly Frammento[]): Frammento {
  return condizioni.length > 0 ? sql`where ${sql.unisci(condizioni, " and ")}` : sql.vuoto;
}

function iso(espressione: string): Frammento {
  return sql.grezzo(`to_char(${espressione} at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"')`);
}

/** Parole in qualsiasi ordine su nome, email, telefono (anche le sole cifre) e messaggio. */
function perParole(testo: string | undefined, colonne: readonly string[]): Frammento | null {
  const pulito = testo?.trim();
  if (!pulito) return null;
  const { termini } = preparaRicerca(pulito);
  if (termini.length === 0) return null;
  const insieme = sql.grezzo(`public.normalizza(concat_ws(' ', ${colonne.join(", ")}))`);
  return sql.unisci(termini.map((t) => sql`${insieme} like ${modelloLike(t)}`), " and ");
}

function pagine(f: { pagina: number; perPagina: number }) {
  return { perPagina: Math.min(Math.max(Math.trunc(f.perPagina), 1), 200), pagina: Math.max(Math.trunc(f.pagina), 1) };
}

// ---------------------------------------------------------------------------------------------
// Richieste

export type RigaRichiesta = {
  id: string;
  tipo: TipoRichiesta;
  stato: StatoRichiesta;
  nome: string;
  telefono: string | null;
  email: string | null;
  interesse: string | null;
  immobile_slug: string | null;
  messaggio: string | null;
  lingua: string;
  sospetta: boolean;
  creato_il: string;
};

export interface FiltriRichieste {
  testo?: string | undefined;
  stato?: StatoRichiesta | undefined;
  tipo?: TipoRichiesta | undefined;
  /** Senza stato scelto: tutte tranne chiuse e spam (quelle da lavorare). */
  pagina: number;
  perPagina: number;
}

export interface ElencoRichieste {
  righe: RigaRichiesta[];
  totale: number;
  perStato: Partial<Record<StatoRichiesta, number>>;
}

/** Senza filtro di stato si vedono quelle da lavorare: nuove, contattate e in corso. */
export const STATI_APERTI: readonly StatoRichiesta[] = ["nuova", "contattata", "in_corso"];

export async function elencoRichieste(utente: Utente, f: FiltriRichieste): Promise<ElencoRichieste> {
  const { perPagina, pagina } = pagine(f);
  const base: Frammento[] = [];
  if (f.tipo) base.push(sql`r.tipo = ${f.tipo}`);
  const ricerca = perParole(f.testo, ["r.nome", "r.email", "r.telefono", "regexp_replace(coalesce(r.telefono, ''), '[^0-9]', '', 'g')", "r.messaggio", "r.indirizzo"]);
  if (ricerca) base.push(ricerca);
  const tutte = [...base, f.stato ? sql`r.stato = ${f.stato}` : sql`r.stato = any(${STATI_APERTI}::text[])`];
  return comeUtente(utente, async (tx) => {
    const conteggio = await tx.una<{ totale: number }>(sql`select count(*)::int as totale from public.richieste r ${dove(tutte)}`);
    const stati = await tx.righe<{ stato: StatoRichiesta; quanti: number }>(
      sql`select r.stato, count(*)::int as quanti from public.richieste r ${dove(base)} group by r.stato`,
    );
    const righe = await tx.righe<RigaRichiesta>(sql`
      select r.id, r.tipo, r.stato, r.nome, r.telefono, r.email, r.interesse, r.immobile_slug, left(r.messaggio, 200) as messaggio,
        r.lingua, r.sospetta, ${iso("r.creato_il")} as creato_il
      from public.richieste r
      ${dove(tutte)}
      order by r.creato_il desc, r.id
      limit ${perPagina} offset ${(pagina - 1) * perPagina}
    `);
    const perStato: Partial<Record<StatoRichiesta, number>> = {};
    for (const s of stati) if ((STATI_RICHIESTA as readonly string[]).includes(s.stato)) perStato[s.stato] = s.quanti;
    return { righe, totale: conteggio?.totale ?? 0, perStato };
  });
}

export type SchedaRichiesta = RigaRichiesta & {
  indirizzo: string | null;
  stato_immobile: string | null;
  mq: number | null;
  pagina: string | null;
  informativa_versione: string | null;
  note: string | null;
  aggiornato_il: string;
  /** La persona della rubrica con la stessa email, lo stesso telefono o lo stesso nome, se c'è. */
  contatto: { id: string; nome: string } | null;
};

export async function schedaRichiesta(utente: Utente, id: string): Promise<SchedaRichiesta | null> {
  if (!ID.test(id)) return null;
  return comeUtente(utente, async (tx) => {
    const r = await tx.una<Omit<SchedaRichiesta, "contatto">>(sql`
      select r.id, r.tipo, r.stato, r.nome, r.telefono, r.email, r.interesse, r.immobile_slug, r.messaggio, r.lingua, r.sospetta,
        ${iso("r.creato_il")} as creato_il, r.indirizzo, r.stato_immobile, r.mq::float8 as mq, r.pagina, r.informativa_versione,
        r.note, ${iso("r.aggiornato_il")} as aggiornato_il
      from public.richieste r where r.id = ${id}
    `);
    if (!r) return null;
    const trovato = await cercaContattoEsistente(tx, { nome: r.nome, telefono: r.telefono, email: r.email });
    return { ...r, contatto: trovato ? { id: trovato.id, nome: trovato.nome } : null };
  });
}

export async function lavoraRichiesta(utente: Utente, id: string, d: { stato: StatoRichiesta; note?: string | undefined }): Promise<{ nome: string }> {
  if (!ID.test(id)) throw new ErroreDati("non_trovato", "Richiesta non trovata.");
  const riga = await comeUtente(utente, (tx) =>
    tx.una<{ nome: string }>(sql`update public.richieste set stato = ${d.stato}, note = ${d.note?.trim() || null} where id = ${id} returning nome`),
  );
  if (!riga) throw new ErroreDati("non_trovato", "Richiesta non trovata.");
  return riga;
}

/**
 * La persona della richiesta in rubrica: quella che c'è già (stessa regola dei doppioni della
 * rubrica) o una nuova, venditore per una proposta di vendita e cliente per le altre. La richiesta
 * passa a «contattata» se era nuova.
 */
export async function richiestaInRubrica(utente: Utente, id: string): Promise<{ id: string; nome: string; nuovo: boolean }> {
  if (!ID.test(id)) throw new ErroreDati("non_trovato", "Richiesta non trovata.");
  return comeUtente(utente, async (tx) => {
    const r = await tx.una<{ nome: string; telefono: string | null; email: string | null; tipo: TipoRichiesta; giorno: string; messaggio: string | null }>(sql`
      select nome, telefono, email, tipo, to_char(creato_il at time zone 'Europe/Rome', 'DD/MM/YYYY') as giorno, messaggio
      from public.richieste where id = ${id}
    `);
    if (!r) throw new ErroreDati("non_trovato", "Richiesta non trovata.");
    const trovato = await cercaContattoEsistente(tx, { nome: r.nome, telefono: r.telefono, email: r.email });
    if (trovato) return { id: trovato.id, nome: trovato.nome, nuovo: false };
    const email = r.email?.trim().toLowerCase() || null;
    const valida = email && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ? email : null;
    const nota = [`Dal sito: ${r.tipo === "vendita" ? "proposta di vendita" : "richiesta"} del ${r.giorno}.`, r.messaggio?.slice(0, 2000)].filter(Boolean).join("\n");
    const nuovo = await tx.una<{ id: string; nome: string }>(sql`
      insert into public.contatti (tipo, nome, categorie, telefono, email, note)
      values ('persona', ${r.nome.slice(0, 160)}, array[${r.tipo === "vendita" ? "venditore" : "cliente"}]::text[], ${r.telefono}, ${valida}, ${nota})
      returning id, nome
    `);
    if (!nuovo) throw new ErroreDati("permesso", "Non puoi aggiungere persone alla rubrica.");
    return { ...nuovo, nuovo: true };
  });
}

// ---------------------------------------------------------------------------------------------
// Iscritti

export type RigaIscritto = {
  id: string;
  email: string;
  cerco: Cerco;
  lingua: string;
  stato: StatoIscritto;
  consenso_il: string;
  disiscritto_il: string | null;
  note: string | null;
};

export interface FiltriIscritti {
  testo?: string | undefined;
  stato?: StatoIscritto | undefined;
  cerco?: Cerco | undefined;
  consenso: Consenso;
  pagina: number;
  perPagina: number;
}

export interface ElencoIscritti {
  righe: RigaIscritto[];
  totale: number;
  perStato: Partial<Record<StatoIscritto, number>>;
}

export async function elencoIscritti(utente: Utente, f: FiltriIscritti): Promise<ElencoIscritti> {
  const { perPagina, pagina } = pagine(f);
  const base: Frammento[] = [];
  if (f.consenso === "attivi") base.push(sql`i.disiscritto_il is null`);
  else if (f.consenso === "disiscritti") base.push(sql`i.disiscritto_il is not null`);
  if (f.cerco) base.push(sql`i.cerco = ${f.cerco}`);
  const ricerca = perParole(f.testo, ["i.email", "i.note"]);
  if (ricerca) base.push(ricerca);
  const tutte = f.stato ? [...base, sql`i.stato = ${f.stato}`] : base;
  return comeUtente(utente, async (tx) => {
    const conteggio = await tx.una<{ totale: number }>(sql`select count(*)::int as totale from public.iscritti i ${dove(tutte)}`);
    const stati = await tx.righe<{ stato: StatoIscritto; quanti: number }>(
      sql`select i.stato, count(*)::int as quanti from public.iscritti i ${dove(base)} group by i.stato`,
    );
    const righe = await tx.righe<RigaIscritto>(sql`
      select i.id, i.email, i.cerco, i.lingua, i.stato, ${iso("i.consenso_il")} as consenso_il,
        ${iso("i.disiscritto_il")} as disiscritto_il, i.note
      from public.iscritti i
      ${dove(tutte)}
      order by i.consenso_il desc, i.id
      limit ${perPagina} offset ${(pagina - 1) * perPagina}
    `);
    const perStato: Partial<Record<StatoIscritto, number>> = {};
    for (const s of stati) if ((STATI_ISCRITTO as readonly string[]).includes(s.stato)) perStato[s.stato] = s.quanti;
    return { righe, totale: conteggio?.totale ?? 0, perStato };
  });
}

export type SchedaIscritto = RigaIscritto & {
  informativa_versione: string | null;
  aggiornato_il: string;
  contatto: { id: string; nome: string } | null;
};

export async function schedaIscritto(utente: Utente, id: string): Promise<SchedaIscritto | null> {
  if (!ID.test(id)) return null;
  return comeUtente(utente, async (tx) => {
    const i = await tx.una<Omit<SchedaIscritto, "contatto">>(sql`
      select i.id, i.email, i.cerco, i.lingua, i.stato, ${iso("i.consenso_il")} as consenso_il,
        ${iso("i.disiscritto_il")} as disiscritto_il, i.note, i.informativa_versione, ${iso("i.aggiornato_il")} as aggiornato_il
      from public.iscritti i where i.id = ${id}
    `);
    if (!i) return null;
    const contatto = await tx.una<{ id: string; nome: string }>(
      sql`select id, nome from public.contatti where anonimizzato_il is null and email = ${i.email} order by archiviato, creato_il limit 1`,
    );
    return { ...i, contatto: contatto ?? null };
  });
}

export async function lavoraIscritto(utente: Utente, id: string, d: { stato: StatoIscritto; note?: string | undefined }): Promise<{ email: string }> {
  if (!ID.test(id)) throw new ErroreDati("non_trovato", "Iscritto non trovato.");
  const riga = await comeUtente(utente, (tx) =>
    tx.una<{ email: string }>(sql`update public.iscritti set stato = ${d.stato}, note = ${d.note?.trim() || null} where id = ${id} returning email`),
  );
  if (!riga) throw new ErroreDati("non_trovato", "Iscritto non trovato.");
  return riga;
}

/** Revoca il consenso (chi lo chiede per telefono o per email): non riceve più avvisi. */
export async function disiscrivi(utente: Utente, id: string): Promise<{ email: string }> {
  if (!ID.test(id)) throw new ErroreDati("non_trovato", "Iscritto non trovato.");
  const riga = await comeUtente(utente, (tx) =>
    tx.una<{ email: string }>(sql`update public.iscritti set disiscritto_il = coalesce(disiscritto_il, now()) where id = ${id} returning email`),
  );
  if (!riga) throw new ErroreDati("non_trovato", "Iscritto non trovato.");
  return riga;
}
