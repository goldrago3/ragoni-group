// I valori della scheda immobile come li scrive il database (migrazioni 0005 e 0006) e come li
// legge una persona: tipologie, canali, check list documentale con le sue voci tipiche, stati di
// lotti, operazioni, cantieri, calcoli e sopralluoghi. Funzioni pure, usate da pagine e prove.
import { formatoData, formatoDataOra, formatoOra } from "@/lib/formato";
import type { Tono } from "@/ui/tono";

export const TIPOLOGIE = [
  "appartamento",
  "casa",
  "villa",
  "locale_commerciale",
  "ufficio",
  "magazzino",
  "terreno",
  "box",
  "edificio",
  "altro",
] as const;
export type Tipologia = (typeof TIPOLOGIE)[number];
export const NOMI_TIPOLOGIE: Record<Tipologia, string> = {
  appartamento: "Appartamento",
  casa: "Casa",
  villa: "Villa",
  locale_commerciale: "Locale commerciale",
  ufficio: "Ufficio",
  magazzino: "Magazzino",
  terreno: "Terreno",
  box: "Box",
  edificio: "Edificio",
  altro: "Altro",
};

export const NOMI_CANALI: Record<string, string> = {
  mercato: "Mercato libero",
  asta: "Asta",
  cliente: "Cliente di Ragoni Renovation",
  altro: "Altro",
};

export const FONTI_MAX = ["veloce", "calcolo", "manuale"] as const;
export const NOMI_FONTI_MAX: Record<(typeof FONTI_MAX)[number], string> = {
  veloce: "dal max veloce",
  calcolo: "dal calcolo",
  manuale: "scritti a mano",
};

/**
 * Offerta max e prezzo limite venuti da un calcolo (completo o veloce) sono stime fatte con i
 * parametri in vigore: si mostrano con l'etichetta «stima». Quelli scritti a mano sono una scelta.
 */
export function maxStimato(fonteMax: string | null | undefined): boolean {
  return fonteMax === "calcolo" || fonteMax === "veloce";
}

// ---------------------------------------------------------------------------------------------
// Check list documentale

export const SEZIONI = ["catasto", "urbanistica", "provenienza", "impianti", "condominio", "fiscale"] as const;
export type Sezione = (typeof SEZIONI)[number];
export const NOMI_SEZIONI: Record<Sezione, string> = {
  catasto: "Catasto e identificazione",
  urbanistica: "Urbanistica e conformità",
  provenienza: "Provenienza e vincoli",
  impianti: "Impianti ed energia",
  condominio: "Condominio",
  fiscale: "Fiscale e contrattuale",
};

export const STATI_VOCE = ["da_chiedere", "richiesto", "ricevuto", "verificato", "problema", "non_serve"] as const;
export type StatoVoce = (typeof STATI_VOCE)[number];
export const NOMI_STATI_VOCE: Record<StatoVoce, string> = {
  da_chiedere: "Da chiedere",
  richiesto: "Richiesto",
  ricevuto: "Ricevuto",
  verificato: "Verificato",
  problema: "Problema",
  non_serve: "Non serve",
};
// Il giudizio c'è solo dove serve: verificato è a posto, problema va guardato, il resto è lavoro.
export const TONI_STATI_VOCE: Record<StatoVoce, Tono> = {
  da_chiedere: "neutro",
  richiesto: "neutro",
  ricevuto: "neutro",
  verificato: "positivo",
  problema: "negativo",
  non_serve: "spento",
};

/**
 * Le voci tipiche di ogni sezione, da creare con un comando sulla scheda. Sono un punto di
 * partenza: le voci che non servono si segnano «Non serve», quelle che mancano si aggiungono.
 */
