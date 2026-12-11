// L'area riservata dell'investitore, lettura e poche scritture sue: le sue partecipazioni (da
// src/server/moduli/investitori.ts, mai dalle tabelle di posizioni e flussi), le sue operazioni
// come le mostra l'area (funzione area_operazioni della 0036), i documenti e le foto che gli
// abbiamo reso visibili, gli avvisi, il profilo.
//
// Regole che valgono in tutto il file:
// - ogni funzione risponde vuoto (o null) a chi non è un investitore collegato al suo contatto:
//   un socio, un amministratore o un collaboratore che chiamasse queste funzioni non riceve i
//   dati di nessun investitore, prima ancora della RLS;
// - le query girano con i permessi di chi chiede (comeUtente): l'id di un'operazione o di un
//   avviso di un altro non restituisce niente, e la pagina risponde 404;
// - nessun dato riservato: del profilo solo «registrato o no» per codice fiscale e IBAN, e le
//   ultime tre cifre dell'IBAN.
import "server-only";
import type { AggiornamentoCantiere, OperazioneArea, UnitaArea } from "@/app/area/_parti/calcoli";
import type { TipoAvvisoArea } from "@/app/area/_parti/frasi";
import type { Lingua } from "@/lib/formato";
import { comeUtente, type Utente } from "@/server/contesto";
import { come, ErroreDati, servizio, sql } from "@/server/db";
import { linkFoto } from "@/server/documenti";
import { eUuid, vistaDiGruppo, type PosizioneConConti } from "./investitori";

// ─── Chi può usare l'area ───────────────────────────────────────────────────────────────────

/** Il contatto dell'investitore che chiede; null per ogni altro ruolo o senza contatto. */
function contattoInvestitore(utente: Utente): string | null {
  return utente.ruolo === "investitore" && eUuid(utente.contattoId) ? utente.contattoId : null;
}

/** Il profilo (dati personali, lingua, richiesta dei dati) vale anche per il cliente. */
function esternoConContatto(utente: Utente): boolean {
  return (utente.ruolo === "investitore" || utente.ruolo === "cliente") && eUuid(utente.contattoId);
}

/** L'investitore senza contatto collegato: l'area gli dice di scriverci, senza cifre. */
export function nonCollegato(utente: Utente): boolean {
  return utente.ruolo === "investitore" && !eUuid(utente.contattoId);
}

// ─── Partecipazioni e operazioni ────────────────────────────────────────────────────────────

/** Le partecipazioni firmate dell'investitore, con flussi, stime e rendiconto. */
export async function partecipazioniArea(utente: Utente): Promise<PosizioneConConti[]> {
  const contatto = contattoInvestitore(utente);
  if (!contatto) return [];
  const vista = await vistaDiGruppo(utente, contatto);
  return vista?.firmate ?? [];
}

type RigaOperazioneDb = {
  operazione_id: string;
  codice: string;
  nome: string;
  stato: string;
  tipo: string | null;
  canale: string | null;
  comune: string | null;
  data_acquisto: string | null;
  data_chiusura: string | null;
  durata_prevista_mesi: number | null;
  inizio_lavori: string | null;
  fine_lavori: string | null;
  lavori_realizzato: number | null;
  lavori_previsto: number | null;
  prossima_tappa: string | null;
  prossima_data: string | null;
  unita: unknown;
  aggiornamenti: unknown;
};

/** Il JSON delle funzioni arriva già letto dal driver; per sicurezza si accetta anche il testo. */
function elencoDa(valore: unknown): Record<string, unknown>[] {
  const letto: unknown = typeof valore === "string" ? JSON.parse(valore) : valore;
  return Array.isArray(letto) ? letto.filter((v): v is Record<string, unknown> => typeof v === "object" && v !== null) : [];
}

function numeroDa(valore: unknown): number | null {
  if (valore === null || valore === undefined || valore === "") return null;
  const n = Number(valore);
  return Number.isFinite(n) ? n : null;
}

function testoDa(valore: unknown): string | null {
  return typeof valore === "string" && valore !== "" ? valore : null;
}

