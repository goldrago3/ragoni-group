// La rubrica, lettura e scrittura: le persone e le società con cui il gruppo lavora, lo storico
// dei contatti (chiamate, messaggi, email, incontri), i collegamenti con immobili, operazioni e
// cantieri (quelli scritti a mano e quelli che dicono gli altri moduli) e la sola presenza dei
// dati riservati. Nomi, categorie e regole pure stanno in src/app/(interno)/rubrica/valori.ts
// (li usano anche i moduli del browser).
//
// Regole che valgono in tutto il file:
// - tutto gira con i permessi di chi chiede (comeUtente): la rubrica è degli interni (policy
//   contatti_interni, contatti_storico_interni, collegamenti_interni); le funzioni rispondono
//   vuoto a tutti gli altri prima ancora della RLS, e la RLS fa il resto;
// - i doppioni si cercano con trovaOCreaContatto (src/server/annunci.ts), la stessa regola del
//   mercato e dello strumento MCP: qui la si esegue in una transazione che si annulla sempre,
//   così cercare non crea e non modifica niente;
// - i dati riservati (codice fiscale, IBAN, documento d'identità) qui non si leggono mai: solo se
//   ci sono (public.riservati_presenti, 0033) e, per l'amministratore, le ultime cifre dell'IBAN.
//   Leggerli in chiaro, con la traccia nel registro, e salvarli è di src/server/riservati.ts;
// - un'azione vietata dice perché: «non trovato» se la riga non si vede, la regola se c'è.
import "server-only";
import { modelloLike, preparaRicerca } from "@/lib/ricerca";
import {
  CATEGORIE,
  dataOraValida,
  DESTINAZIONI,
  eCategoria,
  eUuid,
  FONTI_LEGAME,
  RUOLI_COLLEGAMENTO,
  TIPI_STORICO,
  versoPredefinito,
  type Categoria,
  type Destinazione,
  type FonteLegame,
  type Legame,
  type OrdineRubrica,
  type RuoloCollegamento,
  type StatoElenco,
  type TipoContatto,
  type TipoLegame,
  type TipoStorico,
} from "@/app/(interno)/rubrica/valori";
import { trovaOCreaContatto } from "../annunci";
import { comeUtente, type Utente } from "../contesto";
import { ErroreDati, sql, type Frammento, type Transazione } from "../db";
import { cercaOvunque } from "../ricerca";
import { eInterno, type Ruolo } from "../ruoli";

// ─── Elenco ─────────────────────────────────────────────────────────────────────────────────

export interface FiltriRubrica {
  ricerca?: string;
  categoria?: Categoria;
  tipo?: TipoContatto;
  /** Predefinito «attivi»: gli archiviati (e le persone cancellate per la privacy) a parte. */
  stato?: StatoElenco;
  ordina?: OrdineRubrica;
  verso?: "asc" | "desc";
  pagina?: number;
  perPagina?: number;
}

export interface RigaContatto {
  id: string;
  tipo: TipoContatto;
  nome: string;
  categorie: string[];
  telefono: string | null;
  email: string | null;
  azienda: string | null;
  comune: string | null;
  archiviato: boolean;
  anonimizzato: boolean;
  /** L'ultima voce dello storico: quando e com'è andata. */
  ultimo: { quando: string; tipo: TipoStorico } | null;
}

export interface ElencoRubrica {
  righe: RigaContatto[];
  /** Le persone che rispondono a tutti i filtri (per la paginazione). */
  totale: number;
  /** Le persone con gli stessi filtri ma di ogni categoria (il filtro «Tutte»). */
  senzaCategoria: number;
  /** Per ogni categoria, quante persone con gli stessi filtri (ricerca, tipo, stato). */
  perCategoria: Partial<Record<Categoria, number>>;
  /** Tutta la rubrica, archiviati compresi: zero vuol dire rubrica vuota, non filtri troppo stretti. */
  inRubrica: number;
}

const ELENCO_VUOTO: ElencoRubrica = { righe: [], totale: 0, senzaCategoria: 0, perCategoria: {}, inRubrica: 0 };

/** La colonna di ordinamento (nella sottoquery r) per ogni ordine dell'indirizzo. */
const COLONNE_ORDINE: Record<OrdineRubrica, string> = {
  nome: "r.nome_ordine",
  contattato: "r.ultimo_quando",
  aggiornato: "r.aggiornato_il",
  creato: "r.creato_il",
};

function condizioniElenco(filtri: FiltriRubrica, conCategoria: boolean): Frammento {
  const condizioni: Frammento[] = [];
  const stato = filtri.stato ?? "attivi";
  if (stato === "attivi") condizioni.push(sql`not k.archiviato`);
  if (stato === "archiviati") condizioni.push(sql`k.archiviato`);
  if (filtri.tipo) condizioni.push(sql`k.tipo = ${filtri.tipo}`);
  if (filtri.ricerca) {
    // Le parole in qualsiasi ordine, come nella ricerca globale: nome, azienda, email, telefono
    // (anche con le sole cifre), comune, categorie e partita IVA (public.prepara_contatto).
    for (const termine of preparaRicerca(filtri.ricerca).termini) condizioni.push(sql`k.testo_ricerca like ${modelloLike(termine)}`);
  }
  if (conCategoria && filtri.categoria) condizioni.push(sql`${filtri.categoria} = any(k.categorie)`);
  return condizioni.length > 0 ? sql.unisci(condizioni, " and ") : sql`true`;
}

type RigaElencoDb = {
  id: string;
  tipo: TipoContatto;
  nome: string;
  categorie: string[];
  telefono: string | null;
  email: string | null;
  azienda: string | null;
  comune: string | null;
  archiviato: boolean;
  anonimizzato: boolean;
  ultimo_quando: string | null;
  ultimo_tipo: TipoStorico | null;
};

