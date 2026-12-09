// La Pipeline del mercato libero: l'elenco con filtri e ordinamento, le chiamate raggruppate per
// contatto, l'archivio, e i comandi che cambiano un annuncio (inserimento con il controllo dei
// doppioni, cambio di stato, archiviazione con motivo, ritorno in Pipeline, modifica).
// Tutto gira con i permessi di chi chiede (RLS): annunci, beni e contatti li leggono e li
// scrivono solo amministratore e soci con la seconda verifica. Per gli altri gli elenchi sono
// vuoti e i comandi non trovano niente da cambiare.
import "server-only";
import {
  esclusioneDallaPipeline,
  PREAVVISO_GIORNI,
  SPIEGAZIONI_ESCLUSIONE,
  STATI_IN_VALUTAZIONE,
  type Categoria,
  type Esclusione,
  type EsitoContatto,
  type Motivo,
  type Occupazione,
  type Ordine,
  type Recapito,
  type StatoAnnuncio,
  type StatoVivo,
  type Struttura,
} from "@/app/(interno)/mercato/valori";
import type { Tipologia } from "@/app/(interno)/immobili/valori";
import { normalizzaLink } from "@/lib/link";
import { modelloLike, preparaRicerca } from "@/lib/ricerca";
import { comeUtente, type Utente } from "../contesto";
import { ErroreDati, sql, type Frammento, type Transazione } from "../db";
import { eInterno } from "../ruoli";

// ---------------------------------------------------------------------------------------------
// Tipi

export type ContattoBreve = {
  id: string;
  nome: string;
  azienda: string | null;
  telefono: string | null;
};

export interface RigaPipeline {
  annuncioId: string;
  beneId: string;
  codice: string;
  nome: string;
  comune: string;
  zona: string | null;
  link: string | null;
  mq: number | null;
  prezzo: number | null;
  offertaMax: number | null;
  prezzoLimite: number | null;
  fonteMax: string | null;
  struttura: Struttura;
  stato: StatoAnnuncio;
  motivo: Motivo | null;
  prossimaMossa: string | null;
  /** AAAA-MM-GG */
  quando: string | null;
  noteMie: string | null;
  /** L'ultima nota AI, con quante ce ne sono in tutto. */
  notaAi: { testo: string; quando: string; quante: number } | null;
  occupazione: Occupazione | null;
  categoria: Categoria | null;
  contatto: ContattoBreve | null;
  aggiornatoIl: string;
  archiviatoIl: string | null;
  statoPrima: StatoVivo | null;
}

export interface FiltriPipeline {
  testo?: string;
  /** Senza stato: tutti gli stati della Pipeline (non gli archiviati). */
  stato?: StatoAnnuncio;
  struttura?: Struttura;
  categoria?: Categoria;
  occupazione?: Occupazione;
  comune?: string;
  zona?: string;
  soloEvidenza?: boolean;
}

export interface RichiestaPipeline {
  filtri: FiltriPipeline;
  ordine: { chiave: Ordine; verso: "asc" | "desc" };
  pagina: number;
  perPagina: number;
  /** Il giorno di calendario a Roma (AAAA-MM-GG): decide che cosa è scaduto o in scadenza. */
  oggi: string;
}

export interface RiepilogoPipeline {
  inPipeline: number;
  daChiamare: number;
  inValutazione: number;
  scaduti: number;
  entroSettimana: number;
  inEvidenza: number;
  archiviati: number;
}

export interface GruppoChiamate {
  /** null = annunci senza contatto: chi chiamare va ancora trovato. */
  contatto: (ContattoBreve & { email: string | null }) | null;
  immobili: RigaChiamata[];
}

export interface RigaChiamata {
  annuncioId: string;
  beneId: string;
  codice: string;
  nome: string;
  link: string | null;
  mq: number | null;
  prezzo: number | null;
  offertaMax: number | null;
  prezzoLimite: number | null;
  prossimaMossa: string | null;
  quando: string | null;
  categoria: Categoria | null;
}

export interface FiltriArchivio {
  testo?: string;
  motivo?: Motivo;
}

export interface RigaArchivio {
  annuncioId: string;
  beneId: string;
  codice: string;
  nome: string;
  link: string | null;
  prezzo: number | null;
  motivo: Motivo | null;
  archiviatoIl: string | null;
  /** Fin dove eravamo arrivati: lo stato prima dell'archivio. */
  statoPrima: StatoVivo | null;
  /** L'ultima prossima mossa scritta prima di archiviare. */
  prossimaMossa: string | null;
  categoria: Categoria | null;
  contatto: { id: string; nome: string } | null;
}

export interface NuovoContatto {
  nome: string;
  telefono?: string;
  email?: string;
  /** true = è il proprietario (categoria «venditore»), false = un'agenzia (categoria «agente»). */
  privato: boolean;
}

export interface NuovoAnnuncio {
  link?: string;
  comune: string;
  via?: string;
  civico?: string;
  interno?: string;
  zona?: string;
  tipologia?: Tipologia;
  mq?: number;
  occupazione?: Occupazione;
  prezzoRichiesto?: number;
  struttura: Struttura;
  stato: StatoVivo;
  categoria?: Categoria;
  prossimaMossa?: string;
  quando?: string;
  fonte?: string;
  contattoId?: string;
  nuovoContatto?: NuovoContatto;
  /** Solo l'amministratore. */
  noteMie?: string;
}