export const VOCI_TIPICHE: Record<Sezione, readonly string[]> = {
  catasto: ["Visura catastale", "Planimetria catastale", "Estratto di mappa", "Elaborato planimetrico"],
  urbanistica: ["Ultimo titolo edilizio", "Accesso agli atti in Comune", "Agibilità", "Conformità urbanistica e catastale"],
  provenienza: ["Atto di provenienza", "Visura ipotecaria", "Servitù e vincoli"],
  impianti: [
    "APE (attestato di prestazione energetica)",
    "Conformità dell'impianto elettrico",
    "Conformità dell'impianto del gas",
    "Libretto della caldaia",
  ],
  condominio: ["Regolamento di condominio", "Spese ordinarie e arretrati", "Lavori straordinari deliberati", "Verbali delle ultime assemblee"],
  fiscale: ["Regime fiscale della vendita", "Proposta d'acquisto", "Bozza del preliminare"],
};

export interface AvanzamentoChecklist {
  totale: number;
  /** Verificate o segnate «Non serve»: non chiedono altro lavoro. */
  chiuse: number;
  problemi: number;
}

export function avanzamentoChecklist(voci: readonly { stato: string }[]): AvanzamentoChecklist {
  return {
    totale: voci.length,
    chiuse: voci.filter((v) => v.stato === "verificato" || v.stato === "non_serve").length,
    problemi: voci.filter((v) => v.stato === "problema").length,
  };
}

// ---------------------------------------------------------------------------------------------
// Aste, operazioni, cantieri, calcoli, sopralluoghi (in sola lettura sulla scheda)

export const NOMI_STATI_LOTTO: Record<string, string> = {
  da_studiare: "Da studiare",
  visita_da_chiedere: "Visita da chiedere",
  visita_fissata: "Visita fissata",
  visitato: "Visitato",
  offerta_in_preparazione: "Offerta in preparazione",
  offerta_depositata: "Offerta depositata",
  aggiudicato: "Aggiudicato",
  non_aggiudicato: "Non aggiudicato",
  rinviata: "Rinviata",
  abbandonato: "Abbandonato",
};

export const NOMI_CENSIMENTO: Record<string, string> = {
  nuovo: "Nuovo",
  promosso: "Lotto vivo",
  watchlist: "Da tenere d'occhio",
  scartato: "Scartato",
  chiuso: "Chiuso",
};

export const NOMI_MODALITA: Record<string, string> = {
  telematica: "Telematica",
  sincrona_mista: "Sincrona mista",
  presenza: "In presenza",
};

export const NOMI_STATI_OPERAZIONE: Record<string, string> = {
  da_offrire: "Da offrire",
  offerta_fatta: "Offerta fatta",
  accettata: "Accettata",
  acquistata: "Acquistata",
  in_lavori: "In lavori",
  in_vendita: "In vendita",
  chiusa: "Chiusa",
  abbandonata: "Abbandonata",
};

export const NOMI_STATI_CANTIERE: Record<string, string> = {
  preparazione: "In preparazione",
  in_corso: "In corso",
  sospeso: "Sospeso",
  chiuso: "Chiuso",
};

export const NOMI_RUOLI_COLLEGAMENTO: Record<string, string> = {
  agente: "Agente",
  venditore: "Venditore",
  proprietario: "Proprietario",
  delegato: "Delegato",
  custode: "Custode",
  notaio: "Notaio",
  impresa: "Impresa",
  impiantista: "Impiantista",
  tecnico: "Tecnico",
  direttore_lavori: "Direttore dei lavori",
  investitore: "Investitore",
  acquirente: "Acquirente",
  cliente: "Cliente",
  partner: "Partner",
  altro: "Altro",
};

export const NOMI_TIPI_CALCOLO: Record<string, string> = {
  veloce: "Max veloce",
  preventivo: "Preventivo",
  definitivo: "Definitivo",
};

export const ESITI_CALCOLO: Record<string, { nome: string; tono: Tono }> = {
  in_target: { nome: "In target", tono: "positivo" },
  borderline: { nome: "Borderline", tono: "attenzione" },
  sotto_target: { nome: "Sotto target", tono: "negativo" },
};

