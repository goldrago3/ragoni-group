// Le regole del modulo Aste che servono a tutti: pagine, moduli nel browser e server
// (src/server/moduli/aste.ts). I valori ammessi sono gli stessi dei check del database
// (migrazione 0006); ognuno ha il suo nome in italiano e il suo tono. Qui stanno anche il triage
// in parole e i due conti di legge che il motore non ha ancora: offerta minima dalla base e base
// dopo un ribasso, con le frazioni sempre dai parametri. Niente database e niente React.
import { arrotonda, RIBASSI_MASSIMI, type ColoreTriage, type RisultatoTriageAsta } from "@/conti";
import { FUSO } from "@/lib/formato";
import type { Tono } from "@/ui";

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
  promosso: { etichetta: "Promosso", tono: "neutro" },
  watchlist: { etichetta: "Watchlist", tono: "attenzione" },
  scartato: { etichetta: "Scartato", tono: "spento" },
  chiuso: { etichetta: "Chiuso", tono: "spento" },
};

/** Come si può nascere: un lotto chiuso o scartato non si crea, ci si arriva. */
export const CENSIMENTI_INIZIALI = ["nuovo", "promosso", "watchlist"] as const satisfies readonly Censimento[];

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

export const COSE_FATTE = ["niente", "studiato", "visitato", "offerta", "gara"] as const;
export type CosaFatta = (typeof COSE_FATTE)[number];
export const NOMI_COSA_FATTA: Record<CosaFatta, string> = {
  niente: "Niente",
  studiato: "Studiato",
  visitato: "Visitato",
  offerta: "Offerta depositata",
  gara: "Gara",
};

/** Dopo un'asta senza aggiudicazione: il lotto resta tra i vivi, va in watchlist o si chiude. */
export const SEGUITI = ["vivi", "watchlist", "chiudi"] as const;
export type Seguito = (typeof SEGUITI)[number];
export const NOMI_SEGUITO: Record<Seguito, string> = {
  vivi: "Resta tra i lotti vivi, col prossimo esperimento",
  watchlist: "Va in watchlist, col prossimo esperimento",
  chiudi: "Si chiude: non lo seguiamo più",
};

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

// ── Conti di legge ─────────────────────────────────────────────────────────────────────────────
// Il motore (@/conti) ha il triage ma non questi due prodotti: stanno qui finché non ci arrivano.

function frazioneValida(valore: number | null | undefined, { inclusoUno }: { inclusoUno: boolean }): valore is number {
  return typeof valore === "number" && Number.isFinite(valore) && valore > 0 && (inclusoUno ? valore <= 1 : valore < 1);
}

/**
 * L'offerta minima di un esperimento: il prezzo base per la frazione dei parametri (per legge
 * tre quarti, art. 571 c.p.c.), al centesimo. Null se manca la base o il parametro.
 */
export function offertaMinimaDaBase(base: number | null | undefined, frazione: number | null | undefined): number | null {
  if (typeof base !== "number" || !Number.isFinite(base) || base <= 0) return null;
  if (!frazioneValida(frazione, { inclusoUno: true })) return null;
  return arrotonda(base * frazione, 2);
}

/**
 * Il prezzo base dell'esperimento dopo un'asta deserta: ribassato della frazione dei parametri
 * (fino a un quarto, art. 591 c.p.c.), al centesimo. Null se manca la base o il parametro.
 */
export function baseDopoRibasso(base: number | null | undefined, ribasso: number | null | undefined): number | null {
  if (typeof base !== "number" || !Number.isFinite(base) || base <= 0) return null;
  if (!frazioneValida(ribasso, { inclusoUno: false })) return null;
  return arrotonda(base * (1 - ribasso), 2);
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
