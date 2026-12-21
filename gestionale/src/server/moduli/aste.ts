// Aste: i dati del modulo (lotti vivi e watchlist, censimento, archivio esiti, calendario) e le
// scritture (nuovo lotto, inserimento rapido col max veloce, passaggi del censimento, esito della
// gara). Tutto con comeUtente: valgono le policy RLS, quindi i lotti li leggono e li scrivono solo
// amministratore e soci con la seconda verifica; per gli altri gli elenchi sono vuoti e le
// scritture falliscono. I conti vengono da @/conti; offerta minima, ribasso e max veloce dai
// parametri in vigore, mai da costanti nel codice.
import "server-only";
import { z } from "zod";
import {
  calcolaMaxVeloce,
  euroMqAllaMinima,
  statisticheEsitiAste,
  analizzaEsitoAsta,
  offertaMinimaDaBase,
  prossimoEsperimento,
  triageAsta,
  type AnalisiEsitoAsta,
  type ParametriMaxVeloce,
  type RisultatoTriageAsta,
  type StatisticheEsitiAste,
} from "@/conti";
import {
  CENSIMENTI,
  CENSIMENTI_INIZIALI,
  COSE_FATTE,
  ESITI,
  ESITI_AGGIUDICATI,
  ESITI_RINVIO,
  ESITI_SVOLTI,
  FONTI_MAX,
  inCorsa,
  MODALITA,
  NOMI_ESITO,
  OCCUPAZIONI,
  ordinale,
  SEGUITI,
  STATI_APERTI,
  STATI_CHIUSI,
  STATI_LOTTO,
  type Censimento,
  type CosaFatta,
  type EsitoGara,
  type FonteMax,
  type Modalita,
  type Occupazione,
  type Seguito,
  type StatoLotto,
  type TipoScadenza,
} from "@/app/(interno)/aste/_parti/regole";
import { dataIso, formatoData } from "@/lib/formato";
import { normalizzaLink } from "@/lib/link";
import { campo } from "@/lib/moduli";
import { modelloLike, preparaRicerca } from "@/lib/ricerca";
import { aggiungiNoteMie, CON_RISERVATI, scriviMax, scriviNoteMie } from "../beni-riservati";
import { comeUtente, type Utente } from "../contesto";
import { ErroreDati, sql, type Frammento, type Transazione } from "../db";
import { ParametriMancanti, parametriInVigore, type ParametriAste } from "../parametri";

// ── Tipi ────────────────────────────────────────────────────────────────────────────────────────

export interface PersonaLotto {
  id: string;
  nome: string;
  /** Per chiamare dal telefono: custode e delegato fissano le visite. */
  telefono: string | null;
}

/** Un lotto con il suo bene: nome e codice del bene sono quelli di tutto il gestionale. */
export interface Lotto {
  id: string;
  beneId: string;
  /** Codice breve del bene: AS-010. */
  codice: string;
  /** «Comune - Via civico (zona)». */
  nome: string;
  comune: string;
  via: string | null;
  civico: string | null;
  interno: string | null;
  zona: string | null;
  /** L'avviso di vendita o la scheda della procedura. */
  link: string | null;
  mq: number | null;
  occupazione: Occupazione | null;
  /** Il nostro prezzo max e il prezzo limite (dal max veloce o dal Calcolo ROI). */
  offertaMax: number | null;
  prezzoLimite: number | null;
  fonteMax: FonteMax | null;
  maxAggiornatoIl: string | null;
  noteMie: string | null;
  tribunale: string | null;
  rge: string | null;
  numeroLotto: string | null;
  delegato: PersonaLotto | null;
  custode: PersonaLotto | null;
  esperimento: number;
  prezzoBase: number | null;
  offertaMinima: number | null;
  rilancioMinimo: number | null;
  /** In punti percentuali, come nell'avviso: 10 = 10%. */
  cauzionePercentuale: number | null;
  /** Istanti in formato ISO; le date senza ora come AAAA-MM-GG. */
  termineOfferte: string | null;
  dataAsta: string | null;
  modalita: Modalita | null;
  visitaEntro: string | null;
  visita: string | null;
  censimento: Censimento;
  stato: StatoLotto;
  prossimaMossa: string | null;
  quando: string | null;
  motivoScarto: string | null;
  creatoIl: string;
  aggiornatoIl: string;
}

export interface LottoConConti extends Lotto {
  triage: RisultatoTriageAsta;
  /** € al mq all'offerta minima. */
  euroMqMinima: number | null;
  /** L'esperimento in cui l'offerta minima entra nel limite, se ogni asta prima va deserta. */
  esperimentoDiRientro: number | null;
}

/** I parametri che il modulo usa. Se mancano, i conti che ne dipendono restano «mancanti». */
export interface ParametriModulo {
  aste: ParametriAste | null;
  maxVeloce: ParametriMaxVeloce | null;
  /** Gruppi ancora coi valori di esempio della migrazione: le pagine lo dicono accanto ai numeri. */
  diEsempio: { aste: boolean; maxVeloce: boolean };
  /** Il messaggio se mancano dei gruppi di parametri. */
  mancano: string | null;
}

export interface EsitoRegistrato {
  id: string;
  lottoId: string;
  beneId: string;
  codice: string;
  nome: string;
  esperimento: number;
  /** AAAA-MM-GG. */
  dataAsta: string;
  prezzoBase: number | null;
  offertaMinima: number | null;
  nostroMax: number | null;
  nostroLimite: number | null;
  cosaAbbiamoFatto: CosaFatta;
  nostraOfferta: number | null;
  esito: EsitoGara;
  prezzoAggiudicazione: number | null;
  offerenti: number | null;
  mq: number | null;
  note: string | null;
  analisi: AnalisiEsitoAsta;
}

export interface SchedaLotto {
  lotto: LottoConConti;
  esiti: EsitoRegistrato[];
  parametri: ParametriModulo;
  /** Tecnico e pratiche dell'ultimo max veloce salvato: si ripropongono nel ricalcolo. */
  praticheUltimoVeloce: number | null;
}

export type { TipoScadenza };

export interface VoceCalendario {
  chiave: string;
  lottoId: string;
  beneId: string;
  codice: string;
  nome: string;
  tipo: TipoScadenza;
  /** Il giorno a Roma, AAAA-MM-GG. */
  giorno: string;
  /** L'ora esatta (ISO) se la scadenza ne ha una; null per le date senza ora. */
  istante: string | null;
  censimento: Censimento;
  stato: StatoLotto;
  offertaMinima: number | null;
  /** Il testo della prossima mossa, per le voci «mossa». */
  testo: string | null;
}

export interface GiornoCalendario {
  giorno: string;
  voci: VoceCalendario[];
}

export interface OpzioniContatti {
  delegati: { valore: string; etichetta: string }[];
  custodi: { valore: string; etichetta: string }[];
}

// ── Lettura delle righe ───────────────────────────────────────────────────────────────────────

/** Un numero dal database (numeric arriva come testo), o null se manca. Mai zero al posto del vuoto. */
function numero(valore: unknown): number | null {
  if (valore === null || valore === undefined || valore === "") return null;
  const n = typeof valore === "number" ? valore : Number(valore);
  return Number.isFinite(n) ? n : null;
}

function tra<T extends string>(valori: readonly T[], valore: unknown): T | null {
  return valori.find((v) => v === valore) ?? null;
}

type RigaLotto = {
  id: string;
  bene_id: string;
  codice: string;
  nome: string;
  comune: string;
  via: string | null;
  civico: string | null;
  interno: string | null;
  zona: string | null;
  link: string | null;
  mq: string | null;
  occupazione: string | null;
  offerta_max: string | null;
  prezzo_limite: string | null;
  fonte_max: string | null;
  max_aggiornato_il: string | null;
  note_mie: string | null;
  tribunale: string | null;
  rge: string | null;
  numero_lotto: string | null;
  delegato_id: string | null;
  delegato_nome: string | null;
  delegato_telefono: string | null;
  custode_id: string | null;
  custode_nome: string | null;
  custode_telefono: string | null;
  esperimento: number | string;
  prezzo_base: string | null;
  offerta_minima: string | null;
  rilancio_minimo: string | null;
  cauzione_percentuale: string | null;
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
  creato_il: string;
  aggiornato_il: string;
};

// Istanti come testo ISO in UTC e date come AAAA-MM-GG: identici con Postgres e con PGlite,
// senza dipendere da come il driver converte timestamptz e date.
const SELEZIONE_LOTTO = sql`
  select l.id, l.bene_id, b.codice, b.nome, b.comune, b.via, b.civico, b.interno, b.zona, b.link,
    b.mq_commerciali::text as mq, b.occupazione, br.offerta_max::text as offerta_max,
    br.prezzo_limite::text as prezzo_limite, br.fonte_max,
    to_char(br.max_aggiornato_il at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"') as max_aggiornato_il,
    br.note_mie, l.tribunale, l.rge, l.numero_lotto,
    l.delegato_id, d.nome as delegato_nome, d.telefono as delegato_telefono,
    l.custode_id, c.nome as custode_nome, c.telefono as custode_telefono,
    l.esperimento, l.prezzo_base::text as prezzo_base, l.offerta_minima::text as offerta_minima,
    l.rilancio_minimo::text as rilancio_minimo, l.cauzione_percentuale::text as cauzione_percentuale,
    to_char(l.termine_offerte at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"') as termine_offerte,
    to_char(l.data_asta at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"') as data_asta,
    l.modalita, l.visita_entro::text as visita_entro,
    to_char(l.visita at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"') as visita,
    l.censimento, l.stato, l.prossima_mossa, l.quando::text as quando, l.motivo_scarto,
    to_char(l.creato_il at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"') as creato_il,
    to_char(l.aggiornato_il at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"') as aggiornato_il
  from public.lotti l
  join public.beni b on b.id = l.bene_id
  ${CON_RISERVATI}
  left join public.contatti d on d.id = l.delegato_id
  left join public.contatti c on c.id = l.custode_id
`;