function operazioneDa(r: RigaOperazioneDb): OperazioneArea {
  const unita: UnitaArea[] = elencoDa(r.unita).map((u) => ({
    nome: testoDa(u.nome) ?? "",
    mq: numeroDa(u.mq),
    stato: testoDa(u.stato) ?? "progetto",
    prezzo: numeroDa(u.prezzo),
    data: testoDa(u.data),
  }));
  const aggiornamenti: AggiornamentoCantiere[] = elencoDa(r.aggiornamenti).flatMap((a) => {
    const data = testoDa(a.data);
    const testo = testoDa(a.testo);
    return data && testo ? [{ data, testo }] : [];
  });
  return {
    id: r.operazione_id,
    codice: r.codice,
    nome: r.nome,
    stato: r.stato,
    tipo: r.tipo,
    canale: r.canale,
    comune: r.comune,
    dataAcquisto: r.data_acquisto,
    dataChiusura: r.data_chiusura,
    durataPrevistaMesi: r.durata_prevista_mesi,
    inizioLavori: r.inizio_lavori,
    fineLavori: r.fine_lavori,
    lavoriRealizzato: r.lavori_realizzato,
    lavoriPrevisto: r.lavori_previsto,
    prossimaTappa: r.prossima_tappa,
    prossimaData: r.prossima_data,
    unita,
    aggiornamenti,
  };
}

/** Le operazioni dell'investitore (o quella chiesta, se è sua), come le mostra l'area. */
export async function operazioniArea(utente: Utente, operazioneId?: string): Promise<OperazioneArea[]> {
  if (!contattoInvestitore(utente)) return [];
  if (operazioneId !== undefined && !eUuid(operazioneId)) return [];
  const righe = await comeUtente(utente, (tx) =>
    tx.righe<RigaOperazioneDb>(sql`
      select o.operazione_id, o.codice, o.nome, o.stato, o.tipo, o.canale, o.comune,
        o.data_acquisto::text as data_acquisto, o.data_chiusura::text as data_chiusura,
        o.durata_prevista_mesi::int as durata_prevista_mesi,
        o.inizio_lavori::text as inizio_lavori, o.fine_lavori::text as fine_lavori,
        o.lavori_realizzato::int as lavori_realizzato, o.lavori_previsto::int as lavori_previsto,
        o.prossima_tappa, o.prossima_data::text as prossima_data, o.unita, o.aggiornamenti
      from public.area_operazioni(${operazioneId ?? null}::uuid) o
    `),
  );
  return righe.map(operazioneDa);
}

export interface DatiArea {
  partecipazioni: PosizioneConConti[];
  /** Le operazioni per id. */
  operazioni: Record<string, OperazioneArea>;
}

/** Tutto quello che serve a panoramica, operazioni e movimenti; null per chi non è un investitore collegato. */
export async function datiArea(utente: Utente): Promise<DatiArea | null> {
  if (!contattoInvestitore(utente)) return null;
  // Una lettura dopo l'altra: sono due transazioni, e il database di prova ne fa una alla volta.
  const partecipazioni = await partecipazioniArea(utente);
  const operazioni = await operazioniArea(utente);
  return { partecipazioni, operazioni: Object.fromEntries(operazioni.map((o) => [o.id, o])) };
}

// ─── Documenti e foto ───────────────────────────────────────────────────────────────────────

export type GruppoDocumento = "contratti" | "rendiconti" | "ricevute" | "altri";

const GRUPPO_PER_TIPO: Readonly<Record<string, GruppoDocumento>> = {
  contratto: "contratti",
  rendiconto: "rendiconti",
  ricevuta: "ricevute",
  estratto_conto: "ricevute",
};

export interface DocumentoArea {
  id: string;
  titolo: string;
  tipo: string;
  gruppo: GruppoDocumento;
  /** La data del documento, o il giorno in cui l'abbiamo caricato. */
  data: string;
  nomeFile: string;
  mime: string;
  dimensione: number;
  operazioneId: string | null;
}

type RigaDocumentoDb = {
  id: string;
  titolo: string;
  tipo: string;
  nome_file: string;
  mime: string;
  dimensione: number;
  data: string;
  operazione_id: string | null;
};

/**
 * I documenti che l'investitore può scaricare (le sue operazioni e i suoi, resi visibili da noi),
 * dal più recente; con operazioneId, solo quelli dell'operazione. Le foto vanno nella scheda e i
 * documenti d'identità non compaiono mai.
 */
