// I nomi dei campi (per il riepilogo degli errori), gli stati dei moduli e i tipi che passano dal
// server al browser nella rubrica. Qui e non in azioni.ts: un file "use server" esporta solo
// funzioni async. Niente dati: solo forme.
import type { StatoAzione } from "@/lib/moduli";

export const NOMI_CAMPI_CONTATTO = {
  tipo: "Persona o società",
  nome: "Nome",
  categorie: "Categorie",
  telefono: "Telefono",
  email: "Email",
  pec: "PEC",
  sito: "Sito",
  linkedin: "LinkedIn",
  azienda: "Azienda o studio",
  ruoloAziendale: "Ruolo",
  partitaIva: "Partita IVA",
  codiceDestinatario: "Codice destinatario",
  indirizzo: "Indirizzo",
  cap: "CAP",
  comune: "Comune",
  provincia: "Provincia",
  nazione: "Nazione",
  nazionalita: "Nazionalità",
  note: "Note",
} as const;

export const NOMI_CAMPI_STORICO = { tipo: "Che cosa", testo: "Nota", quando: "Quando", riferimento: "Riguarda" } as const;

// «collegaA» e non «riferimento»: nella scheda c'è anche il modulo dello storico con il suo «Riguarda»,
// e gli id dei campi (campo-<nome>, a cui portano i link del riepilogo degli errori) devono essere unici.
export const NOMI_CAMPI_COLLEGAMENTO = { collegaA: "Immobile, operazione o cantiere", ruolo: "Ruolo", note: "Nota" } as const;

export const NOMI_CAMPI_RISERVATI = { codiceFiscale: "Codice fiscale", iban: "IBAN", documento: "Documento d'identità" } as const;

/** Le colonne di contatti come le legge chi guarda il registro della scheda. */
export const NOMI_STORICO_CONTATTO: Readonly<Record<string, string>> = {
  tipo: "Persona o società",
  nome: "Nome",
  categorie: "Categorie",
  telefono: "Telefono",
  email: "Email",
  pec: "PEC",
  sito: "Sito",
  linkedin: "LinkedIn",
  azienda: "Azienda",
  ruolo_aziendale: "Ruolo",
  partita_iva: "Partita IVA",
  codice_destinatario: "Codice destinatario",
  indirizzo: "Indirizzo",
  cap: "CAP",
  comune: "Comune",
  provincia: "Provincia",
  nazione: "Nazione",
  nazionalita: "Nazionalità",
  note: "Note",
  archiviato: "Archiviato",
  anonimizzato_il: "Dati cancellati il",
};

/** La persona che c'è già in rubrica (doppione), per mandare chi scrive alla sua scheda. */
export interface DoppioneContatto {
  id: string;
  nome: string;
  /** Con che cosa coincide: la regola di src/server/annunci.ts (email, poi telefono, poi nome). */
  per: "email" | "telefono" | "nome";
  azienda: string | null;
  telefono: string | null;
  email: string | null;
  categorie: string[];
  archiviato: boolean;
}

/** Lo stato del modulo del contatto: in più il doppione trovato, se c'è. */
export type StatoContatto = StatoAzione & { doppione?: DoppioneContatto };
export const STATO_CONTATTO: StatoContatto = {};

/** I dati riservati decifrati: vivono solo nel componente che li ha chiesti. */
export interface RiservatiInChiaro {
  codiceFiscale: string | null;
  iban: string | null;
  documento: string | null;
}
export type StatoRiservati = StatoAzione & { rivelati?: RiservatiInChiaro };
export const STATO_RISERVATI: StatoRiservati = {};

/**
 * Quali dati riservati ci sono, soltanto sì o no: per gli interni che non sono amministratori (i
 * soci), dalla funzione riservati_presenti (0038). Né il dato né le ultime cifre dell'IBAN.
 */
export interface RiservatiPresenti {
  codiceFiscale: boolean;
  iban: boolean;
  documento: boolean;
}

/** Quali dati riservati ci sono, senza il dato (e le ultime cifre dell'IBAN): solo per l'amministratore. */
export interface PresenzaRiservati {
  codiceFiscale: boolean;
  iban: boolean;
  documento: boolean;
  ibanFinale: string | null;
  aggiornatoIl: string | null;
}

/** I valori di partenza del modulo del contatto: testo come nei campi, le categorie in elenco. */
export interface ValoriContatto {
  tipo: string;
  nome: string;
  categorie: string[];
  telefono: string;
  email: string;
  pec: string;
  sito: string;
  linkedin: string;
  azienda: string;
  ruoloAziendale: string;
  partitaIva: string;
  codiceDestinatario: string;
  indirizzo: string;
  cap: string;
  comune: string;
  provincia: string;
  nazione: string;
  nazionalita: string;
  note: string;
}
