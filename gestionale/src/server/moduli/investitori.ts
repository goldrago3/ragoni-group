// Soci e investitori, lettura e scrittura: il capitale di una persona in una operazione
// (posizione), il suo calendario di versamenti, rimborsi e distribuzioni (flussi), le stime che
// l'investitore vede nell'area riservata e i rendiconti. Nomi, tipi e conti puri stanno in
// src/app/(interno)/investitori/valori.ts (li usano anche i moduli del browser) e si rileggono
// da qui, così chi lavora sul server trova tutto in un posto.
//
// Regole che valgono in tutto il file:
// - mai un paniere: ogni posizione è il capitale di una persona in una sola operazione; i totali
//   di una persona sono la somma delle sue posizioni, una per una;
// - le query girano con i permessi di chi chiede (comeUtente): un investitore riceve solo le sue
//   posizioni non in bozza, anche se chiede l'id di un altro, e il nome delle operazioni lo
//   legge dalla funzione dell'area (D-010), non dalla tabella delle operazioni. Le funzioni
//   pensate per gli interni rispondono vuoto a tutti gli altri, prima ancora della RLS;
// - un'azione vietata dice perché: «non trovato» se la riga non si vede, la regola se c'è.
import "server-only";
import { aggiungiMesi, eDataIso } from "@/conti";
import { adesso, dataIso, type Lingua } from "@/lib/formato";
import { modelloLike, preparaRicerca } from "@/lib/ricerca";
import {
  controllaOrdineStima,
  controllaTipoFlusso,
  DESCRIZIONE_VOCI,
  eUuid,
  flussiDalPiano,
  NOMI_FORMULE,
  pianoDellaPosizione,
  previsionePosizione,
  rendicontoPosizione,
  stimeAllAvvio,
  stimeInVigore,
  totaliPersona,
  VOCI_PER_FORMULA,
  vociMancanti,
  type Flusso,
  type Formula,
  type NuovaStima,
  type NuovoFlusso,
  type PeriodicitaInteressi,
  type PianoPosizione,
  type Posizione,
  type PosizioneConConti,
  type StatoPosizione,
  type Stima,
  type StimeInVigore,
  type TipoFlusso,
  type TotaliPersona,
  type VoceStima,
} from "@/app/(interno)/investitori/valori";
import { comeUtente, type Utente } from "../contesto";
import { ErroreDati, sql, type Frammento, type Transazione } from "../db";
import { eInterno } from "../ruoli";

export * from "@/app/(interno)/investitori/valori";

// ─── Lettura dal database ─────────────────────────────────────────────────────────────────────

type RigaPosizioneDb = {
  id: string;
  operazione_id: string;
  operazione_codice: string;
  operazione_nome: string;
  operazione_stato: string | null;
  contatto_id: string;
  contatto_nome: string | null;
  formula: Formula;
  capitale: number;
  tasso_annuo: number | null;
  quota_utile: number | null;
  compenso_percentuale: number | null;
  compenso_fisso: number | null;
  periodicita_interessi: PeriodicitaInteressi | null;
  data_inizio: string | null;
  scadenza: string | null;
  stato: StatoPosizione;
  note: string | null;
  contratto_id: string | null;
  aggiornato_il: string;
};

type RigaFlussoDb = {
  id: string;
  posizione_id: string;
  tipo: TipoFlusso;
  data_prevista: string;
  importo_previsto: number;
  data_effettiva: string | null;
  importo_effettivo: number | null;
  note: string | null;
};

type RigaStimaDb = {
  id: string;
  posizione_id: string;
  voce: VoceStima;
  valore_peggiore: string;
  valore_target: string;
  avvio: boolean;
  valida_dal: string;
  nota: string | null;
  scritta_da: string | null;
  creato_il: string;
};

// I numeri escono come float8 e le date come testo: uguali in Postgres e in PGlite.
const COLONNE_POSIZIONE = sql.grezzo(`p.id, p.operazione_id, p.contatto_id, p.formula, p.capitale::float8 as capitale,
  p.tasso_annuo::float8 as tasso_annuo, p.quota_utile::float8 as quota_utile,
  p.compenso_percentuale::float8 as compenso_percentuale, p.compenso_fisso::float8 as compenso_fisso,
  p.periodicita_interessi, p.data_inizio::text as data_inizio, p.scadenza::text as scadenza, p.stato,
  p.contratto_id, p.aggiornato_il::text as aggiornato_il`);

// Le note interne di posizioni e flussi stanno in tabelle loro (migrazione 0019), che leggono e
// scrivono solo gli interni: a tutti gli altri la nota arriva null, e la RLS gliela negherebbe
// comunque. Una riga per posizione o flusso, con la stessa chiave.
const NOTA_POSIZIONE = sql.grezzo(`(select n.testo from public.posizioni_note n where n.id = p.id)`);
const NOTA_FLUSSO = sql.grezzo(`(select n.testo from public.flussi_note n where n.id = f.id)`);
const NOTA_ASSENTE = sql.grezzo(`null::text`);

/** La nota interna di un flusso per chi chiede: solo gli interni la leggono. */
function notaFlussoPer(utente: Utente): Frammento {
  return eInterno(utente.ruolo) ? NOTA_FLUSSO : NOTA_ASSENTE;
}

/**
 * Scrive la nota interna di una posizione o di un flusso: vuota la toglie, uguale non tocca
 * niente (così il registro non segna cambi che non ci sono).
 */
async function scriviNota(tx: Transazione, tabella: "posizioni_note" | "flussi_note", id: string, nota: string | null | undefined): Promise<void> {
  const testo = nota?.trim() ?? "";
  const nome = sql.grezzo(`public.${tabella}`);
  if (testo === "") {
    await tx.esegui(sql`delete from ${nome} where id = ${id}`);
    return;
  }
  await tx.esegui(sql`
    insert into ${nome} as n (id, testo) values (${id}, ${testo})
    on conflict (id) do update set testo = excluded.testo where n.testo is distinct from excluded.testo
  `);
}

function numeroONull(valore: unknown): number | null {
  if (valore === null || valore === undefined) return null;
  const numero = Number(valore);
  return Number.isFinite(numero) ? numero : null;
}

function posizioneDa(r: RigaPosizioneDb, nomeSeManca: string): Posizione {
  return {
    id: r.id,
    operazioneId: r.operazione_id,
    operazioneCodice: r.operazione_codice,
    operazioneNome: r.operazione_nome,
    operazioneStato: r.operazione_stato,
    contattoId: r.contatto_id,
    contattoNome: r.contatto_nome ?? nomeSeManca,
    formula: r.formula,
    capitale: Number(r.capitale),
    tassoAnnuo: numeroONull(r.tasso_annuo),
    quotaUtile: numeroONull(r.quota_utile),
    compensoPercentuale: numeroONull(r.compenso_percentuale),
    compensoFisso: numeroONull(r.compenso_fisso),
    periodicitaInteressi: r.periodicita_interessi,
    dataInizio: r.data_inizio,
    scadenza: r.scadenza,
    stato: r.stato,
    note: r.note,
    contrattoId: r.contratto_id,
    aggiornatoIl: r.aggiornato_il,
  };
}

function flussoDa(r: RigaFlussoDb): Flusso {
  return {
    id: r.id,
    posizioneId: r.posizione_id,
    tipo: r.tipo,
    dataPrevista: r.data_prevista,
    importoPrevisto: Number(r.importo_previsto),
    dataEffettiva: r.data_effettiva,
    importoEffettivo: numeroONull(r.importo_effettivo),
    note: r.note,
  };
}

function stimaDa(r: RigaStimaDb): Stima {
  return {
    id: r.id,
    posizioneId: r.posizione_id,
    voce: r.voce,
    peggiore: r.valore_peggiore,
    target: r.valore_target,
    avvio: r.avvio,
    validaDal: r.valida_dal,
    nota: r.nota,
    scrittaDa: r.scritta_da,
    creatoIl: r.creato_il,
  };
}

/**
 * Le posizioni che chi chiede può vedere, con codice e nome dell'operazione:
 * - interni: dalle tabelle di operazioni e persone;
 * - investitore: dalla funzione dell'area (solo le sue operazioni), con il suo nome; la policy
 *   delle posizioni gli lascia solo le sue, non in bozza;
 * - tutti gli altri: niente (le policy non danno righe).
 */
async function leggiPosizioni(tx: Transazione, utente: Utente, dove: Frammento): Promise<Posizione[]> {
  if (eInterno(utente.ruolo)) {
    const righe = await tx.righe<RigaPosizioneDb>(sql`
      select ${COLONNE_POSIZIONE}, ${NOTA_POSIZIONE} as note, o.codice as operazione_codice, o.nome as operazione_nome,
        o.stato as operazione_stato, k.nome as contatto_nome
      from public.posizioni p
      join public.operazioni o on o.id = p.operazione_id
      join public.contatti k on k.id = p.contatto_id
      where ${dove}
      order by o.codice, p.creato_il, p.id
    `);
    return righe.map((r) => posizioneDa(r, "—"));
  }
  const righe = await tx.righe<RigaPosizioneDb>(sql`
    select ${COLONNE_POSIZIONE}, ${NOTA_ASSENTE} as note, a.codice as operazione_codice, a.nome as operazione_nome,
      a.stato as operazione_stato, null::text as contatto_nome
    from public.posizioni p
    join public.area_mie_operazioni() a on a.operazione_id = p.operazione_id
    where ${dove}
    order by a.codice, p.creato_il, p.id
  `);
  // Le note della posizione sono di chi lavora nel gestionale: verso l'area non escono.
  return righe.map((r) => posizioneDa(r, utente.nome));
}

