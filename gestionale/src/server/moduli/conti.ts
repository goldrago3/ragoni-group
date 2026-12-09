// Il modulo «Calcolo ROI e Max veloce»: elenco e lettura dei calcoli salvati, salvataggio di un
// Calcolo ROI (preventivo o definitivo) e di un max veloce, eliminazione di una versione.
//
// Regole:
// - tutto gira con i permessi di chi chiede (comeUtente): calcoli, immobili e parametri li leggono
//   e li scrivono solo amministratore e soci con la seconda verifica (policy del database);
// - i conti li fa sempre il motore (@/conti) qui sul server, con i parametri in vigore: i numeri
//   del browser non si salvano mai;
// - ogni salvataggio è una versione nuova (ultima + 1 per immobile e tipo) e si porta dietro i
//   parametri usati e se erano di esempio;
// - offerta max e prezzo limite dell'immobile seguono le regole dello strumento MCP: un Calcolo ROI
//   li aggiorna se non sono scritti a mano, un max veloce solo se sono vuoti o già da un max veloce.
import "server-only";
import {
  calcolaCessionePreliminare,
  calcolaMaxVeloce,
  calcolaRoi,
  type Esito,
  type InputCalcoloRoi,
  type InputCessionePreliminare,
  type InputMaxVeloce,
  type ParametriCalcoloRoi,
  type ParametriMaxVeloce,
} from "@/conti";
import { limita, prezzoColonna, separaDati } from "@/app/(interno)/conti/risultato";
import { modelloLike, preparaRicerca } from "@/lib/ricerca";
import { comeUtente, type Utente } from "../contesto";
import { ErroreDati, sql, type Frammento, type Transazione } from "../db";
import { parametriInVigore } from "../parametri";
import { eInterno } from "../ruoli";

// ── Tipi ────────────────────────────────────────────────────────────────────────────────────────

export const TIPI_CALCOLO = ["preventivo", "definitivo", "veloce"] as const;
export type TipoCalcolo = (typeof TIPI_CALCOLO)[number];
export type TipoRoi = Exclude<TipoCalcolo, "veloce">;

/** L'esito salvato nella colonna: «incompleto» non si salva (D-011), la colonna resta vuota. */
export type EsitoSalvato = Exclude<Esito, "incompleto">;

export const ORDINI_CALCOLI = ["data", "immobile", "offerta", "roi"] as const;
export type OrdineCalcoli = (typeof ORDINI_CALCOLI)[number];

/** I gruppi di parametri che usa il Calcolo ROI. */
const GRUPPI_ROI = ["calcolo", "vendite", "imposte"] as const;

export interface RigaCalcolo {
  id: string;
  beneId: string;
  codice: string;
  /** Il nome leggibile dell'immobile: «Comune - Via civico (zona)». */
  nome: string;
  tipo: TipoCalcolo;
  versione: number;
  titolo: string | null;
  offertaMax: number | null;
  prezzoLimite: number | null;
  roiPeggiore: number | null;
  roiTarget: number | null;
  roeTarget: number | null;
  esito: EsitoSalvato | null;
  parametriEsempio: boolean;
  /** ISO 8601 in UTC. */
  creatoIl: string;
  autore: string | null;
  /** È la versione più alta del suo immobile e del suo tipo. */
  ultima: boolean;
}

export interface Calcolo extends RigaCalcolo {
  /** I dati come sono stati salvati: si leggono senza fidarsi della forma (JSON). */
  dati: unknown;
  parametri: unknown;
  risultato: unknown;
}

export interface FiltriCalcoli {
  tipo?: TipoCalcolo;
  /** «incompleto» = Calcolo ROI senza esito (mancano dati o parametri). */
  esito?: Esito;
  beneId?: string;
  testo?: string;
  soloUltime?: boolean;
  ordina?: OrdineCalcoli;
  verso?: "asc" | "desc";
  pagina?: number;
  perPagina?: number;
}

