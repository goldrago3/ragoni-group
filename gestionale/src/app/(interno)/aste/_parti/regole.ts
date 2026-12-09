// Le regole del modulo Aste che servono a tutti: pagine, moduli nel browser e server
// (src/server/moduli/aste.ts). I valori ammessi sono gli stessi dei check del database
// (migrazione 0006); ognuno ha il suo nome in italiano e il suo tono. Qui stanno anche il triage
// in parole, i conti di legge che il motore non ha ancora (offerta minima dalla base, base dopo
// un ribasso, offerta minima al rientro, base e minima dell'esperimento dopo la gara: le frazioni
// vengono sempre dai parametri; server e moduli nel browser usano le stesse funzioni, così non
// divergono), filtri e ordinamenti degli elenchi, i mesi del calendario. Niente database e
// niente React.
import { arrotonda, RIBASSI_MASSIMI, type ColoreTriage, type RisultatoTriageAsta } from "@/conti";
import { FUSO } from "@/lib/formato";
import type { Tono, Verso } from "@/ui";

interface Voce {
  etichetta: string;
  tono: Tono;
}

// ── Censimento e stati ─────────────────────────────────────────────────────────────────────────

/** Dove sta un lotto: il censimento è l'elenco di tutti, i promossi sono i Lotti vivi. */
export const CENSIMENTI = ["nuovo", "promosso", "watchlist", "scartato", "chiuso"] as const;
export type Censimento = (typeof CENSIMENTI)[number];

export const NOMI_CENSIMENTO: Record<Censimento, Voce> = {
  nuovo: { etichetta: "Nuovo", tono: "neutro" },
  promosso: { etichetta: "Promosso", tono: "positivo" },
  watchlist: { etichetta: "Watchlist", tono: "attenzione" },
  scartato: { etichetta: "Scartato", tono: "spento" },
  chiuso: { etichetta: "Chiuso", tono: "spento" },
};

/** Come si può nascere: un lotto chiuso o scartato non si crea, ci si arriva. */
export const CENSIMENTI_INIZIALI = ["nuovo", "promosso", "watchlist"] as const satisfies readonly Censimento[];

/**
 * I lotti in corsa: tra i vivi o in watchlist. Solo questi hanno scadenze nel calendario e un
 * esito da registrare; un nuovo o uno scartato si promuove (o va in watchlist) prima.
 */
export function inCorsa(censimento: Censimento): boolean {
  return censimento === "promosso" || censimento === "watchlist";
}

/** I passaggi del censimento con un tocco, dalla riga o dalla scheda. Lo scarto vuole il motivo: ha la sua pagina. */
export const PASSAGGI_RAPIDI = ["promosso", "watchlist", "nuovo", "riapri"] as const;
export type PassaggioRapido = (typeof PASSAGGI_RAPIDI)[number];

export const NOMI_PASSAGGIO: Record<PassaggioRapido, { comando: string; fatto: string }> = {
  promosso: { comando: "Promuovi tra i lotti vivi", fatto: "è tra i lotti vivi" },
  watchlist: { comando: "Sposta in watchlist", fatto: "è in watchlist: si aspetta il ribasso" },
  nuovo: { comando: "Rimetti tra i nuovi", fatto: "è tornato tra i nuovi del censimento" },
  riapri: { comando: "Riapri il lotto", fatto: "è riaperto, tra i lotti vivi" },
};

/** I passaggi che hanno senso da un censimento: un chiuso si riapre e basta. */
export function passaggiDa(censimento: Censimento): PassaggioRapido[] {
  if (censimento === "chiuso") return ["riapri"];
  return (["promosso", "watchlist", "nuovo"] as const).filter((p) => p !== censimento);
}

