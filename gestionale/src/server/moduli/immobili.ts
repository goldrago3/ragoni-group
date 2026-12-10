// La scheda immobile: un bene con tutto ciò che lo riguarda (annuncio della Pipeline, lotto
// d'asta, operazione e cantieri, persone collegate, calcoli, check list documentale,
// sopralluoghi), più i comandi della scheda: dati dell'immobile, Note mie (solo
// l'amministratore), voci della check list. È una pagina interna: per chi non è amministratore
// o socio non si legge niente, e le policy del database lo confermano.
import "server-only";
import type { Categoria, Motivo, Occupazione, StatoAnnuncio, StatoVivo, Struttura } from "@/app/(interno)/mercato/valori";
import { VOCI_TIPICHE, SEZIONI, type Sezione, type StatoVoce, type Tipologia } from "@/app/(interno)/immobili/valori";
import { normalizzaLink } from "@/lib/link";
import { CON_RISERVATI, scriviMax, scriviNoteMie } from "../beni-riservati";
import { comeUtente, type Utente } from "../contesto";
import { ErroreDati, sql, type Transazione } from "../db";
import { eInterno } from "../ruoli";

// ---------------------------------------------------------------------------------------------
// Tipi

export interface Bene {
  id: string;
  codice: string;
  nome: string;
  canale: string;
  comune: string;
  via: string | null;
  civico: string | null;
  interno: string | null;
  zona: string | null;
  provincia: string | null;
  cap: string | null;
  tipologia: Tipologia | null;
  piano: string | null;
  mqCommerciali: number | null;
  mqNetti: number | null;
  mqBalconi: number | null;
  mqLordi: number | null;
  mqGiardino: number | null;
  unitaIniziali: number | null;
  foglio: string | null;
  particella: string | null;
  subalterno: string | null;
  categoriaCatastale: string | null;
  rendita: number | null;
  occupazione: Occupazione | null;
  link: string | null;
  offertaMax: number | null;
  prezzoLimite: number | null;
  fonteMax: string | null;
  maxAggiornatoIl: string | null;
  noteMie: string | null;
  creatoIl: string;
  aggiornatoIl: string;
}

export interface AnnuncioScheda {
  id: string;
  contatto: { id: string; nome: string; azienda: string | null; telefono: string | null; email: string | null } | null;
  prezzoRichiesto: number | null;
  struttura: Struttura;
  stato: StatoAnnuncio;
  motivo: Motivo | null;
  prossimaMossa: string | null;
  quando: string | null;
  categoria: Categoria | null;
  fonte: string | null;
  archiviatoIl: string | null;
  statoPrima: StatoVivo | null;
  creatoIl: string;
  aggiornatoIl: string;
}

export interface LottoScheda {
  id: string;
  tribunale: string | null;
  rge: string | null;
  numeroLotto: string | null;
  delegato: string | null;
  custode: string | null;
  esperimento: number;
  prezzoBase: number | null;
  offertaMinima: number | null;
  rilancioMinimo: number | null;
  cauzionePercentuale: number | null;
  termineOfferte: string | null;
  dataAsta: string | null;
  modalita: string | null;
  visitaEntro: string | null;
  visita: string | null;
  censimento: string;
  stato: string;
  prossimaMossa: string | null;
  quando: string | null;
  motivoScarto: string | null;
}

export interface Collegato {
  id: string;
  contattoId: string;
  nome: string;
  ruolo: string;
  telefono: string | null;
}

export interface CalcoloBreve {
  id: string;
  tipo: string;
  versione: number;
  titolo: string | null;
  esito: string | null;
  offertaMax: number | null;
  prezzoLimite: number | null;
  parametriEsempio: boolean;
  creatoIl: string;
  autore: string | null;
}

export interface VoceChecklist {
  id: string;
  sezione: Sezione;
  voce: string;
  stato: StatoVoce;
  /** AAAA-MM-GG */
  data: string | null;
  fornitore: string | null;
  /** Il nome della persona della rubrica che la fornisce, se è scelta da lì. */
  fornitoreNome: string | null;
  documentoId: string | null;
  documentoTitolo: string | null;
  note: string | null;
  posizione: number;
  aggiornatoIl: string;
}