/** La rubrica con i filtri dell'indirizzo; con i conteggi per i filtri rapidi delle categorie. */
export async function elencoContatti(utente: Utente, filtri: FiltriRubrica = {}): Promise<ElencoRubrica> {
  if (!eInterno(utente.ruolo)) return ELENCO_VUOTO;
  const perPagina = Math.min(Math.max(Math.trunc(filtri.perPagina ?? 50), 1), 200);
  const pagina = Math.max(Math.trunc(filtri.pagina ?? 1), 1);
  const ordina = filtri.ordina ?? "nome";
  const verso = filtri.verso ?? versoPredefinito(ordina);
  const tutte = condizioniElenco(filtri, true);
  const senzaCategoria = condizioniElenco(filtri, false);

  return comeUtente(utente, async (tx) => {
    const righe = await tx.righe<RigaElencoDb>(sql`
      select r.id, r.tipo, r.nome, r.categorie, r.telefono, r.email, r.azienda, r.comune, r.archiviato,
        r.anonimizzato, r.ultimo_quando::text as ultimo_quando, r.ultimo_tipo
      from (
        select k.id, k.tipo, k.nome, k.categorie, k.telefono, k.email, k.azienda, k.comune, k.archiviato,
          k.anonimizzato_il is not null as anonimizzato, k.aggiornato_il, k.creato_il,
          public.normalizza(k.nome) as nome_ordine, u.quando as ultimo_quando, u.tipo as ultimo_tipo
        from public.contatti k
        left join lateral (
          select s.quando, s.tipo from public.contatti_storico s
          where s.contatto_id = k.id
          order by s.quando desc, s.creato_il desc
          limit 1
        ) u on true
        where ${tutte}
      ) r
      order by ${sql.colonna(COLONNE_ORDINE[ordina], Object.values(COLONNE_ORDINE))} ${sql.direzione(verso)} nulls last, r.nome_ordine, r.id
      limit ${perPagina} offset ${(pagina - 1) * perPagina}
    `);
    const conti = await tx.una<{ totale: number; senza_categoria: number; in_rubrica: number }>(sql`
      select count(*) filter (where ${tutte})::int as totale,
        count(*) filter (where ${senzaCategoria})::int as senza_categoria,
        count(*)::int as in_rubrica
      from public.contatti k
    `);
    const categorie = await tx.righe<{ categoria: string; quanti: number }>(sql`
      select c.categoria, count(*)::int as quanti
      from public.contatti k
      cross join lateral unnest(k.categorie) as c (categoria)
      where ${senzaCategoria}
      group by c.categoria
    `);
    const perCategoria: Partial<Record<Categoria, number>> = {};
    for (const { categoria, quanti } of categorie) if (eCategoria(categoria)) perCategoria[categoria] = quanti;
    return {
      righe: righe.map((r) => ({
        id: r.id,
        tipo: r.tipo,
        nome: r.nome,
        categorie: r.categorie,
        telefono: r.telefono,
        email: r.email,
        azienda: r.azienda,
        comune: r.comune,
        archiviato: r.archiviato,
        anonimizzato: r.anonimizzato,
        ultimo: r.ultimo_quando && r.ultimo_tipo ? { quando: r.ultimo_quando, tipo: r.ultimo_tipo } : null,
      })),
      totale: conti?.totale ?? 0,
      senzaCategoria: conti?.senza_categoria ?? 0,
      perCategoria,
      inRubrica: conti?.in_rubrica ?? 0,
    };
  });
}

// ─── Scheda ─────────────────────────────────────────────────────────────────────────────────

export interface SchedaContatto {
  id: string;
  tipo: TipoContatto;
  nome: string;
  categorie: Categoria[];
  telefono: string | null;
  email: string | null;
  pec: string | null;
  sito: string | null;
  linkedin: string | null;
  azienda: string | null;
  ruoloAziendale: string | null;
  partitaIva: string | null;
  codiceDestinatario: string | null;
  indirizzo: string | null;
  cap: string | null;
  comune: string | null;
  provincia: string | null;
  nazione: string;
  nazionalita: string | null;
  note: string | null;
  archiviato: boolean;
  /** Quando i dati sono stati cancellati per la privacy (cancella_dati_contatto); null se mai. */
  anonimizzatoIl: string | null;
  creatoIl: string;
  aggiornatoIl: string;
  /** Il nome di chi l'ha messa in rubrica; null se non si sa (dati importati, utente eliminato). */
  creatoDa: string | null;
  /** Se la persona entra nel gestionale o nell'area riservata: con che ruolo e se l'accesso è attivo. */
  accesso: { ruolo: Ruolo; attivo: boolean } | null;
}

type SchedaDb = {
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
  anonimizzato_il: string | null;
  creato_il: string;
  aggiornato_il: string;
  creato_da: string | null;
  accesso_ruolo: Ruolo | null;
  accesso_attivo: boolean | null;
};

