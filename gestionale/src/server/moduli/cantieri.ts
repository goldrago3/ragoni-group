// I cantieri: elenco, scheda, computo metrico, preventivi delle imprese, SAL, varianti,
// pagamenti, diario e cronoprogramma. Ogni query gira con i permessi di chi chiede
// (comeUtente): le policy RLS decidono che cosa si vede e che cosa si scrive. Un tecnico vede
// solo i cantieri a cui è assegnato; un'impresa solo i suoi preventivi, i suoi SAL e i suoi
// pagamenti; il direttore dei lavori approva i SAL dalle funzioni del database (presenta_sal,
// approva_sal, riapri_sal), mai con una modifica diretta.
//
// Ragoni Renovation è consulente: imprese e direttore dei lavori fatturano al cliente. I
// pagamenti di un cantiere di un cliente li fa il cliente (pagatore «cliente», lo impone il
// trigger controlla_pagatore); su quelli delle nostre operazioni paghiamo noi.
//
// Collaboratori e clienti non leggono la rubrica (migrazione 0020): i nomi di imprese, committente
// e beneficiari arrivano dalla funzione contatti_cantiere, che dà solo nome, ruoli, telefono ed
// email delle persone del cantiere, con le regole delle policy (l'impresa non vede le concorrenti).
// Le imprese non leggono nemmeno i prezzi di riferimento del computo (la nostra stima): le
// lavorazioni, con le quantità, arrivano a loro da lavorazioni_cantiere. E non leggono il budget
// dei lavori del committente: i loro cantieri arrivano da cantieri_impresa(), senza budget.
//
// Le date escono come testo 'AAAA-MM-GG', gli importi come numeri (float8): mai Date o
// stringhe numeriche nelle pagine. I conti (margine, scostamenti, confronto) stanno in
// src/app/(interno)/cantieri/_lib, funzioni pure provate a parte.
import "server-only";
import { z } from "zod";
import { modelloLike, preparaRicerca } from "@/lib/ricerca";
import type {
  Pagatore,
  RuoloCantiere,
  StatoAttivita,
  StatoCantiere,
  StatoPagamento,
  StatoPreventivo,
  StatoSal,
  StatoVariante,
} from "@/app/(interno)/cantieri/_lib/nomi";
import { comeUtente, type Utente } from "../contesto";
import { ErroreDati, sql, type Frammento, type Transazione } from "../db";

/** Un identificativo valido: gli id che arrivano dall'indirizzo si controllano prima della query. */
export function eId(valore: unknown): valore is string {
  return typeof valore === "string" && z.uuid().safeParse(valore).success;
}

function richiedi<T>(riga: T | null, messaggio = "Elemento non trovato o non accessibile."): T {
  if (riga === null) throw new ErroreDati("non_trovato", messaggio);
  return riga;
}

function ruoliDa(testo: string | null): RuoloCantiere[] {
  return (testo ?? "").split(",").filter((r): r is RuoloCantiere => r === "tecnico" || r === "direttore_lavori" || r === "impresa");
}

/** Un doppione con un messaggio che dice quale (il vincolo non si mostra mai così com'è). */
function doppione(errore: unknown, vincolo: string, messaggio: string): never {
  if (errore instanceof ErroreDati && errore.codice === "doppione" && (errore.vincolo === undefined || errore.vincolo === vincolo)) {
    throw new ErroreDati("doppione", messaggio, errore.vincolo);
  }
  throw errore;
}

/**
 * La rubrica del cantiere che chi chiede può vedere, come CTE «rubrica» (contatto_id, nome): per
 * gli interni tutte le persone del cantiere, per gli altri quelle che le policy fanno vedere.
 */
function rubricaDi(cantiereId: string): Frammento {
  return sql`rubrica as (select contatto_id, nome from public.contatti_cantiere(${cantiereId}::uuid))`;
}

/** Il nome del committente di un cantiere `c`: dalla rubrica per gli interni, dalla funzione per gli altri. */
const NOME_CLIENTE = sql`coalesce(k.nome, (select x.nome from public.contatti_cantiere(c.id) x where x.contatto_id = c.cliente_id))`;

/**
 * I cantieri che chi chiede può leggere, come CTE «cv» con le colonne della tabella: dalla
 * tabella (RLS) per interni, tecnico, direttore dei lavori e cliente; da cantieri_impresa() per
 * l'impresa, che la riga intera non la legge (migrazione 0020): per lei il budget è mancante.
 */
const CANTIERI_VISIBILI = sql`cv as (
  select c.id, c.codice, c.nome, c.stato, c.bene_id, c.operazione_id, c.cliente_id, c.inizio_previsto, c.fine_prevista,
    c.inizio_effettivo, c.fine_effettiva, c.budget_lavori, c.descrizione, c.testo_ricerca, c.creato_il, c.aggiornato_il
  from public.cantieri c
  union all
  select i.id, i.codice, i.nome, i.stato, i.bene_id, i.operazione_id, i.cliente_id, i.inizio_previsto, i.fine_prevista,
    i.inizio_effettivo, i.fine_effettiva, null::numeric, i.descrizione, i.testo_ricerca, i.creato_il, i.aggiornato_il
  from public.cantieri_impresa() i
)`;

// ─── Elenco ─────────────────────────────────────────────────────────────────────────────

export type CantiereElenco = {
  id: string;
  codice: string;
  nome: string;
  stato: StatoCantiere;
  bene_id: string;
  cliente_id: string | null;
  cliente_nome: string | null;
  operazione_id: string | null;
  operazione_codice: string | null;
  inizio: string | null;
  fine_prevista: string | null;
  fine_effettiva: string | null;
  budget_lavori: number | null;
  aggiornato_il: string;
  sal_da_approvare: number;
  sal_in_bozza: number;
  miei_ruoli: RuoloCantiere[];
  ultimo_diario: string | null;
  /** Attività già iniziate (per data) e non finite. */
  attivita_aperte: number;
};

export const ORDINAMENTI_CANTIERI = ["aggiornato", "codice", "inizio", "fine", "budget"] as const;
export type OrdinamentoCantieri = (typeof ORDINAMENTI_CANTIERI)[number];
const COLONNE_ORDINE: Record<OrdinamentoCantieri, string> = {
  aggiornato: "aggiornato",
  codice: "codice",
  inizio: "inizio",
  fine: "fine_prevista",
  budget: "budget_lavori",
};

export interface FiltriCantieri {
  testo?: string;
  stato?: StatoCantiere;
  committente?: "cliente" | "operazione";
  ordina: OrdinamentoCantieri;
  verso: "asc" | "desc";
  pagina: number;
  perPagina: number;
}

function condizioniCantieri(filtri: Pick<FiltriCantieri, "testo" | "stato" | "committente">): Frammento {
  const condizioni: Frammento[] = [];
  const { termini, codice } = preparaRicerca(filtri.testo ?? "");
  const perParole =
    termini.length > 0
      ? sql.unisci(
          termini.map((t) => sql`(c.testo_ricerca like ${modelloLike(t)} or public.normalizza(coalesce(k.nome, '')) like ${modelloLike(t)})`),
          " and ",
        )
      : null;
  const perCodice = codice ? sql`(c.codice = ${codice} or c.codice like ${`${codice}/%`})` : null;
  if (perParole && perCodice) condizioni.push(sql`(${perCodice} or (${perParole}))`);
  else if (perParole ?? perCodice) condizioni.push((perParole ?? perCodice) as Frammento);
  if (filtri.stato) condizioni.push(sql`c.stato = ${filtri.stato}`);
  if (filtri.committente === "cliente") condizioni.push(sql`c.cliente_id is not null`);
  if (filtri.committente === "operazione") condizioni.push(sql`c.operazione_id is not null`);
  return condizioni.length > 0 ? sql`where ${sql.unisci(condizioni, " and ")}` : sql.vuoto;
}

/** I cantieri che chi chiede può vedere (ai collaboratori solo i loro), filtrati e a pagine. */
export async function elencoCantieri(utente: Utente, filtri: FiltriCantieri): Promise<{ righe: CantiereElenco[]; totale: number }> {
  const dove = condizioniCantieri(filtri);
  const colonna = sql.colonna(COLONNE_ORDINE[filtri.ordina] ?? "aggiornato", Object.values(COLONNE_ORDINE));
  const perPagina = Math.min(Math.max(filtri.perPagina, 1), 100);
  const scarto = (Math.max(filtri.pagina, 1) - 1) * perPagina;
  return comeUtente(utente, async (tx) => {
    const conta = await tx.una<{ n: number }>(sql`
      with ${CANTIERI_VISIBILI}
      select count(*)::int as n from cv c left join public.contatti k on k.id = c.cliente_id ${dove}
    `);
    const righe = await tx.righe<CantiereElenco & { miei: string | null }>(sql`
      with ${CANTIERI_VISIBILI}, base as (
        select c.id, c.codice, c.nome, c.stato, c.bene_id, c.cliente_id, ${NOME_CLIENTE} as cliente_nome,
          c.operazione_id, o.codice as operazione_codice,
          coalesce(c.inizio_effettivo, c.inizio_previsto)::text as inizio,
          c.fine_prevista::text as fine_prevista, c.fine_effettiva::text as fine_effettiva,
          c.budget_lavori::float8 as budget_lavori, c.aggiornato_il as aggiornato, c.aggiornato_il::text as aggiornato_il,
          (select count(*)::int from public.sal s where s.cantiere_id = c.id and s.stato = 'presentato') as sal_da_approvare,
          (select count(*)::int from public.sal s where s.cantiere_id = c.id and s.stato in ('bozza', 'respinto')) as sal_in_bozza,
          (select string_agg(a.ruolo, ',' order by a.ruolo) from public.cantieri_assegnazioni a
            where a.cantiere_id = c.id and a.utente_id = ${utente.id}) as miei,
          (select max(d.data)::text from public.diario d where d.cantiere_id = c.id) as ultimo_diario,
          (select count(*)::int from public.attivita t where t.cantiere_id = c.id and t.stato in ('da_fare', 'in_corso', 'bloccata')
            and t.inizio <= current_date) as attivita_aperte
        from cv c
        left join public.contatti k on k.id = c.cliente_id
        left join public.operazioni o on o.id = c.operazione_id
        ${dove}
      )
      select * from base
      order by ${colonna} ${sql.direzione(filtri.verso)} nulls last, codice
      limit ${perPagina} offset ${scarto}
    `);
    return {
      righe: righe.map(({ miei, ...riga }) => ({ ...riga, miei_ruoli: ruoliDa(miei) })),
      totale: conta?.n ?? 0,
    };
  });
}