async function leggiFlussi(tx: Transazione, utente: Utente, posizioni: readonly string[]): Promise<Flusso[]> {
  if (posizioni.length === 0) return [];
  const righe = await tx.righe<RigaFlussoDb>(sql`
    select f.id, f.posizione_id, f.tipo, f.data_prevista::text as data_prevista,
      f.importo_previsto::float8 as importo_previsto, f.data_effettiva::text as data_effettiva,
      f.importo_effettivo::float8 as importo_effettivo, ${notaFlussoPer(utente)} as note
    from public.flussi f
    where f.posizione_id = any(${[...posizioni]}::uuid[])
    order by coalesce(f.data_effettiva, f.data_prevista), f.data_prevista,
      array_position(array['versamento', 'interessi', 'distribuzione_utile', 'compenso_gestione', 'rimborso_capitale']::text[], f.tipo), f.id
  `);
  return righe.map(flussoDa);
}

async function leggiStime(tx: Transazione, utente: Utente, posizioni: readonly string[]): Promise<Stima[]> {
  if (posizioni.length === 0) return [];
  // Chi ha scritto la stima lo vedono solo gli interni (dal profilo); all'investitore basta la stima.
  const righe = eInterno(utente.ruolo)
    ? await tx.righe<RigaStimaDb>(sql`
        select s.id, s.posizione_id, s.voce, s.valore_peggiore, s.valore_target, s.avvio,
          s.valida_dal::text as valida_dal, s.nota, pr.nome as scritta_da, s.creato_il::text as creato_il
        from public.stime_posizioni s
        left join public.profili pr on pr.id = s.scritta_da
        where s.posizione_id = any(${[...posizioni]}::uuid[])
        order by s.creato_il desc, s.id
      `)
    : await tx.righe<RigaStimaDb>(sql`
        select s.id, s.posizione_id, s.voce, s.valore_peggiore, s.valore_target, s.avvio,
          s.valida_dal::text as valida_dal, s.nota, null::text as scritta_da, s.creato_il::text as creato_il
        from public.stime_posizioni s
        where s.posizione_id = any(${[...posizioni]}::uuid[])
        order by s.creato_il desc, s.id
      `);
  return righe.map(stimaDa);
}

function componi(posizioni: readonly Posizione[], flussi: readonly Flusso[], stime: readonly Stima[]): PosizioneConConti[] {
  return posizioni.map((posizione) => {
    const suoiFlussi = flussi.filter((f) => f.posizioneId === posizione.id);
    const sueStime = stime.filter((s) => s.posizioneId === posizione.id);
    const rendiconto = rendicontoPosizione(posizione, suoiFlussi);
    const inVigore = stimeInVigore(sueStime);
    return {
      posizione,
      flussi: suoiFlussi,
      stime: sueStime,
      stimeInVigore: inVigore,
      stimeAvvio: stimeAllAvvio(sueStime),
      rendiconto,
      previsione: previsionePosizione(posizione, rendiconto, inVigore),
    };
  });
}

async function posizioniConConti(tx: Transazione, utente: Utente, dove: Frammento): Promise<PosizioneConConti[]> {
  const posizioni = await leggiPosizioni(tx, utente, dove);
  const ids = posizioni.map((p) => p.id);
  // Anche le note dei flussi sono interne (solleciti, accordi): all'investitore bastano date e importi.
  const flussi = await leggiFlussi(tx, utente, ids);
  const stime = await leggiStime(tx, utente, ids);
  return componi(posizioni, flussi, stime);
}

// ─── Elenco di soci e investitori ─────────────────────────────────────────────────────────────

export const ORDINAMENTI_PERSONE = ["nome", "in_corso", "versato", "ricevuto", "prossimo"] as const;
export type OrdinamentoPersone = (typeof ORDINAMENTI_PERSONE)[number];
export const FILTRI_STATO_PERSONE = ["in_corso", "da_firmare", "senza_posizioni"] as const;
export type FiltroStatoPersone = (typeof FILTRI_STATO_PERSONE)[number];

export interface FiltriPersone {
  ricerca?: string;
  categoria?: "socio" | "investitore";
  stato?: FiltroStatoPersone;
  ordina?: OrdinamentoPersone;
  verso?: "asc" | "desc";
  pagina?: number;
  perPagina?: number;
}

export interface RigaPersona {
  id: string;
  nome: string;
  categorie: string[];
  /** Posizioni firmate (escluse le bozze, che si contano a parte). */
  posizioni: number;
  /** Posizioni in bozza, da firmare. */
  bozze: number;
  versato: number;
  restituito: number;
  /** Versato meno rimborsato, sulle posizioni firmate. */
  inCorso: number;
  /** Interessi e utile ricevuti. */
  interessiUtili: number;
  prossimo: { data: string; tipo: TipoFlusso; importo: number } | null;
}

/**
 * Soci e investitori: le persone con la categoria socio o investitore e chiunque abbia una
 * posizione, con le somme delle loro posizioni firmate (in euro, mai in percentuale).
 */
export async function elencoPersone(utente: Utente, filtri: FiltriPersone = {}): Promise<{ righe: RigaPersona[]; totale: number }> {
  // Solo per chi lavora nel gestionale: un esterno non ha un elenco di persone.
  if (!eInterno(utente.ruolo)) return { righe: [], totale: 0 };
  const perPagina = Math.min(Math.max(filtri.perPagina ?? 25, 1), 100);
  const pagina = Math.max(filtri.pagina ?? 1, 1);
  const condizioni: Frammento[] = [sql`(k.categorie && array['socio', 'investitore']::text[] or pos.contatto_id is not null)`];
  condizioni.push(sql`(not k.archiviato or pos.contatto_id is not null)`);
  if (filtri.ricerca) {
    const { termini } = preparaRicerca(filtri.ricerca);
    for (const termine of termini) condizioni.push(sql`k.testo_ricerca like ${modelloLike(termine)}`);
  }
  if (filtri.categoria) condizioni.push(sql`${filtri.categoria} = any(k.categorie)`);
  if (filtri.stato === "in_corso") condizioni.push(sql`coalesce(fl.versato, 0) - coalesce(fl.restituito, 0) > 0`);
  if (filtri.stato === "da_firmare") condizioni.push(sql`coalesce(pos.bozze, 0) > 0`);
  if (filtri.stato === "senza_posizioni") condizioni.push(sql`pos.contatto_id is null`);

  const ordina = filtri.ordina ?? "nome";
  const verso = filtri.verso ?? (ordina === "nome" || ordina === "prossimo" ? "asc" : "desc");
  const colonna = sql.colonna(ordina, ORDINAMENTI_PERSONE);

  const righe = await comeUtente(utente, (tx) =>
    tx.righe<{
      id: string;
      nome: string;
      categorie: string[];
      posizioni: number;
      bozze: number;
      versato: number;
      restituito: number;
      in_corso: number;
      ricevuto: number;
      prossimo: string | null;
      prossimo_tipo: TipoFlusso | null;
      prossimo_importo: number | null;
      totale: number;
    }>(sql`
      with pos as (
        select p.contatto_id,
          count(*) filter (where p.stato <> 'bozza')::int as posizioni,
          count(*) filter (where p.stato = 'bozza')::int as bozze
        from public.posizioni p
        group by p.contatto_id
      ), fl as (
        select p.contatto_id,
          coalesce(sum(f.importo_effettivo) filter (where f.tipo = 'versamento'), 0) as versato,
          coalesce(sum(f.importo_effettivo) filter (where f.tipo = 'rimborso_capitale'), 0) as restituito,
          coalesce(sum(f.importo_effettivo) filter (where f.tipo in ('interessi', 'distribuzione_utile')), 0) as ricevuto
        from public.flussi f
        join public.posizioni p on p.id = f.posizione_id
        where p.stato <> 'bozza' and f.data_effettiva is not null
        group by p.contatto_id
      ), elenco as (
        select k.id, k.nome, k.categorie, coalesce(pos.posizioni, 0) as posizioni, coalesce(pos.bozze, 0) as bozze,
          coalesce(fl.versato, 0)::float8 as versato, coalesce(fl.restituito, 0)::float8 as restituito,
          greatest(coalesce(fl.versato, 0) - coalesce(fl.restituito, 0), 0)::float8 as in_corso,
          coalesce(fl.ricevuto, 0)::float8 as ricevuto,
          prossimo.data_prevista as prossimo, prossimo.tipo as prossimo_tipo,
          prossimo.importo_previsto::float8 as prossimo_importo,
          lower(k.nome) as nome_ordine
        from public.contatti k
        left join pos on pos.contatto_id = k.id
        left join fl on fl.contatto_id = k.id
        left join lateral (
          select f.data_prevista, f.tipo, f.importo_previsto
          from public.flussi f
          join public.posizioni p on p.id = f.posizione_id
          where p.contatto_id = k.id and p.stato <> 'bozza' and f.data_effettiva is null and f.tipo <> 'compenso_gestione'
          order by f.data_prevista, f.id
          limit 1
        ) prossimo on true
        where ${sql.unisci(condizioni, " and ")}
      )
      select id, nome, categorie, posizioni, bozze, versato, restituito, in_corso, ricevuto,
        prossimo::text as prossimo, prossimo_tipo, prossimo_importo, count(*) over ()::int as totale
      from elenco
      order by ${ordina === "nome" ? sql`nome_ordine` : colonna} ${sql.direzione(verso)} nulls last, nome_ordine, id
      limit ${perPagina} offset ${(pagina - 1) * perPagina}
    `),
  );

  return {
    totale: righe[0]?.totale ?? 0,
    righe: righe.map((r) => ({
      id: r.id,
      nome: r.nome,
      categorie: r.categorie,
      posizioni: r.posizioni,
      bozze: r.bozze,
      versato: Number(r.versato),
      restituito: Number(r.restituito),
      inCorso: Number(r.in_corso),
      interessiUtili: Number(r.ricevuto),
      prossimo:
        r.prossimo && r.prossimo_tipo && r.prossimo_importo !== null
          ? { data: r.prossimo, tipo: r.prossimo_tipo, importo: Number(r.prossimo_importo) }
          : null,
    })),
  };
}