export interface Doppione {
  beneId: string;
  codice: string;
  nome: string;
  /** Trovato per link dell'annuncio o per indirizzo (lo stesso nome leggibile). */
  per: "link" | "indirizzo";
  /** Lo stato dell'annuncio del doppione, se ce l'ha: «archiviato» vuol dire che è in Archivio. */
  stato: StatoAnnuncio | null;
}

/** Il contatto finito sull'annuncio, per dirlo nel messaggio dopo il salvataggio (notaContatto). */
export interface ContattoUsato extends EsitoContatto {
  id: string;
}

export type EsitoNuovoAnnuncio =
  | { creato: true; beneId: string; codice: string; nome: string; contatto: ContattoUsato | null }
  | { creato: false; doppione: Doppione };

export interface DatiAnnuncio {
  link?: string;
  contattoId?: string;
  nuovoContatto?: NuovoContatto;
  prezzoRichiesto?: number;
  struttura: Struttura;
  /** Ignorato se l'annuncio è in archivio: lì si torna con «Rimetti in Pipeline». */
  stato?: StatoVivo;
  categoria?: Categoria;
  prossimaMossa?: string;
  quando?: string;
  fonte?: string;
}

export interface AnnuncioDaModificare {
  beneId: string;
  codice: string;
  nome: string;
  link: string | null;
  annuncio: {
    contattoId: string | null;
    prezzoRichiesto: number | null;
    struttura: Struttura;
    stato: StatoAnnuncio;
    motivo: Motivo | null;
    categoria: Categoria | null;
    prossimaMossa: string | null;
    quando: string | null;
    fonte: string | null;
  } | null;
  /**
   * Perché l'immobile non può entrare in Pipeline (lotto d'asta, operazione, immobile di un
   * cliente); null se può. Conta solo quando l'annuncio non c'è ancora.
   */
  esclusione: Esclusione | null;
  /** L'operazione dell'immobile, se c'è: la pagina ci manda chi voleva metterlo in Pipeline. */
  operazioneId: string | null;
}

// ---------------------------------------------------------------------------------------------
// Lettura

/** Da offrire, Offerta fatta, Trattativa: la stessa lista per l'evidenza e per il riepilogo. */
function statoInValutazione(): Frammento {
  return sql`a.stato in (${sql.unisci(
    STATI_IN_VALUTAZIONE.map((s) => sql`${s}`),
    ", ",
  )})`;
}

/** In valutazione, oppure con la prossima mossa scaduta o entro 7 giorni (la regola di motivoEvidenza). */
function inEvidenza(oggi: string): Frammento {
  return sql`(a.stato <> 'archiviato' and (${statoInValutazione()} or a.quando <= ${oggi}::date + ${PREAVVISO_GIORNI}::int))`;
}

/** Parole in qualsiasi ordine su indirizzo, codice, link e nome del contatto; oppure il codice breve. */
function condizioneRicerca(testo: string | undefined): Frammento | null {
  if (!testo) return null;
  const { termini, codice } = preparaRicerca(testo);
  if (termini.length === 0 && !codice) return null;
  const testoRiga = sql`(b.testo_ricerca || ' ' || public.normalizza(coalesce(k.nome, '') || ' ' || coalesce(k.azienda, '')))`;
  const perParole = termini.length > 0 ? sql.unisci(termini.map((t) => sql`${testoRiga} like ${modelloLike(t)}`), " and ") : null;
  const perCodice = codice ? sql`b.codice = ${codice}` : null;
  if (perParole && perCodice) return sql`(${perCodice} or (${perParole}))`;
  return perCodice ?? perParole;
}

function condizioniPipeline(filtri: FiltriPipeline, oggi: string): Frammento {
  const condizioni: Frammento[] = [filtri.stato ? sql`a.stato = ${filtri.stato}` : sql`a.stato <> 'archiviato'`];
  if (filtri.struttura) condizioni.push(sql`a.struttura = ${filtri.struttura}`);
  if (filtri.categoria) condizioni.push(sql`a.categoria = ${filtri.categoria}`);
  if (filtri.occupazione) condizioni.push(sql`b.occupazione = ${filtri.occupazione}`);
  if (filtri.comune) condizioni.push(sql`b.comune = ${filtri.comune}`);
  if (filtri.zona) condizioni.push(sql`b.zona = ${filtri.zona}`);
  if (filtri.soloEvidenza) condizioni.push(inEvidenza(oggi));
  const ricerca = condizioneRicerca(filtri.testo);
  if (ricerca) condizioni.push(ricerca);
  return sql.unisci(condizioni, " and ");
}

function ordinePipeline({ chiave, verso }: RichiestaPipeline["ordine"]): Frammento {
  const direzione = sql.direzione(verso);
  if (chiave === "prezzo") return sql`a.prezzo_richiesto ${direzione} nulls last, b.codice`;
  if (chiave === "aggiornato") return sql`greatest(a.aggiornato_il, b.aggiornato_il) ${direzione}, b.codice`;
  // Quando: le prossime mosse più vicine in cima, quelle senza data in fondo.
  return sql`a.quando ${direzione} nulls last, a.aggiornato_il desc, b.codice`;
}

