// Operazioni, lettura e scrittura: dal bene da offrire alla chiusura. Stati e passaggi, i cinque
// gate, il cronoprogramma, le unità in vendita, il libro cassa del salvadanaio dell'operazione e
// il prospetto di ripartizione. Nomi, regole e conti puri stanno in
// src/app/(interno)/operazioni/valori.ts (li usano anche le pagine e le prove).
//
// Regole che valgono in tutto il file:
// - le query girano con i permessi di chi chiede (comeUtente). Le operazioni sono solo degli
//   interni: le funzioni rispondono vuoto (o null) a tutti gli altri prima ancora della RLS;
//   l'investitore le vede solo dall'area riservata, con le funzioni dell'area (D-010);
// - posizioni, flussi e rendiconti dei soci si leggono dal modulo investitori, non si riscrivono;
// - un comando vietato dice perché: «non trovato» se la riga non si vede, la regola se c'è.
import "server-only";
import {
  chiHaMessoCosa,
  numeroValido,
  statoSalvadanaioOperazione,
  type ApportoPersona,
  type MovimentoCassa,
  type Salvadanaio,
  type StatoSalvadanaioOperazione,
  type TipoMovimento,
} from "@/conti";
import {
  capitaliSenzaPosizione,
  cashOutDaMovimenti,
  componiProspetto,
  confrontoCapitali,
  controllaPassaggio,
  campiDelPassaggio,
  controllaUnita,
  completamentoCoerente,
  dopoAcquisto,
  eStatoOperazione,
  GATE,
  leggiProspetto,
  NOMI_STATI,
  prestitiDiTasca,
  prospettoDaSalvare,
  siSalvaIlProspetto,
  STRUTTURE,
  TIPI_OPERAZIONE,
  versoMovimento,
  type DatiPassaggio,
  type DatiUnita,
  type Gate,
  type LibroPerProspetto,
  type OperazionePerPassaggio,
  type PrestitoDiTasca,
  type ProspettoCalcolato,
  type StatoAttivita,
  type StatoGate,
  type StatoOperazione,
  type StatoUnita,
  type Struttura,
  type TipoOperazione,
} from "@/app/(interno)/operazioni/valori";
import { modelloLike, preparaRicerca } from "@/lib/ricerca";
import { comeUtente, type Utente } from "../contesto";
import { ErroreDati, sql, type Frammento, type Transazione } from "../db";
import { nomeGruppo, ParametriMancanti, parametriInVigore } from "../parametri";
import { eInterno } from "../ruoli";
import { eUuid, partecipantiRipartizione, rendicontoOperazione, type RendicontoOperazione } from "./investitori";

// ─── Piccoli aiuti ───────────────────────────────────────────────────────────────────────────────

/** Un istante come testo ISO 8601 in UTC (le pagine lo mostrano nel fuso di Roma). */
function istante(colonna: string): Frammento {
  return sql.grezzo(`to_char(${colonna} at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"')`);
}

/** I numeri del database arrivano come numeri (float8) o testo: qui diventano numeri o null. */
function numero(valore: unknown): number | null {
  if (valore === null || valore === undefined) return null;
  const n = typeof valore === "number" ? valore : Number(valore);
  return Number.isFinite(n) ? n : null;
}

function intero(valore: unknown): number {
  return numero(valore) ?? 0;
}

function statoDa(valore: string): StatoOperazione {
  return eStatoOperazione(valore) ? valore : "da_offrire";
}

function strutturaDa(valore: string): Struttura {
  return (STRUTTURE as readonly string[]).includes(valore) ? (valore as Struttura) : "da_decidere";
}

function tipoDa(valore: string | null): TipoOperazione | null {
  return valore !== null && (TIPI_OPERAZIONE as readonly string[]).includes(valore) ? (valore as TipoOperazione) : null;
}

function centesimi(valore: number): number {
  return Math.round(valore * 100) / 100;
}

const NON_TROVATA = "Operazione non trovata: forse è stata eliminata.";

/** L'operazione c'è e si vede? Se no, «non trovata» (anche per chi non ha i permessi). */
async function richiediOperazione(tx: Transazione, operazioneId: string): Promise<{ codice: string; nome: string; stato: StatoOperazione }> {
  const riga = await tx.una<{ codice: string; nome: string; stato: string }>(sql`
    select o.codice, o.nome, o.stato from public.operazioni o where o.id = ${operazioneId}
  `);
  if (!riga) throw new ErroreDati("non_trovato", NON_TROVATA);
  return { codice: riga.codice, nome: riga.nome, stato: statoDa(riga.stato) };
}

function controllaIds(...ids: (string | undefined)[]): void {
  if (ids.some((id) => id !== undefined && !eUuid(id))) throw new ErroreDati("non_trovato", NON_TROVATA);
}

// ─── Tabellone ed elenco ─────────────────────────────────────────────────────────────────────────

export interface FiltriOperazioni {
  ricerca?: string;
  tipo?: TipoOperazione;
  struttura?: Struttura;
}

/** Un'operazione come sta sul tabellone e negli elenchi. */
export interface CartaOperazione {
  id: string;
  beneId: string;
  codice: string;
  nome: string;
  stato: StatoOperazione;
  struttura: Struttura;
  tipo: TipoOperazione | null;
  canale: string;
  lottoId: string | null;
  dataOfferta: string | null;
  importoOfferta: number | null;
  dataAcquisto: string | null;
  prezzoAcquisto: number | null;
  dataChiusura: string | null;
  durataPrevistaMesi: number | null;
  aggiornatoIl: string;
  gateChiusi: number;
  gateSospesi: number;
  unita: number;
  unitaVendute: number;
  attivitaInRitardo: number;
}

type RigaCarta = {
  id: string;
  bene_id: string;
  codice: string;
  nome: string;
  stato: string;
  struttura: string;
  tipo: string | null;
  canale: string;
  lotto_id: string | null;
  data_offerta: string | null;
  importo_offerta: number | null;
  data_acquisto: string | null;
  prezzo_acquisto: number | null;
  data_chiusura: string | null;
  durata_prevista_mesi: number | null;
  aggiornato_il: string;
  gate_chiusi: number;
  gate_sospesi: number;
  unita: number;
  unita_vendute: number;
  attivita_in_ritardo: number;
};

const COLONNE_CARTA = sql`
  o.id, o.bene_id, o.codice, o.nome, o.stato, o.struttura, o.tipo, b.canale, l.id as lotto_id,
  o.data_offerta::text as data_offerta, o.importo_offerta::float8 as importo_offerta,
  o.data_acquisto::text as data_acquisto, o.prezzo_acquisto::float8 as prezzo_acquisto,
  o.data_chiusura::text as data_chiusura, o.durata_prevista_mesi::int as durata_prevista_mesi,
  ${istante("o.aggiornato_il")} as aggiornato_il,
  coalesce(g.chiusi, 0)::int as gate_chiusi, coalesce(g.sospesi, 0)::int as gate_sospesi,
  coalesce(u.totale, 0)::int as unita, coalesce(u.vendute, 0)::int as unita_vendute,
  coalesce(a.in_ritardo, 0)::int as attivita_in_ritardo
`;

function daCarta(oggi: string): Frammento {
  return sql`
    from public.operazioni o
    join public.beni b on b.id = o.bene_id
    left join public.lotti l on l.bene_id = o.bene_id
    left join lateral (
      select count(*) filter (where gg.stato = 'chiuso') as chiusi,
        count(*) filter (where gg.stato = 'condizione_sospensiva') as sospesi
      from public.operazioni_gate gg where gg.operazione_id = o.id
    ) g on true
    left join lateral (
      select count(*) as totale, count(*) filter (where uu.stato = 'venduta') as vendute
      from public.unita uu where uu.operazione_id = o.id
    ) u on true
    left join lateral (
      select count(*) filter (where aa.stato <> 'fatta' and aa.fine < ${oggi}::date) as in_ritardo
      from public.attivita aa where aa.operazione_id = o.id
    ) a on true
  `;
}

function cartaDa(r: RigaCarta): CartaOperazione {
  return {
    id: r.id,
    beneId: r.bene_id,
    codice: r.codice,
    nome: r.nome,
    stato: statoDa(r.stato),
    struttura: strutturaDa(r.struttura),
    tipo: tipoDa(r.tipo),
    canale: r.canale,
    lottoId: r.lotto_id,
    dataOfferta: r.data_offerta,
    importoOfferta: numero(r.importo_offerta),
    dataAcquisto: r.data_acquisto,
    prezzoAcquisto: numero(r.prezzo_acquisto),
    dataChiusura: r.data_chiusura,
    durataPrevistaMesi: numero(r.durata_prevista_mesi),
    aggiornatoIl: r.aggiornato_il,
    gateChiusi: intero(r.gate_chiusi),
    gateSospesi: intero(r.gate_sospesi),
    unita: intero(r.unita),
    unitaVendute: intero(r.unita_vendute),
    attivitaInRitardo: intero(r.attivita_in_ritardo),
  };
}

/** Le condizioni dei filtri (ricerca per parole o per codice, tipo, struttura). */
function condizioniFiltri(filtri: FiltriOperazioni): Frammento[] {
  const condizioni: Frammento[] = [];
  if (filtri.tipo) condizioni.push(sql`o.tipo = ${filtri.tipo}`);
  if (filtri.struttura) condizioni.push(sql`o.struttura = ${filtri.struttura}`);
  if (filtri.ricerca) {
    const { termini, codice } = preparaRicerca(filtri.ricerca);
    const perParole = termini.length > 0 ? sql.unisci(termini.map((t) => sql`o.testo_ricerca like ${modelloLike(t)}`), " and ") : null;
    const perCodice = codice ? sql`o.codice = ${codice}` : null;
    const condizione = perParole && perCodice ? sql`(${perCodice} or (${perParole}))` : (perCodice ?? perParole);
    if (condizione) condizioni.push(condizione);
  }
  return condizioni;
}

