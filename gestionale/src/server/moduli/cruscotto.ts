import "server-only";
// Il cruscotto (/): i numeri che contano, presi da tutti i moduli e messi in fila per chi decide.
// Tutto in sola lettura, con i permessi di chi chiede (comeUtente): le righe le sceglie la RLS, i
// conti li fa il motore (@/conti) con le stesse funzioni delle pagine dei moduli, così un numero del
// cruscotto è quello della sua pagina: Pipeline del mercato, Lotti vivi, Cassa, scheda del cantiere
// (margine.ts), Consuntivo dell'operazione, Esiti delle aste.
//
// Solo per amministratore e soci. Per gli altri ruoli datiCruscotto risponde vuoto senza toccare il
// database (la pagina li ha già mandati alla loro casa); le letture leggi*() si possono chiamare in
// una transazione di chiunque e restano dentro le policy: un collaboratore legge al massimo i suoi
// cantieri, un investitore o un cliente nessuna delle tabelle interne.
import {
  aggiungiMesi,
  calcolaConsuntivo,
  chiHaMessoCosa,
  daCentesimi,
  eDataIso,
  inCentesimi,
  quadratura,
  saldiPerSalvadanaio,
  statisticheEsitiAste,
  statoSalvadanaioOperazione,
  type AnalisiEsitoAsta,
  type DataIso,
  type MovimentoCassa,
  type PrevisioneConsuntivo,
  type Salvadanaio,
  type StatisticheEsitiAste,
  type TipoMovimento,
} from "@/conti";
import { ESITI_SVOLTI, STATI_APERTI, STATI_CHIUSI, type EsitoGara } from "@/app/(interno)/aste/_parti/regole";
import { calcolaMargine, type Margine } from "@/app/(interno)/cantieri/_lib/margine";
import type { StatoCantiere, StatoPagamento, StatoPreventivo, StatoSal, StatoVariante } from "@/app/(interno)/cantieri/_lib/nomi";
import { STATI_VIVI, type StatoVivo } from "@/app/(interno)/mercato/valori";
import { cashOutDaMovimenti, PERCORSO, previsioneDaCalcolo, type StatoOperazione } from "@/app/(interno)/operazioni/valori";
import {
  aggiungiGiorni,
  capitaleImpegnato,
  conteggiInOrdine,
  dateAndamento,
  mesiEffettivi,
  nomeTipoScadenza,
  ordinaOfferte,
  somma,
  totaliScadenze,
} from "@/app/(interno)/_cruscotto/valori";
import { CON_RISERVATI } from "@/server/beni-riservati";
import { comeUtente, type Utente } from "@/server/contesto";
import { sql, type Frammento, type Transazione } from "@/server/db";
import { gruppiDiEsempio } from "@/server/parametri";
import { indirizzoDi } from "@/server/ricerca";
import { eInterno } from "@/server/ruoli";

// ─── Piccoli aiuti ───────────────────────────────────────────────────────────────────────────────

/** Un istante come testo ISO 8601 in UTC (le pagine lo mostrano nel fuso di Roma). */
function istante(colonna: string): Frammento {
  return sql.grezzo(`to_char(${colonna} at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"')`);
}

/** Gli stati di un lotto finito, per il SQL: gli stessi delle pagine delle aste. */
const LOTTI_CHIUSI: string[] = [...STATI_CHIUSI];
const ESITI_DELLE_STATISTICHE: string[] = [...ESITI_SVOLTI];

// ─── Pipeline per stato ──────────────────────────────────────────────────────────────────────────

export type StatoLottoAperto = (typeof STATI_APERTI)[number];

export interface Pipeline {
  /** Immobili del mercato libero per stato (tutti tranne l'Archivio), nell'ordine della Pipeline. */
  mercato: { stato: StatoVivo; numero: number }[];
  /** Lotti vivi (promossi e non conclusi) per stato, nell'ordine delle aste. */
  aste: { stato: StatoLottoAperto; numero: number }[];
  /** Lotti in watchlist non conclusi: non sono vivi, si contano a parte. */
  watchlist: number;
}

export async function leggiPipeline(tx: Transazione): Promise<Pipeline> {
  const mercato = await tx.righe<{ stato: string; numero: number }>(sql`
    select a.stato, count(*)::int as numero from public.annunci a where a.stato <> 'archiviato' group by a.stato
  `);
  const lotti = await tx.righe<{ censimento: string; stato: string; numero: number }>(sql`
    select l.censimento, l.stato, count(*)::int as numero
    from public.lotti l
    where l.censimento in ('promosso', 'watchlist') and l.stato <> all(${LOTTI_CHIUSI}::text[])
    group by l.censimento, l.stato
  `);
  return {
    mercato: conteggiInOrdine(STATI_VIVI, mercato),
    aste: conteggiInOrdine(
      STATI_APERTI,
      lotti.filter((l) => l.censimento === "promosso"),
    ),
    watchlist: lotti.filter((l) => l.censimento === "watchlist").reduce((totale, l) => totale + l.numero, 0),
  };
}

// ─── Offerte aperte ──────────────────────────────────────────────────────────────────────────────