type RigaPipelineDb = {
  annuncio_id: string;
  bene_id: string;
  codice: string;
  nome: string;
  comune: string;
  zona: string | null;
  link: string | null;
  mq: number | null;
  prezzo: number | null;
  offerta_max: number | null;
  prezzo_limite: number | null;
  fonte_max: string | null;
  struttura: Struttura;
  stato: StatoAnnuncio;
  motivo: Motivo | null;
  prossima_mossa: string | null;
  quando: string | null;
  note_mie: string | null;
  occupazione: Occupazione | null;
  categoria: Categoria | null;
  contatto_id: string | null;
  contatto_nome: string | null;
  contatto_azienda: string | null;
  contatto_telefono: string | null;
  nota_ai: string | null;
  nota_ai_il: string | null;
  note_ai: number;
  aggiornato_il: string;
  archiviato_il: string | null;
  stato_prima: StatoVivo | null;
};

function contattoDa(r: { contatto_id: string | null; contatto_nome: string | null; contatto_azienda: string | null; contatto_telefono: string | null }): ContattoBreve | null {
  if (!r.contatto_id || !r.contatto_nome) return null;
  return { id: r.contatto_id, nome: r.contatto_nome, azienda: r.contatto_azienda, telefono: r.contatto_telefono };
}

function rigaPipelineDa(r: RigaPipelineDb): RigaPipeline {
  return {
    annuncioId: r.annuncio_id,
    beneId: r.bene_id,
    codice: r.codice,
    nome: r.nome,
    comune: r.comune,
    zona: r.zona,
    link: r.link,
    mq: r.mq,
    prezzo: r.prezzo,
    offertaMax: r.offerta_max,
    prezzoLimite: r.prezzo_limite,
    fonteMax: r.fonte_max,
    struttura: r.struttura,
    stato: r.stato,
    motivo: r.motivo,
    prossimaMossa: r.prossima_mossa,
    quando: r.quando,
    noteMie: r.note_mie,
    notaAi: r.nota_ai && r.nota_ai_il ? { testo: r.nota_ai, quando: r.nota_ai_il, quante: r.note_ai } : null,
    occupazione: r.occupazione,
    categoria: r.categoria,
    contatto: contattoDa(r),
    aggiornatoIl: r.aggiornato_il,
    archiviatoIl: r.archiviato_il,
    statoPrima: r.stato_prima,
  };
}

const DA_ANNUNCI = sql`
  from public.annunci a
  join public.beni b on b.id = a.bene_id
  left join public.contatti k on k.id = a.contatto_id
`;

/** Una pagina della Pipeline con il totale delle righe che rispettano i filtri. */
export async function elencoPipeline(utente: Utente, richiesta: RichiestaPipeline): Promise<{ righe: RigaPipeline[]; totale: number }> {
  const { filtri, ordine, oggi } = richiesta;
  const perPagina = Math.min(Math.max(Math.trunc(richiesta.perPagina), 1), 200);
  const pagina = Math.max(Math.trunc(richiesta.pagina), 1);
  const dove = condizioniPipeline(filtri, oggi);
  return comeUtente(utente, async (tx) => {
    const conteggio = await tx.una<{ totale: number }>(sql`select count(*)::int as totale ${DA_ANNUNCI} where ${dove}`);
    const righe = await tx.righe<RigaPipelineDb>(sql`
      select a.id as annuncio_id, b.id as bene_id, b.codice, b.nome, b.comune, b.zona, b.link,
        b.mq_commerciali::float8 as mq, a.prezzo_richiesto::float8 as prezzo,
        b.offerta_max::float8 as offerta_max, b.prezzo_limite::float8 as prezzo_limite, b.fonte_max,
        a.struttura, a.stato, a.motivo, a.prossima_mossa, a.quando::text as quando,
        b.note_mie, b.occupazione, a.categoria,
        k.id as contatto_id, k.nome as contatto_nome, k.azienda as contatto_azienda, k.telefono as contatto_telefono,
        n.testo as nota_ai, n.creato_il::text as nota_ai_il, coalesce(n.quante, 0)::int as note_ai,
        greatest(a.aggiornato_il, b.aggiornato_il)::text as aggiornato_il,
        a.archiviato_il::text as archiviato_il, a.stato_prima
      ${DA_ANNUNCI}
      left join lateral (
        select x.testo, x.creato_il, count(*) over () as quante
        from public.note_ai x
        where x.bene_id = b.id
        order by x.creato_il desc, x.id desc
        limit 1
      ) n on true
      where ${dove}
      order by ${ordinePipeline(ordine)}
      limit ${perPagina} offset ${(pagina - 1) * perPagina}
    `);
    return { righe: righe.map(rigaPipelineDa), totale: conteggio?.totale ?? 0 };
  });
}

