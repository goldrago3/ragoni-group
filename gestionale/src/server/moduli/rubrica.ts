// La rubrica: persone e società con cui lavoriamo (contatti), lo storico dei contatti con
// ognuna (contatti_storico), i collegamenti scritti a mano a immobili, operazioni e cantieri
// (collegamenti) e quelli che nascono dai dati degli altri moduli (annunci, lotti, posizioni,
// cantieri, preventivi, SAL, pagamenti, fatture…).
//
// Tutto passa da comeUtente: la RLS fa vedere rubrica, storico e collegamenti solo agli interni
// (amministratore e socio con la seconda verifica; la 0020 li ha tolti a collaboratori e clienti,
// che vedono le persone dei loro cantieri da contatti_cantiere()). Per questo qui non ci sono
// controlli di ruolo: chi non può non trova niente (non_trovato) o non scrive (permesso).
//
// I dati riservati (codice fiscale, IBAN, documento) non passano da qui: li cifra, li decifra e
// li scrive src/server/riservati.ts, solo per l'amministratore. Qui, per l'amministratore, si legge
// soltanto quali ci sono (e le ultime cifre dell'IBAN), mai il dato, nemmeno cifrato; la RLS di
// contatti_riservati (0005) non dà righe a nessun altro. Al socio si dice soltanto se ci sono
// (riservati_presenti, 0035: sì o no per ciascuno), così sa che cosa chiedere all'amministratore.
//
// Doppioni: all'inserimento vale la regola degli annunci (cercaContattoEsistente in
// src/server/annunci.ts, la stessa di trovaOCreaContatto e del server MCP: stessa email, poi
// stesso telefono, poi stesso nome se telefono ed email non lo smentiscono), senza rifarla. È una
// sola lettura: il contatto che c'è già non cambia e nel registro non resta niente.
import "server-only";
import type { DoppioneContatto, PresenzaRiservati, RiservatiPresenti } from "@/app/(interno)/rubrica/tipi";
import {
  CATEGORIE,
  DATA_ORA,
  eCategoria,
  NOMI_RUOLI_COLLEGAMENTO,
  type Categoria,
  type Origine,
  type Riferimento,
  type RuoloCollegamento,
  type StatoElenco,
  type TipoContatto,
  type TipoRiferimento,
  type TipoStorico,
} from "@/app/(interno)/rubrica/valori";
import { modelloLike, preparaRicerca } from "@/lib/ricerca";
import { cercaContattoEsistente } from "@/server/annunci";
import { comeUtente, type Utente } from "@/server/contesto";
import { ErroreDati, sql, type Frammento, type Transazione } from "@/server/db";

// ---------------------------------------------------------------------------------------------
// Elenco

/** Chiave nell'indirizzo (?ordina=) → espressione SQL. Solo queste. */
export const ORDINI = { nome: "lower(c.nome)", aggiornato: "c.aggiornato_il", sentito: "u.quando" } as const;
export type Ordine = keyof typeof ORDINI;

export interface FiltriRubrica {
  testo?: string | undefined;
  categoria?: Categoria | undefined;
  tipo?: TipoContatto | undefined;
  stato: StatoElenco;
  ordina: Ordine;
  verso: "asc" | "desc";
  pagina: number;
  perPagina: number;
}

/** Un type, non un'interface: tx.righe<T> vuole T assegnabile a Riga. */
export type RigaRubrica = {
  id: string;
  tipo: TipoContatto;
  nome: string;
  categorie: string[];
  telefono: string | null;
  email: string | null;
  azienda: string | null;
  ruolo_aziendale: string | null;
  comune: string | null;
  archiviato: boolean;
  anonimizzato: boolean;
  /** L'ultima voce dello storico (ISO, UTC); null = mai sentito. */
  ultimo_quando: string | null;
  ultimo_tipo: TipoStorico | null;
};

export interface ElencoRubrica {
  righe: RigaRubrica[];
  /** Le righe con tutti i filtri, per la paginazione. */
  totale: number;
  /** Quanti per categoria con gli altri filtri (testo, tipo, archiviati), per le scorciatoie. */
  perCategoria: Partial<Record<Categoria, number>>;
  /** Come totale, ma senza il filtro della categoria. */
  totaleSenzaCategoria: number;
}

/** Un timestamptz come testo ISO in UTC («2026-12-10T08:30:00Z»): il driver non converte i tipi. */
function iso(espressione: string): Frammento {
  return sql.grezzo(`to_char(${espressione} at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"')`);
}

/**
 * Parole in qualsiasi ordine su nome, azienda, email, PEC, telefono (anche le sole cifre),
 * comune, categorie e partita IVA (testo_ricerca, riempito dal database); oppure il codice di un
 * immobile, di un'operazione o di un cantiere («ML-031»): allora le persone che ci sono collegate.
 */