export type OffertaAperta = {
  /** Mercato libero (annuncio in Offerta fatta o Trattativa) o asta (offerta depositata). */
  tipo: "mercato" | "asta";
  /** L'annuncio o il lotto. */
  id: string;
  beneId: string;
  codice: string;
  nome: string;
  stato: "offerta_fatta" | "trattativa" | "offerta_depositata";
  /** Mercato: il prezzo richiesto. Asta: l'offerta minima dell'esperimento. */
  prezzo: number | null;
  /** Asta: il prezzo base. */
  base: number | null;
  offertaMax: number | null;
  prezzoLimite: number | null;
  prossimaMossa: string | null;
  /** Data della prossima mossa (AAAA-MM-GG). */
  quando: string | null;
  /** Asta: giorno e ora della gara (ISO, UTC). */
  dataAsta: string | null;
};

type RigaOfferta = {
  tipo: string;
  id: string;
  bene_id: string;
  codice: string;
  nome: string;
  stato: string;
  prezzo: number | null;
  base: number | null;
  offerta_max: number | null;
  prezzo_limite: number | null;
  prossima_mossa: string | null;
  quando: string | null;
  data_asta: string | null;
};

/** Le offerte su cui aspettiamo una risposta, con prezzo e offerta max (beni_riservati: solo interni). */
export async function leggiOfferteAperte(tx: Transazione): Promise<OffertaAperta[]> {
  const righe = await tx.righe<RigaOfferta>(sql`
    select 'mercato' as tipo, a.id, b.id as bene_id, b.codice, b.nome, a.stato,
      a.prezzo_richiesto::float8 as prezzo, null::float8 as base,
      br.offerta_max::float8 as offerta_max, br.prezzo_limite::float8 as prezzo_limite,
      a.prossima_mossa, a.quando::text as quando, null::text as data_asta
    from public.annunci a
    join public.beni b on b.id = a.bene_id
    ${CON_RISERVATI}
    where a.stato in ('offerta_fatta', 'trattativa')
    union all
    select 'asta', l.id, b.id, b.codice, b.nome, l.stato,
      l.offerta_minima::float8, l.prezzo_base::float8,
      br.offerta_max::float8, br.prezzo_limite::float8,
      l.prossima_mossa, l.quando::text, ${istante("l.data_asta")}
    from public.lotti l
    join public.beni b on b.id = l.bene_id
    ${CON_RISERVATI}
    where l.stato = 'offerta_depositata' and l.censimento in ('promosso', 'watchlist')
  `);
  return ordinaOfferte(
    righe.map(
      (r): OffertaAperta => ({
        tipo: r.tipo === "asta" ? "asta" : "mercato",
        id: r.id,
        beneId: r.bene_id,
        codice: r.codice,
        nome: r.nome,
        stato: r.stato === "trattativa" ? "trattativa" : r.stato === "offerta_depositata" ? "offerta_depositata" : "offerta_fatta",
        prezzo: r.prezzo,
        base: r.base,
        offertaMax: r.offerta_max,
        prezzoLimite: r.prezzo_limite,
        prossimaMossa: r.prossima_mossa,
        quando: r.quando,
        dataAsta: r.data_asta,
      }),
    ),
  );
}

// ─── Scadenze (vista scadenzario) ────────────────────────────────────────────────────────────────

export type RigaScadenza = {
  data: string;
  /** Solo per termini d'asta, gare e visite fissate (ISO, UTC). */
  ora: string | null;
  tipo: string;
  /** Testo pronto della vista: dice anche di quale immobile, operazione o cantiere si tratta. */
  titolo: string;
  importo: number | null;
  codice: string | null;
  riferimento: string;
  riferimentoId: string;
  fonte: string;
  fonteId: string;
  /** La scheda dove si fa la cosa; null se non c'è una pagina a cui portare. */
  href: string | null;
};

export interface Scadenze {
  oggi: string;
  /** L'ultimo giorno compreso. */
  fino: string;
  giorni: number;
  /** Le scadenze passate e ancora aperte, dalla più vecchia (al massimo MAX_SCADUTE). */
  scadute: RigaScadenza[];
  totaleScadute: number;
  /** Da oggi a `fino` compresi, in ordine di data (al massimo MAX_PROSSIME). */
  prossime: RigaScadenza[];
  totaleProssime: number;
  /** Somme delle prossime: null se nessuna di quel verso ha un importo. */
  daPagare: number | null;
  daIncassare: number | null;
}

export const MAX_SCADUTE = 5;
const MAX_PROSSIME = 500;

type RigaScadenzaDb = {
  data: string;
  ora: string | null;
  tipo: string;
  /** Null quando chi legge non vede la riga da cui la vista prende il nome. */
  titolo: string | null;
  importo: number | null;
  codice: string | null;
  riferimento: string;
  riferimento_id: string;
  fonte: string;
  fonte_id: string;
};

const SELEZIONE_SCADENZE = sql`select s.data::text as data, ${istante("s.ora")} as ora, s.tipo, s.titolo, s.importo::float8 as importo,
    s.codice, s.riferimento, s.riferimento_id, s.fonte, s.fonte_id
  from public.scadenzario s`;