/** I numeri in testa alla Pipeline. */
export async function riepilogoPipeline(utente: Utente, oggi: string): Promise<RiepilogoPipeline> {
  const riga = await comeUtente(utente, (tx) =>
    tx.una<{
      in_pipeline: number;
      da_chiamare: number;
      in_valutazione: number;
      scaduti: number;
      entro_settimana: number;
      in_evidenza: number;
      archiviati: number;
    }>(sql`
      select
        count(*) filter (where a.stato <> 'archiviato')::int as in_pipeline,
        count(*) filter (where a.stato = 'da_chiamare')::int as da_chiamare,
        count(*) filter (where ${statoInValutazione()})::int as in_valutazione,
        count(*) filter (where a.stato <> 'archiviato' and a.quando < ${oggi}::date)::int as scaduti,
        count(*) filter (where a.stato <> 'archiviato'
          and a.quando between ${oggi}::date and ${oggi}::date + ${PREAVVISO_GIORNI}::int)::int as entro_settimana,
        count(*) filter (where ${inEvidenza(oggi)})::int as in_evidenza,
        count(*) filter (where a.stato = 'archiviato')::int as archiviati
      from public.annunci a
    `),
  );
  return {
    inPipeline: riga?.in_pipeline ?? 0,
    daChiamare: riga?.da_chiamare ?? 0,
    inValutazione: riga?.in_valutazione ?? 0,
    scaduti: riga?.scaduti ?? 0,
    entroSettimana: riga?.entro_settimana ?? 0,
    inEvidenza: riga?.in_evidenza ?? 0,
    archiviati: riga?.archiviati ?? 0,
  };
}

const confronto = new Intl.Collator("it", { sensitivity: "base", numeric: true });

/** Comuni e zone degli immobili con un annuncio, per i filtri. */
export async function opzioniPipeline(utente: Utente): Promise<{ comuni: string[]; zone: string[] }> {
  const righe = await comeUtente(utente, (tx) =>
    tx.righe<{ comune: string; zona: string | null }>(sql`
      select distinct b.comune, b.zona from public.annunci a join public.beni b on b.id = a.bene_id
    `),
  );
  const comuni = [...new Set(righe.map((r) => r.comune))].sort(confronto.compare);
  const zone = [...new Set(righe.flatMap((r) => (r.zona ? [r.zona] : [])))].sort(confronto.compare);
  return { comuni, zone };
}

/**
 * Gli immobili «Da chiamare», raggruppati per contatto: chi ha più immobili da chiamare viene
 * prima (una telefonata li copre tutti). Gli annunci senza contatto stanno in fondo.
 */
export async function chiamate(utente: Utente): Promise<GruppoChiamate[]> {
  const righe = await comeUtente(utente, (tx) =>
    tx.righe<{
      annuncio_id: string;
      bene_id: string;
      codice: string;
      nome: string;
      link: string | null;
      mq: number | null;
      prezzo: number | null;
      offerta_max: number | null;
      prezzo_limite: number | null;
      prossima_mossa: string | null;
      quando: string | null;
      categoria: Categoria | null;
      contatto_id: string | null;
      contatto_nome: string | null;
      contatto_azienda: string | null;
      contatto_telefono: string | null;
      contatto_email: string | null;
    }>(sql`
      select a.id as annuncio_id, b.id as bene_id, b.codice, b.nome, b.link, b.mq_commerciali::float8 as mq,
        a.prezzo_richiesto::float8 as prezzo, b.offerta_max::float8 as offerta_max, b.prezzo_limite::float8 as prezzo_limite,
        a.prossima_mossa, a.quando::text as quando, a.categoria,
        k.id as contatto_id, k.nome as contatto_nome, k.azienda as contatto_azienda,
        k.telefono as contatto_telefono, k.email as contatto_email
      ${DA_ANNUNCI}
      where a.stato = 'da_chiamare'
      order by a.quando asc nulls last, b.codice
    `),
  );
  const gruppi = new Map<string, GruppoChiamate>();
  for (const r of righe) {
    const chiave = r.contatto_id && r.contatto_nome ? r.contatto_id : "";
    let gruppo = gruppi.get(chiave);
    if (!gruppo) {
      const contatto = contattoDa(r);
      gruppo = { contatto: contatto ? { ...contatto, email: r.contatto_email } : null, immobili: [] };
      gruppi.set(chiave, gruppo);
    }
    gruppo.immobili.push({
      annuncioId: r.annuncio_id,
      beneId: r.bene_id,
      codice: r.codice,
      nome: r.nome,
      link: r.link,
      mq: r.mq,
      prezzo: r.prezzo,
      offertaMax: r.offerta_max,
      prezzoLimite: r.prezzo_limite,
      prossimaMossa: r.prossima_mossa,
      quando: r.quando,
      categoria: r.categoria,
    });
  }
  return [...gruppi.values()].sort((x, y) => {
    if (!x.contatto !== !y.contatto) return x.contatto ? -1 : 1;
    if (x.immobili.length !== y.immobili.length) return y.immobili.length - x.immobili.length;
    return confronto.compare(x.contatto?.nome ?? "", y.contatto?.nome ?? "");
  });
}