function dove(condizioni: readonly Frammento[]): Frammento {
  return condizioni.length > 0 ? sql`where ${sql.unisci(condizioni, " and ")}` : sql.vuoto;
}

/** Sul tabellone, delle chiuse si vedono le più recenti: le altre nell'elenco per stato. */
export const CHIUSE_SUL_TABELLONE = 6;

export interface Tabellone {
  /** Le operazioni vive (né chiuse né abbandonate), più le chiuse più recenti. */
  carte: CartaOperazione[];
  /** Quante operazioni per stato, con i filtri. */
  conteggi: Record<StatoOperazione, number>;
}

function conteggiVuoti(): Record<StatoOperazione, number> {
  return { da_offrire: 0, offerta_fatta: 0, accettata: 0, acquistata: 0, in_lavori: 0, in_vendita: 0, chiusa: 0, abbandonata: 0 };
}

/** Il tabellone delle operazioni: una colonna per stato. */
export async function tabellone(utente: Utente, filtri: FiltriOperazioni, oggi: string): Promise<Tabellone> {
  if (!eInterno(utente.ruolo)) return { carte: [], conteggi: conteggiVuoti() };
  return comeUtente(utente, async (tx) => {
    const filtro = condizioniFiltri(filtri);
    const vive = await tx.righe<RigaCarta>(sql`
      select ${COLONNE_CARTA} ${daCarta(oggi)}
      ${dove([sql`o.stato not in ('chiusa', 'abbandonata')`, ...filtro])}
      order by o.aggiornato_il desc, o.codice
      limit 500
    `);
    const chiuse = await tx.righe<RigaCarta>(sql`
      select ${COLONNE_CARTA} ${daCarta(oggi)}
      ${dove([sql`o.stato = 'chiusa'`, ...filtro])}
      order by o.data_chiusura desc nulls last, o.aggiornato_il desc
      limit ${CHIUSE_SUL_TABELLONE}
    `);
    const perStato = await tx.righe<{ stato: string; n: number }>(sql`
      select o.stato, count(*)::int as n from public.operazioni o ${dove(filtro)} group by o.stato
    `);
    const conteggi = conteggiVuoti();
    for (const r of perStato) if (eStatoOperazione(r.stato)) conteggi[r.stato] = intero(r.n);
    return { carte: [...vive, ...chiuse].map(cartaDa), conteggi };
  });
}

export const PER_PAGINA = 25;

const ORDINI: Record<string, string> = {
  aggiornato: "o.aggiornato_il",
  codice: "o.codice",
  acquisto: "o.data_acquisto",
  chiusura: "o.data_chiusura",
};

/** Le operazioni di uno stato, in pagine, con ordinamento: per le chiuse e le abbandonate. */
export async function elencoPerStato(
  utente: Utente,
  stato: StatoOperazione,
  filtri: FiltriOperazioni,
  ordine: { chiave: string; verso: "asc" | "desc" },
  pagina: number,
  oggi: string,
): Promise<{ righe: CartaOperazione[]; totale: number }> {
  if (!eInterno(utente.ruolo)) return { righe: [], totale: 0 };
  // La chiave arriva dall'indirizzo: solo le colonne dell'elenco, mai testo libero (anche «constructor»
  // o «toString», che ORDINI eredita da Object, finiscono sulla prima colonna, aggiornato_il).
  const colonna = sql.colonna(ORDINI[ordine.chiave] ?? "", Object.values(ORDINI));
  const condizioni = [sql`o.stato = ${stato}`, ...condizioniFiltri(filtri)];
  return comeUtente(utente, async (tx) => {
    const conteggio = await tx.una<{ n: number }>(sql`select count(*)::int as n from public.operazioni o ${dove(condizioni)}`);
    const righe = await tx.righe<RigaCarta>(sql`
      select ${COLONNE_CARTA} ${daCarta(oggi)}
      ${dove(condizioni)}
      order by ${colonna} ${sql.direzione(ordine.verso)} nulls last, o.codice
      limit ${PER_PAGINA} offset ${(Math.max(1, pagina) - 1) * PER_PAGINA}
    `);
    return { righe: righe.map(cartaDa), totale: intero(conteggio?.n) };
  });
}

// ─── Nuova operazione ────────────────────────────────────────────────────────────────────────────

export interface BeneDaAprire {
  id: string;
  codice: string;
  nome: string;
  canale: string;
  tipologia: string | null;
  annuncioStato: string | null;
  lottoId: string | null;
  lottoStato: string | null;
  offertaMax: number | null;
  prezzoLimite: number | null;
  aggiornatoIl: string;
  /** Se il bene ha già un'operazione: quella. */
  operazioneId: string | null;
}

type RigaBene = {
  id: string;
  codice: string;
  nome: string;
  canale: string;
  tipologia: string | null;
  annuncio_stato: string | null;
  lotto_id: string | null;
  lotto_stato: string | null;
  offerta_max: number | null;
  prezzo_limite: number | null;
  aggiornato_il: string;
  operazione_id: string | null;
};

const COLONNE_BENE = sql`
  b.id, b.codice, b.nome, b.canale, b.tipologia, an.stato as annuncio_stato, l.id as lotto_id, l.stato as lotto_stato,
  br.offerta_max::float8 as offerta_max, br.prezzo_limite::float8 as prezzo_limite,
  ${istante("b.aggiornato_il")} as aggiornato_il, o.id as operazione_id
  from public.beni b
  left join public.annunci an on an.bene_id = b.id
  left join public.lotti l on l.bene_id = b.id
  left join public.beni_riservati br on br.id = b.id
  left join public.operazioni o on o.bene_id = b.id
`;

function beneDa(r: RigaBene): BeneDaAprire {
  return {
    id: r.id,
    codice: r.codice,
    nome: r.nome,
    canale: r.canale,
    tipologia: r.tipologia,
    annuncioStato: r.annuncio_stato,
    lottoId: r.lotto_id,
    lottoStato: r.lotto_stato,
    offertaMax: numero(r.offerta_max),
    prezzoLimite: numero(r.prezzo_limite),
    aggiornatoIl: r.aggiornato_il,
    operazioneId: r.operazione_id,
  };
}

/** Gli immobili da cui può nascere un'operazione: senza operazione e non di un cliente. */
export async function beniPerNuovaOperazione(utente: Utente, ricerca?: string): Promise<BeneDaAprire[]> {
  if (!eInterno(utente.ruolo)) return [];
  const condizioni: Frammento[] = [sql`b.canale <> 'cliente'`, sql`o.id is null`];
  if (ricerca) {
    const { termini, codice } = preparaRicerca(ricerca);
    const perParole = termini.length > 0 ? sql.unisci(termini.map((t) => sql`b.testo_ricerca like ${modelloLike(t)}`), " and ") : null;
    const perCodice = codice ? sql`b.codice = ${codice}` : null;
    const condizione = perParole && perCodice ? sql`(${perCodice} or (${perParole}))` : (perCodice ?? perParole);
    if (condizione) condizioni.push(condizione);
  } else {
    // Senza ricerca, quelli ancora vivi: l'archivio della Pipeline si cerca per nome o codice.
    condizioni.push(sql`(an.stato is null or an.stato <> 'archiviato')`);
  }
  const righe = await comeUtente(utente, (tx) =>
    tx.righe<RigaBene>(sql`select ${COLONNE_BENE} ${dove(condizioni)} order by b.aggiornato_il desc, b.codice limit 30`),
  );
  return righe.map(beneDa);
}

/** Il bene da cui aprire l'operazione (anche se ne ha già una: la pagina lo dice). */
export async function beneDaAprire(utente: Utente, beneId: string): Promise<BeneDaAprire | null> {
  if (!eInterno(utente.ruolo) || !eUuid(beneId)) return null;
  const riga = await comeUtente(utente, (tx) => tx.una<RigaBene>(sql`select ${COLONNE_BENE} where b.id = ${beneId}`));
  return riga ? beneDa(riga) : null;
}

export interface DatiNuovaOperazione {
  beneId: string;
  struttura: Struttura;
  tipo?: TipoOperazione;
  durataPrevistaMesi?: number;
  note?: string;
}

/** Apre l'operazione di un bene: nasce «Da offrire», con codice e nome del bene e i cinque gate aperti. */
export async function creaOperazione(utente: Utente, dati: DatiNuovaOperazione): Promise<{ id: string; codice: string; nome: string }> {
  controllaIds(dati.beneId);
  // Chi non è interno non apre operazioni: lo si dice subito, invece di un «immobile non trovato»
  // (la RLS gli nasconde il bene). Senza seconda verifica il bene non si vede: «non trovato».
  if (!eInterno(utente.ruolo)) throw new ErroreDati("permesso", "Le operazioni le aprono l'amministratore e i soci.");
  return comeUtente(utente, async (tx) => {
    const bene = await tx.una<{ canale: string; codice: string; operazione: string | null }>(sql`
      select b.canale, b.codice, (select o.codice from public.operazioni o where o.bene_id = b.id) as operazione
      from public.beni b where b.id = ${dati.beneId}
    `);
    if (!bene) throw new ErroreDati("non_trovato", "Immobile non trovato: forse è stato eliminato.");
    if (bene.operazione) throw new ErroreDati("regola", `L'immobile ${bene.codice} ha già la sua operazione: un'operazione per immobile.`);
    if (bene.canale === "cliente") {
      throw new ErroreDati("regola", "Gli immobili dei clienti di Ragoni Renovation non diventano operazioni: si seguono come cantieri.");
    }
    const creata = await tx.una<{ id: string; codice: string; nome: string }>(sql`
      insert into public.operazioni (bene_id, struttura, tipo, durata_prevista_mesi, note)
      values (${dati.beneId}, ${dati.struttura}, ${dati.tipo ?? null}, ${dati.durataPrevistaMesi ?? null}, ${dati.note ?? null})
      returning id, codice, nome
    `);
    if (!creata) throw new ErroreDati("sconosciuto");
    return creata;
  });
}