export const STATI_LOTTO = [
  "da_studiare",
  "visita_da_chiedere",
  "visita_fissata",
  "visitato",
  "offerta_in_preparazione",
  "offerta_depositata",
  "aggiudicato",
  "non_aggiudicato",
  "rinviata",
  "abbandonato",
] as const;
export type StatoLotto = (typeof STATI_LOTTO)[number];

/** Gli stati che si scelgono a mano. Gli altri li mettono l'esito della gara o lo scarto. */
export const STATI_APERTI = [
  "da_studiare",
  "visita_da_chiedere",
  "visita_fissata",
  "visitato",
  "offerta_in_preparazione",
  "offerta_depositata",
  "rinviata",
] as const satisfies readonly StatoLotto[];

/** Gli stati di un lotto finito: non compare più tra i vivi né nel calendario. */
export const STATI_CHIUSI: readonly StatoLotto[] = ["aggiudicato", "non_aggiudicato", "abbandonato"];

export const NOMI_STATO: Record<StatoLotto, Voce> = {
  da_studiare: { etichetta: "Da studiare", tono: "neutro" },
  visita_da_chiedere: { etichetta: "Visita da chiedere", tono: "neutro" },
  visita_fissata: { etichetta: "Visita fissata", tono: "neutro" },
  visitato: { etichetta: "Visitato", tono: "neutro" },
  offerta_in_preparazione: { etichetta: "Offerta in preparazione", tono: "neutro" },
  offerta_depositata: { etichetta: "Offerta depositata", tono: "neutro" },
  aggiudicato: { etichetta: "Aggiudicato", tono: "positivo" },
  non_aggiudicato: { etichetta: "Non aggiudicato", tono: "spento" },
  rinviata: { etichetta: "Asta rinviata", tono: "neutro" },
  abbandonato: { etichetta: "Abbandonato", tono: "spento" },
};

export const OCCUPAZIONI = ["libero", "libero_al_rogito", "occupato", "locato", "da_chiedere"] as const;
export type Occupazione = (typeof OCCUPAZIONI)[number];
export const NOMI_OCCUPAZIONE: Record<Occupazione, string> = {
  libero: "Libero",
  libero_al_rogito: "Libero al rogito",
  occupato: "Occupato",
  locato: "Locato",
  da_chiedere: "Da chiedere",
};

export const MODALITA = ["telematica", "sincrona_mista", "presenza"] as const;
export type Modalita = (typeof MODALITA)[number];
export const NOMI_MODALITA: Record<Modalita, string> = {
  telematica: "Telematica",
  sincrona_mista: "Sincrona mista",
  presenza: "In presenza",
};

export const FONTI_MAX = ["veloce", "calcolo", "manuale"] as const;
export type FonteMax = (typeof FONTI_MAX)[number];
export const NOMI_FONTE_MAX: Record<FonteMax, string> = {
  veloce: "max veloce",
  calcolo: "Calcolo ROI",
  manuale: "scritto a mano",
};

// ── Esiti ───────────────────────────────────────────────────────────────────────────────────────

export const ESITI = ["aggiudicato_noi", "aggiudicato_altri", "deserta", "rinviata", "sospesa"] as const;
export type EsitoGara = (typeof ESITI)[number];
export const NOMI_ESITO: Record<EsitoGara, Voce> = {
  aggiudicato_noi: { etichetta: "Aggiudicato a noi", tono: "positivo" },
  aggiudicato_altri: { etichetta: "Aggiudicato ad altri", tono: "neutro" },
  deserta: { etichetta: "Deserta", tono: "spento" },
  rinviata: { etichetta: "Rinviata", tono: "spento" },
  sospesa: { etichetta: "Sospesa", tono: "spento" },
};

