// Soci e investitori: il capitale di una persona in una operazione (posizione), il suo
// calendario di versamenti, rimborsi e distribuzioni (flussi), le stime che l'investitore vede
// nell'area riservata e i rendiconti.
//
// Regole che valgono in tutto il file:
// - mai un paniere: ogni posizione è il capitale di una persona in una sola operazione. I totali
//   di una persona sono la somma delle sue posizioni, mostrate una per una, e nessun rendimento
//   percentuale si calcola su più posizioni insieme (specifica dell'area, §1);
// - le cifre vengono dai flussi registrati (data e importo effettivi), mai da campi scritti a
//   mano; quello che è solo previsto si dice previsto;
// - le query girano con i permessi di chi chiede (comeUtente): un investitore riceve solo le sue
//   posizioni non in bozza, anche se chiede l'id di un altro, e il nome delle operazioni lo
//   legge dalla funzione dell'area (D-010), non dalla tabella delle operazioni;
// - piano del prestito, rendimenti e ripartizione sono del motore dei conti (@/conti): qui si
//   preparano i dati e si leggono i risultati, le formule non si riscrivono.
import "server-only";
import {
  aggiungiMesi,
  confrontaDate,
  daCentesimi,
  eDataIso,
  inCentesimi,
  pianoPrestito,
  rendimentoDaImporti,
  rendimentoPosizione,
  ripartisciOperazione,
  scomponiData,
  PERIODICITA_INTERESSI,
  type PartecipanteRipartizione,
  type PeriodicitaInteressi,
  type PianoPrestito,
  type RendimentoPosizione,
  type RisultatoRipartizione,
} from "@/conti";
import { formatoNumero, leggiNumero, type Lingua } from "@/lib/formato";
import { modelloLike, preparaRicerca } from "@/lib/ricerca";
import { comeUtente, type Utente } from "../contesto";
import { ErroreDati, sql, type Frammento, type Transazione } from "../db";
import { eInterno } from "../ruoli";

// ─── Nomi e valori ammessi ──────────────────────────────────────────────────────────────────────

export const FORMULE = ["prestito", "quota_utile", "conto_investitore"] as const;
export type Formula = (typeof FORMULE)[number];

export const NOMI_FORMULE: Record<Formula, string> = {
  prestito: "Prestito a rendimento fisso",
  quota_utile: "Quota dell'utile",
  conto_investitore: "Operazione per suo conto",
};

export const STATI_POSIZIONE = ["bozza", "attiva", "rimborsata", "chiusa"] as const;
export type StatoPosizione = (typeof STATI_POSIZIONE)[number];

export const NOMI_STATI_POSIZIONE: Record<StatoPosizione, string> = {
  bozza: "Bozza, da firmare",
  attiva: "Attiva",
  rimborsata: "Rimborsata",
  chiusa: "Chiusa",
};

export const TIPI_FLUSSO = ["versamento", "rimborso_capitale", "interessi", "distribuzione_utile", "compenso_gestione"] as const;
export type TipoFlusso = (typeof TIPI_FLUSSO)[number];

export const NOMI_TIPI_FLUSSO: Record<TipoFlusso, string> = {
  versamento: "Versamento",
  rimborso_capitale: "Rimborso del capitale",
  interessi: "Interessi",
  distribuzione_utile: "Distribuzione dell'utile",
  compenso_gestione: "Compenso di gestione",
};

/**
 * Da che parte va il denaro, visto da Ragoni Group: il versamento entra, rimborsi, interessi e
 * utile escono verso la persona; il compenso di gestione è trattenuto dalla sua quota
 * dell'utile (operazione per suo conto) e non è un incasso per lei.
 */
export const VERSO_FLUSSO: Record<TipoFlusso, "entrata" | "uscita" | "trattenuto"> = {
  versamento: "entrata",
  rimborso_capitale: "uscita",
  interessi: "uscita",
  distribuzione_utile: "uscita",
  compenso_gestione: "trattenuto",
};

export { PERIODICITA_INTERESSI };
export type { PeriodicitaInteressi };

export const NOMI_PERIODICITA: Record<PeriodicitaInteressi, string> = {
  scadenza: "Alla scadenza",
  trimestrale: "Ogni tre mesi",
  semestrale: "Ogni sei mesi",
  annuale: "Ogni anno",
};

export const VOCI_STIMA = ["interessi_da_ricevere", "utile", "rimborso", "rientro", "chiusura", "durata"] as const;
export type VoceStima = (typeof VOCI_STIMA)[number];

/** euro = importo; mese = 'AAAA-MM'; mesi = durata in mesi interi. */
export type TipoValoreStima = "euro" | "mese" | "mesi";

export interface DescrizioneVoce {
  etichetta: string;
  tipo: TipoValoreStima;
  /** Che cosa vuol dire, per chi scrive la stima. */
  aiuto: string;
}

export const DESCRIZIONE_VOCI: Record<VoceStima, DescrizioneVoce> = {
  interessi_da_ricevere: {
    etichetta: "Interessi ancora da ricevere",
    tipo: "euro",
    aiuto: "Gli interessi che la persona deve ancora ricevere, in euro.",
  },
  utile: {
    etichetta: "Utile alla persona",
    tipo: "euro",
    aiuto: "L'utile che riceverà in tutto, al netto del compenso di gestione. Nel peggiore può essere negativo.",
  },
  rimborso: {
    etichetta: "Capitale che rientra",
    tipo: "euro",
    aiuto: "Quanto capitale le torna, in euro.",
  },
  rientro: {
    etichetta: "Mese del rientro del capitale",
    tipo: "mese",
    aiuto: "Mese e anno, per esempio 06/2027. Nel peggiore il mese viene dopo.",
  },
  chiusura: {
    etichetta: "Chiusura dell'operazione",
    tipo: "mese",
    aiuto: "Mese e anno, per esempio 12/2027. Nel peggiore il mese viene dopo.",
  },
  durata: {
    etichetta: "Durata",
    tipo: "mesi",
    aiuto: "In mesi interi dall'inizio. Nel peggiore la durata è più lunga.",
  },
};