export interface SopralluogoBreve {
  id: string;
  /** L'inizio. */
  quando: string;
  /** Iniziato dal telefono e non ancora concluso (0034): niente giudizio, niente fine. */
  inCorso: boolean;
  /** L'ora di fine dei conclusi, se c'è (quelli scritti a cose fatte non l'hanno). */
  fine: string | null;
  giudizio: string | null;
  note: string | null;
  autore: string | null;
  verifiche: number;
  /** Verifiche con esito «ko» o «da verificare». */
  daGuardare: number;
}

export interface SchedaImmobile {
  bene: Bene;
  annuncio: AnnuncioScheda | null;
  lotto: LottoScheda | null;
  operazione: { id: string; codice: string; stato: string } | null;
  cantieri: { id: string; codice: string; stato: string }[];
  collegati: Collegato[];
  calcoli: CalcoloBreve[];
  checklist: VoceChecklist[];
  sopralluoghi: SopralluogoBreve[];
}

// ---------------------------------------------------------------------------------------------
// Lettura

type BeneDb = {
  id: string;
  codice: string;
  nome: string;
  canale: string;
  comune: string;
  via: string | null;
  civico: string | null;
  interno: string | null;
  zona: string | null;
  provincia: string | null;
  cap: string | null;
  tipologia: Tipologia | null;
  piano: string | null;
  mq_commerciali: number | null;
  mq_netti: number | null;
  mq_balconi: number | null;
  mq_lordi: number | null;
  mq_giardino: number | null;
  unita_iniziali: number | null;
  foglio: string | null;
  particella: string | null;
  subalterno: string | null;
  categoria_catastale: string | null;
  rendita: number | null;
  occupazione: Occupazione | null;
  link: string | null;
  offerta_max: number | null;
  prezzo_limite: number | null;
  fonte_max: string | null;
  max_aggiornato_il: string | null;
  note_mie: string | null;
  creato_il: string;
  aggiornato_il: string;
};

async function beneDi(tx: Transazione, id: string): Promise<Bene | null> {
  const b = await tx.una<BeneDb>(sql`
    select b.id, b.codice, b.nome, b.canale, b.comune, b.via, b.civico, b.interno, b.zona, b.provincia, b.cap, b.tipologia, b.piano,
      b.mq_commerciali::float8 as mq_commerciali, b.mq_netti::float8 as mq_netti, b.mq_balconi::float8 as mq_balconi,
      b.mq_lordi::float8 as mq_lordi, b.mq_giardino::float8 as mq_giardino, b.unita_iniziali::int as unita_iniziali,
      b.foglio, b.particella, b.subalterno, b.categoria_catastale, b.rendita::float8 as rendita, b.occupazione, b.link,
      br.offerta_max::float8 as offerta_max, br.prezzo_limite::float8 as prezzo_limite, br.fonte_max,
      br.max_aggiornato_il::text as max_aggiornato_il, br.note_mie, b.creato_il::text as creato_il,
      greatest(b.aggiornato_il, br.aggiornato_il)::text as aggiornato_il
    from public.beni b ${CON_RISERVATI} where b.id = ${id}
  `);
  if (!b) return null;
  return {
    id: b.id,
    codice: b.codice,
    nome: b.nome,
    canale: b.canale,
    comune: b.comune,
    via: b.via,
    civico: b.civico,
    interno: b.interno,
    zona: b.zona,
    provincia: b.provincia,
    cap: b.cap,
    tipologia: b.tipologia,
    piano: b.piano,
    mqCommerciali: b.mq_commerciali,
    mqNetti: b.mq_netti,
    mqBalconi: b.mq_balconi,
    mqLordi: b.mq_lordi,
    mqGiardino: b.mq_giardino,
    unitaIniziali: b.unita_iniziali,
    foglio: b.foglio,
    particella: b.particella,
    subalterno: b.subalterno,
    categoriaCatastale: b.categoria_catastale,
    rendita: b.rendita,
    occupazione: b.occupazione,
    link: b.link,
    offertaMax: b.offerta_max,
    prezzoLimite: b.prezzo_limite,
    fonteMax: b.fonte_max,
    maxAggiornatoIl: b.max_aggiornato_il,
    noteMie: b.note_mie,
    creatoIl: b.creato_il,
    aggiornatoIl: b.aggiornato_il,
  };
}