export interface QuadroScadenze {
  /** Persone con capitale ancora investito. */
  personeConCapitale: number;
  /** Posizioni in bozza, da firmare. */
  daFirmare: number;
  /** Pagamenti a soci e investitori con la data prevista passata. */
  scaduti: { numero: number; importo: number };
  /** Pagamenti previsti nei prossimi 30 giorni (rimborsi, interessi, utile). */
  prossimi30: { numero: number; importo: number };
  /** Versamenti attesi nei prossimi 30 giorni. */
  versamenti30: { numero: number; importo: number };
}

/** Il quadro per la testa dell'elenco e del calendario: quello che c'è da firmare, pagare, ricevere. */
export async function quadroScadenze(utente: Utente, oggi: string): Promise<QuadroScadenze> {
  if (!eInterno(utente.ruolo)) {
    const zero = { numero: 0, importo: 0 };
    return { personeConCapitale: 0, daFirmare: 0, scaduti: zero, prossimi30: zero, versamenti30: zero };
  }
  const riga = await comeUtente(utente, (tx) =>
    tx.una<{
      persone: number;
      bozze: number;
      scaduti: number;
      scaduti_importo: number;
      prossimi: number;
      prossimi_importo: number;
      versamenti: number;
      versamenti_importo: number;
    }>(sql`
      with aperti as (
        select f.tipo, f.data_prevista, f.importo_previsto
        from public.flussi f
        join public.posizioni p on p.id = f.posizione_id
        where p.stato <> 'bozza' and f.data_effettiva is null
      ), capitale as (
        select p.contatto_id
        from public.flussi f
        join public.posizioni p on p.id = f.posizione_id
        where p.stato <> 'bozza' and f.data_effettiva is not null
        group by p.contatto_id
        having sum(case f.tipo when 'versamento' then f.importo_effettivo when 'rimborso_capitale' then -f.importo_effettivo else 0 end) > 0
      )
      select
        (select count(*) from capitale)::int as persone,
        (select count(*) from public.posizioni where stato = 'bozza')::int as bozze,
        (select count(*) from aperti where tipo in ('rimborso_capitale', 'interessi', 'distribuzione_utile') and data_prevista < ${oggi}::date)::int as scaduti,
        (select coalesce(sum(importo_previsto), 0) from aperti where tipo in ('rimborso_capitale', 'interessi', 'distribuzione_utile') and data_prevista < ${oggi}::date)::float8 as scaduti_importo,
        (select count(*) from aperti where tipo in ('rimborso_capitale', 'interessi', 'distribuzione_utile') and data_prevista between ${oggi}::date and ${oggi}::date + 30)::int as prossimi,
        (select coalesce(sum(importo_previsto), 0) from aperti where tipo in ('rimborso_capitale', 'interessi', 'distribuzione_utile') and data_prevista between ${oggi}::date and ${oggi}::date + 30)::float8 as prossimi_importo,
        (select count(*) from aperti where tipo = 'versamento' and data_prevista <= ${oggi}::date + 30)::int as versamenti,
        (select coalesce(sum(importo_previsto), 0) from aperti where tipo = 'versamento' and data_prevista <= ${oggi}::date + 30)::float8 as versamenti_importo
    `),
  );
  return {
    personeConCapitale: riga?.persone ?? 0,
    daFirmare: riga?.bozze ?? 0,
    scaduti: { numero: riga?.scaduti ?? 0, importo: Number(riga?.scaduti_importo ?? 0) },
    prossimi30: { numero: riga?.prossimi ?? 0, importo: Number(riga?.prossimi_importo ?? 0) },
    versamenti30: { numero: riga?.versamenti ?? 0, importo: Number(riga?.versamenti_importo ?? 0) },
  };
}

// ─── Vista di gruppo di una persona ───────────────────────────────────────────────────────────

export interface Persona {
  id: string;
  nome: string;
  categorie: string[];
  archiviato: boolean;
  /** Ha un accesso all'area riservata (profilo attivo collegato). */
  haAccesso: boolean;
  /** La lingua del suo profilo, se ne ha uno: è quella del suo riepilogo annuale. */
  lingua: Lingua | null;
}

export interface VistaDiGruppo {
  persona: Persona;
  /** Le posizioni firmate, una per una. */
  firmate: PosizioneConConti[];
  /** Le posizioni in bozza: l'investitore non le vede ancora. */
  bozze: PosizioneConConti[];
  /** La somma delle sue posizioni firmate. */
  totali: TotaliPersona;
}

async function leggiPersona(tx: Transazione, utente: Utente, contattoId: string): Promise<Persona | null> {
  if (!eInterno(utente.ruolo)) {
    // Un investitore conosce solo sé stesso: per un altro id non c'è nessuna persona.
    if (contattoId !== utente.contattoId) return null;
    return { id: contattoId, nome: utente.nome, categorie: ["investitore"], archiviato: false, haAccesso: true, lingua: utente.lingua };
  }
  const riga = await tx.una<{ id: string; nome: string; categorie: string[]; archiviato: boolean; profilo: string | null; lingua: Lingua | null }>(sql`
    select k.id, k.nome, k.categorie, k.archiviato, pr.id as profilo, pr.lingua
    from public.contatti k
    left join lateral (
      select p.id, p.lingua from public.profili p where p.contatto_id = k.id and p.attivo order by p.id limit 1
    ) pr on true
    where k.id = ${contattoId}
  `);
  if (!riga) return null;
  return {
    id: riga.id,
    nome: riga.nome,
    categorie: riga.categorie,
    archiviato: riga.archiviato,
    haAccesso: riga.profilo !== null,
    lingua: riga.lingua,
  };
}

/**
 * La vista di gruppo di una persona: tutte le sue operazioni, una per una, e la somma delle sue
 * posizioni. Non è un fondo: ogni posizione resta nella sua operazione.
 * Per un investitore vale solo il suo id, e vede solo le posizioni firmate.
 */
export async function vistaDiGruppo(utente: Utente, contattoId: string): Promise<VistaDiGruppo | null> {
  if (!eUuid(contattoId)) return null;
  return comeUtente(utente, async (tx) => {
    const persona = await leggiPersona(tx, utente, contattoId);
    if (!persona) return null;
    const posizioni = await posizioniConConti(tx, utente, sql`p.contatto_id = ${contattoId}`);
    const firmate = posizioni.filter((p) => p.posizione.stato !== "bozza");
    return { persona, firmate, bozze: posizioni.filter((p) => p.posizione.stato === "bozza"), totali: totaliPersona(firmate) };
  });
}

// ─── Scheda di una posizione ──────────────────────────────────────────────────────────────────

export interface SchedaPosizione extends PosizioneConConti {
  pianoPosizione: PianoPosizione;
  /** Il contratto collegato, se chi guarda lo può vedere. */
  contratto: { id: string; titolo: string } | null;
}