// ─── Scheda ──────────────────────────────────────────────────────────────────────────────────────

export interface Operazione extends OperazionePerPassaggio {
  id: string;
  beneId: string;
  codice: string;
  nome: string;
  tipo: TipoOperazione | null;
  durataPrevistaMesi: number | null;
  creatoIl: string;
  aggiornatoIl: string;
}

type RigaOperazione = {
  id: string;
  bene_id: string;
  codice: string;
  nome: string;
  stato: string;
  struttura: string;
  tipo: string | null;
  data_offerta: string | null;
  importo_offerta: number | null;
  data_preliminare: string | null;
  data_acquisto: string | null;
  prezzo_acquisto: number | null;
  data_chiusura: string | null;
  durata_prevista_mesi: number | null;
  note: string | null;
  creato_il: string;
  aggiornato_il: string;
};

const COLONNE_OPERAZIONE = sql`
  o.id, o.bene_id, o.codice, o.nome, o.stato, o.struttura, o.tipo,
  o.data_offerta::text as data_offerta, o.importo_offerta::float8 as importo_offerta,
  o.data_preliminare::text as data_preliminare, o.data_acquisto::text as data_acquisto,
  o.prezzo_acquisto::float8 as prezzo_acquisto, o.data_chiusura::text as data_chiusura,
  o.durata_prevista_mesi::int as durata_prevista_mesi, o.note,
  ${istante("o.creato_il")} as creato_il, ${istante("o.aggiornato_il")} as aggiornato_il
`;

function operazioneDa(r: RigaOperazione): Operazione {
  return {
    id: r.id,
    beneId: r.bene_id,
    codice: r.codice,
    nome: r.nome,
    stato: statoDa(r.stato),
    struttura: strutturaDa(r.struttura),
    tipo: tipoDa(r.tipo),
    dataOfferta: r.data_offerta,
    importoOfferta: numero(r.importo_offerta),
    dataPreliminare: r.data_preliminare,
    dataAcquisto: r.data_acquisto,
    prezzoAcquisto: numero(r.prezzo_acquisto),
    dataChiusura: r.data_chiusura,
    durataPrevistaMesi: numero(r.durata_prevista_mesi),
    note: r.note,
    creatoIl: r.creato_il,
    aggiornatoIl: r.aggiornato_il,
  };
}

/** Codice, nome e stato: per titoli e briciole. */
export async function operazioneBreve(utente: Utente, id: string): Promise<{ id: string; codice: string; nome: string; stato: StatoOperazione } | null> {
  if (!eInterno(utente.ruolo) || !eUuid(id)) return null;
  const riga = await comeUtente(utente, (tx) =>
    tx.una<{ id: string; codice: string; nome: string; stato: string }>(sql`select o.id, o.codice, o.nome, o.stato from public.operazioni o where o.id = ${id}`),
  );
  return riga ? { ...riga, stato: statoDa(riga.stato) } : null;
}

/** I dati dell'operazione, senza contorno: per il modulo di modifica e per i passaggi di stato. */
export async function operazioneDaId(utente: Utente, id: string): Promise<Operazione | null> {
  if (!eInterno(utente.ruolo) || !eUuid(id)) return null;
  const riga = await comeUtente(utente, (tx) => tx.una<RigaOperazione>(sql`select ${COLONNE_OPERAZIONE} from public.operazioni o where o.id = ${id}`));
  return riga ? operazioneDa(riga) : null;
}

export interface SchedaOperazione extends Operazione {
  bene: {
    canale: string;
    tipologia: string | null;
    mqCommerciali: number | null;
    offertaMax: number | null;
    prezzoLimite: number | null;
    lottoId: string | null;
    lottoStato: string | null;
  };
  salvadanaioId: string | null;
  conteggi: { attivita: number; unita: number; documenti: number; ripartizioni: number; posizioni: number };
  /** La versione del prospetto di ripartizione approvata, se c'è. */
  versioneApprovata: number | null;
}

/** La testata della scheda: l'operazione, il suo bene, il salvadanaio e i conteggi per le schede. */
export async function testataOperazione(utente: Utente, id: string): Promise<SchedaOperazione | null> {
  if (!eInterno(utente.ruolo) || !eUuid(id)) return null;
  const riga = await comeUtente(utente, (tx) =>
    tx.una<
      RigaOperazione & {
        canale: string;
        tipologia: string | null;
        mq_commerciali: number | null;
        offerta_max: number | null;
        prezzo_limite: number | null;
        lotto_id: string | null;
        lotto_stato: string | null;
        salvadanaio_id: string | null;
        n_attivita: number;
        n_unita: number;
        n_documenti: number;
        n_ripartizioni: number;
        n_posizioni: number;
        versione_approvata: number | null;
      }
    >(sql`
      select ${COLONNE_OPERAZIONE},
        b.canale, b.tipologia, b.mq_commerciali::float8 as mq_commerciali,
        br.offerta_max::float8 as offerta_max, br.prezzo_limite::float8 as prezzo_limite,
        l.id as lotto_id, l.stato as lotto_stato, s.id as salvadanaio_id,
        (select count(*) from public.attivita a where a.operazione_id = o.id)::int as n_attivita,
        (select count(*) from public.unita u where u.operazione_id = o.id)::int as n_unita,
        (select count(*) from public.documenti d where d.operazione_id = o.id)::int as n_documenti,
        (select count(*) from public.ripartizioni r where r.operazione_id = o.id)::int as n_ripartizioni,
        (select count(*) from public.posizioni p where p.operazione_id = o.id)::int as n_posizioni,
        (select r.versione from public.ripartizioni r where r.operazione_id = o.id and r.stato = 'approvata' limit 1)::int as versione_approvata
      from public.operazioni o
      join public.beni b on b.id = o.bene_id
      left join public.beni_riservati br on br.id = b.id
      left join public.lotti l on l.bene_id = b.id
      left join public.salvadanai s on s.operazione_id = o.id
      where o.id = ${id}
    `),
  );
  if (!riga) return null;
  return {
    ...operazioneDa(riga),
    bene: {
      canale: riga.canale,
      tipologia: riga.tipologia,
      mqCommerciali: numero(riga.mq_commerciali),
      offertaMax: numero(riga.offerta_max),
      prezzoLimite: numero(riga.prezzo_limite),
      lottoId: riga.lotto_id,
      lottoStato: riga.lotto_stato,
    },
    salvadanaioId: riga.salvadanaio_id,
    conteggi: {
      attivita: intero(riga.n_attivita),
      unita: intero(riga.n_unita),
      documenti: intero(riga.n_documenti),
      ripartizioni: intero(riga.n_ripartizioni),
      posizioni: intero(riga.n_posizioni),
    },
    versioneApprovata: numero(riga.versione_approvata),
  };
}

// ─── Modifica, passaggi di stato, eliminazione ───────────────────────────────────────────────────

export interface DatiOperazione {
  struttura: Struttura;
  tipo?: TipoOperazione;
  durataPrevistaMesi?: number;
  dataOfferta?: string;
  importoOfferta?: number;
  dataPreliminare?: string;
  dataAcquisto?: string;
  prezzoAcquisto?: number;
  dataChiusura?: string;
  note?: string;
}

/**
 * Le regole dei dati che valgono sempre: date in ordine, chiusura solo per un'operazione chiusa, e
 * dopo l'acquisto data del rogito e prezzo che non si cancellano. Il passaggio ad «Acquistata» li
 * chiede: qui si correggono ma non si svuotano, se no consuntivo e durata perdono il dato. Con la
 * cessione del preliminare non si compra e non servono.
 */
export function controllaDatiOperazione(
  prima: Pick<OperazionePerPassaggio, "stato" | "dataAcquisto" | "prezzoAcquisto">,
  dati: DatiOperazione,
): Record<string, string> {
  const errori: Record<string, string> = {};
  const stato = prima.stato;
  if (dopoAcquisto(stato) && dati.struttura !== "cessione_preliminare") {
    if (prima.dataAcquisto && !dati.dataAcquisto) errori.dataAcquisto = "L'immobile è comprato: la data del rogito si corregge, non si cancella.";
    if (prima.prezzoAcquisto !== null && dati.prezzoAcquisto === undefined) {
      errori.prezzoAcquisto = "L'immobile è comprato: il prezzo d'acquisto si corregge, non si cancella.";
    }
  }
  if (dati.dataOfferta && dati.dataAcquisto && dati.dataAcquisto < dati.dataOfferta) errori.dataAcquisto = "Il rogito non può venire prima dell'offerta.";
  if (dati.dataOfferta && dati.dataPreliminare && dati.dataPreliminare < dati.dataOfferta) {
    errori.dataPreliminare = "Il preliminare non può venire prima dell'offerta.";
  }
  if (dati.dataPreliminare && dati.dataAcquisto && dati.dataAcquisto < dati.dataPreliminare) {
    errori.dataAcquisto = "Il rogito non può venire prima del preliminare.";
  }
  if (stato === "chiusa") {
    if (!dati.dataChiusura) errori.dataChiusura = "L'operazione è chiusa: scrivi la data di chiusura.";
    else if (dati.dataAcquisto && dati.dataChiusura < dati.dataAcquisto) errori.dataChiusura = "La chiusura non può venire prima dell'acquisto.";
  }
  return errori;
}

