// Numeri, importi e date scritti come si scrivono in Italia (e in inglese per l'area riservata).
//
// - Euro: «1.234,56 €», con il punto delle migliaia anche sotto le diecimila (Intl in italiano
//   scriverebbe «1234,56 €»: lo forziamo con useGrouping "always").
// - Negativi con il segno meno tipografico (−), che in tabella ha la stessa larghezza delle cifre.
// - Percentuali in frazione, come nel motore dei conti: 0,1141 → «11,41%».
// - Date nel fuso di Roma: un orario UTC delle 23:30 del 6 dicembre è già il 7 dicembre a Cagliari.
//   Le date senza ora ('AAAA-MM-GG', come nel motore dei conti) restano quel giorno, senza fuso.
// - Un valore mancante (null, undefined, NaN) diventa «—»: i componenti aggiungono il testo per
//   chi usa un lettore di schermo.

export type Lingua = "it" | "en";

export const FUSO = "Europe/Rome";

/** Il segno per un valore che manca. */
export const ASSENTE = "—";

/** Il segno meno tipografico (U+2212). */
const MENO = "−";

const LOCALE: Record<Lingua, string> = { it: "it-IT", en: "en-GB" };

/** Una data: oggetto Date, testo ISO ('AAAA-MM-GG' o con l'ora) oppure millisecondi. */
export type DataIngresso = Date | string | number;

type Numero = number | null | undefined;

/** true se il valore è un numero vero (non null, non NaN, non infinito). */
export function eNumero(valore: Numero): valore is number {
  return typeof valore === "number" && Number.isFinite(valore);
}

// Intl.NumberFormat costa: si tiene un formattatore per combinazione di opzioni.
const formattatori = new Map<string, Intl.NumberFormat>();

function numeri(lingua: Lingua, opzioni: Intl.NumberFormatOptions): Intl.NumberFormat {
  const chiave = `${lingua}|${JSON.stringify(opzioni)}`;
  let formattatore = formattatori.get(chiave);
  if (!formattatore) {
    formattatore = new Intl.NumberFormat(LOCALE[lingua], { useGrouping: "always", ...opzioni });
    formattatori.set(chiave, formattatore);
  }
  return formattatore;
}

/** Il trattino-meno di Intl diventa il meno tipografico; con `segno` i positivi prendono il +. */
function conSegno(testo: string, valore: number, segno: boolean): string {
  const pulito = testo.replace("-", MENO);
  if (segno && valore > 0) return `+${pulito}`;
  return pulito;
}

/** -0 e i negativi che si arrotondano a zero (−0,001 €) si scrivono 0. */
function senzaZeroNegativo(valore: number, decimali: number): number {
  const fattore = 10 ** decimali;
  return Math.round(Math.abs(valore) * fattore) === 0 ? 0 : valore;
}

export interface OpzioniEuro {
  /** Cifre dopo la virgola: 2 per i movimenti, 0 per i prezzi degli immobili. */
  decimali?: number;
  lingua?: Lingua;
  /** true = «+1.200,00 €» per i positivi (variazioni, scostamenti). */
  segno?: boolean;
}

/** 1234.56 → «1.234,56 €»; in inglese «€1,234.56». */
export function formatoEuro(valore: Numero, { decimali = 2, lingua = "it", segno = false }: OpzioniEuro = {}): string {
  if (!eNumero(valore)) return ASSENTE;
  const pulito = senzaZeroNegativo(valore, decimali);
  const testo = numeri(lingua, {
    style: "currency",
    currency: "EUR",
    minimumFractionDigits: decimali,
    maximumFractionDigits: decimali,
  }).format(pulito);
  return conSegno(testo, pulito, segno);
}

export interface OpzioniNumero {
  decimali?: number;
  /** Decimali minimi: 1,5 resta «1,5» con decimali 2 e minimiDecimali 0. Di norma uguali a `decimali`. */
  minimiDecimali?: number;
  lingua?: Lingua;
  segno?: boolean;
}