function daRiga(r: RigaLotto): Lotto {
  return {
    id: r.id,
    beneId: r.bene_id,
    codice: r.codice,
    nome: r.nome,
    comune: r.comune,
    via: r.via,
    civico: r.civico,
    interno: r.interno,
    zona: r.zona,
    link: r.link,
    mq: numero(r.mq),
    occupazione: tra(OCCUPAZIONI, r.occupazione),
    offertaMax: numero(r.offerta_max),
    prezzoLimite: numero(r.prezzo_limite),
    fonteMax: tra(FONTI_MAX, r.fonte_max),
    maxAggiornatoIl: r.max_aggiornato_il,
    noteMie: r.note_mie,
    tribunale: r.tribunale,
    rge: r.rge,
    numeroLotto: r.numero_lotto,
    delegato: r.delegato_id ? { id: r.delegato_id, nome: r.delegato_nome ?? "Senza nome", telefono: r.delegato_telefono } : null,
    custode: r.custode_id ? { id: r.custode_id, nome: r.custode_nome ?? "Senza nome", telefono: r.custode_telefono } : null,
    esperimento: numero(r.esperimento) ?? 1,
    prezzoBase: numero(r.prezzo_base),
    offertaMinima: numero(r.offerta_minima),
    rilancioMinimo: numero(r.rilancio_minimo),
    cauzionePercentuale: numero(r.cauzione_percentuale),
    termineOfferte: r.termine_offerte,
    dataAsta: r.data_asta,
    modalita: tra(MODALITA, r.modalita),
    visitaEntro: r.visita_entro,
    visita: r.visita,
    censimento: tra(CENSIMENTI, r.censimento) ?? "nuovo",
    stato: tra(STATI_LOTTO, r.stato) ?? "da_studiare",
    prossimaMossa: r.prossima_mossa,
    quando: r.quando,
    motivoScarto: r.motivo_scarto,
    creatoIl: r.creato_il,
    aggiornatoIl: r.aggiornato_il,
  };
}

/** Un lotto aperto: non ancora aggiudicato, perso o abbandonato. */
const APERTO = sql`l.stato not in ('aggiudicato', 'non_aggiudicato', 'abbandonato')`;

async function leggiLotti(tx: Transazione, dove: Frammento, limite = 2000): Promise<Lotto[]> {
  const righe = await tx.righe<RigaLotto>(sql`
    ${SELEZIONE_LOTTO}
    where ${dove}
    order by l.data_asta asc nulls last, b.nome asc
    limit ${limite}
  `);
  return righe.map(daRiga);
}

const RGE = /\b\d{1,7}\s*\/\s*\d{2,4}\b/g;

/**
 * Separa dal testo cercato i numeri di procedura («123/2024»): vanno confrontati interi, perché a
 * pezzi «20/2026» troverebbe anche «1/2026» (la ricerca a parole spezza alla barra).
 */
export function separaRge(testo: string): { rge: string[]; resto: string } {
  const rge = [...testo.matchAll(RGE)].map((trovato) => trovato[0].replace(/\s/g, ""));
  return { rge: [...new Set(rge)], resto: testo.replace(RGE, " ").replace(/\s+/g, " ").trim() };
}

/** La ricerca a parole del gestionale (src/lib/ricerca.ts) sul bene e sul tribunale; il numero di procedura intero. */
function condizioneRicerca(testo: string | undefined): Frammento {
  const pulito = testo?.trim() ?? "";
  if (!pulito) return sql`true`;
  const { rge, resto } = separaRge(pulito);
  const condizioni: Frammento[] = rge.map((numero) => sql`replace(coalesce(l.rge, ''), ' ', '') = ${numero}`);
  if (resto) {
    const { termini, codice } = preparaRicerca(resto);
    const perCodice = codice ? sql`b.codice = ${codice}` : null;
    const perParole =
      termini.length > 0
        ? sql.unisci(
            termini.map((termine) => {
              const modello = modelloLike(termine);
              return sql`(b.testo_ricerca like ${modello} or lower(coalesce(l.tribunale, '')) like ${modello})`;
            }),
            " and ",
          )
        : null;
    if (perCodice && perParole) condizioni.push(sql`(${perCodice} or (${perParole}))`);
    else if (perCodice ?? perParole) condizioni.push((perCodice ?? perParole) as Frammento);
    else condizioni.push(sql`false`);
  }
  return condizioni.length > 0 ? sql`(${sql.unisci(condizioni, " and ")})` : sql`true`;
}

/**
 * I parametri del modulo. Un gruppo mancante non blocca le pagine: i conti che ne dipendono
 * restano «mancanti» e la pagina mostra il messaggio. Mai un valore inventato al suo posto.
 */
async function leggiParametri(tx: Transazione): Promise<ParametriModulo> {
  try {
    const parametri = await parametriInVigore(tx);
    return {
      aste: parametri.aste,
      maxVeloce: parametri.conti.maxVeloce,
      diEsempio: { aste: parametri.diEsempio.includes("aste"), maxVeloce: parametri.diEsempio.includes("max_veloce") },
      mancano: null,
    };
  } catch (errore) {
    if (!(errore instanceof ParametriMancanti)) throw errore;
    return { aste: null, maxVeloce: null, diEsempio: { aste: false, maxVeloce: false }, mancano: errore.message };
  }
}

// ── Conti di ogni lotto (funzioni pure) ───────────────────────────────────────────────────────

/** Triage, € al mq alla minima ed esperimento di rientro di un lotto, col motore dei conti. */
export function conConti(lotto: Lotto, aste: ParametriAste | null): LottoConConti {
  // Senza i parametri delle aste il ribasso non si conosce: niente triage, mai un ribasso inventato.
  const triage = triageAsta({
    offertaMinima: aste ? lotto.offertaMinima : null,
    prezzoLimite: lotto.prezzoLimite,
    ribasso: aste?.ribasso,
  });
  return {
    ...lotto,
    triage,
    euroMqMinima: euroMqAllaMinima(lotto.offertaMinima, lotto.mq),
    esperimentoDiRientro: triage.ribassiNecessari === null ? null : lotto.esperimento + triage.ribassiNecessari,
  };
}

/** Le gare passate di lotti in corsa (vivi o in watchlist) ancora aperti: l'esito va registrato. */
export function gareDaRegistrare<T extends Lotto>(lotti: readonly T[], adesso: Date): T[] {
  return lotti.filter(
    (l) =>
      inCorsa(l.censimento) &&
      !STATI_CHIUSI.includes(l.stato) &&
      l.dataAsta !== null &&
      new Date(l.dataAsta).getTime() < adesso.getTime(),
  );
}

/** Le statistiche dell'archivio: solo le aste che si sono tenute (rinvii e sospensioni no). */
export function statisticheDegliEsiti(esiti: readonly EsitoRegistrato[]): StatisticheEsitiAste {
  return statisticheEsitiAste(
    esiti
      .filter((e) => ESITI_SVOLTI.includes(e.esito))
      .map((e) => ({
        base: e.prezzoBase,
        offertaMinima: e.offertaMinima,
        nostroMax: e.nostroMax,
        aggiudicazione: e.prezzoAggiudicazione,
        mq: e.mq,
        deserta: e.esito === "deserta",
      })),
  );
}

const ORDINE_TIPI: readonly TipoScadenza[] = ["visita_entro", "mossa", "termine", "visita", "gara"];

/**
 * Le scadenze del calendario dai lotti: termine per le offerte, visita da chiedere entro, visita
 * fissata e prossima mossa dei lotti vivi; per la watchlist solo gara e prossima mossa (si aspetta
 * il ribasso). Ordinate per giorno, prima quelle senza ora, poi per ora.
 */