/** L'Archivio: gli annunci archiviati, dal più recente, con motivo e fin dove eravamo arrivati. */
export async function elencoArchivio(
  utente: Utente,
  richiesta: { filtri: FiltriArchivio; pagina: number; perPagina: number },
): Promise<{ righe: RigaArchivio[]; totale: number }> {
  const perPagina = Math.min(Math.max(Math.trunc(richiesta.perPagina), 1), 200);
  const pagina = Math.max(Math.trunc(richiesta.pagina), 1);
  const condizioni: Frammento[] = [sql`a.stato = 'archiviato'`];
  if (richiesta.filtri.motivo) condizioni.push(sql`a.motivo = ${richiesta.filtri.motivo}`);
  const ricerca = condizioneRicerca(richiesta.filtri.testo);
  if (ricerca) condizioni.push(ricerca);
  const dove = sql.unisci(condizioni, " and ");
  return comeUtente(utente, async (tx) => {
    const conteggio = await tx.una<{ totale: number }>(sql`select count(*)::int as totale ${DA_ANNUNCI} where ${dove}`);
    const righe = await tx.righe<{
      annuncio_id: string;
      bene_id: string;
      codice: string;
      nome: string;
      link: string | null;
      prezzo: number | null;
      motivo: Motivo | null;
      archiviato_il: string | null;
      stato_prima: StatoVivo | null;
      prossima_mossa: string | null;
      categoria: Categoria | null;
      contatto_id: string | null;
      contatto_nome: string | null;
    }>(sql`
      select a.id as annuncio_id, b.id as bene_id, b.codice, b.nome, b.link, a.prezzo_richiesto::float8 as prezzo,
        a.motivo, a.archiviato_il::text as archiviato_il, a.stato_prima, a.prossima_mossa, a.categoria,
        k.id as contatto_id, k.nome as contatto_nome
      ${DA_ANNUNCI}
      where ${dove}
      order by a.archiviato_il desc nulls last, b.codice
      limit ${perPagina} offset ${(pagina - 1) * perPagina}
    `);
    return {
      totale: conteggio?.totale ?? 0,
      righe: righe.map((r) => ({
        annuncioId: r.annuncio_id,
        beneId: r.bene_id,
        codice: r.codice,
        nome: r.nome,
        link: r.link,
        prezzo: r.prezzo,
        motivo: r.motivo,
        archiviatoIl: r.archiviato_il,
        statoPrima: r.stato_prima,
        prossimaMossa: r.prossima_mossa,
        categoria: r.categoria,
        contatto: r.contatto_id && r.contatto_nome ? { id: r.contatto_id, nome: r.contatto_nome } : null,
      })),
    };
  });
}

/** Quanti immobili ci sono in Archivio per ogni motivo, dal più frequente: dice perché si lascia. */
export async function motiviArchivio(utente: Utente): Promise<{ motivo: Motivo; quanti: number }[]> {
  return comeUtente(utente, (tx) =>
    tx.righe<{ motivo: Motivo; quanti: number }>(sql`
      select a.motivo, count(*)::int as quanti
      from public.annunci a
      where a.stato = 'archiviato' and a.motivo is not null
      group by a.motivo
      order by quanti desc, a.motivo
    `),
  );
}

/**
 * Le persone da proporre come contatto di un annuncio: agenti e venditori della rubrica, più
 * il contatto già scelto (che può avere un'altra categoria).
 */
export async function contattiPerAnnuncio(utente: Utente, incluso?: string | null): Promise<ContattoBreve[]> {
  // I collaboratori vedono le persone dei loro cantieri, ma la Pipeline non è affar loro.
  if (!eInterno(utente.ruolo)) return [];
  return comeUtente(utente, (tx) =>
    tx.righe<ContattoBreve>(sql`
      select id, nome, azienda, telefono from public.contatti
      where anonimizzato_il is null
        and ((not archiviato and categorie && array['agente', 'venditore']::text[]) or id = ${incluso ?? null})
      order by nome
      limit 500
    `),
  );
}

type BeneDellAnnuncio = {
  id: string;
  codice: string;
  nome: string;
  link: string | null;
  canale: string;
  e_lotto: boolean;
  operazione_id: string | null;
};

/** Il bene di un annuncio, con quello che decide se può entrare in Pipeline: lotto, operazione, canale. */
function beneDellAnnuncio(tx: Transazione, beneId: string): Promise<BeneDellAnnuncio | null> {
  return tx.una<BeneDellAnnuncio>(sql`
    select b.id, b.codice, b.nome, b.link, b.canale,
      exists (select 1 from public.lotti l where l.bene_id = b.id) as e_lotto,
      (select o.id from public.operazioni o where o.bene_id = b.id) as operazione_id
    from public.beni b where b.id = ${beneId}
  `);
}

function esclusioneDi(bene: BeneDellAnnuncio): Esclusione | null {
  return esclusioneDallaPipeline({ lotto: bene.e_lotto, operazione: bene.operazione_id !== null, canale: bene.canale });
}