async function leggiScheda(tx: Transazione, id: string): Promise<SchedaContatto | null> {
  const r = await tx.una<SchedaDb>(sql`
    select k.id, k.tipo, k.nome, k.categorie, k.telefono, k.email, k.pec, k.sito, k.linkedin, k.azienda,
      k.ruolo_aziendale, k.partita_iva, k.codice_destinatario, k.indirizzo, k.cap, k.comune, k.provincia,
      k.nazione, k.nazionalita, k.note, k.archiviato, k.anonimizzato_il::text as anonimizzato_il,
      k.creato_il::text as creato_il, k.aggiornato_il::text as aggiornato_il,
      autore.nome as creato_da, accesso.ruolo as accesso_ruolo, accesso.attivo as accesso_attivo
    from public.contatti k
    left join public.profili autore on autore.id = k.creato_da
    left join lateral (
      select p.ruolo, p.attivo from public.profili p
      where p.contatto_id = k.id
      order by p.attivo desc, p.creato_il
      limit 1
    ) accesso on true
    where k.id = ${id}
  `);
  if (!r) return null;
  return {
    id: r.id,
    tipo: r.tipo,
    nome: r.nome,
    categorie: CATEGORIE.filter((c) => r.categorie.includes(c)),
    telefono: r.telefono,
    email: r.email,
    pec: r.pec,
    sito: r.sito,
    linkedin: r.linkedin,
    azienda: r.azienda,
    ruoloAziendale: r.ruolo_aziendale,
    partitaIva: r.partita_iva,
    codiceDestinatario: r.codice_destinatario,
    indirizzo: r.indirizzo,
    cap: r.cap,
    comune: r.comune,
    provincia: r.provincia,
    nazione: r.nazione,
    nazionalita: r.nazionalita,
    note: r.note,
    archiviato: r.archiviato,
    anonimizzatoIl: r.anonimizzato_il,
    creatoIl: r.creato_il,
    aggiornatoIl: r.aggiornato_il,
    creatoDa: r.creato_da,
    accesso: r.accesso_ruolo ? { ruolo: r.accesso_ruolo, attivo: r.accesso_attivo ?? false } : null,
  };
}

/** La scheda di una persona; null se non c'è o se chi chiede non la vede. */
export async function schedaContatto(utente: Utente, id: string): Promise<SchedaContatto | null> {
  if (!eInterno(utente.ruolo) || !eUuid(id)) return null;
  return comeUtente(utente, (tx) => leggiScheda(tx, id));
}

// ─── Storico ────────────────────────────────────────────────────────────────────────────────

export interface Riferimento {
  tipo: Destinazione;
  id: string;
  codice: string;
  nome: string;
}

export interface VoceStorico {
  id: string;
  quando: string;
  tipo: TipoStorico;
  testo: string;
  /** Il nome di chi l'ha scritta; null se non si sa più. */
  autore: string | null;
  /** L'immobile, l'operazione o il cantiere di cui si è parlato, se è stato indicato e c'è ancora. */
  riguarda: Riferimento | null;
  creatoIl: string;
  /** La può eliminare chi l'ha scritta, o l'amministratore. */
  eliminabile: boolean;
}

type VoceDb = {
  id: string;
  quando: string;
  tipo: TipoStorico;
  testo: string;
  autore: string | null;
  creato_il: string;
  eliminabile: boolean;
  riguarda_tipo: Destinazione | null;
  riguarda_id: string | null;
  riguarda_codice: string | null;
  riguarda_nome: string | null;
};

async function leggiStorico(tx: Transazione, contattoId: string, limite: number): Promise<{ voci: VoceStorico[]; totale: number }> {
  const righe = await tx.righe<VoceDb>(sql`
    select s.id, s.quando::text as quando, s.tipo, s.testo, p.nome as autore, s.creato_il::text as creato_il,
      (coalesce(s.autore_id = auth.uid(), false) or public.e_admin()) as eliminabile,
      case when b.id is not null then 'bene' when o.id is not null then 'operazione' when c.id is not null then 'cantiere' end as riguarda_tipo,
      coalesce(b.id, o.id, c.id) as riguarda_id,
      coalesce(b.codice, o.codice, c.codice) as riguarda_codice,
      coalesce(b.nome, o.nome, c.nome) as riguarda_nome
    from public.contatti_storico s
    left join public.profili p on p.id = s.autore_id
    left join public.beni b on b.id = s.bene_id
    left join public.operazioni o on o.id = s.operazione_id
    left join public.cantieri c on c.id = s.cantiere_id
    where s.contatto_id = ${contattoId}
    order by s.quando desc, s.creato_il desc, s.id
    limit ${limite}
  `);
  const conto = await tx.una<{ totale: number }>(sql`select count(*)::int as totale from public.contatti_storico where contatto_id = ${contattoId}`);
  return {
    totale: conto?.totale ?? 0,
    voci: righe.map((r) => ({
      id: r.id,
      quando: r.quando,
      tipo: r.tipo,
      testo: r.testo,
      autore: r.autore,
      creatoIl: r.creato_il,
      eliminabile: r.eliminabile,
      riguarda:
        r.riguarda_tipo && r.riguarda_id && r.riguarda_codice && r.riguarda_nome
          ? { tipo: r.riguarda_tipo, id: r.riguarda_id, codice: r.riguarda_codice, nome: r.riguarda_nome }
          : null,
    })),
  };
}

/** Lo storico di una persona, dal più recente; `limite` voci al massimo (500 per «tutto»). */
export async function storicoContatto(utente: Utente, contattoId: string, limite = 20): Promise<{ voci: VoceStorico[]; totale: number }> {
  if (!eInterno(utente.ruolo) || !eUuid(contattoId)) return { voci: [], totale: 0 };
  return comeUtente(utente, (tx) => leggiStorico(tx, contattoId, Math.min(Math.max(limite, 1), 500)));
}

// ─── Collegamenti ───────────────────────────────────────────────────────────────────────────

/** Un collegamento scritto a mano (tabella collegamenti): la persona, il suo ruolo e la cosa. */
export interface CollegamentoEsplicito {
  id: string;
  ruolo: RuoloCollegamento;
  note: string | null;
  tipo: Destinazione;
  destinazioneId: string;
  codice: string;
  nome: string;
  stato: string | null;
  creatoIl: string;
}

type CollegamentoDb = {
  id: string;
  ruolo: RuoloCollegamento;
  note: string | null;
  tipo: Destinazione;
  destinazione_id: string;
  codice: string;
  nome: string;
  stato: string | null;
  creato_il: string;
};