export function vociDelCalendario(lotti: readonly Lotto[]): VoceCalendario[] {
  const voci: VoceCalendario[] = [];
  for (const lotto of lotti) {
    if (!inCorsa(lotto.censimento) || STATI_CHIUSI.includes(lotto.stato)) continue;
    const vivo = lotto.censimento === "promosso";
    const voce = (tipo: TipoScadenza, giorno: string, istante: string | null, testo: string | null = null): VoceCalendario => ({
      chiave: `${lotto.id}-${tipo}`,
      lottoId: lotto.id,
      beneId: lotto.beneId,
      codice: lotto.codice,
      nome: lotto.nome,
      tipo,
      giorno,
      istante,
      censimento: lotto.censimento,
      stato: lotto.stato,
      offertaMinima: lotto.offertaMinima,
      testo,
    });
    if (vivo && lotto.termineOfferte) voci.push(voce("termine", dataIso(lotto.termineOfferte), lotto.termineOfferte));
    if (lotto.dataAsta) voci.push(voce("gara", dataIso(lotto.dataAsta), lotto.dataAsta));
    if (vivo && lotto.visita) voci.push(voce("visita", dataIso(lotto.visita), lotto.visita));
    if (vivo && lotto.visitaEntro && !lotto.visita && (lotto.stato === "da_studiare" || lotto.stato === "visita_da_chiedere")) {
      voci.push(voce("visita_entro", lotto.visitaEntro, null));
    }
    if (lotto.quando) voci.push(voce("mossa", lotto.quando, null, lotto.prossimaMossa));
  }
  return voci.sort(
    (a, b) =>
      a.giorno.localeCompare(b.giorno) ||
      (a.istante === null ? 0 : 1) - (b.istante === null ? 0 : 1) ||
      (a.istante ?? "").localeCompare(b.istante ?? "") ||
      ORDINE_TIPI.indexOf(a.tipo) - ORDINE_TIPI.indexOf(b.tipo) ||
      a.nome.localeCompare(b.nome, "it"),
  );
}

/** Le voci (già ordinate) raggruppate per giorno. */
export function raggruppaPerGiorno(voci: readonly VoceCalendario[]): GiornoCalendario[] {
  const giorni: GiornoCalendario[] = [];
  for (const voce of voci) {
    const ultimo = giorni.at(-1);
    if (ultimo && ultimo.giorno === voce.giorno) ultimo.voci.push(voce);
    else giorni.push({ giorno: voce.giorno, voci: [voce] });
  }
  return giorni;
}

// ── Letture ─────────────────────────────────────────────────────────────────────────────────────

/** Solo i lotti in cui questa persona è delegato o custode (?contatto= dalla sua scheda della rubrica). */
function condizioneContatto(contatto: string | undefined): Frammento {
  return contatto ? sql`(l.delegato_id = ${contatto} or l.custode_id = ${contatto})` : sql`true`;
}

/**
 * Lotti vivi (promossi e aperti) e watchlist, con i conti; con `testo`, solo quelli che lo
 * contengono; con `contatto`, solo quelli in cui quella persona è delegato o custode.
 */
export async function lottiViviEWatchlist(
  utente: Utente,
  testo?: string,
  contatto?: string,
): Promise<{ vivi: LottoConConti[]; watchlist: LottoConConti[]; parametri: ParametriModulo }> {
  return comeUtente(utente, async (tx) => {
    const parametri = await leggiParametri(tx);
    const lotti = await leggiLotti(
      tx,
      sql`l.censimento in ('promosso', 'watchlist') and ${APERTO} and ${condizioneRicerca(testo)} and ${condizioneContatto(contatto)}`,
    );
    const conti = lotti.map((lotto) => conConti(lotto, parametri.aste));
    return {
      vivi: conti.filter((l) => l.censimento === "promosso"),
      watchlist: conti.filter((l) => l.censimento === "watchlist"),
      parametri,
    };
  });
}

/** Tutti i lotti del censimento (anche scartati e chiusi), con la ricerca a parole. */
export async function lottiDelCensimento(utente: Utente, testo?: string): Promise<{ lotti: LottoConConti[]; parametri: ParametriModulo }> {
  return comeUtente(utente, async (tx) => {
    const parametri = await leggiParametri(tx);
    const lotti = await leggiLotti(tx, condizioneRicerca(testo));
    return { lotti: lotti.map((lotto) => conConti(lotto, parametri.aste)), parametri };
  });
}

const ID = z.uuid();

type RigaEsito = {
  id: string;
  lotto_id: string;
  bene_id: string;
  codice: string;
  nome: string;
  esperimento: number | string;
  data_asta: string;
  prezzo_base: string | null;
  offerta_minima: string | null;
  nostro_max: string | null;
  nostro_limite: string | null;
  cosa_abbiamo_fatto: string;
  nostra_offerta: string | null;
  esito: string;
  prezzo_aggiudicazione: string | null;
  offerenti: number | string | null;
  mq: string | null;
  note: string | null;
};

async function leggiEsiti(tx: Transazione, dove: Frammento): Promise<EsitoRegistrato[]> {
  const righe = await tx.righe<RigaEsito>(sql`
    select e.id, e.lotto_id, b.id as bene_id, b.codice, b.nome, e.esperimento, e.data_asta::text as data_asta,
      e.prezzo_base::text as prezzo_base, e.offerta_minima::text as offerta_minima,
      e.nostro_max::text as nostro_max, e.nostro_limite::text as nostro_limite, e.cosa_abbiamo_fatto,
      e.nostra_offerta::text as nostra_offerta, e.esito, e.prezzo_aggiudicazione::text as prezzo_aggiudicazione,
      e.offerenti, e.mq::text as mq, e.note
    from public.esiti_asta e
    join public.lotti l on l.id = e.lotto_id
    join public.beni b on b.id = l.bene_id
    where ${dove}
    order by e.data_asta desc, b.nome asc, e.esperimento desc
    limit 5000
  `);
  return righe.map((r) => {
    const esito = tra(ESITI, r.esito) ?? "deserta";
    const dati = {
      prezzoBase: numero(r.prezzo_base),
      offertaMinima: numero(r.offerta_minima),
      nostroMax: numero(r.nostro_max),
      prezzoAggiudicazione: numero(r.prezzo_aggiudicazione),
      mq: numero(r.mq),
    };
    return {
      id: r.id,
      lottoId: r.lotto_id,
      beneId: r.bene_id,
      codice: r.codice,
      nome: r.nome,
      esperimento: numero(r.esperimento) ?? 1,
      dataAsta: r.data_asta,
      ...dati,
      nostroLimite: numero(r.nostro_limite),
      cosaAbbiamoFatto: tra(COSE_FATTE, r.cosa_abbiamo_fatto) ?? "niente",
      nostraOfferta: numero(r.nostra_offerta),
      esito,
      offerenti: numero(r.offerenti),
      note: r.note,
      analisi: analizzaEsitoAsta({
        base: dati.prezzoBase,
        offertaMinima: dati.offertaMinima,
        nostroMax: dati.nostroMax,
        aggiudicazione: dati.prezzoAggiudicazione,
        mq: dati.mq,
        deserta: esito === "deserta",
      }),
    };
  });
}

/** La scheda di un lotto: dati, conti, esiti delle gare passate. Null se non c'è o non si vede. */
export async function schedaLotto(utente: Utente, id: string): Promise<SchedaLotto | null> {
  if (!ID.safeParse(id).success) return null;
  return comeUtente(utente, async (tx) => {
    const [lotto] = await leggiLotti(tx, sql`l.id = ${id}`, 1);
    if (!lotto) return null;
    const parametri = await leggiParametri(tx);
    const esiti = await leggiEsiti(tx, sql`e.lotto_id = ${id}`);
    const ultimo = await tx.una<{ pratiche: string | null }>(sql`
      select dati ->> 'pratiche' as pratiche from public.calcoli
      where bene_id = ${lotto.beneId} and tipo = 'veloce'
      order by versione desc limit 1
    `);
    return { lotto: conConti(lotto, parametri.aste), esiti, parametri, praticheUltimoVeloce: numero(ultimo?.pratiche) };
  });
}

/**
 * L'archivio degli esiti (con la ricerca a parole) e le gare passate ancora da registrare, con il
 * loro triage: per questo anche i parametri, che la pagina dice se mancano o sono di esempio.
 */
export async function archivioEsiti(
  utente: Utente,
  testo?: string,
  adesso: Date = new Date(),
): Promise<{ esiti: EsitoRegistrato[]; daRegistrare: LottoConConti[]; parametri: ParametriModulo }> {
  return comeUtente(utente, async (tx) => {
    const parametri = await leggiParametri(tx);
    const esiti = await leggiEsiti(tx, condizioneRicerca(testo));
    const aperti = await leggiLotti(tx, sql`l.censimento in ('promosso', 'watchlist') and ${APERTO} and l.data_asta < now()`);
    return { esiti, daRegistrare: gareDaRegistrare(aperti, adesso).map((l) => conConti(l, parametri.aste)), parametri };
  });
}

/** I lotti che hanno scadenze: vivi e watchlist ancora aperti. */
export async function lottiDelCalendario(utente: Utente): Promise<Lotto[]> {
  return comeUtente(utente, (tx) => leggiLotti(tx, sql`l.censimento in ('promosso', 'watchlist') and ${APERTO}`));
}

/** Delegati e custodi della rubrica, per le selezioni del modulo; più quelli già scelti sul lotto. */
export async function contattiDelleAste(utente: Utente, giaScelti: readonly (PersonaLotto | null)[] = []): Promise<OpzioniContatti> {
  const righe = await comeUtente(utente, (tx) =>
    tx.righe<{ id: string; nome: string; delegato: boolean; custode: boolean }>(sql`
      select id, nome, 'delegato' = any(categorie) as delegato, 'custode' = any(categorie) as custode
      from public.contatti
      where not archiviato and ('delegato' = any(categorie) or 'custode' = any(categorie))
      order by nome
      limit 1000
    `),
  );
  const opzioni = (chi: "delegato" | "custode") => {
    const scelte = righe.filter((r) => r[chi]).map((r) => ({ valore: r.id, etichetta: r.nome }));
    for (const persona of giaScelti) {
      if (persona && !scelte.some((s) => s.valore === persona.id)) scelte.push({ valore: persona.id, etichetta: persona.nome });
    }
    return scelte;
  };
  return { delegati: opzioni("delegato"), custodi: opzioni("custode") };
}