/** Le voci che servono per ogni formula, nell'ordine in cui si scrivono. */
export const VOCI_PER_FORMULA: Record<Formula, readonly VoceStima[]> = {
  prestito: ["interessi_da_ricevere", "rimborso", "rientro", "durata"],
  quota_utile: ["utile", "rimborso", "rientro", "chiusura", "durata"],
  conto_investitore: ["utile", "rimborso", "rientro", "chiusura", "durata"],
};

// ─── Tipi ───────────────────────────────────────────────────────────────────────────────────────

export interface Posizione {
  id: string;
  operazioneId: string;
  /** Codice e nome dell'operazione, identici ovunque («ML-031», «Comune - Via civico (zona)»). */
  operazioneCodice: string;
  operazioneNome: string;
  operazioneStato: string | null;
  contattoId: string;
  contattoNome: string;
  formula: Formula;
  capitale: number;
  /** Frazioni, come nel motore dei conti: 0,08 = 8%. */
  tassoAnnuo: number | null;
  quotaUtile: number | null;
  compensoPercentuale: number | null;
  compensoFisso: number | null;
  periodicitaInteressi: PeriodicitaInteressi | null;
  dataInizio: string | null;
  scadenza: string | null;
  stato: StatoPosizione;
  note: string | null;
  contrattoId: string | null;
  aggiornatoIl: string;
}

export interface Flusso {
  id: string;
  posizioneId: string;
  tipo: TipoFlusso;
  dataPrevista: string;
  importoPrevisto: number;
  /** Data e importo effettivi: ci sono tutti e due o nessuno dei due (vincolo del database). */
  dataEffettiva: string | null;
  importoEffettivo: number | null;
  note: string | null;
}

export interface Stima {
  id: string;
  posizioneId: string;
  voce: VoceStima;
  /** Il valore come sta nel database: «1500.00», «2027-06», «18». */
  peggiore: string;
  target: string;
  avvio: boolean;
  validaDal: string;
  nota: string | null;
  /** Chi l'ha scritta (solo per gli interni). */
  scrittaDa: string | null;
  creatoIl: string;
}

export type StimeInVigore = Partial<Record<VoceStima, Stima>>;

export interface Rendiconto {
  /** Versamenti fatti. */
  versato: number;
  /** Versamenti previsti e non ancora fatti. */
  daVersare: number;
  /** Capitale rimborsato. */
  restituito: number;
  interessi: number;
  /** Utile distribuito. */
  utile: number;
  /** Compenso di gestione trattenuto dalla sua quota (non è un incasso per la persona). */
  compensoTrattenuto: number;
  /** Quello che la persona ha ricevuto: capitale, interessi e utile. */
  ricevuto: number;
  /** Capitale ancora investito: versato meno rimborsato (mai sotto zero). */
  capitaleInCorso: number;
  /** Rimborsi, interessi e utile previsti e non ancora pagati. */
  daRicevere: number;
  /** Interessi previsti e non ancora pagati (per la ripartizione alla chiusura). */
  interessiDaPagare: number;
  /** Interessi e utile già ricevuti. */
  guadagnoRealizzato: number;
  /** Rimborsata, chiusa, oppure tutto rimborsato e niente più da ricevere. */
  conclusa: boolean;
  primoVersamento: string | null;
  ultimoIncasso: string | null;
  /** Mesi dal primo versamento all'ultimo incasso (solo se conclusa). */
  mesi: number | null;
  /** Rendimento realizzato, solo a posizione conclusa (dal motore dei conti). */
  rendimento: RendimentoPosizione | null;
  /** Prestito: il tasso annuo del contratto. */
  tassoContrattuale: number | null;
}

export interface Previsione {
  peggiore: { guadagno: number; rendimento: RendimentoPosizione } | null;
  target: { guadagno: number; rendimento: RendimentoPosizione } | null;
  /** Da dove viene: le stime scritte o il contratto (prestito senza stime). */
  fonte: "stime" | "contratto";
}

export interface PosizioneConConti {
  posizione: Posizione;
  flussi: Flusso[];
  stime: Stima[];
  stimeInVigore: StimeInVigore;
  stimeAvvio: StimeInVigore;
  rendiconto: Rendiconto;
  previsione: Previsione | null;
}

// ─── Date ───────────────────────────────────────────────────────────────────────────────────────

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Un id che arriva dall'indirizzo: se non ha la forma giusta non si chiede neanche al database. */
export function eUuid(valore: unknown): valore is string {
  return typeof valore === "string" && UUID.test(valore);
}

function giornoUtc(data: string): number {
  const parti = scomponiData(data);
  if (!parti) throw new RangeError(`Data non valida: ${data}`);
  return Date.UTC(parti.anno, parti.mese - 1, parti.giorno);
}

/** Giorni da `da` ad `a` (date 'AAAA-MM-GG'): positivo se `a` viene dopo. */
export function giorniTraDate(da: string, a: string): number {
  return Math.round((giornoUtc(a) - giornoUtc(da)) / 86_400_000);
}

/**
 * Mesi tra due date: i mesi interi di calendario più la frazione del mese in corso. Dal 15
 * gennaio al 15 luglio sono 6 mesi esatti, come conta il contratto (non 181 / 30 giorni).
 */
export function mesiTra(da: string, a: string): number {
  if (confrontaDate(a, da) < 0) return -mesiTra(a, da);
  const inizio = scomponiData(da);
  const fine = scomponiData(a);
  if (!inizio || !fine) throw new RangeError(`Date non valide: ${da}, ${a}`);
  let interi = (fine.anno - inizio.anno) * 12 + (fine.mese - inizio.mese);
  if (confrontaDate(aggiungiMesi(da, interi), a) > 0) interi -= 1;
  const base = aggiungiMesi(da, interi);
  const lunghezza = giorniTraDate(base, aggiungiMesi(da, interi + 1));
  return interi + (lunghezza > 0 ? giorniTraDate(base, a) / lunghezza : 0);
}