export interface ElencoCalcoli {
  righe: RigaCalcolo[];
  totale: number;
  /** Quanti calcoli per esito, con gli altri filtri (non quello sull'esito); «veloce» a parte. */
  conteggi: Record<Esito | "veloce", number>;
}

export interface BeneCalcolo {
  id: string;
  codice: string;
  nome: string;
  canale: string;
  zona: string | null;
  link: string | null;
  tipologia: string | null;
  mqCommerciali: number | null;
  mqNetti: number | null;
  mqBalconi: number | null;
  mqLordi: number | null;
  mqGiardino: number | null;
  unitaIniziali: number | null;
  rendita: number | null;
  offertaMax: number | null;
  prezzoLimite: number | null;
  fonteMax: "veloce" | "calcolo" | "manuale" | null;
  maxAggiornatoIl: string | null;
}

// È anche la forma della riga letta dal database: un alias di tipo, non un'interfaccia, perché le
// righe devono essere assegnabili a Record<string, unknown>.
export type BeneBreve = {
  id: string;
  codice: string;
  nome: string;
  canale: string;
  /** Quanti calcoli salvati ha. */
  calcoli: number;
};

export interface ParametriModulo {
  calcoloRoi: ParametriCalcoloRoi;
  maxVeloce: ParametriMaxVeloce;
  /** Sono ancora i valori di esempio della migrazione: le pagine lo dicono chiaramente. */
  esempio: { calcoloRoi: boolean; maxVeloce: boolean };
}

/** Che cosa è successo a offerta max e prezzo limite dell'immobile dopo un salvataggio. */
export type EsitoBene =
  | "aggiornato"
  /** Il Calcolo ROI non tocca i valori scritti a mano. */
  | "manuale"
  /** Il max veloce non tocca valori che vengono da un Calcolo ROI o scritti a mano. */
  | "fonte_diversa"
  /** Il calcolo non ha un'offerta max (dati mancanti, oppure non regge): l'immobile resta com'era. */
  | "senza_offerta";

export interface CalcoloSalvato {
  id: string;
  tipo: TipoCalcolo;
  versione: number;
  beneId: string;
  codice: string;
  offertaMax: number | null;
  prezzoLimite: number | null;
  /** Null per il max veloce. */
  esito: Esito | null;
  parametriEsempio: boolean;
  bene: EsitoBene;
}

export interface RichiestaCalcoloRoi {
  beneId: string;
  tipo: TipoRoi;
  titolo: string | null;
  input: InputCalcoloRoi;
  cessione: InputCessionePreliminare | null;
}

export interface RichiestaMaxVeloce {
  beneId: string;
  input: InputMaxVeloce;
}

export interface CalcoloEliminato {
  beneId: string;
  codice: string;
  tipo: TipoCalcolo;
  versione: number;
  /** Offerta max e prezzo limite dell'immobile sono stati rimessi in linea con i calcoli rimasti. */
  beneRiallineato: boolean;
}

// ── Aiuti puri ──────────────────────────────────────────────────────────────────────────────────

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function eUuid(valore: string | null | undefined): valore is string {
  return typeof valore === "string" && UUID.test(valore);
}

// ── Chi può ─────────────────────────────────────────────────────────────────────────────────────

/**
 * Calcoli e parametri sono solo di amministratore e soci con la seconda verifica, e le policy del
 * database lo garantiscono comunque. Ma gli immobili dei cantieri li leggono anche collaboratori e
 * clienti (policy beni_lettura_cantiere): le funzioni del modulo si fermano prima, così nessuno
 * vede da qui un immobile, nemmeno uno dei suoi.
 */
export function puoUsareIConti(utente: Utente): boolean {
  return eInterno(utente.ruolo) && utente.aal === "aal2";
}

const NIENTE_PERMESSO = "Calcoli e parametri sono solo di amministratore e soci, con la seconda verifica.";

function richiediConti(utente: Utente): void {
  if (!puoUsareIConti(utente)) throw new ErroreDati("permesso", NIENTE_PERMESSO);
}

function conteggiVuoti(): ElencoCalcoli["conteggi"] {
  return { in_target: 0, borderline: 0, sotto_target: 0, incompleto: 0, veloce: 0 };
}