/** La pagina di una scadenza: la scheda di immobile, operazione, cantiere o fattura; le scadenze scritte a mano stanno in /scadenze. */
export function indirizzoScadenza(riferimento: string, id: string): string | null {
  switch (riferimento) {
    case "bene":
    case "operazione":
    case "cantiere":
    case "fattura":
      return indirizzoDi(riferimento, id);
    case "scadenza":
      return "/scadenze";
    default:
      // Incarichi e clienti di Renovation non hanno ancora una scheda nel gestionale.
      return null;
  }
}

function rigaScadenza(r: RigaScadenzaDb): RigaScadenza {
  return {
    data: r.data,
    ora: r.ora,
    tipo: r.tipo,
    titolo: r.titolo ?? nomeTipoScadenza(r.tipo),
    importo: r.importo,
    codice: r.codice,
    riferimento: r.riferimento,
    riferimentoId: r.riferimento_id,
    fonte: r.fonte,
    fonteId: r.fonte_id,
    href: indirizzoScadenza(r.riferimento, r.riferimento_id),
  };
}

export async function leggiScadenze(tx: Transazione, oggi: DataIso, giorni: number): Promise<Scadenze> {
  const fino = aggiungiGiorni(oggi, giorni);
  const conteggi = await tx.una<{ scadute: number; prossime: number }>(sql`
    select count(*) filter (where s.data < ${oggi}::date)::int as scadute,
      count(*) filter (where s.data between ${oggi}::date and ${fino}::date)::int as prossime
    from public.scadenzario s
  `);
  const scadute = await tx.righe<RigaScadenzaDb>(sql`${SELEZIONE_SCADENZE}
    where s.data < ${oggi}::date
    order by s.data, s.ora nulls last, s.titolo, s.fonte_id
    limit ${MAX_SCADUTE}`);
  const prossime = await tx.righe<RigaScadenzaDb>(sql`${SELEZIONE_SCADENZE}
    where s.data between ${oggi}::date and ${fino}::date
    order by s.data, s.ora nulls last, s.titolo, s.fonte_id
    limit ${MAX_PROSSIME}`);
  return {
    oggi,
    fino,
    giorni,
    scadute: scadute.map(rigaScadenza),
    totaleScadute: conteggi?.scadute ?? 0,
    prossime: prossime.map(rigaScadenza),
    totaleProssime: conteggi?.prossime ?? 0,
    ...totaliScadenze(prossime),
  };
}

// ─── Cassa e capitale ────────────────────────────────────────────────────────────────────────────

type SalvadanaioDb = {
  id: string;
  tipo: "persona" | "operazione" | "generale";
  nome: string;
  contatto_id: string | null;
  operazione_id: string | null;
  operazione_codice: string | null;
  operazione_nome: string | null;
  operazione_stato: string | null;
  budget: number | null;
};

type MovimentoDb = {
  id: string;
  data: string;
  tipo: TipoMovimento;
  importo: number;
  salvadanaio_id: string;
  verso_salvadanaio_id: string | null;
  contatto_id: string | null;
  voce: string | null;
  fuori_banca: boolean;
  previsto: boolean;
};

const COLONNE_MOVIMENTO = sql`m.id, m.data::text as data, m.tipo, m.importo::float8 as importo, m.salvadanaio_id,
  m.verso_salvadanaio_id, m.contatto_id, m.voce, m.fuori_banca, m.previsto`;

/** Un movimento come lo vuole il motore dei conti (come in Cassa e nella scheda operazione). */
function perMotore(m: MovimentoDb): MovimentoCassa {
  return {
    id: m.id,
    data: m.data,
    tipo: m.tipo,
    importo: m.importo,
    salvadanaio: m.salvadanaio_id,
    versoSalvadanaio: m.verso_salvadanaio_id,
    persona: m.contatto_id,
    voce: m.voce,
    fuoriBanca: m.fuori_banca,
  };
}

/** Un fondo generale conta come un salvadanaio senza persona, come nella Cassa. */
function salvadanaioPerMotore(s: SalvadanaioDb): Salvadanaio {
  return {
    id: s.id,
    nome: s.nome,
    tipo: s.tipo === "operazione" ? "operazione" : "persona",
    persona: s.contatto_id,
    operazione: s.operazione_id,
    budget: s.budget,
  };
}

export type CapitaleOperazione = {
  operazioneId: string;
  codice: string;
  nome: string;
  stato: string | null;
  /** Capitale messo dalle persone e non ancora tornato. */
  impegnato: number;
  /** Quanto c'è ancora nel salvadanaio dell'operazione. */
  saldo: number;
};

export interface Cassa {
  /** Quanti salvadanai ci sono: senza, la cassa non è cominciata. */
  salvadanai: number;
  /** Somma dei saldi a oggi: quanto deve esserci in banca. Null senza salvadanai. */
  sommaSalvadanai: number | null;
  /** Movimenti con errori: il motore li lascia fuori dai saldi finché non si correggono. */
  movimentiScartati: number;
  /** L'ultimo controllo con la banca, così come è stato salvato. */
  ultimaQuadratura: { data: string; saldoBanca: number; sommaSalvadanai: number; differenza: number } | null;
  /** I saldi dei salvadanai delle persone: soldi non ancora messi in un'operazione. */
  libero: number;
  /** I saldi dei fondi generali. */
  fondiGenerali: number;
  /** I saldi dei salvadanai delle operazioni. */
  cassaOperazioni: number;
  /** Spese previste e non ancora pagate: soldi già promessi. */
  bloccato: number;
  /** Capitale delle persone ancora dentro le operazioni (messo e non tornato). */
  impegnato: number;
  /** Per operazione, dal capitale impegnato più grande. */
  operazioni: CapitaleOperazione[];
  /** La somma dei salvadanai alla fine di ogni mese dell'ultimo anno, e oggi. */
  andamento: { data: string; somma: number | null }[];
}