async function annuncioScheda(tx: Transazione, beneId: string): Promise<AnnuncioScheda | null> {
  const a = await tx.una<{
    id: string;
    contatto_id: string | null;
    contatto_nome: string | null;
    contatto_azienda: string | null;
    contatto_telefono: string | null;
    contatto_email: string | null;
    prezzo: number | null;
    struttura: Struttura;
    stato: StatoAnnuncio;
    motivo: Motivo | null;
    prossima_mossa: string | null;
    quando: string | null;
    categoria: Categoria | null;
    fonte: string | null;
    archiviato_il: string | null;
    stato_prima: StatoVivo | null;
    creato_il: string;
    aggiornato_il: string;
  }>(sql`
    select a.id, k.id as contatto_id, k.nome as contatto_nome, k.azienda as contatto_azienda,
      k.telefono as contatto_telefono, k.email as contatto_email,
      a.prezzo_richiesto::float8 as prezzo, a.struttura, a.stato, a.motivo, a.prossima_mossa, a.quando::text as quando,
      a.categoria, a.fonte, a.archiviato_il::text as archiviato_il, a.stato_prima,
      a.creato_il::text as creato_il, a.aggiornato_il::text as aggiornato_il
    from public.annunci a
    left join public.contatti k on k.id = a.contatto_id
    where a.bene_id = ${beneId}
  `);
  if (!a) return null;
  return {
    id: a.id,
    contatto:
      a.contatto_id && a.contatto_nome
        ? { id: a.contatto_id, nome: a.contatto_nome, azienda: a.contatto_azienda, telefono: a.contatto_telefono, email: a.contatto_email }
        : null,
    prezzoRichiesto: a.prezzo,
    struttura: a.struttura,
    stato: a.stato,
    motivo: a.motivo,
    prossimaMossa: a.prossima_mossa,
    quando: a.quando,
    categoria: a.categoria,
    fonte: a.fonte,
    archiviatoIl: a.archiviato_il,
    statoPrima: a.stato_prima,
    creatoIl: a.creato_il,
    aggiornatoIl: a.aggiornato_il,
  };
}

async function lottoScheda(tx: Transazione, beneId: string): Promise<LottoScheda | null> {
  const l = await tx.una<{
    id: string;
    tribunale: string | null;
    rge: string | null;
    numero_lotto: string | null;
    delegato: string | null;
    custode: string | null;
    esperimento: number;
    prezzo_base: number | null;
    offerta_minima: number | null;
    rilancio_minimo: number | null;
    cauzione_percentuale: number | null;
    termine_offerte: string | null;
    data_asta: string | null;
    modalita: string | null;
    visita_entro: string | null;
    visita: string | null;
    censimento: string;
    stato: string;
    prossima_mossa: string | null;
    quando: string | null;
    motivo_scarto: string | null;
  }>(sql`
    select l.id, l.tribunale, l.rge, l.numero_lotto, d.nome as delegato, c.nome as custode, l.esperimento::int as esperimento,
      l.prezzo_base::float8 as prezzo_base, l.offerta_minima::float8 as offerta_minima,
      l.rilancio_minimo::float8 as rilancio_minimo, l.cauzione_percentuale::float8 as cauzione_percentuale,
      l.termine_offerte::text as termine_offerte, l.data_asta::text as data_asta, l.modalita,
      l.visita_entro::text as visita_entro, l.visita::text as visita, l.censimento, l.stato, l.prossima_mossa,
      l.quando::text as quando, l.motivo_scarto
    from public.lotti l
    left join public.contatti d on d.id = l.delegato_id
    left join public.contatti c on c.id = l.custode_id
    where l.bene_id = ${beneId}
  `);
  if (!l) return null;
  return {
    id: l.id,
    tribunale: l.tribunale,
    rge: l.rge,
    numeroLotto: l.numero_lotto,
    delegato: l.delegato,
    custode: l.custode,
    esperimento: l.esperimento,
    prezzoBase: l.prezzo_base,
    offertaMinima: l.offerta_minima,
    rilancioMinimo: l.rilancio_minimo,
    // Nel database è in punti percentuali (10 = 10%): alla pagina va come frazione.
    cauzionePercentuale: l.cauzione_percentuale === null ? null : l.cauzione_percentuale / 100,
    termineOfferte: l.termine_offerte,
    dataAsta: l.data_asta,
    modalita: l.modalita,
    visitaEntro: l.visita_entro,
    visita: l.visita,
    censimento: l.censimento,
    stato: l.stato,
    prossimaMossa: l.prossima_mossa,
    quando: l.quando,
    motivoScarto: l.motivo_scarto,
  };
}