/** I mesi interi da inizio a fine, se la fine cade esattamente a mesi interi; altrimenti null. */
export function mesiInteriTra(inizio: string, fine: string): number | null {
  if (!eDataIso(inizio) || !eDataIso(fine)) return null;
  const mesi = Math.round(mesiTra(inizio, fine));
  return mesi > 0 && aggiungiMesi(inizio, mesi) === fine ? mesi : null;
}

// ─── Somme al centesimo ─────────────────────────────────────────────────────────────────────────

/** Somma in centesimi interi: i totali tornano esatti, come nel motore dei conti. */
function somma(valori: Iterable<number>): number {
  let centesimi = 0;
  for (const valore of valori) centesimi += inCentesimi(valore);
  return daCentesimi(centesimi);
}

const INCASSI: readonly TipoFlusso[] = ["rimborso_capitale", "interessi", "distribuzione_utile"];

function fatti(flussi: readonly Flusso[], tipi: readonly TipoFlusso[]): Flusso[] {
  return flussi.filter((f) => f.dataEffettiva !== null && f.importoEffettivo !== null && tipi.includes(f.tipo));
}

function daFare(flussi: readonly Flusso[], tipi: readonly TipoFlusso[]): Flusso[] {
  return flussi.filter((f) => f.dataEffettiva === null && tipi.includes(f.tipo));
}

// ─── Rendiconto, piano, previsione ─────────────────────────────────────────────────────────────

/**
 * Il rendiconto di una posizione dai suoi flussi registrati: versato, restituito, interessi,
 * utile, capitale ancora investito e, a posizione conclusa, il rendimento realizzato (motore
 * dei conti: rendimento semplice e annualizzato).
 */
export function rendicontoPosizione(
  posizione: Pick<Posizione, "stato" | "formula" | "tassoAnnuo">,
  flussi: readonly Flusso[],
): Rendiconto {
  const effettivo = (tipi: readonly TipoFlusso[]) => somma(fatti(flussi, tipi).map((f) => f.importoEffettivo ?? 0));
  const previsto = (tipi: readonly TipoFlusso[]) => somma(daFare(flussi, tipi).map((f) => f.importoPrevisto));

  const versato = effettivo(["versamento"]);
  const restituito = effettivo(["rimborso_capitale"]);
  const interessi = effettivo(["interessi"]);
  const utile = effettivo(["distribuzione_utile"]);
  const ricevuto = somma([restituito, interessi, utile]);
  const daRicevere = previsto(INCASSI);
  const capitaleInCorso = Math.max(0, somma([versato, -restituito]));

  const versamenti = fatti(flussi, ["versamento"]).map((f) => f.dataEffettiva as string).sort();
  const incassi = fatti(flussi, INCASSI).map((f) => f.dataEffettiva as string).sort();
  const primoVersamento = versamenti[0] ?? null;
  const ultimoIncasso = incassi[incassi.length - 1] ?? null;

  const conclusa =
    posizione.stato === "rimborsata" || posizione.stato === "chiusa" || (versato > 0 && capitaleInCorso === 0 && daRicevere === 0);
  const mesi =
    conclusa && primoVersamento && ultimoIncasso && confrontaDate(ultimoIncasso, primoVersamento) > 0
      ? mesiTra(primoVersamento, ultimoIncasso)
      : null;

  return {
    versato,
    daVersare: previsto(["versamento"]),
    restituito,
    interessi,
    utile,
    compensoTrattenuto: effettivo(["compenso_gestione"]),
    ricevuto,
    capitaleInCorso,
    daRicevere,
    interessiDaPagare: previsto(["interessi"]),
    guadagnoRealizzato: somma([interessi, utile]),
    conclusa,
    primoVersamento,
    ultimoIncasso,
    mesi,
    rendimento: conclusa && versato > 0 ? rendimentoDaImporti(versato, ricevuto, mesi) : null,
    tassoContrattuale: posizione.formula === "prestito" ? posizione.tassoAnnuo : null,
  };
}

export interface PianoPosizione {
  piano: PianoPrestito | null;
  /** Durata in mesi interi (per il prestito: da inizio a scadenza). */
  mesi: number | null;
  /** Perché il piano non c'è, detto a chi deve completare i dati. */
  motivo: string | null;
}

/** Il piano di un prestito (motore dei conti), con il motivo se mancano dati. */
export function pianoDellaPosizione(
  posizione: Pick<Posizione, "formula" | "capitale" | "tassoAnnuo" | "dataInizio" | "scadenza" | "periodicitaInteressi">,
): PianoPosizione {
  if (posizione.formula !== "prestito") return { piano: null, mesi: null, motivo: null };
  if (posizione.tassoAnnuo === null) return { piano: null, mesi: null, motivo: "Manca il tasso annuo del contratto." };
  if (!posizione.dataInizio || !posizione.scadenza) {
    return { piano: null, mesi: null, motivo: "Mancano la data di inizio o la durata: il piano parte da lì." };
  }
  const mesi = mesiInteriTra(posizione.dataInizio, posizione.scadenza);
  if (mesi === null) {
    return { piano: null, mesi: null, motivo: "La scadenza non cade a mesi interi dalla data di inizio: correggi la durata." };
  }
  if (!posizione.periodicitaInteressi) {
    return { piano: null, mesi, motivo: "Manca quando si pagano gli interessi (alla scadenza o periodici)." };
  }
  const piano = pianoPrestito({
    capitale: posizione.capitale,
    tassoAnnuo: posizione.tassoAnnuo,
    dataInizio: posizione.dataInizio,
    mesi,
    interessi: posizione.periodicitaInteressi,
  });
  const errore = piano.controlli.find((c) => c.livello === "errore");
  return { piano: errore ? null : piano, mesi, motivo: errore ? errore.messaggio : null };
}

export interface NuovoFlusso {
  tipo: TipoFlusso;
  dataPrevista: string;
  importoPrevisto: number;
  note?: string | null;
}