/** Gli esiti con un prezzo di aggiudicazione (il database lo vuole solo per questi). */
export const ESITI_AGGIUDICATI: readonly EsitoGara[] = ["aggiudicato_noi", "aggiudicato_altri"];
/** Le aste che si sono tenute davvero: rinvii e sospensioni non entrano nelle statistiche. */
export const ESITI_SVOLTI: readonly EsitoGara[] = ["aggiudicato_noi", "aggiudicato_altri", "deserta"];
/** Gli esiti che non chiudono l'esperimento: la gara si tiene un altro giorno, con la stessa base. */
export const ESITI_RINVIO: readonly EsitoGara[] = ["rinviata", "sospesa"];

export const COSE_FATTE = ["niente", "studiato", "visitato", "offerta", "gara"] as const;
export type CosaFatta = (typeof COSE_FATTE)[number];
export const NOMI_COSA_FATTA: Record<CosaFatta, string> = {
  niente: "Niente",
  studiato: "Studiato",
  visitato: "Visitato",
  offerta: "Offerta depositata",
  gara: "Gara",
};

/** Dopo un'asta senza aggiudicazione: il lotto sta tra i vivi, sta in watchlist o si chiude. */
export const SEGUITI = ["vivi", "watchlist", "chiudi"] as const;
export type Seguito = (typeof SEGUITI)[number];

/** Il seguito in parole, rispetto a dove sta il lotto adesso: «Resta in watchlist», «Passa tra i lotti vivi». */
export function nomeSeguito(seguito: Seguito, adesso: Exclude<Seguito, "chiudi">): string {
  switch (seguito) {
    case "vivi":
      return adesso === "vivi" ? "Resta tra i lotti vivi" : "Passa tra i lotti vivi";
    case "watchlist":
      return adesso === "watchlist" ? "Resta in watchlist" : "Va in watchlist";
    default:
      return "Si chiude: non lo seguiamo più";
  }
}

// ── Triage ──────────────────────────────────────────────────────────────────────────────────────

/** Il colore del triage con il suo tono: il segno cambia forma, non solo colore. */
export const NOMI_TRIAGE: Record<ColoreTriage, Voce> = {
  verde: { etichetta: "Entro il limite", tono: "positivo" },
  giallo: { etichetta: "Rientra con un ribasso", tono: "attenzione" },
  grigio: { etichetta: "Servono più ribassi", tono: "spento" },
  nd: { etichetta: "Mancano i conti", tono: "neutro" },
};

export const COLORI_TRIAGE = ["verde", "giallo", "grigio", "nd"] as const satisfies readonly ColoreTriage[];

/** Il giudizio del triage in una frase corta, con il numero di ribassi quando ne servono più d'uno. */
export function descriviTriage(
  triage: RisultatoTriageAsta,
  dati: { offertaMinima: number | null; prezzoLimite: number | null },
): string {
  switch (triage.colore) {
    case "verde":
    case "giallo":
      return NOMI_TRIAGE[triage.colore].etichetta;
    case "grigio":
      return triage.oltreIlMassimo || triage.ribassiNecessari === null
        ? `Non rientra nemmeno con ${RIBASSI_MASSIMI} ribassi`
        : `Servono ${triage.ribassiNecessari} ribassi`;
    default:
      if (dati.prezzoLimite === null) return "Manca il prezzo limite";
      if (dati.offertaMinima === null) return "Manca l'offerta minima";
      return "Mancano i parametri delle aste";
  }
}

/** Quanti lotti per colore: i numeri in testa ai Lotti vivi. */
export function contaPerColore(lotti: readonly { triage: { colore: ColoreTriage } }[]): Record<ColoreTriage, number> {
  const conti: Record<ColoreTriage, number> = { verde: 0, giallo: 0, grigio: 0, nd: 0 };
  for (const lotto of lotti) conti[lotto.triage.colore] += 1;
  return conti;
}

// ── Conti di legge ─────────────────────────────────────────────────────────────────────────────
// Il motore (@/conti) ha il triage ma non questi prodotti: stanno qui finché non ci arrivano.

function frazioneValida(valore: number | null | undefined, { inclusoUno }: { inclusoUno: boolean }): valore is number {
  return typeof valore === "number" && Number.isFinite(valore) && valore > 0 && (inclusoUno ? valore <= 1 : valore < 1);
}