export const GIUDIZI_SOPRALLUOGO: Record<string, { nome: string; tono: Tono }> = {
  promosso: { nome: "Promosso", tono: "positivo" },
  dubbio: { nome: "Dubbio", tono: "attenzione" },
  bocciato: { nome: "Bocciato", tono: "negativo" },
};

/**
 * L'etichetta di un sopralluogo nella scheda: «In corso» finché non lo si conclude (non ha ancora
 * un giudizio, e «Senza giudizio» direbbe il falso), poi il giudizio, se c'è.
 */
export function statoSopralluogo(s: { inCorso: boolean; giudizio: string | null }): { nome: string; tono: Tono } {
  if (s.inCorso) return { nome: "In corso", tono: "attenzione" };
  return (s.giudizio ? GIUDIZI_SOPRALLUOGO[s.giudizio] : undefined) ?? { nome: "Senza giudizio", tono: "spento" };
}

/**
 * Gli orari di un sopralluogo, a Roma: «Iniziato alle 09:30» se è in corso, «Dalle 09:30 alle
 * 11:00» se concluso con l'ora di fine, «Fino al 08/12/2026, 10:00» se è finito un altro giorno;
 * null se la fine non c'è (i sopralluoghi scritti a cose fatte).
 */
export function orarioSopralluogo(s: { quando: string; fine: string | null; inCorso: boolean }): string | null {
  if (s.inCorso) return `Iniziato alle ${formatoOra(s.quando)}`;
  if (!s.fine) return null;
  if (formatoData(s.fine) !== formatoData(s.quando)) return `Fino al ${formatoDataOra(s.fine)}`;
  return `Dalle ${formatoOra(s.quando)} alle ${formatoOra(s.fine)}`;
}

/** I nomi leggibili dei campi, per lo storico delle modifiche. */
export const NOMI_CAMPI_BENE: Record<string, string> = {
  comune: "Comune",
  via: "Via",
  civico: "Civico",
  interno: "Interno",
  zona: "Zona",
  provincia: "Provincia",
  cap: "CAP",
  nome: "Nome",
  tipologia: "Tipologia",
  piano: "Piano",
  mq_commerciali: "Superficie commerciale",
  mq_netti: "Superficie netta",
  mq_balconi: "Balconi",
  mq_lordi: "Superficie lorda",
  mq_giardino: "Giardino",
  unita_iniziali: "Unità",
  foglio: "Foglio",
  particella: "Particella",
  subalterno: "Subalterno",
  categoria_catastale: "Categoria catastale",
  rendita: "Rendita catastale",
  occupazione: "Occupazione",
  link: "Link",
  offerta_max: "Offerta max",
  prezzo_limite: "Prezzo limite",
  fonte_max: "Fonte di max e limite",
  max_aggiornato_il: "Max aggiornato il",
  note_mie: "Note mie",
  canale: "Canale",
};

/** Le colonne della tabella annunci per lo storico (i campi dei moduli sono in mercato/tipi.ts). */
export const NOMI_COLONNE_ANNUNCIO: Record<string, string> = {
  contatto_id: "Contatto",
  prezzo_richiesto: "Prezzo richiesto",
  struttura: "Struttura",
  stato: "Stato",
  motivo: "Motivo",
  prossima_mossa: "Prossima mossa",
  quando: "Quando",
  categoria: "Categoria",
  fonte: "Fonte",
  archiviato_il: "Archiviato il",
  stato_prima: "Stato prima dell'archivio",
};

// ---------------------------------------------------------------------------------------------
// Indirizzi della scheda

const CODICE_BENE = /^[A-Z]{2}-[0-9]{3,}$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** «ML-031»: la scheda si apre anche dal codice breve (/immobili/ML-031). */
export function eCodiceBene(testo: string): boolean {
  return CODICE_BENE.test(testo);
}

export function eUuid(testo: string): boolean {
  return UUID.test(testo);
}

export function indirizzoScheda(id: string, ancora?: string): string {
  return ancora ? `/immobili/${id}#${ancora}` : `/immobili/${id}`;
}