/** L'annuncio di un immobile come serve al modulo di modifica; null se l'immobile non si vede. */
export async function annuncioDaModificare(utente: Utente, beneId: string): Promise<AnnuncioDaModificare | null> {
  // Un collaboratore legge l'immobile del suo cantiere, ma la Pipeline è solo degli interni.
  if (!eInterno(utente.ruolo)) return null;
  return comeUtente(utente, async (tx) => {
    const bene = await beneDellAnnuncio(tx, beneId);
    if (!bene) return null;
    const a = await tx.una<{
      contatto_id: string | null;
      prezzo: number | null;
      struttura: Struttura;
      stato: StatoAnnuncio;
      motivo: Motivo | null;
      categoria: Categoria | null;
      prossima_mossa: string | null;
      quando: string | null;
      fonte: string | null;
    }>(sql`
      select contatto_id, prezzo_richiesto::float8 as prezzo, struttura, stato, motivo, categoria, prossima_mossa,
        quando::text as quando, fonte
      from public.annunci where bene_id = ${beneId}
    `);
    return {
      beneId: bene.id,
      codice: bene.codice,
      nome: bene.nome,
      link: bene.link,
      esclusione: esclusioneDi(bene),
      operazioneId: bene.operazione_id,
      annuncio: a
        ? {
            contattoId: a.contatto_id,
            prezzoRichiesto: a.prezzo,
            struttura: a.struttura,
            stato: a.stato,
            motivo: a.motivo,
            categoria: a.categoria,
            prossimaMossa: a.prossima_mossa,
            quando: a.quando,
            fonte: a.fonte,
          }
        : null,
    };
  });
}

// ---------------------------------------------------------------------------------------------
// Scrittura

/**
 * Un doppione per link o per indirizzo: la stessa regola dello strumento MCP aggiungi_annuncio
 * (mcp/strumenti.ts). L'indirizzo si confronta come nome leggibile, composto da public.nome_bene,
 * quindi «Via Roma 1» a Cagliari è lo stesso immobile comunque lo si scriva negli spazi.
 */
async function cercaDoppione(
  tx: Transazione,
  d: { link: string | null; comune: string; via?: string; civico?: string; interno?: string; zona?: string },
): Promise<Doppione | null> {
  const riga = await tx.una<{ id: string; codice: string; nome: string; per: "link" | "indirizzo"; stato: StatoAnnuncio | null }>(sql`
    select id, codice, nome, case when link = ${d.link} then 'link' else 'indirizzo' end as per,
      (select a.stato from public.annunci a where a.bene_id = beni.id) as stato
    from public.beni
    where link = ${d.link}
      or nome = public.nome_bene(${d.comune}, ${d.via ?? null}, ${d.civico ?? null}, ${d.interno ?? null}, ${d.zona ?? null})
    order by (link = ${d.link}) desc nulls last
    limit 1
  `);
  return riga ? { beneId: riga.id, codice: riga.codice, nome: riga.nome, per: riga.per, stato: riga.stato } : null;
}

const RANGHI = { 1: "email", 2: "telefono", 3: "nome" } as const;

/** Le sole cifre (e il +) di un telefono, per confrontare «+39 000 111» e «+39000111». */
const cifreTelefono = sql`regexp_replace(coalesce(telefono, ''), '[^0-9+]', '', 'g')`;

/**
 * Il contatto scritto nel modulo: una persona già in rubrica oppure una nuova. Come lo strumento
 * MCP aggiungi_annuncio si cerca per email, telefono o nome, ma con un ordine preciso (prima
 * l'email, poi il telefono, poi il nome) e con una cautela: lo stesso nome con un telefono o
 * un'email diversi è un'altra persona (due filiali della stessa agenzia), non la stessa. Al
 * contatto trovato si aggiungono i recapiti scritti che gli mancavano; quelli che non coincidono
 * non si toccano e il messaggio dopo il salvataggio lo dice (notaContatto).
 */
async function trovaOCreaContatto(tx: Transazione, dati: NuovoContatto): Promise<ContattoUsato> {
  const telefonoScritto = dati.telefono?.trim() || null;
  const telefono = telefonoScritto?.replace(/[^\d+]/g, "") || null;
  const email = dati.email?.trim().toLowerCase() || null;
  const trovato = await tx.una<{ id: string; nome: string; telefono: string | null; email: string | null; rango: 1 | 2 | 3 }>(sql`
    select id, nome, telefono, email, rango from (
      select id, nome, telefono, email, archiviato, creato_il,
        case
          when ${email}::text is not null and email = ${email} then 1
          when ${telefono}::text is not null and ${cifreTelefono} = ${telefono} then 2
          when public.normalizza(nome) = public.normalizza(${dati.nome})
            and (${telefono}::text is null or ${cifreTelefono} = '')
            and (${email}::text is null or email is null) then 3
        end as rango
      from public.contatti
      where anonimizzato_il is null
    ) c
    where rango is not null
    order by rango, archiviato, creato_il, id
    limit 1
  `);

  if (!trovato) {
    const nuovo = await tx.una<{ id: string }>(sql`
      insert into public.contatti (tipo, nome, categorie, telefono, email)
      values ('persona', ${dati.nome}, array[${dati.privato ? "venditore" : "agente"}]::text[], ${telefonoScritto}, ${email})
      returning id
    `);
    if (!nuovo) throw new ErroreDati("sconosciuto");
    return { id: nuovo.id, nome: dati.nome, trovatoPer: null, aggiunti: [], nonSalvati: [] };
  }

  const trovatoPer = RANGHI[trovato.rango];
  const aggiunti: Recapito[] = [];
  const nonSalvati: Recapito[] = [];
  if (telefono && telefonoScritto) {
    if (!trovato.telefono?.trim()) {
      // Trovato per email: il numero scritto può essere già di un'altra persona della rubrica.
      // Negli altri casi no: avrebbe vinto quella persona, che si cerca prima del nome.
      const altrui =
        trovatoPer === "email" &&
        (await tx.una(sql`select 1 from public.contatti where anonimizzato_il is null and id <> ${trovato.id} and ${cifreTelefono} = ${telefono} limit 1`));
      (altrui ? nonSalvati : aggiunti).push("telefono");
    } else if (trovato.telefono.replace(/[^\d+]/g, "") !== telefono) {
      nonSalvati.push("telefono");
    }
  }
  if (email) {
    // Un'email scritta che fosse di un'altra persona avrebbe vinto: si cerca per prima.
    if (!trovato.email) aggiunti.push("email");
    else if (trovato.email !== email) nonSalvati.push("email");
  }
  if (aggiunti.length > 0) {
    await tx.esegui(sql`
      update public.contatti set
        telefono = case when ${aggiunti.includes("telefono")}::boolean then ${telefonoScritto}::text else telefono end,
        email = case when ${aggiunti.includes("email")}::boolean then ${email}::text else email end
      where id = ${trovato.id}
    `);
  }
  return { id: trovato.id, nome: trovato.nome, trovatoPer, aggiunti, nonSalvati };
}