/** Una posizione con i suoi flussi, le stime, il piano e il rendiconto. Null se non si vede. */
export async function schedaPosizione(utente: Utente, posizioneId: string): Promise<SchedaPosizione | null> {
  if (!eUuid(posizioneId)) return null;
  return comeUtente(utente, async (tx) => {
    const [posizione] = await posizioniConConti(tx, utente, sql`p.id = ${posizioneId}`);
    if (!posizione) return null;
    const contratto = posizione.posizione.contrattoId
      ? await tx.una<{ id: string; titolo: string }>(sql`select d.id, d.titolo from public.documenti d where d.id = ${posizione.posizione.contrattoId}`)
      : null;
    return { ...posizione, pianoPosizione: pianoDellaPosizione(posizione.posizione), contratto };
  });
}

/** Le stime di una posizione: quelle in vigore, quelle all'avvio e lo storico (per chi le può vedere). */
export async function stimePosizione(
  utente: Utente,
  posizioneId: string,
): Promise<{ inVigore: StimeInVigore; avvio: StimeInVigore; storico: Stima[] }> {
  if (!eUuid(posizioneId)) return { inVigore: {}, avvio: {}, storico: [] };
  const storico = await comeUtente(utente, (tx) => leggiStime(tx, utente, [posizioneId]));
  return { inVigore: stimeInVigore(storico), avvio: stimeAllAvvio(storico), storico };
}

// ─── Calendario di rimborsi e distribuzioni ───────────────────────────────────────────────────

export const FILTRI_CALENDARIO = ["da_fare", "fatti", "tutti"] as const;
export type FiltroCalendario = (typeof FILTRI_CALENDARIO)[number];

export interface FiltriCalendario {
  stato?: FiltroCalendario;
  tipo?: TipoFlusso;
  contattoId?: string;
  operazioneId?: string;
  /** Date 'AAAA-MM-GG' sulla data del flusso (effettiva se fatto, prevista se no). */
  dal?: string;
  al?: string;
  pagina?: number;
  perPagina?: number;
  /** Oggi 'AAAA-MM-GG', per contare gli scaduti; di norma il giorno di Roma. */
  oggi?: string;
}

export interface RigaCalendario {
  flusso: Flusso;
  /** La data che conta: quella effettiva se è fatto, quella prevista se no. */
  data: string;
  posizioneId: string;
  formula: Formula;
  contattoId: string;
  contattoNome: string;
  operazioneId: string;
  operazioneCodice: string;
  operazioneNome: string;
}

/** Le somme di un mese del calendario, su tutti i flussi del filtro (non solo la pagina). */
export interface MeseCalendario {
  /** 'AAAA-MM'. */
  mese: string;
  numero: number;
  /** Rimborsi, interessi e utile a soci e investitori: effettivi se fatti, previsti se no. */
  uscite: number;
  /** Versamenti: effettivi se fatti, previsti se no. */
  entrate: number;
  /** Flussi ancora da fare con la data prevista passata. */
  scaduti: number;
}

/**
 * I flussi delle posizioni firmate, per data: il calendario dei pagamenti, con le somme di ogni
 * mese su tutto il filtro (solo interni). Da fare: dal più vecchio, così gli scaduti stanno in
 * cima; fatti: dal più recente.
 */
export async function calendario(
  utente: Utente,
  filtri: FiltriCalendario = {},
): Promise<{ righe: RigaCalendario[]; totale: number; mesi: MeseCalendario[] }> {
  if (!eInterno(utente.ruolo)) return { righe: [], totale: 0, mesi: [] };
  const perPagina = Math.min(Math.max(filtri.perPagina ?? 100, 1), 300);
  const pagina = Math.max(filtri.pagina ?? 1, 1);
  const stato = filtri.stato ?? "da_fare";
  const oggi = filtri.oggi && eDataIso(filtri.oggi) ? filtri.oggi : dataIso(adesso());
  const condizioni: Frammento[] = [sql`p.stato <> 'bozza'`];
  if (stato === "da_fare") condizioni.push(sql`f.data_effettiva is null`);
  if (stato === "fatti") condizioni.push(sql`f.data_effettiva is not null`);
  if (filtri.tipo) condizioni.push(sql`f.tipo = ${filtri.tipo}`);
  if (filtri.contattoId && eUuid(filtri.contattoId)) condizioni.push(sql`p.contatto_id = ${filtri.contattoId}`);
  if (filtri.operazioneId && eUuid(filtri.operazioneId)) condizioni.push(sql`p.operazione_id = ${filtri.operazioneId}`);
  if (filtri.dal && eDataIso(filtri.dal)) condizioni.push(sql`coalesce(f.data_effettiva, f.data_prevista) >= ${filtri.dal}::date`);
  if (filtri.al && eDataIso(filtri.al)) condizioni.push(sql`coalesce(f.data_effettiva, f.data_prevista) <= ${filtri.al}::date`);
  const dove = sql.unisci(condizioni, " and ");
  const verso = sql.direzione(stato === "fatti" ? "desc" : "asc");

  return comeUtente(utente, async (tx) => {
    const righe = await tx.righe<
      RigaFlussoDb & {
        data: string;
        formula: Formula;
        contatto_id: string;
        contatto_nome: string;
        operazione_id: string;
        operazione_codice: string;
        operazione_nome: string;
        totale: number;
      }
    >(sql`
      select f.id, f.posizione_id, f.tipo, f.data_prevista::text as data_prevista,
        f.importo_previsto::float8 as importo_previsto, f.data_effettiva::text as data_effettiva,
        f.importo_effettivo::float8 as importo_effettivo, ${NOTA_FLUSSO} as note,
        coalesce(f.data_effettiva, f.data_prevista)::text as data,
        p.formula, p.contatto_id, k.nome as contatto_nome, p.operazione_id,
        o.codice as operazione_codice, o.nome as operazione_nome,
        count(*) over ()::int as totale
      from public.flussi f
      join public.posizioni p on p.id = f.posizione_id
      join public.contatti k on k.id = p.contatto_id
      join public.operazioni o on o.id = p.operazione_id
      where ${dove}
      order by coalesce(f.data_effettiva, f.data_prevista) ${verso}, o.codice, k.nome, f.id
      limit ${perPagina} offset ${(pagina - 1) * perPagina}
    `);
    const mesi = await tx.righe<{ mese: string; numero: number; uscite: number; entrate: number; scaduti: number }>(sql`
      select to_char(coalesce(f.data_effettiva, f.data_prevista), 'YYYY-MM') as mese, count(*)::int as numero,
        coalesce(sum(coalesce(f.importo_effettivo, f.importo_previsto))
          filter (where f.tipo in ('rimborso_capitale', 'interessi', 'distribuzione_utile')), 0)::float8 as uscite,
        coalesce(sum(coalesce(f.importo_effettivo, f.importo_previsto)) filter (where f.tipo = 'versamento'), 0)::float8 as entrate,
        count(*) filter (where f.data_effettiva is null and f.data_prevista < ${oggi}::date)::int as scaduti
      from public.flussi f
      join public.posizioni p on p.id = f.posizione_id
      where ${dove}
      group by 1
      order by 1 ${verso}
    `);
    return {
      totale: righe[0]?.totale ?? 0,
      righe: righe.map((r) => ({
        flusso: flussoDa(r),
        data: r.data,
        posizioneId: r.posizione_id,
        formula: r.formula,
        contattoId: r.contatto_id,
        contattoNome: r.contatto_nome,
        operazioneId: r.operazione_id,
        operazioneCodice: r.operazione_codice,
        operazioneNome: r.operazione_nome,
      })),
      mesi: mesi.map((m) => ({ mese: m.mese, numero: m.numero, uscite: Number(m.uscite), entrate: Number(m.entrate), scaduti: m.scaduti })),
    };
  });
}

// ─── Rendiconto di un'operazione ──────────────────────────────────────────────────────────────

export interface OperazioneRendiconto {
  id: string;
  codice: string;
  nome: string;
  stato: string;
  dataAcquisto: string | null;
  dataChiusura: string | null;
  durataPrevistaMesi: number | null;
}

export interface RipartizioneSalvata {
  id: string;
  versione: number;
  stato: string;
  ricavi: number | null;
  costi: number | null;
  utile: number | null;
  creatoIl: string;
}

export interface RendicontoOperazione {
  operazione: OperazioneRendiconto;
  /** Tutte le posizioni dell'operazione (firmate e in bozza), una per persona e formula. */
  posizioni: PosizioneConConti[];
  /** Somme dentro questa sola operazione (posizioni firmate). */
  totali: TotaliPersona;
  ripartizioni: RipartizioneSalvata[];
}