/** Salva i dati dell'operazione. Lo stato non cambia qui: ha i suoi passaggi, con i loro controlli. */
export async function modificaOperazione(utente: Utente, id: string, dati: DatiOperazione): Promise<{ codice: string; nome: string }> {
  controllaIds(id);
  return comeUtente(utente, async (tx) => {
    // Bloccata fino alla fine, come nei passaggi: le regole guardano i dati di prima (rogito, stato).
    const riga = await tx.una<RigaOperazione>(sql`select ${COLONNE_OPERAZIONE} from public.operazioni o where o.id = ${id} for update`);
    if (!riga) throw new ErroreDati("non_trovato", NON_TROVATA);
    const op = operazioneDa(riga);
    const errori = Object.values(controllaDatiOperazione(op, dati));
    if (errori.length > 0) throw new ErroreDati("regola", errori.join(" "));
    const toccate = await tx.esegui(sql`
      update public.operazioni set
        struttura = ${dati.struttura},
        tipo = ${dati.tipo ?? null},
        durata_prevista_mesi = ${dati.durataPrevistaMesi ?? null},
        data_offerta = ${dati.dataOfferta ?? null}::date,
        importo_offerta = ${dati.importoOfferta ?? null},
        data_preliminare = ${dati.dataPreliminare ?? null}::date,
        data_acquisto = ${dati.dataAcquisto ?? null}::date,
        prezzo_acquisto = ${dati.prezzoAcquisto ?? null},
        data_chiusura = ${op.stato === "chiusa" ? (dati.dataChiusura ?? null) : null}::date,
        note = ${dati.note ?? null}
      where id = ${id}
    `);
    if (toccate === 0) throw new ErroreDati("non_trovato", NON_TROVATA);
    return { codice: op.codice, nome: op.nome };
  });
}

/**
 * Porta l'operazione in un altro stato, con i controlli del passaggio (valori.ts): un solo
 * passaggio alla volta (la riga resta bloccata fino alla fine), gate e prospetto approvato letti
 * nella stessa transazione.
 */
export async function cambiaStatoOperazione(
  utente: Utente,
  id: string,
  verso: StatoOperazione,
  dati: DatiPassaggio,
  oggi: string,
): Promise<{ codice: string; nome: string; da: StatoOperazione; verso: StatoOperazione }> {
  controllaIds(id);
  return comeUtente(utente, async (tx) => {
    const riga = await tx.una<RigaOperazione>(sql`select ${COLONNE_OPERAZIONE} from public.operazioni o where o.id = ${id} for update`);
    if (!riga) throw new ErroreDati("non_trovato", NON_TROVATA);
    const op = operazioneDa(riga);
    const gate = await tx.righe<{ gate: string; stato: string }>(sql`
      select g.gate, g.stato from public.operazioni_gate g where g.operazione_id = ${id}
    `);
    const approvata = await tx.una<{ c: boolean }>(sql`
      select exists (select 1 from public.ripartizioni r where r.operazione_id = ${id} and r.stato = 'approvata') as c
    `);
    const problemi = controllaPassaggio(op, verso, dati, { gate, ripartizioneApprovata: approvata?.c === true, oggi });
    if (problemi.length > 0) throw new ErroreDati("regola", problemi.join(" "));
    const campi = campiDelPassaggio(op, verso, dati, oggi);
    const toccate = await tx.esegui(sql`
      update public.operazioni set
        stato = ${verso},
        data_offerta = ${campi.dataOfferta}::date,
        importo_offerta = ${campi.importoOfferta},
        data_preliminare = ${campi.dataPreliminare}::date,
        data_acquisto = ${campi.dataAcquisto}::date,
        prezzo_acquisto = ${campi.prezzoAcquisto},
        data_chiusura = ${campi.dataChiusura}::date,
        note = ${campi.note}
      where id = ${id}
    `);
    if (toccate === 0) throw new ErroreDati("non_trovato", NON_TROVATA);
    return { codice: op.codice, nome: op.nome, da: op.stato, verso };
  });
}

/** Si elimina solo un'operazione senza storia: da offrire o abbandonata, senza cassa né soci. */
export async function eliminaOperazione(utente: Utente, id: string): Promise<{ codice: string; nome: string }> {
  controllaIds(id);
  try {
    return await comeUtente(utente, async (tx) => {
      const op = await richiediOperazione(tx, id);
      if (op.stato !== "da_offrire" && op.stato !== "abbandonata") {
        throw new ErroreDati("regola", `Si elimina solo un'operazione «Da offrire» o «Abbandonata»: questa è «${NOMI_STATI[op.stato]}». Se non va avanti, abbandonala.`);
      }
      const toccate = await tx.esegui(sql`delete from public.operazioni where id = ${id} and stato in ('da_offrire', 'abbandonata')`);
      if (toccate === 0) throw new ErroreDati("non_trovato", NON_TROVATA);
      return op;
    });
  } catch (errore) {
    if (errore instanceof ErroreDati && (errore.codice === "collegamento" || errore.codice === "vincolo")) {
      throw new ErroreDati(
        "collegamento",
        "L'operazione ha dati collegati (salvadanaio, posizioni dei soci o un cantiere): non si elimina. Lasciala abbandonata.",
      );
    }
    throw errore;
  }
}

// ─── Gate ────────────────────────────────────────────────────────────────────────────────────────

export interface RigaGate {
  id: string;
  gate: Gate;
  stato: StatoGate;
  responsabileId: string | null;
  responsabile: string | null;
  /** Chi l'ha chiuso o messo in condizione sospensiva (nome del profilo). */
  chiusoDa: string | null;
  chiusoIl: string | null;
  note: string | null;
  aggiornatoIl: string;
}

const ORDINE_GATE = sql.grezzo(`array['${GATE.join("','")}']::text[]`);

/** I cinque gate dell'operazione, nell'ordine di sempre. */
export async function gateOperazione(utente: Utente, operazioneId: string): Promise<RigaGate[]> {
  if (!eInterno(utente.ruolo) || !eUuid(operazioneId)) return [];
  const righe = await comeUtente(utente, (tx) =>
    tx.righe<{
      id: string;
      gate: string;
      stato: string;
      responsabile_id: string | null;
      responsabile: string | null;
      chiuso_da: string | null;
      chiuso_il: string | null;
      note: string | null;
      aggiornato_il: string;
    }>(sql`
      select g.id, g.gate, g.stato, g.responsabile_id, k.nome as responsabile, p.nome as chiuso_da,
        ${istante("g.chiuso_il")} as chiuso_il, g.note, ${istante("g.aggiornato_il")} as aggiornato_il
      from public.operazioni_gate g
      left join public.contatti k on k.id = g.responsabile_id
      left join public.profili p on p.id = g.chiuso_da
      where g.operazione_id = ${operazioneId}
      order by array_position(${ORDINE_GATE}, g.gate)
    `),
  );
  return righe.map((r) => ({
    id: r.id,
    gate: r.gate as Gate,
    stato: (r.stato === "chiuso" || r.stato === "condizione_sospensiva" ? r.stato : "aperto") as StatoGate,
    responsabileId: r.responsabile_id,
    responsabile: r.responsabile,
    chiusoDa: r.chiuso_da,
    chiusoIl: r.chiuso_il,
    note: r.note,
    aggiornatoIl: r.aggiornato_il,
  }));
}

export interface DatiGate {
  stato: StatoGate;
  responsabileId?: string;
  note?: string;
}

/** Aggiorna un gate: chi lo chiude e quando lo scrive il database (trigger prepara_gate). */
export async function aggiornaGate(utente: Utente, operazioneId: string, gate: Gate, dati: DatiGate): Promise<{ codice: string; nome: string }> {
  controllaIds(operazioneId, dati.responsabileId);
  if (dati.stato === "condizione_sospensiva" && !dati.note?.trim()) {
    throw new ErroreDati("regola", "Per una condizione sospensiva scrivi nelle note quale condizione e fino a quando.");
  }
  return comeUtente(utente, async (tx) => {
    const op = await richiediOperazione(tx, operazioneId);
    const toccate = await tx.esegui(sql`
      update public.operazioni_gate set
        stato = ${dati.stato},
        responsabile_id = ${dati.responsabileId ?? null}::uuid,
        note = ${dati.note ?? null}
      where operazione_id = ${operazioneId} and gate = ${gate}
    `);
    if (toccate === 0) throw new ErroreDati("non_trovato", "Gate non trovato: riapri la scheda dell'operazione.");
    return { codice: op.codice, nome: op.nome };
  });
}

// ─── Check list del bene e Calcolo ROI collegato (sola lettura) ──────────────────────────────────

