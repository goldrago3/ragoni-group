// Le regole pure del sito pubblico dentro il gestionale: gli stati con cui si lavorano richieste
// e iscritti (gli stessi valori dei vincoli del database, migrazioni 0001 e 0009) e i loro nomi.
// Le usano le pagine, i moduli e il file server (src/server/moduli/sito.ts).
import type { Tono } from "@/ui";

export const STATI_RICHIESTA = ["nuova", "contattata", "in_corso", "chiusa", "spam"] as const;
export type StatoRichiesta = (typeof STATI_RICHIESTA)[number];
export const NOMI_STATI_RICHIESTA: Record<StatoRichiesta, string> = {
  nuova: "Nuova",
  contattata: "Contattata",
  in_corso: "In corso",
  chiusa: "Chiusa",
  spam: "Spam",
};
export const TONI_STATI_RICHIESTA: Record<StatoRichiesta, Tono> = {
  nuova: "attenzione",
  contattata: "neutro",
  in_corso: "neutro",
  chiusa: "positivo",
  spam: "spento",
};

export const TIPI_RICHIESTA = ["richiamata", "contatto", "vendita"] as const;
export type TipoRichiesta = (typeof TIPI_RICHIESTA)[number];
export const NOMI_TIPI_RICHIESTA: Record<TipoRichiesta, string> = {
  richiamata: "Richiamata",
  contatto: "Contatto",
  vendita: "Proposta di vendita",
};

export const NOMI_STATI_IMMOBILE_RICHIESTA: Record<string, string> = {
  da_ristrutturare: "Da ristrutturare",
  abitabile: "Abitabile",
  ristrutturato: "Ristrutturato",
  altro: "Altro",
};

export const STATI_ISCRITTO = ["nuovo", "contattato", "cliente", "archiviato"] as const;
export type StatoIscritto = (typeof STATI_ISCRITTO)[number];
export const NOMI_STATI_ISCRITTO: Record<StatoIscritto, string> = {
  nuovo: "Nuovo",
  contattato: "Contattato",
  cliente: "Cliente",
  archiviato: "Archiviato",
};
export const TONI_STATI_ISCRITTO: Record<StatoIscritto, Tono> = {
  nuovo: "attenzione",
  contattato: "neutro",
  cliente: "positivo",
  archiviato: "spento",
};

export const CERCO = ["entrambi", "vendita", "affitto"] as const;
export type Cerco = (typeof CERCO)[number];
export const NOMI_CERCO: Record<Cerco, string> = { entrambi: "Vendita e affitto", vendita: "Vendita", affitto: "Affitto" };

/** Iscritti: chi riceve ancora gli avvisi, chi ha revocato il consenso, tutti. */
export const CONSENSI = ["attivi", "disiscritti", "tutti"] as const;
export type Consenso = (typeof CONSENSI)[number];
export const NOMI_CONSENSI: Record<Consenso, string> = { attivi: "Iscritti", disiscritti: "Disiscritti", tutti: "Tutti" };

export const NOMI_LINGUE: Record<string, string> = { it: "Italiano", en: "Inglese" };

export const NOMI_CAMPI_LAVORA = { stato: "Stato", note: "Note" } as const;

/** Le note interne su una richiesta o un iscritto: al massimo 4.000 caratteri, come nel database. */
export const MASSIMO_NOTE = 4000;
