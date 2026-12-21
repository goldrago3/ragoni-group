import "server-only";
// La cassa sul database: movimenti, salvadanai e quadrature (migrazione 0007). I conti li fa il
// motore (@/conti: effetto in banca, saldi, stato di un salvadanaio d'operazione, chi ha messo cosa,
// quadratura); il database tiene i dati e le sue regole (vincoli, persona dei versamenti, somma della
// quadratura). Tutto con i permessi di chi chiede: la cassa è solo per amministratore e soci, e le
// policy lo fanno valere anche qui (chi non è interno non vede righe e non scrive).
import {
  chiHaMessoCosa,
  daCentesimi,
  effettoBanca,
  inCentesimi,
  quadratura,
  saldiPerSalvadanaio,
  statoSalvadanaioOperazione,
  validaMovimento,
  type ApportoPersona,
  type CodiceControlloMovimento,
  type MovimentoCassa,
  type Salvadanaio,
  type StatoSalvadanaioOperazione,
} from "@/conti";
import { adesso, dataIso, formatoData, formatoEuro, leggiNumero } from "@/lib/formato";
import { comeUtente, type Utente } from "@/server/contesto";
import { ErroreDati, sql, type Frammento, type Transazione } from "@/server/db";
import {
  campiPerTipo,
  nomeSalvadanaio,
  type FiltroSolo,
  type OpzioneSalvadanaio,
  type TipoMovimento,
  type TipoSalvadanaio,
  type Voce,
} from "@/app/(interno)/cassa/valori";

/** Oggi a Roma, 'AAAA-MM-GG': la data dei saldi «a oggi» e il limite delle quadrature. */
export function oggi(): string {
  return dataIso(adesso());
}

/** Un istante come testo ISO in UTC: <Data> e il browser lo leggono senza dubbi sulla zona. */
export function istanteIso(colonna: string): Frammento {
  return sql.grezzo(`to_char(${colonna} at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"')`);
}

async function nomiContatti(tx: Transazione, ids: readonly (string | null)[]): Promise<Map<string, string>> {
  const unici = [...new Set(ids.filter((id): id is string => id !== null))];
  if (unici.length === 0) return new Map();
  const righe = await tx.righe<{ id: string; nome: string }>(sql`select id, nome from public.contatti where id = any(${unici}::uuid[])`);
  return new Map(righe.map((r) => [r.id, r.nome]));
}

// ---------------------------------------------------------------------------------------------
// Salvadanai letti dal database

export type SalvadanaioCassa = {
  id: string;
  tipo: TipoSalvadanaio;
  nome: string;
  attivo: boolean;
  note: string | null;
  budget: number | null;
  contatto_id: string | null;
  contatto_nome: string | null;
  operazione_id: string | null;
  operazione_codice: string | null;
  operazione_nome: string | null;
  operazione_stato: string | null;
  /** Quanti movimenti lo toccano (anche come arrivo di uno spostamento). */
  movimenti: number;
  creato_il: string;
  aggiornato_il: string;
};

const SELEZIONE_SALVADANAI = sql`select s.id, s.tipo, s.nome, s.attivo, s.note, s.budget::float8 as budget,
    s.contatto_id, c.nome as contatto_nome,
    s.operazione_id, o.codice as operazione_codice, o.nome as operazione_nome, o.stato as operazione_stato,
    (select count(*)::int from public.movimenti m where m.salvadanaio_id = s.id or m.verso_salvadanaio_id = s.id) as movimenti,
    ${istanteIso("s.creato_il")} as creato_il, ${istanteIso("s.aggiornato_il")} as aggiornato_il
  from public.salvadanai s
  left join public.contatti c on c.id = s.contatto_id
  left join public.operazioni o on o.id = s.operazione_id`;

/** Prima le operazioni (per codice), poi le persone e i fondi generali (per nome). */
const ORDINE_SALVADANAI = sql`order by case s.tipo when 'operazione' then 0 when 'persona' then 1 else 2 end,
  lower(coalesce(o.codice, c.nome, s.nome)), s.id`;

export async function leggiSalvadanai(tx: Transazione): Promise<SalvadanaioCassa[]> {
  return tx.righe<SalvadanaioCassa>(sql`${SELEZIONE_SALVADANAI} ${ORDINE_SALVADANAI}`);
}

function opzioneSalvadanaio(s: SalvadanaioCassa): OpzioneSalvadanaio {
  return { id: s.id, tipo: s.tipo, nome: nomeSalvadanaio(s), attivo: s.attivo };
}

// ---------------------------------------------------------------------------------------------
// Dal database al motore dei conti