function perTesto(testo: string | undefined): Frammento | null {
  const pulito = testo?.trim();
  if (!pulito) return null;
  const { termini, codice } = preparaRicerca(pulito);
  const perParole = termini.length > 0 ? sql.unisci(termini.map((t) => sql`c.testo_ricerca like ${modelloLike(t)}`), " and ") : null;
  const perCodice = codice
    ? sql`c.id in (
        select l.contatto_id from public.collegamenti l
          left join public.beni b on b.id = l.bene_id
          left join public.operazioni o on o.id = l.operazione_id
          left join public.cantieri k on k.id = l.cantiere_id
          where ${codice} in (b.codice, o.codice, k.codice)
        union
        select a.contatto_id from public.annunci a join public.beni b on b.id = a.bene_id
          where b.codice = ${codice} and a.contatto_id is not null
        union
        select x.persona from public.lotti lo join public.beni b on b.id = lo.bene_id
          cross join lateral (values (lo.delegato_id), (lo.custode_id)) as x (persona)
          where b.codice = ${codice} and x.persona is not null
      )`
    : null;
  if (perParole && perCodice) return sql`(${perCodice} or (${perParole}))`;
  return perCodice ?? perParole;
}

function dove(condizioni: readonly Frammento[]): Frammento {
  return condizioni.length > 0 ? sql`where ${sql.unisci(condizioni, " and ")}` : sql.vuoto;
}

/** Una pagina della rubrica, il totale e i conteggi per categoria. La RLS filtra già. */
export async function elencoRubrica(utente: Utente, f: FiltriRubrica): Promise<ElencoRubrica> {
  const perPagina = Math.min(Math.max(Math.trunc(f.perPagina), 1), 200);
  const pagina = Math.max(Math.trunc(f.pagina), 1);
  const base: Frammento[] = [];
  if (f.stato === "attivi") base.push(sql`not c.archiviato`);
  else if (f.stato === "archiviati") base.push(sql`c.archiviato`);
  if (f.tipo) base.push(sql`c.tipo = ${f.tipo}`);
  const ricerca = perTesto(f.testo);
  if (ricerca) base.push(ricerca);
  const tutte = f.categoria ? [...base, sql`${f.categoria} = any(c.categorie)`] : base;
  // Un'espressione fissa di ORDINI, scelta con una chiave già controllata (sql.colonna vuole un nome semplice).
  const ordine = sql.grezzo(ORDINI[f.ordina] ?? ORDINI.nome);

  return comeUtente(utente, async (tx) => {
    const conteggio = await tx.una<{ totale: number }>(sql`select count(*)::int as totale from public.contatti c ${dove(tutte)}`);
    const senzaCategoria = await tx.una<{ totale: number }>(sql`select count(*)::int as totale from public.contatti c ${dove(base)}`);
    const categorie = await tx.righe<{ categoria: string; quanti: number }>(sql`
      select k.categoria, count(*)::int as quanti
      from public.contatti c cross join lateral unnest(c.categorie) as k (categoria)
      ${dove(base)}
      group by k.categoria
    `);
    const righe = await tx.righe<RigaRubrica>(sql`
      select c.id, c.tipo, c.nome, c.categorie, c.telefono, c.email, c.azienda, c.ruolo_aziendale, c.comune,
        c.archiviato, c.anonimizzato_il is not null as anonimizzato,
        ${iso("u.quando")} as ultimo_quando, u.tipo as ultimo_tipo
      from public.contatti c
      left join lateral (
        select s.quando, s.tipo from public.contatti_storico s
        where s.contatto_id = c.id
        order by s.quando desc, s.creato_il desc
        limit 1
      ) u on true
      ${dove(tutte)}
      order by ${ordine} ${sql.direzione(f.verso)} nulls last, lower(c.nome), c.id
      limit ${perPagina} offset ${(pagina - 1) * perPagina}
    `);
    const perCategoria: Partial<Record<Categoria, number>> = {};
    for (const r of categorie) if (eCategoria(r.categoria)) perCategoria[r.categoria] = r.quanti;
    return { righe, totale: conteggio?.totale ?? 0, perCategoria, totaleSenzaCategoria: senzaCategoria?.totale ?? 0 };
  });
}

// ---------------------------------------------------------------------------------------------
// Scheda

export type SchedaContatto = {
  id: string;
  tipo: TipoContatto;
  nome: string;
  categorie: string[];
  telefono: string | null;
  email: string | null;
  pec: string | null;
  sito: string | null;
  linkedin: string | null;
  azienda: string | null;
  ruolo_aziendale: string | null;
  partita_iva: string | null;
  codice_destinatario: string | null;
  indirizzo: string | null;
  cap: string | null;
  comune: string | null;
  provincia: string | null;
  nazione: string;
  nazionalita: string | null;
  note: string | null;
  archiviato: boolean;
  /** Privacy: i dati personali sono stati cancellati (la riga resta). ISO o null. */
  anonimizzato_il: string | null;
  creato_il: string;
  aggiornato_il: string;
  ultimo_contatto: string | null;
  voci_storico: number;
  /** Se la persona entra nel gestionale: il ruolo del suo profilo e se è attivo. */
  utente_ruolo: string | null;
  utente_attivo: boolean | null;
  /** Quali dati riservati ci sono: solo per l'amministratore, null per tutti gli altri. */
  riservati: PresenzaRiservati | null;
  /** Per gli altri interni (i soci) soltanto se ci sono, sì o no; null per l'amministratore. */
  riservatiPresenti: RiservatiPresenti | null;
};

type RigaScheda = Omit<SchedaContatto, "riservati" | "riservatiPresenti"> & {
  r_cf: boolean | null;
  r_iban: boolean | null;
  r_doc: boolean | null;
  r_finale: string | null;
  r_aggiornato: string | null;
};