// ── Lettura ─────────────────────────────────────────────────────────────────────────────────────

type RigaDb = {
  id: string;
  bene_id: string;
  codice: string;
  nome: string;
  tipo: TipoCalcolo;
  versione: number;
  titolo: string | null;
  offerta_max: number | null;
  prezzo_limite: number | null;
  roi_peggiore: number | null;
  roi_target: number | null;
  roe_target: number | null;
  esito: EsitoSalvato | null;
  parametri_esempio: boolean;
  creato_il: string;
  autore: string | null;
  ultima: boolean;
};

/** Le colonne di un calcolo con il suo immobile e chi l'ha fatto (alias: c, b, p). */
const COLONNE = sql`
  c.id::text as id, c.bene_id::text as bene_id, b.codice, b.nome, c.tipo, c.versione, c.titolo,
  c.offerta_max::float8 as offerta_max, c.prezzo_limite::float8 as prezzo_limite,
  c.roi_peggiore::float8 as roi_peggiore, c.roi_target::float8 as roi_target, c.roe_target::float8 as roe_target,
  c.esito, c.parametri_esempio,
  to_char(c.creato_il at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"') as creato_il,
  p.nome as autore,
  c.versione = (select max(u.versione) from public.calcoli u where u.bene_id = c.bene_id and u.tipo = c.tipo) as ultima`;

const DA = sql`
  from public.calcoli c
  join public.beni b on b.id = c.bene_id
  left join public.profili p on p.id = c.creato_da`;

function rigaDa(r: RigaDb): RigaCalcolo {
  return {
    id: r.id,
    beneId: r.bene_id,
    codice: r.codice,
    nome: r.nome,
    tipo: r.tipo,
    versione: Number(r.versione),
    titolo: r.titolo,
    offertaMax: r.offerta_max,
    prezzoLimite: r.prezzo_limite,
    roiPeggiore: r.roi_peggiore,
    roiTarget: r.roi_target,
    roeTarget: r.roe_target,
    esito: r.esito,
    parametriEsempio: r.parametri_esempio,
    creatoIl: r.creato_il,
    autore: r.autore,
    ultima: r.ultima,
  };
}

/** La ricerca a parole sull'immobile (nome, codice, link): come la ricerca globale. */
function condizioneRicerca(testo: string, alias: "b"): Frammento | null {
  const { termini, codice } = preparaRicerca(testo);
  const colonna = sql.grezzo(`${alias}.testo_ricerca`);
  const parole = termini.length > 0 ? sql.unisci(termini.map((t) => sql`${colonna} like ${modelloLike(t)}`), " and ") : null;
  const perCodice = codice ? sql`${sql.grezzo(`${alias}.codice`)} = ${codice}` : null;
  if (parole && perCodice) return sql`(${perCodice} or (${parole}))`;
  return parole ?? perCodice;
}

function condizioni(filtri: FiltriCalcoli, conEsito: boolean): Frammento[] {
  const parti: Frammento[] = [];
  if (filtri.tipo) parti.push(sql`c.tipo = ${filtri.tipo}`);
  if (filtri.beneId !== undefined) parti.push(eUuid(filtri.beneId) ? sql`c.bene_id = ${filtri.beneId}` : sql`false`);
  if (conEsito && filtri.esito) {
    parti.push(filtri.esito === "incompleto" ? sql`c.esito is null and c.tipo <> 'veloce'` : sql`c.esito = ${filtri.esito}`);
  }
  if (filtri.soloUltime) {
    parti.push(sql`c.versione = (select max(u.versione) from public.calcoli u where u.bene_id = c.bene_id and u.tipo = c.tipo)`);
  }
  if (filtri.testo) {
    const ricerca = condizioneRicerca(filtri.testo, "b");
    if (ricerca) parti.push(ricerca);
  }
  return parti;
}

function dove(parti: Frammento[]): Frammento {
  return parti.length > 0 ? sql`where ${sql.unisci(parti, " and ")}` : sql.vuoto;
}