async function checklistDi(tx: Transazione, beneId: string): Promise<VoceChecklist[]> {
  const righe = await tx.righe<{
    id: string;
    sezione: Sezione;
    voce: string;
    stato: StatoVoce;
    data: string | null;
    fornitore: string | null;
    fornitore_nome: string | null;
    documento_id: string | null;
    documento_titolo: string | null;
    note: string | null;
    posizione: number;
    aggiornato_il: string;
  }>(sql`
    select v.id, v.sezione, v.voce, v.stato, v.data::text as data, v.fornitore, k.nome as fornitore_nome,
      v.documento_id, d.titolo as documento_titolo, v.note, v.posizione::int as posizione, v.aggiornato_il::text as aggiornato_il
    from public.checklist_voci v
    left join public.contatti k on k.id = v.fornitore_id
    left join public.documenti d on d.id = v.documento_id
    where v.bene_id = ${beneId}
    order by array_position(${[...SEZIONI]}::text[], v.sezione),
      v.posizione, v.voce
  `);
  return righe.map((r) => ({
    id: r.id,
    sezione: r.sezione,
    voce: r.voce,
    stato: r.stato,
    data: r.data,
    fornitore: r.fornitore,
    fornitoreNome: r.fornitore_nome,
    documentoId: r.documento_id,
    documentoTitolo: r.documento_titolo,
    note: r.note,
    posizione: r.posizione,
    aggiornatoIl: r.aggiornato_il,
  }));
}

/**
 * Tutto ciò che serve alla scheda immobile, oppure null se l'immobile non c'è o chi chiede non
 * può vederlo. Solo per amministratore e soci: ai collaboratori l'immobile si mostra dal cantiere.
 */