export type QuadroCantieri = {
  in_corso: number;
  in_ritardo: number;
  sal_da_approvare: number;
  /** Pagamenti previsti da oggi a 30 giorni (non quelli con la data già passata). */
  pagamenti_30: number;
  pagamenti_30_numero: number;
  /** Pagamenti previsti con la data passata, non ancora segnati pagati. */
  pagamenti_scaduti: number;
  pagamenti_scaduti_numero: number;
};

/** I numeri in cima all'elenco (per gli interni): che cosa chiede attenzione. */
export async function quadroCantieri(utente: Utente): Promise<QuadroCantieri> {
  const riga = await comeUtente(utente, (tx) =>
    tx.una<QuadroCantieri>(sql`
      select
        (select count(*)::int from public.cantieri where stato = 'in_corso') as in_corso,
        (select count(*)::int from public.cantieri
          where stato <> 'chiuso' and fine_effettiva is null and fine_prevista < current_date) as in_ritardo,
        (select count(*)::int from public.sal where stato = 'presentato') as sal_da_approvare,
        (select coalesce(sum(importo), 0)::float8 from public.pagamenti
          where stato = 'previsto' and data_prevista between current_date and current_date + 30) as pagamenti_30,
        (select count(*)::int from public.pagamenti
          where stato = 'previsto' and data_prevista between current_date and current_date + 30) as pagamenti_30_numero,
        (select coalesce(sum(importo), 0)::float8 from public.pagamenti
          where stato = 'previsto' and data_prevista < current_date) as pagamenti_scaduti,
        (select count(*)::int from public.pagamenti
          where stato = 'previsto' and data_prevista < current_date) as pagamenti_scaduti_numero
    `),
  );
  return riga ?? { in_corso: 0, in_ritardo: 0, sal_da_approvare: 0, pagamenti_30: 0, pagamenti_30_numero: 0, pagamenti_scaduti: 0, pagamenti_scaduti_numero: 0 };
}

// ─── Scheda ─────────────────────────────────────────────────────────────────────────────

export type Cantiere = {
  id: string;
  codice: string;
  nome: string;
  stato: StatoCantiere;
  bene_id: string;
  /** Il codice dell'immobile (il cantiere ha lo stesso, con /2, /3… dal secondo). */
  bene_codice: string | null;
  operazione_id: string | null;
  operazione_codice: string | null;
  cliente_id: string | null;
  cliente_nome: string | null;
  inizio_previsto: string | null;
  fine_prevista: string | null;
  inizio_effettivo: string | null;
  fine_effettiva: string | null;
  budget_lavori: number | null;
  descrizione: string | null;
  creato_il: string;
  aggiornato_il: string;
  miei_ruoli: RuoloCantiere[];
};

export async function leggiCantiere(utente: Utente, id: string): Promise<Cantiere | null> {
  if (!eId(id)) return null;
  const riga = await comeUtente(utente, (tx) =>
    tx.una<Omit<Cantiere, "miei_ruoli"> & { miei: string | null }>(sql`
      with ${CANTIERI_VISIBILI}
      select c.id, c.codice, c.nome, c.stato, c.bene_id, b.codice as bene_codice, c.operazione_id, o.codice as operazione_codice,
        c.cliente_id, ${NOME_CLIENTE} as cliente_nome,
        c.inizio_previsto::text as inizio_previsto, c.fine_prevista::text as fine_prevista,
        c.inizio_effettivo::text as inizio_effettivo, c.fine_effettiva::text as fine_effettiva,
        c.budget_lavori::float8 as budget_lavori, c.descrizione, c.creato_il::text as creato_il,
        c.aggiornato_il::text as aggiornato_il,
        (select string_agg(a.ruolo, ',' order by a.ruolo) from public.cantieri_assegnazioni a
          where a.cantiere_id = c.id and a.utente_id = ${utente.id}) as miei
      from cv c
      left join public.beni b on b.id = c.bene_id
      left join public.contatti k on k.id = c.cliente_id
      left join public.operazioni o on o.id = c.operazione_id
      where c.id = ${id}
    `),
  );
  if (!riga) return null;
  const { miei, ...cantiere } = riga;
  return { ...cantiere, miei_ruoli: ruoliDa(miei) };
}

export type ConteggiCantiere = {
  computo: number;
  preventivi: number;
  sal: number;
  sal_da_approvare: number;
  varianti: number;
  pagamenti: number;
  diario: number;
  attivita: number;
  documenti: number;
};

/** Quante cose ci sono in ogni scheda (quelle che chi chiede può vedere). */
export async function conteggiCantiere(utente: Utente, id: string): Promise<ConteggiCantiere> {
  const vuoti: ConteggiCantiere = { computo: 0, preventivi: 0, sal: 0, sal_da_approvare: 0, varianti: 0, pagamenti: 0, diario: 0, attivita: 0, documenti: 0 };
  if (!eId(id)) return vuoti;
  const riga = await comeUtente(utente, (tx) =>
    tx.una<ConteggiCantiere>(sql`
      select
        (select count(*)::int from public.lavorazioni_cantiere(${id}::uuid)) as computo,
        (select count(*)::int from public.preventivi where cantiere_id = ${id}) as preventivi,
        (select count(*)::int from public.sal where cantiere_id = ${id}) as sal,
        (select count(*)::int from public.sal where cantiere_id = ${id} and stato = 'presentato') as sal_da_approvare,
        (select count(*)::int from public.varianti where cantiere_id = ${id}) as varianti,
        (select count(*)::int from public.pagamenti where cantiere_id = ${id} and stato <> 'annullato') as pagamenti,
        (select count(*)::int from public.diario where cantiere_id = ${id}) as diario,
        (select count(*)::int from public.attivita where cantiere_id = ${id}) as attivita,
        (select count(*)::int from public.documenti where cantiere_id = ${id}) as documenti
    `),
  );
  return riga ?? vuoti;
}

export type PersonaCantiere = {
  utente_id: string;
  nome: string;
  ruolo: RuoloCantiere | null;
  contatto_id: string | null;
};

/** Chi lavora nel cantiere (e chi ha scritto nel diario), con il nome: funzione persone_cantiere. */
export async function personeCantiere(utente: Utente, id: string): Promise<PersonaCantiere[]> {
  if (!eId(id)) return [];
  return comeUtente(utente, (tx) =>
    tx.righe<PersonaCantiere>(sql`
      select utente_id, nome, ruolo, contatto_id from public.persone_cantiere(${id}::uuid)
      order by case ruolo when 'direttore_lavori' then 1 when 'tecnico' then 2 when 'impresa' then 3 else 4 end, nome
    `),
  );
}

export type ContattoCantiere = {
  contatto_id: string;
  nome: string;
  /** I ruoli nel cantiere (committente, impresa, direttore dei lavori…); vuoto per chi riceve solo pagamenti. */
  ruoli: string[];
  telefono: string | null;
  email: string | null;
};

/**
 * Le persone della rubrica che lavorano nel cantiere, con telefono ed email: funzione
 * contatti_cantiere (le stesse regole delle policy; niente note né dati fiscali).
 */
export async function contattiCantiere(utente: Utente, id: string): Promise<ContattoCantiere[]> {
  if (!eId(id)) return [];
  return comeUtente(utente, (tx) =>
    tx.righe<ContattoCantiere>(sql`
      select contatto_id, nome, ruoli, telefono, email from public.contatti_cantiere(${id}::uuid)
      order by case
        when 'direttore_lavori' = any(ruoli) then 1 when 'tecnico' = any(ruoli) then 2
        when 'impresa' = any(ruoli) or 'impiantista' = any(ruoli) then 3 when 'cliente' = any(ruoli) then 4 else 5 end, nome
    `),
  );
}

// ─── Nuovo cantiere, modifica, persone assegnate (interni) ──────────────────────────────

export type OpzioniNuovoCantiere = {
  beni: { id: string; codice: string; nome: string }[];
  clienti: { id: string; nome: string }[];
  operazioni: { id: string; codice: string; nome: string }[];
};

export async function opzioniNuovoCantiere(utente: Utente): Promise<OpzioniNuovoCantiere> {
  return comeUtente(utente, async (tx) => ({
    beni: await tx.righe<{ id: string; codice: string; nome: string }>(sql`
      select id, codice, nome from public.beni where canale = 'cliente' order by codice limit 500
    `),
    clienti: await tx.righe<{ id: string; nome: string }>(sql`
      select id, nome from public.contatti
      where not archiviato and anonimizzato_il is null and 'cliente' = any(categorie)
      order by nome limit 500
    `),
    operazioni: await tx.righe<{ id: string; codice: string; nome: string }>(sql`
      select id, codice, nome from public.operazioni where stato not in ('chiusa', 'abbandonata') order by codice limit 500
    `),
  }));
}

export interface DatiCantiereDb {
  stato: StatoCantiere;
  inizioPrevisto?: string;
  finePrevista?: string;
  inizioEffettivo?: string;
  fineEffettiva?: string;
  budgetLavori?: number;
  descrizione?: string;
}

/** Nuovo cantiere: codice e nome vengono dal bene (trigger prepara_cantiere). */
export async function creaCantiere(
  utente: Utente,
  committente: { beneId: string; clienteId: string } | { operazioneId: string },
  d: DatiCantiereDb,
): Promise<string> {
  return comeUtente(utente, async (tx) => {
    let beneId: string;
    let clienteId: string | null = null;
    let operazioneId: string | null = null;
    if ("operazioneId" in committente) {
      const operazione = richiedi(
        await tx.una<{ bene_id: string }>(sql`select bene_id from public.operazioni where id = ${committente.operazioneId}`),
        "L'operazione non esiste.",
      );
      beneId = operazione.bene_id;
      operazioneId = committente.operazioneId;
    } else {
      beneId = committente.beneId;
      clienteId = committente.clienteId;
    }
    const riga = await tx.una<{ id: string }>(sql`
      insert into public.cantieri (bene_id, operazione_id, cliente_id, stato, inizio_previsto, fine_prevista,
        inizio_effettivo, fine_effettiva, budget_lavori, descrizione)
      values (${beneId}, ${operazioneId}, ${clienteId}, ${d.stato}, ${d.inizioPrevisto ?? null}, ${d.finePrevista ?? null},
        ${d.inizioEffettivo ?? null}, ${d.fineEffettiva ?? null}, ${d.budgetLavori ?? null}, ${d.descrizione ?? null})
      returning id
    `);
    return richiedi(riga).id;
  });
}