function importoValido(valore: number | null | undefined): valore is number {
  return typeof valore === "number" && Number.isFinite(valore) && valore > 0;
}

/**
 * L'offerta minima di un esperimento: il prezzo base per la frazione dei parametri (per legge
 * tre quarti, art. 571 c.p.c.), al centesimo. Null se manca la base o il parametro.
 */
export function offertaMinimaDaBase(base: number | null | undefined, frazione: number | null | undefined): number | null {
  if (!importoValido(base)) return null;
  if (!frazioneValida(frazione, { inclusoUno: true })) return null;
  return arrotonda(base * frazione, 2);
}

/**
 * Il prezzo base dell'esperimento dopo un'asta deserta: ribassato della frazione dei parametri
 * (fino a un quarto, art. 591 c.p.c.), al centesimo. Null se manca la base o il parametro.
 */
export function baseDopoRibasso(base: number | null | undefined, ribasso: number | null | undefined): number | null {
  if (!importoValido(base)) return null;
  if (!frazioneValida(ribasso, { inclusoUno: false })) return null;
  return arrotonda(base * (1 - ribasso), 2);
}

/**
 * L'offerta minima dopo `ribassi` aste deserte di fila: a ogni ribasso la base scende della
 * frazione dei parametri e la minima con lei (la stessa regola del triage del motore). Con 0
 * ribassi è la minima di oggi. Null se manca un dato.
 */
export function offertaMinimaDopoRibassi(
  minima: number | null | undefined,
  ribasso: number | null | undefined,
  ribassi: number | null | undefined,
): number | null {
  if (!importoValido(minima)) return null;
  if (typeof ribassi !== "number" || !Number.isInteger(ribassi) || ribassi < 0) return null;
  if (ribassi === 0) return arrotonda(minima, 2);
  if (!frazioneValida(ribasso, { inclusoUno: false })) return null;
  return arrotonda(minima * (1 - ribasso) ** ribassi, 2);
}

export interface DatiProssimoEsperimento {
  /** Rinviata o sospesa: si resta allo stesso esperimento, con le stesse condizioni. */
  rinvio: boolean;
  /** Base e offerta minima di oggi. */
  base: number | null;
  minima: number | null;
  /** Quelle scritte da chi registra l'esito: vincono sempre. */
  nuovaBase?: number | null | undefined;
  nuovaMinima?: number | null | undefined;
  /** Dai parametri in vigore: offerta minima come frazione della base e ribasso. */
  frazioneMinima: number | null | undefined;
  ribasso: number | null | undefined;
}

/**
 * Base e offerta minima dopo la gara, quando chi registra l'esito non le scrive. Dopo un rinvio
 * restano quelle di oggi. Dopo un'asta deserta la base scende del ribasso e la minima si rifà
 * dalla base con la frazione; senza base scende del ribasso la minima di oggi (è la stessa regola:
 * la minima è una frazione fissa della base), così la cifra nota non si perde. Una base scritta a
 * mano rifà la minima con la frazione. Senza parametri resta mancante: mai un numero inventato.
 */
export function prossimoEsperimento(dati: DatiProssimoEsperimento): { base: number | null; minima: number | null } {
  const baseScritta = dati.nuovaBase ?? null;
  const base = baseScritta ?? (dati.rinvio ? dati.base : baseDopoRibasso(dati.base, dati.ribasso));
  const minimaScritta = dati.nuovaMinima ?? null;
  if (minimaScritta !== null) return { base, minima: minimaScritta };
  if (baseScritta !== null) return { base, minima: offertaMinimaDaBase(baseScritta, dati.frazioneMinima) };
  if (dati.rinvio) return { base, minima: dati.minima };
  if (dati.base === null) return { base, minima: offertaMinimaDopoRibassi(dati.minima, dati.ribasso, 1) };
  return { base, minima: offertaMinimaDaBase(base, dati.frazioneMinima) };
}