/** I flussi di un prestito dal suo piano: il versamento all'inizio, gli interessi, il capitale alla scadenza. */
export function flussiDalPiano(
  posizione: Pick<Posizione, "capitale" | "dataInizio">,
  piano: PianoPrestito,
  conVersamento: boolean,
): NuovoFlusso[] {
  const flussi: NuovoFlusso[] = [];
  if (conVersamento && posizione.dataInizio) {
    flussi.push({ tipo: "versamento", dataPrevista: posizione.dataInizio, importoPrevisto: posizione.capitale });
  }
  for (const riga of piano.righe) {
    if (riga.quotaInteressi > 0) {
      flussi.push({ tipo: "interessi", dataPrevista: riga.data, importoPrevisto: riga.quotaInteressi, note: `Rata ${riga.numero} del piano` });
    }
    if (riga.quotaCapitale > 0) {
      flussi.push({ tipo: "rimborso_capitale", dataPrevista: riga.data, importoPrevisto: riga.quotaCapitale });
    }
  }
  return flussi;
}

export type StatoFlusso = "fatto" | "scaduto" | "in_scadenza" | "previsto";

/** Fatto (data effettiva), scaduto (data prevista passata), in scadenza (entro il preavviso), previsto. */
export function statoFlusso(flusso: Pick<Flusso, "dataEffettiva" | "dataPrevista">, oggi: string, preavviso = 7): StatoFlusso {
  if (flusso.dataEffettiva) return "fatto";
  const giorni = giorniTraDate(oggi, flusso.dataPrevista);
  if (giorni < 0) return "scaduto";
  return giorni <= preavviso ? "in_scadenza" : "previsto";
}

/** Come si legge lo stato di un flusso, secondo il verso del denaro. */
export function nomeStatoFlusso(tipo: TipoFlusso, stato: StatoFlusso): string {
  const verso = VERSO_FLUSSO[tipo];
  if (stato === "fatto") return verso === "entrata" ? "Ricevuto" : verso === "uscita" ? "Pagato" : "Trattenuto";
  if (stato === "scaduto") return verso === "entrata" ? "Non ancora arrivato" : "Da pagare, scaduto";
  return verso === "entrata" ? "Da ricevere" : verso === "uscita" ? "Da pagare" : "Da trattenere";
}

// ─── Stime ──────────────────────────────────────────────────────────────────────────────────────

const MESE_ISO = /^(\d{4})-(\d{2})$/;
const MESE_ITALIANO = /^(\d{1,2})\s*[/.\-\s]\s*(\d{4})$/;

export type EsitoValore = { ok: true; valore: string } | { ok: false; messaggio: string };

/**
 * Il valore di una stima come lo scrive una persona («1.500», «06/2027», «18») nella forma del
 * database («1500.00», «2027-06», «18»), oppure che cosa non va.
 */
export function leggiValoreStima(voce: VoceStima, testo: string): EsitoValore {
  const pulito = testo.trim();
  if (!pulito) return { ok: false, messaggio: "Scrivi il valore." };
  const tipo = DESCRIZIONE_VOCI[voce].tipo;
  if (tipo === "euro") {
    const numero = leggiNumero(pulito);
    if (numero === null || !Number.isFinite(numero)) return { ok: false, messaggio: "Scrivi un importo in euro, per esempio 12.500." };
    if (numero < 0 && voce !== "utile") return { ok: false, messaggio: "L'importo non può essere negativo." };
    if (Math.abs(numero) >= 1e12) return { ok: false, messaggio: "Importo troppo grande." };
    return { ok: true, valore: daCentesimi(inCentesimi(numero)).toFixed(2) };
  }
  if (tipo === "mese") {
    const iso = MESE_ISO.exec(pulito);
    const italiano = MESE_ITALIANO.exec(pulito);
    const anno = Number(iso ? iso[1] : italiano?.[2]);
    const mese = Number(iso ? iso[2] : italiano?.[1]);
    if (!(iso || italiano) || !Number.isInteger(mese) || mese < 1 || mese > 12 || anno < 2000 || anno > 2100) {
      return { ok: false, messaggio: "Scrivi mese e anno, per esempio 06/2027." };
    }
    return { ok: true, valore: `${anno}-${String(mese).padStart(2, "0")}` };
  }
  const mesi = leggiNumero(pulito);
  if (mesi === null || !Number.isInteger(mesi) || mesi < 1 || mesi > 600) {
    return { ok: false, messaggio: "Scrivi i mesi, un numero intero da 1 a 600." };
  }
  return { ok: true, valore: String(mesi) };
}

/** Il valore di una stima nel suo tipo: numero per euro e mesi, 'AAAA-MM' per i mesi di calendario. */
export function valoreStima(voce: VoceStima, valore: string): number | string {
  return DESCRIZIONE_VOCI[voce].tipo === "mese" ? valore : Number(valore);
}

/** Il valore di una stima come si scrive nel modulo («1.500,00», «06/2027», «18»), per riproporla. */
export function testoValoreStima(voce: VoceStima, valore: string): string {
  const tipo = DESCRIZIONE_VOCI[voce].tipo;
  if (tipo === "mese") {
    const trovato = MESE_ISO.exec(valore);
    return trovato ? `${trovato[2]}/${trovato[1]}` : valore;
  }
  if (tipo === "mesi") return valore;
  const numero = Number(valore);
  return Number.isFinite(numero) ? formatoNumero(numero, { decimali: 2, minimiDecimali: Number.isInteger(numero) ? 0 : 2 }) : valore;
}

/**
 * Peggiore e target nell'ordine giusto (la stessa regola del vincolo del database): negli
 * importi il peggiore non supera il target; nei mesi di calendario e nella durata il peggiore
 * non viene prima, non è più corto. null se va bene.
 */