/** Stato, date, budget e descrizione; il cliente si può correggere, il bene no (dà il codice). */
export async function modificaCantiere(utente: Utente, id: string, clienteId: string | undefined, d: DatiCantiereDb): Promise<void> {
  const toccate = await comeUtente(utente, (tx) =>
    tx.esegui(sql`
      update public.cantieri set
        stato = ${d.stato},
        inizio_previsto = ${d.inizioPrevisto ?? null}, fine_prevista = ${d.finePrevista ?? null},
        inizio_effettivo = ${d.inizioEffettivo ?? null}, fine_effettiva = ${d.fineEffettiva ?? null},
        budget_lavori = ${d.budgetLavori ?? null}, descrizione = ${d.descrizione ?? null},
        cliente_id = case when cliente_id is not null then coalesce(${clienteId ?? null}::uuid, cliente_id) else cliente_id end
      where id = ${id}
    `),
  );
  if (toccate === 0) throw new ErroreDati("non_trovato", "Il cantiere non esiste o non puoi modificarlo.");
}

export type Assegnazione = {
  id: string;
  utente_id: string;
  nome: string;
  email: string;
  ruolo: RuoloCantiere;
  attivo: boolean;
  contatto_id: string | null;
};

export async function assegnazioniCantiere(utente: Utente, id: string): Promise<Assegnazione[]> {
  if (!eId(id)) return [];
  return comeUtente(utente, (tx) =>
    tx.righe<Assegnazione>(sql`
      select a.id, a.utente_id, p.nome, p.email, a.ruolo, p.attivo, p.contatto_id
      from public.cantieri_assegnazioni a join public.profili p on p.id = a.utente_id
      where a.cantiere_id = ${id}
      order by case a.ruolo when 'direttore_lavori' then 1 when 'tecnico' then 2 else 3 end, p.nome
    `),
  );
}

/** I collaboratori attivi, da assegnare ai cantieri. */
export async function collaboratoriAssegnabili(utente: Utente): Promise<{ id: string; nome: string; email: string }[]> {
  return comeUtente(utente, (tx) =>
    tx.righe<{ id: string; nome: string; email: string }>(sql`
      select id, nome, email from public.profili where ruolo = 'collaboratore' and attivo order by nome
    `),
  );
}

/**
 * Collega una persona della rubrica al cantiere (se non lo è già): così entra nella squadra che
 * collaboratori e cliente vedono (funzione contatti_cantiere) e la scheda la elenca.
 */
async function collegaAlCantiere(tx: Transazione, cantiereId: string, contattoId: string, ruolo: string): Promise<void> {
  await tx.esegui(sql`
    insert into public.collegamenti (contatto_id, cantiere_id, ruolo)
    select ${contattoId}::uuid, ${cantiereId}::uuid, ${ruolo}::text
    where not exists (
      select 1 from public.collegamenti l
      where l.contatto_id = ${contattoId}::uuid and l.cantiere_id = ${cantiereId}::uuid and l.ruolo = ${ruolo}::text)
  `);
}

/**
 * Toglie il collegamento con il cantiere quando ne cade il motivo: nessuna assegnazione con quel
 * ruolo e, per un'impresa, nessun preventivo scelto. Così chi esce dalla squadra, o l'impresa il
 * cui preventivo non è più scelto, non resta tra le persone che collaboratori e cliente vedono.
 * Un collegamento con una nota l'ha scritto qualcuno a mano e resta in rubrica: nel cantiere
 * comunque non compare più, perché contatti_cantiere non mostra i collegamenti smentiti dai dati.
 */
async function scollegaDalCantiere(tx: Transazione, cantiereId: string, contattoId: string, ruolo: string): Promise<void> {
  await tx.esegui(sql`
    delete from public.collegamenti l
    where l.cantiere_id = ${cantiereId}::uuid and l.contatto_id = ${contattoId}::uuid and l.ruolo = ${ruolo}::text
      and l.note is null
      and not exists (
        select 1 from public.cantieri_assegnazioni a join public.profili p on p.id = a.utente_id
        where a.cantiere_id = l.cantiere_id and a.ruolo = l.ruolo and p.contatto_id = l.contatto_id)
      and not (l.ruolo = 'impresa' and exists (
        select 1 from public.preventivi r
        where r.cantiere_id = l.cantiere_id and r.impresa_id = l.contatto_id and r.stato = 'scelto'))
  `);
}

export async function assegnaAlCantiere(utente: Utente, cantiereId: string, utenteId: string, ruolo: RuoloCantiere): Promise<void> {
  try {
    await comeUtente(utente, async (tx) => {
      const persona = richiedi(
        await tx.una<{ contatto_id: string | null }>(sql`
          select contatto_id from public.profili where id = ${utenteId} and ruolo = 'collaboratore' and attivo
        `),
        "Ai cantieri si assegnano solo collaboratori con l'accesso attivo.",
      );
      await tx.esegui(sql`
        insert into public.cantieri_assegnazioni (cantiere_id, utente_id, ruolo) values (${cantiereId}, ${utenteId}, ${ruolo})
      `);
      if (persona.contatto_id) await collegaAlCantiere(tx, cantiereId, persona.contatto_id, ruolo);
    });
  } catch (errore) {
    doppione(errore, "cantieri_assegnazioni_cantiere_id_utente_id_ruolo_key", "Questa persona ha già questo ruolo nel cantiere.");
  }
}

/** Toglie una persona dalla squadra: con l'assegnazione se ne va anche il suo collegamento al cantiere. */
export async function togliDalCantiere(utente: Utente, cantiereId: string, assegnazioneId: string): Promise<void> {
  await comeUtente(utente, async (tx) => {
    const tolta = richiedi(
      await tx.una<{ ruolo: string; contatto_id: string | null }>(sql`
        delete from public.cantieri_assegnazioni a where a.id = ${assegnazioneId} and a.cantiere_id = ${cantiereId}
        returning a.ruolo, (select p.contatto_id from public.profili p where p.id = a.utente_id) as contatto_id
      `),
      "Assegnazione non trovata.",
    );
    if (tolta.contatto_id) await scollegaDalCantiere(tx, cantiereId, tolta.contatto_id, tolta.ruolo);
  });
}

// ─── Computo metrico ────────────────────────────────────────────────────────────────────

export type VoceComputo = {
  id: string;
  codice: string | null;
  categoria: string;
  descrizione: string;
  unita_misura: string;
  quantita: number;
  prezzo_riferimento: number | null;
  importo: number;
  posizione: number;
};

const SELEZIONE_COMPUTO = sql`
  select id, codice, categoria, descrizione, unita_misura, quantita::float8 as quantita,
    prezzo_riferimento::float8 as prezzo_riferimento, importo::float8 as importo, posizione
  from public.computo_voci
`;

export async function computoDi(utente: Utente, cantiereId: string): Promise<VoceComputo[]> {
  if (!eId(cantiereId)) return [];
  return comeUtente(utente, (tx) => tx.righe<VoceComputo>(sql`${SELEZIONE_COMPUTO} where cantiere_id = ${cantiereId} order by posizione, categoria, creato_il`));
}

export type LavorazioneComputo = Pick<VoceComputo, "id" | "codice" | "categoria" | "descrizione" | "unita_misura" | "quantita" | "posizione">;

/**
 * Le voci del computo senza prezzi né importi (funzione lavorazioni_cantiere): le vede chiunque
 * veda il cantiere, anche l'impresa, che sul computo fa il suo prezzo.
 */
export async function lavorazioniCantiere(utente: Utente, cantiereId: string): Promise<LavorazioneComputo[]> {
  if (!eId(cantiereId)) return [];
  return comeUtente(utente, (tx) =>
    tx.righe<LavorazioneComputo>(sql`
      select id, codice, categoria, descrizione, unita_misura, quantita::float8 as quantita, posizione
      from public.lavorazioni_cantiere(${cantiereId}::uuid)
    `),
  );
}

export async function voceComputo(utente: Utente, cantiereId: string, voceId: string): Promise<VoceComputo | null> {
  if (!eId(cantiereId) || !eId(voceId)) return null;
  return comeUtente(utente, (tx) => tx.una<VoceComputo>(sql`${SELEZIONE_COMPUTO} where cantiere_id = ${cantiereId} and id = ${voceId}`));
}

export interface DatiVoceComputoDb {
  codice?: string;
  categoria: string;
  descrizione: string;
  unitaMisura: string;
  quantita: number;
  prezzoRiferimento?: number;
}

export async function salvaVoceComputo(utente: Utente, cantiereId: string, voceId: string | undefined, d: DatiVoceComputoDb): Promise<string> {
  return comeUtente(utente, async (tx) => {
    if (voceId) {
      const toccate = await tx.esegui(sql`
        update public.computo_voci set codice = ${d.codice ?? null}, categoria = ${d.categoria}, descrizione = ${d.descrizione},
          unita_misura = ${d.unitaMisura}, quantita = ${d.quantita}, prezzo_riferimento = ${d.prezzoRiferimento ?? null}
        where id = ${voceId} and cantiere_id = ${cantiereId}
      `);
      if (toccate === 0) throw new ErroreDati("non_trovato", "La voce non esiste o non puoi modificarla.");
      return voceId;
    }
    const riga = await tx.una<{ id: string }>(sql`
      insert into public.computo_voci (cantiere_id, codice, categoria, descrizione, unita_misura, quantita, prezzo_riferimento, posizione)
      values (${cantiereId}, ${d.codice ?? null}, ${d.categoria}, ${d.descrizione}, ${d.unitaMisura}, ${d.quantita},
        ${d.prezzoRiferimento ?? null},
        (select coalesce(max(posizione), 0) + 1 from public.computo_voci where cantiere_id = ${cantiereId}))
      returning id
    `);
    return richiedi(riga, "Non hai il permesso di modificare il computo.").id;
  });
}

export async function eliminaVoceComputo(utente: Utente, cantiereId: string, voceId: string): Promise<void> {
  const toccate = await comeUtente(utente, (tx) => tx.esegui(sql`delete from public.computo_voci where id = ${voceId} and cantiere_id = ${cantiereId}`));
  if (toccate === 0) throw new ErroreDati("non_trovato", "La voce non esiste o non puoi toglierla.");
}

// ─── Imprese e persone da scegliere nei moduli (interni) ────────────────────────────────

export type Opzione = { id: string; nome: string };

/** Imprese della rubrica, più quelle già legate al cantiere. */
export async function impreseOpzioni(utente: Utente, cantiereId: string | null): Promise<Opzione[]> {
  return comeUtente(utente, (tx) =>
    tx.righe<Opzione>(sql`
      select id, nome from public.contatti k
      where not k.archiviato and k.anonimizzato_il is null and (
        k.categorie && array['impresa', 'impiantista']::text[]
        or exists (select 1 from public.preventivi p where p.impresa_id = k.id and p.cantiere_id = ${cantiereId}::uuid)
        or exists (select 1 from public.collegamenti l where l.contatto_id = k.id and l.cantiere_id = ${cantiereId}::uuid))
      order by nome limit 500
    `),
  );
}