const COLONNE_ORDINE: Record<OrdineCalcoli, string> = {
  data: "c.creato_il",
  immobile: "b.codice",
  offerta: "c.offerta_max",
  roi: "c.roi_peggiore",
};

/** I calcoli salvati, filtrati, ordinati e a pagine. Chi non è interno ottiene un elenco vuoto. */
export async function elencoCalcoli(utente: Utente, filtri: FiltriCalcoli = {}): Promise<ElencoCalcoli> {
  if (!puoUsareIConti(utente)) return { righe: [], totale: 0, conteggi: conteggiVuoti() };
  const perPagina = Math.min(Math.max(Math.trunc(filtri.perPagina ?? 25), 1), 100);
  const pagina = Math.max(Math.trunc(filtri.pagina ?? 1), 1);
  const ordine = COLONNE_ORDINE[filtri.ordina ?? "data"];
  const colonna = sql.colonna(ordine, Object.values(COLONNE_ORDINE));
  const filtro = dove(condizioni(filtri, true));
  return comeUtente(utente, async (tx) => {
    const righe = await tx.righe<RigaDb>(sql`
      select ${COLONNE} ${DA} ${filtro}
      order by ${colonna} ${sql.direzione(filtri.verso ?? "desc")} nulls last, c.creato_il desc, c.id
      limit ${perPagina} offset ${(pagina - 1) * perPagina}
    `);
    const conta = await tx.una<{ totale: number }>(sql`select count(*)::int as totale ${DA} ${filtro}`);
    const gruppi = await tx.righe<{ chiave: Esito | "veloce"; quanti: number }>(sql`
      select case when c.esito is not null then c.esito when c.tipo = 'veloce' then 'veloce' else 'incompleto' end as chiave,
        count(*)::int as quanti
      ${DA} ${dove(condizioni(filtri, false))}
      group by 1
    `);
    const conteggi = conteggiVuoti();
    for (const gruppo of gruppi) conteggi[gruppo.chiave] = gruppo.quanti;
    return { righe: righe.map(rigaDa), totale: conta?.totale ?? 0, conteggi };
  });
}

/** Gli immobili che hanno almeno un calcolo (per il filtro dell'elenco). */
export async function beniConCalcoli(utente: Utente): Promise<BeneBreve[]> {
  if (!puoUsareIConti(utente)) return [];
  return comeUtente(utente, (tx) =>
    tx.righe<BeneBreve>(sql`
      select b.id::text as id, b.codice, b.nome, b.canale, count(c.id)::int as calcoli
      from public.beni b join public.calcoli c on c.bene_id = b.id
      group by b.id, b.codice, b.nome, b.canale
      order by b.codice
      limit 1000
    `),
  );
}

/** Un calcolo salvato con i suoi dati, parametri e risultato. Null se non c'è o non si può vedere. */
export async function calcoloDaId(utente: Utente, id: string): Promise<Calcolo | null> {
  if (!eUuid(id) || !puoUsareIConti(utente)) return null;
  return comeUtente(utente, async (tx) => {
    const r = await tx.una<RigaDb & { dati: unknown; parametri: unknown; risultato: unknown }>(sql`
      select ${COLONNE}, c.dati, c.parametri, c.risultato ${DA} where c.id = ${id}
    `);
    return r ? { ...rigaDa(r), dati: r.dati, parametri: r.parametri, risultato: r.risultato } : null;
  });
}

/** Tutte le versioni dei calcoli di un immobile, dalla più recente. */
export async function versioniDelBene(utente: Utente, beneId: string): Promise<RigaCalcolo[]> {
  if (!eUuid(beneId) || !puoUsareIConti(utente)) return [];
  return comeUtente(utente, async (tx) => {
    const righe = await tx.righe<RigaDb>(sql`
      select ${COLONNE} ${DA} where c.bene_id = ${beneId}
      order by c.creato_il desc, c.versione desc
      limit 200
    `);
    return righe.map(rigaDa);
  });
}