export async function leggiCassa(tx: Transazione, oggi: DataIso): Promise<Cassa> {
  const salvadanai = await tx.righe<SalvadanaioDb>(sql`
    select s.id, s.tipo, s.nome, s.contatto_id, s.operazione_id, o.codice as operazione_codice, o.nome as operazione_nome,
      o.stato as operazione_stato, s.budget::float8 as budget
    from public.salvadanai s
    left join public.operazioni o on o.id = s.operazione_id
    order by s.tipo, coalesce(o.codice, s.nome), s.id
  `);
  // Come la pagina Cassa: i saldi «a oggi» contano i movimenti fino a oggi compreso.
  const movimenti = await tx.righe<MovimentoDb>(sql`
    select ${COLONNE_MOVIMENTO} from public.movimenti m where m.data <= ${oggi}::date order by m.data, m.creato_il, m.id
  `);
  const ultima = await tx.una<{ data: string; saldo_banca: number; somma_salvadanai: number; differenza: number }>(sql`
    select q.data::text as data, q.saldo_banca::float8 as saldo_banca, q.somma_salvadanai::float8 as somma_salvadanai,
      q.differenza::float8 as differenza
    from public.quadrature q
    order by q.data desc, q.creato_il desc
    limit 1
  `);

  const pagati = movimenti.filter((m) => !m.previsto).map(perMotore);
  const elenco = salvadanai.map((s) => ({ id: s.id }));
  const saldi = saldiPerSalvadanaio(pagati, elenco);
  const conti = quadratura(saldi, null);
  const saldoDi = (s: SalvadanaioDb): number => saldi.saldi[s.id] ?? 0;
  const diTipo = (tipo: SalvadanaioDb["tipo"]) => salvadanai.filter((s) => s.tipo === tipo);

  // Il bloccato sono le spese previste, come nella Cassa: un incasso previsto non blocca niente.
  const bloccato = somma(movimenti.filter((m) => m.previsto && m.tipo === "spesa").map((m) => m.importo));

  const operazioni = diTipo("operazione");
  const impegnatoPer = capitaleImpegnato(
    chiHaMessoCosa(
      pagati,
      salvadanai.filter((s) => s.tipo !== "generale").map(salvadanaioPerMotore),
    ),
    new Set(operazioni.map((s) => s.id)),
  );
  const perOperazione: CapitaleOperazione[] = operazioni
    .filter((s) => s.operazione_id !== null)
    .map((s) => ({
      operazioneId: s.operazione_id as string,
      codice: s.operazione_codice ?? s.nome,
      nome: s.operazione_nome ?? s.nome,
      stato: s.operazione_stato,
      impegnato: impegnatoPer.get(s.id) ?? 0,
      saldo: saldoDi(s),
    }))
    .filter((o) => inCentesimi(o.impegnato) !== 0 || inCentesimi(o.saldo) !== 0)
    .sort((a, b) => b.impegnato - a.impegnato || a.codice.localeCompare(b.codice, "it"));

  const andamento =
    salvadanai.length === 0
      ? []
      : dateAndamento(oggi).map((data) => ({
          data,
          somma: quadratura(
            saldiPerSalvadanaio(
              pagati.filter((m) => m.data <= data),
              elenco,
            ),
            null,
          ).sommaSaldi,
        }));

  return {
    salvadanai: salvadanai.length,
    sommaSalvadanai: salvadanai.length === 0 ? null : conti.sommaSaldi,
    movimentiScartati: saldi.scartati.length,
    ultimaQuadratura: ultima
      ? { data: ultima.data, saldoBanca: ultima.saldo_banca, sommaSalvadanai: ultima.somma_salvadanai, differenza: ultima.differenza }
      : null,
    libero: somma(diTipo("persona").map(saldoDi)),
    fondiGenerali: somma(diTipo("generale").map(saldoDi)),
    cassaOperazioni: somma(operazioni.map(saldoDi)),
    bloccato,
    impegnato: daCentesimi([...impegnatoPer.values()].reduce((totale, valore) => totale + inCentesimi(valore), 0)),
    operazioni: perOperazione,
    andamento,
  };
}

// ─── Cantieri attivi ─────────────────────────────────────────────────────────────────────────────

export type CantiereAttivo = {
  id: string;
  codice: string;
  nome: string;
  stato: StatoCantiere;
  operazioneId: string | null;
  operazioneCodice: string | null;
  clienteId: string | null;
  clienteNome: string | null;
  inizio: string | null;
  finePrevista: string | null;
  /** La fine prevista è passata e il cantiere non è finito. */
  inRitardo: boolean;
  /** Il quadro economico di oggi, calcolato come nella scheda del cantiere. */
  margine: Margine;
};