async function leggiCollegamenti(tx: Transazione, contattoId: string): Promise<CollegamentoEsplicito[]> {
  const righe = await tx.righe<CollegamentoDb>(sql`
    select g.id, g.ruolo, g.note, g.creato_il::text as creato_il,
      case when g.bene_id is not null then 'bene' when g.operazione_id is not null then 'operazione' else 'cantiere' end as tipo,
      coalesce(g.bene_id, g.operazione_id, g.cantiere_id) as destinazione_id,
      coalesce(b.codice, o.codice, c.codice) as codice,
      coalesce(b.nome, o.nome, c.nome) as nome,
      coalesce(o.stato, c.stato) as stato
    from public.collegamenti g
    left join public.beni b on b.id = g.bene_id
    left join public.operazioni o on o.id = g.operazione_id
    left join public.cantieri c on c.id = g.cantiere_id
    where g.contatto_id = ${contattoId} and coalesce(b.id, o.id, c.id) is not null
    order by case when g.bene_id is not null then 1 when g.operazione_id is not null then 2 else 3 end, g.creato_il desc, g.id
  `);
  return righe.map((r) => ({
    id: r.id,
    ruolo: r.ruolo,
    note: r.note,
    tipo: r.tipo,
    destinazioneId: r.destinazione_id,
    codice: r.codice,
    nome: r.nome,
    stato: r.stato,
    creatoIl: r.creato_il,
  }));
}

/** I collegamenti scritti a mano di una persona. */
export async function collegamentiContatto(utente: Utente, contattoId: string): Promise<CollegamentoEsplicito[]> {
  if (!eInterno(utente.ruolo) || !eUuid(contattoId)) return [];
  return comeUtente(utente, (tx) => leggiCollegamenti(tx, contattoId));
}

type LegameDb = {
  fonte: FonteLegame;
  tipo: TipoLegame;
  destinazione_id: string;
  riferimento_id: string;
  codice: string | null;
  nome: string;
  stato: string | null;
  importo: number | null;
  data: string | null;
  dettaglio: string | null;
};

/**
 * I legami che nessuno ha scritto a mano: li dicono i dati degli altri moduli. Una query sola,
 * una parte per fonte: l'agente o il venditore di un annuncio, il delegato e il custode di un
 * lotto, le posizioni dell'investitore, le unità comprate, i cantieri a cui è assegnato (per
 * il suo accesso), quelli di cui è committente, i preventivi e i pagamenti dell'impresa, il
 * cliente Ragoni Renovation (e chi ha segnalato, se è un partner), gli incarichi, le fatture.
 * Ognuno vede quello che le policy gli lasciano vedere.
 */
async function leggiLegami(tx: Transazione, contattoId: string): Promise<Legame[]> {
  const id = contattoId;
  const righe = await tx.righe<LegameDb>(sql`
    select l.fonte, l.tipo, l.destinazione_id, l.riferimento_id, l.codice, l.nome, l.stato, l.importo, l.data, l.dettaglio
    from (
      select 'annuncio' as fonte, 'bene' as tipo, a.bene_id as destinazione_id, a.id as riferimento_id,
        b.codice, b.nome, a.stato, a.prezzo_richiesto::float8 as importo, a.quando::text as data,
        a.prossima_mossa as dettaglio
      from public.annunci a
      join public.beni b on b.id = a.bene_id
      where a.contatto_id = ${id}
      union all
      select 'delegato', 'bene', lo.bene_id, lo.id, b.codice, b.nome, lo.stato, lo.prezzo_base::float8, lo.data_asta::text,
        nullif(concat_ws(' · ', lo.tribunale, 'RGE ' || lo.rge, 'Lotto ' || lo.numero_lotto), '')
      from public.lotti lo
      join public.beni b on b.id = lo.bene_id
      where lo.delegato_id = ${id}
      union all
      select 'custode', 'bene', lo.bene_id, lo.id, b.codice, b.nome, lo.stato, lo.prezzo_base::float8, lo.data_asta::text,
        nullif(concat_ws(' · ', lo.tribunale, 'RGE ' || lo.rge, 'Lotto ' || lo.numero_lotto), '')
      from public.lotti lo
      join public.beni b on b.id = lo.bene_id
      where lo.custode_id = ${id}
      union all
      select 'posizione', 'operazione', p.operazione_id, p.id, o.codice, o.nome, p.stato, p.capitale::float8,
        p.data_inizio::text, p.formula
      from public.posizioni p
      join public.operazioni o on o.id = p.operazione_id
      where p.contatto_id = ${id}
      union all
      select 'acquirente', 'operazione', u.operazione_id, u.id, o.codice, o.nome, u.stato, u.prezzo_vendita::float8,
        coalesce(u.data_rogito, u.data_preliminare, u.data_proposta)::text, u.nome
      from public.unita u
      join public.operazioni o on o.id = u.operazione_id
      where u.acquirente_id = ${id}
      union all
      select 'assegnazione', 'cantiere', ca.cantiere_id, ca.id, c.codice, c.nome, c.stato, null::float8,
        c.inizio_previsto::text, ca.ruolo
      from public.cantieri_assegnazioni ca
      join public.profili pr on pr.id = ca.utente_id
      join public.cantieri c on c.id = ca.cantiere_id
      where pr.contatto_id = ${id}
      union all
      select 'committente', 'cantiere', c.id, c.id, c.codice, c.nome, c.stato, c.budget_lavori::float8,
        c.inizio_previsto::text, null
      from public.cantieri c
      where c.cliente_id = ${id}
      union all
      select 'preventivo', 'cantiere', pv.cantiere_id, pv.id, c.codice, c.nome, pv.stato, pv.importo::float8,
        pv.data::text, pv.numero
      from public.preventivi pv
      join public.cantieri c on c.id = pv.cantiere_id
      where pv.impresa_id = ${id}
      union all
      select 'pagamenti', 'cantiere', pg.cantiere_id, pg.cantiere_id, c.codice, c.nome, null,
        (sum(pg.importo) filter (where pg.stato <> 'annullato'))::float8,
        max(coalesce(pg.data_pagamento, pg.data_prevista))::text, count(*)::text
      from public.pagamenti pg
      join public.cantieri c on c.id = pg.cantiere_id
      where pg.beneficiario_id = ${id}
      group by pg.cantiere_id, c.codice, c.nome
      union all
      select 'cliente_renovation', 'renovation', cr.id, cr.id, null, coalesce(cr.zona, ''), cr.stato, cr.budget::float8,
        cr.primo_contatto::text, cr.servizio
      from public.clienti_renovation cr
      where cr.contatto_id = ${id}
      union all
      select 'partner', 'contatto', cr.contatto_id, cr.id, null, k.nome, cr.stato, null::float8,
        cr.primo_contatto::text, cr.servizio
      from public.clienti_renovation cr
      join public.contatti k on k.id = cr.contatto_id
      where cr.partner_id = ${id}
      union all
      select 'incarico', case when c.id is null then 'renovation' else 'cantiere' end, coalesce(c.id, i.id), i.id,
        c.codice, coalesce(c.nome, ''), i.stato, i.fee_concordata::float8, i.data_firma::text, i.servizio
      from public.incarichi i
      join public.clienti_renovation cr on cr.id = i.cliente_id
      left join public.cantieri c on c.id = i.cantiere_id
      where cr.contatto_id = ${id}
      union all
      select 'fattura', 'fattura', f.id, f.id, f.numero,
        case f.direzione when 'attiva' then 'Fattura emessa' else 'Fattura ricevuta' end,
        f.stato, f.totale::float8, f.data::text, f.societa
      from public.fatture f
      where f.controparte_id = ${id}
    ) l
    order by l.data desc nulls last, l.nome, l.riferimento_id
  `);
  return righe
    .filter((r) => (FONTI_LEGAME as readonly string[]).includes(r.fonte))
    .map((r) => ({
      fonte: r.fonte,
      tipo: r.tipo,
      destinazioneId: r.destinazione_id,
      riferimentoId: r.riferimento_id,
      codice: r.codice,
      nome: r.nome,
      stato: r.stato,
      importo: r.importo === null ? null : Number(r.importo),
      data: r.data,
      dettaglio: r.dettaglio,
    }));
}