/** I dati di un immobile che servono al calcolo (superfici, rendita, link) e i suoi max. */
export async function beneDaId(utente: Utente, id: string): Promise<BeneCalcolo | null> {
  if (!eUuid(id) || !puoUsareIConti(utente)) return null;
  return comeUtente(utente, async (tx) => {
    const r = await tx.una<{
      id: string;
      codice: string;
      nome: string;
      canale: string;
      zona: string | null;
      link: string | null;
      tipologia: string | null;
      mq_commerciali: number | null;
      mq_netti: number | null;
      mq_balconi: number | null;
      mq_lordi: number | null;
      mq_giardino: number | null;
      unita_iniziali: number | null;
      rendita: number | null;
      offerta_max: number | null;
      prezzo_limite: number | null;
      fonte_max: BeneCalcolo["fonteMax"];
      max_aggiornato_il: string | null;
    }>(sql`
      select id::text as id, codice, nome, canale, zona, link, tipologia,
        mq_commerciali::float8 as mq_commerciali, mq_netti::float8 as mq_netti, mq_balconi::float8 as mq_balconi,
        mq_lordi::float8 as mq_lordi, mq_giardino::float8 as mq_giardino, unita_iniziali,
        rendita::float8 as rendita, offerta_max::float8 as offerta_max, prezzo_limite::float8 as prezzo_limite, fonte_max,
        to_char(max_aggiornato_il at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"') as max_aggiornato_il
      from public.beni where id = ${id}
    `);
    if (!r) return null;
    return {
      id: r.id,
      codice: r.codice,
      nome: r.nome,
      canale: r.canale,
      zona: r.zona,
      link: r.link,
      tipologia: r.tipologia,
      mqCommerciali: r.mq_commerciali,
      mqNetti: r.mq_netti,
      mqBalconi: r.mq_balconi,
      mqLordi: r.mq_lordi,
      mqGiardino: r.mq_giardino,
      unitaIniziali: r.unita_iniziali === null ? null : Number(r.unita_iniziali),
      rendita: r.rendita,
      offertaMax: r.offerta_max,
      prezzoLimite: r.prezzo_limite,
      fonteMax: r.fonte_max,
      maxAggiornatoIl: r.max_aggiornato_il,
    };
  });
}

/**
 * Gli immobili da scegliere per un calcolo: con un testo, quelli che lo contengono (parole in
 * qualsiasi ordine o codice breve); senza, i più recenti.
 */
export async function cercaBeni(utente: Utente, testo: string, limite = 30): Promise<BeneBreve[]> {
  if (!puoUsareIConti(utente)) return [];
  const ricerca = testo.trim() ? condizioneRicerca(testo, "b") : null;
  const quanti = Math.min(Math.max(Math.trunc(limite), 1), 1000);
  return comeUtente(utente, (tx) =>
    tx.righe<BeneBreve>(sql`
      select b.id::text as id, b.codice, b.nome, b.canale,
        (select count(*)::int from public.calcoli c where c.bene_id = b.id) as calcoli
      from public.beni b
      ${ricerca ? sql`where ${ricerca}` : sql.vuoto}
      order by ${testo.trim() ? sql`b.codice` : sql`b.aggiornato_il desc, b.codice`}
      limit ${quanti}
    `),
  );
}

/** I parametri in vigore che servono al modulo (per l'anteprima nel browser e per le pagine). */
export async function parametriConti(utente: Utente): Promise<ParametriModulo> {
  richiediConti(utente);
  return comeUtente(utente, async (tx) => {
    const parametri = await parametriInVigore(tx);
    return {
      calcoloRoi: { calcolo: parametri.conti.calcolo, vendite: parametri.conti.vendite, imposte: parametri.conti.imposte },
      maxVeloce: parametri.conti.maxVeloce,
      esempio: {
        calcoloRoi: GRUPPI_ROI.some((gruppo) => parametri.diEsempio.includes(gruppo)),
        maxVeloce: parametri.diEsempio.includes("max_veloce"),
      },
    };
  });
}

// ── Scrittura ───────────────────────────────────────────────────────────────────────────────────