/** Una persona, o null se non esiste o se la RLS non la fa vedere (per chi chiede è uguale). */
export async function schedaContatto(utente: Utente, id: string): Promise<SchedaContatto | null> {
  const letta = await comeUtente(utente, async (tx) => {
    const riga = await tx.una<RigaScheda>(sql`
      select c.id, c.tipo, c.nome, c.categorie, c.telefono, c.email, c.pec, c.sito, c.linkedin, c.azienda,
        c.ruolo_aziendale, c.partita_iva, c.codice_destinatario, c.indirizzo, c.cap, c.comune, c.provincia,
        c.nazione, c.nazionalita, c.note, c.archiviato,
        ${iso("c.anonimizzato_il")} as anonimizzato_il, ${iso("c.creato_il")} as creato_il,
        ${iso("c.aggiornato_il")} as aggiornato_il,
        ${iso("s.ultimo")} as ultimo_contatto, coalesce(s.voci, 0) as voci_storico,
        p.ruolo as utente_ruolo, p.attivo as utente_attivo,
        r.codice_fiscale_cifrato is not null as r_cf, r.iban_cifrato is not null as r_iban,
        r.documento_cifrato is not null as r_doc, r.iban_finale as r_finale, ${iso("r.aggiornato_il")} as r_aggiornato
      from public.contatti c
      left join lateral (
        select max(x.quando) as ultimo, count(*)::int as voci
        from public.contatti_storico x where x.contatto_id = c.id
      ) s on true
      left join lateral (
        select pr.ruolo, pr.attivo from public.profili pr
        where pr.contatto_id = c.id
        order by pr.attivo desc, pr.creato_il
        limit 1
      ) p on true
      -- Solo se ci sono, mai il dato: la RLS dà la riga al solo amministratore (0005).
      left join public.contatti_riservati r on r.contatto_id = c.id
      where c.id = ${id}
    `);
    // Gli altri interni non vedono la riga: chiedono soltanto quali ci sono (nessuna riga = nessuno).
    const presenti =
      riga && !utente.eAdmin
        ? await tx.una<{ codice_fiscale: boolean; iban: boolean; documento: boolean }>(
            sql`select codice_fiscale, iban, documento from public.riservati_presenti(${id})`,
          )
        : null;
    return riga ? { riga, presenti } : null;
  });
  if (!letta) return null;
  const { r_cf, r_iban, r_doc, r_finale, r_aggiornato, ...contatto } = letta.riga;
  // Per chi non è amministratore la riga non c'è anche quando i dati ci sono: niente risposta, non «assenti».
  const riservati: PresenzaRiservati | null = utente.eAdmin
    ? { codiceFiscale: r_cf === true, iban: r_iban === true, documento: r_doc === true, ibanFinale: r_finale, aggiornatoIl: r_aggiornato }
    : null;
  const riservatiPresenti: RiservatiPresenti | null = utente.eAdmin
    ? null
    : {
        codiceFiscale: letta.presenti?.codice_fiscale === true,
        iban: letta.presenti?.iban === true,
        documento: letta.presenti?.documento === true,
      };
  return { ...contatto, riservati, riservatiPresenti };
}

/** Il nome per il titolo della scheda; null se non si vede. */
export async function nomeContatto(utente: Utente, id: string): Promise<string | null> {
  const riga = await comeUtente(utente, (tx) => tx.una<{ nome: string }>(sql`select nome from public.contatti where id = ${id}`));
  return riga?.nome ?? null;
}

/** Nome e privacy di una persona, per le azioni che scrivono altrove (dati riservati). */
export async function statoContatto(utente: Utente, id: string): Promise<{ nome: string; anonimizzato: boolean } | null> {
  return comeUtente(utente, (tx) =>
    tx.una<{ nome: string; anonimizzato: boolean }>(sql`select nome, anonimizzato_il is not null as anonimizzato from public.contatti where id = ${id}`),
  );
}

// ---------------------------------------------------------------------------------------------
// Storico dei contatti

export type VoceStorico = {
  id: string;
  tipo: TipoStorico;
  testo: string;
  /** ISO, UTC. */
  quando: string;
  /** Chi l'ha segnata (nome del profilo); null se il profilo non c'è più. */
  autore: string | null;
  rif_tipo: TipoRiferimento | null;
  rif_id: string | null;
  rif_codice: string | null;
  rif_nome: string | null;
};

/** Le voci dello storico che la scheda mostra al massimo, anche con «Mostra tutte». */
export const MASSIMO_STORICO = 500;

/** Le voci più recenti dello storico di una persona (al massimo MASSIMO_STORICO) e quante sono in tutto. */
export async function storicoContatto(utente: Utente, contattoId: string, limite = 30): Promise<{ voci: VoceStorico[]; totale: number }> {
  const quante = Math.min(Math.max(Math.trunc(limite), 1), MASSIMO_STORICO);
  return comeUtente(utente, async (tx) => {
    const conteggio = await tx.una<{ totale: number }>(
      sql`select count(*)::int as totale from public.contatti_storico where contatto_id = ${contattoId}`,
    );
    const voci = await tx.righe<VoceStorico>(sql`
      select s.id, s.tipo, s.testo, ${iso("s.quando")} as quando, p.nome as autore,
        case when b.id is not null then 'bene' when o.id is not null then 'operazione' when k.id is not null then 'cantiere' end as rif_tipo,
        coalesce(b.id, o.id, k.id) as rif_id,
        coalesce(b.codice, o.codice, k.codice) as rif_codice,
        coalesce(b.nome, o.nome, k.nome) as rif_nome
      from public.contatti_storico s
      left join public.profili p on p.id = s.autore_id
      left join public.beni b on b.id = s.bene_id
      left join public.operazioni o on o.id = s.operazione_id
      left join public.cantieri k on k.id = s.cantiere_id
      where s.contatto_id = ${contattoId}
      order by s.quando desc, s.creato_il desc, s.id
      limit ${quante}
    `);
    return { voci, totale: conteggio?.totale ?? 0 };
  });
}