/** I legami di una persona che vengono dagli altri moduli; vuoto se la persona non si vede. */
export async function legamiContatto(utente: Utente, contattoId: string): Promise<Legame[]> {
  if (!eInterno(utente.ruolo) || !eUuid(contattoId)) return [];
  return comeUtente(utente, async (tx) => {
    const visibile = await tx.una(sql`select 1 as c from public.contatti where id = ${contattoId}`);
    return visibile ? leggiLegami(tx, contattoId) : [];
  });
}

// ─── Dati riservati: solo se ci sono ────────────────────────────────────────────────────────

export interface PresenzaRiservati {
  codiceFiscale: boolean;
  iban: boolean;
  documento: boolean;
  /** Le ultime quattro cifre dell'IBAN: solo per l'amministratore (per gli altri la policy le nasconde). */
  ibanFinale: string | null;
  /** L'ultima modifica: solo per l'amministratore. */
  aggiornatoIl: string | null;
}

async function leggiPresenza(tx: Transazione, contattoId: string): Promise<PresenzaRiservati | null> {
  // riservati_presenti dà tre sì o no a ogni interno; la riga vera (ultime cifre, data) la
  // restituisce la policy contatti_riservati_admin solo all'amministratore.
  const r = await tx.una<{ codice_fiscale: boolean; iban: boolean; documento: boolean; iban_finale: string | null; aggiornato_il: string | null }>(sql`
    select p.codice_fiscale, p.iban, p.documento, r.iban_finale, r.aggiornato_il::text as aggiornato_il
    from public.riservati_presenti(${contattoId}) p
    left join public.contatti_riservati r on r.contatto_id = ${contattoId}
  `);
  if (!r || (!r.codice_fiscale && !r.iban && !r.documento)) return null;
  return { codiceFiscale: r.codice_fiscale, iban: r.iban, documento: r.documento, ibanFinale: r.iban_finale, aggiornatoIl: r.aggiornato_il };
}

/** Quali dati riservati ci sono per una persona (mai il contenuto); null se nessuno. */
export async function statoRiservati(utente: Utente, contattoId: string): Promise<PresenzaRiservati | null> {
  if (!eInterno(utente.ruolo) || !eUuid(contattoId)) return null;
  return comeUtente(utente, (tx) => leggiPresenza(tx, contattoId));
}

// ─── La pagina della scheda, in una lettura sola ────────────────────────────────────────────

export interface PaginaContatto {
  contatto: SchedaContatto;
  storico: VoceStorico[];
  totaleStorico: number;
  collegamenti: CollegamentoEsplicito[];
  legami: Legame[];
  riservati: PresenzaRiservati | null;
  /** Nessuna riga del gestionale punta alla persona: si può eliminare (altrimenti si archivia). */
  eliminabile: boolean;
}

/** Tutto quello che mostra la scheda, nella stessa transazione: dati coerenti tra loro. */
export async function paginaContatto(utente: Utente, id: string, opzioni: { limiteStorico?: number } = {}): Promise<PaginaContatto | null> {
  if (!eInterno(utente.ruolo) || !eUuid(id)) return null;
  const limite = Math.min(Math.max(opzioni.limiteStorico ?? 20, 1), 500);
  return comeUtente(utente, async (tx) => {
    const contatto = await leggiScheda(tx, id);
    if (!contatto) return null;
    const storico = await leggiStorico(tx, id, limite);
    const collegamenti = await leggiCollegamenti(tx, id);
    const legami = await leggiLegami(tx, id);
    const riservati = await leggiPresenza(tx, id);
    const eliminabile = await tx.una<{ eliminabile: boolean }>(sql`select public.contatto_eliminabile(${id}) as eliminabile`);
    return {
      contatto,
      storico: storico.voci,
      totaleStorico: storico.totale,
      collegamenti,
      legami,
      riservati,
      eliminabile: eliminabile?.eliminabile ?? false,
    };
  });
}