export async function leggiImmobile(utente: Utente, id: string): Promise<SchedaImmobile | null> {
  if (!eInterno(utente.ruolo)) return null;
  return comeUtente(utente, async (tx) => {
    const bene = await beneDi(tx, id);
    if (!bene) return null;
    const annuncio = await annuncioScheda(tx, id);
    const lotto = await lottoScheda(tx, id);
    const operazione = await tx.una<{ id: string; codice: string; stato: string }>(sql`
      select id, codice, stato from public.operazioni where bene_id = ${id}
    `);
    const cantieri = await tx.righe<{ id: string; codice: string; stato: string }>(sql`
      select id, codice, stato from public.cantieri where bene_id = ${id} order by codice
    `);
    const collegati = await tx.righe<{ id: string; contatto_id: string; nome: string; ruolo: string; telefono: string | null }>(sql`
      select c.id, k.id as contatto_id, k.nome, c.ruolo, k.telefono
      from public.collegamenti c join public.contatti k on k.id = c.contatto_id
      where c.bene_id = ${id}
      order by c.creato_il
    `);
    const calcoli = await tx.righe<{
      id: string;
      tipo: string;
      versione: number;
      titolo: string | null;
      esito: string | null;
      offerta_max: number | null;
      prezzo_limite: number | null;
      parametri_esempio: boolean;
      creato_il: string;
      autore: string | null;
    }>(sql`
      select c.id, c.tipo, c.versione::int as versione, c.titolo, c.esito, c.offerta_max::float8 as offerta_max,
        c.prezzo_limite::float8 as prezzo_limite, c.parametri_esempio, c.creato_il::text as creato_il, p.nome as autore
      from public.calcoli c
      left join public.profili p on p.id = c.creato_da
      where c.bene_id = ${id}
      order by c.creato_il desc, c.versione desc
    `);
    const checklist = await checklistDi(tx, id);
    const sopralluoghi = await tx.righe<{
      id: string;
      quando: string;
      in_corso: boolean;
      fine: string | null;
      giudizio: string | null;
      note: string | null;
      autore: string | null;
      verifiche: number;
      da_guardare: number;
    }>(sql`
      select s.id, s.quando::text as quando, s.in_corso, s.fine::text as fine, s.giudizio, s.note, p.nome as autore,
        jsonb_array_length(s.verifiche)::int as verifiche,
        (select count(*) from jsonb_array_elements(s.verifiche) v where v ->> 'esito' in ('ko', 'da_verificare'))::int as da_guardare
      from public.sopralluoghi s
      left join public.profili p on p.id = s.autore_id
      where s.bene_id = ${id}
      order by s.quando desc
    `);
    return {
      bene,
      annuncio,
      lotto,
      operazione,
      cantieri,
      collegati: collegati.map((c) => ({ id: c.id, contattoId: c.contatto_id, nome: c.nome, ruolo: c.ruolo, telefono: c.telefono })),
      calcoli: calcoli.map((c) => ({
        id: c.id,
        tipo: c.tipo,
        versione: c.versione,
        titolo: c.titolo,
        esito: c.esito,
        offertaMax: c.offerta_max,
        prezzoLimite: c.prezzo_limite,
        parametriEsempio: c.parametri_esempio,
        creatoIl: c.creato_il,
        autore: c.autore,
      })),
      checklist,
      sopralluoghi: sopralluoghi.map((s) => ({
        id: s.id,
        quando: s.quando,
        inCorso: s.in_corso,
        fine: s.fine,
        giudizio: s.giudizio,
        note: s.note,
        autore: s.autore,
        verifiche: s.verifiche,
        daGuardare: s.da_guardare,
      })),
    };
  });
}

/** L'id di un immobile dal codice breve (ML-031), per aprire la scheda anche così. */
export async function idDaCodice(utente: Utente, codice: string): Promise<string | null> {
  if (!eInterno(utente.ruolo)) return null;
  const riga = await comeUtente(utente, (tx) => tx.una<{ id: string }>(sql`select id from public.beni where codice = ${codice}`));
  return riga?.id ?? null;
}

/** I soli dati dell'immobile, per i moduli «Dati dell'immobile» e «Note mie». */
export async function leggiBene(utente: Utente, id: string): Promise<Bene | null> {
  if (!eInterno(utente.ruolo)) return null;
  return comeUtente(utente, (tx) => beneDi(tx, id));
}

/** Codice e nome di un immobile, per le pagine piccole della scheda (archivia, voce). */
export async function beneBreve(utente: Utente, id: string): Promise<{ id: string; codice: string; nome: string } | null> {
  if (!eInterno(utente.ruolo)) return null;
  return comeUtente(utente, (tx) => tx.una<{ id: string; codice: string; nome: string }>(sql`select id, codice, nome from public.beni where id = ${id}`));
}

// ---------------------------------------------------------------------------------------------
// Dati dell'immobile e Note mie