/** 1234.5 → «1.234,5» (con decimali 1). */
export function formatoNumero(valore: Numero, { decimali = 0, minimiDecimali, lingua = "it", segno = false }: OpzioniNumero = {}): string {
  if (!eNumero(valore)) return ASSENTE;
  const pulito = senzaZeroNegativo(valore, decimali);
  const testo = numeri(lingua, {
    minimumFractionDigits: minimiDecimali ?? decimali,
    maximumFractionDigits: decimali,
  }).format(pulito);
  return conSegno(testo, pulito, segno);
}

/** Una frazione in percentuale: 0.1141 → «11,41%». */
export function formatoPercentuale(frazione: Numero, { decimali = 2, minimiDecimali, lingua = "it", segno = false }: OpzioniNumero = {}): string {
  if (!eNumero(frazione)) return ASSENTE;
  const pulito = senzaZeroNegativo(frazione * 100, decimali) === 0 ? 0 : frazione;
  const testo = numeri(lingua, {
    style: "percent",
    minimumFractionDigits: minimiDecimali ?? decimali,
    maximumFractionDigits: decimali,
  }).format(pulito);
  return conSegno(testo, pulito, segno);
}

/** Metri quadri: 85 → «85 m²»; 85.5 con decimali 1 → «85,5 m²». */
export function formatoSuperficie(mq: Numero, { decimali = 0, lingua = "it" }: { decimali?: number; lingua?: Lingua } = {}): string {
  if (!eNumero(mq)) return ASSENTE;
  return `${formatoNumero(mq, { decimali, minimiDecimali: 0, lingua })} m²`;
}

/** Euro al metro quadro: 2150 → «2.150 €/m²». */
export function formatoEuroMq(valore: Numero, { lingua = "it" }: { lingua?: Lingua } = {}): string {
  if (!eNumero(valore)) return ASSENTE;
  return `${formatoEuro(valore, { decimali: 0, lingua })}/m²`;
}

/**
 * Legge un numero scritto a mano, all'italiana o no: «185.000», «185000,50», «1.234,5 €», «12,5%».
 * Con la virgola, i punti sono migliaia. Senza virgola, il punto è delle migliaia solo se separa
 * gruppi di tre cifre («185.000»); altrimenti è il separatore decimale («12.5»).
 * Restituisce null se il testo non è un numero.
 */
export function leggiNumero(testo: string | null | undefined): number | null {
  if (typeof testo !== "string") return null;
  let pulito = testo.replace(/[\s  €%]/g, "").replace(MENO, "-");
  if (pulito === "" || pulito === "-") return null;
  if (pulito.includes(",")) {
    pulito = pulito.replace(/\./g, "").replace(",", ".");
  } else if (/^-?\d{1,3}(\.\d{3})+$/.test(pulito)) {
    pulito = pulito.replace(/\./g, "");
  }
  if (!/^-?(\d+\.?\d*|\.\d+)$/.test(pulito)) return null;
  const numero = Number(pulito);
  return Number.isFinite(numero) ? numero : null;
}

// ---------- Date ----------

const SOLO_DATA = /^(\d{4})-(\d{2})-(\d{2})$/;

interface Giorno {
  anno: number;
  mese: number;
  giorno: number;
}

/**
 * Da qualunque ingresso a Date. Una data senza ora ('AAAA-MM-GG') diventa mezzogiorno UTC di quel
 * giorno: a Roma è sempre lo stesso giorno, con l'ora legale e senza.
 */
export function aData(valore: DataIngresso): Date {
  if (valore instanceof Date) return valore;
  if (typeof valore === "string") {
    const trovato = SOLO_DATA.exec(valore);
    if (trovato) return new Date(Date.UTC(Number(trovato[1]), Number(trovato[2]) - 1, Number(trovato[3]), 12));
  }
  return new Date(valore);
}

function eDataValida(data: Date): boolean {
  return !Number.isNaN(data.getTime());
}