/** Il rendiconto di UNA operazione: chi ha messo che cosa e che cosa ha ricevuto (solo interni). */
export async function rendicontoOperazione(utente: Utente, operazioneId: string): Promise<RendicontoOperazione | null> {
  if (!eUuid(operazioneId) || !eInterno(utente.ruolo)) return null;
  return comeUtente(utente, async (tx) => {
    const operazione = await tx.una<{
      id: string;
      codice: string;
      nome: string;
      stato: string;
      data_acquisto: string | null;
      data_chiusura: string | null;
      durata_prevista_mesi: number | null;
    }>(sql`
      select o.id, o.codice, o.nome, o.stato, o.data_acquisto::text as data_acquisto,
        o.data_chiusura::text as data_chiusura, o.durata_prevista_mesi::int as durata_prevista_mesi
      from public.operazioni o where o.id = ${operazioneId}
    `);
    if (!operazione) return null;
    const posizioni = await posizioniConConti(tx, utente, sql`p.operazione_id = ${operazioneId}`);
    const ripartizioni = await tx.righe<{
      id: string;
      versione: number;
      stato: string;
      ricavi: number | null;
      costi: number | null;
      utile: number | null;
      creato_il: string;
    }>(sql`
      select r.id, r.versione::int as versione, r.stato, r.ricavi::float8 as ricavi, r.costi::float8 as costi,
        r.utile::float8 as utile, r.creato_il::text as creato_il
      from public.ripartizioni r where r.operazione_id = ${operazioneId}
      order by r.versione desc
    `);
    return {
      operazione: {
        id: operazione.id,
        codice: operazione.codice,
        nome: operazione.nome,
        stato: operazione.stato,
        dataAcquisto: operazione.data_acquisto,
        dataChiusura: operazione.data_chiusura,
        durataPrevistaMesi: operazione.durata_prevista_mesi,
      },
      posizioni,
      totali: totaliPersona(posizioni),
      ripartizioni: ripartizioni.map((r) => ({
        id: r.id,
        versione: r.versione,
        stato: r.stato,
        ricavi: numeroONull(r.ricavi),
        costi: numeroONull(r.costi),
        utile: numeroONull(r.utile),
        creatoIl: r.creato_il,
      })),
    };
  });
}

// ─── Scelte per i moduli ──────────────────────────────────────────────────────────────────────

export interface OpzioniPosizione {
  persone: { id: string; nome: string; categorie: string[] }[];
  operazioni: { id: string; codice: string; nome: string; stato: string }[];
}

/** Persone (soci e investitori) e operazioni da proporre in una posizione nuova (solo interni). */
export async function opzioniPosizione(utente: Utente, inclusi: { contattoId?: string; operazioneId?: string } = {}): Promise<OpzioniPosizione> {
  if (!eInterno(utente.ruolo)) return { persone: [], operazioni: [] };
  const contatto = eUuid(inclusi.contattoId) ? inclusi.contattoId : null;
  const operazione = eUuid(inclusi.operazioneId) ? inclusi.operazioneId : null;
  return comeUtente(utente, async (tx) => {
    const persone = await tx.righe<{ id: string; nome: string; categorie: string[] }>(sql`
      select k.id, k.nome, k.categorie from public.contatti k
      where (k.categorie && array['socio', 'investitore']::text[] and not k.archiviato) or k.id = ${contatto}
      order by lower(k.nome), k.id
      limit 500
    `);
    const operazioni = await tx.righe<{ id: string; codice: string; nome: string; stato: string }>(sql`
      select o.id, o.codice, o.nome, o.stato from public.operazioni o
      where o.stato not in ('abbandonata', 'chiusa') or o.id = ${operazione}
      order by o.codice
      limit 500
    `);
    return { persone, operazioni };
  });
}

/** I contratti che si possono collegare a una posizione: documenti «contratto» della persona o dell'operazione. */
export async function contrattiPossibili(utente: Utente, contattoId: string, operazioneId: string): Promise<{ id: string; titolo: string; data: string | null }[]> {
  if (!eInterno(utente.ruolo) || !eUuid(contattoId) || !eUuid(operazioneId)) return [];
  return comeUtente(utente, (tx) =>
    tx.righe<{ id: string; titolo: string; data: string | null }>(sql`
      select d.id, d.titolo, coalesce(d.data_documento, d.creato_il::date)::text as data
      from public.documenti d
      where d.tipo = 'contratto' and (d.contatto_id = ${contattoId} or d.operazione_id = ${operazioneId})
      order by coalesce(d.data_documento, d.creato_il::date) desc
      limit 100
    `),
  );
}

// ─── Scritture ──────────────────────────────────────────────────────────────────────────────

export interface DatiPosizione {
  operazioneId: string;
  contattoId: string;
  formula: Formula;
  capitale: number;
  tassoAnnuo: number | null;
  periodicitaInteressi: PeriodicitaInteressi | null;
  quotaUtile: number | null;
  compensoPercentuale: number | null;
  compensoFisso: number | null;
  dataInizio: string | null;
  /** Durata in mesi: la scadenza si conta dalla data di inizio. */
  durataMesi: number | null;
  note: string | null;
  contrattoId: string | null;
}

/**
 * I campi che si salvano, coerenti con la formula: quelli di un'altra formula si svuotano (un
 * tasso su una quota dell'utile non vuol dire niente). Un problema → ErroreDati con il messaggio.
 */
export function campiPosizione(dati: DatiPosizione): {
  tasso_annuo: number | null;
  periodicita_interessi: PeriodicitaInteressi | null;
  quota_utile: number | null;
  compenso_percentuale: number | null;
  compenso_fisso: number | null;
  scadenza: string | null;
} {
  if (dati.durataMesi !== null && !dati.dataInizio) {
    throw new ErroreDati("regola", "Scrivi anche la data di inizio: la scadenza si conta da lì.");
  }
  const scadenza = dati.dataInizio && dati.durataMesi !== null ? aggiungiMesi(dati.dataInizio, dati.durataMesi) : null;
  if (dati.formula === "prestito") {
    if (dati.tassoAnnuo === null) throw new ErroreDati("regola", "Per un prestito serve il tasso annuo.");
    return {
      tasso_annuo: dati.tassoAnnuo,
      periodicita_interessi: dati.periodicitaInteressi ?? "scadenza",
      quota_utile: null,
      compenso_percentuale: null,
      compenso_fisso: null,
      scadenza,
    };
  }
  if (dati.formula === "quota_utile") {
    if (dati.quotaUtile === null || dati.quotaUtile <= 0) throw new ErroreDati("regola", "Per una quota dell'utile serve la percentuale.");
    return { tasso_annuo: null, periodicita_interessi: null, quota_utile: dati.quotaUtile, compenso_percentuale: null, compenso_fisso: null, scadenza };
  }
  if (dati.compensoPercentuale === null && dati.compensoFisso === null) {
    throw new ErroreDati("regola", "Per un'operazione per suo conto serve il nostro compenso: in percentuale dell'utile o fisso.");
  }
  if (dati.compensoPercentuale !== null && dati.compensoFisso !== null) {
    throw new ErroreDati("regola", "Il compenso è in percentuale oppure fisso: scegline uno.");
  }
  return {
    tasso_annuo: null,
    periodicita_interessi: null,
    quota_utile: dati.quotaUtile,
    compenso_percentuale: dati.compensoPercentuale,
    compenso_fisso: dati.compensoFisso,
    scadenza,
  };
}

/** Un doppione della stessa persona, operazione e formula, detto in chiaro. */
function rilanciaDoppione(errore: unknown): never {
  if (errore instanceof ErroreDati && errore.codice === "doppione") {
    throw new ErroreDati("doppione", "Questa persona ha già una posizione con questa formula in questa operazione: aprila e modificala.");
  }
  throw errore;
}

const CONTRATTO_ESTRANEO = "Il contratto si sceglie tra i documenti «contratto» della persona o dell'operazione.";

/** Un contratto collegato è un documento «contratto» della persona o dell'operazione (se chi scrive lo vede). */
async function controllaContratto(tx: Transazione, contrattoId: string | null, contattoId: string, operazioneId: string): Promise<void> {
  if (contrattoId === null) return;
  if (!eUuid(contrattoId)) throw new ErroreDati("regola", CONTRATTO_ESTRANEO);
  const trovato = await tx.una<{ id: string }>(sql`
    select d.id from public.documenti d
    where d.id = ${contrattoId} and d.tipo = 'contratto' and (d.contatto_id = ${contattoId} or d.operazione_id = ${operazioneId})
  `);
  if (!trovato) throw new ErroreDati("regola", CONTRATTO_ESTRANEO);
}

/** Una posizione nuova, in bozza: l'investitore la vede solo dopo la firma. Restituisce l'id. */
export async function creaPosizione(utente: Utente, dati: DatiPosizione): Promise<string> {
  const campi = campiPosizione(dati);
  try {
    const riga = await comeUtente(utente, async (tx) => {
      await controllaContratto(tx, dati.contrattoId, dati.contattoId, dati.operazioneId);
      const nuova = await tx.una<{ id: string }>(sql`
        insert into public.posizioni (operazione_id, contatto_id, formula, capitale, tasso_annuo, periodicita_interessi,
          quota_utile, compenso_percentuale, compenso_fisso, data_inizio, scadenza, contratto_id, stato)
        values (${dati.operazioneId}, ${dati.contattoId}, ${dati.formula}, ${dati.capitale}, ${campi.tasso_annuo},
          ${campi.periodicita_interessi}, ${campi.quota_utile}, ${campi.compenso_percentuale}, ${campi.compenso_fisso},
          ${dati.dataInizio}, ${campi.scadenza}, ${dati.contrattoId}, 'bozza')
        returning id
      `);
      if (nuova) await scriviNota(tx, "posizioni_note", nuova.id, dati.note);
      return nuova;
    });
    if (!riga) throw new ErroreDati("permesso");
    return riga.id;
  } catch (errore) {
    rilanciaDoppione(errore);
  }
}