export function controllaOrdineStima(voce: VoceStima, peggiore: string, target: string): string | null {
  const tipo = DESCRIZIONE_VOCI[voce].tipo;
  if (tipo === "euro") {
    return Number(peggiore) <= Number(target) ? null : "Il valore peggiore non può essere più alto del target.";
  }
  if (tipo === "mese") {
    return peggiore >= target ? null : "Nello scenario peggiore il mese non può venire prima del target.";
  }
  return Number(peggiore) >= Number(target) ? null : "Nello scenario peggiore la durata non può essere più corta del target.";
}

function ultimaPerVoce(stime: readonly Stima[]): StimeInVigore {
  const ordinate = [...stime].sort((a, b) => (a.creatoIl === b.creatoIl ? a.id.localeCompare(b.id) : a.creatoIl < b.creatoIl ? -1 : 1));
  const esito: StimeInVigore = {};
  for (const stima of ordinate) esito[stima.voce] = stima;
  return esito;
}

/** Le stime in vigore: per ogni voce l'ultima scritta (all'avvio o aggiornata). */
export function stimeInVigore(stime: readonly Stima[]): StimeInVigore {
  return ultimaPerVoce(stime);
}

/** La stima all'avvio: per ogni voce l'ultima scritta prima della firma. */
export function stimeAllAvvio(stime: readonly Stima[]): StimeInVigore {
  return ultimaPerVoce(stime.filter((s) => s.avvio));
}

/**
 * Il risultato previsto (interessi ancora da ricevere più utile), nei due scenari: è la riga
 * della panoramica dell'area. Null se non c'è nessuna delle due voci.
 */
export function risultatoPrevisto(stime: StimeInVigore): { peggiore: number; target: number } | null {
  const voci = [stime.interessi_da_ricevere, stime.utile].filter((s): s is Stima => s !== undefined);
  if (voci.length === 0) return null;
  return { peggiore: somma(voci.map((s) => Number(s.peggiore))), target: somma(voci.map((s) => Number(s.target))) };
}

/**
 * Il rendimento previsto di UNA posizione nei due scenari (motore dei conti):
 * - prestito: interessi già ricevuti più quelli ancora da ricevere della stima; senza stime,
 *   quelli del contratto (rendimentoPosizione);
 * - quota dell'utile e per suo conto: l'utile della stima.
 * La durata è quella della stima; per un prestito senza stima, quella del contratto.
 */
export function previsionePosizione(posizione: Posizione, rendiconto: Rendiconto, stime: StimeInVigore): Previsione | null {
  const base = rendiconto.versato > 0 ? rendiconto.versato : posizione.capitale;
  const durataContratto =
    posizione.dataInizio && posizione.scadenza ? mesiInteriTra(posizione.dataInizio, posizione.scadenza) : null;
  const durata = (scenario: "peggiore" | "target"): number | null =>
    stime.durata ? Number(stime.durata[scenario]) : durataContratto;

  if (posizione.formula === "prestito") {
    const stimaInteressi = stime.interessi_da_ricevere;
    if (!stimaInteressi) {
      if (posizione.tassoAnnuo === null || durataContratto === null) return null;
      const rendimento = rendimentoPosizione({
        formula: "prestito_fisso",
        capitale: posizione.capitale,
        tassoAnnuo: posizione.tassoAnnuo,
        mesi: durataContratto,
      });
      // Dati fuori misura: il motore lo dice nei controlli e non dà numeri.
      if (rendimento.guadagno === null) return null;
      const scenario = { guadagno: rendimento.guadagno, rendimento };
      return { peggiore: scenario, target: scenario, fonte: "contratto" };
    }
    const scenario = (s: "peggiore" | "target") => {
      const guadagno = somma([rendiconto.interessi, Number(stimaInteressi[s])]);
      return { guadagno, rendimento: rendimentoDaImporti(base, base + guadagno, durata(s)) };
    };
    return { peggiore: scenario("peggiore"), target: scenario("target"), fonte: "stime" };
  }

  const stimaUtile = stime.utile;
  if (!stimaUtile) return null;
  const scenario = (s: "peggiore" | "target") => {
    const guadagno = Number(stimaUtile[s]);
    return { guadagno, rendimento: rendimentoDaImporti(base, base + guadagno, durata(s)) };
  };
  return { peggiore: scenario("peggiore"), target: scenario("target"), fonte: "stime" };
}

// ─── Ripartizione alla chiusura (simulazione) ─────────────────────────────────────────────────

/** Chi riceve il compenso di gestione delle operazioni per conto: la società, non un partecipante. */
export const BENEFICIARIO_COMPENSO = "Ragoni Group";

/**
 * I partecipanti di UNA operazione per il motore della ripartizione, dalle posizioni firmate:
 * - capitale = versato meno già rimborsato;
 * - prestito: gli interessi ancora da pagare si passano come mesi di interesse sul capitale in
 *   corso (interessi da pagare × 12 / (capitale × tasso)), così il motore restituisce
 *   esattamente quelli, senza contare due volte le rate già pagate. Senza rate nel calendario
 *   si usano gli interessi del piano meno quelli già ricevuti;
 * - quota dell'utile: la quota del contratto; per suo conto: la quota (di norma tutta) e il
 *   compenso di gestione a favore della società.
 */
export function partecipantiRipartizione(posizioni: readonly PosizioneConConti[]): PartecipanteRipartizione[] {
  return posizioni
    .filter(({ posizione }) => posizione.stato !== "bozza")
    .map(({ posizione: p, rendiconto: r, flussi }) => {
      const capitaleVersato = Math.max(0, somma([r.versato, -r.restituito]));
      const comune = { id: p.id, nome: `${p.contattoNome} · ${NOMI_FORMULE[p.formula]}`, capitaleVersato };
      if (p.formula === "prestito") {
        const conRate = flussi.some((f) => f.tipo === "interessi");
        const piano = pianoDellaPosizione(p).piano;
        const daPagare = conRate ? r.interessiDaPagare : piano ? Math.max(0, somma([piano.totaleInteressi, -r.interessi])) : null;
        const tasso = p.tassoAnnuo ?? 0;
        const mesi = daPagare === null ? null : capitaleVersato > 0 && tasso > 0 ? (daPagare * 12) / (capitaleVersato * tasso) : 0;
        return { ...comune, formula: "prestito_fisso" as const, tassoAnnuo: p.tassoAnnuo, mesi };
      }
      if (p.formula === "quota_utile") return { ...comune, formula: "quota_utile" as const, quota: p.quotaUtile };
      const compenso =
        p.compensoPercentuale !== null
          ? { tipo: "percentuale" as const, valore: p.compensoPercentuale, beneficiario: BENEFICIARIO_COMPENSO }
          : p.compensoFisso !== null
            ? { tipo: "importo" as const, valore: p.compensoFisso, beneficiario: BENEFICIARIO_COMPENSO }
            : null;
      return { ...comune, formula: "conto_investitore" as const, quota: p.quotaUtile, compensoGestione: compenso };
    });
}

