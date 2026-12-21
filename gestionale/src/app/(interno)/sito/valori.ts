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

// ---------------------------------------------------------------------------------------------
// Vetrina: immobili in vendita o in affitto e progetti fatti (migrazione 0002)

export const CONTRATTI = ["vendita", "affitto"] as const;
export type Contratto = (typeof CONTRATTI)[number];
export const NOMI_CONTRATTI: Record<Contratto, string> = { vendita: "Vendita", affitto: "Affitto" };

export const STATI_VETRINA = ["disponibile", "in_trattativa", "venduto", "affittato"] as const;
export type StatoVetrina = (typeof STATI_VETRINA)[number];
export const NOMI_STATI_VETRINA: Record<StatoVetrina, string> = {
  disponibile: "Disponibile",
  in_trattativa: "In trattativa",
  venduto: "Venduto",
  affittato: "Affittato",
};
export const TONI_STATI_VETRINA: Record<StatoVetrina, Tono> = {
  disponibile: "positivo",
  in_trattativa: "attenzione",
  venduto: "spento",
  affittato: "spento",
};

export const TIPI_VETRINA = ["appartamento", "casa", "villa", "locale_commerciale", "ufficio", "terreno", "box"] as const;
export type TipoVetrina = (typeof TIPI_VETRINA)[number];
export const NOMI_TIPI_VETRINA: Record<TipoVetrina, string> = {
  appartamento: "Appartamento",
  casa: "Casa",
  villa: "Villa",
  locale_commerciale: "Locale commerciale",
  ufficio: "Ufficio",
  terreno: "Terreno",
  box: "Box",
};

export const INTERVENTI = ["frazionamento", "cambio_destinazione_uso", "ristrutturazione_completa", "ristrutturazione_parziale"] as const;
export type Intervento = (typeof INTERVENTI)[number];
export const NOMI_INTERVENTI: Record<Intervento, string> = {
  frazionamento: "Frazionamento",
  cambio_destinazione_uso: "Cambio di destinazione d'uso",
  ristrutturazione_completa: "Ristrutturazione completa",
  ristrutturazione_parziale: "Ristrutturazione parziale",
};

/** L'indirizzo della pagina sul sito, dal titolo: «Bilocale in Via Roma» → «bilocale-in-via-roma». */
export function slugDa(testo: string): string {
  return testo
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 100)
    .replace(/-+$/g, "");
}

export const SLUG = /^[a-z0-9-]{1,120}$/;

/** Un numero nel campo di un modulo, all'italiana: 55.5 → «55,5»; mancante → vuoto. */
export function numeroNelCampo(n: number | null | undefined): string {
  return n === null || n === undefined ? "" : String(n).replace(".", ",");
}

/** Il momento di una foto di progetto: com'era, com'è venuto, o una della galleria. */
export const NOMI_MOMENTI = { galleria: "Galleria", prima: "Prima dei lavori", dopo: "Dopo i lavori" } as const;