/** Chi può ricevere un pagamento o essere responsabile di un'attività: imprese, tecnici, fornitori. */
export async function personeOpzioni(utente: Utente, cantiereId: string): Promise<Opzione[]> {
  return comeUtente(utente, (tx) =>
    tx.righe<Opzione>(sql`
      select id, nome from public.contatti k
      where not k.archiviato and k.anonimizzato_il is null and (
        k.categorie && array['impresa', 'impiantista', 'tecnico', 'professionista', 'fornitore']::text[]
        or exists (select 1 from public.collegamenti l where l.contatto_id = k.id and l.cantiere_id = ${cantiereId}::uuid))
      order by nome limit 500
    `),
  );
}

// ─── Preventivi ─────────────────────────────────────────────────────────────────────────

export type Preventivo = {
  id: string;
  impresa_id: string;
  impresa_nome: string | null;
  numero: string | null;
  data: string | null;
  importo: number;
  stato: StatoPreventivo;
  visibile_cliente: boolean;
  documento_id: string | null;
  note: string | null;
  aggiornato_il: string;
  voci: number;
  somma_voci: number;
  prezzi_registrati: number;
};

function selezionePreventivi(cantiereId: string): Frammento {
  return sql`
    with ${rubricaDi(cantiereId)}
    select p.id, p.impresa_id, k.nome as impresa_nome, p.numero, p.data::text as data, p.importo::float8 as importo,
      p.stato, p.visibile_cliente, p.documento_id, p.note, p.aggiornato_il::text as aggiornato_il,
      (select count(*)::int from public.preventivi_voci v where v.preventivo_id = p.id) as voci,
      (select coalesce(sum(v.importo), 0)::float8 from public.preventivi_voci v where v.preventivo_id = p.id) as somma_voci,
      (select count(*)::int from public.prezziario z where z.preventivo_id = p.id) as prezzi_registrati
    from public.preventivi p left join rubrica k on k.contatto_id = p.impresa_id
  `;
}

export async function preventiviDi(utente: Utente, cantiereId: string): Promise<Preventivo[]> {
  if (!eId(cantiereId)) return [];
  return comeUtente(utente, (tx) =>
    tx.righe<Preventivo>(sql`
      ${selezionePreventivi(cantiereId)} where p.cantiere_id = ${cantiereId}
      order by case p.stato when 'scelto' then 0 when 'ricevuto' then 1 when 'richiesto' then 2 else 3 end, p.importo, k.nome
    `),
  );
}

export async function leggiPreventivo(utente: Utente, cantiereId: string, preventivoId: string): Promise<Preventivo | null> {
  if (!eId(cantiereId) || !eId(preventivoId)) return null;
  return comeUtente(utente, (tx) => tx.una<Preventivo>(sql`${selezionePreventivi(cantiereId)} where p.cantiere_id = ${cantiereId} and p.id = ${preventivoId}`));
}

export type VocePreventivo = {
  id: string;
  preventivo_id: string;
  computo_voce_id: string | null;
  descrizione: string;
  unita_misura: string | null;
  quantita: number | null;
  prezzo_unitario: number | null;
  importo: number;
  posizione: number;
};

/** Le voci dei preventivi del cantiere che chi chiede può vedere (o di uno solo). */
export async function vociPreventivi(utente: Utente, cantiereId: string, preventivoId?: string): Promise<VocePreventivo[]> {
  if (!eId(cantiereId) || (preventivoId !== undefined && !eId(preventivoId))) return [];
  return comeUtente(utente, (tx) =>
    tx.righe<VocePreventivo>(sql`
      select v.id, v.preventivo_id, v.computo_voce_id, v.descrizione, v.unita_misura, v.quantita::float8 as quantita,
        v.prezzo_unitario::float8 as prezzo_unitario, v.importo::float8 as importo, v.posizione
      from public.preventivi_voci v join public.preventivi p on p.id = v.preventivo_id
      where p.cantiere_id = ${cantiereId} ${preventivoId ? sql`and p.id = ${preventivoId}` : sql.vuoto}
      order by v.preventivo_id, v.posizione, v.descrizione
    `),
  );
}

export interface DatiPreventivoDb {
  impresaId: string;
  numero?: string;
  data?: string;
  importo?: number;
  stato: StatoPreventivo;
  visibileCliente: boolean;
  note?: string;
}

export async function salvaPreventivo(utente: Utente, cantiereId: string, preventivoId: string | undefined, d: DatiPreventivoDb): Promise<string> {
  return comeUtente(utente, async (tx) => {
    let id: string;
    let impresaPrima: string | null = null;
    if (preventivoId) {
      const prima = await tx.una<{ impresa_id: string }>(sql`
        select impresa_id from public.preventivi where id = ${preventivoId} and cantiere_id = ${cantiereId}
      `);
      impresaPrima = prima?.impresa_id ?? null;
      const toccate = await tx.esegui(sql`
        update public.preventivi set impresa_id = ${d.impresaId}, numero = ${d.numero ?? null}, data = ${d.data ?? null},
          importo = ${d.importo ?? 0}, stato = ${d.stato}, visibile_cliente = ${d.visibileCliente}, note = ${d.note ?? null}
        where id = ${preventivoId} and cantiere_id = ${cantiereId}
      `);
      if (toccate === 0) throw new ErroreDati("non_trovato", "Il preventivo non esiste o non puoi modificarlo.");
      id = preventivoId;
    } else {
      const riga = await tx.una<{ id: string }>(sql`
        insert into public.preventivi (cantiere_id, impresa_id, numero, data, importo, stato, visibile_cliente, note)
        values (${cantiereId}, ${d.impresaId}, ${d.numero ?? null}, ${d.data ?? null}, ${d.importo ?? 0}, ${d.stato},
          ${d.visibileCliente}, ${d.note ?? null})
        returning id
      `);
      id = richiedi(riga, "Non hai il permesso di aggiungere preventivi.").id;
    }
    // Un'impresa entra nella squadra del cantiere (collegamenti) solo quando il suo preventivo è
    // scelto: finché è in gara la vedono gli interni, il tecnico e il direttore dei lavori, non le
    // altre imprese né il cliente. Se il preventivo non è più scelto (o cambia impresa), esce.
    if (d.stato === "scelto") await collegaAlCantiere(tx, cantiereId, d.impresaId, "impresa");
    if (impresaPrima) await scollegaDalCantiere(tx, cantiereId, impresaPrima, "impresa");
    return id;
  });
}

/** Scegliere, scartare o rimettere in gara un preventivo. Si sceglie solo un preventivo con il totale. */
export async function cambiaStatoPreventivo(utente: Utente, cantiereId: string, preventivoId: string, stato: StatoPreventivo): Promise<void> {
  await comeUtente(utente, async (tx) => {
    const attuale = richiedi(
      await tx.una<{ importo: number; impresa_id: string }>(sql`
        select importo::float8 as importo, impresa_id from public.preventivi where id = ${preventivoId} and cantiere_id = ${cantiereId}
      `),
      "Il preventivo non esiste.",
    );
    if ((stato === "scelto" || stato === "ricevuto") && attuale.importo <= 0) {
      throw new ErroreDati("regola", "Prima scrivi il totale del preventivo: un preventivo senza importo non si sceglie.");
    }
    const toccate = await tx.esegui(sql`update public.preventivi set stato = ${stato} where id = ${preventivoId} and cantiere_id = ${cantiereId}`);
    if (toccate === 0) throw new ErroreDati("permesso", "Non puoi cambiare lo stato di questo preventivo.");
    if (stato === "scelto") await collegaAlCantiere(tx, cantiereId, attuale.impresa_id, "impresa");
    else await scollegaDalCantiere(tx, cantiereId, attuale.impresa_id, "impresa");
  });
}

export async function eliminaPreventivo(utente: Utente, cantiereId: string, preventivoId: string): Promise<void> {
  await comeUtente(utente, async (tx) => {
    const attuale = richiedi(
      await tx.una<{ stato: StatoPreventivo; impresa_id: string }>(sql`
        select stato, impresa_id from public.preventivi where id = ${preventivoId} and cantiere_id = ${cantiereId}
      `),
      "Il preventivo non esiste.",
    );
    if (attuale.stato === "scelto") throw new ErroreDati("regola", "Questo preventivo è scelto: togli prima la scelta, poi eliminalo.");
    await tx.esegui(sql`delete from public.preventivi where id = ${preventivoId} and cantiere_id = ${cantiereId}`);
    await scollegaDalCantiere(tx, cantiereId, attuale.impresa_id, "impresa");
  });
}

export interface RigaPreventivoDb {
  id?: string;
  computoVoceId?: string;
  descrizione: string;
  unitaMisura?: string;
  quantita?: number;
  prezzoUnitario?: number;
  importo: number;
}

/**
 * Le voci di un preventivo in una volta: si aggiornano quelle che ci sono, si aggiungono le
 * nuove, si tolgono quelle segnate. Con `aggiornaTotale` il totale diventa la somma delle voci.
 */
export async function salvaVociPreventivo(
  utente: Utente,
  cantiereId: string,
  preventivoId: string,
  righe: readonly RigaPreventivoDb[],
  togli: readonly string[],
  aggiornaTotale: boolean,
): Promise<{ voci: number; totale: number }> {
  return comeUtente(utente, async (tx) => {
    richiedi(
      await tx.una<{ id: string }>(sql`select id from public.preventivi where id = ${preventivoId} and cantiere_id = ${cantiereId}`),
      "Il preventivo non esiste.",
    );
    for (const id of togli) {
      await tx.esegui(sql`delete from public.preventivi_voci where id = ${id} and preventivo_id = ${preventivoId}`);
    }
    let posizione = 0;
    for (const riga of righe) {
      posizione += 1;
      if (riga.id && togli.includes(riga.id)) continue;
      // La voce del computo deve essere dello stesso cantiere; altrimenti la voce resta senza.
      const computo = sql`(select c.id from public.computo_voci c where c.id = ${riga.computoVoceId ?? null}::uuid and c.cantiere_id = ${cantiereId})`;
      if (riga.id) {
        const toccate = await tx.esegui(sql`
          update public.preventivi_voci set computo_voce_id = ${computo}, descrizione = ${riga.descrizione},
            unita_misura = ${riga.unitaMisura ?? null}, quantita = ${riga.quantita ?? null},
            prezzo_unitario = ${riga.prezzoUnitario ?? null}, importo = ${riga.importo}, posizione = ${posizione}
          where id = ${riga.id} and preventivo_id = ${preventivoId}
        `);
        if (toccate === 0) throw new ErroreDati("non_trovato", "Una voce del preventivo non esiste più: ricarica la pagina.");
      } else {
        await tx.esegui(sql`
          insert into public.preventivi_voci (preventivo_id, computo_voce_id, descrizione, unita_misura, quantita, prezzo_unitario, importo, posizione)
          values (${preventivoId}, ${computo}, ${riga.descrizione}, ${riga.unitaMisura ?? null}, ${riga.quantita ?? null},
            ${riga.prezzoUnitario ?? null}, ${riga.importo}, ${posizione})
        `);
      }
    }
    const somma = richiedi(
      await tx.una<{ voci: number; totale: number }>(sql`
        select count(*)::int as voci, coalesce(sum(importo), 0)::float8 as totale
        from public.preventivi_voci where preventivo_id = ${preventivoId}
      `),
    );
    if (aggiornaTotale) {
      await tx.esegui(sql`update public.preventivi set importo = ${somma.totale} where id = ${preventivoId} and cantiere_id = ${cantiereId}`);
    }
    return somma;
  });
}