// ─── Scrittura: storico ─────────────────────────────────────────────────────────────────────

export interface NuovaVoceStorico {
  tipo: TipoStorico;
  testo: string;
  /** Data e ora di Roma come le scrive il selettore («2026-12-10T15:30»); senza, adesso. */
  quando?: string;
  /** L'immobile, l'operazione o il cantiere di cui si è parlato. */
  riguarda?: { tipo: Destinazione; id: string } | null;
}

const TABELLE_DESTINAZIONE: Record<Destinazione, string> = {
  bene: "public.beni",
  operazione: "public.operazioni",
  cantiere: "public.cantieri",
};

/** La destinazione esiste (e chi scrive la vede): altrimenti la regola, detta in chiaro. */
async function controllaDestinazione(tx: Transazione, destinazione: { tipo: Destinazione; id: string }): Promise<void> {
  if (!DESTINAZIONI.includes(destinazione.tipo) || !eUuid(destinazione.id)) {
    throw new ErroreDati("regola", "Scegli l'immobile, l'operazione o il cantiere dall'elenco.");
  }
  const tabella = sql.grezzo(TABELLE_DESTINAZIONE[destinazione.tipo]);
  const trovata = await tx.una(sql`select 1 as c from ${tabella} where id = ${destinazione.id}`);
  if (!trovata) throw new ErroreDati("regola", "L'immobile, l'operazione o il cantiere scelto non c'è più: scegline un altro.");
}

/** La persona c'è, la si vede e i suoi dati non sono stati cancellati per la privacy. */
async function controllaContatto(tx: Transazione, contattoId: string, cosa: string): Promise<{ nome: string }> {
  const contatto = await tx.una<{ nome: string; anonimizzato: boolean }>(sql`
    select nome, anonimizzato_il is not null as anonimizzato from public.contatti where id = ${contattoId}
  `);
  if (!contatto) throw new ErroreDati("non_trovato");
  if (contatto.anonimizzato) throw new ErroreDati("regola", `I dati di questa persona sono stati cancellati per la privacy: ${cosa}.`);
  return { nome: contatto.nome };
}

/** Aggiunge una voce allo storico (chiamata, messaggio, email, incontro…); restituisce l'id. */
export async function aggiungiStorico(utente: Utente, contattoId: string, voce: NuovaVoceStorico): Promise<string> {
  if (!eInterno(utente.ruolo)) throw new ErroreDati("permesso");
  if (!eUuid(contattoId)) throw new ErroreDati("non_trovato");
  if (!TIPI_STORICO.includes(voce.tipo)) throw new ErroreDati("regola", "Scegli com'è andato: chiamata, messaggio, email…");
  const testo = voce.testo.trim();
  if (!testo || testo.length > 4000) throw new ErroreDati("regola", "Scrivi che cosa vi siete detti, al massimo 4.000 caratteri.");
  if (voce.quando && !dataOraValida(voce.quando)) throw new ErroreDati("regola", "Scrivi una data e un'ora vere.");
  const quando = voce.quando ? sql`(${voce.quando}::timestamp at time zone 'Europe/Rome')` : sql`now()`;
  const riguarda = voce.riguarda ?? null;

  return comeUtente(utente, async (tx) => {
    await controllaContatto(tx, contattoId, "lo storico non si riapre");
    if (riguarda) await controllaDestinazione(tx, riguarda);
    // Lo storico racconta ciò che è successo: qualche minuto di margine per l'orologio del telefono.
    const futuro = await tx.una<{ futuro: boolean }>(sql`select ${quando} > now() + interval '10 minutes' as futuro`);
    if (futuro?.futuro) throw new ErroreDati("regola", "La data è nel futuro: lo storico racconta quello che è già successo.");
    const riga = await tx.una<{ id: string }>(sql`
      insert into public.contatti_storico (contatto_id, quando, tipo, testo, bene_id, operazione_id, cantiere_id)
      values (
        ${contattoId}, ${quando}, ${voce.tipo}, ${testo},
        ${riguarda?.tipo === "bene" ? riguarda.id : null}::uuid,
        ${riguarda?.tipo === "operazione" ? riguarda.id : null}::uuid,
        ${riguarda?.tipo === "cantiere" ? riguarda.id : null}::uuid
      )
      returning id
    `);
    if (!riga) throw new ErroreDati("sconosciuto");
    return riga.id;
  });
}

/** Elimina una voce dello storico: solo chi l'ha scritta, o l'amministratore. */
export async function eliminaStorico(utente: Utente, contattoId: string, voceId: string): Promise<void> {
  if (!eInterno(utente.ruolo)) throw new ErroreDati("permesso");
  if (!eUuid(contattoId) || !eUuid(voceId)) throw new ErroreDati("non_trovato");
  await comeUtente(utente, async (tx) => {
    const voce = await tx.una<{ mia: boolean }>(sql`
      select (coalesce(autore_id = auth.uid(), false) or public.e_admin()) as mia
      from public.contatti_storico where id = ${voceId} and contatto_id = ${contattoId}
    `);
    if (!voce) throw new ErroreDati("non_trovato");
    if (!voce.mia) throw new ErroreDati("regola", "Una voce dello storico la elimina chi l'ha scritta, oppure l'amministratore.");
    await tx.esegui(sql`delete from public.contatti_storico where id = ${voceId}`);
  });
}