export async function documentiArea(utente: Utente, filtro: { operazioneId?: string } = {}): Promise<DocumentoArea[]> {
  if (!contattoInvestitore(utente)) return [];
  if (filtro.operazioneId !== undefined && !eUuid(filtro.operazioneId)) return [];
  const operazione = filtro.operazioneId ?? null;
  const righe = await comeUtente(utente, (tx) =>
    tx.righe<RigaDocumentoDb>(sql`
      select d.id, d.titolo, d.tipo, d.nome_file, d.mime, d.dimensione::float8 as dimensione,
        coalesce(d.data_documento, d.creato_il::date)::text as data, d.operazione_id
      from public.documenti d
      where d.visibile_investitori and d.tipo not in ('foto', 'identita')
        and (${operazione}::uuid is null or d.operazione_id = ${operazione}::uuid)
      order by coalesce(d.data_documento, d.creato_il::date) desc, d.creato_il desc, d.id
      limit 500
    `),
  );
  return righe.map((r) => ({
    id: r.id,
    titolo: r.titolo,
    tipo: r.tipo,
    gruppo: GRUPPO_PER_TIPO[r.tipo] ?? "altri",
    data: r.data,
    nomeFile: r.nome_file,
    mime: r.mime,
    dimensione: Number(r.dimensione),
    operazioneId: r.operazione_id,
  }));
}

export interface FotoArea {
  id: string;
  titolo: string;
  /** Il giorno della foto: dice se è prima, durante o dopo i lavori. */
  data: string;
  /** Il link firmato, che scade in pochi minuti; null se il file non si raggiunge. */
  src: string | null;
}

type RigaFotoDb = { id: string; titolo: string; percorso: string; nome_file: string; data: string };

/** Le foto dell'operazione che abbiamo reso visibili agli investitori, dalla più vecchia. */
async function fotoArea(utente: Utente, operazioneId: string): Promise<FotoArea[]> {
  const righe = await comeUtente(utente, (tx) =>
    tx.righe<RigaFotoDb>(sql`
      select d.id, d.titolo, d.percorso, d.nome_file, coalesce(d.data_documento, d.creato_il::date)::text as data
      from public.documenti d
      where d.operazione_id = ${operazioneId} and d.tipo = 'foto' and d.visibile_investitori
        and d.mime like 'image/%'
      order by coalesce(d.data_documento, d.creato_il::date), d.creato_il, d.id
      limit 60
    `),
  );
  const link = righe.length > 0 ? await linkFoto(righe) : new Map<string, string>();
  // Il percorso nell'archivio resta qui: alla pagina arriva solo il link a scadenza.
  return righe.map((r) => ({ id: r.id, titolo: r.titolo, data: r.data, src: link.get(r.id) ?? null }));
}

// ─── Scheda di un'operazione ────────────────────────────────────────────────────────────────

export interface SchedaArea {
  operazione: OperazioneArea;
  /** Le partecipazioni dell'investitore in questa operazione (di norma una). */
  partecipazioni: PosizioneConConti[];
  documenti: DocumentoArea[];
  foto: FotoArea[];
}

/** La scheda di un'operazione dell'investitore; null se non c'è o non è sua (la pagina risponde 404). */
export async function schedaArea(utente: Utente, operazioneId: string): Promise<SchedaArea | null> {
  if (!contattoInvestitore(utente) || !eUuid(operazioneId)) return null;
  const [operazione] = await operazioniArea(utente, operazioneId);
  if (!operazione) return null;
  const partecipazioni = (await partecipazioniArea(utente)).filter((p) => p.posizione.operazioneId === operazioneId);
  if (partecipazioni.length === 0) return null;
  const documenti = await documentiArea(utente, { operazioneId });
  const foto = await fotoArea(utente, operazioneId);
  return { operazione, partecipazioni, documenti, foto };
}

// ─── Avvisi ─────────────────────────────────────────────────────────────────────────────────

export const TIPI_AVVISO: readonly TipoAvvisoArea[] = ["lavori", "venduta", "pagamento"];

function eTipoAvviso(valore: unknown): valore is TipoAvvisoArea {
  return typeof valore === "string" && (TIPI_AVVISO as readonly string[]).includes(valore);
}

export interface AvvisoArea {
  id: string;
  tipo: TipoAvvisoArea;
  data: string;
  /** Il fatto e il numero, come li hanno scritti i trigger: il testo lo compone frasi.ts. */
  dettagli: Readonly<Record<string, unknown>>;
  letto: boolean;
  operazioneId: string;
  /** Null se l'operazione non è più tra le sue (l'avviso resta, senza link). */
  codice: string | null;
  nome: string | null;
}

