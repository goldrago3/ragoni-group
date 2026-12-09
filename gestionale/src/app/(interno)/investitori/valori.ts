// Soci e investitori: nomi, valori ammessi, tipi e conti puri del modulo. Stanno qui, e non nel
// file del server, perché li usano anche i moduli del browser e le prove di unità (valori.test.ts);
// src/server/moduli/investitori.ts li rilegge e aggiunge la lettura e la scrittura.
//
// Regole che valgono in tutto il file:
// - mai un paniere: ogni posizione è il capitale di una persona in una sola operazione. I totali
//   di una persona sono la somma delle sue posizioni, mostrate una per una, e nessun rendimento
//   percentuale si calcola su più posizioni insieme (specifica dell'area, §1);
// - le cifre vengono dai flussi registrati (data e importo effettivi), mai da campi scritti a
//   mano; quello che è solo previsto si dice previsto;
// - piano del prestito, rendimenti e ripartizione sono del motore dei conti (@/conti): qui si
//   preparano i dati e si leggono i risultati, le formule non si riscrivono.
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
import { formatoEuro, formatoNumero, formatoPercentuale, leggiNumero } from "@/lib/formato";
import { destinazioneSicura } from "@/server/ruoli";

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

/** Uno scenario della previsione: guadagno e rendimento (motore dei conti) sulla sua durata. */
export interface ScenarioPrevisione {
  guadagno: number;
  rendimento: RendimentoPosizione;
  /** La durata dello scenario in mesi (della stima o del contratto); null se non si sa. */
  mesi: number | null;
}