// ─── Scrittura: collegamenti ────────────────────────────────────────────────────────────────

export interface NuovoCollegamento {
  destinazione: { tipo: Destinazione; id: string };
  ruolo: RuoloCollegamento;
  note?: string;
}

/** Collega la persona a un immobile, un'operazione o un cantiere con un ruolo; restituisce l'id. */
export async function aggiungiCollegamento(utente: Utente, contattoId: string, dati: NuovoCollegamento): Promise<string> {
  if (!eInterno(utente.ruolo)) throw new ErroreDati("permesso");
  if (!eUuid(contattoId)) throw new ErroreDati("non_trovato");
  if (!RUOLI_COLLEGAMENTO.includes(dati.ruolo)) throw new ErroreDati("regola", "Scegli il ruolo della persona dall'elenco.");
  const { tipo, id } = dati.destinazione;
  const bene = tipo === "bene" ? id : null;
  const operazione = tipo === "operazione" ? id : null;
  const cantiere = tipo === "cantiere" ? id : null;

  return comeUtente(utente, async (tx) => {
    await controllaContatto(tx, contattoId, "non si collega più a niente");
    await controllaDestinazione(tx, dati.destinazione);
    const gia = await tx.una(sql`
      select 1 as c from public.collegamenti
      where contatto_id = ${contattoId} and ruolo = ${dati.ruolo}
        and bene_id is not distinct from ${bene}::uuid
        and operazione_id is not distinct from ${operazione}::uuid
        and cantiere_id is not distinct from ${cantiere}::uuid
    `);
    if (gia) throw new ErroreDati("regola", "Questo collegamento c'è già, con lo stesso ruolo.");
    const riga = await tx.una<{ id: string }>(sql`
      insert into public.collegamenti (contatto_id, bene_id, operazione_id, cantiere_id, ruolo, note)
      values (${contattoId}, ${bene}::uuid, ${operazione}::uuid, ${cantiere}::uuid, ${dati.ruolo}, ${dati.note?.trim() || null})
      returning id
    `);
    if (!riga) throw new ErroreDati("sconosciuto");
    return riga.id;
  });
}

/** Toglie un collegamento scritto a mano (quelli degli altri moduli si cambiano nei moduli). */
export async function togliCollegamento(utente: Utente, contattoId: string, collegamentoId: string): Promise<void> {
  if (!eInterno(utente.ruolo)) throw new ErroreDati("permesso");
  if (!eUuid(contattoId) || !eUuid(collegamentoId)) throw new ErroreDati("non_trovato");
  await comeUtente(utente, async (tx) => {
    const tolto = await tx.una(sql`
      delete from public.collegamenti where id = ${collegamentoId} and contatto_id = ${contattoId} returning id
    `);
    if (!tolto) throw new ErroreDati("non_trovato");
  });
}

/** Un immobile, un'operazione o un cantiere da collegare, trovato con la ricerca globale. */
export interface DestinazionePossibile {
  tipo: Destinazione;
  id: string;
  codice: string | null;
  nome: string;
  dettaglio: string | null;
}

/** La ricerca del collegamento: la stessa della ricerca globale, solo immobili, operazioni e cantieri. */
export async function cercaDestinazioni(utente: Utente, testo: string, limite = 15): Promise<DestinazionePossibile[]> {
  if (!eInterno(utente.ruolo) || !testo.trim()) return [];
  const risultati = await cercaOvunque(utente, testo, 60);
  const scelte: DestinazionePossibile[] = [];
  for (const r of risultati) {
    if (r.tipo !== "bene" && r.tipo !== "operazione" && r.tipo !== "cantiere") continue;
    scelte.push({ tipo: r.tipo, id: r.id, codice: r.codice, nome: r.titolo, dettaglio: r.dettaglio });
    if (scelte.length >= limite) break;
  }
  return scelte;
}

// ─── Scrittura: la persona ──────────────────────────────────────────────────────────────────

/** I dati di una persona o società come li manda il modulo (schemi.ts), già puliti. */
export interface DatiContatto {
  tipo: TipoContatto;
  nome: string;
  categorie: Categoria[];
  telefono?: string;
  email?: string;
  pec?: string;
  sito?: string;
  linkedin?: string;
  azienda?: string;
  ruoloAziendale?: string;
  partitaIva?: string;
  codiceDestinatario?: string;
  indirizzo?: string;
  cap?: string;
  comune?: string;
  provincia?: string;
  nazione: string;
  nazionalita?: string;
  note?: string;
}

/** La persona che c'è già in rubrica, secondo la regola di trovaOCreaContatto. */
export interface DoppioneContatto {
  id: string;
  nome: string;
  per: "email" | "telefono" | "nome";
  archiviato: boolean;
}

export type EsitoNuovoContatto = { creato: true; id: string } | { creato: false; doppione: DoppioneContatto };

/** L'esito della ricerca dentro la transazione che si annulla: viaggia come eccezione e la annulla. */
class EsitoRicercaDoppione extends Error {
  constructor(readonly doppione: DoppioneContatto | null) {
    super("Ricerca dei doppioni (la transazione si annulla sempre).");
  }
}

/**
 * C'è già questa persona? La stessa regola del mercato e dell'MCP (trovaOCreaContatto): la
 * stessa email, poi lo stesso telefono (contano le cifre), poi lo stesso nome se telefono ed
 * email non dicono che è un'altra persona. La funzione, se non trova, crea; se trova, completa i
 * recapiti mancanti: qui gira in una transazione che si annulla sempre, così non resta niente.
 */