type RigaAvvisoDb = {
  id: string;
  tipo: string;
  data: string;
  dettagli: unknown;
  letto: boolean;
  operazione_id: string;
  codice: string | null;
  nome: string | null;
};

/** Gli avvisi dell'investitore, dal più recente. Aprire la pagina non li segna come letti. */
export async function avvisiArea(utente: Utente): Promise<AvvisoArea[]> {
  const contatto = contattoInvestitore(utente);
  if (!contatto) return [];
  const righe = await comeUtente(utente, (tx) =>
    tx.righe<RigaAvvisoDb>(sql`
      select a.id, a.tipo, a.data::text as data, a.dettagli, a.letto_il is not null as letto, a.operazione_id,
        o.codice, o.nome
      from public.avvisi a
      left join public.area_mie_operazioni() o on o.operazione_id = a.operazione_id
      where a.contatto_id = ${contatto}
      order by a.data desc, a.creato_il desc, a.id
      limit 200
    `),
  );
  return righe.flatMap((r) => {
    if (!eTipoAvviso(r.tipo)) return [];
    const letti: unknown = typeof r.dettagli === "string" ? JSON.parse(r.dettagli) : r.dettagli;
    const dettagli = typeof letti === "object" && letti !== null && !Array.isArray(letti) ? (letti as Record<string, unknown>) : {};
    return [{ id: r.id, tipo: r.tipo, data: r.data, dettagli, letto: r.letto, operazioneId: r.operazione_id, codice: r.codice, nome: r.nome }];
  });
}

/** Quanti avvisi ha ancora da leggere: per il contatore del menu. */
export async function contaAvvisiNonLetti(utente: Utente): Promise<number> {
  const contatto = contattoInvestitore(utente);
  if (!contatto) return 0;
  const riga = await comeUtente(utente, (tx) =>
    tx.una<{ n: number }>(sql`select count(*)::int as n from public.avvisi where contatto_id = ${contatto} and letto_il is null`),
  );
  return riga?.n ?? 0;
}

/** Segna come letti tutti gli avvisi ancora da leggere. Restituisce quanti. */
export async function segnaAvvisiLetti(utente: Utente): Promise<number> {
  const contatto = contattoInvestitore(utente);
  if (!contatto) throw new ErroreDati("permesso");
  return comeUtente(utente, (tx) =>
    tx.esegui(sql`update public.avvisi set letto_il = now() where contatto_id = ${contatto} and letto_il is null`),
  );
}

/**
 * Il clic su un avviso: lo segna come letto e dice di quale operazione è. Null se l'avviso non
 * c'è o non è suo, oppure se l'operazione non è più tra le sue.
 */
export async function apriAvviso(utente: Utente, avvisoId: string): Promise<string | null> {
  const contatto = contattoInvestitore(utente);
  if (!contatto || !eUuid(avvisoId)) return null;
  return comeUtente(utente, async (tx) => {
    const riga = await tx.una<{ operazione_id: string; sua: boolean }>(sql`
      select a.operazione_id, public.mia_operazione(a.operazione_id) as sua
      from public.avvisi a where a.id = ${avvisoId} and a.contatto_id = ${contatto}
    `);
    if (!riga) return null;
    await tx.esegui(sql`update public.avvisi set letto_il = now() where id = ${avvisoId} and letto_il is null`);
    return riga.sua ? riga.operazione_id : null;
  });
}

/** Per quali avvisi l'investitore vuole anche un'email (la scelta resta pronta: le email non partono ancora). */
export async function avvisiEmailArea(utente: Utente): Promise<TipoAvvisoArea[]> {
  if (!contattoInvestitore(utente)) return [];
  const riga = await comeUtente(utente, (tx) =>
    tx.una<{ avvisi_email: string[] }>(sql`select avvisi_email from public.profili where id = ${utente.id}`),
  );
  return (riga?.avvisi_email ?? []).filter(eTipoAvviso);
}

export async function salvaAvvisiEmail(utente: Utente, tipi: readonly TipoAvvisoArea[]): Promise<void> {
  if (!contattoInvestitore(utente)) throw new ErroreDati("permesso");
  const scelti = TIPI_AVVISO.filter((t) => tipi.includes(t));
  await comeUtente(utente, (tx) => tx.esegui(sql`select public.imposta_miei_avvisi_email(${scelti}::text[])`));
}