/** Sezione e stato delle voci della check list del bene: il riepilogo lo fa valori.ts. */
export async function checklistDelBene(utente: Utente, beneId: string): Promise<{ sezione: string; stato: string }[]> {
  if (!eInterno(utente.ruolo) || !eUuid(beneId)) return [];
  return comeUtente(utente, (tx) =>
    tx.righe<{ sezione: string; stato: string }>(sql`select v.sezione, v.stato from public.checklist_voci v where v.bene_id = ${beneId}`),
  );
}

export interface CalcoloCollegato {
  id: string;
  tipo: "preventivo" | "definitivo";
  versione: number;
  titolo: string | null;
  offertaMax: number | null;
  prezzoLimite: number | null;
  roiPeggiore: number | null;
  roiTarget: number | null;
  roeTarget: number | null;
  esito: string | null;
  parametriEsempio: boolean;
  risultato: unknown;
  creatoIl: string;
}

/** L'ultimo preventivo e l'ultimo definitivo del bene (il Calcolo ROI dell'operazione). */
export async function calcoliCollegati(utente: Utente, beneId: string): Promise<{ preventivo: CalcoloCollegato | null; definitivo: CalcoloCollegato | null }> {
  const vuoto = { preventivo: null, definitivo: null };
  if (!eInterno(utente.ruolo) || !eUuid(beneId)) return vuoto;
  const righe = await comeUtente(utente, (tx) =>
    tx.righe<{
      id: string;
      tipo: string;
      versione: number;
      titolo: string | null;
      offerta_max: number | null;
      prezzo_limite: number | null;
      roi_peggiore: number | null;
      roi_target: number | null;
      roe_target: number | null;
      esito: string | null;
      parametri_esempio: boolean;
      risultato: unknown;
      creato_il: string;
    }>(sql`
      select distinct on (c.tipo) c.id, c.tipo, c.versione::int as versione, c.titolo,
        c.offerta_max::float8 as offerta_max, c.prezzo_limite::float8 as prezzo_limite,
        c.roi_peggiore::float8 as roi_peggiore, c.roi_target::float8 as roi_target, c.roe_target::float8 as roe_target,
        c.esito, c.parametri_esempio, c.risultato, ${istante("c.creato_il")} as creato_il
      from public.calcoli c
      where c.bene_id = ${beneId} and c.tipo in ('preventivo', 'definitivo')
      order by c.tipo, c.versione desc
    `),
  );
  const esito: { preventivo: CalcoloCollegato | null; definitivo: CalcoloCollegato | null } = { ...vuoto };
  for (const r of righe) {
    if (r.tipo !== "preventivo" && r.tipo !== "definitivo") continue;
    esito[r.tipo] = {
      id: r.id,
      tipo: r.tipo,
      versione: intero(r.versione),
      titolo: r.titolo,
      offertaMax: numero(r.offerta_max),
      prezzoLimite: numero(r.prezzo_limite),
      roiPeggiore: numero(r.roi_peggiore),
      roiTarget: numero(r.roi_target),
      roeTarget: numero(r.roe_target),
      esito: r.esito,
      parametriEsempio: r.parametri_esempio === true,
      risultato: r.risultato,
      creatoIl: r.creato_il,
    };
  }
  return esito;
}

// ─── Libro cassa del salvadanaio dell'operazione (sola lettura) ──────────────────────────────────

export interface RigaMovimento {
  id: string;
  data: string;
  tipo: TipoMovimento;
  voce: string | null;
  descrizione: string;
  importo: number;
  /** Per il salvadanaio dell'operazione. */
  verso: "entrata" | "uscita";
  /** L'altro salvadanaio di uno spostamento. */
  altroSalvadanaio: string | null;
  persona: string | null;
  personaId: string | null;
  fuoriBanca: boolean;
  previsto: boolean;
  effettoBanca: number;
}

export interface ApportoConNome extends ApportoPersona {
  nome: string;
}

export interface CassaOperazione {
  salvadanaio: { id: string; nome: string; budget: number | null; attivo: boolean } | null;
  movimenti: RigaMovimento[];
  stato: StatoSalvadanaioOperazione | null;
  /** Chi ha messo che cosa nell'operazione, secondo il libro cassa. */
  apporti: ApportoConNome[];
  prestitiDiTasca: PrestitoDiTasca[];
  /** Capitale nel libro cassa di chi non ha una posizione firmata. */
  senzaPosizione: PrestitoDiTasca[];
  cashOut: number | null;
  primaData: string | null;
  /** Il numero per il prospetto di ripartizione. */
  libro: LibroPerProspetto | null;
}

type RigaMovimentoDb = {
  id: string;
  data: string;
  tipo: string;
  salvadanaio_id: string;
  verso_salvadanaio_id: string | null;
  voce: string | null;
  descrizione: string;
  importo: number;
  contatto_id: string | null;
  contatto: string | null;
  fuori_banca: boolean;
  previsto: boolean;
  effetto_banca: number;
  da_nome: string;
  da_tipo: string;
  da_contatto: string | null;
  da_operazione: string | null;
  a_nome: string | null;
  a_tipo: string | null;
  a_contatto: string | null;
  a_operazione: string | null;
};

function salvadanaioMotore(id: string, nome: string, tipo: string, contatto: string | null, operazione: string | null): Salvadanaio | null {
  if (tipo === "persona" && contatto) return { id, nome, tipo: "persona", persona: contatto };
  if (tipo === "operazione" && operazione) return { id, nome, tipo: "operazione", operazione };
  return null;
}

/**
 * Il libro cassa dell'operazione: i movimenti del suo salvadanaio (anche gli spostamenti che
 * arrivano da un altro), lo stato secondo il motore dei conti (budget, bloccato, saldo, margine)
 * e chi ha messo che cosa. Gli impegni «previsti» non toccano il saldo: contano come bloccato.
 */
export async function cassaOperazione(utente: Utente, operazioneId: string): Promise<CassaOperazione | null> {
  if (!eInterno(utente.ruolo) || !eUuid(operazioneId)) return null;
  return comeUtente(utente, async (tx) => {
    const op = await tx.una<{ id: string }>(sql`select o.id from public.operazioni o where o.id = ${operazioneId}`);
    if (!op) return null;
    const s = await tx.una<{ id: string; nome: string; budget: number | null; attivo: boolean }>(sql`
      select s.id, s.nome, s.budget::float8 as budget, s.attivo from public.salvadanai s where s.operazione_id = ${operazioneId}
    `);
    const vuota: CassaOperazione = {
      salvadanaio: null,
      movimenti: [],
      stato: null,
      apporti: [],
      prestitiDiTasca: [],
      senzaPosizione: [],
      cashOut: null,
      primaData: null,
      libro: null,
    };
    if (!s) return vuota;
    const righe = await tx.righe<RigaMovimentoDb>(sql`
      select m.id, m.data::text as data, m.tipo, m.salvadanaio_id, m.verso_salvadanaio_id, m.voce, m.descrizione,
        m.importo::float8 as importo, m.contatto_id, k.nome as contatto, m.fuori_banca, m.previsto,
        m.effetto_banca::float8 as effetto_banca,
        da.nome as da_nome, da.tipo as da_tipo, da.contatto_id as da_contatto, da.operazione_id as da_operazione,
        a.nome as a_nome, a.tipo as a_tipo, a.contatto_id as a_contatto, a.operazione_id as a_operazione
      from public.movimenti m
      join public.salvadanai da on da.id = m.salvadanaio_id
      left join public.salvadanai a on a.id = m.verso_salvadanaio_id
      left join public.contatti k on k.id = m.contatto_id
      where m.salvadanaio_id = ${s.id} or m.verso_salvadanaio_id = ${s.id}
      order by m.data desc, m.creato_il desc
    `);
    // Tutti i movimenti, senza limite: saldo, speso, apporti, cash out e prospetto si fanno su tutto il
    // libro (con un limite sparirebbero i più vecchi, versamenti e rogito). Le pagine ne mostrano una parte.
    const conPosizione = await tx.righe<{ contatto_id: string }>(sql`
      select distinct p.contatto_id from public.posizioni p where p.operazione_id = ${operazioneId} and p.stato <> 'bozza'
    `);

    const salvadanai = new Map<string, Salvadanaio>();
    const motore: MovimentoCassa[] = [];
    let bloccato = 0;
    const movimenti: RigaMovimento[] = righe.map((r) => {
      const tipo = r.tipo as TipoMovimento;
      const importo = numero(r.importo) ?? 0;
      const verso = versoMovimento({ tipo, salvadanaioId: r.salvadanaio_id, versoSalvadanaioId: r.verso_salvadanaio_id }, s.id);
      const da = salvadanaioMotore(r.salvadanaio_id, r.da_nome, r.da_tipo, r.da_contatto, r.da_operazione);
      if (da) salvadanai.set(da.id, da);
      if (r.verso_salvadanaio_id && r.a_nome && r.a_tipo) {
        const a = salvadanaioMotore(r.verso_salvadanaio_id, r.a_nome, r.a_tipo, r.a_contatto, r.a_operazione);
        if (a) salvadanai.set(a.id, a);
      }
      if (r.previsto) {
        // Un impegno in uscita (caparra da versare, fattura da pagare) blocca i soldi; uno in entrata non conta.
        if (verso === "uscita") bloccato += Math.round(importo * 100);
      } else {
        motore.push({
          id: r.id,
          data: r.data,
          tipo,
          importo,
          salvadanaio: r.salvadanaio_id,
          versoSalvadanaio: r.verso_salvadanaio_id,
          persona: r.contatto_id,
          voce: r.voce,
          fuoriBanca: r.fuori_banca,
          descrizione: r.descrizione,
        });
      }
      const altro = r.tipo === "spostamento" ? (r.salvadanaio_id === s.id ? r.a_nome : r.da_nome) : null;
      return {
        id: r.id,
        data: r.data,
        tipo,
        voce: r.voce,
        descrizione: r.descrizione,
        importo,
        verso,
        altroSalvadanaio: altro,
        persona: r.contatto,
        personaId: r.contatto_id,
        fuoriBanca: r.fuori_banca,
        previsto: r.previsto,
        effettoBanca: numero(r.effetto_banca) ?? 0,
      };
    });

    const mio: Salvadanaio = { id: s.id, nome: s.nome, tipo: "operazione", operazione: operazioneId, budget: numero(s.budget), bloccato: bloccato / 100 };
    salvadanai.set(s.id, mio);
    const stato = statoSalvadanaioOperazione(mio, motore);
    const apportiGrezzi = chiHaMessoCosa(motore, [...salvadanai.values()]).filter((a) => a.salvadanaio === s.id);

    // I nomi delle persone: dai movimenti, poi dalla rubrica per chi c'è solo come salvadanaio.
    const nomi = new Map<string, string>();
    for (const r of righe) if (r.contatto_id && r.contatto) nomi.set(r.contatto_id, r.contatto);
    const senzaNome = [...new Set(apportiGrezzi.map((a) => a.persona))].filter((id) => !nomi.has(id) && eUuid(id));
    if (senzaNome.length > 0) {
      const rubrica = await tx.righe<{ id: string; nome: string }>(sql`select k.id, k.nome from public.contatti k where k.id = any(${senzaNome}::uuid[])`);
      for (const k of rubrica) nomi.set(k.id, k.nome);
    }
    const posizionati = new Set(conPosizione.map((p) => p.contatto_id));
    const apporti = apportiGrezzi
      .map((a) => ({ ...a, nome: nomi.get(a.persona) ?? "Persona senza nome" }))
      .sort((a, b) => b.netto - a.netto || a.nome.localeCompare(b.nome, "it"));
    const date = motore.map((m) => m.data).sort();

    return {
      salvadanaio: { id: s.id, nome: s.nome, budget: numero(s.budget), attivo: s.attivo },
      movimenti,
      stato,
      apporti,
      prestitiDiTasca: prestitiDiTasca(apportiGrezzi, nomi, posizionati),
      senzaPosizione: capitaliSenzaPosizione(apportiGrezzi, nomi, posizionati),
      cashOut: cashOutDaMovimenti(motore, s.id),
      primaData: date[0] ?? null,
      libro: { saldo: stato.saldo, bloccato: stato.bloccato, disponibile: stato.disponibile, speso: stato.speso, incassato: stato.incassato },
    };
  });
}