export interface Previsione {
  peggiore: ScenarioPrevisione | null;
  target: ScenarioPrevisione | null;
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
      const scenario = { guadagno: rendimento.guadagno, rendimento, mesi: durataContratto };
      return { peggiore: scenario, target: scenario, fonte: "contratto" };
    }
    const scenario = (s: "peggiore" | "target"): ScenarioPrevisione => {
      const guadagno = somma([rendiconto.interessi, Number(stimaInteressi[s])]);
      const mesi = durata(s);
      return { guadagno, rendimento: rendimentoDaImporti(base, base + guadagno, mesi), mesi };
    };
    return { peggiore: scenario("peggiore"), target: scenario("target"), fonte: "stime" };
  }

  const stimaUtile = stime.utile;
  if (!stimaUtile) return null;
  const scenario = (s: "peggiore" | "target"): ScenarioPrevisione => {
    const guadagno = Number(stimaUtile[s]);
    const mesi = durata(s);
    return { guadagno, rendimento: rendimentoDaImporti(base, base + guadagno, mesi), mesi };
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

// ─── Per le pagine, i moduli e le prove ───────────────────────────────────────────────────────

/** Una stima da scrivere: la voce e i due valori, nella forma del database (leggiValoreStima). */
export interface NuovaStima {
  voce: VoceStima;
  peggiore: string;
  target: string;
}

/** I tipi di flusso che hanno senso per ogni formula: interessi solo nei prestiti, utile e compenso nelle quote. */
export const TIPI_PER_FORMULA: Record<Formula, readonly TipoFlusso[]> = {
  prestito: ["versamento", "rimborso_capitale", "interessi"],
  quota_utile: ["versamento", "rimborso_capitale", "distribuzione_utile"],
  conto_investitore: ["versamento", "rimborso_capitale", "distribuzione_utile", "compenso_gestione"],
};

/** Che cosa non va in un tipo di flusso per la formula della posizione; null se va bene. */
export function controllaTipoFlusso(formula: Formula, tipo: TipoFlusso): string | null {
  if (TIPI_PER_FORMULA[formula].includes(tipo)) return null;
  return `${NOMI_TIPI_FLUSSO[tipo]}: non previsto per «${NOMI_FORMULE[formula]}».`;
}

/** La parola che segna fatto un flusso, secondo il verso del denaro: «Pagato», «Ricevuto», «Trattenuto». */
export function comandoFatto(tipo: TipoFlusso): string {
  const verso = VERSO_FLUSSO[tipo];
  return verso === "entrata" ? "Ricevuto" : verso === "uscita" ? "Pagato" : "Trattenuto";
}

/** Il mese 'AAAA-MM' di una data 'AAAA-MM-GG'. */
export function meseDi(data: string): string {
  return data.slice(0, 7);
}

const PERIODICITA_IN_FRASE: Record<PeriodicitaInteressi, string> = {
  scadenza: "interessi alla scadenza",
  trimestrale: "interessi ogni tre mesi",
  semestrale: "interessi ogni sei mesi",
  annuale: "interessi ogni anno",
};

function percento(frazione: number): string {
  return formatoPercentuale(frazione, { decimali: 2, minimiDecimali: 0 });
}

/**
 * Le condizioni del contratto in una riga, come le legge l'investitore: «8% annuo, interessi ogni
 * sei mesi, 18 mesi», «30% dell'utile, 24 mesi», «tutto l'utile, compenso di gestione 20%
 * dell'utile». Un dato che manca si dice («tasso da completare»), mai uno zero inventato.
 */
export function dettaglioFormula(
  p: Pick<Posizione, "formula" | "tassoAnnuo" | "periodicitaInteressi" | "quotaUtile" | "compensoPercentuale" | "compensoFisso" | "dataInizio" | "scadenza">,
): string {
  const parti: string[] = [];
  if (p.formula === "prestito") {
    parti.push(p.tassoAnnuo === null ? "tasso da completare" : `${percento(p.tassoAnnuo)} annuo`);
    if (p.periodicitaInteressi) parti.push(PERIODICITA_IN_FRASE[p.periodicitaInteressi]);
  } else if (p.formula === "quota_utile") {
    parti.push(p.quotaUtile === null ? "quota da completare" : `${percento(p.quotaUtile)} dell'utile`);
  } else {
    // Per suo conto la quota manca di norma: l'operazione è tutta sua (motore dei conti).
    parti.push(p.quotaUtile === null ? "tutto l'utile" : `${percento(p.quotaUtile)} dell'utile`);
    if (p.compensoPercentuale !== null) parti.push(`compenso di gestione ${percento(p.compensoPercentuale)} dell'utile`);
    else if (p.compensoFisso !== null) {
      parti.push(`compenso di gestione ${formatoEuro(p.compensoFisso, { decimali: Number.isInteger(p.compensoFisso) ? 0 : 2 })}`);
    } else parti.push("compenso da completare");
  }
  const mesi = p.dataInizio && p.scadenza ? mesiInteriTra(p.dataInizio, p.scadenza) : null;
  if (mesi !== null) parti.push(mesi === 1 ? "1 mese" : `${mesi} mesi`);
  return parti.join(", ");
}

/**
 * Le stime che si propongono alla firma, nella forma del database. Un prestito ha tutto nel
 * contratto: interessi del piano, capitale, mese della scadenza e durata, uguali nei due scenari
 * (il tasso è fisso). Per quota dell'utile e per suo conto si propone solo il capitale che rientra:
 * utile e date vengono dal piano dell'operazione e li scrive chi firma.
 */
export function stimeSuggerite(
  posizione: Pick<Posizione, "formula" | "capitale" | "scadenza">,
  piano: PianoPosizione,
): Partial<Record<VoceStima, { peggiore: string; target: string }>> {
  const uguali = (valore: string) => ({ peggiore: valore, target: valore });
  const esito: Partial<Record<VoceStima, { peggiore: string; target: string }>> = { rimborso: uguali(posizione.capitale.toFixed(2)) };
  if (posizione.formula === "prestito" && piano.piano) {
    esito.interessi_da_ricevere = uguali(piano.piano.totaleInteressi.toFixed(2));
    if (posizione.scadenza) esito.rientro = uguali(meseDi(posizione.scadenza));
    if (piano.mesi !== null) esito.durata = uguali(String(piano.mesi));
  }
  return esito;
}

/** Le voci della formula che mancano tra le stime date: alla firma servono tutte. */
export function vociMancanti(formula: Formula, stime: readonly { voce: VoceStima }[]): VoceStima[] {
  return VOCI_PER_FORMULA[formula].filter((voce) => !stime.some((s) => s.voce === voce));
}

/** I nomi dei due campi di una voce nel modulo delle stime. */
export function campiStima(voce: VoceStima): { peggiore: string; target: string } {
  return { peggiore: `peggiore_${voce}`, target: `target_${voce}` };
}

/**
 * Le stime scritte nel modulo (due campi per voce, peggiore e target), lette e controllate:
 * - una voce con i due campi vuoti non si scrive;
 * - una voce con un solo valore è un errore: una stima ha sempre peggiore e target;
 * - ogni valore ha il tipo della voce e il peggiore non è migliore del target.
 * Gli errori sono per campo, con il nome del campo del modulo.
 */
export function leggiStimeDalModulo(
  voci: readonly VoceStima[],
  valori: Readonly<Record<string, string | undefined>>,
): { stime: NuovaStima[]; errori: Record<string, string> } {
  const stime: NuovaStima[] = [];
  const errori: Record<string, string> = {};
  for (const voce of voci) {
    const nomi = campiStima(voce);
    const peggiore = (valori[nomi.peggiore] ?? "").trim();
    const target = (valori[nomi.target] ?? "").trim();
    if (!peggiore && !target) continue;
    if (!peggiore) {
      errori[nomi.peggiore] = "Scrivi anche il valore peggiore: una stima ha sempre due valori.";
      continue;
    }
    if (!target) {
      errori[nomi.target] = "Scrivi anche il target: una stima ha sempre due valori.";
      continue;
    }
    const letturaPeggiore = leggiValoreStima(voce, peggiore);
    const letturaTarget = leggiValoreStima(voce, target);
    if (!letturaPeggiore.ok) errori[nomi.peggiore] = letturaPeggiore.messaggio;
    if (!letturaTarget.ok) errori[nomi.target] = letturaTarget.messaggio;
    if (!letturaPeggiore.ok || !letturaTarget.ok) continue;
    const problema = controllaOrdineStima(voce, letturaPeggiore.valore, letturaTarget.valore);
    if (problema) {
      errori[nomi.peggiore] = problema;
      continue;
    }
    stime.push({ voce, peggiore: letturaPeggiore.valore, target: letturaTarget.valore });
  }
  return { stime, errori };
}

/** Sotto i tre mesi un rendimento portato all'anno dice poco (un 5% in un mese farebbe quasi l'80%): non si mostra. */
export const MESI_MINIMI_ANNUALIZZATO = 3;

/**
 * Il rendimento annualizzato da mostrare accanto a quello di UNA posizione, uguale in tutte le
 * pagine: l'annuo composto del motore dei conti, solo con una durata di almeno tre mesi;
 * altrimenti null, e non si mostra. Vale per il realizzato e per gli scenari delle stime; il tasso
 * del contratto di un prestito non passa di qui: si mostra com'è scritto.
 */
export function annualizzatoDaMostrare(rendimento: RendimentoPosizione | null | undefined, mesi: number | null | undefined): number | null {
  if (!rendimento || mesi === null || mesi === undefined || !Number.isFinite(mesi) || mesi < MESI_MINIMI_ANNUALIZZATO) return null;
  return rendimento.rendimentoAnnuo;
}

/** Come si mostra il rendimento di una posizione: realizzato, del contratto o stimato nei due scenari. */
export type RendimentoDaMostrare =
  | { tipo: "realizzato" | "contratto"; valore: RendimentoPosizione }
  | { tipo: "stima"; peggiore: RendimentoPosizione; target: RendimentoPosizione };

/**
 * Il rendimento da mostrare per UNA posizione (mai per più posizioni insieme): quello realizzato
 * a posizione conclusa; prima, quello del contratto (prestito senza stime) o quello delle stime,
 * nei due scenari. Null se non c'è niente da dire.
 */
export function rendimentoDaMostrare(p: Pick<PosizioneConConti, "rendiconto" | "previsione">): RendimentoDaMostrare | null {
  if (p.rendiconto.conclusa && p.rendiconto.rendimento) return { tipo: "realizzato", valore: p.rendiconto.rendimento };
  const previsione = p.previsione;
  if (!previsione?.peggiore || !previsione.target) return null;
  if (previsione.fonte === "contratto") return { tipo: "contratto", valore: previsione.target.rendimento };
  return { tipo: "stima", peggiore: previsione.peggiore.rendimento, target: previsione.target.rendimento };
}

/** Gli anni per cui ha senso un riepilogo: dal primo movimento registrato all'anno in corso, dal più recente. */
export function anniDelRiepilogo(flussi: readonly Pick<Flusso, "dataEffettiva">[], oggi: string): number[] {
  const corrente = Number(oggi.slice(0, 4));
  const date = flussi.map((f) => f.dataEffettiva).filter((d): d is string => d !== null).sort();
  const primo = date[0] ? Math.min(Number(date[0].slice(0, 4)), corrente) : corrente;
  const anni: number[] = [];
  for (let anno = corrente; anno >= Math.max(primo, 2000); anno -= 1) anni.push(anno);
  return anni;
}

// ─── Per le pagine: ritorni, campi dei moduli, gruppi ─────────────────────────────────────────

/** Dove tornare dopo un comando: una pagina del modulo, mai fuori (né un altro sito). */
export function destinazioneRitorno(torna: string | null | undefined, ripiego: string): string {
  const sicura = destinazioneSicura(torna, ripiego);
  const percorso = sicura.split(/[?#]/)[0] ?? "";
  return percorso === "/investitori" || percorso.startsWith("/investitori/") ? sicura : ripiego;
}

/** Una frazione come si scrive nel campo percentuale: 0,08 → «8», 0,075 → «7,5». Vuoto se manca. */
export function testoPercentuale(frazione: number | null): string {
  if (frazione === null) return "";
  return formatoNumero(frazione * 100, { decimali: 4, minimiDecimali: 0 });
}

/** Un importo come si scrive nel campo: 50000 → «50.000», 1250,5 → «1.250,50». Vuoto se manca. */
export function testoImporto(valore: number | null): string {
  if (valore === null) return "";
  return formatoNumero(valore, { decimali: 2, minimiDecimali: Number.isInteger(valore) ? 0 : 2 });
}

/** I campi del modulo di una posizione che c'è già (modifica), scritti come li scrive una persona. */
export function valoriModuloPosizione(p: Posizione): Record<string, string> {
  const durata = p.dataInizio && p.scadenza ? mesiInteriTra(p.dataInizio, p.scadenza) : null;
  return {
    formula: p.formula,
    capitale: testoImporto(p.capitale),
    tassoAnnuo: testoPercentuale(p.tassoAnnuo),
    periodicitaInteressi: p.periodicitaInteressi ?? "",
    quotaUtile: testoPercentuale(p.quotaUtile),
    tipoCompenso: p.compensoFisso !== null && p.compensoPercentuale === null ? "fisso" : "percentuale",
    compensoPercentuale: testoPercentuale(p.compensoPercentuale),
    compensoFisso: testoImporto(p.compensoFisso),
    dataInizio: p.dataInizio ?? "",
    durataMesi: durata === null ? "" : String(durata),
    contrattoId: p.contrattoId ?? "",
    note: p.note ?? "",
  };
}

/** I campi delle stime già scritti: alla firma le stime proposte, nell'aggiornamento quelle in vigore. */
export function valoriModuloStime(
  voci: readonly VoceStima[],
  sorgente: Partial<Record<VoceStima, { peggiore: string; target: string }>>,
): Record<string, string> {
  const valori: Record<string, string> = {};
  for (const voce of voci) {
    const stima = sorgente[voce];
    if (!stima) continue;
    const nomi = campiStima(voce);
    valori[nomi.peggiore] = testoValoreStima(voce, stima.peggiore);
    valori[nomi.target] = testoValoreStima(voce, stima.target);
  }
  return valori;
}

/** Le categorie che contano in questo modulo, in parole: «Socio, investitore». Null se nessuna. */
export function categorieDaMostrare(categorie: readonly string[]): string | null {
  const nomi = categorie.flatMap((c) => (c === "socio" ? ["Socio"] : c === "investitore" ? ["Investitore"] : []));
  const [primo, ...altri] = nomi;
  return primo ? [primo, ...altri.map((n) => n.toLowerCase())].join(", ") : null;
}

/** Le righe divise per mese ('AAAA-MM'), nell'ordine in cui arrivano (già ordinate per data). */
export function perMese<T>(righe: readonly T[], data: (riga: T) => string): { mese: string; righe: T[] }[] {
  const gruppi: { mese: string; righe: T[] }[] = [];
  for (const riga of righe) {
    const mese = meseDi(data(riga));
    const ultimo = gruppi[gruppi.length - 1];
    if (ultimo && ultimo.mese === mese) ultimo.righe.push(riga);
    else gruppi.push({ mese, righe: [riga] });
  }
  return gruppi;
}

/** Il primo flusso ancora da fare (per data prevista), o null. */
export function prossimoFlusso(flussi: readonly Flusso[]): Flusso | null {
  let primo: Flusso | null = null;
  for (const flusso of flussi) {
    if (flusso.dataEffettiva !== null) continue;
    if (!primo || flusso.dataPrevista < primo.dataPrevista) primo = flusso;
  }
  return primo;
}

/** I flussi ancora da fare di più posizioni, dal più vicino: i prossimi pagamenti di una persona. */
export function prossimiFlussi(
  posizioni: readonly Pick<PosizioneConConti, "posizione" | "flussi">[],
  quanti = 10,
): { flusso: Flusso; posizione: Posizione }[] {
  return posizioni
    .flatMap(({ posizione, flussi }) => flussi.filter((f) => f.dataEffettiva === null).map((flusso) => ({ flusso, posizione })))
    .sort((a, b) =>
      a.flusso.dataPrevista === b.flusso.dataPrevista ? a.flusso.id.localeCompare(b.flusso.id) : a.flusso.dataPrevista < b.flusso.dataPrevista ? -1 : 1,
    )
    .slice(0, quanti);
}

/** Lo storico delle stime, dalla più recente: per data di scrittura, poi per voce. */
export function storicoStime(stime: readonly Stima[]): Stima[] {
  return [...stime].sort((a, b) =>
    a.creatoIl === b.creatoIl ? VOCI_STIMA.indexOf(a.voce) - VOCI_STIMA.indexOf(b.voce) : a.creatoIl < b.creatoIl ? 1 : -1,
  );
}

/** La data 'AAAA-MM-GG' tra `giorni` giorni (anche negativi). */
export function piuGiorni(data: string, giorni: number): string {
  const parti = scomponiData(data);
  if (!parti) throw new RangeError(`Data non valida: ${data}`);
  return new Date(Date.UTC(parti.anno, parti.mese - 1, parti.giorno + giorni)).toISOString().slice(0, 10);
}