/** true se il valore è una data leggibile (non null, non vuota, non «Invalid Date»). */
export function eData(valore: DataIngresso | null | undefined): valore is DataIngresso {
  return valore !== null && valore !== undefined && valore !== "" && eDataValida(aData(valore));
}

const partiRoma = new Intl.DateTimeFormat("en-CA", { timeZone: FUSO, year: "numeric", month: "2-digit", day: "2-digit" });

/** Anno, mese e giorno di calendario a Roma. */
function giornoRoma(valore: DataIngresso): Giorno {
  if (typeof valore === "string") {
    const trovato = SOLO_DATA.exec(valore);
    if (trovato) return { anno: Number(trovato[1]), mese: Number(trovato[2]), giorno: Number(trovato[3]) };
  }
  const parti = partiRoma.formatToParts(aData(valore));
  const prendi = (tipo: Intl.DateTimeFormatPartTypes) => Number(parti.find((p) => p.type === tipo)?.value);
  return { anno: prendi("year"), mese: prendi("month"), giorno: prendi("day") };
}

/** Il giorno di calendario a Roma come 'AAAA-MM-GG': per <time dateTime> e per i confronti. */
export function dataIso(valore: DataIngresso): string {
  const { anno, mese, giorno } = giornoRoma(valore);
  return `${String(anno).padStart(4, "0")}-${String(mese).padStart(2, "0")}-${String(giorno).padStart(2, "0")}`;
}

/** Giorni di calendario (a Roma) da `da` ad `a`: positivo se `a` viene dopo. */
export function giorniTra(da: DataIngresso, a: DataIngresso): number {
  const inizio = giornoRoma(da);
  const fine = giornoRoma(a);
  const ms = Date.UTC(fine.anno, fine.mese - 1, fine.giorno) - Date.UTC(inizio.anno, inizio.mese - 1, inizio.giorno);
  return Math.round(ms / 86_400_000);
}

/** Adesso. Sta in una funzione perché i componenti non chiamino `new Date()` durante il disegno. */
export function adesso(): Date {
  return new Date();
}

const formattatoriData = new Map<string, Intl.DateTimeFormat>();

function date(lingua: Lingua, opzioni: Intl.DateTimeFormatOptions): Intl.DateTimeFormat {
  const chiave = `${lingua}|${JSON.stringify(opzioni)}`;
  let formattatore = formattatoriData.get(chiave);
  if (!formattatore) {
    formattatore = new Intl.DateTimeFormat(LOCALE[lingua], { timeZone: FUSO, ...opzioni });
    formattatoriData.set(chiave, formattatore);
  }
  return formattatore;
}

function formatta(valore: DataIngresso | null | undefined, lingua: Lingua, opzioni: Intl.DateTimeFormatOptions): string {
  if (valore === null || valore === undefined || valore === "") return ASSENTE;
  const data = aData(valore);
  if (!eDataValida(data)) return ASSENTE;
  return date(lingua, opzioni).format(data);
}

type DataOpzionale = DataIngresso | null | undefined;

/** «07/12/2026» (anche in inglese: giorno, mese, anno). */
export function formatoData(valore: DataOpzionale, { lingua = "it" }: { lingua?: Lingua } = {}): string {
  return formatta(valore, lingua, { day: "2-digit", month: "2-digit", year: "numeric" });
}

/** «7 dicembre 2026» / «7 December 2026». */
export function formatoDataEstesa(valore: DataOpzionale, { lingua = "it" }: { lingua?: Lingua } = {}): string {
  return formatta(valore, lingua, { day: "numeric", month: "long", year: "numeric" });
}

/** «7 dic» / «7 Dec»: per calendari e righe strette. */
export function formatoDataBreve(valore: DataOpzionale, { lingua = "it" }: { lingua?: Lingua } = {}): string {
  return formatta(valore, lingua, { day: "numeric", month: "short" }).replace(".", "");
}

/** «lunedì 7 dicembre» / «Monday 7 December». */
export function formatoGiorno(valore: DataOpzionale, { lingua = "it" }: { lingua?: Lingua } = {}): string {
  return formatta(valore, lingua, { weekday: "long", day: "numeric", month: "long" }).replace(",", "");
}