type CantiereDb = {
  id: string;
  codice: string;
  nome: string;
  stato: StatoCantiere;
  operazione_id: string | null;
  operazione_codice: string | null;
  cliente_id: string | null;
  cliente_nome: string | null;
  budget_lavori: number | null;
  inizio_previsto: string | null;
  fine_prevista: string | null;
  inizio_effettivo: string | null;
  in_ritardo: boolean;
};

/** I cantieri non chiusi, con avanzamento e scostamento dal computo (calcolaMargine, come la scheda). */
export async function leggiCantieri(tx: Transazione, oggi: DataIso): Promise<CantiereAttivo[]> {
  const cantieri = await tx.righe<CantiereDb>(sql`
    select c.id, c.codice, c.nome, c.stato, c.operazione_id, o.codice as operazione_codice, c.cliente_id, k.nome as cliente_nome,
      c.budget_lavori::float8 as budget_lavori, c.inizio_previsto::text as inizio_previsto, c.fine_prevista::text as fine_prevista,
      c.inizio_effettivo::text as inizio_effettivo,
      (c.fine_effettiva is null and c.fine_prevista < ${oggi}::date) as in_ritardo
    from public.cantieri c
    left join public.operazioni o on o.id = c.operazione_id
    left join public.contatti k on k.id = c.cliente_id
    where c.stato <> 'chiuso'
    order by case c.stato when 'in_corso' then 0 when 'sospeso' then 1 else 2 end, c.codice
  `);
  if (cantieri.length === 0) return [];
  const ids = cantieri.map((c) => c.id);
  const computo = await tx.righe<{ id: string; cantiere_id: string; importo: number; prezzo_riferimento: number | null }>(sql`
    select v.id, v.cantiere_id, v.importo::float8 as importo, v.prezzo_riferimento::float8 as prezzo_riferimento
    from public.computo_voci v where v.cantiere_id = any(${ids}::uuid[])
  `);
  const preventivi = await tx.righe<{ id: string; cantiere_id: string; stato: StatoPreventivo; importo: number }>(sql`
    select p.id, p.cantiere_id, p.stato, p.importo::float8 as importo from public.preventivi p where p.cantiere_id = any(${ids}::uuid[])
  `);
  const vociPreventivi = await tx.righe<{ cantiere_id: string; preventivo_id: string; computo_voce_id: string | null; importo: number }>(sql`
    select p.cantiere_id, pv.preventivo_id, pv.computo_voce_id, pv.importo::float8 as importo
    from public.preventivi_voci pv join public.preventivi p on p.id = pv.preventivo_id
    where p.cantiere_id = any(${ids}::uuid[])
  `);
  const varianti = await tx.righe<{ cantiere_id: string; stato: StatoVariante; importo: number }>(sql`
    select v.cantiere_id, v.stato, v.importo::float8 as importo from public.varianti v where v.cantiere_id = any(${ids}::uuid[])
  `);
  const sal = await tx.righe<{ id: string; cantiere_id: string; stato: StatoSal; importo: number; ritenuta: number }>(sql`
    select s.id, s.cantiere_id, s.stato, s.importo::float8 as importo, s.ritenuta::float8 as ritenuta
    from public.sal s where s.cantiere_id = any(${ids}::uuid[])
  `);
  const vociSal = await tx.righe<{ cantiere_id: string; sal_id: string; computo_voce_id: string | null; importo: number; percentuale: number | null }>(sql`
    select s.cantiere_id, sv.sal_id, sv.computo_voce_id, sv.importo::float8 as importo, sv.percentuale::float8 as percentuale
    from public.sal_voci sv join public.sal s on s.id = sv.sal_id
    where s.cantiere_id = any(${ids}::uuid[])
  `);
  const pagamenti = await tx.righe<{ cantiere_id: string; sal_id: string | null; stato: StatoPagamento; importo: number }>(sql`
    select pg.cantiere_id, pg.sal_id, pg.stato, pg.importo::float8 as importo from public.pagamenti pg where pg.cantiere_id = any(${ids}::uuid[])
  `);

  return cantieri.map((c) => {
    const di = <T extends { cantiere_id: string }>(righe: readonly T[]) => righe.filter((r) => r.cantiere_id === c.id);
    // Gli stessi ingressi di datiMargine (cantieri/_lib/quadro.ts): inizio effettivo, se no previsto.
    const margine = calcolaMargine({
      budget: c.budget_lavori,
      computo: di(computo).map((v) => ({ id: v.id, importo: v.importo, prezzoRiferimento: v.prezzo_riferimento })),
      preventivi: di(preventivi).map((p) => ({ id: p.id, stato: p.stato, importo: p.importo })),
      vociPreventivi: di(vociPreventivi).map((v) => ({ preventivoId: v.preventivo_id, computoVoceId: v.computo_voce_id, importo: v.importo })),
      varianti: di(varianti).map((v) => ({ stato: v.stato, importo: v.importo })),
      sal: di(sal).map((s) => ({ id: s.id, stato: s.stato, importo: s.importo, ritenuta: s.ritenuta })),
      vociSal: di(vociSal).map((v) => ({ salId: v.sal_id, computoVoceId: v.computo_voce_id, importo: v.importo, percentuale: v.percentuale })),
      pagamenti: di(pagamenti).map((p) => ({ salId: p.sal_id, stato: p.stato, importo: p.importo })),
      inizio: c.inizio_effettivo ?? c.inizio_previsto,
      fine: c.fine_prevista,
      oggi,
    });
    return {
      id: c.id,
      codice: c.codice,
      nome: c.nome,
      stato: c.stato,
      operazioneId: c.operazione_id,
      operazioneCodice: c.operazione_codice,
      clienteId: c.cliente_id,
      clienteNome: c.cliente_nome,
      inizio: c.inizio_effettivo ?? c.inizio_previsto,
      finePrevista: c.fine_prevista,
      inRitardo: c.in_ritardo === true,
      margine,
    };
  });
}