export interface DatiImmobile {
  comune: string;
  via?: string;
  civico?: string;
  interno?: string;
  zona?: string;
  provincia?: string;
  cap?: string;
  tipologia?: Tipologia;
  piano?: string;
  mqCommerciali?: number;
  mqNetti?: number;
  mqBalconi?: number;
  mqLordi?: number;
  mqGiardino?: number;
  unitaIniziali?: number;
  foglio?: string;
  particella?: string;
  subalterno?: string;
  categoriaCatastale?: string;
  rendita?: number;
  occupazione?: Occupazione;
  link?: string;
  /** Offerta max e prezzo limite scritti a mano: di solito li scrive il calcolo. */
  offertaMax?: number;
  prezzoLimite?: number;
}

/**
 * Salva i dati dell'immobile. Prima controlla i doppioni (stesso indirizzo, stesso link) per dire
 * quale immobile c'è già; se offerta max o prezzo limite cambiano, diventano «scritti a mano».
 * I campi lasciati vuoti si svuotano: il modulo li manda tutti.
 */
export async function modificaImmobile(utente: Utente, id: string, d: DatiImmobile): Promise<{ codice: string; nome: string }> {
  if (d.offertaMax !== undefined && d.prezzoLimite !== undefined && d.prezzoLimite < d.offertaMax) {
    throw new ErroreDati("regola", "Il prezzo limite non può essere più basso dell'offerta max.");
  }
  const link = d.link ? normalizzaLink(d.link) : null;
  if (d.link && !link) throw new ErroreDati("vincolo", "Il link non è un indirizzo web valido.");
  return comeUtente(utente, async (tx) => {
    const attuale = await tx.una<{ offerta_max: number | null; prezzo_limite: number | null }>(sql`
      select br.offerta_max::float8 as offerta_max, br.prezzo_limite::float8 as prezzo_limite
      from public.beni b ${CON_RISERVATI} where b.id = ${id}
    `);
    if (!attuale) throw new ErroreDati("non_trovato", "Immobile non trovato: forse è stato tolto o non hai il permesso di vederlo.");
    const altro = await tx.una<{ codice: string; per: string }>(sql`
      select codice, case when link = ${link} then 'link' else 'indirizzo' end as per
      from public.beni
      where id <> ${id} and (link = ${link}
        or nome = public.nome_bene(${d.comune}, ${d.via ?? null}, ${d.civico ?? null}, ${d.interno ?? null}, ${d.zona ?? null}))
      limit 1
    `);
    if (altro) {
      throw new ErroreDati(
        "doppione",
        altro.per === "link" ? `Questo link è già dell'immobile ${altro.codice}.` : `C'è già un immobile a questo indirizzo: ${altro.codice}.`,
      );
    }
    const offertaMax = d.offertaMax ?? null;
    const prezzoLimite = d.prezzoLimite ?? null;
    const riga = await tx.una<{ codice: string; nome: string }>(sql`
      update public.beni set comune = ${d.comune}, via = ${d.via ?? null}, civico = ${d.civico ?? null},
        interno = ${d.interno ?? null}, zona = ${d.zona ?? null}, provincia = ${d.provincia ?? null}, cap = ${d.cap ?? null},
        tipologia = ${d.tipologia ?? null}, piano = ${d.piano ?? null}, mq_commerciali = ${d.mqCommerciali ?? null},
        mq_netti = ${d.mqNetti ?? null}, mq_balconi = ${d.mqBalconi ?? null}, mq_lordi = ${d.mqLordi ?? null},
        mq_giardino = ${d.mqGiardino ?? null}, unita_iniziali = ${d.unitaIniziali ?? null}, foglio = ${d.foglio ?? null},
        particella = ${d.particella ?? null}, subalterno = ${d.subalterno ?? null},
        categoria_catastale = ${d.categoriaCatastale ?? null}, rendita = ${d.rendita ?? null},
        occupazione = ${d.occupazione ?? null}, link = ${link}
      where id = ${id}
      returning codice, nome
    `);
    if (!riga) throw new ErroreDati("non_trovato", "Immobile non trovato.");
    // Offerta max e prezzo limite stanno nei dati riservati (migrazione 0030): cambiati qui, sono
    // «scritti a mano»; svuotati tutti e due, non hanno più fonte.
    if (offertaMax !== attuale.offerta_max || prezzoLimite !== attuale.prezzo_limite) {
      const fonte = offertaMax === null && prezzoLimite === null ? null : "manuale";
      await scriviMax(tx, id, { offertaMax, prezzoLimite, fonte });
    }
    return riga;
  });
}