/** Le colonne di un movimento che servono al motore. */
export type RigaMotore = {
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

const COLONNE_MOTORE = sql`m.id, m.data::text as data, m.tipo, m.importo::float8 as importo, m.salvadanaio_id,
  m.verso_salvadanaio_id, m.contatto_id, m.voce, m.fuori_banca, m.previsto`;

export function perMotore(m: RigaMotore): MovimentoCassa {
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

/**
 * Un salvadanaio come lo vuole il motore, che conosce persone e operazioni. Un fondo generale conta
 * come un salvadanaio senza persona: niente spese di tasca su di lui, e fuori da «chi ha messo cosa».
 */
export function salvadanaioPerMotore(
  s: Pick<SalvadanaioCassa, "id" | "nome" | "tipo" | "contatto_id" | "operazione_id" | "budget">,
  bloccato = 0,
): Salvadanaio {
  return {
    id: s.id,
    nome: s.nome,
    tipo: s.tipo === "operazione" ? "operazione" : "persona",
    persona: s.contatto_id,
    operazione: s.operazione_id,
    budget: s.budget,
    bloccato,
  };
}

/**
 * Quanto il movimento cambia il saldo della banca (motore): versamenti e incassi +, restituzioni e
 * spese −, spostamenti e spese di tasca 0. Un movimento previsto non è ancora pagato: 0.
 */
export function effettoInBanca(m: Pick<RigaMotore, "tipo" | "importo" | "fuori_banca" | "previsto">): number | null {
  if (m.previsto) return 0;
  return effettoBanca({ tipo: m.tipo, importo: m.importo, fuoriBanca: m.fuori_banca });
}

/** Quanto il movimento cambia il saldo di un salvadanaio: da lì escono i soldi, o lì arrivano. */
export function effettoSulSalvadanaio(m: RigaMotore, salvadanaio: string): number {
  if (m.previsto) return 0;
  return saldiPerSalvadanaio([perMotore(m)]).saldi[salvadanaio] ?? 0;
}

// ---------------------------------------------------------------------------------------------
// I conti della cassa: saldi, stato delle operazioni, chi ha messo cosa

export type StatoSalvadanaio = SalvadanaioCassa & {
  nomeVisibile: string;
  /** Il saldo alla data dei conti (motore). */
  saldo: number;
  /** Spese previste non ancora pagate. */
  bloccato: number;
  /** La data dell'ultimo movimento pagato. */
  ultimo: string | null;
  /** Solo per le operazioni: budget, speso, disponibile, budget residuo, margine (motore). */
  stato: StatoSalvadanaioOperazione | null;
};

export type ApportoVisibile = ApportoPersona & {
  personaNome: string;
  operazioneId: string | null;
  operazioneCodice: string | null;
  operazioneNome: string | null;
};

export interface Scartato {
  id: string | null;
  motivi: string[];
}

export interface ContiCassa {
  salvadanai: StatoSalvadanaio[];
  /** La somma dei saldi: è quanto deve esserci in banca. */
  somma: number | null;
  /** Gli avvisi del motore (movimenti con errori, che non contano). */
  avvisi: string[];
  scartati: Scartato[];
  apporti: ApportoVisibile[];
  /** Le spese pagate di tasca: prestiti delle persone alle operazioni. */
  speseDiTasca: number;
}

/** I conti dai dati letti, tutti col motore. I movimenti previsti contano solo come «bloccato». */
export function calcolaConti(
  salvadanai: readonly SalvadanaioCassa[],
  movimenti: readonly RigaMotore[],
  nomiPersone: ReadonlyMap<string, string>,
): ContiCassa {
  const pagati = movimenti.filter((m) => !m.previsto).map(perMotore);
  const bloccato = new Map<string, number>();
  const ultimo = new Map<string, string>();
  for (const m of movimenti) {
    if (m.previsto) {
      if (m.tipo === "spesa") bloccato.set(m.salvadanaio_id, (bloccato.get(m.salvadanaio_id) ?? 0) + inCentesimi(m.importo));
      continue;
    }
    for (const id of [m.salvadanaio_id, m.verso_salvadanaio_id]) {
      if (id !== null && (ultimo.get(id) ?? "") < m.data) ultimo.set(id, m.data);
    }
  }
  const saldi = saldiPerSalvadanaio(
    pagati,
    salvadanai.map((s) => ({ id: s.id })),
  );
  // Senza saldo della banca la quadratura dà solo la somma dei saldi e gli avvisi sui movimenti scartati.
  const conti = quadratura(saldi, null);
  const stati: StatoSalvadanaio[] = salvadanai.map((s) => {
    const bloccatoS = daCentesimi(bloccato.get(s.id) ?? 0);
    return {
      ...s,
      nomeVisibile: nomeSalvadanaio(s),
      saldo: saldi.saldi[s.id] ?? 0,
      bloccato: bloccatoS,
      ultimo: ultimo.get(s.id) ?? null,
      stato: s.tipo === "operazione" ? statoSalvadanaioOperazione(salvadanaioPerMotore(s, bloccatoS), pagati) : null,
    };
  });
  const perId = new Map(salvadanai.map((s) => [s.id, s]));
  const apporti: ApportoVisibile[] = chiHaMessoCosa(
    pagati,
    salvadanai.filter((s) => s.tipo !== "generale").map((s) => salvadanaioPerMotore(s)),
  )
    .map((a) => {
      const s = perId.get(a.salvadanaio);
      return {
        ...a,
        personaNome: nomiPersone.get(a.persona) ?? "Persona non in rubrica",
        operazioneId: s?.operazione_id ?? null,
        operazioneCodice: s?.operazione_codice ?? null,
        operazioneNome: s?.operazione_nome ?? s?.nome ?? null,
      };
    })
    .sort(
      (a, b) =>
        (a.operazioneCodice ?? "").localeCompare(b.operazioneCodice ?? "", "it") ||
        a.personaNome.localeCompare(b.personaNome, "it") ||
        a.persona.localeCompare(b.persona),
    );
  return {
    salvadanai: stati,
    somma: conti.sommaSaldi,
    avvisi: conti.controlli.filter((c) => c.livello === "avviso").map((c) => c.messaggio),
    scartati: saldi.scartati.map((s) => ({ id: s.id, motivi: s.controlli.map((c) => c.messaggio) })),
    apporti,
    speseDiTasca: daCentesimi(apporti.reduce((totale, a) => totale + inCentesimi(a.speseFuoriBanca), 0)),
  };
}

/** Chi ha messo cosa, sommato per persona su tutte le operazioni. */
export type ApportoTotalePersona = {
  persona: string;
  personaNome: string;
  /** In quante operazioni ha messo o ripreso soldi. */
  operazioni: number;
  versamenti: number;
  spostamentiDentro: number;
  speseFuoriBanca: number;
  restituzioni: number;
  spostamentiFuori: number;
  incassiFuoriBanca: number;
  netto: number;
};

/**
 * Le righe del motore (una per persona e operazione) sommate per persona, al centesimo: la vista
 * «per persona» di chi ha messo cosa. Nessun conto nuovo: solo la somma di quelli del motore.
 */
export function apportiPerPersona(apporti: readonly ApportoVisibile[]): ApportoTotalePersona[] {
  const perPersona = new Map<string, ApportoTotalePersona>();
  const somma = (a: number, b: number) => daCentesimi(inCentesimi(a) + inCentesimi(b));
  for (const a of apporti) {
    const voce = perPersona.get(a.persona);
    if (!voce) {
      perPersona.set(a.persona, {
        persona: a.persona,
        personaNome: a.personaNome,
        operazioni: 1,
        versamenti: a.versamenti,
        spostamentiDentro: a.spostamentiDentro,
        speseFuoriBanca: a.speseFuoriBanca,
        restituzioni: a.restituzioni,
        spostamentiFuori: a.spostamentiFuori,
        incassiFuoriBanca: a.incassiFuoriBanca,
        netto: a.netto,
      });
      continue;
    }
    voce.operazioni += 1;
    voce.versamenti = somma(voce.versamenti, a.versamenti);
    voce.spostamentiDentro = somma(voce.spostamentiDentro, a.spostamentiDentro);
    voce.speseFuoriBanca = somma(voce.speseFuoriBanca, a.speseFuoriBanca);
    voce.restituzioni = somma(voce.restituzioni, a.restituzioni);
    voce.spostamentiFuori = somma(voce.spostamentiFuori, a.spostamentiFuori);
    voce.incassiFuoriBanca = somma(voce.incassiFuoriBanca, a.incassiFuoriBanca);
    voce.netto = somma(voce.netto, a.netto);
  }
  return [...perPersona.values()].sort((a, b) => a.personaNome.localeCompare(b.personaNome, "it") || a.persona.localeCompare(b.persona));
}

export interface PanoramicaCassa extends ContiCassa {
  data: string;
  ultimaQuadratura: RigaQuadratura | null;
  righeDaAbbinare: number;
  /** Operazioni vive che non hanno ancora un salvadanaio: i loro soldi non si possono segnare. */
  senzaSalvadanaio: { id: string; codice: string; nome: string }[];
}

/** Saldi, stato delle operazioni, chi ha messo cosa, ultima quadratura: alla data (di norma oggi). */
export async function panoramicaCassa(utente: Utente, data = oggi()): Promise<PanoramicaCassa> {
  return comeUtente(utente, async (tx) => {
    const salvadanai = await leggiSalvadanai(tx);
    const movimenti = await tx.righe<RigaMotore>(
      sql`select ${COLONNE_MOTORE} from public.movimenti m where m.data <= ${data}::date order by m.data, m.creato_il, m.id`,
    );
    const nomi = await nomiContatti(tx, [...salvadanai.map((s) => s.contatto_id), ...movimenti.map((m) => m.contatto_id)]);
    const ultima = await tx.una<RigaQuadratura>(sql`${SELEZIONE_QUADRATURE} order by q.data desc, q.creato_il desc limit 1`);
    const daAbbinare = await tx.una<{ n: number }>(sql`select count(*)::int as n from public.righe_estratto where stato = 'da_abbinare'`);
    const senza = await tx.righe<{ id: string; codice: string; nome: string }>(sql`select o.id, o.codice, o.nome from public.operazioni o
      where o.stato in ('accettata', 'acquistata', 'in_lavori', 'in_vendita')
        and not exists (select 1 from public.salvadanai s where s.operazione_id = o.id)
      order by o.codice`);
    return {
      data,
      ...calcolaConti(salvadanai, movimenti, nomi),
      ultimaQuadratura: ultima,
      righeDaAbbinare: daAbbinare?.n ?? 0,
      senzaSalvadanaio: senza,
    };
  });
}

// ---------------------------------------------------------------------------------------------
// Movimenti: elenco e scheda

export const ORDINI_MOVIMENTI = { data: "m.data", importo: "m.importo" } as const;
export type OrdineMovimenti = keyof typeof ORDINI_MOVIMENTI;

export interface FiltriMovimenti {
  salvadanaio?: string | undefined;
  tipo?: TipoMovimento | undefined;
  voce?: Voce | undefined;
  dal?: string | undefined;
  al?: string | undefined;
  testo?: string | undefined;
  solo?: FiltroSolo | undefined;
  ordina: OrdineMovimenti;
  verso: "asc" | "desc";
  pagina: number;
  perPagina: number;
}

/** Un salvadanaio come si mostra in una riga: il nome intero, e per le operazioni codice e nome a parte. */
export type SalvadanaioBreve = {
  id: string;
  tipo: TipoSalvadanaio;
  nome: string;
  codice: string | null;
  operazioneId: string | null;
  operazioneNome: string | null;
};

/** Un movimento come si mostra: nomi dei salvadanai e della persona, effetto in banca (motore). */
export type RigaMovimento = RigaMotore & {
  descrizione: string;
  note: string | null;
  documento_id: string | null;
  documento_titolo: string | null;
  salvadanaio: SalvadanaioBreve;
  arrivo: SalvadanaioBreve | null;
  contatto_nome: string | null;
  abbinato: boolean;
  creato_il: string;
  aggiornato_il: string;
  creato_da_nome: string | null;
  /** Effetto in banca: 0 per spostamenti, spese di tasca e previsti; null se il motore non lo conta. */
  effetto: number | null;
};

type RigaMovimentoDb = RigaMotore & {
  descrizione: string;
  note: string | null;
  documento_id: string | null;
  documento_titolo: string | null;
  s_tipo: TipoSalvadanaio;
  s_nome: string;
  s_contatto: string | null;
  s_codice: string | null;
  s_operazione: string | null;
  s_operazione_id: string | null;
  v_tipo: TipoSalvadanaio | null;
  v_nome: string | null;
  v_contatto: string | null;
  v_codice: string | null;
  v_operazione: string | null;
  v_operazione_id: string | null;
  contatto_nome: string | null;
  abbinato: boolean;
  creato_il: string;
  aggiornato_il: string;
  creato_da_nome: string | null;
};

const SELEZIONE_MOVIMENTI = sql`select ${COLONNE_MOTORE}, m.descrizione, m.note, m.documento_id, d.titolo as documento_titolo,
    s.tipo as s_tipo, s.nome as s_nome, sc.nome as s_contatto, so.codice as s_codice, so.nome as s_operazione, s.operazione_id as s_operazione_id,
    v.tipo as v_tipo, v.nome as v_nome, vc.nome as v_contatto, vo.codice as v_codice, vo.nome as v_operazione, v.operazione_id as v_operazione_id,
    c.nome as contatto_nome,
    exists (select 1 from public.righe_estratto r where r.movimento_id = m.id) as abbinato,
    ${istanteIso("m.creato_il")} as creato_il, ${istanteIso("m.aggiornato_il")} as aggiornato_il, p.nome as creato_da_nome
  from public.movimenti m
  join public.salvadanai s on s.id = m.salvadanaio_id
  left join public.contatti sc on sc.id = s.contatto_id
  left join public.operazioni so on so.id = s.operazione_id
  left join public.salvadanai v on v.id = m.verso_salvadanaio_id
  left join public.contatti vc on vc.id = v.contatto_id
  left join public.operazioni vo on vo.id = v.operazione_id
  left join public.contatti c on c.id = m.contatto_id
  left join public.documenti d on d.id = m.documento_id
  left join public.profili p on p.id = m.creato_da`;

function breve(
  id: string,
  tipo: TipoSalvadanaio,
  nome: string,
  contatto: string | null,
  codice: string | null,
  operazione: string | null,
  operazioneId: string | null,
): SalvadanaioBreve {
  return {
    id,
    tipo,
    nome: nomeSalvadanaio({ tipo, nome, contatto_nome: contatto, operazione_codice: codice, operazione_nome: operazione }),
    codice: tipo === "operazione" ? codice : null,
    operazioneId,
    operazioneNome: operazione,
  };
}

function vistaMovimento(r: RigaMovimentoDb): RigaMovimento {
  return {
    id: r.id,
    data: r.data,
    tipo: r.tipo,
    importo: r.importo,
    salvadanaio_id: r.salvadanaio_id,
    verso_salvadanaio_id: r.verso_salvadanaio_id,
    contatto_id: r.contatto_id,
    voce: r.voce,
    fuori_banca: r.fuori_banca,
    previsto: r.previsto,
    descrizione: r.descrizione,
    note: r.note,
    documento_id: r.documento_id,
    documento_titolo: r.documento_titolo,
    salvadanaio: breve(r.salvadanaio_id, r.s_tipo, r.s_nome, r.s_contatto, r.s_codice, r.s_operazione, r.s_operazione_id),
    arrivo:
      r.verso_salvadanaio_id && r.v_tipo && r.v_nome
        ? breve(r.verso_salvadanaio_id, r.v_tipo, r.v_nome, r.v_contatto, r.v_codice, r.v_operazione, r.v_operazione_id)
        : null,
    contatto_nome: r.contatto_nome,
    abbinato: r.abbinato,
    creato_il: r.creato_il,
    aggiornato_il: r.aggiornato_il,
    creato_da_nome: r.creato_da_nome,
    effetto: effettoInBanca(r),
  };
}

/** I movimenti scelti da una condizione (`where …`), come si mostrano: per gli estratti conto. */
export async function leggiMovimenti(tx: Transazione, dove: Frammento): Promise<RigaMovimento[]> {
  const righe = await tx.righe<RigaMovimentoDb>(sql`${SELEZIONE_MOVIMENTI} ${dove}`);
  return righe.map(vistaMovimento);
}

/** Solo le colonne del motore dei movimenti scelti (`where …`): per proposte di abbinamento e conti. */
export async function movimentiMotore(tx: Transazione, dove: Frammento): Promise<RigaMotore[]> {
  return tx.righe<RigaMotore>(sql`select ${COLONNE_MOTORE} from public.movimenti m ${dove}`);
}

/** I filtri dell'elenco come condizioni SQL. Gli id e le date arrivano già controllati dalla pagina. */
function condizioniMovimenti(f: FiltriMovimenti): Frammento[] {
  const condizioni: Frammento[] = [];
  if (f.salvadanaio) condizioni.push(sql`(m.salvadanaio_id = ${f.salvadanaio}::uuid or m.verso_salvadanaio_id = ${f.salvadanaio}::uuid)`);
  if (f.tipo) condizioni.push(sql`m.tipo = ${f.tipo}`);
  if (f.voce) condizioni.push(sql`m.voce = ${f.voce}`);
  if (f.dal) condizioni.push(sql`m.data >= ${f.dal}::date`);
  if (f.al) condizioni.push(sql`m.data <= ${f.al}::date`);
  if (f.solo === "in_banca") condizioni.push(sql`m.effetto_banca <> 0`);
  if (f.solo === "fuori_banca") condizioni.push(sql`m.fuori_banca`);
  if (f.solo === "previsti") condizioni.push(sql`m.previsto`);
  const testo = f.testo?.trim();
  if (testo) {
    const modello = `%${testo.replace(/[%_\\]/g, (c) => `\\${c}`)}%`;
    const importo = leggiNumero(testo);
    condizioni.push(
      importo !== null && importo > 0
        ? sql`(m.descrizione ilike ${modello} or m.note ilike ${modello} or m.importo = ${importo})`
        : sql`(m.descrizione ilike ${modello} or m.note ilike ${modello})`,
    );
  }
  return condizioni;
}

export type TotaliMovimenti = {
  conteggio: number;
  /** Entrate e uscite in banca dei movimenti filtrati (l'effetto calcolato dal database, uguale al motore). */
  entrate: number;
  uscite: number;
  /** Spese pagate di tasca: prestiti all'operazione, fuori dalla banca. */
  diTasca: number;
  /**
   * I previsti, in due totali che non si sommano: da pagare escono dalla banca quando si pagano
   * (spese e restituzioni), da incassare ci entrano (incassi e versamenti).
   */
  daPagare: number;
  daIncassare: number;
};

/** Una pagina di movimenti, il totale e i totali di tutti i movimenti filtrati. */
export async function elencoMovimenti(
  utente: Utente,
  f: FiltriMovimenti,
): Promise<{ righe: RigaMovimento[]; totale: number; totali: TotaliMovimenti }> {
  const perPagina = Math.min(Math.max(Math.trunc(f.perPagina), 1), 200);
  const pagina = Math.max(Math.trunc(f.pagina), 1);
  const condizioni = condizioniMovimenti(f);
  const dove = condizioni.length > 0 ? sql`where ${sql.unisci(condizioni, " and ")}` : sql.vuoto;
  const ordine = sql.colonna(ORDINI_MOVIMENTI[f.ordina], Object.values(ORDINI_MOVIMENTI));
  return comeUtente(utente, async (tx) => {
    const totali = await tx.una<TotaliMovimenti>(sql`select count(*)::int as conteggio,
        coalesce(sum(m.effetto_banca) filter (where m.effetto_banca > 0), 0)::float8 as entrate,
        coalesce(sum(-m.effetto_banca) filter (where m.effetto_banca < 0), 0)::float8 as uscite,
        coalesce(sum(m.importo) filter (where m.fuori_banca), 0)::float8 as "diTasca",
        coalesce(sum(m.importo) filter (where m.previsto and m.tipo in ('spesa', 'restituzione')), 0)::float8 as "daPagare",
        coalesce(sum(m.importo) filter (where m.previsto and m.tipo in ('incasso', 'versamento')), 0)::float8 as "daIncassare"
      from public.movimenti m ${dove}`);
    const righe = await tx.righe<RigaMovimentoDb>(sql`${SELEZIONE_MOVIMENTI} ${dove}
      order by ${ordine} ${sql.direzione(f.verso)}, m.data desc, m.creato_il desc, m.id
      limit ${perPagina} offset ${(pagina - 1) * perPagina}`);
    return {
      righe: righe.map(vistaMovimento),
      totale: totali?.conteggio ?? 0,
      totali: totali ?? { conteggio: 0, entrate: 0, uscite: 0, diTasca: 0, daPagare: 0, daIncassare: 0 },
    };
  });
}

export type SchedaMovimento = RigaMovimento & {
  /** La riga dell'estratto conto a cui è abbinato. */
  riga: { id: string; estratto_id: string; nome_file: string; data: string; importo: number } | null;
};

/** Un movimento, o null se non esiste o se la RLS non lo fa vedere. */
export async function schedaMovimento(utente: Utente, id: string): Promise<SchedaMovimento | null> {
  return comeUtente(utente, async (tx) => {
    const r = await tx.una<RigaMovimentoDb>(sql`${SELEZIONE_MOVIMENTI} where m.id = ${id}`);
    if (!r) return null;
    const riga = await tx.una<NonNullable<SchedaMovimento["riga"]>>(sql`select r.id, r.estratto_id, e.nome_file, r.data::text as data,
        r.importo::float8 as importo
      from public.righe_estratto r join public.estratti_conto e on e.id = r.estratto_id where r.movimento_id = ${id}`);
    return { ...vistaMovimento(r), riga };
  });
}

export type PersonaCassa = { id: string; nome: string };

/**
 * Le tendine del modulo: i salvadanai e le persone che mettono o ricevono soldi (soci, investitori,
 * chi ha un salvadanaio, una posizione o già un movimento), più quella del movimento che si modifica.
 */
export async function opzioniMovimento(
  utente: Utente,
  persona: string | null = null,
): Promise<{ salvadanai: OpzioneSalvadanaio[]; persone: PersonaCassa[] }> {
  return comeUtente(utente, async (tx) => {
    const salvadanai = await leggiSalvadanai(tx);
    const persone = await tx.righe<PersonaCassa>(sql`select c.id, c.nome from public.contatti c
      where c.id = ${persona}::uuid
        or (c.anonimizzato_il is null and not c.archiviato and (
          c.categorie && array['socio', 'investitore']::text[]
          or exists (select 1 from public.salvadanai s where s.contatto_id = c.id)
          or exists (select 1 from public.posizioni p where p.contatto_id = c.id)
          or exists (select 1 from public.movimenti m where m.contatto_id = c.id)))
      order by lower(c.nome), c.id`);
    return { salvadanai: salvadanai.map(opzioneSalvadanaio), persone };
  });
}

// ---------------------------------------------------------------------------------------------
// Movimenti: controlli e scritture

export interface DatiMovimento {
  data: string;
  tipo: TipoMovimento;
  salvadanaio: string;
  verso?: string | undefined;
  voce?: Voce | undefined;
  persona?: string | undefined;
  descrizione: string;
  importo: number;
  fuoriBanca: boolean;
  previsto: boolean;
  note?: string | undefined;
}

type SalvadanaioPerControllo = Pick<
  SalvadanaioCassa,
  "id" | "tipo" | "nome" | "attivo" | "contatto_id" | "contatto_nome" | "operazione_id" | "operazione_codice" | "operazione_nome" | "budget"
>;

/** Il campo del modulo di ogni controllo del motore. */
const CAMPO_DEL_CONTROLLO: Record<Exclude<CodiceControlloMovimento, "salvadanaio_sconosciuto">, string> = {
  movimento_non_valido: "tipo",
  salvadanaio_mancante: "salvadanaio",
  tipo_non_valido: "tipo",
  data_non_valida: "data",
  importo_non_valido: "importo",
  verso_mancante: "verso",
  verso_non_ammesso: "verso",
  verso_uguale: "verso",
  voce_non_ammessa: "voce",
  fuori_banca_non_ammesso: "pagamento",
  persona_mancante: "persona",
};

/**
 * Gli errori di un movimento, campo per campo: prima le regole del motore (validaMovimento), poi
 * quelle del database dette con parole chiare (voce per spese e incassi, persona dei versamenti,
 * previsti), poi i salvadanai chiusi. `prima` sono i salvadanai che il movimento usa già: chiusi
 * o no, restano ammessi quando lo si modifica.
 */
export function erroriMovimento(
  d: DatiMovimento,
  salvadanai: readonly SalvadanaioPerControllo[],
  prima?: { salvadanaio: string; verso: string | null },
): Record<string, string> {
  const errori: Record<string, string> = {};
  const metti = (campo: string, messaggio: string) => {
    errori[campo] ??= messaggio;
  };
  const conosciuti = new Set(salvadanai.map((s) => s.id));
  const controlli = validaMovimento(
    {
      data: d.data,
      tipo: d.tipo,
      importo: d.importo,
      salvadanaio: d.salvadanaio,
      versoSalvadanaio: d.verso ?? null,
      persona: d.persona ?? null,
      voce: d.voce ?? null,
      fuoriBanca: d.fuoriBanca,
    },
    salvadanai.map((s) => salvadanaioPerMotore(s)),
  );
  for (const controllo of controlli) {
    if (controllo.livello !== "errore") continue;
    if (controllo.codice === "salvadanaio_sconosciuto") {
      const campo = conosciuti.has(d.salvadanaio) ? "verso" : "salvadanaio";
      metti(campo, "Salvadanaio non trovato: scegline uno dall'elenco.");
    } else {
      metti(CAMPO_DEL_CONTROLLO[controllo.codice], controllo.messaggio);
    }
  }
  const salvadanaio = salvadanai.find((s) => s.id === d.salvadanaio);
  if ((d.tipo === "spesa" || d.tipo === "incasso") && !d.voce) metti("voce", "Scegli la voce: serve al consuntivo dell'operazione.");
  if ((d.tipo === "versamento" || d.tipo === "restituzione") && salvadanaio && salvadanaio.tipo !== "persona" && !d.persona) {
    metti("persona", d.tipo === "versamento" ? "Indica chi versa i soldi." : "Indica a chi tornano i soldi.");
  }
  if (d.previsto && d.tipo !== "spesa" && d.tipo !== "incasso") metti("pagamento", "Solo spese e incassi possono essere «non ancora pagati».");
  if (d.previsto && d.fuoriBanca) metti("pagamento", "Una spesa pagata di tasca è già pagata: non può essere anche prevista.");
  const chiuso = (id: string | undefined, gia: string | null | undefined) => {
    const trovato = id ? salvadanai.find((s) => s.id === id) : undefined;
    return trovato && !trovato.attivo && id !== gia ? trovato : null;
  };
  const partenzaChiusa = chiuso(d.salvadanaio, prima?.salvadanaio);
  if (partenzaChiusa) metti("salvadanaio", `Il salvadanaio «${nomeSalvadanaio(partenzaChiusa)}» è chiuso: riaprilo per registrare movimenti.`);
  const arrivoChiuso = d.tipo === "spostamento" ? chiuso(d.verso, prima?.verso) : null;
  if (arrivoChiuso) metti("verso", `Il salvadanaio «${nomeSalvadanaio(arrivoChiuso)}» è chiuso: riaprilo per registrare movimenti.`);
  return errori;
}

/** A chi si lega il documento di un movimento nell'archivio: l'operazione, o la persona. */
export interface LegameDocumento {
  operazioneId?: string;
  contattoId?: string;
}

function legameDi(d: DatiMovimento, salvadanai: readonly SalvadanaioPerControllo[]): LegameDocumento | null {
  const partenza = salvadanai.find((s) => s.id === d.salvadanaio);
  const arrivo = d.verso ? salvadanai.find((s) => s.id === d.verso) : undefined;
  const operazione = partenza?.operazione_id ?? arrivo?.operazione_id ?? null;
  if (operazione) return { operazioneId: operazione };
  const persona = d.persona ?? partenza?.contatto_id ?? arrivo?.contatto_id ?? null;
  return persona ? { contattoId: persona } : null;
}

export type EsitoMovimento =
  | { ok: true; id: string; descrizione: string; salvadanaio: string; legame: LegameDocumento | null; avviso: string | null }
  | { ok: false; errori: Record<string, string> };

/**
 * Controlla e registra un movimento dentro una transazione già aperta: quella di creaMovimento, o
 * quella che lo abbina subito a una riga della banca (estratti.ts), così o tutto o niente. `altri`
 * sono errori trovati da chi chiama; sullo stesso campo vale quello del motore.
 */
export async function inserisciMovimento(tx: Transazione, d: DatiMovimento, altri: Record<string, string> = {}): Promise<EsitoMovimento> {
  const salvadanai = await leggiSalvadanai(tx);
  const errori = { ...altri, ...erroriMovimento(d, salvadanai) };
  if (Object.keys(errori).length > 0) return { ok: false, errori };
  const riga = await tx.una<{ id: string }>(sql`insert into public.movimenti
      (data, salvadanaio_id, tipo, verso_salvadanaio_id, voce, descrizione, importo, contatto_id, fuori_banca, previsto, note)
    values (${d.data}::date, ${d.salvadanaio}::uuid, ${d.tipo}, ${d.verso ?? null}::uuid, ${d.voce ?? null}, ${d.descrizione},
      ${d.importo}, ${d.persona ?? null}::uuid, ${d.fuoriBanca}, ${d.previsto}, ${d.note ?? null})
    returning id`);
  if (!riga) throw new ErroreDati("permesso");
  return { ok: true, id: riga.id, descrizione: d.descrizione, salvadanaio: d.salvadanaio, legame: legameDi(d, salvadanai), avviso: null };
}

/** Registra un movimento. Gli errori dei dati tornano campo per campo; quelli del database come ErroreDati. */
export async function creaMovimento(utente: Utente, d: DatiMovimento): Promise<EsitoMovimento> {
  return comeUtente(utente, (tx) => inserisciMovimento(tx, d));
}

/**
 * La persona da scrivere quando si modifica un movimento. Il modulo la chiede solo dove conta nei
 * conti (chi versa, a chi tornano i soldi, chi ha pagato di tasca). Per gli altri tipi il campo non
 * c'è, ma il movimento può avere una controparte scritta dai dati o dall'assistente (l'impresa, il
 * notaio, l'acquirente): resta quella di prima, invece di sparire in silenzio. Il motore usa la
 * persona solo per versamenti, restituzioni e spese di tasca: conservarla non cambia i conti.
 */
function personaDaSalvare(d: DatiMovimento, salvadanai: readonly SalvadanaioPerControllo[], prima: string | null): string | null {
  const salvadanaio = salvadanai.find((s) => s.id === d.salvadanaio);
  const campi = campiPerTipo(d.tipo, salvadanaio?.tipo, d.fuoriBanca ? "tasca" : d.previsto ? "previsto" : "banca");
  if (campi.persona || campi.personaDelSalvadanaio) return d.persona ?? null;
  return d.persona ?? prima;
}

/**
 * Modifica un movimento. Se è abbinato a una riga della banca il verso non può cambiare (e deve
 * restare un movimento che passa dal conto); un importo diverso dalla banca passa con un avviso.
 * La controparte che il modulo non chiede per quel tipo resta quella di prima (personaDaSalvare).
 */
export async function salvaMovimento(utente: Utente, id: string, d: DatiMovimento): Promise<EsitoMovimento> {
  return comeUtente(utente, async (tx) => {
    const prima = await tx.una<{ salvadanaio_id: string; verso_salvadanaio_id: string | null; contatto_id: string | null }>(
      sql`select salvadanaio_id, verso_salvadanaio_id, contatto_id from public.movimenti where id = ${id}`,
    );
    if (!prima) throw new ErroreDati("non_trovato", "Movimento non trovato.");
    const salvadanai = await leggiSalvadanai(tx);
    const errori = erroriMovimento(d, salvadanai, { salvadanaio: prima.salvadanaio_id, verso: prima.verso_salvadanaio_id });
    const banca = await tx.una<{ importo: number }>(sql`select importo::float8 as importo from public.righe_estratto where movimento_id = ${id}`);
    let avviso: string | null = null;
    if (banca && Object.keys(errori).length === 0) {
      const effetto = effettoInBanca({ tipo: d.tipo, importo: d.importo, fuori_banca: d.fuoriBanca, previsto: d.previsto });
      if (!effetto || Math.sign(effetto) !== Math.sign(banca.importo)) {
        errori.tipo =
          "È abbinato a una riga della banca: così non passerebbe più dal conto, o cambierebbe verso. Togli prima l'abbinamento dall'estratto conto.";
      } else if (inCentesimi(effetto) !== inCentesimi(banca.importo)) {
        avviso = `L'importo non coincide più con la riga della banca (${formatoEuro(banca.importo, { segno: true })}): se non torna, la quadratura lo dirà.`;
      }
    }
    if (Object.keys(errori).length > 0) return { ok: false, errori };
    const riga = await tx.una<{ id: string }>(sql`update public.movimenti set
        data = ${d.data}::date, salvadanaio_id = ${d.salvadanaio}::uuid, tipo = ${d.tipo}, verso_salvadanaio_id = ${d.verso ?? null}::uuid,
        voce = ${d.voce ?? null}, descrizione = ${d.descrizione}, importo = ${d.importo},
        contatto_id = ${personaDaSalvare(d, salvadanai, prima.contatto_id)}::uuid,
        fuori_banca = ${d.fuoriBanca}, previsto = ${d.previsto}, note = ${d.note ?? null}
      where id = ${id} returning id`);
    if (!riga) throw new ErroreDati("non_trovato", "Movimento non trovato.");
    return { ok: true, id, descrizione: d.descrizione, salvadanaio: d.salvadanaio, legame: legameDi(d, salvadanai), avviso };
  });
}

/** Cancella un movimento. Uno abbinato a una riga della banca no: prima si toglie l'abbinamento. */
export async function eliminaMovimento(utente: Utente, id: string): Promise<{ descrizione: string; salvadanaio: string }> {
  return comeUtente(utente, async (tx) => {
    const abbinata = await tx.una<{ data: string; nome_file: string }>(sql`select r.data::text as data, e.nome_file
      from public.righe_estratto r join public.estratti_conto e on e.id = r.estratto_id where r.movimento_id = ${id}`);
    if (abbinata) {
      throw new ErroreDati(
        "regola",
        `È abbinato alla riga del ${formatoData(abbinata.data)} dell'estratto «${abbinata.nome_file}»: togli prima l'abbinamento.`,
      );
    }
    const riga = await tx.una<{ descrizione: string; salvadanaio: string }>(
      sql`delete from public.movimenti where id = ${id} returning descrizione, salvadanaio_id as salvadanaio`,
    );
    if (!riga) throw new ErroreDati("non_trovato", "Movimento non trovato.");
    return riga;
  });
}

/** Lega (o slega, con null) il documento di un movimento. Il documento resta nell'archivio. */
export async function collegaDocumento(utente: Utente, id: string, documento: string | null): Promise<void> {
  const riga = await comeUtente(utente, (tx) =>
    tx.una<{ id: string }>(sql`update public.movimenti set documento_id = ${documento}::uuid where id = ${id} returning id`),
  );
  if (!riga) throw new ErroreDati("non_trovato", "Movimento non trovato.");
}

// ---------------------------------------------------------------------------------------------
// Salvadanai: scheda, libro cassa, scritture

/** Un salvadanaio da modificare, o null. */
export async function salvadanaioDaModificare(utente: Utente, id: string): Promise<SalvadanaioCassa | null> {
  return comeUtente(utente, (tx) => tx.una<SalvadanaioCassa>(sql`${SELEZIONE_SALVADANAI} where s.id = ${id}`));
}

export type OperazioneSenzaSalvadanaio = { id: string; codice: string; nome: string; stato: string };

/** Per un salvadanaio nuovo: le persone e le operazioni che non ne hanno ancora uno. */
export async function opzioniNuovoSalvadanaio(
  utente: Utente,
): Promise<{ persone: PersonaCassa[]; operazioni: OperazioneSenzaSalvadanaio[] }> {
  return comeUtente(utente, async (tx) => {
    const persone = await tx.righe<PersonaCassa>(sql`select c.id, c.nome from public.contatti c
      where c.anonimizzato_il is null and not c.archiviato
        and not exists (select 1 from public.salvadanai s where s.contatto_id = c.id)
        and (c.categorie && array['socio', 'investitore']::text[] or exists (select 1 from public.posizioni p where p.contatto_id = c.id))
      order by lower(c.nome), c.id`);
    const operazioni = await tx.righe<OperazioneSenzaSalvadanaio>(sql`select o.id, o.codice, o.nome, o.stato from public.operazioni o
      where o.stato not in ('chiusa', 'abbandonata') and not exists (select 1 from public.salvadanai s where s.operazione_id = o.id)
      order by o.codice`);
    return { persone, operazioni };
  });
}

export interface VoceLibro {
  movimento: RigaMovimento;
  /** Quanto cambia il saldo del salvadanaio (motore): + entra, − esce; 0 per previsti e spese di tasca. */
  effetto: number;
  /** Spesa pagata di tasca: un prestito della persona all'operazione, fuori dalla banca. */
  diTasca: number | null;
  /** Il saldo dopo questo movimento. */
  saldo: number;
  futuro: boolean;
}

export interface LibroCassa {
  salvadanaio: StatoSalvadanaio;
  voci: VoceLibro[];
  /** I previsti di questo salvadanaio in due totali, perché vanno in versi opposti: da pagare e da incassare. */
  totali: { entrate: number; uscite: number; diTasca: number; daPagare: number; daIncassare: number };
  /** Per un'operazione: chi ha messo cosa (versamenti, spostamenti, spese di tasca, restituzioni). */
  apporti: ApportoVisibile[];
  avvisi: string[];
  /** Movimenti con data futura: nel libro ci sono, nel saldo a oggi no. */
  futuri: number;
  oggi: string;
}

/**
 * Il libro cassa di un salvadanaio: i movimenti in ordine di data con il saldo progressivo, le spese
 * pagate di tasca (prestiti all'operazione) a parte, e per un'operazione chi ha messo cosa.
 */
export async function libroCassa(utente: Utente, id: string): Promise<LibroCassa | null> {
  const data = oggi();
  return comeUtente(utente, async (tx) => {
    const salvadanai = await leggiSalvadanai(tx);
    if (!salvadanai.some((s) => s.id === id)) return null;
    const righe = (
      await tx.righe<RigaMovimentoDb>(
        sql`${SELEZIONE_MOVIMENTI} where m.salvadanaio_id = ${id} or m.verso_salvadanaio_id = ${id} order by m.data, m.creato_il, m.id`,
      )
    ).map(vistaMovimento);
    const nomi = await nomiContatti(tx, [...salvadanai.map((s) => s.contatto_id), ...righe.map((r) => r.contatto_id)]);
    // Bastano i movimenti che toccano questo salvadanaio: il suo saldo e chi ha messo cosa in lui vengono solo da lì.
    const conti = calcolaConti(
      salvadanai,
      righe.filter((r) => r.data <= data),
      nomi,
    );
    const salvadanaio = conti.salvadanai.find((s) => s.id === id);
    if (!salvadanaio) return null;
    let saldo = 0;
    let entrate = 0;
    let uscite = 0;
    let diTasca = 0;
    let daPagare = 0;
    let daIncassare = 0;
    const voci = righe.map((movimento): VoceLibro => {
      const effetto = effettoSulSalvadanaio(movimento, id);
      const tasca = movimento.tipo === "spesa" && movimento.fuori_banca && !movimento.previsto && movimento.salvadanaio_id === id;
      saldo += inCentesimi(effetto);
      if (effetto > 0) entrate += inCentesimi(effetto);
      if (effetto < 0) uscite -= inCentesimi(effetto);
      if (tasca) diTasca += inCentesimi(movimento.importo);
      if (movimento.previsto && movimento.salvadanaio_id === id) {
        // Il verso è quello che avrà in banca una volta pagato: una spesa uscirà, un incasso entrerà.
        const sePagato = effettoInBanca({ ...movimento, previsto: false }) ?? 0;
        if (sePagato < 0) daPagare += inCentesimi(movimento.importo);
        if (sePagato > 0) daIncassare += inCentesimi(movimento.importo);
      }
      return { movimento, effetto, diTasca: tasca ? movimento.importo : null, saldo: daCentesimi(saldo), futuro: movimento.data > data };
    });
    return {
      salvadanaio,
      voci,
      totali: {
        entrate: daCentesimi(entrate),
        uscite: daCentesimi(uscite),
        diTasca: daCentesimi(diTasca),
        daPagare: daCentesimi(daPagare),
        daIncassare: daCentesimi(daIncassare),
      },
      apporti: conti.apporti.filter((a) => a.salvadanaio === id),
      avvisi: conti.avvisi,
      futuri: voci.filter((v) => v.futuro).length,
      oggi: data,
    };
  });
}

export interface DatiSalvadanaio {
  tipo: TipoSalvadanaio;
  persona?: string | undefined;
  operazione?: string | undefined;
  nome?: string | undefined;
  budget?: number | undefined;
  note?: string | undefined;
}

export type EsitoSalvadanaio = { ok: true; id: string; nome: string } | { ok: false; errori: Record<string, string> };

async function nomeGiaUsato(tx: Transazione, nome: string, escluso: string | null = null): Promise<boolean> {
  const riga = await tx.una<{ id: string }>(
    sql`select id from public.salvadanai where lower(nome) = lower(${nome}) and id is distinct from ${escluso}::uuid limit 1`,
  );
  return riga !== null;
}

/**
 * Un salvadanaio nuovo: di una persona (uno solo per persona), di un'operazione (uno solo per
 * operazione, con il budget) o generale. Il nome, se manca, è quello della persona o dell'operazione.
 */
export async function creaSalvadanaio(utente: Utente, d: DatiSalvadanaio): Promise<EsitoSalvadanaio> {
  return comeUtente(utente, async (tx) => {
    const errori: Record<string, string> = {};
    let nome = d.nome?.trim() || null;
    let contatto: string | null = null;
    let operazione: string | null = null;
    if (d.tipo === "persona") {
      if (!d.persona) errori.persona = "Scegli la persona.";
      else {
        const p = await tx.una<{ nome: string; salvadanaio: string | null }>(sql`select c.nome,
            (select s.nome from public.salvadanai s where s.contatto_id = c.id) as salvadanaio
          from public.contatti c where c.id = ${d.persona}`);
        if (!p) errori.persona = "Persona non trovata in rubrica.";
        else if (p.salvadanaio) errori.persona = `Questa persona ha già un salvadanaio: «${p.salvadanaio}».`;
        else {
          contatto = d.persona;
          nome ??= p.nome.slice(0, 120);
        }
      }
    } else if (d.tipo === "operazione") {
      if (!d.operazione) errori.operazione = "Scegli l'operazione.";
      else {
        const o = await tx.una<{ codice: string; nome: string; salvadanaio: string | null }>(sql`select o.codice, o.nome,
            (select s.nome from public.salvadanai s where s.operazione_id = o.id) as salvadanaio
          from public.operazioni o where o.id = ${d.operazione}`);
        if (!o) errori.operazione = "Operazione non trovata.";
        else if (o.salvadanaio) errori.operazione = `Questa operazione ha già un salvadanaio: «${o.salvadanaio}».`;
        else {
          operazione = d.operazione;
          nome ??= `${o.codice} · ${o.nome}`.slice(0, 120);
        }
      }
    } else if (!nome) {
      errori.nome = "Scrivi il nome, per esempio «Spese della banca».";
    }
    if (nome && nome.length > 120) errori.nome = "Al massimo 120 caratteri.";
    if (nome && !errori.nome && (await nomeGiaUsato(tx, nome))) errori.nome = "Esiste già un salvadanaio con questo nome: scrivine un altro.";
    if (Object.keys(errori).length > 0 || !nome) return { ok: false, errori };
    const riga = await tx.una<{ id: string; nome: string }>(sql`insert into public.salvadanai (tipo, nome, contatto_id, operazione_id, budget, note)
      values (${d.tipo}, ${nome}, ${contatto}::uuid, ${operazione}::uuid, ${d.tipo === "operazione" ? (d.budget ?? null) : null}, ${d.note ?? null})
      returning id, nome`);
    if (!riga) throw new ErroreDati("permesso");
    return { ok: true, id: riga.id, nome: riga.nome };
  });
}

/** Cambia nome, budget (solo operazioni), apertura e note. Tipo, persona e operazione non cambiano. */
export async function salvaSalvadanaio(
  utente: Utente,
  id: string,
  d: { nome: string; budget?: number | undefined; attivo: boolean; note?: string | undefined },
): Promise<EsitoSalvadanaio> {
  return comeUtente(utente, async (tx) => {
    const prima = await tx.una<{ tipo: TipoSalvadanaio }>(sql`select tipo from public.salvadanai where id = ${id}`);
    if (!prima) throw new ErroreDati("non_trovato", "Salvadanaio non trovato.");
    const nome = d.nome.trim();
    if (!nome) return { ok: false, errori: { nome: "Scrivi il nome del salvadanaio." } };
    if (nome.length > 120) return { ok: false, errori: { nome: "Al massimo 120 caratteri." } };
    if (await nomeGiaUsato(tx, nome, id)) return { ok: false, errori: { nome: "Esiste già un salvadanaio con questo nome: scrivine un altro." } };
    const riga = await tx.una<{ id: string; nome: string }>(sql`update public.salvadanai set nome = ${nome},
        budget = ${prima.tipo === "operazione" ? (d.budget ?? null) : null}, attivo = ${d.attivo}, note = ${d.note ?? null}
      where id = ${id} returning id, nome`);
    if (!riga) throw new ErroreDati("non_trovato", "Salvadanaio non trovato.");
    return { ok: true, id: riga.id, nome: riga.nome };
  });
}

/** Cancella un salvadanaio senza movimenti. Con movimenti si chiude, non si cancella. */
export async function eliminaSalvadanaio(utente: Utente, id: string): Promise<{ nome: string }> {
  return comeUtente(utente, async (tx) => {
    const conteggio = await tx.una<{ n: number }>(
      sql`select count(*)::int as n from public.movimenti where salvadanaio_id = ${id} or verso_salvadanaio_id = ${id}`,
    );
    const n = conteggio?.n ?? 0;
    if (n > 0) {
      throw new ErroreDati(
        "regola",
        `Ha ${n === 1 ? "un movimento" : `${n} movimenti`}: non si può cancellare. Chiudilo: resta nello storico e non accetta movimenti nuovi.`,
      );
    }
    const riga = await tx.una<{ nome: string }>(sql`delete from public.salvadanai where id = ${id} returning nome`);
    if (!riga) throw new ErroreDati("non_trovato", "Salvadanaio non trovato.");
    return riga;
  });
}

// ---------------------------------------------------------------------------------------------
// Quadratura

export type RigaQuadratura = {
  id: string;
  data: string;
  saldo_banca: number;
  somma_salvadanai: number;
  differenza: number;
  note: string | null;
  creato_da_nome: string | null;
  creato_il: string;
};

const SELEZIONE_QUADRATURE = sql`select q.id, q.data::text as data, q.saldo_banca::float8 as saldo_banca,
    q.somma_salvadanai::float8 as somma_salvadanai, q.differenza::float8 as differenza, q.note,
    p.nome as creato_da_nome, ${istanteIso("q.creato_il")} as creato_il
  from public.quadrature q left join public.profili p on p.id = q.creato_da`;

/**
 * La somma dei salvadanai dopo ogni giorno con movimenti: l'effetto in banca (motore) giorno per
 * giorno. Gli spostamenti valgono zero, quindi è la somma dei saldi. Serve al modulo per dire la
 * differenza mentre si scrive il saldo della banca, a qualunque data.
 */
export function andamentoSomma(movimenti: readonly RigaMotore[]): { data: string; somma: number }[] {
  const perGiorno = new Map<string, number>();
  for (const m of movimenti) {
    const effetto = effettoInBanca(m);
    if (!effetto) continue;
    perGiorno.set(m.data, (perGiorno.get(m.data) ?? 0) + inCentesimi(effetto));
  }
  let somma = 0;
  return [...perGiorno.keys()].sort().map((data) => {
    somma += perGiorno.get(data) ?? 0;
    return { data, somma: daCentesimi(somma) };
  });
}

export interface PaginaQuadratura {
  oggi: string;
  /** La somma dei salvadanai a oggi (motore). */
  somma: number | null;
  avvisi: string[];
  andamento: { data: string; somma: number }[];
  storico: RigaQuadratura[];
  totale: number;
  /** L'ultimo controllo, a ogni pagina dello storico: il riepilogo in alto non cambia sfogliando. */
  ultima: RigaQuadratura | null;
  /** Il saldo finale dell'ultimo estratto conto: un saldo della banca già scritto dalla banca. */
  suggerimento: { data: string; saldo: number; estratto: string; estrattoId: string } | null;
  /** Righe della banca non ancora abbinate: di solito sono i movimenti che mancano. */
  daAbbinare: { conteggio: number; entrate: number; uscite: number };
}

export async function paginaQuadratura(utente: Utente, { pagina, perPagina }: { pagina: number; perPagina: number }): Promise<PaginaQuadratura> {
  const data = oggi();
  const quante = Math.min(Math.max(Math.trunc(perPagina), 1), 200);
  const da = (Math.max(Math.trunc(pagina), 1) - 1) * quante;
  return comeUtente(utente, async (tx) => {
    const salvadanai = await leggiSalvadanai(tx);
    const movimenti = await tx.righe<RigaMotore>(sql`select ${COLONNE_MOTORE} from public.movimenti m order by m.data, m.creato_il, m.id`);
    const finoAOggi = movimenti.filter((m) => m.data <= data && !m.previsto).map(perMotore);
    const conti = quadratura(
      saldiPerSalvadanaio(
        finoAOggi,
        salvadanai.map((s) => ({ id: s.id })),
      ),
      null,
    );
    const totale = await tx.una<{ n: number }>(sql`select count(*)::int as n from public.quadrature`);
    const storico = await tx.righe<RigaQuadratura>(sql`${SELEZIONE_QUADRATURE} order by q.data desc, q.creato_il desc limit ${quante} offset ${da}`);
    const ultima = await tx.una<RigaQuadratura>(sql`${SELEZIONE_QUADRATURE} order by q.data desc, q.creato_il desc limit 1`);
    const suggerimento = await tx.una<NonNullable<PaginaQuadratura["suggerimento"]>>(sql`select e.al::text as data,
        e.saldo_finale::float8 as saldo, e.nome_file as estratto, e.id as "estrattoId"
      from public.estratti_conto e where e.saldo_finale is not null and e.al is not null
      order by e.al desc, e.importato_il desc limit 1`);
    const daAbbinare = await tx.una<PaginaQuadratura["daAbbinare"]>(sql`select count(*)::int as conteggio,
        coalesce(sum(importo) filter (where importo > 0), 0)::float8 as entrate,
        coalesce(sum(-importo) filter (where importo < 0), 0)::float8 as uscite
      from public.righe_estratto where stato = 'da_abbinare'`);
    return {
      oggi: data,
      somma: conti.sommaSaldi,
      avvisi: conti.controlli.filter((c) => c.livello === "avviso").map((c) => c.messaggio),
      andamento: andamentoSomma(movimenti),
      storico,
      totale: totale?.n ?? 0,
      ultima,
      suggerimento,
      daAbbinare: daAbbinare ?? { conteggio: 0, entrate: 0, uscite: 0 },
    };
  });
}

export interface EsitoQuadratura {
  id: string;
  data: string;
  saldoBanca: number;
  sommaSalvadanai: number;
  differenza: number;
  avvisi: string[];
}

/**
 * Registra un controllo: il saldo della banca scritto a mano a una data. La somma dei salvadanai la
 * fotografa il database (trigger prepara_quadratura); il motore, sugli stessi movimenti, dice se
 * qualche movimento ha errori e non è contato.
 */
export async function registraQuadratura(
  utente: Utente,
  d: { data: string; saldoBanca: number; note?: string | undefined },
): Promise<EsitoQuadratura> {
  if (d.data > oggi()) throw new ErroreDati("regola", "La data del controllo non può essere nel futuro.");
  return comeUtente(utente, async (tx) => {
    const riga = await tx.una<{ id: string; data: string; saldo_banca: number; somma_salvadanai: number; differenza: number }>(sql`insert into
        public.quadrature (data, saldo_banca, note) values (${d.data}::date, ${d.saldoBanca}, ${d.note ?? null})
      returning id, data::text as data, saldo_banca::float8 as saldo_banca, somma_salvadanai::float8 as somma_salvadanai,
        differenza::float8 as differenza`);
    if (!riga) throw new ErroreDati("permesso");
    const salvadanai = await leggiSalvadanai(tx);
    const movimenti = await tx.righe<RigaMotore>(
      sql`select ${COLONNE_MOTORE} from public.movimenti m where m.data <= ${d.data}::date and not m.previsto`,
    );
    const conti = quadratura(
      saldiPerSalvadanaio(
        movimenti.map(perMotore),
        salvadanai.map((s) => ({ id: s.id })),
      ),
      d.saldoBanca,
    );
    return {
      id: riga.id,
      data: riga.data,
      saldoBanca: riga.saldo_banca,
      sommaSalvadanai: riga.somma_salvadanai,
      differenza: riga.differenza,
      avvisi: conti.controlli.filter((c) => c.livello === "avviso").map((c) => c.messaggio),
    };
  });
}

/** Toglie un controllo dallo storico (fatto per sbaglio): resta nel registro attività. */
export async function eliminaQuadratura(utente: Utente, id: string): Promise<{ data: string }> {
  const riga = await comeUtente(utente, (tx) =>
    tx.una<{ data: string }>(sql`delete from public.quadrature where id = ${id} returning data::text as data`),
  );
  if (!riga) throw new ErroreDati("non_trovato", "Controllo non trovato.");
  return riga;
}