// ─── Profilo ────────────────────────────────────────────────────────────────────────────────

export interface ProfiloArea {
  nome: string;
  email: string | null;
  telefono: string | null;
  indirizzo: string | null;
  cap: string | null;
  comune: string | null;
  provincia: string | null;
  nazione: string | null;
  /** Solo se c'è: il dato non esce mai dal database. */
  codiceFiscale: boolean;
  iban: boolean;
  /** Le ultime tre cifre dell'IBAN, per riconoscerlo. */
  ibanUltime: string | null;
}

type RigaProfiloDb = {
  nome: string;
  email: string | null;
  telefono: string | null;
  indirizzo: string | null;
  cap: string | null;
  comune: string | null;
  provincia: string | null;
  nazione: string | null;
  codice_fiscale: boolean;
  iban: boolean;
  iban_ultime: string | null;
};

/** I dati personali di chi guarda (investitore o cliente), da leggere e basta. */
export async function profiloArea(utente: Utente): Promise<ProfiloArea | null> {
  if (!esternoConContatto(utente)) return null;
  const riga = await comeUtente(utente, (tx) => tx.una<RigaProfiloDb>(sql`select * from public.area_mio_profilo()`));
  if (!riga) return null;
  return {
    nome: riga.nome,
    email: riga.email,
    telefono: riga.telefono,
    indirizzo: riga.indirizzo,
    cap: riga.cap,
    comune: riga.comune,
    provincia: riga.provincia,
    nazione: riga.nazione,
    codiceFiscale: riga.codice_fiscale,
    iban: riga.iban,
    ibanUltime: riga.iban_ultime,
  };
}

/** La lingua dell'area e delle email, scelta dalla persona per sé. */
export async function salvaLinguaArea(utente: Utente, lingua: Lingua): Promise<void> {
  if (utente.ruolo !== "investitore" && utente.ruolo !== "cliente") throw new ErroreDati("permesso");
  await comeUtente(utente, (tx) => tx.esegui(sql`select public.imposta_mia_lingua(${lingua})`));
}

/**
 * Al massimo una richiesta dei propri dati al giorno per persona (ASVS V11.1.4): il registro non si
 * cancella né si corregge, e un doppio clic o uno script non devono riempirlo e nascondere
 * all'amministratore le richieste vere.
 */
const RICHIESTA_DATI_OGNI_SECONDI = 86_400;

/**
 * La richiesta dei propri dati (GDPR, articoli 15 e 20): resta nel registro come evento
 * «richiesta_dati», e da lì la vede l'amministratore. Non parte nessuna email.
 * Restituisce true se la richiesta è stata scritta ora, false se una sua è già nel registro da meno
 * di un giorno: alla persona si risponde allo stesso modo, perché la prima vale.
 */
export async function richiediMieiDati(utente: Utente): Promise<boolean> {
  if (!esternoConContatto(utente)) throw new ErroreDati("permesso");
  const chiave = `registro:richiesta_dati:${utente.id}`;
  // Il contatore non è un dato della persona: lo tiene il ruolo di servizio, come per gli eventi di
  // permesso negato (src/server/contesto.ts). L'evento invece lo scrive la persona, con i suoi permessi.
  const entro = await come(servizio("limite delle richieste dei propri dati"), (tx) =>
    tx.una<{ ok: boolean }>(sql`select public.consuma_frequenza(${chiave}, 1, ${RICHIESTA_DATI_OGNI_SECONDI}) as ok`),
  );
  if (!entro?.ok) return false;
  try {
    await comeUtente(utente, (tx) =>
      tx.esegui(sql`select public.registra_evento('richiesta_dati', ${JSON.stringify({ contatto: utente.contattoId })}::jsonb)`),
    );
  } catch (errore) {
    // Se l'evento non si scrive il contatore torna libero: la persona riprova subito, e una
    // richiesta vera non si perde dietro una conferma data a vuoto.
    await come(servizio("limite delle richieste dei propri dati"), (tx) =>
      tx.esegui(sql`delete from public.contatori_frequenza where chiave = ${chiave}`),
    ).catch(() => undefined);
    throw errore;
  }
  return true;
}