// ─── Cronoprogramma ──────────────────────────────────────────────────────────────────────────────

export interface RigaAttivita {
  id: string;
  titolo: string;
  fase: string | null;
  inizio: string | null;
  fine: string | null;
  completamento: number;
  stato: StatoAttivita;
  responsabileId: string | null;
  responsabile: string | null;
  note: string | null;
}

type RigaAttivitaDb = {
  id: string;
  titolo: string;
  fase: string | null;
  inizio: string | null;
  fine: string | null;
  completamento: number;
  stato: string;
  responsabile_id: string | null;
  responsabile: string | null;
  note: string | null;
};

const COLONNE_ATTIVITA = sql`
  a.id, a.titolo, a.fase, a.inizio::text as inizio, a.fine::text as fine, a.completamento::int as completamento,
  a.stato, a.responsabile_id, k.nome as responsabile, a.note
  from public.attivita a
  left join public.contatti k on k.id = a.responsabile_id
`;

function attivitaDa(r: RigaAttivitaDb): RigaAttivita {
  return {
    id: r.id,
    titolo: r.titolo,
    fase: r.fase,
    inizio: r.inizio,
    fine: r.fine,
    completamento: intero(r.completamento),
    stato: r.stato as StatoAttivita,
    responsabileId: r.responsabile_id,
    responsabile: r.responsabile,
    note: r.note,
  };
}

/** Le attività dell'operazione, in ordine di inizio (senza date in fondo). */
export async function attivitaOperazione(utente: Utente, operazioneId: string): Promise<RigaAttivita[]> {
  if (!eInterno(utente.ruolo) || !eUuid(operazioneId)) return [];
  const righe = await comeUtente(utente, (tx) =>
    tx.righe<RigaAttivitaDb>(sql`
      select ${COLONNE_ATTIVITA} where a.operazione_id = ${operazioneId}
      order by a.inizio nulls last, a.fine nulls last, a.posizione, a.titolo
    `),
  );
  return righe.map(attivitaDa);
}

export async function attivitaDaId(utente: Utente, operazioneId: string, attivitaId: string): Promise<RigaAttivita | null> {
  if (!eInterno(utente.ruolo) || !eUuid(operazioneId) || !eUuid(attivitaId)) return null;
  const riga = await comeUtente(utente, (tx) =>
    tx.una<RigaAttivitaDb>(sql`select ${COLONNE_ATTIVITA} where a.id = ${attivitaId} and a.operazione_id = ${operazioneId}`),
  );
  return riga ? attivitaDa(riga) : null;
}

export interface DatiAttivita {
  titolo: string;
  fase?: string;
  inizio?: string;
  fine?: string;
  completamento?: number;
  stato: StatoAttivita;
  responsabileId?: string;
  note?: string;
}

/** Nuova attività (senza id) o modifica. Una fatta è al 100%; la fine non viene prima dell'inizio. */
export async function salvaAttivita(utente: Utente, operazioneId: string, attivitaId: string | undefined, dati: DatiAttivita): Promise<{ id: string; codice: string }> {
  controllaIds(operazioneId, attivitaId, dati.responsabileId);
  if (dati.inizio && dati.fine && dati.fine < dati.inizio) throw new ErroreDati("regola", "La fine non può venire prima dell'inizio.");
  const completamento = completamentoCoerente(dati.stato, dati.completamento);
  return comeUtente(utente, async (tx) => {
    const op = await richiediOperazione(tx, operazioneId);
    if (attivitaId) {
      const toccate = await tx.esegui(sql`
        update public.attivita set
          titolo = ${dati.titolo}, fase = ${dati.fase ?? null}, inizio = ${dati.inizio ?? null}::date, fine = ${dati.fine ?? null}::date,
          completamento = ${completamento}, stato = ${dati.stato}, responsabile_id = ${dati.responsabileId ?? null}::uuid,
          note = ${dati.note ?? null}
        where id = ${attivitaId} and operazione_id = ${operazioneId}
      `);
      if (toccate === 0) throw new ErroreDati("non_trovato", "Attività non trovata: forse è stata eliminata.");
      return { id: attivitaId, codice: op.codice };
    }
    const nuova = await tx.una<{ id: string }>(sql`
      insert into public.attivita (operazione_id, titolo, fase, inizio, fine, completamento, stato, responsabile_id, note, posizione, visibile_cliente)
      values (
        ${operazioneId}, ${dati.titolo}, ${dati.fase ?? null}, ${dati.inizio ?? null}::date, ${dati.fine ?? null}::date,
        ${completamento}, ${dati.stato}, ${dati.responsabileId ?? null}::uuid, ${dati.note ?? null},
        coalesce((select max(x.posizione) from public.attivita x where x.operazione_id = ${operazioneId}), 0) + 1, false
      )
      returning id
    `);
    if (!nuova) throw new ErroreDati("sconosciuto");
    return { id: nuova.id, codice: op.codice };
  });
}

export async function eliminaAttivita(utente: Utente, operazioneId: string, attivitaId: string): Promise<{ titolo: string }> {
  controllaIds(operazioneId, attivitaId);
  return comeUtente(utente, async (tx) => {
    const riga = await tx.una<{ titolo: string }>(sql`
      delete from public.attivita where id = ${attivitaId} and operazione_id = ${operazioneId} returning titolo
    `);
    if (!riga) throw new ErroreDati("non_trovato", "Attività non trovata: forse è già stata eliminata.");
    return riga;
  });
}

// ─── Unità in vendita ────────────────────────────────────────────────────────────────────────────

export interface RigaUnita {
  id: string;
  nome: string;
  mq: number | null;
  prezzoAtteso: number | null;
  prezzoListino: number | null;
  stato: StatoUnita;
  prezzoVendita: number | null;
  acquirenteId: string | null;
  acquirente: string | null;
  dataProposta: string | null;
  dataPreliminare: string | null;
  dataRogito: string | null;
  note: string | null;
  aggiornatoIl: string;
}

type RigaUnitaDb = {
  id: string;
  nome: string;
  mq: number | null;
  prezzo_atteso: number | null;
  prezzo_listino: number | null;
  stato: string;
  prezzo_vendita: number | null;
  acquirente_id: string | null;
  acquirente: string | null;
  data_proposta: string | null;
  data_preliminare: string | null;
  data_rogito: string | null;
  note: string | null;
  aggiornato_il: string;
};

const COLONNE_UNITA = sql`
  u.id, u.nome, u.mq::float8 as mq, u.prezzo_atteso::float8 as prezzo_atteso, u.prezzo_listino::float8 as prezzo_listino,
  u.stato, u.prezzo_vendita::float8 as prezzo_vendita, u.acquirente_id, k.nome as acquirente,
  u.data_proposta::text as data_proposta, u.data_preliminare::text as data_preliminare, u.data_rogito::text as data_rogito,
  u.note, ${istante("u.aggiornato_il")} as aggiornato_il
  from public.unita u
  left join public.contatti k on k.id = u.acquirente_id
`;