/** Che cosa scrivere nello storico. `quando` è l'ora di Roma del campo («AAAA-MM-GGTHH:MM»); vuoto = adesso. */
export interface NuovaVoce {
  contattoId: string;
  tipo: TipoStorico;
  testo: string;
  quando?: string | undefined;
  riferimento?: Riferimento | null | undefined;
}

/**
 * Una persona su cui si può ancora scrivere: esiste, si vede e non ha avuto i dati cancellati
 * (dopo la cancellazione la scheda resta solo per ciò che la legge chiede di tenere).
 */
async function contattoScrivibile(tx: Transazione, id: string): Promise<{ nome: string }> {
  const riga = await tx.una<{ nome: string; anonimizzato: boolean }>(
    sql`select nome, anonimizzato_il is not null as anonimizzato from public.contatti where id = ${id}`,
  );
  if (!riga) throw new ErroreDati("non_trovato", "Contatto non trovato.");
  if (riga.anonimizzato) throw new ErroreDati("regola", "I dati di questa persona sono stati cancellati: la scheda non si modifica più.");
  return { nome: riga.nome };
}

export async function aggiungiVoceStorico(utente: Utente, v: NuovaVoce): Promise<{ id: string }> {
  const testo = v.testo.trim();
  if (!testo) throw new ErroreDati("regola", "Scrivi che cosa vi siete detti.");
  if (v.quando && !DATA_ORA.test(v.quando)) throw new ErroreDati("regola", "Data e ora non valide.");
  const rif = v.riferimento ?? null;
  return comeUtente(utente, async (tx) => {
    await contattoScrivibile(tx, v.contattoId);
    // L'ora scritta è quella di Roma (il campo del browser non ha fuso): la converte il database.
    const quando = v.quando ? sql`(${v.quando}::timestamp at time zone 'Europe/Rome')` : sql`now()`;
    if (v.quando) {
      const controllo = await tx.una<{ futuro: boolean; antico: boolean }>(
        sql`select ${quando} > now() + interval '10 minutes' as futuro, ${quando} < timestamptz '2000-01-01 00:00:00+00' as antico`,
      );
      if (controllo?.futuro) throw new ErroreDati("regola", "La data è nel futuro: nello storico vanno i contatti già avvenuti.");
      if (controllo?.antico) throw new ErroreDati("regola", "Controlla l'anno: la data è troppo indietro.");
    }
    const riga = await tx.una<{ id: string }>(sql`
      insert into public.contatti_storico (contatto_id, tipo, testo, quando, bene_id, operazione_id, cantiere_id)
      values (
        ${v.contattoId}, ${v.tipo}, ${testo}, ${quando},
        ${rif?.tipo === "bene" ? rif.id : null}, ${rif?.tipo === "operazione" ? rif.id : null}, ${rif?.tipo === "cantiere" ? rif.id : null}
      )
      returning id
    `);
    if (!riga) throw new ErroreDati("sconosciuto");
    return riga;
  });
}

/** Toglie una voce (scritta per sbaglio): resta solo nel registro, senza il testo. */
export async function togliVoceStorico(utente: Utente, voceId: string): Promise<{ contattoId: string }> {
  const riga = await comeUtente(utente, (tx) =>
    tx.una<{ contatto_id: string }>(sql`delete from public.contatti_storico where id = ${voceId} returning contatto_id`),
  );
  if (!riga) throw new ErroreDati("non_trovato", "Voce dello storico non trovata.");
  return { contattoId: riga.contatto_id };
}

// ---------------------------------------------------------------------------------------------
// Collegamenti

export type CollegamentoEsplicito = {
  id: string;
  ruolo: RuoloCollegamento;
  note: string | null;
  rif_tipo: TipoRiferimento;
  rif_id: string;
  codice: string;
  nome: string;
};

/** Una riga che viene dai dati di un altro modulo (sola lettura: si cambia là). */
export type CollegamentoDerivato = {
  origine: Origine;
  /** A che cosa porta: immobile, operazione, cantiere, un'altra persona; null = a niente. */
  rif_tipo: TipoRiferimento | "contatto" | null;
  rif_id: string | null;
  codice: string | null;
  nome: string | null;
  /** La riga di origine (lotto, posizione, preventivo…), se è una sola. */
  riga_id: string | null;
  dettaglio: string | null;
  stato: string | null;
  /** AAAA-MM-GG, la data che conta per quella riga. */
  data: string | null;
  /** Più righe raggruppate: SAL e pagamenti di un cantiere, movimenti di un salvadanaio, prezzi. */
  quanti: number;
};

export type FatturaContatto = {
  id: string;
  direzione: "attiva" | "passiva";
  numero: string;
  data: string;
  totale: number;
  stato: string;
};

export interface CollegamentiContatto {
  espliciti: CollegamentoEsplicito[];
  derivati: CollegamentoDerivato[];
  /** Le fatture più recenti (al massimo 20) e quante sono in tutto. */
  fatture: FatturaContatto[];
  fattureTotali: number;
}