/** I parametri del modulo, per i moduli che calcolano al volo (inserimento rapido, esito). */
export async function parametriDelleAste(utente: Utente): Promise<ParametriModulo> {
  return comeUtente(utente, leggiParametri);
}

/** Un immobile che c'è già, per aggiungergli il lotto (/aste/nuovo?bene=…): i suoi dati riempiono il modulo. */
export interface ImmobilePerLotto {
  id: string;
  codice: string;
  nome: string;
  comune: string;
  via: string | null;
  civico: string | null;
  interno: string | null;
  zona: string | null;
  link: string | null;
  mq: number | null;
  occupazione: Occupazione | null;
  /** Il lotto che ha già, se c'è: un immobile ha un lotto solo. */
  lottoId: string | null;
}

/** L'immobile a cui aggiungere un lotto. Null se non c'è o non si vede. */
export async function immobilePerLotto(utente: Utente, beneId: string): Promise<ImmobilePerLotto | null> {
  if (!ID.safeParse(beneId).success) return null;
  return comeUtente(utente, async (tx) => {
    const r = await tx.una<{
      id: string;
      codice: string;
      nome: string;
      comune: string;
      via: string | null;
      civico: string | null;
      interno: string | null;
      zona: string | null;
      link: string | null;
      mq: string | null;
      occupazione: string | null;
      lotto_id: string | null;
    }>(sql`
      select b.id, b.codice, b.nome, b.comune, b.via, b.civico, b.interno, b.zona, b.link,
        b.mq_commerciali::text as mq, b.occupazione,
        (select l.id from public.lotti l where l.bene_id = b.id) as lotto_id
      from public.beni b
      where b.id = ${beneId}
    `);
    if (!r) return null;
    return {
      id: r.id,
      codice: r.codice,
      nome: r.nome,
      comune: r.comune,
      via: r.via,
      civico: r.civico,
      interno: r.interno,
      zona: r.zona,
      link: r.link,
      mq: numero(r.mq),
      occupazione: tra(OCCUPAZIONI, r.occupazione),
      lottoId: r.lotto_id,
    };
  });
}

// ── Schemi dei moduli ─────────────────────────────────────────────────────────────────────────

/**
 * I campi che possono mancare diventano facoltativi: chi chiama (azioni, prove, altri canali)
 * passa solo ciò che ha. Gli schemi danno i campi vuoti come `undefined`, che va bene uguale.
 */
type ConFacoltativi<T> = { [K in keyof T as undefined extends T[K] ? never : K]: T[K] } & {
  [K in keyof T as undefined extends T[K] ? K : never]?: T[K];
};

function vuotoComeAssente(valore: unknown): unknown {
  return typeof valore === "string" && valore.trim() === "" ? undefined : valore;
}

/** Data e ora dal selettore (datetime-local, ora di Roma): 'AAAA-MM-GGTHH:MM'. */
function campoDataOra() {
  return z.preprocess(
    vuotoComeAssente,
    z.iso
      .datetime({ local: true, error: "Scrivi data e ora, per esempio 15/01/2027 alle 12:00." })
      .transform((valore) => valore.slice(0, 16))
      .optional(),
  );
}

/** Il contesto dei controlli tra più campi (superRefine): basta poter aggiungere un problema. */
interface Problemi {
  addIssue(problema: { code: "custom"; path: string[]; message: string }): void;
}

/** Un errore su un campo preciso: il riepilogo del modulo porta lì. */
function problema(ctx: Problemi, campoErrato: string, messaggio: string) {
  ctx.addIssue({ code: "custom", path: [campoErrato], message: messaggio });
}

const campiImmobile = {
  link: campo.link(),
  comune: campo.testo({ obbligatorio: "Scrivi il comune, come nell'avviso.", massimo: 80 }),
  via: campo.testo({ obbligatorio: "Scrivi la via, come nell'avviso: serve al nome dell'immobile.", massimo: 120 }),
  civico: campo.testo({ massimo: 20 }),
  interno: campo.testo({ massimo: 40 }),
  zona: campo.testo({ massimo: 60 }),
  mq: campo.numero({ minimo: 1, massimo: 100_000 }, 2),
  occupazione: campo.scelta(OCCUPAZIONI),
};

/** Il modulo completo del lotto: nuovo e modifica. */
export const schemaLotto = z
  .object({
    ...campiImmobile,
    tribunale: campo.testo({ massimo: 80 }),
    rge: campo.testo({ massimo: 40 }),
    numeroLotto: campo.testo({ massimo: 20 }),
    delegatoId: campo.id(),
    nuovoDelegato: campo.testo({ massimo: 160 }),
    custodeId: campo.id(),
    nuovoCustode: campo.testo({ massimo: 160 }),
    esperimento: campo.intero({ obbligatorio: "Scrivi il numero dell'esperimento, per esempio 1.", minimo: 1, massimo: 30 }),
    prezzoBase: campo.importo({ minimo: 1 }),
    offertaMinima: campo.importo({ minimo: 1 }),
    rilancioMinimo: campo.importo({ minimo: 1 }),
    cauzione: campo.numero({ minimo: 0, massimo: 100 }, 2),
    modalita: campo.scelta(MODALITA),
    termineOfferte: campoDataOra(),
    dataAsta: campoDataOra(),
    visitaEntro: campo.data(),
    visita: campoDataOra(),
    censimento: campo.scelta(CENSIMENTI_INIZIALI),
    stato: campo.scelta(STATI_APERTI),
    prossimaMossa: campo.testo({ massimo: 300 }),
    quando: campo.data(),
    pratiche: campo.importo(),
    noteMie: campo.testo({ massimo: 8000 }),
  })
  .superRefine((d, ctx) => {
    if (d.prezzoBase !== undefined && d.offertaMinima !== undefined && d.offertaMinima > d.prezzoBase) {
      problema(ctx, "offertaMinima", "L'offerta minima non può superare il prezzo base: controlla i due importi.");
    }
    if (d.termineOfferte && d.dataAsta && d.termineOfferte > d.dataAsta) {
      problema(ctx, "termineOfferte", "Il termine per le offerte viene prima dell'asta: controlla le due date.");
    }
    if (d.delegatoId && d.nuovoDelegato) {
      problema(ctx, "nuovoDelegato", "Scegli il delegato dall'elenco oppure scrivi il nome di uno nuovo, non tutti e due.");
    }
    if (d.custodeId && d.nuovoCustode) {
      problema(ctx, "nuovoCustode", "Scegli il custode dall'elenco oppure scrivi il nome di uno nuovo, non tutti e due.");
    }
  });
export type DatiLotto = ConFacoltativi<z.output<typeof schemaLotto>>;

/** L'inserimento rapido del censimento: avviso, indirizzo, mq, base, esperimento e date. */
export const schemaInserimentoRapido = z
  .object({
    ...campiImmobile,
    prezzoBase: campo.importo({ obbligatorio: "Scrivi il prezzo base dell'avviso, per esempio 120.000.", minimo: 1 }),
    esperimento: campo.intero({ obbligatorio: "Scrivi il numero dell'esperimento, per esempio 1.", minimo: 1, massimo: 30 }),
    termineOfferte: campoDataOra(),
    dataAsta: campoDataOra(),
    pratiche: campo.importo(),
  })
  .superRefine((d, ctx) => {
    if (d.termineOfferte && d.dataAsta && d.termineOfferte > d.dataAsta) {
      problema(ctx, "termineOfferte", "Il termine per le offerte viene prima dell'asta: controlla le due date.");
    }
  });
export type DatiInserimentoRapido = ConFacoltativi<z.output<typeof schemaInserimentoRapido>>;

/** L'esito di una gara e, se non è aggiudicata, come si prosegue. */
export const schemaEsito = z
  .object({
    dataAsta: campo.data({ obbligatorio: "Scrivi la data della gara." }),
    esito: campo.scelta(ESITI, { obbligatorio: "Scegli com'è finita l'asta." }),
    cosaAbbiamoFatto: campo.scelta(COSE_FATTE, { obbligatorio: "Scegli che cosa abbiamo fatto su questo lotto." }),
    nostraOfferta: campo.importo({ minimo: 1 }),
    prezzoAggiudicazione: campo.importo({ minimo: 1 }),
    offerenti: campo.intero({ minimo: 0, massimo: 999 }),
    note: campo.testo({ massimo: 2000 }),
    seguito: campo.scelta(SEGUITI),
    nuovaBase: campo.importo({ minimo: 1 }),
    nuovaOffertaMinima: campo.importo({ minimo: 1 }),
    nuovoTermine: campoDataOra(),
    nuovaDataAsta: campoDataOra(),
  })
  .superRefine((d, ctx) => {
    const aggiudicata = ESITI_AGGIUDICATI.includes(d.esito);
    if (aggiudicata && d.prezzoAggiudicazione === undefined) {
      problema(ctx, "prezzoAggiudicazione", "Scrivi il prezzo di aggiudicazione, per esempio 120.000.");
    }
    if (!aggiudicata && d.prezzoAggiudicazione !== undefined) {
      problema(ctx, "prezzoAggiudicazione", "Un'asta senza aggiudicazione non ha un prezzo: lascia vuoto il campo o cambia l'esito.");
    }
    if (d.esito === "aggiudicato_noi" && d.cosaAbbiamoFatto !== "offerta" && d.cosaAbbiamoFatto !== "gara") {
      problema(ctx, "cosaAbbiamoFatto", "Se l'abbiamo vinta abbiamo fatto un'offerta: scegli «Offerta depositata» o «Gara».");
    }
    if ((d.cosaAbbiamoFatto === "offerta" || d.cosaAbbiamoFatto === "gara") && d.nostraOfferta === undefined) {
      problema(ctx, "nostraOfferta", "Scrivi la nostra offerta (o l'ultimo rilancio), per esempio 95.000.");
    }
    if (!aggiudicata && !d.seguito) problema(ctx, "seguito", "Scegli come prosegue il lotto.");
    if (d.nuovaBase !== undefined && d.nuovaOffertaMinima !== undefined && d.nuovaOffertaMinima > d.nuovaBase) {
      problema(ctx, "nuovaOffertaMinima", "L'offerta minima non può superare il prezzo base: controlla i due importi.");
    }
    if (d.nuovoTermine && d.nuovaDataAsta && d.nuovoTermine > d.nuovaDataAsta) {
      problema(ctx, "nuovoTermine", "Il termine per le offerte viene prima dell'asta: controlla le due date.");
    }
  });