function unitaDa(r: RigaUnitaDb): RigaUnita {
  return {
    id: r.id,
    nome: r.nome,
    mq: numero(r.mq),
    prezzoAtteso: numero(r.prezzo_atteso),
    prezzoListino: numero(r.prezzo_listino),
    stato: r.stato as StatoUnita,
    prezzoVendita: numero(r.prezzo_vendita),
    acquirenteId: r.acquirente_id,
    acquirente: r.acquirente,
    dataProposta: r.data_proposta,
    dataPreliminare: r.data_preliminare,
    dataRogito: r.data_rogito,
    note: r.note,
    aggiornatoIl: r.aggiornato_il,
  };
}

export async function unitaOperazione(utente: Utente, operazioneId: string): Promise<RigaUnita[]> {
  if (!eInterno(utente.ruolo) || !eUuid(operazioneId)) return [];
  const righe = await comeUtente(utente, (tx) =>
    tx.righe<RigaUnitaDb>(sql`select ${COLONNE_UNITA} where u.operazione_id = ${operazioneId} order by u.posizione, u.nome`),
  );
  return righe.map(unitaDa);
}

export async function unitaDaId(utente: Utente, operazioneId: string, unitaId: string): Promise<RigaUnita | null> {
  if (!eInterno(utente.ruolo) || !eUuid(operazioneId) || !eUuid(unitaId)) return null;
  const riga = await comeUtente(utente, (tx) => tx.una<RigaUnitaDb>(sql`select ${COLONNE_UNITA} where u.id = ${unitaId} and u.operazione_id = ${operazioneId}`));
  return riga ? unitaDa(riga) : null;
}

/** Nuova unità (senza id) o modifica, con le regole di valori.ts (date dello stato, prezzo del rogito). */
export async function salvaUnita(utente: Utente, operazioneId: string, unitaId: string | undefined, dati: DatiUnita): Promise<{ id: string; codice: string }> {
  controllaIds(operazioneId, unitaId, dati.acquirenteId);
  const errori = Object.values(controllaUnita(dati));
  if (errori.length > 0) throw new ErroreDati("regola", errori.join(" "));
  try {
    return await comeUtente(utente, async (tx) => {
      const op = await richiediOperazione(tx, operazioneId);
      if (unitaId) {
        const toccate = await tx.esegui(sql`
          update public.unita set
            nome = ${dati.nome}, mq = ${dati.mq ?? null}, prezzo_atteso = ${dati.prezzoAtteso ?? null},
            prezzo_listino = ${dati.prezzoListino ?? null}, stato = ${dati.stato}, prezzo_vendita = ${dati.prezzoVendita ?? null},
            acquirente_id = ${dati.acquirenteId ?? null}::uuid, data_proposta = ${dati.dataProposta ?? null}::date,
            data_preliminare = ${dati.dataPreliminare ?? null}::date, data_rogito = ${dati.dataRogito ?? null}::date,
            note = ${dati.note ?? null}
          where id = ${unitaId} and operazione_id = ${operazioneId}
        `);
        if (toccate === 0) throw new ErroreDati("non_trovato", "Unità non trovata: forse è stata eliminata.");
        return { id: unitaId, codice: op.codice };
      }
      const nuova = await tx.una<{ id: string }>(sql`
        insert into public.unita (operazione_id, nome, mq, prezzo_atteso, prezzo_listino, stato, prezzo_vendita, acquirente_id,
          data_proposta, data_preliminare, data_rogito, note, posizione)
        values (
          ${operazioneId}, ${dati.nome}, ${dati.mq ?? null}, ${dati.prezzoAtteso ?? null}, ${dati.prezzoListino ?? null}, ${dati.stato},
          ${dati.prezzoVendita ?? null}, ${dati.acquirenteId ?? null}::uuid, ${dati.dataProposta ?? null}::date,
          ${dati.dataPreliminare ?? null}::date, ${dati.dataRogito ?? null}::date, ${dati.note ?? null},
          coalesce((select max(x.posizione) from public.unita x where x.operazione_id = ${operazioneId}), 0) + 1
        )
        returning id
      `);
      if (!nuova) throw new ErroreDati("sconosciuto");
      return { id: nuova.id, codice: op.codice };
    });
  } catch (errore) {
    if (errore instanceof ErroreDati && errore.codice === "doppione") {
      throw new ErroreDati("doppione", `In questa operazione c'è già un'unità «${dati.nome}»: dai un nome diverso.`);
    }
    throw errore;
  }
}

export async function eliminaUnita(utente: Utente, operazioneId: string, unitaId: string): Promise<{ nome: string }> {
  controllaIds(operazioneId, unitaId);
  return comeUtente(utente, async (tx) => {
    const riga = await tx.una<{ nome: string }>(sql`delete from public.unita where id = ${unitaId} and operazione_id = ${operazioneId} returning nome`);
    if (!riga) throw new ErroreDati("non_trovato", "Unità non trovata: forse è già stata eliminata.");
    return riga;
  });
}

// ─── Rubrica per le scelte ───────────────────────────────────────────────────────────────────────

/** Le persone della rubrica (non archiviate), più quelle già scelte anche se archiviate. */
export async function contattiPerScelta(utente: Utente, inclusi: readonly (string | null)[] = []): Promise<{ id: string; nome: string; categorie: string[] }[]> {
  if (!eInterno(utente.ruolo)) return [];
  const gia = inclusi.filter((id): id is string => typeof id === "string" && eUuid(id));
  return comeUtente(utente, (tx) =>
    tx.righe<{ id: string; nome: string; categorie: string[] }>(sql`
      select k.id, k.nome, k.categorie from public.contatti k
      where (not k.archiviato and k.anonimizzato_il is null) or k.id = any(${gia}::uuid[])
      order by k.nome
      limit 2000
    `),
  );
}

// ─── Parametri ───────────────────────────────────────────────────────────────────────────────────

export interface ParametriOperazione {
  /** L'imposta sull'utile in vigore (frazione); null se i parametri mancano o non sono validi. */
  impostaUtile: number | null;
  /** I gruppi in vigore che sono ancora di esempio (nomi leggibili). */
  diEsempio: string[];
  /** L'imposta sull'utile è ancora un valore di esempio. */
  impostaDiEsempio: boolean;
  mancanti: string | null;
}

/** I parametri che servono alla scheda: l'imposta sull'utile (mai una costante nel codice). */
export async function parametriOperazione(utente: Utente): Promise<ParametriOperazione> {
  if (!eInterno(utente.ruolo)) return { impostaUtile: null, diEsempio: [], impostaDiEsempio: false, mancanti: null };
  return comeUtente(utente, async (tx) => {
    try {
      const p = await parametriInVigore(tx);
      const imposta = numeroValido(p.conti.calcolo.impostaUtile);
      return {
        impostaUtile: imposta !== null && imposta >= 0 && imposta <= 1 ? imposta : null,
        diEsempio: p.diEsempio.map(nomeGruppo),
        impostaDiEsempio: p.diEsempio.includes("calcolo"),
        mancanti: null,
      };
    } catch (errore) {
      if (errore instanceof ParametriMancanti) return { impostaUtile: null, diEsempio: [], impostaDiEsempio: false, mancanti: errore.message };
      throw errore;
    }
  });
}

// ─── Prospetto di ripartizione ───────────────────────────────────────────────────────────────────

export interface DatiRipartizione {
  rendiconto: RendicontoOperazione;
  cassa: CassaOperazione;
  parametri: ParametriOperazione;
  calcolo: ProspettoCalcolato;
  /** Capitale per persona: posizioni firmate contro libro cassa, dove non coincidono. */
  differenzeCapitale: { contattoId: string; nome: string; posizioni: number; libroCassa: number }[];
  /** Posizioni in bozza: non entrano nel prospetto finché non sono firmate. */
  bozze: number;
}

/**
 * Il prospetto calcolato adesso: posizioni firmate (modulo investitori), spese pagate di tasca
 * come prestiti senza interessi, cassa del libro cassa (o scritta a mano), motore dei conti.
 */
export async function prospettoRipartizione(utente: Utente, operazioneId: string, cassaScritta: number | null): Promise<DatiRipartizione | null> {
  if (!eInterno(utente.ruolo) || !eUuid(operazioneId)) return null;
  const [rendiconto, cassa, parametri] = await Promise.all([
    rendicontoOperazione(utente, operazioneId),
    cassaOperazione(utente, operazioneId),
    parametriOperazione(utente),
  ]);
  if (!rendiconto || !cassa) return null;
  const firmate = rendiconto.posizioni.filter((p) => p.posizione.stato !== "bozza");
  const partecipanti = partecipantiRipartizione(rendiconto.posizioni);
  const calcolo = componiProspetto({
    partecipanti,
    prestitiDiTasca: cassa.prestitiDiTasca,
    libro: cassa.libro,
    cassaScritta,
    impostaUtile: parametri.impostaUtile,
  });
  const capitali = firmate.map((p) => ({
    contattoId: p.posizione.contattoId,
    nome: p.posizione.contattoNome,
    capitale: Math.max(0, centesimi(p.rendiconto.versato - p.rendiconto.restituito)),
  }));
  return {
    rendiconto,
    cassa,
    parametri,
    calcolo,
    differenzeCapitale: cassa.salvadanaio ? confrontoCapitali(capitali, cassa.apporti) : [],
    bozze: rendiconto.posizioni.length - firmate.length,
  };
}