/** Il rientro di un lotto che oggi non regge: dopo quanti ribassi, a quale esperimento, con quale offerta minima. */
export interface Rientro {
  ribassi: number;
  esperimento: number;
  offertaMinima: number | null;
  /** Il nostro prezzo limite: l'offerta minima deve scendere fin qui. */
  soglia: number | null;
}

export function rientroDi(
  lotto: { esperimento: number; offertaMinima: number | null; triage: RisultatoTriageAsta },
  ribasso: number | null | undefined,
): Rientro | null {
  const { ribassiNecessari, cifraRientro } = lotto.triage;
  if (ribassiNecessari === null) return null;
  return {
    ribassi: ribassiNecessari,
    esperimento: lotto.esperimento + ribassiNecessari,
    offertaMinima: offertaMinimaDopoRibassi(lotto.offertaMinima, ribasso, ribassiNecessari),
    soglia: cifraRientro,
  };
}

// ── Elenchi: filtri e ordine ───────────────────────────────────────────────────────────────────
// Lotti ed esiti arrivano già interi dal server (sono decine, non migliaia) e il triage si calcola
// in TypeScript: filtri e ordine stanno qui, provati, e l'indirizzo dice quali sono attivi.

export const ORDINI_LOTTI = ["asta", "termine", "minima", "euromq", "quando", "triage", "aggiornato"] as const;
export type OrdineLotti = (typeof ORDINI_LOTTI)[number];

interface LottoDaOrdinare {
  nome: string;
  dataAsta: string | null;
  termineOfferte: string | null;
  offertaMinima: number | null;
  euroMqMinima: number | null;
  quando: string | null;
  aggiornatoIl: string;
  triage: Pick<RisultatoTriageAsta, "colore" | "ribassiNecessari">;
}

/** Il posto nel triage: verdi, gialli, poi i grigi per ribassi necessari; chi non ha i conti in fondo. */
function pesoTriage(triage: LottoDaOrdinare["triage"]): number | null {
  switch (triage.colore) {
    case "verde":
      return 0;
    case "giallo":
      return 1;
    case "grigio":
      return triage.ribassiNecessari ?? RIBASSI_MASSIMI + 1;
    default:
      return null;
  }
}

/** I valori mancanti vanno sempre in fondo, in qualunque verso. */
function confronta(a: number | string | null, b: number | string | null, verso: Verso): number {
  if (a === null && b === null) return 0;
  if (a === null) return 1;
  if (b === null) return -1;
  const differenza = typeof a === "number" && typeof b === "number" ? a - b : String(a).localeCompare(String(b));
  return verso === "asc" ? differenza : -differenza;
}

function valoreLotto(lotto: LottoDaOrdinare, chiave: OrdineLotti): number | string | null {
  switch (chiave) {
    case "asta":
      return lotto.dataAsta;
    case "termine":
      return lotto.termineOfferte;
    case "minima":
      return lotto.offertaMinima;
    case "euromq":
      return lotto.euroMqMinima;
    case "quando":
      return lotto.quando;
    case "triage":
      return pesoTriage(lotto.triage);
    default:
      return lotto.aggiornatoIl;
  }
}

export function ordinaLotti<T extends LottoDaOrdinare>(lotti: readonly T[], chiave: OrdineLotti, verso: Verso): T[] {
  return [...lotti].sort(
    (a, b) => confronta(valoreLotto(a, chiave), valoreLotto(b, chiave), verso) || a.nome.localeCompare(b.nome, "it"),
  );
}

export interface FiltriLotti {
  triage?: ColoreTriage | undefined;
  stato?: StatoLotto | undefined;
  censimento?: Censimento | undefined;
}