// ─── SAL ────────────────────────────────────────────────────────────────────────────────

export type Sal = {
  id: string;
  impresa_id: string;
  impresa_nome: string | null;
  numero: number;
  data: string;
  periodo_dal: string | null;
  periodo_al: string | null;
  importo: number;
  ritenuta: number;
  stato: StatoSal;
  presentato_il: string | null;
  approvato_da_nome: string | null;
  approvato_il: string | null;
  nota_direttore: string | null;
  note: string | null;
  creato_il: string;
  pagato: number;
  previsto: number;
};

function selezioneSal(cantiereId: string): Frammento {
  return sql`
    with persone as (
      select distinct on (utente_id) utente_id, nome from public.persone_cantiere(${cantiereId}::uuid) order by utente_id
    ), ${rubricaDi(cantiereId)}
    select s.id, s.impresa_id, k.nome as impresa_nome, s.numero, s.data::text as data,
      s.periodo_dal::text as periodo_dal, s.periodo_al::text as periodo_al,
      s.importo::float8 as importo, s.ritenuta::float8 as ritenuta, s.stato,
      s.presentato_il::text as presentato_il, coalesce(pr.nome, pe.nome) as approvato_da_nome,
      s.approvato_il::text as approvato_il, s.nota_direttore, s.note, s.creato_il::text as creato_il,
      (select coalesce(sum(g.importo), 0)::float8 from public.pagamenti g where g.sal_id = s.id and g.stato = 'pagato') as pagato,
      (select coalesce(sum(g.importo), 0)::float8 from public.pagamenti g where g.sal_id = s.id and g.stato = 'previsto') as previsto
    from public.sal s
    left join rubrica k on k.contatto_id = s.impresa_id
    left join public.profili pr on pr.id = s.approvato_da
    left join persone pe on pe.utente_id = s.approvato_da
  `;
}

export async function salDi(utente: Utente, cantiereId: string): Promise<Sal[]> {
  if (!eId(cantiereId)) return [];
  return comeUtente(utente, (tx) =>
    tx.righe<Sal>(sql`${selezioneSal(cantiereId)} where s.cantiere_id = ${cantiereId} order by s.data desc, k.nome, s.numero desc`),
  );
}

export async function leggiSal(utente: Utente, cantiereId: string, salId: string): Promise<Sal | null> {
  if (!eId(cantiereId) || !eId(salId)) return null;
  return comeUtente(utente, (tx) => tx.una<Sal>(sql`${selezioneSal(cantiereId)} where s.cantiere_id = ${cantiereId} and s.id = ${salId}`));
}

export type VoceSal = {
  id: string;
  sal_id: string;
  computo_voce_id: string | null;
  descrizione: string;
  percentuale: number | null;
  importo: number;
  posizione: number;
};

/** Le voci dei SAL del cantiere che chi chiede può vedere (o di un SAL solo). */
export async function vociSal(utente: Utente, cantiereId: string, salId?: string): Promise<VoceSal[]> {
  if (!eId(cantiereId) || (salId !== undefined && !eId(salId))) return [];
  return comeUtente(utente, (tx) =>
    tx.righe<VoceSal>(sql`
      select v.id, v.sal_id, v.computo_voce_id, v.descrizione, v.percentuale::float8 as percentuale,
        v.importo::float8 as importo, v.posizione
      from public.sal_voci v join public.sal s on s.id = v.sal_id
      where s.cantiere_id = ${cantiereId} ${salId ? sql`and s.id = ${salId}` : sql.vuoto}
      order by v.sal_id, v.posizione
    `),
  );
}

export type BaseVoceSal = {
  computo_voce_id: string;
  categoria: string;
  descrizione: string;
  unita_misura: string;
  quantita: number;
  /** Importo della voce nei preventivi scelti di questa impresa. */
  contratto: number | null;
  /** Avanzamento cumulato già dichiarato negli altri SAL presentati o approvati. */
  precedente: number | null;
  /** Avanzamento e importo nel SAL che si sta modificando. */
  attuale: number | null;
  importo_attuale: number | null;
};

/**
 * Le voci del computo con quanto vale ognuna nel contratto dell'impresa e quanto è già maturato.
 * Le voci arrivano da lavorazioni_cantiere: l'impresa le vede senza i nostri prezzi di riferimento.
 */
export async function baseSal(utente: Utente, cantiereId: string, impresaId: string, salId?: string): Promise<BaseVoceSal[]> {
  if (!eId(cantiereId) || !eId(impresaId)) return [];
  const sal = salId ?? null;
  return comeUtente(utente, (tx) =>
    tx.righe<BaseVoceSal>(sql`
      select c.id as computo_voce_id, c.categoria, c.descrizione, c.unita_misura, c.quantita::float8 as quantita,
        (select sum(v.importo)::float8 from public.preventivi_voci v join public.preventivi p on p.id = v.preventivo_id
          where v.computo_voce_id = c.id and p.cantiere_id = ${cantiereId} and p.impresa_id = ${impresaId} and p.stato = 'scelto') as contratto,
        (select max(sv.percentuale)::float8 from public.sal_voci sv join public.sal s on s.id = sv.sal_id
          where sv.computo_voce_id = c.id and s.cantiere_id = ${cantiereId} and s.impresa_id = ${impresaId}
            and s.stato in ('presentato', 'approvato', 'pagato') and s.id is distinct from ${sal}::uuid) as precedente,
        (select sv.percentuale::float8 from public.sal_voci sv where sv.sal_id = ${sal}::uuid and sv.computo_voce_id = c.id limit 1) as attuale,
        (select sv.importo::float8 from public.sal_voci sv where sv.sal_id = ${sal}::uuid and sv.computo_voce_id = c.id limit 1) as importo_attuale
      from public.lavorazioni_cantiere(${cantiereId}::uuid) c
      order by c.posizione, c.categoria
    `),
  );
}

/** Il numero del prossimo SAL di un'impresa sul cantiere. */
export async function prossimoNumeroSal(utente: Utente, cantiereId: string, impresaId: string): Promise<number> {
  if (!eId(cantiereId) || !eId(impresaId)) return 1;
  const riga = await comeUtente(utente, (tx) =>
    tx.una<{ n: number }>(sql`
      select coalesce(max(numero), 0)::int + 1 as n from public.sal where cantiere_id = ${cantiereId} and impresa_id = ${impresaId}
    `),
  );
  return Math.min(riga?.n ?? 1, 99);
}

export interface VoceSalDb {
  computoVoceId?: string;
  descrizione: string;
  percentuale?: number;
  importo: number;
}

export interface DatiSalDb {
  numero: number;
  data: string;
  periodoDal?: string;
  periodoAl?: string;
  importo: number;
  voci: readonly VoceSalDb[];
  presenta: boolean;
}

const VINCOLO_NUMERO_SAL = "sal_cantiere_id_impresa_id_numero_key";

/** Il numero del SAL è già di un altro SAL della stessa impresa: l'azione lo mostra sul campo «numero». */
export function eNumeroSalDoppio(errore: unknown): errore is ErroreDati {
  return errore instanceof ErroreDati && errore.codice === "doppione";
}

/**
 * L'impresa assegnata prepara o presenta il suo SAL, con la funzione presenta_sal. La funzione
 * riconosce il SAL dal numero e, se è in bozza, ne sostituisce importo e voci: per questo un SAL
 * nuovo (senza `salId`) non può usare il numero di un altro SAL dell'impresa, e uno già salvato
 * tiene il suo numero.
 */
export async function presentaSalImpresa(utente: Utente, cantiereId: string, d: DatiSalDb, salId?: string): Promise<string> {
  const voci = JSON.stringify(
    d.voci.map((v) => ({ computo_voce_id: v.computoVoceId ?? "", descrizione: v.descrizione, percentuale: v.percentuale ?? "", importo: v.importo })),
  );
  try {
    const riga = await comeUtente(utente, async (tx) => {
      const stesso = await tx.una<{ id: string }>(sql`
        select s.id from public.sal s
        where s.cantiere_id = ${cantiereId} and s.numero = ${d.numero} and s.impresa_id = public.mio_contatto()
      `);
      if (stesso && stesso.id !== salId) {
        throw new ErroreDati(
          "doppione",
          `Hai già il SAL n. ${d.numero} in questo cantiere: aprilo dall'elenco dei SAL per correggerlo, oppure usa un altro numero.`,
          VINCOLO_NUMERO_SAL,
        );
      }
      if (salId && !stesso) throw new ErroreDati("regola", "Il numero di un SAL già salvato non cambia.");
      return tx.una<{ id: string }>(sql`
        select public.presenta_sal(${cantiereId}::uuid, ${d.numero}::smallint, ${d.data}::date, ${d.periodoDal ?? null}::date,
          ${d.periodoAl ?? null}::date, ${d.importo}::numeric, ${voci}::jsonb, ${d.presenta}::boolean) as id
      `);
    });
    return richiedi(riga).id;
  } catch (errore) {
    return doppione(errore, VINCOLO_NUMERO_SAL, `Esiste già il SAL n. ${d.numero} di questa impresa.`);
  }
}