/** La ripartizione di UNA operazione con la cassa finale indicata: è una stima, la decide il motore. */
export function simulaRipartizione(posizioni: readonly PosizioneConConti[], cassaFinale: number): RisultatoRipartizione {
  return ripartisciOperazione({ cassaFinale, partecipanti: partecipantiRipartizione(posizioni) });
}

// ─── Totali di una persona (somma delle sue posizioni) ────────────────────────────────────────

export interface TotaliPersona {
  versato: number;
  restituito: number;
  interessi: number;
  utile: number;
  ricevuto: number;
  capitaleInCorso: number;
  daRicevere: number;
  /** Somma, sulle posizioni aperte, di interessi ancora da ricevere e utile (stime). */
  risultatoPrevisto: { peggiore: number; target: number } | null;
  aperte: number;
  concluse: number;
}

/** I totali di una persona: la somma delle sue posizioni, una per una. Nessuna percentuale. */
export function totaliPersona(posizioni: readonly PosizioneConConti[]): TotaliPersona {
  const firmate = posizioni.filter((p) => p.posizione.stato !== "bozza");
  const aperte = firmate.filter((p) => !p.rendiconto.conclusa);
  const previsti = aperte.map((p) => risultatoPrevisto(p.stimeInVigore)).filter((r): r is { peggiore: number; target: number } => r !== null);
  const campo = (chiave: keyof Pick<Rendiconto, "versato" | "restituito" | "interessi" | "utile" | "ricevuto" | "capitaleInCorso" | "daRicevere">) =>
    somma(firmate.map((p) => p.rendiconto[chiave]));
  return {
    versato: campo("versato"),
    restituito: campo("restituito"),
    interessi: campo("interessi"),
    utile: campo("utile"),
    ricevuto: campo("ricevuto"),
    capitaleInCorso: campo("capitaleInCorso"),
    daRicevere: campo("daRicevere"),
    risultatoPrevisto:
      previsti.length > 0 ? { peggiore: somma(previsti.map((r) => r.peggiore)), target: somma(previsti.map((r) => r.target)) } : null,
    aperte: aperte.length,
    concluse: firmate.length - aperte.length,
  };
}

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
  p.periodicita_interessi, p.data_inizio::text as data_inizio, p.scadenza::text as scadenza, p.stato, p.note,
  p.contratto_id, p.aggiornato_il::text as aggiornato_il`);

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
      select ${COLONNE_POSIZIONE}, o.codice as operazione_codice, o.nome as operazione_nome,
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
    select ${COLONNE_POSIZIONE}, a.codice as operazione_codice, a.nome as operazione_nome,
      a.stato as operazione_stato, null::text as contatto_nome
    from public.posizioni p
    join public.area_mie_operazioni() a on a.operazione_id = p.operazione_id
    where ${dove}
    order by a.codice, p.creato_il, p.id
  `);
  return righe.map((r) => posizioneDa(r, utente.nome));
}

async function leggiFlussi(tx: Transazione, posizioni: readonly string[]): Promise<Flusso[]> {
  if (posizioni.length === 0) return [];
  const righe = await tx.righe<RigaFlussoDb>(sql`
    select f.id, f.posizione_id, f.tipo, f.data_prevista::text as data_prevista,
      f.importo_previsto::float8 as importo_previsto, f.data_effettiva::text as data_effettiva,
      f.importo_effettivo::float8 as importo_effettivo, f.note
    from public.flussi f
    where f.posizione_id = any(${[...posizioni]}::uuid[])
    order by coalesce(f.data_effettiva, f.data_prevista), f.data_prevista, f.id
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
  const [flussi, stime] = [await leggiFlussi(tx, ids), await leggiStime(tx, utente, ids)];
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
  /** Posizioni firmate e in bozza. */
  posizioni: number;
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

/** I flussi di tutte le posizioni firmate, per data: il calendario dei pagamenti (solo interni). */
export async function calendario(utente: Utente, filtri: FiltriCalendario = {}): Promise<{ righe: RigaCalendario[]; totale: number }> {
  const perPagina = Math.min(Math.max(filtri.perPagina ?? 100, 1), 300);
  const pagina = Math.max(filtri.pagina ?? 1, 1);
  const stato = filtri.stato ?? "da_fare";
  const condizioni: Frammento[] = [sql`p.stato <> 'bozza'`];
  if (stato === "da_fare") condizioni.push(sql`f.data_effettiva is null`);
  if (stato === "fatti") condizioni.push(sql`f.data_effettiva is not null`);
  if (filtri.tipo) condizioni.push(sql`f.tipo = ${filtri.tipo}`);
  if (filtri.contattoId && eUuid(filtri.contattoId)) condizioni.push(sql`p.contatto_id = ${filtri.contattoId}`);
  if (filtri.operazioneId && eUuid(filtri.operazioneId)) condizioni.push(sql`p.operazione_id = ${filtri.operazioneId}`);
  if (filtri.dal && eDataIso(filtri.dal)) condizioni.push(sql`coalesce(f.data_effettiva, f.data_prevista) >= ${filtri.dal}::date`);
  if (filtri.al && eDataIso(filtri.al)) condizioni.push(sql`coalesce(f.data_effettiva, f.data_prevista) <= ${filtri.al}::date`);

  const righe = await comeUtente(utente, (tx) =>
    tx.righe<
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
        f.importo_effettivo::float8 as importo_effettivo, f.note,
        coalesce(f.data_effettiva, f.data_prevista)::text as data,
        p.formula, p.contatto_id, k.nome as contatto_nome, p.operazione_id,
        o.codice as operazione_codice, o.nome as operazione_nome,
        count(*) over ()::int as totale
      from public.flussi f
      join public.posizioni p on p.id = f.posizione_id
      join public.contatti k on k.id = p.contatto_id
      join public.operazioni o on o.id = p.operazione_id
      where ${sql.unisci(condizioni, " and ")}
      order by coalesce(f.data_effettiva, f.data_prevista) ${sql.direzione(stato === "fatti" ? "desc" : "asc")}, o.codice, k.nome, f.id
      limit ${perPagina} offset ${(pagina - 1) * perPagina}
    `),
  );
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
  };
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
  if (!eUuid(operazioneId)) return null;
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
  if (!eUuid(contattoId) || !eUuid(operazioneId)) return [];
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