function linkNormalizzato(link: string | undefined): string | null {
  if (!link) return null;
  const pulito = normalizzaLink(link);
  if (!pulito) throw new ErroreDati("vincolo", "Il link dell'annuncio non è un indirizzo web valido.");
  return pulito;
}

/**
 * Aggiunge un immobile del mercato libero alla Pipeline. Se esiste già (stesso link o stesso
 * indirizzo) non crea niente e restituisce il doppione, per mandare chi scrive alla sua scheda.
 */
export async function creaAnnuncio(utente: Utente, d: NuovoAnnuncio): Promise<EsitoNuovoAnnuncio> {
  // Le Note mie le scrive solo l'amministratore: il database lo controlla comunque (trigger).
  if (d.noteMie && !utente.eAdmin) throw new ErroreDati("permesso", "Le Note mie le scrive solo l'amministratore.");
  if (d.contattoId && d.nuovoContatto) throw new ErroreDati("regola", "Scegli un contatto della rubrica oppure scrivine uno nuovo, non tutti e due.");
  const link = linkNormalizzato(d.link);
  return comeUtente(utente, async (tx): Promise<EsitoNuovoAnnuncio> => {
    const doppione = await cercaDoppione(tx, { ...d, link });
    if (doppione) return { creato: false, doppione };
    const bene = await tx.una<{ id: string; codice: string; nome: string }>(sql`
      insert into public.beni (canale, comune, via, civico, interno, zona, tipologia, mq_commerciali, occupazione, link, note_mie)
      values ('mercato', ${d.comune}, ${d.via ?? null}, ${d.civico ?? null}, ${d.interno ?? null}, ${d.zona ?? null},
        ${d.tipologia ?? null}, ${d.mq ?? null}, ${d.occupazione ?? null}, ${link}, ${d.noteMie ?? null})
      returning id, codice, nome
    `);
    if (!bene) throw new ErroreDati("sconosciuto");
    const contatto = d.nuovoContatto ? await trovaOCreaContatto(tx, d.nuovoContatto) : null;
    const contattoId = d.contattoId ?? contatto?.id ?? null;
    await tx.esegui(sql`
      insert into public.annunci (bene_id, contatto_id, prezzo_richiesto, struttura, stato, prossima_mossa, quando, categoria, fonte)
      values (${bene.id}, ${contattoId}, ${d.prezzoRichiesto ?? null}, ${d.struttura}, ${d.stato},
        ${d.prossimaMossa ?? null}, ${d.quando ?? null}, ${d.categoria ?? null}, ${d.fonte ?? null})
    `);
    return { creato: true, beneId: bene.id, codice: bene.codice, nome: bene.nome, contatto };
  });
}

type AnnuncioAttuale = {
  id: string;
  stato: StatoAnnuncio;
  codice: string;
  nome: string;
};

async function annuncioDi(tx: Transazione, beneId: string): Promise<AnnuncioAttuale> {
  const attuale = await tx.una<AnnuncioAttuale>(sql`
    select a.id, a.stato, b.codice, b.nome from public.annunci a join public.beni b on b.id = a.bene_id where a.bene_id = ${beneId}
  `);
  if (!attuale) throw new ErroreDati("non_trovato", "Annuncio non trovato: forse è stato tolto o non hai il permesso di vederlo.");
  return attuale;
}

export interface EsitoComando {
  codice: string;
  nome: string;
  stato: StatoAnnuncio;
  prima: StatoAnnuncio;
}

/** Cambio rapido di stato dalla riga della Pipeline. Per archiviare serve il motivo: archiviaAnnuncio. */
export async function cambiaStato(utente: Utente, beneId: string, stato: StatoVivo): Promise<EsitoComando> {
  return comeUtente(utente, async (tx) => {
    const attuale = await annuncioDi(tx, beneId);
    // Da un archiviato il trigger toglie motivo e data d'archivio: torna in Pipeline in quello stato.
    await tx.esegui(sql`update public.annunci set stato = ${stato}, motivo = null where id = ${attuale.id}`);
    return { codice: attuale.codice, nome: attuale.nome, stato, prima: attuale.stato };
  });
}