export function filtraLotti<T extends { triage: { colore: ColoreTriage }; stato: StatoLotto; censimento: Censimento }>(
  lotti: readonly T[],
  filtri: FiltriLotti,
): T[] {
  return lotti.filter(
    (l) =>
      (!filtri.triage || l.triage.colore === filtri.triage) &&
      (!filtri.stato || l.stato === filtri.stato) &&
      (!filtri.censimento || l.censimento === filtri.censimento),
  );
}

export const ORDINI_ESITI = ["data", "sullabase", "euromq"] as const;
export type OrdineEsiti = (typeof ORDINI_ESITI)[number];

interface EsitoDaOrdinare {
  nome: string;
  dataAsta: string;
  esito: EsitoGara;
  analisi: { percentualeSullaBase: number | null; euroMq: number | null };
}

export function ordinaEsiti<T extends EsitoDaOrdinare>(esiti: readonly T[], chiave: OrdineEsiti, verso: Verso): T[] {
  const valore = (e: T): number | string | null =>
    chiave === "sullabase" ? e.analisi.percentualeSullaBase : chiave === "euromq" ? e.analisi.euroMq : e.dataAsta;
  return [...esiti].sort((a, b) => confronta(valore(a), valore(b), verso) || a.nome.localeCompare(b.nome, "it"));
}

export function filtraEsiti<T extends EsitoDaOrdinare>(esiti: readonly T[], filtri: { esito?: EsitoGara | undefined; anno?: string | undefined }): T[] {
  return esiti.filter((e) => (!filtri.esito || e.esito === filtri.esito) && (!filtri.anno || e.dataAsta.startsWith(`${filtri.anno}-`)));
}

/** Gli anni con almeno un esito, dal più recente: le scelte del filtro. */
export function anniDegliEsiti(esiti: readonly { dataAsta: string }[]): string[] {
  return [...new Set(esiti.map((e) => e.dataAsta.slice(0, 4)))].filter((a) => /^\d{4}$/.test(a)).sort().reverse();
}

/** La pagina da mostrare: mai oltre l'ultima (un indirizzo vecchio dopo un filtro). */
export function paginaValida(pagina: number, totale: number, perPagina: number): number {
  const ultima = Math.max(1, Math.ceil(totale / perPagina));
  return Math.min(Math.max(1, Math.trunc(pagina)), ultima);
}

export function righeDellaPagina<T>(righe: readonly T[], pagina: number, perPagina: number): T[] {
  const inizio = (paginaValida(pagina, righe.length, perPagina) - 1) * perPagina;
  return righe.slice(inizio, inizio + perPagina);
}

// ── Calendario ──────────────────────────────────────────────────────────────────────────────────

export const TIPI_SCADENZA = ["termine", "visita_entro", "visita", "gara", "mossa"] as const;
export type TipoScadenza = (typeof TIPI_SCADENZA)[number];

export const NOMI_SCADENZA: Record<TipoScadenza, { etichetta: string; plurale: string }> = {
  termine: { etichetta: "Termine per le offerte", plurale: "Termini per le offerte" },
  visita_entro: { etichetta: "Ultimo giorno per chiedere la visita", plurale: "Visite da chiedere" },
  visita: { etichetta: "Visita fissata", plurale: "Visite fissate" },
  gara: { etichetta: "Gara", plurale: "Gare" },
  mossa: { etichetta: "Prossima mossa", plurale: "Prossime mosse" },
};

/** I giorni «in evidenza» del calendario: da oggi ai prossimi 30. */
export const GIORNI_IN_EVIDENZA = 30;

const MESE = /^(\d{4})-(0[1-9]|1[0-2])$/;
const GIORNO = /^(\d{4})-(\d{2})-(\d{2})$/;

/** 'AAAA-MM' se il testo è un mese valido, se no null (un indirizzo scritto a mano). */
export function meseValido(testo: string | null | undefined): string | null {
  return testo && MESE.test(testo) ? testo : null;
}