/** Modifica i dati di una posizione (persona e operazione restano quelle). */
export async function modificaPosizione(utente: Utente, posizioneId: string, dati: Omit<DatiPosizione, "operazioneId" | "contattoId">): Promise<void> {
  // Solo gli interni modificano una posizione: per gli altri non c'è (anche la sua, l'investitore la legge e basta).
  if (!eUuid(posizioneId) || !eInterno(utente.ruolo)) throw new ErroreDati("non_trovato", "Posizione non trovata.");
  const campi = campiPosizione({ ...dati, operazioneId: "", contattoId: "" });
  try {
    const toccate = await comeUtente(utente, async (tx) => {
      const attuale = await tx.una<{
        contatto_id: string;
        operazione_id: string;
        contratto_id: string | null;
        stato: StatoPosizione;
        formula: Formula;
      }>(sql`
        select p.contatto_id, p.operazione_id, p.contratto_id, p.stato, p.formula from public.posizioni p where p.id = ${posizioneId}
      `);
      if (!attuale) return 0;
      // Firmata, la formula è quella del contratto: le stime all'avvio sono scritte per lei.
      if (attuale.stato !== "bozza" && attuale.formula !== dati.formula) {
        throw new ErroreDati("regola", "La posizione è firmata: la formula non cambia più. Se il contratto è un altro, chiudi questa posizione e aprine una nuova.");
      }
      // Il contratto già collegato resta com'è; uno nuovo dev'essere della persona o dell'operazione.
      if (dati.contrattoId !== attuale.contratto_id) {
        await controllaContratto(tx, dati.contrattoId, attuale.contatto_id, attuale.operazione_id);
      }
      const toccata = await tx.esegui(sql`
        update public.posizioni set formula = ${dati.formula}, capitale = ${dati.capitale}, tasso_annuo = ${campi.tasso_annuo},
          periodicita_interessi = ${campi.periodicita_interessi}, quota_utile = ${campi.quota_utile},
          compenso_percentuale = ${campi.compenso_percentuale}, compenso_fisso = ${campi.compenso_fisso},
          data_inizio = ${dati.dataInizio}, scadenza = ${campi.scadenza}, contratto_id = ${dati.contrattoId}
        where id = ${posizioneId}
      `);
      if (toccata > 0) await scriviNota(tx, "posizioni_note", posizioneId, dati.note);
      return toccata;
    });
    if (toccate === 0) throw new ErroreDati("non_trovato", "Posizione non trovata.");
  } catch (errore) {
    rilanciaDoppione(errore);
  }
}

async function scriviStime(
  tx: Transazione,
  posizioneId: string,
  stime: readonly NuovaStima[],
  opzioni: { avvio: boolean; validaDal: string; nota: string | null },
): Promise<void> {
  for (const stima of stime) {
    const problema = controllaOrdineStima(stima.voce, stima.peggiore, stima.target);
    if (problema) throw new ErroreDati("regola", `${DESCRIZIONE_VOCI[stima.voce].etichetta}: ${problema}`);
    await tx.esegui(sql`
      insert into public.stime_posizioni (posizione_id, voce, valore_peggiore, valore_target, avvio, valida_dal, nota)
      values (${posizioneId}, ${stima.voce}, ${stima.peggiore}, ${stima.target}, ${opzioni.avvio}, ${opzioni.validaDal}, ${opzioni.nota})
    `);
  }
}

/** Stato e formula di una posizione, se chi chiede la vede (RLS). */
async function statoPosizione(tx: Transazione, posizioneId: string): Promise<{ stato: StatoPosizione; formula: Formula } | null> {
  return tx.una<{ stato: StatoPosizione; formula: Formula }>(sql`select p.stato, p.formula from public.posizioni p where p.id = ${posizioneId}`);
}

/** Solo le voci della formula, una volta ciascuna: un prestito non ha un utile stimato. */
function controllaVoci(formula: Formula, stime: readonly NuovaStima[]): void {
  const viste = new Set<VoceStima>();
  for (const stima of stime) {
    if (!VOCI_PER_FORMULA[formula].includes(stima.voce)) {
      throw new ErroreDati("regola", `${DESCRIZIONE_VOCI[stima.voce].etichetta}: voce non prevista per «${NOMI_FORMULE[formula]}».`);
    }
    if (viste.has(stima.voce)) throw new ErroreDati("regola", `${DESCRIZIONE_VOCI[stima.voce].etichetta}: scritta due volte.`);
    viste.add(stima.voce);
  }
}

function controllaNonFutura(data: string, messaggio: string): void {
  if (!eDataIso(data)) throw new ErroreDati("regola", "Scrivi una data valida.");
  if (data > dataIso(adesso())) throw new ErroreDati("regola", messaggio);
}

const NON_TROVATA = "Posizione non trovata.";
const FLUSSO_NON_TROVATO = "Flusso non trovato.";
const BOZZA_SENZA_PAGAMENTI = "Prima si firma la posizione: su una bozza non si registrano pagamenti.";
const DATA_PAGAMENTO_FUTURA = "La data non può essere nel futuro: un pagamento si segna quando è fatto.";
const FLUSSO_GIA_FATTO = "Questo flusso è già segnato come fatto: prima annulla il pagamento.";

/**
 * La firma: in una sola transazione si scrive la stima all'avvio (tutte le voci della formula,
 * ognuna con peggiore e target, finché la posizione è in bozza) e la posizione diventa attiva,
 * con la data di inizio se mancava. Da qui l'investitore la vede e la stima all'avvio non cambia
 * più (trigger del database).
 */
export async function firmaPosizione(
  utente: Utente,
  posizioneId: string,
  dati: { dataFirma: string; stime: readonly NuovaStima[]; nota: string | null },
): Promise<void> {
  if (!eUuid(posizioneId)) throw new ErroreDati("non_trovato", NON_TROVATA);
  controllaNonFutura(dati.dataFirma, "La data della firma non può essere nel futuro.");
  await comeUtente(utente, async (tx) => {
    const riga = await statoPosizione(tx, posizioneId);
    if (!riga) throw new ErroreDati("non_trovato", NON_TROVATA);
    if (riga.stato !== "bozza") throw new ErroreDati("regola", "La posizione è già firmata: la stima all'avvio non cambia più.");
    controllaVoci(riga.formula, dati.stime);
    const mancanti = vociMancanti(riga.formula, dati.stime);
    if (mancanti.length > 0) {
      const elenco = mancanti.map((voce) => DESCRIZIONE_VOCI[voce].etichetta.toLowerCase()).join(", ");
      throw new ErroreDati("regola", `Alla firma servono tutte le stime, con peggiore e target. Mancano: ${elenco}.`);
    }
    await scriviStime(tx, posizioneId, dati.stime, { avvio: true, validaDal: dati.dataFirma, nota: dati.nota });
    const toccate = await tx.esegui(sql`
      update public.posizioni set stato = 'attiva', data_inizio = coalesce(data_inizio, ${dati.dataFirma}::date)
      where id = ${posizioneId} and stato = 'bozza'
    `);
    if (toccate === 0) throw new ErroreDati("non_trovato", NON_TROVATA);
  });
}

/**
 * Le stime aggiornate (a ogni rendiconto): una riga nuova per voce, quelle di prima restano nello
 * storico e la stima all'avvio non si tocca. Solo per posizioni firmate. Restituisce quante voci.
 */
export async function aggiornaStime(
  utente: Utente,
  posizioneId: string,
  dati: { validaDal: string; stime: readonly NuovaStima[]; nota: string | null },
): Promise<number> {
  if (!eUuid(posizioneId)) throw new ErroreDati("non_trovato", NON_TROVATA);
  if (dati.stime.length === 0) throw new ErroreDati("regola", "Scrivi almeno una stima, con il valore peggiore e il target.");
  controllaNonFutura(dati.validaDal, "La data del rendiconto non può essere nel futuro.");
  await comeUtente(utente, async (tx) => {
    const riga = await statoPosizione(tx, posizioneId);
    if (!riga) throw new ErroreDati("non_trovato", NON_TROVATA);
    if (riga.stato === "bozza") throw new ErroreDati("regola", "Prima si firma: alla firma si scrive la stima all'avvio.");
    controllaVoci(riga.formula, dati.stime);
    await scriviStime(tx, posizioneId, dati.stime, { avvio: false, validaDal: dati.validaDal, nota: dati.nota });
  });
  return dati.stime.length;
}