/** Una posizione nuova, in bozza: l'investitore la vede solo dopo la firma. Restituisce l'id. */
export async function creaPosizione(utente: Utente, dati: DatiPosizione): Promise<string> {
  const campi = campiPosizione(dati);
  try {
    const riga = await comeUtente(utente, (tx) =>
      tx.una<{ id: string }>(sql`
        insert into public.posizioni (operazione_id, contatto_id, formula, capitale, tasso_annuo, periodicita_interessi,
          quota_utile, compenso_percentuale, compenso_fisso, data_inizio, scadenza, note, contratto_id, stato)
        values (${dati.operazioneId}, ${dati.contattoId}, ${dati.formula}, ${dati.capitale}, ${campi.tasso_annuo},
          ${campi.periodicita_interessi}, ${campi.quota_utile}, ${campi.compenso_percentuale}, ${campi.compenso_fisso},
          ${dati.dataInizio}, ${campi.scadenza}, ${dati.note}, ${dati.contrattoId}, 'bozza')
        returning id
      `),
    );
    if (!riga) throw new ErroreDati("permesso");
    return riga.id;
  } catch (errore) {
    rilanciaDoppione(errore);
  }
}

/** Modifica i dati di una posizione (persona e operazione restano quelle). */
export async function modificaPosizione(utente: Utente, posizioneId: string, dati: Omit<DatiPosizione, "operazioneId" | "contattoId">): Promise<void> {
  if (!eUuid(posizioneId)) throw new ErroreDati("non_trovato");
  const campi = campiPosizione({ ...dati, operazioneId: "", contattoId: "" });
  try {
    const toccate = await comeUtente(utente, (tx) =>
      tx.esegui(sql`
        update public.posizioni set formula = ${dati.formula}, capitale = ${dati.capitale}, tasso_annuo = ${campi.tasso_annuo},
          periodicita_interessi = ${campi.periodicita_interessi}, quota_utile = ${campi.quota_utile},
          compenso_percentuale = ${campi.compenso_percentuale}, compenso_fisso = ${campi.compenso_fisso},
          data_inizio = ${dati.dataInizio}, scadenza = ${campi.scadenza}, note = ${dati.note}, contratto_id = ${dati.contrattoId}
        where id = ${posizioneId}
      `),
    );
    if (toccate === 0) throw new ErroreDati("non_trovato", "Posizione non trovata.");
  } catch (errore) {
    rilanciaDoppione(errore);
  }
}