// ─── ROI e ROE delle operazioni ──────────────────────────────────────────────────────────────────

export type RendimentoOperazione = {
  id: string;
  codice: string;
  nome: string;
  stato: StatoOperazione;
  beneId: string;
  /** Il Calcolo ROI da cui viene il previsto: l'ultimo definitivo, se no l'ultimo preventivo (come la scheda). */
  calcolo: { tipo: "preventivo" | "definitivo"; versione: number; parametriEsempio: boolean } | null;
  /** Lo scenario target del calcolo. */
  previsto: PrevisioneConsuntivo | null;
  /** Dal libro cassa, solo quando ci sono spese e incassi (calcolaConsuntivo). */
  realizzato: {
    roi: number | null;
    roeAnnuo: number | null;
    utile: number | null;
    speso: number;
    incassato: number;
    mesi: number | null;
    /** Perché un numero manca (dati del libro cassa incompleti). */
    avvisi: string[];
  } | null;
  /** L'operazione non ha un salvadanaio: il realizzato non si può calcolare. */
  senzaCassa: boolean;
};

type OperazioneDb = {
  id: string;
  codice: string;
  nome: string;
  stato: StatoOperazione;
  bene_id: string;
  data_acquisto: string | null;
  data_chiusura: string | null;
  salvadanaio_id: string | null;
  salvadanaio_nome: string | null;
  budget: number | null;
};

type CalcoloDb = {
  bene_id: string;
  tipo: "preventivo" | "definitivo";
  versione: number;
  roi_target: number | null;
  roe_target: number | null;
  risultato: unknown;
  parametri_esempio: boolean;
};

/**
 * Le operazioni in corso e quelle chiuse nell'ultimo anno (le abbandonate no), con il ROI e il ROE
 * previsti dall'ultimo Calcolo ROI e quelli realizzati dal libro cassa. Gli stessi numeri del
 * Consuntivo della scheda operazione: stesso calcolo scelto, stesse spese e incassi, stesso cash out
 * (cashOutDaMovimenti) e stessi mesi.
 */