export type DatiEsito = ConFacoltativi<z.output<typeof schemaEsito>>;

export const schemaScarto = z.object({
  motivo: campo.testo({ obbligatorio: "Scrivi perché lo scartiamo: serve a non ristudiarlo tra sei mesi.", massimo: 300 }),
});

// ── Scritture ──────────────────────────────────────────────────────────────────────────────────

/** Una data e ora del modulo (ora di Roma) come timestamptz; null resta null. */
function istanteRoma(valore: string | undefined | null): Frammento {
  return sql`(${valore ?? null}::timestamp at time zone 'Europe/Rome')`;
}

function giorno(valore: string | undefined | null): Frammento {
  return sql`${valore ?? null}::date`;
}

export interface EsitoMaxVeloce {
  salvato: boolean;
  prezzoMax: number | null;
  prezzoLimite: number | null;
  /** Perché non si è salvato, o che cosa manca: dai controlli del motore. */
  messaggi: string[];
}

interface DoppioneDa {
  link: string | null;
  comune: string;
  via: string | null;
  civico: string | null;
  interno: string | null;
  zona: string | null;
  tribunale: string | null;
  rge: string | null;
  numeroLotto: string | null;
}

/**
 * Un immobile con lo stesso link o lo stesso indirizzo di un lotto nuovo, ma senza lotto (un ML-
 * del mercato libero finito all'asta): invece di un immobile doppione, il lotto si aggiunge a lui.
 * L'azione lo propone con un pulsante; il messaggio dice già che cosa fare.
 */
export class ImmobileSenzaLotto extends ErroreDati {
  readonly beneId: string;
  readonly codiceBene: string;

  constructor(bene: { id: string; codice: string; nome: string }, per: "link" | "indirizzo") {
    super(
      "doppione",
      `C'è già ${bene.codice}, ${bene.nome}, con lo stesso ${per}, ma senza un lotto d'asta: se è lo stesso immobile, aggiungi il lotto a ${bene.codice} invece di crearne un altro.`,
    );
    this.name = "ImmobileSenzaLotto";
    this.beneId = bene.id;
    this.codiceBene = bene.codice;
  }
}

/**
 * Stesso link o stesso indirizzo, oppure stessa procedura: si dice quale lotto c'è già. Con
 * `abbinabile` (un lotto nuovo col suo immobile nuovo), un immobile uguale senza lotto diventa la
 * proposta di aggiungergli il lotto.
 */
async function controllaDoppioni(
  tx: Transazione,
  d: DoppioneDa,
  escludi: { beneId: string; lottoId: string | null } | null,
  { abbinabile }: { abbinabile: boolean },
) {
  const beneId = escludi?.beneId ?? null;
  const bene = await tx.una<{ id: string; codice: string; nome: string; per: string; lotto_id: string | null }>(sql`
    select b.id, b.codice, b.nome,
      case when ${d.link}::text is not null and b.link = ${d.link}::text then 'link' else 'indirizzo' end as per,
      (select l.id from public.lotti l where l.bene_id = b.id) as lotto_id
    from public.beni b
    where (${beneId}::uuid is null or b.id <> ${beneId}::uuid)
      and ((${d.link}::text is not null and b.link = ${d.link}::text)
        or b.nome = public.nome_bene(${d.comune}, ${d.via}, ${d.civico}, ${d.interno}, ${d.zona}))
    limit 1
  `);
  if (bene) {
    const per = bene.per === "link" ? "link" : "indirizzo";
    if (bene.lotto_id) {
      throw new ErroreDati(
        "doppione",
        `C'è già ${bene.codice}, ${bene.nome}, con lo stesso ${per}: è nel censimento delle aste, aprilo da lì invece di crearne un altro.`,
      );
    }
    if (abbinabile) throw new ImmobileSenzaLotto(bene, per);
    throw new ErroreDati(
      "doppione",
      `C'è già ${bene.codice}, ${bene.nome}, con lo stesso ${per}: due immobili non possono averlo uguale, controlla ${per === "link" ? "il link" : "l'indirizzo"}.`,
    );
  }
  if (d.tribunale && d.rge && d.numeroLotto) {
    const lottoId = escludi?.lottoId ?? null;
    const stessa = await tx.una<{ codice: string; nome: string }>(sql`
      select b.codice, b.nome from public.lotti l join public.beni b on b.id = l.bene_id
      where l.tribunale = ${d.tribunale} and l.rge = ${d.rge} and l.numero_lotto = ${d.numeroLotto}
        and (${lottoId}::uuid is null or l.id <> ${lottoId}::uuid)
      limit 1
    `);
    if (stessa) {
      throw new ErroreDati("doppione", `La procedura RGE ${d.rge}, lotto ${d.numeroLotto}, è già nel censimento: ${stessa.codice}, ${stessa.nome}.`);
    }
  }
}

/** Il delegato o il custode scritto a mano: si riusa chi ha già quel nome e quel ruolo, o si aggiunge alla rubrica. */
async function contattoPerNome(tx: Transazione, nome: string, categoria: "delegato" | "custode"): Promise<string> {
  const esistente = await tx.una<{ id: string }>(sql`
    select id from public.contatti
    where lower(nome) = lower(${nome}) and ${categoria} = any(categorie) and not archiviato
    limit 1
  `);
  if (esistente) return esistente.id;
  const nuovo = await tx.una<{ id: string }>(sql`
    insert into public.contatti (tipo, nome, categorie) values ('persona', ${nome}, array[${categoria}]::text[])
    returning id
  `);
  if (!nuovo) throw new ErroreDati("sconosciuto");
  return nuovo.id;
}

/**
 * Il max veloce di un bene d'asta (senza provvigione d'acquisto), salvato come fa il server MCP:
 * l'estremo prudente (lavori al massimo) su beni e una versione nuova in calcoli. Non tocca max e
 * limite che vengono dal Calcolo ROI o scritti a mano.
 */
async function salvaMaxVeloce(
  tx: Transazione,
  beneId: string,
  input: { mq: number; zona: string; pratiche: number | null },
  parametri: ParametriModulo,
): Promise<EsitoMaxVeloce> {
  if (!parametri.maxVeloce) {
    return { salvato: false, prezzoMax: null, prezzoLimite: null, messaggi: [parametri.mancano ?? "Mancano i parametri del max veloce."] };
  }
  const risultato = calcolaMaxVeloce(
    { mq: input.mq, zona: input.zona, pratiche: input.pratiche, senzaProvvigioneAcquisto: true },
    parametri.maxVeloce,
  );
  const messaggi = risultato.controlli.filter((c) => c.livello === "errore").map((c) => c.messaggio);
  const prudente = risultato.conLavoriMassimi;
  if (!prudente || prudente.prezzoMax === null) {
    return { salvato: false, prezzoMax: null, prezzoLimite: null, messaggi: messaggi.length > 0 ? messaggi : ["Con questi dati il max veloce non regge."] };
  }
  const scritto = await scriviMax(tx, beneId, { offertaMax: prudente.prezzoMax, prezzoLimite: prudente.prezzoLimite, fonte: "veloce" });
  if (!scritto) {
    return {
      salvato: false,
      prezzoMax: null,
      prezzoLimite: null,
      messaggi: ["Max e limite vengono dal Calcolo ROI o sono scritti a mano: il max veloce non li sovrascrive."],
    };
  }
  await tx.esegui(sql`
    insert into public.calcoli (bene_id, tipo, versione, dati, parametri, risultato, parametri_esempio, offerta_max, prezzo_limite)
    values (${beneId}, 'veloce',
      coalesce((select max(versione) from public.calcoli where bene_id = ${beneId} and tipo = 'veloce'), 0) + 1,
      ${JSON.stringify({ mq: input.mq, zona: input.zona, pratiche: input.pratiche, senzaProvvigioneAcquisto: true })}::jsonb,
      ${JSON.stringify(parametri.maxVeloce)}::jsonb, ${JSON.stringify(risultato)}::jsonb,
      ${parametri.diEsempio.maxVeloce}, ${prudente.prezzoMax}, ${prudente.prezzoLimite})
  `);
  return { salvato: true, prezzoMax: prudente.prezzoMax, prezzoLimite: prudente.prezzoLimite, messaggi };
}