export interface NuovaStima {
  voce: VoceStima;
  /** Nella forma del database (leggiValoreStima). */
  peggiore: string;
  target: string;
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

/**
 * La firma: in una sola transazione si scrive la stima all'avvio (finché la posizione è in
 * bozza) e la posizione diventa attiva, con la data di inizio se mancava. Da qui l'investitore
 * la vede e la stima all'avvio non cambia più (trigger del database).
 */
export async function firmaPosizione(
  utente: Utente,
  posizioneId: string,
  dati: { dataFirma: string; stime: readonly NuovaStima[]; nota: string | null },
): Promise<void> {
  if (!eUuid(posizioneId)) throw new ErroreDati("non_trovato");
  await comeUtente(utente, async (tx) => {
    const stato = await tx.una<{ stato: StatoPosizione }>(sql`select p.stato from public.posizioni p where p.id = ${posizioneId}`);
    if (!stato) throw new ErroreDati("non_trovato", "Posizione non trovata.");
    if (stato.stato !== "bozza") throw new ErroreDati("regola", "La posizione è già firmata.");
    await scriviStime(tx, posizioneId, dati.stime, { avvio: true, validaDal: dati.dataFirma, nota: dati.nota });
    const toccate = await tx.esegui(sql`
      update public.posizioni set stato = 'attiva', data_inizio = coalesce(data_inizio, ${dati.dataFirma}::date)
      where id = ${posizioneId} and stato = 'bozza'
    `);
    if (toccate === 0) throw new ErroreDati("regola", "La posizione è già firmata.");
  });
}

/** Le stime aggiornate (a ogni rendiconto): una riga nuova per voce, quelle di prima restano nello storico. */
export async function aggiornaStime(
  utente: Utente,
  posizioneId: string,
  dati: { validaDal: string; stime: readonly NuovaStima[]; nota: string | null },
): Promise<void> {
  if (!eUuid(posizioneId)) throw new ErroreDati("non_trovato");
  if (dati.stime.length === 0) throw new ErroreDati("regola", "Scrivi almeno una stima, con il valore peggiore e il target.");
  await comeUtente(utente, async (tx) => {
    const stato = await tx.una<{ stato: StatoPosizione }>(sql`select p.stato from public.posizioni p where p.id = ${posizioneId}`);
    if (!stato) throw new ErroreDati("non_trovato", "Posizione non trovata.");
    await scriviStime(tx, posizioneId, dati.stime, { avvio: false, validaDal: dati.validaDal, nota: dati.nota });
  });
}

/** Rimborsata, chiusa o di nuovo attiva. In bozza non si torna (trigger del database). */
export async function cambiaStatoPosizione(utente: Utente, posizioneId: string, stato: Exclude<StatoPosizione, "bozza">): Promise<void> {
  if (!eUuid(posizioneId)) throw new ErroreDati("non_trovato");
  const toccate = await comeUtente(utente, (tx) =>
    tx.esegui(sql`update public.posizioni set stato = ${stato} where id = ${posizioneId} and stato <> 'bozza'`),
  );
  if (toccate === 0) throw new ErroreDati("regola", "Prima si firma la posizione: una bozza non si rimborsa né si chiude.");
}

/** Cancella una posizione in bozza (con i suoi flussi e le sue stime). Una firmata non si cancella. */
export async function eliminaPosizione(utente: Utente, posizioneId: string): Promise<void> {
  if (!eUuid(posizioneId)) throw new ErroreDati("non_trovato");
  const toccate = await comeUtente(utente, (tx) =>
    tx.esegui(sql`delete from public.posizioni where id = ${posizioneId} and stato = 'bozza'`),
  );
  if (toccate === 0) throw new ErroreDati("regola", "Si cancella solo una posizione in bozza. Una firmata, quando finisce, si segna chiusa.");
}

/** Un flusso nuovo nel calendario della posizione. */
export async function aggiungiFlusso(utente: Utente, posizioneId: string, flusso: NuovoFlusso): Promise<string> {
  if (!eUuid(posizioneId)) throw new ErroreDati("non_trovato");
  const riga = await comeUtente(utente, (tx) =>
    tx.una<{ id: string }>(sql`
      insert into public.flussi (posizione_id, tipo, data_prevista, importo_previsto, note)
      values (${posizioneId}, ${flusso.tipo}, ${flusso.dataPrevista}, ${flusso.importoPrevisto}, ${flusso.note ?? null})
      returning id
    `),
  );
  if (!riga) throw new ErroreDati("permesso");
  return riga.id;
}

/** Segna un flusso come fatto (pagato, ricevuto o trattenuto) con data e importo veri. */
export async function segnaFlussoFatto(utente: Utente, flussoId: string, fatto: { data: string; importo: number }): Promise<void> {
  if (!eUuid(flussoId)) throw new ErroreDati("non_trovato");
  const toccate = await comeUtente(utente, (tx) =>
    tx.esegui(sql`update public.flussi set data_effettiva = ${fatto.data}, importo_effettivo = ${fatto.importo} where id = ${flussoId}`),
  );
  if (toccate === 0) throw new ErroreDati("non_trovato", "Flusso non trovato.");
}

/** Toglie data e importo effettivi: il flusso torna da fare. */
export async function annullaFlussoFatto(utente: Utente, flussoId: string): Promise<void> {
  if (!eUuid(flussoId)) throw new ErroreDati("non_trovato");
  const toccate = await comeUtente(utente, (tx) =>
    tx.esegui(sql`update public.flussi set data_effettiva = null, importo_effettivo = null where id = ${flussoId}`),
  );
  if (toccate === 0) throw new ErroreDati("non_trovato", "Flusso non trovato.");
}

/** Cancella un flusso ancora da fare. Uno fatto si annulla prima, così resta chiaro che cosa è successo. */
export async function eliminaFlusso(utente: Utente, flussoId: string): Promise<void> {
  if (!eUuid(flussoId)) throw new ErroreDati("non_trovato");
  const toccate = await comeUtente(utente, (tx) =>
    tx.esegui(sql`delete from public.flussi where id = ${flussoId} and data_effettiva is null`),
  );
  if (toccate === 0) throw new ErroreDati("regola", "Si cancella solo un flusso ancora da fare: se è già fatto, prima annullalo.");
}

/** La posizione di un flusso (per tornare alla sua scheda dopo un'azione). */
export async function posizioneDelFlusso(utente: Utente, flussoId: string): Promise<string | null> {
  if (!eUuid(flussoId)) return null;
  const riga = await comeUtente(utente, (tx) => tx.una<{ posizione_id: string }>(sql`select f.posizione_id from public.flussi f where f.id = ${flussoId}`));
  return riga?.posizione_id ?? null;
}

/**
 * I flussi di un prestito dal suo piano (motore dei conti): solo se nel calendario non ci sono
 * ancora interessi né rimborsi, così niente doppioni. Il versamento si aggiunge se manca.
 * Restituisce quanti flussi ha scritto.
 */
export async function generaFlussiDalPiano(utente: Utente, posizioneId: string): Promise<number> {
  if (!eUuid(posizioneId)) throw new ErroreDati("non_trovato");
  return comeUtente(utente, async (tx) => {
    const [posizione] = await leggiPosizioni(tx, utente, sql`p.id = ${posizioneId}`);
    if (!posizione) throw new ErroreDati("non_trovato", "Posizione non trovata.");
    if (posizione.formula !== "prestito") throw new ErroreDati("regola", "Il piano c'è solo per i prestiti.");
    const { piano, motivo } = pianoDellaPosizione(posizione);
    if (!piano) throw new ErroreDati("regola", motivo ?? "Il piano non si può calcolare.");
    const esistenti = await leggiFlussi(tx, [posizione.id]);
    if (esistenti.some((f) => f.tipo === "interessi" || f.tipo === "rimborso_capitale")) {
      throw new ErroreDati("regola", "Nel calendario ci sono già interessi o rimborsi: modifica quelli.");
    }
    const nuovi = flussiDalPiano(posizione, piano, !esistenti.some((f) => f.tipo === "versamento"));
    for (const flusso of nuovi) {
      await tx.esegui(sql`
        insert into public.flussi (posizione_id, tipo, data_prevista, importo_previsto, note)
        values (${posizione.id}, ${flusso.tipo}, ${flusso.dataPrevista}, ${flusso.importoPrevisto}, ${flusso.note ?? null})
      `);
    }
    return nuovi.length;
  });
}