/** Archivia con il motivo: l'immobile va nell'Archivio con la data e lo stato a cui eravamo arrivati. */
export async function archiviaAnnuncio(utente: Utente, beneId: string, motivo: Motivo): Promise<EsitoComando> {
  return comeUtente(utente, async (tx) => {
    const attuale = await annuncioDi(tx, beneId);
    if (attuale.stato === "archiviato") throw new ErroreDati("regola", `${attuale.codice} è già nell'Archivio.`);
    await tx.esegui(sql`update public.annunci set stato = 'archiviato', motivo = ${motivo} where id = ${attuale.id}`);
    return { codice: attuale.codice, nome: attuale.nome, stato: "archiviato", prima: attuale.stato };
  });
}

/** Dall'Archivio alla Pipeline, nello stato in cui era quando è stato archiviato (o «Da chiamare»). */
export async function rimettiInPipeline(utente: Utente, beneId: string): Promise<EsitoComando> {
  return comeUtente(utente, async (tx) => {
    const attuale = await annuncioDi(tx, beneId);
    if (attuale.stato !== "archiviato") throw new ErroreDati("regola", `${attuale.codice} è già in Pipeline.`);
    const riga = await tx.una<{ stato: StatoVivo }>(sql`
      update public.annunci set stato = coalesce(stato_prima, 'da_chiamare') where id = ${attuale.id} returning stato
    `);
    return { codice: attuale.codice, nome: attuale.nome, stato: riga?.stato ?? "da_chiamare", prima: "archiviato" };
  });
}

/**
 * Salva i campi della Pipeline di un immobile (e il link dell'annuncio, che sta sul bene). Se
 * l'immobile non ha ancora un annuncio, lo mette in Pipeline, ma solo se non ha già un altro
 * flusso (lotto d'asta, operazione, cliente). I campi lasciati vuoti si svuotano.
 */
export async function salvaAnnuncio(
  utente: Utente,
  beneId: string,
  d: DatiAnnuncio,
): Promise<{ codice: string; nome: string; creato: boolean; contatto: ContattoUsato | null }> {
  // Un collaboratore legge l'immobile del suo cantiere, ma la Pipeline è solo degli interni.
  if (!eInterno(utente.ruolo)) throw new ErroreDati("permesso", "La Pipeline la gestiscono l'amministratore e i soci.");
  if (d.contattoId && d.nuovoContatto) throw new ErroreDati("regola", "Scegli un contatto della rubrica oppure scrivine uno nuovo, non tutti e due.");
  const link = linkNormalizzato(d.link);
  return comeUtente(utente, async (tx) => {
    const bene = await beneDellAnnuncio(tx, beneId);
    if (!bene) throw new ErroreDati("non_trovato", "Immobile non trovato.");
    const attuale = await tx.una<{ id: string; stato: StatoAnnuncio }>(sql`select id, stato from public.annunci where bene_id = ${beneId}`);
    // La scheda non offre «Metti in Pipeline» a questi immobili; la regola vale anche per chi
    // scrive a mano l'indirizzo della pagina. Un annuncio che c'è già si può sempre correggere.
    const esclusione = attuale ? null : esclusioneDi(bene);
    if (esclusione) {
      const { titolo, testo } = SPIEGAZIONI_ESCLUSIONE[esclusione];
      throw new ErroreDati("regola", `${bene.codice} ${titolo}. ${testo}`);
    }
    if (link) {
      const altro = await tx.una<{ codice: string }>(sql`select codice from public.beni where link = ${link} and id <> ${beneId}`);
      if (altro) throw new ErroreDati("doppione", `Questo link è già dell'immobile ${altro.codice}.`);
    }
    await tx.esegui(sql`update public.beni set link = ${link} where id = ${beneId} and link is distinct from ${link}`);

    const contatto = d.nuovoContatto ? await trovaOCreaContatto(tx, d.nuovoContatto) : null;
    const contattoId = d.contattoId ?? contatto?.id ?? null;
    if (!attuale) {
      await tx.esegui(sql`
        insert into public.annunci (bene_id, contatto_id, prezzo_richiesto, struttura, stato, prossima_mossa, quando, categoria, fonte)
        values (${beneId}, ${contattoId}, ${d.prezzoRichiesto ?? null}, ${d.struttura}, ${d.stato ?? "da_chiamare"},
          ${d.prossimaMossa ?? null}, ${d.quando ?? null}, ${d.categoria ?? null}, ${d.fonte ?? null})
      `);
    } else {
      const stato = attuale.stato !== "archiviato" && d.stato ? sql`, stato = ${d.stato}` : sql.vuoto;
      await tx.esegui(sql`
        update public.annunci set contatto_id = ${contattoId}, prezzo_richiesto = ${d.prezzoRichiesto ?? null},
          struttura = ${d.struttura}, prossima_mossa = ${d.prossimaMossa ?? null}, quando = ${d.quando ?? null},
          categoria = ${d.categoria ?? null}, fonte = ${d.fonte ?? null}${stato}
        where id = ${attuale.id}
      `);
    }
    return { codice: bene.codice, nome: bene.nome, creato: !attuale, contatto };
  });
}