export async function leggiRendimenti(tx: Transazione, oggi: DataIso): Promise<RendimentoOperazione[]> {
  const chiuseDal = aggiungiMesi(oggi, -12);
  const operazioni = await tx.righe<OperazioneDb>(sql`
    select o.id, o.codice, o.nome, o.stato, o.bene_id, o.data_acquisto::text as data_acquisto, o.data_chiusura::text as data_chiusura,
      s.id as salvadanaio_id, s.nome as salvadanaio_nome, s.budget::float8 as budget
    from public.operazioni o
    left join public.salvadanai s on s.operazione_id = o.id
    where o.stato <> 'abbandonata' and (o.stato <> 'chiusa' or o.data_chiusura >= ${chiuseDal}::date)
    order by o.codice
  `);
  if (operazioni.length === 0) return [];
  const beni = operazioni.map((o) => o.bene_id);
  // Del risultato serve solo lo scenario target: il resto del JSON (anche grande) resta nel database.
  const calcoli = await tx.righe<CalcoloDb>(sql`
    select distinct on (c.bene_id) c.bene_id, c.tipo, c.versione::int as versione,
      c.roi_target::float8 as roi_target, c.roe_target::float8 as roe_target,
      jsonb_build_object('scenari', jsonb_build_object('target', c.risultato -> 'scenari' -> 'target')) as risultato,
      c.parametri_esempio
    from public.calcoli c
    where c.bene_id = any(${beni}::uuid[]) and c.tipo in ('preventivo', 'definitivo')
    order by c.bene_id, (c.tipo = 'definitivo') desc, c.versione desc
  `);
  const salvadanai = operazioni.map((o) => o.salvadanaio_id).filter((id): id is string => id !== null);
  // Tutto il libro cassa delle operazioni, senza limite di data, come la scheda operazione: i movimenti
  // previsti non sono ancora successi e non entrano nel consuntivo.
  const movimenti =
    salvadanai.length === 0
      ? []
      : await tx.righe<MovimentoDb>(sql`
          select ${COLONNE_MOVIMENTO} from public.movimenti m
          where not m.previsto and (m.salvadanaio_id = any(${salvadanai}::uuid[]) or m.verso_salvadanaio_id = any(${salvadanai}::uuid[]))
          order by m.data, m.creato_il, m.id
        `);

  const perBene = new Map(calcoli.map((c) => [c.bene_id, c]));
  const ordine = (stato: StatoOperazione): number => {
    const indice = (PERCORSO as readonly string[]).indexOf(stato);
    return indice === -1 ? PERCORSO.length : indice;
  };

  return operazioni
    .map((o): RendimentoOperazione => {
      const calcolo = perBene.get(o.bene_id) ?? null;
      const previsto = calcolo
        ? previsioneDaCalcolo({ roiTarget: calcolo.roi_target, roeTarget: calcolo.roe_target, risultato: calcolo.risultato })
        : null;
      let realizzato: RendimentoOperazione["realizzato"] = null;
      if (o.salvadanaio_id) {
        const id = o.salvadanaio_id;
        const motore = movimenti.filter((m) => m.salvadanaio_id === id || m.verso_salvadanaio_id === id).map(perMotore);
        const stato = statoSalvadanaioOperazione({ id, nome: o.salvadanaio_nome ?? o.nome, tipo: "operazione", operazione: o.id, budget: o.budget }, motore);
        // Come il Consuntivo: il confronto si fa solo quando ci sono spese e incassi delle vendite.
        if (stato.speso > 0 && stato.incassato > 0) {
          const primaData = motore.map((m) => m.data).sort()[0] ?? null;
          const mesi = mesiEffettivi(o.data_acquisto ?? primaData, o.data_chiusura ?? oggi);
          // Il cruscotto mostra ROI e ROE lordi, che non dipendono dall'imposta sull'utile: il motore
          // riceve zero e utile netto e ROE netto restano nel Consuntivo della scheda, con la loro stima.
          const r = calcolaConsuntivo(
            { speseTotali: stato.speso, incassi: stato.incassato, cashOut: cashOutDaMovimenti(motore, id), mesi },
            { impostaUtile: 0 },
            previsto ?? undefined,
          );
          realizzato = {
            roi: r.roi,
            roeAnnuo: r.roeAnnuo,
            utile: r.utile,
            speso: stato.speso,
            incassato: stato.incassato,
            mesi,
            avvisi: r.controlli.filter((c) => c.livello === "errore" && c.codice !== "parametri_non_validi").map((c) => c.messaggio),
          };
        }
      }
      return {
        id: o.id,
        codice: o.codice,
        nome: o.nome,
        stato: o.stato,
        beneId: o.bene_id,
        calcolo: calcolo ? { tipo: calcolo.tipo, versione: calcolo.versione, parametriEsempio: calcolo.parametri_esempio === true } : null,
        previsto,
        realizzato,
        senzaCassa: o.salvadanaio_id === null,
      };
    })
    .sort((a, b) => ordine(a.stato) - ordine(b.stato) || a.codice.localeCompare(b.codice, "it"));
}

// ─── Esiti delle aste contro il nostro max ───────────────────────────────────────────────────────

export type EsitoRecente = {
  id: string;
  lottoId: string;
  beneId: string;
  codice: string;
  nome: string;
  esperimento: number;
  data: string;
  esito: EsitoGara;
  base: number | null;
  aggiudicazione: number | null;
  nostroMax: number | null;
  analisi: AnalisiEsitoAsta;
};

export interface EsitiAste {
  /** Il primo giorno contato, o null per tutti. */
  dal: string | null;
  /** Le statistiche del motore sulle aste che si sono tenute (rinvii e sospensioni no, come in Esiti). */
  statistiche: StatisticheEsitiAste;
  /** Le aggiudicate per cui avevamo registrato il nostro max: la base di «avrebbe vinto». */
  conNostroMax: number;
  aggiudicateANoi: number;
  /** Le aggiudicate più recenti, dalla più nuova (al massimo MAX_ESITI_RECENTI). */
  recenti: EsitoRecente[];
}

export const MAX_ESITI_RECENTI = 8;

type EsitoDb = {
  id: string;
  lotto_id: string;
  bene_id: string;
  codice: string;
  nome: string;
  esperimento: number;
  data: string;
  esito: EsitoGara;
  prezzo_base: number | null;
  offerta_minima: number | null;
  nostro_max: number | null;
  prezzo_aggiudicazione: number | null;
  mq: number | null;
};

export async function leggiEsitiAste(tx: Transazione, dal: DataIso | null): Promise<EsitiAste> {
  const righe = await tx.righe<EsitoDb>(sql`
    select e.id, e.lotto_id, b.id as bene_id, b.codice, b.nome, e.esperimento::int as esperimento, e.data_asta::text as data, e.esito,
      e.prezzo_base::float8 as prezzo_base, e.offerta_minima::float8 as offerta_minima, e.nostro_max::float8 as nostro_max,
      e.prezzo_aggiudicazione::float8 as prezzo_aggiudicazione, e.mq::float8 as mq
    from public.esiti_asta e
    join public.lotti l on l.id = e.lotto_id
    join public.beni b on b.id = l.bene_id
    where e.esito = any(${ESITI_DELLE_STATISTICHE}::text[]) and (${dal}::date is null or e.data_asta >= ${dal}::date)
    order by e.data_asta desc, b.codice, e.esperimento desc
  `);
  const statistiche = statisticheEsitiAste(
    righe.map((e) => ({
      base: e.prezzo_base,
      offertaMinima: e.offerta_minima,
      nostroMax: e.nostro_max,
      aggiudicazione: e.prezzo_aggiudicazione,
      mq: e.mq,
      deserta: e.esito === "deserta",
    })),
  );
  // statistiche.esiti è nello stesso ordine delle righe: l'analisi di ogni esito sta allo stesso indice.
  const recenti: EsitoRecente[] = [];
  righe.forEach((e, indice) => {
    const analisi = statistiche.esiti[indice];
    if (!analisi || analisi.percentualeSullaBase === null || recenti.length >= MAX_ESITI_RECENTI) return;
    recenti.push({
      id: e.id,
      lottoId: e.lotto_id,
      beneId: e.bene_id,
      codice: e.codice,
      nome: e.nome,
      esperimento: e.esperimento,
      data: e.data,
      esito: e.esito,
      base: e.prezzo_base,
      aggiudicazione: e.prezzo_aggiudicazione,
      nostroMax: e.nostro_max,
      analisi,
    });
  });
  return {
    dal,
    statistiche,
    conNostroMax: statistiche.esiti.filter((a) => a.nostroMaxAvrebbeVinto !== null).length,
    aggiudicateANoi: righe.filter((e) => e.esito === "aggiudicato_noi").length,
    recenti,
  };
}