const IMMOBILE_NON_TROVATO = "Immobile non trovato: forse è stato cancellato, oppure non hai il permesso di vederlo.";

/**
 * L'immobile su cui si salva, bloccato fino alla fine della transazione: due salvataggi insieme
 * sullo stesso immobile non prendono lo stesso numero di versione. Chi non può modificarlo non lo
 * trova (le policy valgono anche qui).
 */
async function bloccaBene(tx: Transazione, beneId: string): Promise<{ id: string; codice: string; fonte_max: string | null }> {
  const bene = eUuid(beneId)
    ? await tx.una<{ id: string; codice: string; fonte_max: string | null }>(sql`
        select id::text as id, codice, fonte_max from public.beni where id = ${beneId} for no key update
      `)
    : null;
  if (!bene) throw new ErroreDati("non_trovato", IMMOBILE_NON_TROVATO);
  return bene;
}

function prossimaVersione(beneId: string, tipo: TipoCalcolo): Frammento {
  return sql`coalesce((select max(versione) from public.calcoli where bene_id = ${beneId} and tipo = ${tipo}), 0) + 1`;
}

/**
 * Il blocco sull'immobile mette in fila i salvataggi del gestionale, non quelli dello strumento MCP
 * o delle aste: se uno di quelli prende lo stesso numero di versione nello stesso istante, il
 * database rifiuta il doppione. Si dice che cosa è successo, invece di «esiste già».
 */
async function conVersioneLibera<T>(lavoro: () => Promise<T>): Promise<T> {
  try {
    return await lavoro();
  } catch (errore) {
    if (errore instanceof ErroreDati && errore.codice === "doppione") {
      throw new ErroreDati("doppione", "Nello stesso momento è stata salvata un'altra versione di questo immobile: riprova a salvare.");
    }
    throw errore;
  }
}

/** Salva un Calcolo ROI dentro una transazione già aperta (serve anche alla copia come definitivo). */
async function salvaRoi(tx: Transazione, richiesta: RichiestaCalcoloRoi): Promise<CalcoloSalvato> {
  const bene = await bloccaBene(tx, richiesta.beneId);
  const parametri = await parametriInVigore(tx);
  const parametriRoi: ParametriCalcoloRoi = {
    calcolo: parametri.conti.calcolo,
    vendite: parametri.conti.vendite,
    imposte: parametri.conti.imposte,
  };
  const risultato = calcolaRoi(richiesta.input, parametriRoi);
  const cessione = richiesta.cessione ? calcolaCessionePreliminare(richiesta.cessione) : null;
  const esempio = GRUPPI_ROI.some((gruppo) => parametri.diEsempio.includes(gruppo));
  const dati = richiesta.cessione ? { ...richiesta.input, cessione: richiesta.cessione } : richiesta.input;
  const offertaMax = prezzoColonna(risultato.offertaMax);
  const prezzoLimite = prezzoColonna(risultato.prezzoLimite);
  const titolo = richiesta.titolo?.trim().slice(0, 120) || null;

  const riga = await tx.una<{ id: string; versione: number }>(sql`
    insert into public.calcoli (bene_id, tipo, versione, titolo, dati, parametri, risultato, parametri_esempio,
      offerta_max, prezzo_limite, roi_peggiore, roi_target, roe_target, esito)
    values (${bene.id}, ${richiesta.tipo}, ${prossimaVersione(bene.id, richiesta.tipo)}, ${titolo},
      ${JSON.stringify(dati)}::jsonb, ${JSON.stringify(parametriRoi)}::jsonb,
      ${JSON.stringify({ ...risultato, cessione })}::jsonb, ${esempio},
      ${offertaMax}, ${prezzoLimite},
      ${limita(risultato.scenari.peggiore.roi)}, ${limita(risultato.scenari.target.roi)},
      ${limita(risultato.scenari.target.roeAnnuo)},
      ${risultato.esito === "incompleto" ? null : risultato.esito})
    returning id::text as id, versione
  `);
  if (!riga) throw new ErroreDati("permesso");

  let esitoBene: EsitoBene = "senza_offerta";
  if (offertaMax !== null) {
    const toccate = await tx.esegui(sql`
      update public.beni
      set offerta_max = ${offertaMax}, prezzo_limite = ${prezzoLimite}, fonte_max = 'calcolo', max_aggiornato_il = now()
      where id = ${bene.id} and fonte_max is distinct from 'manuale'
    `);
    esitoBene = toccate > 0 ? "aggiornato" : "manuale";
  }
  return {
    id: riga.id,
    tipo: richiesta.tipo,
    versione: Number(riga.versione),
    beneId: bene.id,
    codice: bene.codice,
    offertaMax,
    prezzoLimite,
    esito: risultato.esito,
    parametriEsempio: esempio,
    bene: esitoBene,
  };
}

