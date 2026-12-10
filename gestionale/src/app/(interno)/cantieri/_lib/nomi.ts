// Stati, ruoli e nomi del modulo Cantieri in un posto solo: li usano le pagine, i moduli nel
// browser, le azioni e le query. I valori sono quelli dei vincoli check del database
// (migrazioni 0005 e 0008): se cambiano là, vanno cambiati qui.
import type { Tono } from "@/ui";

interface Nome {
  etichetta: string;
  tono: Tono;
}

export const STATI_CANTIERE = ["preparazione", "in_corso", "sospeso", "chiuso"] as const;
export type StatoCantiere = (typeof STATI_CANTIERE)[number];
export const NOMI_STATI_CANTIERE: Record<StatoCantiere, Nome> = {
  preparazione: { etichetta: "In preparazione", tono: "neutro" },
  in_corso: { etichetta: "In corso", tono: "positivo" },
  sospeso: { etichetta: "Sospeso", tono: "attenzione" },
  chiuso: { etichetta: "Chiuso", tono: "spento" },
};

export const RUOLI_CANTIERE = ["tecnico", "direttore_lavori", "impresa"] as const;
export type RuoloCantiere = (typeof RUOLI_CANTIERE)[number];
export const NOMI_RUOLI_CANTIERE: Record<RuoloCantiere, string> = {
  tecnico: "Tecnico",
  direttore_lavori: "Direttore dei lavori",
  impresa: "Impresa",
};

export const STATI_PREVENTIVO = ["richiesto", "ricevuto", "scelto", "scartato"] as const;
export type StatoPreventivo = (typeof STATI_PREVENTIVO)[number];
export const NOMI_STATI_PREVENTIVO: Record<StatoPreventivo, Nome> = {
  richiesto: { etichetta: "Richiesto", tono: "neutro" },
  ricevuto: { etichetta: "Ricevuto", tono: "neutro" },
  scelto: { etichetta: "Scelto", tono: "positivo" },
  scartato: { etichetta: "Scartato", tono: "spento" },
};

export const STATI_SAL = ["bozza", "presentato", "approvato", "respinto", "pagato"] as const;
export type StatoSal = (typeof STATI_SAL)[number];
export const NOMI_STATI_SAL: Record<StatoSal, Nome> = {
  bozza: { etichetta: "Bozza", tono: "spento" },
  presentato: { etichetta: "Da approvare", tono: "attenzione" },
  approvato: { etichetta: "Approvato", tono: "positivo" },
  respinto: { etichetta: "Rimandato all'impresa", tono: "negativo" },
  pagato: { etichetta: "Pagato", tono: "positivo" },
};
/** I SAL che contano nei conti: approvati dal direttore dei lavori (e poi pagati). */
export const SAL_APPROVATI: readonly StatoSal[] = ["approvato", "pagato"];

export const STATI_VARIANTE = ["proposta", "approvata", "respinta"] as const;
export type StatoVariante = (typeof STATI_VARIANTE)[number];
export const NOMI_STATI_VARIANTE: Record<StatoVariante, Nome> = {
  proposta: { etichetta: "Proposta", tono: "attenzione" },
  approvata: { etichetta: "Approvata", tono: "positivo" },
  respinta: { etichetta: "Respinta", tono: "spento" },
};

export const STATI_PAGAMENTO = ["previsto", "pagato", "annullato"] as const;
export type StatoPagamento = (typeof STATI_PAGAMENTO)[number];
export const NOMI_STATI_PAGAMENTO: Record<StatoPagamento, Nome> = {
  previsto: { etichetta: "Previsto", tono: "neutro" },
  pagato: { etichetta: "Pagato", tono: "positivo" },
  annullato: { etichetta: "Annullato", tono: "spento" },
};

export const PAGATORI = ["cliente", "ragoni"] as const;
export type Pagatore = (typeof PAGATORI)[number];
export const NOMI_PAGATORI: Record<Pagatore, string> = {
  cliente: "Il cliente",
  ragoni: "Ragoni (nostra operazione)",
};

export const STATI_ATTIVITA = ["da_fare", "in_corso", "fatta", "bloccata"] as const;
export type StatoAttivita = (typeof STATI_ATTIVITA)[number];
export const NOMI_STATI_ATTIVITA: Record<StatoAttivita, Nome> = {
  da_fare: { etichetta: "Da fare", tono: "neutro" },
  in_corso: { etichetta: "In corso", tono: "attenzione" },
  fatta: { etichetta: "Fatta", tono: "positivo" },
  bloccata: { etichetta: "Bloccata", tono: "negativo" },
};

export const FONTI_PREZZO = ["preventivo", "fattura", "prezzario_regionale", "altro"] as const;
export type FontePrezzo = (typeof FONTI_PREZZO)[number];
export const NOMI_FONTI_PREZZO: Record<FontePrezzo, string> = {
  preventivo: "Preventivo",
  fattura: "Fattura",
  prezzario_regionale: "Prezzario regionale",
  altro: "Altro",
};

/** Le schede della scheda cantiere: ognuna è una pagina sotto /cantieri/[id]. */
export const SCHEDE_CANTIERE = [
  "riepilogo",
  "computo",
  "preventivi",
  "sal",
  "varianti",
  "pagamenti",
  "diario",
  "cronoprogramma",
  "documenti",
] as const;
export type SchedaCantiere = (typeof SCHEDE_CANTIERE)[number];
export const NOMI_SCHEDE: Record<SchedaCantiere, string> = {
  riepilogo: "Riepilogo",
  computo: "Computo",
  preventivi: "Preventivi",
  sal: "SAL",
  varianti: "Varianti",
  pagamenti: "Pagamenti",
  diario: "Diario",
  cronoprogramma: "Cronoprogramma",
  documenti: "Documenti",
};

/** L'indirizzo di una scheda del cantiere (solo id già controllati e nomi fissi). */
export function indirizzoCantiere(id: string, scheda: SchedaCantiere = "riepilogo"): string {
  return scheda === "riepilogo" ? `/cantieri/${id}` : `/cantieri/${id}/${scheda}`;
}

/** La pagina dello storico di una lavorazione del prezziario (la chiave va nell'indirizzo, codificata). */
export function indirizzoLavorazione(chiave: string): string {
  return `/cantieri/prezziario/lavorazione?${new URLSearchParams({ chiave }).toString()}`;
}

/** La frase che spiega il ruolo di Ragoni Renovation: va dove si parla di soldi dei lavori. */
export const TESTO_CONSULENTE =
  "Ragoni Renovation è consulente: imprese e direttore dei lavori lavorano e fatturano direttamente al cliente. Ragoni Renovation non incassa né paga i lavori.";