export async function cercaDoppioneContatto(utente: Utente, dati: { nome: string; telefono?: string; email?: string }): Promise<DoppioneContatto | null> {
  if (!eInterno(utente.ruolo)) throw new ErroreDati("permesso");
  try {
    await comeUtente(utente, async (tx) => {
      const trovato = await trovaOCreaContatto(tx, { nome: dati.nome, telefono: dati.telefono, email: dati.email, privato: false });
      if (trovato.trovatoPer === null) throw new EsitoRicercaDoppione(null);
      const stato = await tx.una<{ archiviato: boolean }>(sql`select archiviato from public.contatti where id = ${trovato.id}`);
      throw new EsitoRicercaDoppione({ id: trovato.id, nome: trovato.nome, per: trovato.trovatoPer, archiviato: stato?.archiviato ?? false });
    });
  } catch (errore) {
    if (errore instanceof EsitoRicercaDoppione) return errore.doppione;
    throw errore;
  }
  // La transazione finisce sempre con l'esito: qui non si arriva.
  throw new ErroreDati("sconosciuto");
}

/** I valori delle colonne di contatti, nell'ordine di COLONNE_CONTATTO. */
function valoriContatto(d: DatiContatto): Frammento {
  const testo = (v: string | undefined) => v?.trim() || null;
  return sql`
    ${d.tipo}, ${d.nome.trim()}, ${d.categorie}::text[], ${testo(d.telefono)}, ${testo(d.email)?.toLowerCase() ?? null},
    ${testo(d.pec)?.toLowerCase() ?? null}, ${testo(d.sito)}, ${testo(d.linkedin)}, ${testo(d.azienda)}, ${testo(d.ruoloAziendale)},
    ${testo(d.partitaIva)}, ${testo(d.codiceDestinatario)}, ${testo(d.indirizzo)}, ${testo(d.cap)}, ${testo(d.comune)},
    ${testo(d.provincia)}, ${d.nazione || "IT"}, ${testo(d.nazionalita)}, ${testo(d.note)}
  `;
}

const COLONNE_CONTATTO = sql.grezzo(
  "tipo, nome, categorie, telefono, email, pec, sito, linkedin, azienda, ruolo_aziendale, partita_iva, " +
    "codice_destinatario, indirizzo, cap, comune, provincia, nazione, nazionalita, note",
);

/**
 * Mette una persona in rubrica, dopo il controllo dei doppioni. Se c'è già, non crea niente e
 * restituisce chi è; `ancheSeDoppione` è l'id del doppione che chi scrive ha visto e vuole
 * ignorare (due persone diverse con lo stesso nome): solo quello, non un altro trovato dopo.
 */
export async function creaContatto(utente: Utente, dati: DatiContatto, opzioni: { ancheSeDoppione?: string } = {}): Promise<EsitoNuovoContatto> {
  if (!eInterno(utente.ruolo)) throw new ErroreDati("permesso");
  const doppione = await cercaDoppioneContatto(utente, dati);
  if (doppione && doppione.id !== opzioni.ancheSeDoppione) return { creato: false, doppione };
  const id = await comeUtente(utente, async (tx) => {
    const riga = await tx.una<{ id: string }>(sql`
      insert into public.contatti (${COLONNE_CONTATTO}) values (${valoriContatto(dati)}) returning id
    `);
    if (!riga) throw new ErroreDati("sconosciuto");
    return riga.id;
  });
  return { creato: true, id };
}

/** Salva la scheda di una persona (tutti i campi del modulo). */
export async function salvaContatto(utente: Utente, id: string, dati: DatiContatto): Promise<void> {
  if (!eInterno(utente.ruolo)) throw new ErroreDati("permesso");
  if (!eUuid(id)) throw new ErroreDati("non_trovato");
  await comeUtente(utente, async (tx) => {
    await controllaContatto(tx, id, "la scheda non si modifica");
    const salvato = await tx.una(sql`
      update public.contatti set (${COLONNE_CONTATTO}) = (${valoriContatto(dati)})
      where id = ${id}
      returning id
    `);
    if (!salvato) throw new ErroreDati("non_trovato");
  });
}

/** Archivia (non compare più nell'elenco, resta tutto) o rimette in rubrica. */
export async function archiviaContatto(utente: Utente, id: string, archivia: boolean): Promise<void> {
  if (!eInterno(utente.ruolo)) throw new ErroreDati("permesso");
  if (!eUuid(id)) throw new ErroreDati("non_trovato");
  await comeUtente(utente, async (tx) => {
    if (!archivia) await controllaContatto(tx, id, "resta archiviata");
    const fatto = await tx.una(sql`update public.contatti set archiviato = ${archivia} where id = ${id} returning id`);
    if (!fatto) throw new ErroreDati("non_trovato");
  });
}

/**
 * Elimina una persona solo se nessuna riga del gestionale la cita (public.contatto_eliminabile):
 * un contatto scritto per errore. Le altre si archiviano; per la privacy c'è la cancellazione
 * dei dati (impostazioni, solo amministratore). Restituisce il nome, per il messaggio.
 */
export async function eliminaContatto(utente: Utente, id: string): Promise<string> {
  if (!eInterno(utente.ruolo)) throw new ErroreDati("permesso");
  if (!eUuid(id)) throw new ErroreDati("non_trovato");
  return comeUtente(utente, async (tx) => {
    const contatto = await tx.una<{ nome: string; eliminabile: boolean }>(sql`
      select k.nome, public.contatto_eliminabile(k.id) as eliminabile from public.contatti k where k.id = ${id}
    `);
    if (!contatto) throw new ErroreDati("non_trovato");
    if (!contatto.eliminabile) {
      throw new ErroreDati("regola", "Questa persona compare altrove nel gestionale (storico, immobili, cantieri, documenti…): non si elimina, si archivia.");
    }
    const eliminato = await tx.una(sql`delete from public.contatti where id = ${id} returning id`);
    if (!eliminato) throw new ErroreDati("non_trovato");
    return contatto.nome;
  });
}
