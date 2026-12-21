// Nomi dei campi e stato del modulo d'importazione: qui, non in azioni.ts ("use server").
import type { StatoAzione } from "@/lib/moduli";
import type { EsitoImportazione } from "@/server/moduli/importa";

export const NOMI_CAMPI_IMPORTA = { preset: "Che cosa importi", file: "Il file", testo: "Righe incollate" } as const;

export interface StatoImportaFoglio extends StatoAzione {
  esito?: EsitoImportazione;
  /** Il nome del file letto, o «righe incollate». */
  origine?: string;
}

export const STATO_IMPORTA_FOGLIO: StatoImportaFoglio = {};

/** File e testo incollato: fino a 4 MB, come il limite delle azioni (next.config.ts). */
export const DIMENSIONE_MASSIMA = 4 * 1024 * 1024;
