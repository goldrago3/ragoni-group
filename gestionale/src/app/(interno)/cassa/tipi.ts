// Nomi dei campi e forme dei dati che passano tra le azioni e i moduli della cassa. Qui e non in
// azioni.ts: un file "use server" esporta solo funzioni.
import type { StatoAzione } from "@/lib/moduli";

/** Il nome leggibile di ogni campo, per il riepilogo degli errori. */
export const NOMI_CAMPI_MOVIMENTO = {
  tipo: "Tipo",
  data: "Data",
  importo: "Importo",
  salvadanaio: "Salvadanaio",
  verso: "Verso quale salvadanaio",
  voce: "Voce",
  pagamento: "Pagamento",
  persona: "Persona",
  descrizione: "Descrizione",
  note: "Note",
  file: "Documento",
  tipoDocumento: "Tipo di documento",
} as const;

export const NOMI_CAMPI_SALVADANAIO = {
  tipo: "Tipo",
  persona: "Persona",
  operazione: "Operazione",
  nome: "Nome",
  budget: "Budget",
  attivo: "Aperto",
  note: "Note",
} as const;

export const NOMI_CAMPI_QUADRATURA = {
  data: "Data del controllo",
  saldoBanca: "Saldo della banca",
  note: "Note",
} as const;

/** Le colonne del registro attività, con il nome che si legge nello storico della scheda. */
export const NOMI_STORICO_MOVIMENTO = {
  data: "Data",
  salvadanaio_id: "Salvadanaio",
  tipo: "Tipo",
  verso_salvadanaio_id: "Verso quale salvadanaio",
  voce: "Voce",
  descrizione: "Descrizione",
  importo: "Importo",
  contatto_id: "Persona",
  fuori_banca: "Pagata di tasca",
  previsto: "Non ancora pagato",
  documento_id: "Documento",
  note: "Note",
} as const;

export const NOMI_STORICO_SALVADANAIO = {
  nome: "Nome",
  budget: "Budget",
  attivo: "Aperto",
  note: "Note",
} as const;

/** I valori di partenza del modulo di un movimento: testi, come nei campi. */
export interface ValoriMovimento {
  data: string;
  tipo: string;
  salvadanaio: string;
  verso: string;
  voce: string;
  persona: string;
  descrizione: string;
  importo: string;
  pagamento: string;
  note: string;
}

// ---------------------------------------------------------------------------------------------
// Importazione di un estratto conto

/** I separatori dei campi, come caratteri: il primo è il più comune nelle banche italiane. */
export const SEPARATORI_CSV = [";", ",", "\t"] as const;

/** Gli stessi separatori come scelte del modulo: un tab nel valore di un'opzione non arriva intatto. */
export const SEPARATORI = ["punto_virgola", "virgola", "tabulazione"] as const;
export type Separatore = (typeof SEPARATORI)[number];
export const CARATTERI_SEPARATORI: Record<Separatore, (typeof SEPARATORI_CSV)[number]> = {
  punto_virgola: ";",
  virgola: ",",
  tabulazione: "\t",
};
export const NOMI_SEPARATORI: Record<Separatore, string> = {
  punto_virgola: "Punto e virgola ( ; )",
  virgola: "Virgola ( , )",
  tabulazione: "Tabulazione",
};

export function codiceSeparatore(carattere: string): Separatore {
  return SEPARATORI.find((s) => CARATTERI_SEPARATORI[s] === carattere) ?? "punto_virgola";
}

/**
 * Separatore e riga delle intestazioni di una lettura: se cambiano, le colonne cambiano e la
 * mappatura si propone da capo; se restano, vale quella scelta a mano.
 */
export function chiaveLettura(separatore: string, intestazione: number): string {
  return `${codiceSeparatore(separatore)}|${intestazione}`;
}

/** Le colonne che si scelgono nel passo di mappatura. */
export const CAMPI_MAPPATURA = ["data", "valuta", "descrizione", "dettagli", "importo", "dare", "avere", "saldo"] as const;
export type CampoMappatura = (typeof CAMPI_MAPPATURA)[number];

export const NOMI_MAPPATURA: Record<CampoMappatura, string> = {
  data: "Data",
  valuta: "Data valuta",
  descrizione: "Descrizione",
  dettagli: "Altri dettagli",
  importo: "Importo con il segno",
  dare: "Dare (uscite)",
  avere: "Avere (entrate)",
  saldo: "Saldo",
};

/** Il nome del campo del modulo per ogni colonna: «colData», «colImporto»… */
export const CAMPI_COLONNA: Record<CampoMappatura, string> = {
  data: "colData",
  valuta: "colValuta",
  descrizione: "colDescrizione",
  dettagli: "colDettagli",
  importo: "colImporto",
  dare: "colDare",
  avere: "colAvere",
  saldo: "colSaldo",
};

/** Per ogni colonna, il numero della colonna nel file (da 0), o null se non c'è. */
export type Mappatura = Record<CampoMappatura, number | null>;

/**
 * L'impronta di una lettura: separatore, riga delle intestazioni e colonne scelte. Il modulo rimanda
 * quella dell'anteprima mostrata e il server importa solo se la lettura da salvare ha la stessa:
 * nessuna riga che nessuno ha visto.
 */
export function improntaLettura(l: { separatore: string; intestazione: number; mappatura: Mappatura }): string {
  return `${chiaveLettura(l.separatore, l.intestazione)}|${CAMPI_MAPPATURA.map((c) => l.mappatura[c] ?? "-").join(",")}`;
}

export const NOMI_CAMPI_IMPORTA: Record<string, string> = {
  file: "File",
  banca: "Banca",
  separatore: "Separatore",
  intestazione: "Riga delle intestazioni",
  saldoFinale: "Saldo finale",
  ...Object.fromEntries(CAMPI_MAPPATURA.map((c) => [CAMPI_COLONNA[c], `Colonna ${NOMI_MAPPATURA[c]}`])),
};

export interface RigaAnteprima {
  /** La riga nel file, da 1. */
  numero: number;
  data: string;
  valuta: string | null;
  descrizione: string;
  importo: number;
  saldo: number | null;
  /** Già importata con un altro estratto: si salta. */
  doppione: boolean;
}

/** Che cosa si è letto nel file: serve al passo di mappatura e all'anteprima. Niente è salvato. */
export interface AnalisiEstratto {
  nomeFile: string;
  /** Il carattere che separa i campi. */
  separatore: string;
  /** La riga delle intestazioni (da 0), -1 se il file comincia con i dati. */
  intestazione: number;
  /** Le prime righe del file, per scegliere quella delle intestazioni. */
  righeIniziali: { indice: number; testo: string }[];
  /** I nomi delle colonne, dalla riga delle intestazioni. */
  colonne: string[];
  mappatura: Mappatura;
  /** Le prime righe lette (l'anteprima non le mostra tutte). */
  anteprima: RigaAnteprima[];
  /** Le prime righe scartate, con il motivo. */
  scartate: { numero: number; motivo: string }[];
  conteggi: {
    lette: number;
    nuove: number;
    doppioni: number;
    scartate: number;
    entrate: number;
    uscite: number;
    dal: string | null;
    al: string | null;
    saldoFinale: number | null;
  };
}

export interface StatoImporta extends StatoAzione {
  analisi?: AnalisiEstratto;
}

export const STATO_IMPORTA: StatoImporta = {};