/** Un interno prepara (o corregge, finché è in bozza) il SAL di un'impresa. */
export async function salvaSalInterno(
  utente: Utente,
  cantiereId: string,
  salId: string | undefined,
  d: DatiSalDb & { impresaId: string; ritenuta: number; note?: string },
): Promise<string> {
  try {
    return await comeUtente(utente, async (tx) => {
      let id: string;
      const stato = d.presenta ? "presentato" : "bozza";
      if (salId) {
        const attuale = richiedi(
          await tx.una<{ stato: StatoSal }>(sql`select stato from public.sal where id = ${salId} and cantiere_id = ${cantiereId}`),
          "Il SAL non esiste.",
        );
        if (attuale.stato !== "bozza") throw new ErroreDati("regola", "Si corregge solo un SAL in bozza: un SAL rimandato va prima riaperto.");
        await tx.esegui(sql`
          update public.sal set impresa_id = ${d.impresaId}, numero = ${d.numero}, data = ${d.data},
            periodo_dal = ${d.periodoDal ?? null}, periodo_al = ${d.periodoAl ?? null}, importo = ${d.importo},
            ritenuta = ${d.ritenuta}, note = ${d.note ?? null}, stato = ${stato},
            presentato_il = case when ${d.presenta}::boolean then now() else null end
          where id = ${salId} and cantiere_id = ${cantiereId}
        `);
        await tx.esegui(sql`delete from public.sal_voci where sal_id = ${salId}`);
        id = salId;
      } else {
        const riga = await tx.una<{ id: string }>(sql`
          insert into public.sal (cantiere_id, impresa_id, numero, data, periodo_dal, periodo_al, importo, ritenuta, note, stato, presentato_il)
          values (${cantiereId}, ${d.impresaId}, ${d.numero}, ${d.data}, ${d.periodoDal ?? null}, ${d.periodoAl ?? null},
            ${d.importo}, ${d.ritenuta}, ${d.note ?? null}, ${stato}, case when ${d.presenta}::boolean then now() else null end)
          returning id
        `);
        id = richiedi(riga, "Non hai il permesso di preparare SAL.").id;
      }
      let posizione = 0;
      for (const voce of d.voci) {
        posizione += 1;
        await tx.esegui(sql`
          insert into public.sal_voci (sal_id, computo_voce_id, descrizione, percentuale, importo, posizione)
          values (${id}, (select c.id from public.computo_voci c where c.id = ${voce.computoVoceId ?? null}::uuid and c.cantiere_id = ${cantiereId}),
            ${voce.descrizione}, ${voce.percentuale ?? null}, ${voce.importo}, ${posizione})
        `);
      }
      return id;
    });
  } catch (errore) {
    return doppione(errore, VINCOLO_NUMERO_SAL, `Esiste già il SAL n. ${d.numero} di questa impresa.`);
  }
}

/** Il direttore dei lavori (o un interno) approva o rimanda un SAL presentato: funzione approva_sal. */
export async function approvaSal(utente: Utente, cantiereId: string, salId: string, approva: boolean, nota: string | undefined): Promise<void> {
  await comeUtente(utente, async (tx) => {
    richiedi(await tx.una<{ id: string }>(sql`select id from public.sal where id = ${salId} and cantiere_id = ${cantiereId}`), "Il SAL non esiste.");
    await tx.una(sql`select public.approva_sal(${salId}::uuid, ${approva}::boolean, ${nota ?? null}::text)`);
  });
}

/** Un SAL rimandato torna in bozza all'impresa (o a un interno): funzione riapri_sal. */
export async function riapriSal(utente: Utente, cantiereId: string, salId: string): Promise<void> {
  await comeUtente(utente, async (tx) => {
    richiedi(await tx.una<{ id: string }>(sql`select id from public.sal where id = ${salId} and cantiere_id = ${cantiereId}`), "Il SAL non esiste.");
    await tx.una(sql`select public.riapri_sal(${salId}::uuid)`);
  });
}

export async function segnaSalPagato(utente: Utente, cantiereId: string, salId: string): Promise<void> {
  const toccate = await comeUtente(utente, (tx) =>
    tx.esegui(sql`update public.sal set stato = 'pagato' where id = ${salId} and cantiere_id = ${cantiereId} and stato = 'approvato'`),
  );
  if (toccate === 0) throw new ErroreDati("regola", "Si segna pagato solo un SAL approvato.");
}

/**
 * Un SAL segnato pagato per errore torna tra gli approvati. Non se i pagamenti registrati lo
 * coprono tutto: lì lo stato lo decidono i pagamenti, e si correggono quelli.
 */
export async function riportaSalApprovato(utente: Utente, cantiereId: string, salId: string): Promise<void> {
  await comeUtente(utente, async (tx) => {
    const sal = richiedi(
      await tx.una<{ stato: StatoSal; netto: number; pagato: number }>(sql`
        select s.stato, (s.importo - s.ritenuta)::float8 as netto,
          (select coalesce(sum(g.importo), 0) from public.pagamenti g where g.sal_id = s.id and g.stato = 'pagato')::float8 as pagato
        from public.sal s where s.id = ${salId} and s.cantiere_id = ${cantiereId}
      `),
      "Il SAL non esiste.",
    );
    if (sal.stato !== "pagato") throw new ErroreDati("regola", "Torna tra gli approvati solo un SAL segnato pagato.");
    if (sal.netto > 0 && sal.pagato >= sal.netto) {
      throw new ErroreDati("regola", "I pagamenti registrati coprono tutto il SAL: se uno è sbagliato, correggi prima quello.");
    }
    const toccate = await tx.esegui(sql`
      update public.sal set stato = 'approvato' where id = ${salId} and cantiere_id = ${cantiereId} and stato = 'pagato'
    `);
    if (toccate === 0) throw new ErroreDati("permesso", "Non puoi modificare questo SAL.");
  });
}

export async function aggiornaRitenutaSal(utente: Utente, cantiereId: string, salId: string, ritenuta: number, note: string | undefined): Promise<void> {
  await comeUtente(utente, async (tx) => {
    const sal = richiedi(
      await tx.una<{ importo: number }>(sql`select importo::float8 as importo from public.sal where id = ${salId} and cantiere_id = ${cantiereId}`),
      "Il SAL non esiste.",
    );
    if (ritenuta > sal.importo) throw new ErroreDati("regola", "La ritenuta non può superare l'importo del SAL.");
    const toccate = await tx.esegui(sql`
      update public.sal set ritenuta = ${ritenuta}, note = ${note ?? null} where id = ${salId} and cantiere_id = ${cantiereId}
    `);
    if (toccate === 0) throw new ErroreDati("permesso", "Non puoi modificare questo SAL.");
  });
}

export async function eliminaSal(utente: Utente, cantiereId: string, salId: string): Promise<void> {
  const toccate = await comeUtente(utente, (tx) =>
    tx.esegui(sql`delete from public.sal where id = ${salId} and cantiere_id = ${cantiereId} and stato in ('bozza', 'respinto')`),
  );
  if (toccate === 0) throw new ErroreDati("regola", "Si elimina solo un SAL in bozza o rimandato.");
}

// ─── Varianti ───────────────────────────────────────────────────────────────────────────

export type Variante = {
  id: string;
  impresa_id: string | null;
  impresa_nome: string | null;
  numero: number;
  data: string;
  descrizione: string;
  importo: number;
  giorni: number;
  stato: StatoVariante;
  approvata_il: string | null;
  note: string | null;
  aggiornato_il: string;
};

function selezioneVarianti(cantiereId: string): Frammento {
  return sql`
    with ${rubricaDi(cantiereId)}
    select v.id, v.impresa_id, k.nome as impresa_nome, v.numero, v.data::text as data, v.descrizione,
      v.importo::float8 as importo, v.giorni, v.stato, v.approvata_il::text as approvata_il, v.note,
      v.aggiornato_il::text as aggiornato_il
    from public.varianti v left join rubrica k on k.contatto_id = v.impresa_id
  `;
}

export async function variantiDi(utente: Utente, cantiereId: string): Promise<Variante[]> {
  if (!eId(cantiereId)) return [];
  return comeUtente(utente, (tx) => tx.righe<Variante>(sql`${selezioneVarianti(cantiereId)} where v.cantiere_id = ${cantiereId} order by v.numero desc`));
}

export async function leggiVariante(utente: Utente, cantiereId: string, varianteId: string): Promise<Variante | null> {
  if (!eId(cantiereId) || !eId(varianteId)) return null;
  return comeUtente(utente, (tx) => tx.una<Variante>(sql`${selezioneVarianti(cantiereId)} where v.cantiere_id = ${cantiereId} and v.id = ${varianteId}`));
}

export async function prossimoNumeroVariante(utente: Utente, cantiereId: string): Promise<number> {
  if (!eId(cantiereId)) return 1;
  const riga = await comeUtente(utente, (tx) =>
    tx.una<{ n: number }>(sql`select coalesce(max(numero), 0)::int + 1 as n from public.varianti where cantiere_id = ${cantiereId}`),
  );
  return Math.min(riga?.n ?? 1, 99);
}

export interface DatiVarianteDb {
  numero: number;
  data: string;
  descrizione: string;
  impresaId?: string;
  importo: number;
  giorni?: number;
  note?: string;
}

export async function salvaVariante(utente: Utente, cantiereId: string, varianteId: string | undefined, d: DatiVarianteDb): Promise<string> {
  try {
    return await comeUtente(utente, async (tx) => {
      if (varianteId) {
        const toccate = await tx.esegui(sql`
          update public.varianti set numero = ${d.numero}, data = ${d.data}, descrizione = ${d.descrizione},
            impresa_id = ${d.impresaId ?? null}, importo = ${d.importo}, giorni = ${d.giorni ?? 0}, note = ${d.note ?? null}
          where id = ${varianteId} and cantiere_id = ${cantiereId} and stato = 'proposta'
        `);
        if (toccate === 0) throw new ErroreDati("regola", "Si modifica solo una variante ancora proposta.");
        return varianteId;
      }
      const riga = await tx.una<{ id: string }>(sql`
        insert into public.varianti (cantiere_id, numero, data, descrizione, impresa_id, importo, giorni, note)
        values (${cantiereId}, ${d.numero}, ${d.data}, ${d.descrizione}, ${d.impresaId ?? null}, ${d.importo}, ${d.giorni ?? 0}, ${d.note ?? null})
        returning id
      `);
      return richiedi(riga, "Non hai il permesso di aggiungere varianti.").id;
    });
  } catch (errore) {
    return doppione(errore, "varianti_cantiere_id_numero_key", `Esiste già la variante n. ${d.numero} su questo cantiere.`);
  }
}

/** Approvare, respingere o rimettere in discussione una variante. */
export async function decidiVariante(utente: Utente, cantiereId: string, varianteId: string, decisione: StatoVariante, data: string | undefined): Promise<void> {
  const toccate = await comeUtente(utente, (tx) =>
    tx.esegui(sql`
      update public.varianti set stato = ${decisione},
        approvata_il = case when ${decisione}::text = 'approvata' then coalesce(${data ?? null}::date, current_date) else null end
      where id = ${varianteId} and cantiere_id = ${cantiereId}
    `),
  );
  if (toccate === 0) throw new ErroreDati("non_trovato", "La variante non esiste o non puoi modificarla.");
}

export async function eliminaVariante(utente: Utente, cantiereId: string, varianteId: string): Promise<void> {
  const toccate = await comeUtente(utente, (tx) =>
    tx.esegui(sql`delete from public.varianti where id = ${varianteId} and cantiere_id = ${cantiereId} and stato <> 'approvata'`),
  );
  if (toccate === 0) throw new ErroreDati("regola", "Una variante approvata non si elimina: rimettila in discussione prima.");
}