/**
 * Salva un Calcolo ROI come nuova versione: il server rifà tutti i conti con i parametri in vigore,
 * salva dati, parametri e risultato, poi aggiorna offerta max e prezzo limite dell'immobile (fonte
 * «calcolo») se non sono scritti a mano.
 */
export async function salvaCalcoloRoi(utente: Utente, richiesta: RichiestaCalcoloRoi): Promise<CalcoloSalvato> {
  richiediConti(utente);
  return conVersioneLibera(() => comeUtente(utente, (tx) => salvaRoi(tx, richiesta)));
}

/**
 * «Salva come Definitivo»: gli stessi dati di un calcolo salvato diventano la versione successiva
 * del definitivo, ricalcolata con i parametri in vigore oggi.
 */
export async function salvaComeDefinitivo(utente: Utente, calcoloId: string): Promise<CalcoloSalvato> {
  richiediConti(utente);
  return conVersioneLibera(() => comeUtente(utente, async (tx) => {
    const origine = eUuid(calcoloId)
      ? await tx.una<{ bene_id: string; tipo: TipoCalcolo; titolo: string | null; dati: unknown }>(sql`
          select bene_id::text as bene_id, tipo, titolo, dati from public.calcoli where id = ${calcoloId}
        `)
      : null;
    if (!origine) throw new ErroreDati("non_trovato", "Calcolo non trovato.");
    if (origine.tipo === "veloce") {
      throw new ErroreDati("regola", "Un max veloce non diventa un definitivo: prima si fa il Calcolo ROI completo.");
    }
    const { input, cessione } = separaDati(origine.dati);
    return salvaRoi(tx, { beneId: origine.bene_id, tipo: "definitivo", titolo: origine.titolo, input, cessione });
  }));
}

/**
 * Salva un max veloce su un immobile: il server lo ricalcola con i parametri in vigore e scrive una
 * riga «veloce». Offerta max e prezzo limite dell'immobile (l'estremo prudente: lavori al massimo)
 * cambiano solo se sono vuoti o vengono già da un max veloce, come nello strumento MCP.
 */
