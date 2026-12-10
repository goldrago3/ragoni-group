// Stati dei moduli e nomi dei campi della rubrica. Stanno qui perché un file "use server" può
// esportare solo funzioni asincrone: tipi e costanti condivisi tra azioni e moduli vanno a parte.
import type { StatoAzione } from "@/lib/moduli";

/** Dopo «Salva» del nuovo contatto: oltre agli errori, la persona che c'è già (stessa regola del mercato e dell'MCP). */
export interface StatoNuovoContatto extends StatoAzione {
  doppione?: {
    id: string;
    nome: string;
    /** Trovata per email, per telefono (contano le cifre) o per nome senza recapiti diversi. */
    per: "email" | "telefono" | "nome";
    archiviato: boolean;
  };
}

export const STATO_NUOVO_CONTATTO: StatoNuovoContatto = {};

/** I dati riservati in chiaro, dopo «Mostra»: restano nella pagina, mai nell'indirizzo né in una cache. */
export interface DatiInChiaro {
  codiceFiscale: string | null;
  iban: string | null;
  documento: string | null;
}

export interface StatoRiservati extends StatoAzione {
  dati?: DatiInChiaro;
}

export const STATO_RISERVATI: StatoRiservati = {};

/** Il nome di ogni campo come lo legge chi corregge (riepilogo degli errori). */
export const NOMI_CAMPI_CONTATTO: Readonly<Record<string, string>> = {
  tipo: "Persona o società",
  nome: "Nome",
  categorie: "Categorie",
  telefono: "Telefono",
  email: "Email",
  pec: "PEC",
  sito: "Sito",
  linkedin: "LinkedIn",
  azienda: "Azienda",
  ruoloAziendale: "Ruolo in azienda",
  partitaIva: "Partita IVA",
  codiceDestinatario: "Codice destinatario",
  indirizzo: "Indirizzo",
  cap: "CAP",
  comune: "Comune",
  provincia: "Provincia",
  nazione: "Nazione",
  nazionalita: "Nazionalità",
  note: "Note",
};

/** I campi della scheda che stanno nella parte «Indirizzo e dati fiscali», chiusa nel modulo nuovo. */
export const CAMPI_ALTRI: readonly string[] = ["indirizzo", "cap", "comune", "provincia", "nazione", "nazionalita", "partitaIva", "codiceDestinatario"];

export const NOMI_CAMPI_STORICO: Readonly<Record<string, string>> = {
  tipo: "Com'è andato",
  testo: "Che cosa vi siete detti",
  quando: "Quando",
  riguarda: "Riguarda",
};

export const NOMI_CAMPI_COLLEGA: Readonly<Record<string, string>> = {
  destinazione: "Immobile, operazione o cantiere",
  ruolo: "Ruolo della persona",
  note: "Note",
};

export const NOMI_CAMPI_RISERVATI: Readonly<Record<string, string>> = {
  codiceFiscale: "Codice fiscale",
  iban: "IBAN",
  documento: "Documento d'identità",
};

/** Le colonne di contatti come le legge chi guarda lo storico delle modifiche (registro). */
export const NOMI_COLONNE_CONTATTI: Readonly<Record<string, string>> = {
  tipo: "Persona o società",
  nome: "Nome",
  categorie: "Categorie",
  telefono: "Telefono",
  email: "Email",
  pec: "PEC",
  sito: "Sito",
  linkedin: "LinkedIn",
  azienda: "Azienda",
  ruolo_aziendale: "Ruolo in azienda",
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
