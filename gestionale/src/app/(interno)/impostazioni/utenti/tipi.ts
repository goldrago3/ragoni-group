// Nomi dei campi, descrizioni dei ruoli e stato del modulo d'invito (qui e non in azioni.ts: un
// file "use server" esporta solo funzioni).
import type { StatoAzione } from "@/lib/moduli";
import type { Ruolo } from "@/server/ruoli";

export const NOMI_CAMPI_INVITO = {
  email: "Email",
  nome: "Nome e cognome",
  ruolo: "Ruolo",
  lingua: "Lingua",
  contatto: "Scheda in rubrica",
} as const;

/** Che cosa vede chi ha il ruolo, in una riga: aiuta a scegliere. */
export const DESCRIZIONI_RUOLI: Readonly<Record<Ruolo, string>> = {
  amministratore: "Tutto, comprese impostazioni, dati riservati, parametri e Note mie.",
  socio: "Tutto il gestionale, tranne ciò che è solo dell'amministratore.",
  collaboratore: "Solo i cantieri a cui è assegnato: tecnico, direttore dei lavori, impresa.",
  investitore: "Area riservata: le sue posizioni e i documenti per gli investitori.",
  cliente: "Area riservata: il suo cantiere Renovation, offerte, incarichi e fatture.",
};

/** I ruoli che vedono i dati attraverso la scheda in rubrica: senza scheda non vedrebbero niente. */
export const RUOLI_CON_SCHEDA: readonly Ruolo[] = ["investitore", "cliente"];

export type StatoModuloInvito = StatoAzione & { invito?: { email: string; link: string } };