export interface LottoSalvato {
  id: string;
  codice: string;
  nome: string;
  /** Null se il max veloce non si è nemmeno provato (mancano mq o zona). */
  maxVeloce: EsitoMaxVeloce | null;
}

/** Il link più lungo che il gestionale salva (src/lib/link.ts, e il check di beni.link). */
const LINK_MASSIMO = 600;

/** Un indirizzo web vero (http o https, con un dominio): per distinguere un link lungo da uno sbagliato. */
function eIndirizzoWeb(testo: string): boolean {
  try {
    const indirizzo = new URL(testo.trim());
    return (indirizzo.protocol === "https:" || indirizzo.protocol === "http:") && indirizzo.hostname.includes(".");
  } catch {
    return false;
  }
}

function linkNormalizzato(link: string | undefined): string | null {
  if (!link) return null;
  const pulito = normalizzaLink(link);
  if (pulito) return pulito;
  // normalizzaLink scarta anche un indirizzo valido ma troppo lungo: lo si dice, invece di «non valido».
  if (eIndirizzoWeb(link)) {
    throw new ErroreDati(
      "vincolo",
      `Il link è troppo lungo (oltre ${LINK_MASSIMO} caratteri): usa quello della pagina della procedura, senza i parametri della ricerca.`,
    );
  }
  throw new ErroreDati("vincolo", "Il link dell'avviso non è un indirizzo web valido: copialo dalla barra del browser.");
}

/** L'immobile a cui si aggiunge un lotto: deve esserci e non averne già uno (un lotto per immobile). */
async function immobileSenzaLotto(tx: Transazione, beneId: string): Promise<void> {
  const bene = await tx.una<{ codice: string; lotto_id: string | null }>(sql`
    select b.codice, (select l.id from public.lotti l where l.bene_id = b.id) as lotto_id
    from public.beni b
    where b.id = ${beneId}
    for update of b
  `);
  if (!bene) throw new ErroreDati("non_trovato", "Immobile non trovato.");
  if (bene.lotto_id) {
    throw new ErroreDati("doppione", `${bene.codice} ha già un lotto d'asta: aprilo dal censimento invece di crearne un altro.`);
  }
}

/**
 * Un lotto nuovo. Di norma col suo bene nuovo (canale asta, codice AS-…). Con `beneId`, su un
 * immobile che c'è già e non ha un lotto (un ML- del mercato libero finito all'asta, o quello
 * trovato dal controllo dei doppioni): il codice resta il suo, comune e via sono quelli del
 * modulo, gli altri campi lasciati vuoti non cancellano i suoi dati e le Note mie scritte qui si
 * aggiungono alle sue. Con mq e zona, il max veloce. Senza offerta minima si usa la base per la
 * frazione dei parametri. Le Note mie solo se `noteMie` è dato (l'amministratore dal web: il
 * database rifiuta tutti gli altri).
 */
export async function creaLotto(
  utente: Utente,
  dati: DatiLotto,
  opzioni: { noteMie?: string | null; beneId?: string } = {},
): Promise<LottoSalvato> {
  linkNormalizzato(dati.link);
  if (opzioni.beneId !== undefined && !ID.safeParse(opzioni.beneId).success) throw new ErroreDati("non_trovato", "Immobile non trovato.");
  return comeUtente(utente, (tx) => creaLottoIn(tx, dati, opzioni));
}

/**
 * Il lavoro di creaLotto dentro una transazione già aperta con l'identità di chi scrive: serve
 * all'importazione dai fogli, che mette ogni riga in un savepoint della stessa transazione. Con
 * `maxVeloce: false` il max veloce non si calcola (l'importazione non scrive offerte max).
 */
export async function creaLottoIn(
  tx: Transazione,
  dati: DatiLotto,
  opzioni: { noteMie?: string | null; beneId?: string; maxVeloce?: boolean } = {},
): Promise<LottoSalvato> {
  const link = linkNormalizzato(dati.link);
  const { beneId } = opzioni;
  if (beneId !== undefined && !ID.safeParse(beneId).success) throw new ErroreDati("non_trovato", "Immobile non trovato.");
  {
    const parametri = await leggiParametri(tx);
    if (beneId !== undefined) await immobileSenzaLotto(tx, beneId);
    await controllaDoppioni(
      tx,
      {
        link,
        comune: dati.comune,
        via: dati.via ?? null,
        civico: dati.civico ?? null,
        interno: dati.interno ?? null,
        zona: dati.zona ?? null,
        tribunale: dati.tribunale ?? null,
        rge: dati.rge ?? null,
        numeroLotto: dati.numeroLotto ?? null,
      },
      beneId === undefined ? null : { beneId, lottoId: null },
      { abbinabile: beneId === undefined },
    );
    let bene: { id: string; codice: string; nome: string } | null;
    if (beneId === undefined) {
      bene = await tx.una<{ id: string; codice: string; nome: string }>(sql`
        insert into public.beni (canale, comune, via, civico, interno, zona, mq_commerciali, occupazione, link)
        values ('asta', ${dati.comune}, ${dati.via ?? null}, ${dati.civico ?? null}, ${dati.interno ?? null}, ${dati.zona ?? null},
          ${dati.mq ?? null}, ${dati.occupazione ?? null}, ${link})
        returning id, codice, nome
      `);
      // Le Note mie stanno nei dati riservati del bene (migrazione 0030).
      if (bene && opzioni.noteMie !== undefined && opzioni.noteMie !== null) await scriviNoteMie(tx, bene.id, opzioni.noteMie);
    } else {
      bene = await tx.una<{ id: string; codice: string; nome: string }>(sql`
        update public.beni set comune = ${dati.comune}, via = ${dati.via ?? null},
          civico = coalesce(${dati.civico ?? null}::text, civico), interno = coalesce(${dati.interno ?? null}::text, interno),
          zona = coalesce(${dati.zona ?? null}::text, zona), mq_commerciali = coalesce(${dati.mq ?? null}::numeric, mq_commerciali),
          occupazione = coalesce(${dati.occupazione ?? null}::text, occupazione), link = coalesce(${link}::text, link)
        where id = ${beneId}
        returning id, codice, nome
      `);
      // Le Note mie di chi aggiunge il lotto non cancellano quelle dell'immobile: si aggiungono in fondo.
      const nota = opzioni.noteMie?.trim() ? opzioni.noteMie.trim() : null;
      if (bene && nota !== null) await aggiungiNoteMie(tx, bene.id, nota);
    }
    if (!bene) throw beneId === undefined ? new ErroreDati("sconosciuto") : new ErroreDati("non_trovato", "Immobile non trovato.");
    const delegatoId = dati.delegatoId ?? (dati.nuovoDelegato ? await contattoPerNome(tx, dati.nuovoDelegato, "delegato") : null);
    const custodeId = dati.custodeId ?? (dati.nuovoCustode ? await contattoPerNome(tx, dati.nuovoCustode, "custode") : null);
    const offertaMinima = dati.offertaMinima ?? offertaMinimaDaBase(dati.prezzoBase, parametri.aste?.offertaMinima);
    const lotto = await tx.una<{ id: string }>(sql`
      insert into public.lotti (bene_id, tribunale, rge, numero_lotto, delegato_id, custode_id, esperimento, prezzo_base,
        offerta_minima, rilancio_minimo, cauzione_percentuale, termine_offerte, data_asta, modalita, visita_entro, visita,
        censimento, stato, prossima_mossa, quando)
      values (${bene.id}, ${dati.tribunale ?? null}, ${dati.rge ?? null}, ${dati.numeroLotto ?? null}, ${delegatoId}, ${custodeId},
        ${dati.esperimento}, ${dati.prezzoBase ?? null}, ${offertaMinima}, ${dati.rilancioMinimo ?? null}, ${dati.cauzione ?? null},
        ${istanteRoma(dati.termineOfferte)}, ${istanteRoma(dati.dataAsta)}, ${dati.modalita ?? null}, ${giorno(dati.visitaEntro)},
        ${istanteRoma(dati.visita)}, ${dati.censimento ?? "nuovo"}, ${dati.stato ?? "da_studiare"}, ${dati.prossimaMossa ?? null},
        ${giorno(dati.quando)})
      returning id
    `);
    if (!lotto) throw new ErroreDati("sconosciuto");
    const maxVeloce =
      opzioni.maxVeloce !== false && dati.mq !== undefined && dati.zona
        ? await salvaMaxVeloce(tx, bene.id, { mq: dati.mq, zona: dati.zona, pratiche: dati.pratiche ?? null }, parametri)
        : null;
    return { id: lotto.id, codice: bene.codice, nome: bene.nome, maxVeloce };
  }
}

/** L'inserimento rapido dal censimento: un lotto «nuovo», da studiare, col max veloce al volo. */
export async function inserisciLottoRapido(utente: Utente, dati: DatiInserimentoRapido): Promise<LottoSalvato> {
  return creaLotto(utente, { ...dati, censimento: "nuovo", stato: "da_studiare" });
}