// ─── Pagamenti ──────────────────────────────────────────────────────────────────────────

export type Pagamento = {
  id: string;
  sal_id: string | null;
  sal_numero: number | null;
  sal_impresa_nome: string | null;
  beneficiario_id: string;
  beneficiario_nome: string | null;
  pagatore: Pagatore;
  descrizione: string;
  importo: number;
  data_prevista: string | null;
  data_pagamento: string | null;
  stato: StatoPagamento;
  note: string | null;
  aggiornato_il: string;
};

function selezionePagamenti(cantiereId: string): Frammento {
  return sql`
    with ${rubricaDi(cantiereId)}
    select g.id, g.sal_id, s.numero as sal_numero, ks.nome as sal_impresa_nome, g.beneficiario_id, k.nome as beneficiario_nome,
      g.pagatore, g.descrizione, g.importo::float8 as importo, g.data_prevista::text as data_prevista,
      g.data_pagamento::text as data_pagamento, g.stato, g.note, g.aggiornato_il::text as aggiornato_il
    from public.pagamenti g
    left join public.sal s on s.id = g.sal_id
    left join rubrica ks on ks.contatto_id = s.impresa_id
    left join rubrica k on k.contatto_id = g.beneficiario_id
  `;
}

export async function pagamentiDi(utente: Utente, cantiereId: string): Promise<Pagamento[]> {
  if (!eId(cantiereId)) return [];
  return comeUtente(utente, (tx) =>
    tx.righe<Pagamento>(sql`
      ${selezionePagamenti(cantiereId)} where g.cantiere_id = ${cantiereId}
      order by case g.stato when 'previsto' then 0 when 'pagato' then 1 else 2 end,
        case when g.stato = 'previsto' then g.data_prevista end asc nulls last,
        coalesce(g.data_pagamento, g.data_prevista) desc nulls last
    `),
  );
}

export async function leggiPagamento(utente: Utente, cantiereId: string, pagamentoId: string): Promise<Pagamento | null> {
  if (!eId(cantiereId) || !eId(pagamentoId)) return null;
  return comeUtente(utente, (tx) => tx.una<Pagamento>(sql`${selezionePagamenti(cantiereId)} where g.cantiere_id = ${cantiereId} and g.id = ${pagamentoId}`));
}

/**
 * Lo stato di un SAL segue i suoi pagamenti, in tutte e due le direzioni: approvato e pagato del
 * tutto (netto della ritenuta) passa a «pagato»; «pagato» ma non più coperto (un pagamento
 * corretto in previsto, ridotto o spostato su un altro SAL) torna «approvato». Si chiama dopo ogni
 * modifica ai pagamenti di quel SAL.
 */
async function allineaStatoSal(tx: Transazione, salId: string | null): Promise<void> {
  if (!salId) return;
  await tx.esegui(sql`
    with conto as (
      select s.id, s.importo - s.ritenuta as netto,
        (select coalesce(sum(g.importo), 0) from public.pagamenti g where g.sal_id = s.id and g.stato = 'pagato') as pagato
      from public.sal s where s.id = ${salId}
    )
    update public.sal s set stato = case when s.stato = 'approvato' then 'pagato' else 'approvato' end
    from conto
    where s.id = conto.id and conto.netto > 0
      and ((s.stato = 'approvato' and conto.pagato >= conto.netto) or (s.stato = 'pagato' and conto.pagato < conto.netto))
  `);
}

export interface DatiPagamentoDb {
  beneficiarioId: string;
  salId?: string;
  descrizione: string;
  importo: number;
  dataPrevista?: string;
  stato: "previsto" | "pagato";
  dataPagamento?: string;
  note?: string;
}

/**
 * Un pagamento del cantiere. Chi paga lo decide il cantiere: il cliente sui cantieri dei clienti
 * (Ragoni Renovation non paga i lavori), noi su quelli delle nostre operazioni.
 */
export async function salvaPagamento(utente: Utente, cantiereId: string, pagamentoId: string | undefined, d: DatiPagamentoDb): Promise<string> {
  return comeUtente(utente, async (tx) => {
    if (d.salId) {
      richiedi(
        await tx.una<{ id: string }>(sql`select id from public.sal where id = ${d.salId} and cantiere_id = ${cantiereId}`),
        "Il SAL scelto non è di questo cantiere.",
      );
    }
    const dataPagamento = d.stato === "pagato" ? (d.dataPagamento ?? null) : null;
    let id: string;
    let salPrima: string | null = null;
    if (pagamentoId) {
      const prima = await tx.una<{ sal_id: string | null }>(sql`
        select sal_id from public.pagamenti where id = ${pagamentoId} and cantiere_id = ${cantiereId}
      `);
      salPrima = prima?.sal_id ?? null;
      const toccate = await tx.esegui(sql`
        update public.pagamenti set beneficiario_id = ${d.beneficiarioId}, sal_id = ${d.salId ?? null}, descrizione = ${d.descrizione},
          importo = ${d.importo}, data_prevista = ${d.dataPrevista ?? null}, stato = ${d.stato}, data_pagamento = ${dataPagamento},
          note = ${d.note ?? null}
        where id = ${pagamentoId} and cantiere_id = ${cantiereId} and stato <> 'annullato'
      `);
      if (toccate === 0) throw new ErroreDati("regola", "Il pagamento non esiste o è annullato.");
      id = pagamentoId;
    } else {
      const riga = await tx.una<{ id: string }>(sql`
        insert into public.pagamenti (cantiere_id, sal_id, beneficiario_id, pagatore, descrizione, importo, data_prevista, stato, data_pagamento, note)
        values (${cantiereId}, ${d.salId ?? null}, ${d.beneficiarioId},
          (select case when c.cliente_id is not null then 'cliente' else 'ragoni' end from public.cantieri c where c.id = ${cantiereId}),
          ${d.descrizione}, ${d.importo}, ${d.dataPrevista ?? null}, ${d.stato}, ${dataPagamento}, ${d.note ?? null})
        returning id
      `);
      id = richiedi(riga, "Non hai il permesso di registrare pagamenti.").id;
    }
    // Lo stato dei SAL toccati: quello di adesso e, se il pagamento è passato a un altro, quello di prima.
    await allineaStatoSal(tx, d.salId ?? null);
    if (salPrima && salPrima !== d.salId) await allineaStatoSal(tx, salPrima);
    return id;
  });
}

export async function segnaPagamentoFatto(utente: Utente, cantiereId: string, pagamentoId: string, dataPagamento: string): Promise<void> {
  await comeUtente(utente, async (tx) => {
    const riga = await tx.una<{ sal_id: string | null }>(sql`
      update public.pagamenti set stato = 'pagato', data_pagamento = ${dataPagamento}
      where id = ${pagamentoId} and cantiere_id = ${cantiereId} and stato = 'previsto'
      returning sal_id
    `);
    richiedi(riga, "Si segna pagato solo un pagamento previsto.");
    await allineaStatoSal(tx, riga?.sal_id ?? null);
  });
}

export async function annullaPagamento(utente: Utente, cantiereId: string, pagamentoId: string): Promise<void> {
  const toccate = await comeUtente(utente, (tx) =>
    tx.esegui(sql`
      update public.pagamenti set stato = 'annullato', data_pagamento = null
      where id = ${pagamentoId} and cantiere_id = ${cantiereId} and stato = 'previsto'
    `),
  );
  if (toccate === 0) throw new ErroreDati("regola", "Si annulla solo un pagamento previsto: uno già fatto si corregge dalla sua pagina.");
}

// ─── Diario ─────────────────────────────────────────────────────────────────────────────

export type VoceDiario = {
  id: string;
  data: string;
  testo: string;
  meteo: string | null;
  presenze: string | null;
  visibile_cliente: boolean;
  /** La leggono gli investitori dell'operazione del cantiere, nella loro area («Dal cantiere»). */
  visibile_investitori: boolean;
  autore_id: string | null;
  autore_nome: string | null;
  creato_il: string;
  aggiornato_il: string;
  foto: number;
};

function selezioneDiario(cantiereId: string): Frammento {
  return sql`
    with persone as (
      select distinct on (utente_id) utente_id, nome from public.persone_cantiere(${cantiereId}::uuid) order by utente_id
    )
    select d.id, d.data::text as data, d.testo, d.meteo, d.presenze, d.visibile_cliente, d.visibile_investitori, d.autore_id,
      coalesce(p.nome, pe.nome) as autore_nome, d.creato_il::text as creato_il, d.aggiornato_il::text as aggiornato_il,
      (select count(*)::int from public.documenti f where f.diario_id = d.id and f.cantiere_id = d.cantiere_id) as foto
    from public.diario d
    left join public.profili p on p.id = d.autore_id
    left join persone pe on pe.utente_id = d.autore_id
  `;
}

export async function diarioDi(utente: Utente, cantiereId: string, pagina: { pagina: number; perPagina: number }): Promise<{ voci: VoceDiario[]; totale: number }> {
  if (!eId(cantiereId)) return { voci: [], totale: 0 };
  const perPagina = Math.min(Math.max(pagina.perPagina, 1), 100);
  const scarto = (Math.max(pagina.pagina, 1) - 1) * perPagina;
  return comeUtente(utente, async (tx) => {
    const conta = await tx.una<{ n: number }>(sql`select count(*)::int as n from public.diario where cantiere_id = ${cantiereId}`);
    const voci = await tx.righe<VoceDiario>(sql`
      ${selezioneDiario(cantiereId)} where d.cantiere_id = ${cantiereId}
      order by d.data desc, d.creato_il desc limit ${perPagina} offset ${scarto}
    `);
    return { voci, totale: conta?.n ?? 0 };
  });
}

export async function leggiVoceDiario(utente: Utente, cantiereId: string, diarioId: string): Promise<VoceDiario | null> {
  if (!eId(cantiereId) || !eId(diarioId)) return null;
  return comeUtente(utente, (tx) => tx.una<VoceDiario>(sql`${selezioneDiario(cantiereId)} where d.cantiere_id = ${cantiereId} and d.id = ${diarioId}`));
}

export type FotoDiario = {
  id: string;
  diario_id: string;
  titolo: string;
  percorso: string;
  nome_file: string;
  mime: string;
};

/** Le foto (e gli altri file) delle voci del diario indicate, del cantiere indicato. */
export async function fotoDiario(utente: Utente, cantiereId: string, diarioIds: readonly string[]): Promise<FotoDiario[]> {
  const validi = diarioIds.filter(eId);
  if (!eId(cantiereId) || validi.length === 0) return [];
  return comeUtente(utente, (tx) =>
    tx.righe<FotoDiario>(sql`
      select f.id, f.diario_id, f.titolo, f.percorso, f.nome_file, f.mime
      from public.documenti f
      where f.cantiere_id = ${cantiereId} and f.diario_id in (${sql.unisci(validi.map((id) => sql`${id}::uuid`), ", ")})
      order by f.creato_il
    `),
  );
}