const MASSIMO_FATTURE = 20;

/** Dove compare una persona: i collegamenti scritti in rubrica e quelli che vengono dai dati. */
export async function collegamentiContatto(utente: Utente, id: string): Promise<CollegamentiContatto> {
  return comeUtente(utente, async (tx) => {
    // Di una persona che non si vede in rubrica non si mostra niente, nemmeno ciò che le policy
    // delle altre tabelle lascerebbero leggere (per esempio i SAL di un cantiere a un collaboratore).
    const visibile = await tx.una<{ uno: number }>(sql`select 1 as uno from public.contatti where id = ${id}`);
    if (!visibile) return { espliciti: [], derivati: [], fatture: [], fattureTotali: 0 };
    const espliciti = await tx.righe<CollegamentoEsplicito>(sql`
      select l.id, l.ruolo, l.note,
        case when l.bene_id is not null then 'bene' when l.operazione_id is not null then 'operazione' else 'cantiere' end as rif_tipo,
        coalesce(l.bene_id, l.operazione_id, l.cantiere_id) as rif_id,
        coalesce(b.codice, o.codice, k.codice) as codice,
        coalesce(b.nome, o.nome, k.nome) as nome
      from public.collegamenti l
      left join public.beni b on b.id = l.bene_id
      left join public.operazioni o on o.id = l.operazione_id
      left join public.cantieri k on k.id = l.cantiere_id
      where l.contatto_id = ${id}
      order by coalesce(b.codice, o.codice, k.codice), l.creato_il, l.id
    `);
    // Una riga per ogni dato in cui la persona compare; SAL e pagamenti raggruppati per cantiere.
    const derivati = await tx.righe<CollegamentoDerivato>(sql`
      select d.origine, d.rif_tipo, d.rif_id, d.codice, d.nome, d.riga_id, d.dettaglio, d.stato, d.data, d.quanti
      from (
        select 'annuncio'::text as origine, 'bene'::text as rif_tipo, b.id as rif_id, b.codice, b.nome,
          a.id as riga_id, null::text as dettaglio, a.stato, a.quando::text as data, 1 as quanti
        from public.annunci a join public.beni b on b.id = a.bene_id
        where a.contatto_id = ${id}
        union all
        select 'lotto_delegato', 'bene', b.id, b.codice, b.nome, lo.id,
          nullif(concat_ws(', ', lo.tribunale, 'RGE ' || lo.rge), ''), lo.stato,
          (lo.data_asta at time zone 'Europe/Rome')::date::text, 1
        from public.lotti lo join public.beni b on b.id = lo.bene_id
        where lo.delegato_id = ${id}
        union all
        select 'lotto_custode', 'bene', b.id, b.codice, b.nome, lo.id,
          nullif(concat_ws(', ', lo.tribunale, 'RGE ' || lo.rge), ''), lo.stato,
          (lo.data_asta at time zone 'Europe/Rome')::date::text, 1
        from public.lotti lo join public.beni b on b.id = lo.bene_id
        where lo.custode_id = ${id}
        union all
        select 'posizione', 'operazione', o.id, o.codice, o.nome, p.id, p.formula, p.stato, p.data_inizio::text, 1
        from public.posizioni p join public.operazioni o on o.id = p.operazione_id
        where p.contatto_id = ${id}
        union all
        select 'cantiere_cliente', 'cantiere', k.id, k.codice, k.nome, k.id, null, k.stato, k.inizio_previsto::text, 1
        from public.cantieri k
        where k.cliente_id = ${id}
        union all
        select 'cantiere_assegnato', 'cantiere', k.id, k.codice, k.nome, ca.id, ca.ruolo, k.stato, null, 1
        from public.cantieri_assegnazioni ca
        join public.profili pr on pr.id = ca.utente_id
        join public.cantieri k on k.id = ca.cantiere_id
        where pr.contatto_id = ${id}
        union all
        select 'cliente_renovation', null, null, null, null, cr.id, cr.servizio, cr.stato, cr.primo_contatto::text, 1
        from public.clienti_renovation cr
        where cr.contatto_id = ${id}
        union all
        select 'partner_renovation', 'contatto', kc.id, null, kc.nome, cr.id, cr.servizio, cr.stato, cr.primo_contatto::text, 1
        from public.clienti_renovation cr join public.contatti kc on kc.id = cr.contatto_id
        where cr.partner_id = ${id}
        union all
        select 'incarico', case when k.id is null then null else 'cantiere' end, k.id, k.codice, k.nome,
          i.id, i.servizio, i.stato, i.data_firma::text, 1
        from public.incarichi i
        join public.clienti_renovation cr on cr.id = i.cliente_id
        left join public.cantieri k on k.id = i.cantiere_id
        where cr.contatto_id = ${id}
        union all
        select 'preventivo', 'cantiere', k.id, k.codice, k.nome, pv.id, pv.numero, pv.stato, pv.data::text, 1
        from public.preventivi pv join public.cantieri k on k.id = pv.cantiere_id
        where pv.impresa_id = ${id}
        union all
        select 'sal', 'cantiere', k.id, k.codice, k.nome, null, null, null, max(s.data)::text, count(*)::int
        from public.sal s join public.cantieri k on k.id = s.cantiere_id
        where s.impresa_id = ${id}
        group by k.id, k.codice, k.nome
        union all
        select 'pagamento', 'cantiere', k.id, k.codice, k.nome, null, null, null,
          max(coalesce(pg.data_pagamento, pg.data_prevista))::text, count(*)::int
        from public.pagamenti pg join public.cantieri k on k.id = pg.cantiere_id
        where pg.beneficiario_id = ${id}
        group by k.id, k.codice, k.nome
        union all
        select 'unita', 'operazione', o.id, o.codice, o.nome, u.id, u.nome, u.stato,
          coalesce(u.data_rogito, u.data_preliminare, u.data_proposta)::text, 1
        from public.unita u join public.operazioni o on o.id = u.operazione_id
        where u.acquirente_id = ${id}
        union all
        select 'gate', 'operazione', o.id, o.codice, o.nome, g.id, g.gate, g.stato, null, 1
        from public.operazioni_gate g join public.operazioni o on o.id = g.operazione_id
        where g.responsabile_id = ${id}
        union all
        select 'attivita', case when k.id is not null then 'cantiere' else 'operazione' end,
          coalesce(k.id, o.id), coalesce(k.codice, o.codice), coalesce(k.nome, o.nome),
          t.id, t.titolo, t.stato, t.fine::text, 1
        from public.attivita t
        left join public.cantieri k on k.id = t.cantiere_id
        left join public.operazioni o on o.id = t.operazione_id
        where t.responsabile_id = ${id}
        union all
        select 'checklist', 'bene', b.id, b.codice, b.nome, v.id, v.voce, v.stato, v.data::text, 1
        from public.checklist_voci v join public.beni b on b.id = v.bene_id
        where v.fornitore_id = ${id}
        union all
        -- La cassa: i movimenti in cui la persona versa, riceve o paga di tasca, raggruppati per
        -- salvadanaio (quello di un'operazione porta all'operazione), e il suo salvadanaio. Restano
        -- anche dopo la cancellazione dei dati della persona: la scheda deve dire dove.
        select 'movimento', case when o.id is null then null else 'operazione' end, o.id, o.codice,
          coalesce(o.nome, 'Cassa'), sv.id, case when o.id is null then sv.nome end, null, max(m.data)::text, count(*)::int
        from public.movimenti m
        join public.salvadanai sv on sv.id = m.salvadanaio_id
        left join public.operazioni o on o.id = sv.operazione_id
        where m.contatto_id = ${id}
        group by sv.id, sv.nome, o.id, o.codice, o.nome
        union all
        select 'salvadanaio', null, null, null, 'Cassa', sv.id, sv.nome,
          case when sv.attivo then 'attivo' else 'non_attivo' end, null, 1
        from public.salvadanai sv
        where sv.contatto_id = ${id}
        union all
        select 'variante', 'cantiere', k.id, k.codice, k.nome, va.id, va.numero::text, va.stato, va.data::text, 1
        from public.varianti va join public.cantieri k on k.id = va.cantiere_id
        where va.impresa_id = ${id}
        union all
        -- I prezzi praticati dall'impresa: una riga sola, che porta al prezziario filtrato.
        select 'prezzo', null, null, null, 'Prezziario', null, null, null, max(pz.data)::text, count(*)::int
        from public.prezziario pz
        where pz.impresa_id = ${id}
        having count(*) > 0
      ) d
      order by d.codice nulls last, d.origine, d.data desc nulls last, d.riga_id
    `);
    const conteggio = await tx.una<{ quante: number }>(sql`select count(*)::int as quante from public.fatture where controparte_id = ${id}`);
    const fatture = await tx.righe<FatturaContatto>(sql`
      select f.id, f.direzione, f.numero, f.data::text as data, f.totale::float8 as totale, f.stato
      from public.fatture f
      where f.controparte_id = ${id}
      order by f.data desc, f.numero desc
      limit ${MASSIMO_FATTURE}
    `);
    return { espliciti, derivati, fatture, fattureTotali: conteggio?.quante ?? 0 };
  });
}