/** «dicembre 2026» / «December 2026». In testa a una frase si usa `maiuscolaIniziale`. */
export function formatoMese(valore: DataOpzionale, { lingua = "it" }: { lingua?: Lingua } = {}): string {
  return formatta(valore, lingua, { month: "long", year: "numeric" });
}

/** «dic 2026» / «Dec 2026»: per gli assi dei grafici. */
export function formatoMeseBreve(valore: DataOpzionale, { lingua = "it" }: { lingua?: Lingua } = {}): string {
  return formatta(valore, lingua, { month: "short", year: "numeric" }).replace(".", "");
}

/** «18:30». */
export function formatoOra(valore: DataOpzionale, { lingua = "it" }: { lingua?: Lingua } = {}): string {
  return formatta(valore, lingua, { hour: "2-digit", minute: "2-digit", hour12: false });
}

/** «07/12/2026, 18:30». */
export function formatoDataOra(valore: DataOpzionale, { lingua = "it" }: { lingua?: Lingua } = {}): string {
  if (valore === null || valore === undefined || valore === "" || !eDataValida(aData(valore))) return ASSENTE;
  return `${formatoData(valore, { lingua })}, ${formatoOra(valore, { lingua })}`;
}

/** «dicembre 2026» → «Dicembre 2026». */
export function maiuscolaIniziale(testo: string): string {
  return testo.charAt(0).toLocaleUpperCase("it-IT") + testo.slice(1);
}

const relativi = new Map<string, Intl.RelativeTimeFormat>();

function relativo(lingua: Lingua, numeric: "auto" | "always"): Intl.RelativeTimeFormat {
  const chiave = `${lingua}|${numeric}`;
  let formattatore = relativi.get(chiave);
  if (!formattatore) {
    formattatore = new Intl.RelativeTimeFormat(LOCALE[lingua], { numeric });
    relativi.set(chiave, formattatore);
  }
  return formattatore;
}

export interface OpzioniRelativo {
  /** Il giorno da cui si conta. Di norma oggi. */
  oggi?: DataIngresso;
  lingua?: Lingua;
  /**
   * evento = «tra 3 giorni», «3 giorni fa».
   * scadenza = «tra 3 giorni», «scade oggi», «scaduto da 2 giorni».
   */
  tipo?: "evento" | "scadenza";
}

/** Distanza da oggi in parole, contando i giorni di calendario a Roma. */
export function formatoRelativo(valore: DataOpzionale, { oggi = adesso(), lingua = "it", tipo = "evento" }: OpzioniRelativo = {}): string {
  if (valore === null || valore === undefined || valore === "" || !eDataValida(aData(valore))) return ASSENTE;
  const giorni = giorniTra(oggi, valore);

  if (tipo === "scadenza") {
    if (lingua === "en") {
      if (giorni === 0) return "due today";
      if (giorni === 1) return "due tomorrow";
      if (giorni > 1) return `due in ${giorni} days`;
      return giorni === -1 ? "overdue by 1 day" : `overdue by ${-giorni} days`;
    }
    if (giorni === 0) return "scade oggi";
    if (giorni === 1) return "scade domani";
    if (giorni > 1) return `tra ${giorni} giorni`;
    return giorni === -1 ? "scaduto ieri" : `scaduto da ${-giorni} giorni`;
  }

  // Oggi, domani e ieri in parole; poi giorni fino a due mesi, mesi fino a due anni, poi anni.
  if (Math.abs(giorni) <= 1) return relativo(lingua, "auto").format(giorni, "day");
  if (Math.abs(giorni) <= 60) return relativo(lingua, "always").format(giorni, "day");
  if (Math.abs(giorni) < 730) return relativo(lingua, "always").format(Math.round(giorni / 30.44), "month");
  return relativo(lingua, "always").format(Math.round(giorni / 365.25), "year");
}