/**
 * Le Note mie: le scrive solo l'amministratore, dal gestionale. Il controllo è anche nel database
 * (trigger proteggi_note_mie), che respinge soci, Claude e automazioni.
 */
export async function salvaNoteMie(utente: Utente, id: string, testo: string | undefined): Promise<{ codice: string }> {
  if (!utente.eAdmin) throw new ErroreDati("permesso", "Le Note mie le scrive solo l'amministratore.");
  return comeUtente(utente, async (tx) => {
    const riga = await tx.una<{ codice: string }>(sql`select codice from public.beni where id = ${id}`);
    if (!riga) throw new ErroreDati("non_trovato", "Immobile non trovato.");
    // Le Note mie stanno nei dati riservati del bene (migrazione 0030).
    await scriviNoteMie(tx, id, testo?.trim() || null);
    return riga;
  });
}

// ---------------------------------------------------------------------------------------------
// Check list documentale

export interface DatiVoce {
  voce: string;
  stato: StatoVoce;
  data?: string;
  fornitore?: string;
  documentoId?: string;
  note?: string;
}

function erroreVoceDoppia(errore: unknown, voce: string): never {
  if (errore instanceof ErroreDati && errore.codice === "doppione") {
    throw new ErroreDati("doppione", `La voce «${voce}» c'è già in questa sezione.`);
  }
  throw errore;
}

/** Il documento collegato a una voce dev'essere di quell'immobile: la chiave esterna non lo controlla. */
async function controllaDocumento(tx: Transazione, beneId: string, documentoId: string | undefined): Promise<void> {
  if (!documentoId) return;
  const documento = await tx.una<{ id: string }>(sql`
    select id from public.documenti where id = ${documentoId} and bene_id = ${beneId}
  `);
  if (!documento) throw new ErroreDati("vincolo", "Il documento scelto non è tra quelli di questo immobile.");
}

/** Una voce nuova in fondo alla sua sezione. */
export async function aggiungiVoce(utente: Utente, beneId: string, sezione: Sezione, d: DatiVoce): Promise<{ id: string }> {
  try {
    return await comeUtente(utente, async (tx) => {
      await controllaDocumento(tx, beneId, d.documentoId);
      const riga = await tx.una<{ id: string }>(sql`
        insert into public.checklist_voci (bene_id, sezione, voce, stato, data, fornitore, documento_id, note, posizione)
        select ${beneId}, ${sezione}, ${d.voce}, ${d.stato}, ${d.data ?? null}, ${d.fornitore ?? null},
          ${d.documentoId ?? null}, ${d.note ?? null},
          coalesce((select max(posizione) from public.checklist_voci where bene_id = ${beneId} and sezione = ${sezione}), 0) + 1
        returning id
      `);
      if (!riga) throw new ErroreDati("sconosciuto");
      return riga;
    });
  } catch (errore) {
    return erroreVoceDoppia(errore, d.voce);
  }
}

/**
 * Le voci tipiche di una sezione (o di tutte), in coda a quelle che ci sono. Quelle già presenti
 * restano come sono: il comando si può ripetere senza creare doppioni.
 */