export type OpzioneRiferimento = { tipo: TipoRiferimento; id: string; codice: string; nome: string };

/** Quanti immobili, quante operazioni e quanti cantieri al massimo, per ciascun tipo, tra le scelte. */
export const MASSIMO_RIFERIMENTI_PER_TIPO = 500;

/**
 * Immobili, operazioni e cantieri da scegliere per un collegamento o una voce dello storico: i più
 * recenti di ogni tipo, prima gli immobili. Il tetto è per tipo e non sul totale: ogni annuncio e
 * ogni lotto crea un immobile, e con un tetto unico gli immobili toglierebbero dalla scelta, in
 * silenzio, tutte le operazioni e tutti i cantieri.
 */
export async function opzioniRiferimento(utente: Utente, perTipo = MASSIMO_RIFERIMENTI_PER_TIPO): Promise<OpzioneRiferimento[]> {
  const quanti = Math.min(Math.max(Math.trunc(perTipo), 1), MASSIMO_RIFERIMENTI_PER_TIPO);
  return comeUtente(utente, (tx) =>
    tx.righe<OpzioneRiferimento>(sql`
      select r.tipo, r.id, r.codice, r.nome from (
        (select 'bene'::text as tipo, b.id, b.codice, b.nome, b.creato_il, 1 as gruppo from public.beni b
          order by b.creato_il desc, b.codice limit ${quanti})
        union all
        (select 'operazione', o.id, o.codice, o.nome, o.creato_il, 2 from public.operazioni o
          order by o.creato_il desc, o.codice limit ${quanti})
        union all
        (select 'cantiere', k.id, k.codice, k.nome, k.creato_il, 3 from public.cantieri k
          order by k.creato_il desc, k.codice limit ${quanti})
      ) r
      order by r.gruppo, r.creato_il desc, r.codice
    `),
  );
}