/** La voce del diario esiste, è di questo cantiere e chi chiede la vede? (prima di caricarci foto) */
export async function voceDiarioDelCantiere(utente: Utente, cantiereId: string, diarioId: string): Promise<boolean> {
  if (!eId(cantiereId) || !eId(diarioId)) return false;
  const riga = await comeUtente(utente, (tx) =>
    tx.una<{ id: string }>(sql`select id from public.diario where id = ${diarioId} and cantiere_id = ${cantiereId}`),
  );
  return riga !== null;
}

export interface DatiVoceDiarioDb {
  data: string;
  testo: string;
  meteo?: string;
  presenze?: string;
  /** Lo decide solo un interno: per i collaboratori resta no (policy diario_scrittura_collaboratori). */
  visibileCliente: boolean;
  /**
   * Anche questo lo decide solo un interno (stesse policy, 0036): gli investitori dell'operazione
   * leggono giorno e testo della voce nella loro area. Senza, la voce nuova resta interna e una
   * voce corretta resta com'era.
   */
  visibileInvestitori?: boolean;
}

export async function salvaVoceDiario(utente: Utente, cantiereId: string, diarioId: string | undefined, d: DatiVoceDiarioDb, interno: boolean): Promise<string> {
  const visibile = interno && d.visibileCliente;
  // Un collaboratore non cambia mai la scelta per gli investitori: il server la ignora, e se
  // arrivasse al database lo fermerebbero le policy.
  const decideInvestitori = interno && d.visibileInvestitori !== undefined;
  const perInvestitori = decideInvestitori && d.visibileInvestitori === true;
  return comeUtente(utente, async (tx) => {
    if (diarioId) {
      const toccate = await tx.esegui(sql`
        update public.diario set data = ${d.data}, testo = ${d.testo}, meteo = ${d.meteo ?? null}, presenze = ${d.presenze ?? null},
          visibile_cliente = case when ${interno}::boolean then ${visibile}::boolean else visibile_cliente end,
          visibile_investitori = case when ${decideInvestitori}::boolean then ${perInvestitori}::boolean else visibile_investitori end
        where id = ${diarioId} and cantiere_id = ${cantiereId}
      `);
      if (toccate === 0) {
        throw new ErroreDati("permesso", "Puoi correggere solo le tue voci del diario, finché non sono visibili al cliente.");
      }
      // Le foto della voce seguono la voce: le vede il cliente quando la vede lui (lo decide un interno).
      if (interno) {
        await tx.esegui(sql`
          update public.documenti set visibile_cliente = ${visibile}
          where diario_id = ${diarioId} and cantiere_id = ${cantiereId} and visibile_cliente is distinct from ${visibile}
        `);
      }
      return diarioId;
    }
    const riga = await tx.una<{ id: string }>(sql`
      insert into public.diario (cantiere_id, data, testo, meteo, presenze, visibile_cliente, visibile_investitori)
      values (${cantiereId}, ${d.data}, ${d.testo}, ${d.meteo ?? null}, ${d.presenze ?? null}, ${visibile}, ${perInvestitori})
      returning id
    `);
    return richiedi(riga).id;
  });
}

export async function eliminaVoceDiario(utente: Utente, cantiereId: string, diarioId: string): Promise<void> {
  const toccate = await comeUtente(utente, (tx) => tx.esegui(sql`delete from public.diario where id = ${diarioId} and cantiere_id = ${cantiereId}`));
  if (toccate === 0) throw new ErroreDati("permesso", "Le voci del diario le toglie solo Ragoni.");
}

// ─── Cronoprogramma ─────────────────────────────────────────────────────────────────────

export type Attivita = {
  id: string;
  titolo: string;
  fase: string | null;
  inizio: string | null;
  fine: string | null;
  completamento: number;
  stato: StatoAttivita;
  responsabile_id: string | null;
  responsabile_nome: string | null;
  dipende_da: string | null;
  dipende_titolo: string | null;
  posizione: number;
  visibile_cliente: boolean;
  note: string | null;
};

function selezioneAttivita(cantiereId: string): Frammento {
  return sql`
    with ${rubricaDi(cantiereId)}
    select a.id, a.titolo, a.fase, a.inizio::text as inizio, a.fine::text as fine, a.completamento, a.stato,
      a.responsabile_id, k.nome as responsabile_nome, a.dipende_da, d.titolo as dipende_titolo, a.posizione,
      a.visibile_cliente, a.note
    from public.attivita a
    left join rubrica k on k.contatto_id = a.responsabile_id
    left join public.attivita d on d.id = a.dipende_da
  `;
}

export async function attivitaDi(utente: Utente, cantiereId: string): Promise<Attivita[]> {
  if (!eId(cantiereId)) return [];
  return comeUtente(utente, (tx) =>
    tx.righe<Attivita>(sql`${selezioneAttivita(cantiereId)} where a.cantiere_id = ${cantiereId} order by a.posizione, a.inizio nulls last, a.titolo`),
  );
}

export async function leggiAttivita(utente: Utente, cantiereId: string, attivitaId: string): Promise<Attivita | null> {
  if (!eId(cantiereId) || !eId(attivitaId)) return null;
  return comeUtente(utente, (tx) => tx.una<Attivita>(sql`${selezioneAttivita(cantiereId)} where a.cantiere_id = ${cantiereId} and a.id = ${attivitaId}`));
}

export type AttivitaCliente = {
  id: string;
  titolo: string;
  fase: string | null;
  inizio: string | null;
  fine: string | null;
  completamento: number;
  stato: StatoAttivita;
};

/** Il cronoprogramma come lo vede il cliente (funzione cronoprogramma_cliente): senza note né responsabile. */
export async function cronoprogrammaCliente(utente: Utente, cantiereId: string): Promise<AttivitaCliente[]> {
  if (!eId(cantiereId)) return [];
  return comeUtente(utente, (tx) =>
    tx.righe<AttivitaCliente>(sql`
      select id, titolo, fase, inizio::text as inizio, fine::text as fine, completamento, stato
      from public.cronoprogramma_cliente(${cantiereId}::uuid)
    `),
  );
}

export interface DatiAttivitaDb {
  titolo: string;
  fase?: string;
  inizio?: string;
  fine?: string;
  completamento: number;
  stato: StatoAttivita;
  responsabileId?: string;
  dipendeDa?: string;
  visibileCliente: boolean;
  note?: string;
}

export async function salvaAttivita(utente: Utente, cantiereId: string, attivitaId: string | undefined, d: DatiAttivitaDb): Promise<string> {
  return comeUtente(utente, async (tx) => {
    const dipende = sql`(select x.id from public.attivita x where x.id = ${d.dipendeDa ?? null}::uuid and x.cantiere_id = ${cantiereId})`;
    if (attivitaId) {
      const toccate = await tx.esegui(sql`
        update public.attivita set titolo = ${d.titolo}, fase = ${d.fase ?? null}, inizio = ${d.inizio ?? null}, fine = ${d.fine ?? null},
          completamento = ${d.completamento}, stato = ${d.stato}, responsabile_id = ${d.responsabileId ?? null},
          dipende_da = ${dipende}, visibile_cliente = ${d.visibileCliente}, note = ${d.note ?? null}
        where id = ${attivitaId} and cantiere_id = ${cantiereId}
      `);
      if (toccate === 0) throw new ErroreDati("non_trovato", "L'attività non esiste o non puoi modificarla.");
      return attivitaId;
    }
    const riga = await tx.una<{ id: string }>(sql`
      insert into public.attivita (cantiere_id, titolo, fase, inizio, fine, completamento, stato, responsabile_id, dipende_da,
        visibile_cliente, note, posizione)
      values (${cantiereId}, ${d.titolo}, ${d.fase ?? null}, ${d.inizio ?? null}, ${d.fine ?? null}, ${d.completamento}, ${d.stato},
        ${d.responsabileId ?? null}, ${dipende}, ${d.visibileCliente}, ${d.note ?? null},
        (select coalesce(max(posizione), 0) + 1 from public.attivita where cantiere_id = ${cantiereId}))
      returning id
    `);
    return richiedi(riga, "Non hai il permesso di aggiungere attività.").id;
  });
}

/** Stato, avanzamento e note: per i collaboratori del cantiere passa dalla funzione aggiorna_attivita_cantiere. */
export async function aggiornaAvanzamento(
  utente: Utente,
  cantiereId: string,
  attivitaId: string,
  d: { stato: StatoAttivita; completamento: number; note?: string },
): Promise<void> {
  await comeUtente(utente, async (tx) => {
    richiedi(
      await tx.una<{ id: string }>(sql`select id from public.attivita where id = ${attivitaId} and cantiere_id = ${cantiereId}`),
      "L'attività non esiste.",
    );
    await tx.una(sql`
      select public.aggiorna_attivita_cantiere(${attivitaId}::uuid, ${d.stato}::text, ${d.completamento}::smallint, ${d.note ?? null}::text)
    `);
  });
}

export async function eliminaAttivita(utente: Utente, cantiereId: string, attivitaId: string): Promise<void> {
  const toccate = await comeUtente(utente, (tx) => tx.esegui(sql`delete from public.attivita where id = ${attivitaId} and cantiere_id = ${cantiereId}`));
  if (toccate === 0) throw new ErroreDati("non_trovato", "L'attività non esiste o non puoi toglierla.");
}

// ─── Riepilogo: tutto quello che serve al quadro economico, letto in parallelo ──────────

export type DatiRiepilogo = {
  computo: VoceComputo[];
  preventivi: Preventivo[];
  vociPreventivi: VocePreventivo[];
  varianti: Variante[];
  sal: Sal[];
  vociSal: VoceSal[];
  pagamenti: Pagamento[];
  attivita: Attivita[];
  diario: VoceDiario[];
};

export async function riepilogoCantiere(utente: Utente, cantiereId: string): Promise<DatiRiepilogo> {
  const [computo, preventivi, voci, varianti, sal, vociS, pagamenti, attivita, diario] = await Promise.all([
    computoDi(utente, cantiereId),
    preventiviDi(utente, cantiereId),
    vociPreventivi(utente, cantiereId),
    variantiDi(utente, cantiereId),
    salDi(utente, cantiereId),
    vociSal(utente, cantiereId),
    pagamentiDi(utente, cantiereId),
    attivitaDi(utente, cantiereId),
    diarioDi(utente, cantiereId, { pagina: 1, perPagina: 3 }),
  ]);
  return { computo, preventivi, vociPreventivi: voci, varianti, sal, vociSal: vociS, pagamenti, attivita, diario: diario.voci };
}
