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

export const NOMI_CAMPI_IMPORTA: Record<string, string> = {
  file: "File",
  banca: "Banca",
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
  separatore: string;
  /** La riga delle intestazioni (da 0). */
  intestazione: number;
  /** Le prime righe del file, per scegliere quella delle intestazioni. */
  righeIniziali: { indice: number; testo: string }[];
  /** I nomi delle colonne, dalla riga delle intestazioni. */
  colonne: string[];
  mappatura: Mappatura;
  anteprima: RigaAnteprima[];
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