/**
 * Modifica di un lotto e del suo bene. Lo stato si cambia solo sui lotti aperti (gli altri li
 * chiudono l'esito o lo scarto); il censimento si cambia con cambiaCensimento. Se mq, zona o
 * pratiche cambiano e max e limite vengono dal max veloce (o mancano), si ricalcolano.
 */
export async function aggiornaLotto(
  utente: Utente,
  id: string,
  dati: DatiLotto,
  opzioni: { noteMie?: string | null } = {},
): Promise<LottoSalvato> {
  if (!ID.safeParse(id).success) throw new ErroreDati("non_trovato", "Lotto non trovato.");
  const link = linkNormalizzato(dati.link);
  return comeUtente(utente, async (tx) => {
    const prima = await tx.una<{
      bene_id: string;
      censimento: string;
      mq: string | null;
      zona: string | null;
      fonte_max: string | null;
      pratiche: string | null;
    }>(sql`
      select l.bene_id, l.censimento, b.mq_commerciali::text as mq, b.zona,
        (select r.fonte_max from public.beni_riservati r where r.id = b.id) as fonte_max,
        (select c.dati ->> 'pratiche' from public.calcoli c
          where c.bene_id = b.id and c.tipo = 'veloce' order by c.versione desc limit 1) as pratiche
      from public.lotti l join public.beni b on b.id = l.bene_id
      where l.id = ${id}
      for update of l, b
    `);
    if (!prima) throw new ErroreDati("non_trovato", "Lotto non trovato.");
    const parametri = await leggiParametri(tx);
    await controllaDoppioni(
      tx,
      {
        link,
        comune: dati.comune,
        via: dati.via ?? null,
        civico: dati.civico ?? null,
        interno: dati.interno ?? null,
        zona: dati.zona ?? null,
        tribunale: dati.tribunale ?? null,
        rge: dati.rge ?? null,
        numeroLotto: dati.numeroLotto ?? null,
      },
      { beneId: prima.bene_id, lottoId: id },
      { abbinabile: false },
    );
    const bene = await tx.una<{ codice: string; nome: string }>(sql`
      update public.beni set comune = ${dati.comune}, via = ${dati.via ?? null}, civico = ${dati.civico ?? null},
        interno = ${dati.interno ?? null}, zona = ${dati.zona ?? null}, mq_commerciali = ${dati.mq ?? null},
        occupazione = ${dati.occupazione ?? null}, link = ${link}
      where id = ${prima.bene_id}
      returning codice, nome
    `);
    if (!bene) throw new ErroreDati("non_trovato", "Lotto non trovato.");
    if (opzioni.noteMie !== undefined) await scriviNoteMie(tx, prima.bene_id, opzioni.noteMie);
    const delegatoId = dati.delegatoId ?? (dati.nuovoDelegato ? await contattoPerNome(tx, dati.nuovoDelegato, "delegato") : null);
    const custodeId = dati.custodeId ?? (dati.nuovoCustode ? await contattoPerNome(tx, dati.nuovoCustode, "custode") : null);
    const offertaMinima = dati.offertaMinima ?? offertaMinimaDaBase(dati.prezzoBase, parametri.aste?.offertaMinima);
    const aperto = prima.censimento !== "chiuso" && prima.censimento !== "scartato";
    const stato = aperto && dati.stato ? sql`${dati.stato}` : sql`stato`;
    await tx.esegui(sql`
      update public.lotti set tribunale = ${dati.tribunale ?? null}, rge = ${dati.rge ?? null}, numero_lotto = ${dati.numeroLotto ?? null},
        delegato_id = ${delegatoId}, custode_id = ${custodeId}, esperimento = ${dati.esperimento},
        prezzo_base = ${dati.prezzoBase ?? null}, offerta_minima = ${offertaMinima}, rilancio_minimo = ${dati.rilancioMinimo ?? null},
        cauzione_percentuale = ${dati.cauzione ?? null}, termine_offerte = ${istanteRoma(dati.termineOfferte)},
        data_asta = ${istanteRoma(dati.dataAsta)}, modalita = ${dati.modalita ?? null}, visita_entro = ${giorno(dati.visitaEntro)},
        visita = ${istanteRoma(dati.visita)}, stato = ${stato}, prossima_mossa = ${dati.prossimaMossa ?? null},
        quando = ${giorno(dati.quando)}
      where id = ${id}
    `);

    // Si ricalcola solo se cambia un dato del max veloce (o se non c'è ancora): niente versioni
    // nuove in calcoli a ogni salvataggio. Max e limite del Calcolo ROI non si toccano mai.
    const cambiato =
      prima.fonte_max === null ||
      numero(prima.mq) !== (dati.mq ?? null) ||
      (prima.zona ?? null) !== (dati.zona ?? null) ||
      numero(prima.pratiche) !== (dati.pratiche ?? null);
    const daVeloce = prima.fonte_max === null || prima.fonte_max === "veloce";
    const maxVeloce =
      cambiato && daVeloce && dati.mq !== undefined && dati.zona
        ? await salvaMaxVeloce(tx, prima.bene_id, { mq: dati.mq, zona: dati.zona, pratiche: dati.pratiche ?? null }, parametri)
        : null;
    return { id, codice: bene.codice, nome: bene.nome, maxVeloce };
  });
}

export type VersoCensimento = "promosso" | "watchlist" | "nuovo" | "scartato" | "riapri";

/**
 * Sposta un lotto nel censimento. Promosso = tra i Lotti vivi; scartato = abbandonato col motivo;
 * riapri = un lotto chiuso torna tra i vivi. Un lotto chiuso non si sposta altrove: si riapre.
 */
export async function cambiaCensimento(
  utente: Utente,
  id: string,
  verso: VersoCensimento,
  motivo?: string,
): Promise<{ codice: string; nome: string; censimento: Censimento }> {
  if (!ID.safeParse(id).success) throw new ErroreDati("non_trovato", "Lotto non trovato.");
  if (verso === "scartato" && !motivo?.trim()) throw new ErroreDati("vincolo", "Scrivi perché lo scartiamo.");
  return comeUtente(utente, async (tx) => {
    const lotto = await tx.una<{ codice: string; nome: string; censimento: string }>(sql`
      select b.codice, b.nome, l.censimento from public.lotti l join public.beni b on b.id = l.bene_id
      where l.id = ${id} for update of l
    `);
    if (!lotto) throw new ErroreDati("non_trovato", "Lotto non trovato.");
    const chiuso = lotto.censimento === "chiuso";
    if (verso === "riapri" && !chiuso) throw new ErroreDati("regola", `${lotto.codice} non è chiuso: non c'è niente da riaprire.`);
    if (verso !== "riapri" && chiuso) {
      throw new ErroreDati("regola", `${lotto.codice} è chiuso: l'esito è nell'archivio. Per seguirlo ancora, riaprilo.`);
    }
    let censimento: Censimento;
    if (verso === "scartato") {
      censimento = "scartato";
      await tx.esegui(sql`
        update public.lotti set censimento = 'scartato', stato = 'abbandonato', motivo_scarto = ${motivo?.trim() ?? null}
        where id = ${id}
      `);
    } else {
      censimento = verso === "riapri" ? "promosso" : verso;
      // Un lotto ripreso torna «da studiare» se era abbandonato o chiuso: lo stato vecchio non vale più.
      await tx.esegui(sql`
        update public.lotti set censimento = ${censimento}, motivo_scarto = null,
          stato = case when stato in ('aggiudicato', 'non_aggiudicato', 'abbandonato') then 'da_studiare' else stato end
        where id = ${id}
      `);
    }
    return { codice: lotto.codice, nome: lotto.nome, censimento };
  });
}

export interface EsitoSalvato {
  codice: string;
  nome: string;
  esito: EsitoGara;
  /** Dove va il lotto: chiuso, oppure al prossimo esperimento tra i vivi o in watchlist. */
  seguito: Seguito | "chiuso";
  esperimento: number;
}

/**
 * L'esito della gara di un lotto in corsa (tra i vivi o in watchlist: un nuovo o uno scartato va
 * prima promosso, così non entra tra i vivi di nascosto): entra nell'archivio con base, minima, il
 * nostro max e il nostro limite di quel momento. Aggiudicato (a noi o ad altri) chiude il lotto;
 * dopo un'asta deserta il lotto passa all'esperimento dopo, con base e minima ribassate dei
 * parametri (se non le scrive chi registra; senza base scende la minima di oggi); un rinvio o una
 * sospensione lasciano l'esperimento com'è, con le date nuove. Ogni esperimento ha un solo esito
 * nell'archivio: quello vero prende il posto del rinvio, e la nota lo ricorda.
 */