export async function salvaMaxVeloce(utente: Utente, richiesta: RichiestaMaxVeloce): Promise<CalcoloSalvato> {
  richiediConti(utente);
  return conVersioneLibera(() => comeUtente(utente, async (tx) => {
    const bene = await bloccaBene(tx, richiesta.beneId);
    const parametri = await parametriInVigore(tx);
    const risultato = calcolaMaxVeloce(richiesta.input, parametri.conti.maxVeloce);
    const errore = risultato.controlli.find((controllo) => controllo.livello === "errore");
    if (errore) throw new ErroreDati("regola", `Il max veloce non si calcola: ${errore.messaggio}`);

    const prudente = risultato.conLavoriMassimi;
    const offertaMax = prezzoColonna(prudente?.prezzoMax ?? null);
    const prezzoLimite = prezzoColonna(prudente?.prezzoLimite ?? null);
    const esempio = parametri.diEsempio.includes("max_veloce");
    const riga = await tx.una<{ id: string; versione: number }>(sql`
      insert into public.calcoli (bene_id, tipo, versione, dati, parametri, risultato, parametri_esempio, offerta_max, prezzo_limite)
      values (${bene.id}, 'veloce', ${prossimaVersione(bene.id, "veloce")},
        ${JSON.stringify(richiesta.input)}::jsonb, ${JSON.stringify(parametri.conti.maxVeloce)}::jsonb,
        ${JSON.stringify(risultato)}::jsonb, ${esempio}, ${offertaMax}, ${prezzoLimite})
      returning id::text as id, versione
    `);
    if (!riga) throw new ErroreDati("permesso");

    let esitoBene: EsitoBene = "senza_offerta";
    if (offertaMax !== null) {
      const toccate = await tx.esegui(sql`
        update public.beni
        set offerta_max = ${offertaMax}, prezzo_limite = ${prezzoLimite}, fonte_max = 'veloce', max_aggiornato_il = now()
        where id = ${bene.id} and (fonte_max is null or fonte_max = 'veloce')
      `);
      esitoBene = toccate > 0 ? "aggiornato" : "fonte_diversa";
    }
    return {
      id: riga.id,
      tipo: "veloce",
      versione: Number(riga.versione),
      beneId: bene.id,
      codice: bene.codice,
      offertaMax,
      prezzoLimite,
      esito: null,
      parametriEsempio: esempio,
      bene: esitoBene,
    };
  }));
}

/**
 * Rimette offerta max e prezzo limite dell'immobile come se il calcolo tolto non ci fosse mai
 * stato: l'ultimo Calcolo ROI con un'offerta max, altrimenti l'ultimo max veloce che regge,
 * altrimenti vuoti. Solo se venivano da un calcolo: i valori scritti a mano non si toccano.
 */
async function riallineaBene(tx: Transazione, beneId: string): Promise<boolean> {
  const ultimo = await tx.una<{ offerta_max: number; prezzo_limite: number | null; fonte: "calcolo" | "veloce" }>(sql`
    select offerta_max::float8 as offerta_max, prezzo_limite::float8 as prezzo_limite,
      case when tipo = 'veloce' then 'veloce' else 'calcolo' end as fonte
    from public.calcoli
    where bene_id = ${beneId} and offerta_max is not null
    order by (tipo = 'veloce'), creato_il desc, versione desc
    limit 1
  `);
  const offerta = ultimo?.offerta_max ?? null;
  const limite = ultimo?.prezzo_limite ?? null;
  const fonte = ultimo?.fonte ?? null;
  const toccate = await tx.esegui(sql`
    update public.beni
    set offerta_max = ${offerta}::numeric, prezzo_limite = ${limite}::numeric, fonte_max = ${fonte}::text, max_aggiornato_il = now()
    where id = ${beneId} and fonte_max in ('calcolo', 'veloce')
      and (offerta_max is distinct from ${offerta}::numeric or prezzo_limite is distinct from ${limite}::numeric
        or fonte_max is distinct from ${fonte}::text)
  `);
  return toccate > 0;
}

/** Elimina una versione di un calcolo e rimette in linea offerta max e prezzo limite dell'immobile. */
export async function eliminaCalcolo(utente: Utente, calcoloId: string): Promise<CalcoloEliminato> {
  richiediConti(utente);
  return comeUtente(utente, async (tx) => {
    const calcolo = eUuid(calcoloId)
      ? await tx.una<{ bene_id: string; tipo: TipoCalcolo; versione: number }>(sql`
          select bene_id::text as bene_id, tipo, versione from public.calcoli where id = ${calcoloId}
        `)
      : null;
    if (!calcolo) throw new ErroreDati("non_trovato", "Calcolo non trovato: forse è già stato eliminato.");
    const bene = await bloccaBene(tx, calcolo.bene_id);
    const tolte = await tx.esegui(sql`delete from public.calcoli where id = ${calcoloId}`);
    if (tolte === 0) throw new ErroreDati("permesso");
    const beneRiallineato = await riallineaBene(tx, bene.id);
    return { beneId: bene.id, codice: bene.codice, tipo: calcolo.tipo, versione: Number(calcolo.versione), beneRiallineato };
  });
}