/** Rimborsata, chiusa o di nuovo attiva. In bozza non si torna (lo vieta anche il database). */
export async function cambiaStatoPosizione(utente: Utente, posizioneId: string, stato: Exclude<StatoPosizione, "bozza">): Promise<void> {
  if (!eUuid(posizioneId)) throw new ErroreDati("non_trovato", NON_TROVATA);
  await comeUtente(utente, async (tx) => {
    const riga = await statoPosizione(tx, posizioneId);
    if (!riga) throw new ErroreDati("non_trovato", NON_TROVATA);
    if (riga.stato === "bozza") throw new ErroreDati("regola", "Prima si firma la posizione: una bozza non si rimborsa né si chiude.");
    if (riga.stato === stato) return;
    const toccate = await tx.esegui(sql`update public.posizioni set stato = ${stato} where id = ${posizioneId} and stato <> 'bozza'`);
    if (toccate === 0) throw new ErroreDati("non_trovato", NON_TROVATA);
  });
}

/** Cancella una posizione in bozza, con i suoi flussi. Una firmata non si cancella: si chiude. */
export async function eliminaPosizione(utente: Utente, posizioneId: string): Promise<void> {
  if (!eUuid(posizioneId)) throw new ErroreDati("non_trovato", NON_TROVATA);
  await comeUtente(utente, async (tx) => {
    const riga = await statoPosizione(tx, posizioneId);
    if (!riga) throw new ErroreDati("non_trovato", NON_TROVATA);
    if (riga.stato !== "bozza") {
      throw new ErroreDati("regola", "Si cancella solo una posizione in bozza. Una firmata, quando finisce, si segna chiusa.");
    }
    const toccate = await tx.esegui(sql`delete from public.posizioni where id = ${posizioneId} and stato = 'bozza'`);
    if (toccate === 0) throw new ErroreDati("non_trovato", NON_TROVATA);
  });
}

/**
 * Un flusso nuovo nel calendario della posizione: previsto, oppure già fatto (con data e importo
 * veri, solo su una posizione firmata). Il tipo deve avere senso per la formula. Restituisce l'id.
 */
export async function aggiungiFlusso(
  utente: Utente,
  posizioneId: string,
  flusso: NuovoFlusso & { fatto?: { data: string; importo: number } | null },
): Promise<string> {
  if (!eUuid(posizioneId)) throw new ErroreDati("non_trovato", NON_TROVATA);
  const fatto = flusso.fatto ?? null;
  if (fatto) controllaNonFutura(fatto.data, DATA_PAGAMENTO_FUTURA);
  return comeUtente(utente, async (tx) => {
    const riga = await statoPosizione(tx, posizioneId);
    if (!riga) throw new ErroreDati("non_trovato", NON_TROVATA);
    const problema = controllaTipoFlusso(riga.formula, flusso.tipo);
    if (problema) throw new ErroreDati("regola", problema);
    if (fatto && riga.stato === "bozza") throw new ErroreDati("regola", BOZZA_SENZA_PAGAMENTI);
    const nuovo = await tx.una<{ id: string }>(sql`
      insert into public.flussi (posizione_id, tipo, data_prevista, importo_previsto, data_effettiva, importo_effettivo)
      values (${posizioneId}, ${flusso.tipo}, ${flusso.dataPrevista}, ${flusso.importoPrevisto}, ${fatto?.data ?? null},
        ${fatto?.importo ?? null})
      returning id
    `);
    if (!nuovo) throw new ErroreDati("permesso");
    await scriviNota(tx, "flussi_note", nuovo.id, flusso.note);
    return nuovo.id;
  });
}

type RigaFlussoConPosizione = { posizione_id: string; fatto: boolean; stato: StatoPosizione; formula: Formula };

async function flussoConPosizione(tx: Transazione, flussoId: string): Promise<RigaFlussoConPosizione> {
  const riga = await tx.una<RigaFlussoConPosizione>(sql`
    select f.posizione_id, f.data_effettiva is not null as fatto, p.stato, p.formula
    from public.flussi f join public.posizioni p on p.id = f.posizione_id
    where f.id = ${flussoId}
  `);
  if (!riga) throw new ErroreDati("non_trovato", FLUSSO_NON_TROVATO);
  return riga;
}

/** Cambia tipo, data, importo e nota previsti di un flusso ancora da fare. Restituisce la sua posizione. */
export async function modificaFlusso(utente: Utente, flussoId: string, dati: NuovoFlusso): Promise<string> {
  if (!eUuid(flussoId)) throw new ErroreDati("non_trovato", FLUSSO_NON_TROVATO);
  return comeUtente(utente, async (tx) => {
    const riga = await flussoConPosizione(tx, flussoId);
    if (riga.fatto) throw new ErroreDati("regola", "Un flusso già fatto non si modifica: prima annulla il pagamento.");
    const problema = controllaTipoFlusso(riga.formula, dati.tipo);
    if (problema) throw new ErroreDati("regola", problema);
    const toccate = await tx.esegui(sql`
      update public.flussi set tipo = ${dati.tipo}, data_prevista = ${dati.dataPrevista}, importo_previsto = ${dati.importoPrevisto}
      where id = ${flussoId} and data_effettiva is null
    `);
    if (toccate === 0) throw new ErroreDati("non_trovato", FLUSSO_NON_TROVATO);
    await scriviNota(tx, "flussi_note", flussoId, dati.note);
    return riga.posizione_id;
  });
}

/**
 * Segna un flusso come fatto (pagato, ricevuto o trattenuto) con data e importo veri. Solo su una
 * posizione firmata, su un flusso ancora da fare e con una data non futura. Restituisce la sua
 * posizione. Un pagamento già segnato non si riscrive: si annulla prima, come per modifica e
 * cancellazione, così una scheda aperta da prima o un doppio invio non cancellano il dato vero.
 */
export async function segnaFlussoFatto(utente: Utente, flussoId: string, fatto: { data: string; importo: number }): Promise<string> {
  if (!eUuid(flussoId)) throw new ErroreDati("non_trovato", FLUSSO_NON_TROVATO);
  controllaNonFutura(fatto.data, DATA_PAGAMENTO_FUTURA);
  return comeUtente(utente, async (tx) => {
    const riga = await flussoConPosizione(tx, flussoId);
    if (riga.stato === "bozza") throw new ErroreDati("regola", BOZZA_SENZA_PAGAMENTI);
    if (riga.fatto) throw new ErroreDati("regola", FLUSSO_GIA_FATTO);
    // «data_effettiva is null» anche qui: se nel frattempo un altro l'ha segnato, vale il suo.
    const toccate = await tx.esegui(sql`
      update public.flussi set data_effettiva = ${fatto.data}, importo_effettivo = ${fatto.importo}
      where id = ${flussoId} and data_effettiva is null
    `);
    if (toccate === 0) {
      const ora = await flussoConPosizione(tx, flussoId);
      throw ora.fatto ? new ErroreDati("regola", FLUSSO_GIA_FATTO) : new ErroreDati("non_trovato", FLUSSO_NON_TROVATO);
    }
    return riga.posizione_id;
  });
}

/** Il flusso fatto oggi con l'importo previsto: il comando rapido del calendario. Restituisce la posizione. */
export async function segnaFlussoFattoOggi(utente: Utente, flussoId: string): Promise<string> {
  if (!eUuid(flussoId)) throw new ErroreDati("non_trovato", FLUSSO_NON_TROVATO);
  const riga = await comeUtente(utente, (tx) =>
    tx.una<{ importo: number; fatto: boolean }>(sql`
      select f.importo_previsto::float8 as importo, f.data_effettiva is not null as fatto from public.flussi f where f.id = ${flussoId}
    `),
  );
  if (!riga) throw new ErroreDati("non_trovato", FLUSSO_NON_TROVATO);
  if (riga.fatto) throw new ErroreDati("regola", FLUSSO_GIA_FATTO);
  return segnaFlussoFatto(utente, flussoId, { data: dataIso(adesso()), importo: Number(riga.importo) });
}

/** Toglie data e importo effettivi: il flusso torna da fare. Restituisce la sua posizione. */
export async function annullaFlussoFatto(utente: Utente, flussoId: string): Promise<string> {
  if (!eUuid(flussoId)) throw new ErroreDati("non_trovato", FLUSSO_NON_TROVATO);
  return comeUtente(utente, async (tx) => {
    const riga = await flussoConPosizione(tx, flussoId);
    if (!riga.fatto) throw new ErroreDati("regola", "Questo flusso è ancora da fare: non c'è niente da annullare.");
    const toccate = await tx.esegui(sql`update public.flussi set data_effettiva = null, importo_effettivo = null where id = ${flussoId}`);
    if (toccate === 0) throw new ErroreDati("non_trovato", FLUSSO_NON_TROVATO);
    return riga.posizione_id;
  });
}

/** Cancella un flusso ancora da fare. Uno fatto si annulla prima, così resta chiaro che cosa è successo. */
export async function eliminaFlusso(utente: Utente, flussoId: string): Promise<string> {
  if (!eUuid(flussoId)) throw new ErroreDati("non_trovato", FLUSSO_NON_TROVATO);
  return comeUtente(utente, async (tx) => {
    const riga = await flussoConPosizione(tx, flussoId);
    if (riga.fatto) throw new ErroreDati("regola", "Si cancella solo un flusso ancora da fare: se è già fatto, prima annulla il pagamento.");
    const toccate = await tx.esegui(sql`delete from public.flussi where id = ${flussoId} and data_effettiva is null`);
    if (toccate === 0) throw new ErroreDati("non_trovato", FLUSSO_NON_TROVATO);
    return riga.posizione_id;
  });
}