export async function registraEsito(utente: Utente, id: string, dati: DatiEsito): Promise<EsitoSalvato> {
  if (!ID.safeParse(id).success) throw new ErroreDati("non_trovato", "Lotto non trovato.");
  return comeUtente(utente, async (tx) => {
    const lotto = await tx.una<{
      codice: string;
      nome: string;
      censimento: string;
      esperimento: number | string;
      prezzo_base: string | null;
      offerta_minima: string | null;
      offerta_max: string | null;
      prezzo_limite: string | null;
      mq: string | null;
    }>(sql`
      select b.codice, b.nome, l.censimento, l.esperimento, l.prezzo_base::text as prezzo_base,
        l.offerta_minima::text as offerta_minima, br.offerta_max::text as offerta_max,
        br.prezzo_limite::text as prezzo_limite, b.mq_commerciali::text as mq
      from public.lotti l join public.beni b on b.id = l.bene_id ${CON_RISERVATI}
      where l.id = ${id}
      for update of l
    `);
    if (!lotto) throw new ErroreDati("non_trovato", "Lotto non trovato.");
    const censimentoPrima = tra(CENSIMENTI, lotto.censimento) ?? "nuovo";
    if (censimentoPrima === "chiuso") throw new ErroreDati("regola", `${lotto.codice} è già chiuso: il suo esito è nell'archivio.`);
    if (!inCorsa(censimentoPrima)) {
      throw new ErroreDati(
        "regola",
        `${lotto.codice} ${censimentoPrima === "scartato" ? "è scartato" : "è tra i nuovi del censimento"}: l'esito si registra per i lotti che seguiamo. Promuovilo tra i lotti vivi o mettilo in watchlist, poi registra l'esito.`,
      );
    }
    const esperimento = numero(lotto.esperimento) ?? 1;
    const aggiudicata = ESITI_AGGIUDICATI.includes(dati.esito);
    const rinvio = ESITI_RINVIO.includes(dati.esito);

    const precedente = await tx.una<{ id: string; esito: string; data_asta: string; note: string | null }>(sql`
      select id, esito, data_asta::text as data_asta, note from public.esiti_asta
      where lotto_id = ${id} and esperimento = ${esperimento}
      for update
    `);
    const esitoPrecedente = tra(ESITI, precedente?.esito);
    if (precedente && !(esitoPrecedente && ESITI_RINVIO.includes(esitoPrecedente))) {
      throw new ErroreDati(
        "regola",
        `L'esito del ${ordinale(esperimento)} esperimento di ${lotto.codice} è già nell'archivio: se il numero dell'esperimento è sbagliato, correggilo con «Modifica».`,
      );
    }
    const traccia = precedente && esitoPrecedente ? `${NOMI_ESITO[esitoPrecedente].etichetta} il ${formatoData(precedente.data_asta)}.` : null;
    const note = [precedente?.note, traccia, dati.note].filter((parte): parte is string => Boolean(parte)).join("\n").slice(0, 2000) || null;
    const valori = {
      prezzoBase: numero(lotto.prezzo_base),
      offertaMinima: numero(lotto.offerta_minima),
      nostroMax: numero(lotto.offerta_max),
      nostroLimite: numero(lotto.prezzo_limite),
      aggiudicazione: aggiudicata ? (dati.prezzoAggiudicazione ?? null) : null,
      mq: numero(lotto.mq),
    };
    if (precedente) {
      await tx.esegui(sql`
        update public.esiti_asta set data_asta = ${giorno(dati.dataAsta)}, prezzo_base = ${valori.prezzoBase},
          offerta_minima = ${valori.offertaMinima}, nostro_max = ${valori.nostroMax}, nostro_limite = ${valori.nostroLimite},
          cosa_abbiamo_fatto = ${dati.cosaAbbiamoFatto}, nostra_offerta = ${dati.nostraOfferta ?? null}, esito = ${dati.esito},
          prezzo_aggiudicazione = ${valori.aggiudicazione}, offerenti = ${dati.offerenti ?? null}, mq = ${valori.mq}, note = ${note}
        where id = ${precedente.id}
      `);
    } else {
      await tx.esegui(sql`
        insert into public.esiti_asta (lotto_id, esperimento, data_asta, prezzo_base, offerta_minima, nostro_max, nostro_limite,
          cosa_abbiamo_fatto, nostra_offerta, esito, prezzo_aggiudicazione, offerenti, mq, note)
        values (${id}, ${esperimento}, ${giorno(dati.dataAsta)}, ${valori.prezzoBase}, ${valori.offertaMinima},
          ${valori.nostroMax}, ${valori.nostroLimite}, ${dati.cosaAbbiamoFatto}, ${dati.nostraOfferta ?? null},
          ${dati.esito}, ${valori.aggiudicazione}, ${dati.offerenti ?? null}, ${valori.mq}, ${note})
      `);
    }

    if (aggiudicata || dati.seguito === "chiudi") {
      const stato: StatoLotto = dati.esito === "aggiudicato_noi" ? "aggiudicato" : dati.esito === "aggiudicato_altri" ? "non_aggiudicato" : "abbandonato";
      await tx.esegui(sql`
        update public.lotti set censimento = 'chiuso', stato = ${stato}, prossima_mossa = null, quando = null
        where id = ${id}
      `);
      return { codice: lotto.codice, nome: lotto.nome, esito: dati.esito, seguito: "chiuso", esperimento };
    }

    const parametri = await leggiParametri(tx);
    // Le stesse regole della proposta nel modulo (prossimoEsperimento): ribasso dopo una deserta,
    // niente dopo un rinvio, e quello che chi registra scrive vince.
    const prossimo = prossimoEsperimento({
      rinvio,
      base: valori.prezzoBase,
      minima: valori.offertaMinima,
      nuovaBase: dati.nuovaBase,
      nuovaMinima: dati.nuovaOffertaMinima,
      frazioneMinima: parametri.aste?.offertaMinima,
      ribasso: parametri.aste?.ribasso,
    });
    if (prossimo.base !== null && prossimo.minima !== null && prossimo.minima > prossimo.base) {
      throw new ErroreDati("regola", "L'offerta minima del prossimo esperimento supera il prezzo base: controlla i due importi.");
    }
    const seguito: Seguito = dati.seguito === "watchlist" ? "watchlist" : "vivi";
    const censimento = seguito === "watchlist" ? "watchlist" : "promosso";
    if (rinvio) {
      await tx.esegui(sql`
        update public.lotti set prezzo_base = ${prossimo.base}, offerta_minima = ${prossimo.minima},
          termine_offerte = ${istanteRoma(dati.nuovoTermine)}, data_asta = ${istanteRoma(dati.nuovaDataAsta)},
          stato = 'rinviata', censimento = ${censimento}
        where id = ${id}
      `);
      return { codice: lotto.codice, nome: lotto.nome, esito: dati.esito, seguito, esperimento };
    }
    // Il prossimo esperimento: un avviso nuovo, con le sue date e una nuova finestra per la visita.
    // La visita già fatta resta (l'immobile è lo stesso) e con lei lo stato «visitato».
    await tx.esegui(sql`
      update public.lotti set esperimento = esperimento + 1, prezzo_base = ${prossimo.base}, offerta_minima = ${prossimo.minima},
        termine_offerte = ${istanteRoma(dati.nuovoTermine)}, data_asta = ${istanteRoma(dati.nuovaDataAsta)},
        visita_entro = null,
        stato = case when visita is not null and visita < now() then 'visitato' else 'da_studiare' end,
        censimento = ${censimento}
      where id = ${id}
    `);
    return { codice: lotto.codice, nome: lotto.nome, esito: dati.esito, seguito, esperimento: esperimento + 1 };
  });
}

/** Toglie un esito registrato per sbaglio. Il lotto resta com'è: se va seguito ancora, si riapre. */
export async function eliminaEsito(utente: Utente, esitoId: string): Promise<{ lottoId: string }> {
  if (!ID.safeParse(esitoId).success) throw new ErroreDati("non_trovato", "Esito non trovato.");
  return comeUtente(utente, async (tx) => {
    const tolto = await tx.una<{ lotto_id: string }>(sql`delete from public.esiti_asta where id = ${esitoId} returning lotto_id`);
    if (!tolto) throw new ErroreDati("non_trovato", "Esito non trovato.");
    return { lottoId: tolto.lotto_id };
  });
}

/** Ricalcola il max veloce di un lotto (mq e zona del bene, pratiche facoltative). */
export async function ricalcolaMaxVeloce(
  utente: Utente,
  id: string,
  pratiche: number | null,
): Promise<{ codice: string; nome: string; prezzoMax: number | null; prezzoLimite: number | null }> {
  if (!ID.safeParse(id).success) throw new ErroreDati("non_trovato", "Lotto non trovato.");
  return comeUtente(utente, async (tx) => {
    const bene = await tx.una<{ id: string; codice: string; nome: string; mq: string | null; zona: string | null; fonte_max: string | null }>(sql`
      select b.id, b.codice, b.nome, b.mq_commerciali::text as mq, b.zona, br.fonte_max
      from public.lotti l join public.beni b on b.id = l.bene_id ${CON_RISERVATI}
      where l.id = ${id}
    `);
    if (!bene) throw new ErroreDati("non_trovato", "Lotto non trovato.");
    const mq = numero(bene.mq);
    if (mq === null || !bene.zona) {
      throw new ErroreDati("regola", "Per il max veloce servono mq e zona: completali con «Modifica».");
    }
    const parametri = await leggiParametri(tx);
    const esito = await salvaMaxVeloce(tx, bene.id, { mq, zona: bene.zona, pratiche }, parametri);
    if (!esito.salvato) throw new ErroreDati("regola", esito.messaggi[0] ?? "Il max veloce non si è potuto calcolare.");
    return { codice: bene.codice, nome: bene.nome, prezzoMax: esito.prezzoMax, prezzoLimite: esito.prezzoLimite };
  });
}