/** Il mese `delta` mesi dopo (o prima, se negativo). */
export function spostaMese(mese: string, delta: number): string {
  const parti = MESE.exec(mese);
  if (!parti) return mese;
  const indice = Number(parti[1]) * 12 + (Number(parti[2]) - 1) + delta;
  const anno = Math.floor(indice / 12);
  return `${String(anno).padStart(4, "0")}-${String(indice - anno * 12 + 1).padStart(2, "0")}`;
}

/** Un giorno 'AAAA-MM-GG' più `giorni` giorni di calendario. */
export function aggiungiGiorni(giorno: string, giorni: number): string {
  const parti = GIORNO.exec(giorno);
  if (!parti) return giorno;
  const data = new Date(Date.UTC(Number(parti[1]), Number(parti[2]) - 1, Number(parti[3]) + giorni));
  return data.toISOString().slice(0, 10);
}

/** I mesi da proporre nel filtro: da `primo` a `ultimo` compresi, al massimo 36. */
export function mesiTra(primo: string, ultimo: string): string[] {
  const mesi: string[] = [];
  for (let mese = primo; mese <= ultimo && mesi.length < 36; mese = spostaMese(mese, 1)) mesi.push(mese);
  return mesi;
}

// ── Indirizzi ──────────────────────────────────────────────────────────────────────────────────

/** Dove tornare dopo un comando: solo una pagina delle aste; il resto porta al ripiego. */
export function ritornoSicuro(torna: string | null | undefined, ripiego: string): string {
  if (!torna || torna.length > 500) return ripiego;
  // (caratteri di controllo e barre rovesciate cercati apposta)
  if (/[\u0000-\u001f\\]/.test(torna)) return ripiego;
  const percorso = torna.split(/[?#]/)[0] ?? "";
  return percorso === "/aste" || percorso.startsWith("/aste/") ? torna : ripiego;
}

/** Il link dell'avviso, solo se è un indirizzo web: niente javascript: e simili in un href. */
export function linkEsterno(link: string | null | undefined): string | null {
  return link && /^https?:\/\/[^\s]+$/i.test(link) ? link : null;
}

/** Il sito dell'avviso, corto: «pvp.giustizia.it». */
export function sitoDi(link: string): string {
  try {
    return new URL(link).hostname.replace(/^www\./, "");
  } catch {
    return "Avviso";
  }
}

/** «RGE 123/2024 · lotto 2»: la procedura come nell'avviso. Null se non c'è niente. */
export function testoProcedura(lotto: { rge: string | null; numeroLotto: string | null }): string | null {
  const parti = [lotto.rge ? `RGE ${lotto.rge}` : null, lotto.numeroLotto ? `lotto ${lotto.numeroLotto}` : null].filter(Boolean);
  if (parti.length === 0) return null;
  const testo = parti.join(" · ");
  return testo.charAt(0).toUpperCase() + testo.slice(1);
}

// ── Date ────────────────────────────────────────────────────────────────────────────────────────

const PARTI_ROMA = new Intl.DateTimeFormat("it-IT", {
  timeZone: FUSO,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});

/** Un istante (ISO) come lo vuole un campo data e ora: 'AAAA-MM-GGTHH:MM', ora di Roma. */
export function perCampoDataOra(istante: string | null | undefined): string {
  if (!istante) return "";
  const data = new Date(istante);
  if (Number.isNaN(data.getTime())) return "";
  const parti = Object.fromEntries(PARTI_ROMA.formatToParts(data).map((parte) => [parte.type, parte.value]));
  const { year, month, day, hour, minute } = parti;
  if (!year || !month || !day || !hour || !minute) return "";
  return `${year}-${month}-${day}T${hour}:${minute}`;
}

/** «2°» per il secondo esperimento: si legge come negli avvisi di vendita. */
export function ordinale(numero: number): string {
  return `${numero}°`;
}