/**
 * I flussi di un prestito dal suo piano (motore dei conti): solo se nel calendario non ci sono
 * ancora interessi né rimborsi, così niente doppioni. Il versamento si aggiunge se manca.
 * Restituisce quanti flussi ha scritto.
 */
export async function generaFlussiDalPiano(utente: Utente, posizioneId: string): Promise<number> {
  if (!eUuid(posizioneId)) throw new ErroreDati("non_trovato", NON_TROVATA);
  return comeUtente(utente, async (tx) => {
    const [posizione] = await leggiPosizioni(tx, utente, sql`p.id = ${posizioneId}`);
    if (!posizione) throw new ErroreDati("non_trovato", NON_TROVATA);
    if (posizione.formula !== "prestito") throw new ErroreDati("regola", "Il piano c'è solo per i prestiti.");
    const { piano, motivo } = pianoDellaPosizione(posizione);
    if (!piano) throw new ErroreDati("regola", motivo ?? "Il piano non si può calcolare.");
    const esistenti = await leggiFlussi(tx, utente, [posizione.id]);
    if (esistenti.some((f) => f.tipo === "interessi" || f.tipo === "rimborso_capitale")) {
      throw new ErroreDati("regola", "Nel calendario ci sono già interessi o rimborsi: modifica quelli.");
    }
    const nuovi = flussiDalPiano(posizione, piano, !esistenti.some((f) => f.tipo === "versamento"));
    for (const flusso of nuovi) {
      const nuovo = await tx.una<{ id: string }>(sql`
        insert into public.flussi (posizione_id, tipo, data_prevista, importo_previsto)
        values (${posizione.id}, ${flusso.tipo}, ${flusso.dataPrevista}, ${flusso.importoPrevisto})
        returning id
      `);
      if (!nuovo) throw new ErroreDati("permesso");
      await scriviNota(tx, "flussi_note", nuovo.id, flusso.note);
    }
    return nuovi.length;
  });
}

/** La posizione di un flusso (per tornare alla sua scheda dopo un'azione). */
export async function posizioneDelFlusso(utente: Utente, flussoId: string): Promise<string | null> {
  if (!eUuid(flussoId)) return null;
  const riga = await comeUtente(utente, (tx) => tx.una<{ posizione_id: string }>(sql`select f.posizione_id from public.flussi f where f.id = ${flussoId}`));
  return riga?.posizione_id ?? null;
}

// ─── Scheda di un flusso ──────────────────────────────────────────────────────────────────────

export interface SchedaFlusso {
  flusso: Flusso;
  posizione: Posizione;
}

/** Un flusso con la sua posizione (persona, operazione, formula, stato). Null se non si vede. */
export async function schedaFlusso(utente: Utente, flussoId: string): Promise<SchedaFlusso | null> {
  if (!eUuid(flussoId)) return null;
  return comeUtente(utente, async (tx) => {
    const riga = await tx.una<RigaFlussoDb>(sql`
      select f.id, f.posizione_id, f.tipo, f.data_prevista::text as data_prevista,
        f.importo_previsto::float8 as importo_previsto, f.data_effettiva::text as data_effettiva,
        f.importo_effettivo::float8 as importo_effettivo, ${notaFlussoPer(utente)} as note
      from public.flussi f where f.id = ${flussoId}
    `);
    if (!riga) return null;
    const [posizione] = await leggiPosizioni(tx, utente, sql`p.id = ${riga.posizione_id}`);
    return posizione ? { flusso: flussoDa(riga), posizione } : null;
  });
}

// ─── Capitale per operazione ──────────────────────────────────────────────────────────────────

export const FILTRI_STATO_OPERAZIONI = ["aperte", "tutte"] as const;
export type FiltroStatoOperazioni = (typeof FILTRI_STATO_OPERAZIONI)[number];

export interface RigaOperazioneInvestitori {
  id: string;
  codice: string;
  nome: string;
  stato: string;
  /** Posizioni firmate, persone diverse e posizioni in bozza. */
  posizioni: number;
  persone: number;
  bozze: number;
  versato: number;
  restituito: number;
  /** Versato meno rimborsato, sulle posizioni firmate. */
  inCorso: number;
  /** Interessi e utile pagati. */
  interessiUtili: number;
  prossimo: { data: string; tipo: TipoFlusso; importo: number } | null;
}

/**
 * Le operazioni con almeno una posizione, con il capitale di soci e investitori dentro ciascuna:
 * ogni riga è UNA operazione (nessuna somma tra operazioni). Solo interni.
 */
export async function elencoOperazioni(
  utente: Utente,
  filtri: { ricerca?: string; stato?: FiltroStatoOperazioni } = {},
): Promise<RigaOperazioneInvestitori[]> {
  if (!eInterno(utente.ruolo)) return [];
  const condizioni: Frammento[] = [];
  if ((filtri.stato ?? "aperte") === "aperte") condizioni.push(sql`o.stato not in ('chiusa', 'abbandonata')`);
  if (filtri.ricerca) {
    const { termini, codice } = preparaRicerca(filtri.ricerca);
    const perParole = termini.length > 0 ? sql.unisci(termini.map((t) => sql`o.testo_ricerca like ${modelloLike(t)}`), " and ") : null;
    const perCodice = codice ? sql`o.codice = ${codice}` : null;
    const condizione = perParole && perCodice ? sql`(${perCodice} or (${perParole}))` : (perCodice ?? perParole);
    if (condizione) condizioni.push(condizione);
  }
  const dove = condizioni.length > 0 ? sql`where ${sql.unisci(condizioni, " and ")}` : sql.vuoto;
  const righe = await comeUtente(utente, (tx) =>
    tx.righe<{
      id: string;
      codice: string;
      nome: string;
      stato: string;
      posizioni: number;
      persone: number;
      bozze: number;
      versato: number;
      restituito: number;
      ricevuto: number;
      prossimo: string | null;
      prossimo_tipo: TipoFlusso | null;
      prossimo_importo: number | null;
    }>(sql`
      with pos as (
        select p.operazione_id,
          count(*) filter (where p.stato <> 'bozza')::int as posizioni,
          count(distinct p.contatto_id) filter (where p.stato <> 'bozza')::int as persone,
          count(*) filter (where p.stato = 'bozza')::int as bozze
        from public.posizioni p
        group by p.operazione_id
      ), fl as (
        select p.operazione_id,
          coalesce(sum(f.importo_effettivo) filter (where f.tipo = 'versamento'), 0) as versato,
          coalesce(sum(f.importo_effettivo) filter (where f.tipo = 'rimborso_capitale'), 0) as restituito,
          coalesce(sum(f.importo_effettivo) filter (where f.tipo in ('interessi', 'distribuzione_utile')), 0) as ricevuto
        from public.flussi f
        join public.posizioni p on p.id = f.posizione_id
        where p.stato <> 'bozza' and f.data_effettiva is not null
        group by p.operazione_id
      )
      select o.id, o.codice, o.nome, o.stato, pos.posizioni, pos.persone, pos.bozze,
        coalesce(fl.versato, 0)::float8 as versato, coalesce(fl.restituito, 0)::float8 as restituito,
        coalesce(fl.ricevuto, 0)::float8 as ricevuto,
        prossimo.data_prevista::text as prossimo, prossimo.tipo as prossimo_tipo, prossimo.importo_previsto::float8 as prossimo_importo
      from public.operazioni o
      join pos on pos.operazione_id = o.id
      left join fl on fl.operazione_id = o.id
      left join lateral (
        select f.data_prevista, f.tipo, f.importo_previsto
        from public.flussi f
        join public.posizioni p on p.id = f.posizione_id
        where p.operazione_id = o.id and p.stato <> 'bozza' and f.data_effettiva is null and f.tipo <> 'compenso_gestione'
        order by f.data_prevista, f.id
        limit 1
      ) prossimo on true
      ${dove}
      order by o.codice
      limit 500
    `),
  );
  return righe.map((r) => {
    const versato = Number(r.versato);
    const restituito = Number(r.restituito);
    return {
      id: r.id,
      codice: r.codice,
      nome: r.nome,
      stato: r.stato,
      posizioni: r.posizioni,
      persone: r.persone,
      bozze: r.bozze,
      versato,
      restituito,
      inCorso: Math.max(0, Math.round((versato - restituito) * 100) / 100),
      interessiUtili: Number(r.ricevuto),
      prossimo:
        r.prossimo && r.prossimo_tipo && r.prossimo_importo !== null
          ? { data: r.prossimo, tipo: r.prossimo_tipo, importo: Number(r.prossimo_importo) }
          : null,
    };
  });
}
