// Nomi dei campi, descrizioni dei permessi e stato del modulo dei token (qui e non in azioni.ts:
// un file "use server" esporta solo funzioni).
import type { StatoAzione } from "@/lib/moduli";
import type { IstruzioniMcp, PermessoToken } from "../_parti/valori";

export const NOMI_CAMPI_TOKEN = { nome: "Nome del token", permesso: "Permesso", durata: "Durata" } as const;

export const DESCRIZIONI_PERMESSI: Readonly<Record<PermessoToken, string>> = {
  lettura: "Claude legge e cerca, non cambia niente: la scelta giusta per domande e riepiloghi.",
  scrittura: "Claude può anche inserire e modificare, sempre con i tuoi permessi. Ogni scrittura finisce nel registro come «Claude (MCP)».",
};

/** Il token appena creato, con le istruzioni per collegare Claude: si mostra una volta sola. */
export interface TokenCreato extends IstruzioniMcp {
  token: string;
  nome: string;
  permesso: PermessoToken;
  scadeIl: string;
}

export type StatoModuloToken = StatoAzione & { creato?: TokenCreato };