export interface RipartizioneSalvata {
  id: string;
  versione: number;
  stato: "bozza" | "approvata";
  ricavi: number;
  costi: number;
  utile: number;
  prospetto: unknown;
  creatoIl: string;
  creatoDa: string | null;
  approvataIl: string | null;
  approvataDa: string | null;
}

/** Le versioni salvate del prospetto, dalla più recente. */
export async function ripartizioniSalvate(utente: Utente, operazioneId: string): Promise<RipartizioneSalvata[]> {
  if (!eInterno(utente.ruolo) || !eUuid(operazioneId)) return [];
  const righe = await comeUtente(utente, (tx) =>
    tx.righe<{
      id: string;
      versione: number;
      stato: string;
      ricavi: number;
      costi: number;
      utile: number;
      prospetto: unknown;
      creato_il: string;
      creato_da: string | null;
      approvata_il: string | null;
      approvata_da: string | null;
    }>(sql`
      select r.id, r.versione::int as versione, r.stato, r.ricavi::float8 as ricavi, r.costi::float8 as costi, r.utile::float8 as utile,
        r.prospetto, ${istante("r.creato_il")} as creato_il, pc.nome as creato_da,
        ${istante("r.approvata_il")} as approvata_il, pa.nome as approvata_da
      from public.ripartizioni r
      left join public.profili pc on pc.id = r.creato_da
      left join public.profili pa on pa.id = r.approvata_da
      where r.operazione_id = ${operazioneId}
      order by r.versione desc
    `),
  );
  return righe.map((r) => ({
    id: r.id,
    versione: intero(r.versione),
    stato: r.stato === "approvata" ? "approvata" : "bozza",
    ricavi: numero(r.ricavi) ?? 0,
    costi: numero(r.costi) ?? 0,
    utile: numero(r.utile) ?? 0,
    prospetto: r.prospetto,
    creatoIl: r.creato_il,
    creatoDa: r.creato_da,
    approvataIl: r.approvata_il,
    approvataDa: r.approvata_da,
  }));
}

/**
 * Salva il prospetto calcolato adesso come nuova versione (bozza). Si salva con l'operazione in
 * vendita o chiusa, con il libro cassa e almeno un partecipante, senza errori del motore.
 */
export async function salvaRipartizione(utente: Utente, operazioneId: string, cassaScritta: number | null, adesso: string): Promise<{ versione: number; codice: string }> {
  controllaIds(operazioneId);
  const dati = await prospettoRipartizione(utente, operazioneId, cassaScritta);
  if (!dati) throw new ErroreDati("non_trovato", NON_TROVATA);
  const { calcolo, cassa } = dati;
  if (!cassa.salvadanaio || !cassa.libro) {
    throw new ErroreDati("regola", "Senza il salvadanaio dell'operazione non c'è libro cassa: crealo dalla Cassa, poi salva il prospetto.");
  }
  if (!calcolo.input || !calcolo.risultato || calcolo.input.partecipanti.length === 0) {
    throw new ErroreDati("regola", "Nessuno da ripagare: servono posizioni firmate dei soci e degli investitori, o spese pagate di tasca.");
  }
  const errori = calcolo.risultato.controlli.filter((c) => c.livello === "errore").map((c) => c.messaggio);
  if (errori.length > 0) throw new ErroreDati("regola", `Il prospetto ha errori da sistemare: ${errori.slice(0, 2).join(" ")}`.slice(0, 290));
  const prospetto = prospettoDaSalvare(calcolo, {
    libro: cassa.libro,
    prestitiDiTasca: cassa.prestitiDiTasca,
    parametriEsempio: dati.parametri.impostaDiEsempio,
    calcolatoIl: adesso,
  });
  const ricavi = cassa.libro.incassato;
  const costi = cassa.libro.speso;
  return comeUtente(utente, async (tx) => {
    const op = await tx.una<{ codice: string; stato: string }>(sql`select o.codice, o.stato from public.operazioni o where o.id = ${operazioneId} for update`);
    if (!op) throw new ErroreDati("non_trovato", NON_TROVATA);
    if (!siSalvaIlProspetto(statoDa(op.stato))) {
      throw new ErroreDati("regola", `Il prospetto si salva con l'operazione in vendita o chiusa: ora è «${NOMI_STATI[statoDa(op.stato)]}».`);
    }
    const nuova = await tx.una<{ versione: number }>(sql`
      insert into public.ripartizioni (operazione_id, versione, prospetto, ricavi, costi, utile)
      values (
        ${operazioneId},
        coalesce((select max(r.versione) from public.ripartizioni r where r.operazione_id = ${operazioneId}), 0) + 1,
        ${JSON.stringify(prospetto)}::jsonb, ${ricavi}, ${costi}, ${centesimi(ricavi - costi)}
      )
      returning versione::int as versione
    `);
    if (!nuova) throw new ErroreDati("sconosciuto");
    return { versione: intero(nuova.versione), codice: op.codice };
  });
}

/**
 * Approva una versione: l'operazione deve essere chiusa, nessun'altra versione approvata, e il
 * motore di oggi deve dare lo stesso risultato sui dati salvati (lo controlla anche la pagina).
 */
export async function approvaRipartizione(utente: Utente, operazioneId: string, ripartizioneId: string): Promise<{ versione: number; codice: string }> {
  controllaIds(operazioneId, ripartizioneId);
  return comeUtente(utente, async (tx) => {
    const op = await tx.una<{ codice: string; stato: string }>(sql`select o.codice, o.stato from public.operazioni o where o.id = ${operazioneId} for update`);
    if (!op) throw new ErroreDati("non_trovato", NON_TROVATA);
    const r = await tx.una<{ versione: number; stato: string; prospetto: unknown }>(sql`
      select r.versione::int as versione, r.stato, r.prospetto from public.ripartizioni r where r.id = ${ripartizioneId} and r.operazione_id = ${operazioneId}
    `);
    if (!r) throw new ErroreDati("non_trovato", "Versione del prospetto non trovata: forse è stata eliminata.");
    if (r.stato === "approvata") throw new ErroreDati("regola", `La versione ${r.versione} è già approvata.`);
    if (op.stato !== "chiusa") throw new ErroreDati("regola", "Il prospetto si approva a operazione chiusa: prima chiudi l'operazione.");
    const altra = await tx.una<{ versione: number }>(sql`
      select r.versione::int as versione from public.ripartizioni r where r.operazione_id = ${operazioneId} and r.stato = 'approvata'
    `);
    if (altra) throw new ErroreDati("regola", `C'è già la versione ${altra.versione} approvata: annulla prima quell'approvazione.`);
    const letto = leggiProspetto(r.prospetto);
    if (letto.coerente !== true) {
      throw new ErroreDati("regola", "Questa versione non si rilegge col motore dei conti di oggi: salva una versione nuova e approva quella.");
    }
    const toccate = await tx.esegui(sql`
      update public.ripartizioni set stato = 'approvata', approvata_da = (select auth.uid()), approvata_il = now()
      where id = ${ripartizioneId} and operazione_id = ${operazioneId} and stato = 'bozza'
    `);
    if (toccate === 0) throw new ErroreDati("non_trovato", "Versione del prospetto non trovata: forse è stata eliminata.");
    return { versione: intero(r.versione), codice: op.codice };
  });
}

/** Rimette in bozza la versione approvata: solo l'amministratore (lo impone anche il database, 0016). */
export async function annullaApprovazione(utente: Utente, operazioneId: string, ripartizioneId: string): Promise<{ versione: number; codice: string }> {
  controllaIds(operazioneId, ripartizioneId);
  if (!utente.eAdmin) throw new ErroreDati("permesso", "L'approvazione del prospetto la annulla solo l'amministratore.");
  return comeUtente(utente, async (tx) => {
    const op = await richiediOperazione(tx, operazioneId);
    const r = await tx.una<{ versione: number }>(sql`
      update public.ripartizioni set stato = 'bozza', approvata_da = null, approvata_il = null
      where id = ${ripartizioneId} and operazione_id = ${operazioneId} and stato = 'approvata'
      returning versione::int as versione
    `);
    if (!r) throw new ErroreDati("non_trovato", "Versione approvata non trovata: forse l'approvazione è già stata annullata.");
    return { versione: intero(r.versione), codice: op.codice };
  });
}

/** Elimina una versione in bozza. Quella approvata resta: si annulla prima l'approvazione. */
export async function eliminaRipartizione(utente: Utente, operazioneId: string, ripartizioneId: string): Promise<{ versione: number }> {
  controllaIds(operazioneId, ripartizioneId);
  return comeUtente(utente, async (tx) => {
    const r = await tx.una<{ versione: number; stato: string }>(sql`
      select r.versione::int as versione, r.stato from public.ripartizioni r where r.id = ${ripartizioneId} and r.operazione_id = ${operazioneId}
    `);
    if (!r) throw new ErroreDati("non_trovato", "Versione del prospetto non trovata: forse è già stata eliminata.");
    if (r.stato === "approvata") throw new ErroreDati("regola", "La versione approvata non si elimina: annulla prima l'approvazione.");
    const toccate = await tx.esegui(sql`delete from public.ripartizioni where id = ${ripartizioneId} and operazione_id = ${operazioneId} and stato = 'bozza'`);
    if (toccate === 0) throw new ErroreDati("non_trovato", "Versione del prospetto non trovata: forse è già stata eliminata.");
    return { versione: intero(r.versione) };
  });
}