// ─── Tutto il cruscotto ──────────────────────────────────────────────────────────────────────────

export interface OpzioniCruscotto {
  /** Oggi a Roma, AAAA-MM-GG. */
  oggi: string;
  /** Fin dove guardano le scadenze, in giorni da oggi (da 1 a 90). */
  giorniScadenze: number;
  /** Il primo giorno degli esiti delle aste da contare, o null per tutti. */
  esitiDal: string | null;
}

export interface DatiCruscotto {
  oggi: string;
  pipeline: Pipeline;
  offerte: OffertaAperta[];
  scadenze: Scadenze;
  cassa: Cassa;
  cantieri: CantiereAttivo[];
  rendimenti: RendimentoOperazione[];
  esiti: EsitiAste;
  /** I gruppi di parametri in vigore ancora di esempio (nomi leggibili). */
  parametriEsempio: string[];
}

function controllaOpzioni(opzioni: OpzioniCruscotto): { oggi: DataIso; giorni: number; dal: DataIso | null } {
  if (!eDataIso(opzioni.oggi)) throw new RangeError(`Cruscotto: '${opzioni.oggi}' non è una data AAAA-MM-GG.`);
  if (opzioni.esitiDal !== null && !eDataIso(opzioni.esitiDal)) throw new RangeError(`Cruscotto: '${opzioni.esitiDal}' non è una data AAAA-MM-GG.`);
  const giorni = Number.isFinite(opzioni.giorniScadenze) ? Math.min(Math.max(Math.trunc(opzioni.giorniScadenze), 1), 90) : 7;
  return { oggi: opzioni.oggi, giorni, dal: opzioni.esitiDal };
}

/** Il cruscotto di chi non lo può vedere: tutto vuoto, nessun dato. */
export function cruscottoVuoto(opzioni: OpzioniCruscotto): DatiCruscotto {
  const { oggi, giorni, dal } = controllaOpzioni(opzioni);
  return {
    oggi,
    pipeline: { mercato: conteggiInOrdine(STATI_VIVI, []), aste: conteggiInOrdine(STATI_APERTI, []), watchlist: 0 },
    offerte: [],
    scadenze: {
      oggi,
      fino: aggiungiGiorni(oggi, giorni),
      giorni,
      scadute: [],
      totaleScadute: 0,
      prossime: [],
      totaleProssime: 0,
      daPagare: null,
      daIncassare: null,
    },
    cassa: {
      salvadanai: 0,
      sommaSalvadanai: null,
      movimentiScartati: 0,
      ultimaQuadratura: null,
      libero: 0,
      fondiGenerali: 0,
      cassaOperazioni: 0,
      bloccato: 0,
      impegnato: 0,
      operazioni: [],
      andamento: [],
    },
    cantieri: [],
    rendimenti: [],
    esiti: { dal, statistiche: statisticheEsitiAste([]), conNostroMax: 0, aggiudicateANoi: 0, recenti: [] },
    parametriEsempio: [],
  };
}

/**
 * Tutto il cruscotto in una transazione sola (le query vanno in fila, una connessione): i numeri
 * dei riquadri vengono dallo stesso momento. Solo per amministratore e soci.
 */
export async function datiCruscotto(utente: Utente, opzioni: OpzioniCruscotto): Promise<DatiCruscotto> {
  const { oggi, giorni, dal } = controllaOpzioni(opzioni);
  if (!eInterno(utente.ruolo)) return cruscottoVuoto(opzioni);
  return comeUtente(utente, async (tx) => {
    const pipeline = await leggiPipeline(tx);
    const offerte = await leggiOfferteAperte(tx);
    const scadenze = await leggiScadenze(tx, oggi, giorni);
    const cassa = await leggiCassa(tx, oggi);
    const cantieri = await leggiCantieri(tx, oggi);
    const rendimenti = await leggiRendimenti(tx, oggi);
    const esiti = await leggiEsitiAste(tx, dal);
    const parametriEsempio = await gruppiDiEsempio(tx);
    return { oggi, pipeline, offerte, scadenze, cassa, cantieri, rendimenti, esiti, parametriEsempio };
  });
}