export async function aggiungiVociTipiche(utente: Utente, beneId: string, sezione?: Sezione): Promise<{ aggiunte: number }> {
  const sezioni = sezione ? [sezione] : SEZIONI;
  return comeUtente(utente, async (tx) => {
    const bene = await tx.una<{ id: string }>(sql`select id from public.beni where id = ${beneId}`);
    if (!bene) throw new ErroreDati("non_trovato", "Immobile non trovato.");
    let aggiunte = 0;
    for (const s of sezioni) {
      const voci = VOCI_TIPICHE[s];
      const righe = sql.unisci(
        voci.map((voce, indice) => sql`(${beneId}::uuid, ${s}, ${voce}, ${indice + 1}::int)`),
        ", ",
      );
      aggiunte += await tx.esegui(sql`
        insert into public.checklist_voci (bene_id, sezione, voce, posizione)
        select n.bene_id, n.sezione, n.voce,
          coalesce((select max(posizione) from public.checklist_voci where bene_id = ${beneId} and sezione = ${s}), 0) + n.ordine
        from (values ${righe}) as n (bene_id, sezione, voce, ordine)
        on conflict (bene_id, sezione, voce) do nothing
      `);
    }
    return { aggiunte };
  });
}

/**
 * Cambio rapido di stato, anche dal telefono. La data della voce diventa quella di oggi (il
 * giorno in cui è stata chiesta, ricevuta, verificata): si corregge dal modulo della voce.
 */
export async function cambiaStatoVoce(utente: Utente, voceId: string, stato: StatoVoce, oggi: string): Promise<{ beneId: string; voce: string }> {
  return comeUtente(utente, async (tx) => {
    const riga = await tx.una<{ bene_id: string; voce: string }>(sql`
      update public.checklist_voci
      set stato = ${stato}, data = case when ${stato} = 'da_chiedere' then data else ${oggi}::date end
      where id = ${voceId}
      returning bene_id, voce
    `);
    if (!riga) throw new ErroreDati("non_trovato", "Voce non trovata: forse è stata tolta.");
    return { beneId: riga.bene_id, voce: riga.voce };
  });
}

export interface VoceDaModificare extends VoceChecklist {
  beneId: string;
  codice: string;
  nome: string;
}

export async function leggiVoce(utente: Utente, voceId: string): Promise<VoceDaModificare | null> {
  if (!eInterno(utente.ruolo)) return null;
  return comeUtente(utente, async (tx) => {
    const testa = await tx.una<{ bene_id: string; codice: string; nome: string }>(sql`
      select v.bene_id, b.codice, b.nome from public.checklist_voci v join public.beni b on b.id = v.bene_id where v.id = ${voceId}
    `);
    if (!testa) return null;
    const voce = (await checklistDi(tx, testa.bene_id)).find((v) => v.id === voceId);
    return voce ? { ...voce, beneId: testa.bene_id, codice: testa.codice, nome: testa.nome } : null;
  });
}

export async function modificaVoce(utente: Utente, voceId: string, d: DatiVoce): Promise<{ beneId: string; voce: string }> {
  try {
    return await comeUtente(utente, async (tx) => {
      const attuale = await tx.una<{ bene_id: string }>(sql`select bene_id from public.checklist_voci where id = ${voceId}`);
      if (!attuale) throw new ErroreDati("non_trovato", "Voce non trovata: forse è stata tolta.");
      await controllaDocumento(tx, attuale.bene_id, d.documentoId);
      const riga = await tx.una<{ bene_id: string; voce: string }>(sql`
        update public.checklist_voci set voce = ${d.voce}, stato = ${d.stato}, data = ${d.data ?? null},
          fornitore = ${d.fornitore ?? null}, documento_id = ${d.documentoId ?? null}, note = ${d.note ?? null}
        where id = ${voceId}
        returning bene_id, voce
      `);
      if (!riga) throw new ErroreDati("non_trovato", "Voce non trovata: forse è stata tolta.");
      return { beneId: riga.bene_id, voce: riga.voce };
    });
  } catch (errore) {
    return erroreVoceDoppia(errore, d.voce);
  }
}

export async function eliminaVoce(utente: Utente, voceId: string): Promise<{ beneId: string; voce: string }> {
  return comeUtente(utente, async (tx) => {
    const riga = await tx.una<{ bene_id: string; voce: string }>(sql`
      delete from public.checklist_voci where id = ${voceId} returning bene_id, voce
    `);
    if (!riga) throw new ErroreDati("non_trovato", "Voce non trovata: forse è già stata tolta.");
    return { beneId: riga.bene_id, voce: riga.voce };
  });
}