export interface NuovoCollegamento {
  contattoId: string;
  riferimento: Riferimento;
  ruolo: RuoloCollegamento;
  note?: string | undefined;
}

const TABELLE_RIFERIMENTO: Record<TipoRiferimento, string> = { bene: "public.beni", operazione: "public.operazioni", cantiere: "public.cantieri" };
const COLONNE_RIFERIMENTO: Record<TipoRiferimento, string> = { bene: "bene_id", operazione: "operazione_id", cantiere: "cantiere_id" };
const NON_TROVATO: Record<TipoRiferimento, string> = {
  bene: "Immobile non trovato.",
  operazione: "Operazione non trovata.",
  cantiere: "Cantiere non trovato.",
};

/** Lega una persona a un immobile, un'operazione o un cantiere con un ruolo. Lo stesso legame due volte no. */
export async function aggiungiCollegamento(utente: Utente, c: NuovoCollegamento): Promise<{ id: string; codice: string; nome: string }> {
  const note = c.note?.trim() || null;
  const { tipo, id } = c.riferimento;
  return comeUtente(utente, async (tx) => {
    await contattoScrivibile(tx, c.contattoId);
    // Tabella e colonna vengono da due elenchi fissi qui sopra, scelti con il tipo già controllato.
    const elemento = await tx.una<{ codice: string; nome: string }>(
      sql`select codice, nome from ${sql.grezzo(TABELLE_RIFERIMENTO[tipo])} where id = ${id}`,
    );
    if (!elemento) throw new ErroreDati("non_trovato", NON_TROVATO[tipo]);
    const gia = await tx.una<{ uno: number }>(sql`
      select 1 as uno from public.collegamenti
      where contatto_id = ${c.contattoId} and ruolo = ${c.ruolo} and ${sql.grezzo(COLONNE_RIFERIMENTO[tipo])} = ${id}
    `);
    if (gia) throw new ErroreDati("regola", `Il collegamento con ${elemento.codice} come ${NOMI_RUOLI_COLLEGAMENTO[c.ruolo].toLowerCase()} c'è già.`);
    const riga = await tx.una<{ id: string }>(sql`
      insert into public.collegamenti (contatto_id, bene_id, operazione_id, cantiere_id, ruolo, note)
      values (
        ${c.contattoId}, ${tipo === "bene" ? id : null}, ${tipo === "operazione" ? id : null}, ${tipo === "cantiere" ? id : null},
        ${c.ruolo}, ${note}
      )
      returning id
    `);
    if (!riga) throw new ErroreDati("sconosciuto");
    return { id: riga.id, codice: elemento.codice, nome: elemento.nome };
  });
}

/** Toglie un collegamento scritto a mano. Quelli che vengono dai dati si cambiano nel loro modulo. */
export async function togliCollegamento(utente: Utente, collegamentoId: string): Promise<{ contattoId: string; codice: string | null }> {
  return comeUtente(utente, async (tx) => {
    const riga = await tx.una<{ contatto_id: string; bene_id: string | null; operazione_id: string | null; cantiere_id: string | null }>(
      sql`delete from public.collegamenti where id = ${collegamentoId} returning contatto_id, bene_id, operazione_id, cantiere_id`,
    );
    if (!riga) throw new ErroreDati("non_trovato", "Collegamento non trovato.");
    const elemento = await tx.una<{ codice: string | null }>(sql`
      select coalesce(
        (select codice from public.beni where id = ${riga.bene_id}),
        (select codice from public.operazioni where id = ${riga.operazione_id}),
        (select codice from public.cantieri where id = ${riga.cantiere_id})
      ) as codice
    `);
    return { contattoId: riga.contatto_id, codice: elemento?.codice ?? null };
  });
}

// ---------------------------------------------------------------------------------------------
// Inserimento e modifica

/** I dati della scheda come arrivano dal modulo: vuoto = mancante (undefined). */
export interface DatiContatto {
  tipo: TipoContatto;
  nome: string;
  categorie: readonly string[];
  telefono?: string | undefined;
  email?: string | undefined;
  pec?: string | undefined;
  sito?: string | undefined;
  linkedin?: string | undefined;
  azienda?: string | undefined;
  ruoloAziendale?: string | undefined;
  partitaIva?: string | undefined;
  codiceDestinatario?: string | undefined;
  indirizzo?: string | undefined;
  cap?: string | undefined;
  comune?: string | undefined;
  provincia?: string | undefined;
  nazione?: string | undefined;
  nazionalita?: string | undefined;
  note?: string | undefined;
}

type ContattoPulito = ReturnType<typeof pulisci>;

/** Spazi ai bordi via e vuoto = null; email e PEC in minuscolo (lo vuole il database), codici in maiuscolo. */
function pulisci(d: DatiContatto) {
  const t = (valore: string | undefined): string | null => {
    const pulito = valore?.trim();
    return pulito ? pulito : null;
  };
  // Le categorie note nell'ordine della rubrica; una sconosciuta resta e la ferma il vincolo del database.
  const sconosciute = [...new Set(d.categorie.filter((c) => !eCategoria(c)))];
  return {
    tipo: d.tipo,
    nome: d.nome.trim(),
    categorie: [...CATEGORIE.filter((c) => d.categorie.includes(c)), ...sconosciute],
    telefono: t(d.telefono),
    email: t(d.email)?.toLowerCase() ?? null,
    pec: t(d.pec)?.toLowerCase() ?? null,
    sito: t(d.sito),
    linkedin: t(d.linkedin),
    azienda: t(d.azienda),
    ruoloAziendale: t(d.ruoloAziendale),
    partitaIva: t(d.partitaIva),
    codiceDestinatario: t(d.codiceDestinatario)?.toUpperCase() ?? null,
    indirizzo: t(d.indirizzo),
    cap: t(d.cap)?.toUpperCase() ?? null,
    comune: t(d.comune),
    provincia: t(d.provincia),
    nazione: t(d.nazione)?.toUpperCase() ?? "IT",
    nazionalita: t(d.nazionalita),
    note: t(d.note),
  };
}

const COLONNE_SCRITTE = sql`tipo, nome, categorie, telefono, email, pec, sito, linkedin, azienda, ruolo_aziendale,
  partita_iva, codice_destinatario, indirizzo, cap, comune, provincia, nazione, nazionalita, note`;

function valoriScritti(c: ContattoPulito): Frammento {
  return sql`${c.tipo}, ${c.nome}, ${c.categorie}::text[], ${c.telefono}, ${c.email}, ${c.pec}, ${c.sito}, ${c.linkedin},
    ${c.azienda}, ${c.ruoloAziendale}, ${c.partitaIva}, ${c.codiceDestinatario}, ${c.indirizzo}, ${c.cap}, ${c.comune},
    ${c.provincia}, ${c.nazione}, ${c.nazionalita}, ${c.note}`;
}

/**
 * La persona che c'è già in rubrica con la stessa email, lo stesso telefono (contano le sole
 * cifre) o lo stesso nome, con la regola di trovaOCreaContatto (cercaContattoEsistente,
 * annunci.ts), oppure null. Le categorie non contano per la regola.
 */
export async function cercaDoppioneContatto(
  utente: Utente,
  dati: { nome: string; telefono?: string | undefined; email?: string | undefined; categorie: readonly string[] },
): Promise<DoppioneContatto | null> {
  return comeUtente(utente, async (tx) => {
    const trovato = await cercaContattoEsistente(tx, { nome: dati.nome.trim(), telefono: dati.telefono, email: dati.email });
    if (!trovato) return null;
    const riga = await tx.una<Omit<DoppioneContatto, "per">>(
      sql`select id, nome, azienda, telefono, email, categorie, archiviato from public.contatti where id = ${trovato.id}`,
    );
    return riga ? { ...riga, per: trovato.trovatoPer } : null;
  });
}

export type EsitoNuovoContatto = { esito: "creato"; id: string; nome: string } | { esito: "doppione"; doppione: DoppioneContatto };

/**
 * Una persona nuova in rubrica. Se c'è già (doppione) non crea niente e la restituisce, così chi
 * scrive va alla sua scheda; con `ancheSeDoppione` la crea lo stesso (è davvero un'altra persona).
 */
export async function creaContatto(utente: Utente, dati: DatiContatto, opzioni: { ancheSeDoppione?: boolean } = {}): Promise<EsitoNuovoContatto> {
  const c = pulisci(dati);
  if (!opzioni.ancheSeDoppione) {
    const doppione = await cercaDoppioneContatto(utente, {
      nome: c.nome,
      telefono: c.telefono ?? undefined,
      email: c.email ?? undefined,
      categorie: c.categorie,
    });
    if (doppione) return { esito: "doppione", doppione };
  }
  const riga = await comeUtente(utente, (tx) =>
    tx.una<{ id: string; nome: string }>(sql`insert into public.contatti (${COLONNE_SCRITTE}) values (${valoriScritti(c)}) returning id, nome`),
  );
  if (!riga) throw new ErroreDati("sconosciuto");
  return { esito: "creato", id: riga.id, nome: riga.nome };
}

/** Salva la scheda intera (il modulo manda tutti i campi: un campo vuoto cancella il dato). */
export async function modificaContatto(utente: Utente, id: string, dati: DatiContatto): Promise<{ nome: string }> {
  const c = pulisci(dati);
  return comeUtente(utente, async (tx) => {
    await contattoScrivibile(tx, id);
    const riga = await tx.una<{ nome: string }>(
      sql`update public.contatti set (${COLONNE_SCRITTE}) = (${valoriScritti(c)}) where id = ${id} returning nome`,
    );
    if (!riga) throw new ErroreDati("non_trovato", "Contatto non trovato.");
    return riga;
  });
}

/**
 * Archivia (fuori dalla rubrica di lavoro, ma con storico e collegamenti) o rimette in rubrica.
 * Chi ha avuto i dati cancellati resta in archivio.
 */
export async function archiviaContatto(utente: Utente, id: string, archiviato: boolean): Promise<{ nome: string }> {
  return comeUtente(utente, async (tx) => {
    if (!archiviato) await contattoScrivibile(tx, id);
    const riga = await tx.una<{ nome: string }>(sql`update public.contatti set archiviato = ${archiviato} where id = ${id} returning nome`);
    if (!riga) throw new ErroreDati("non_trovato", "Contatto non trovato.");
    return riga;
  });
}
