// Tipi e nomi condivisi tra le azioni (azioni.ts è "use server" ed esporta solo funzioni) e i
// componenti del sopralluogo.
import type { StatoAzione } from "@/lib/moduli";

/**
 * Lo stato dopo un salvataggio automatico (note, check list, chi c'era): uno StatoAzione con
 * l'ora del server, che il browser confronta con quella della pagina, e se riprovare ha senso.
 */
export type StatoSalvataggioAzione = StatoAzione & {
  aggiornatoIl?: string;
  /** L'errore non passa riprovando (dati non validi, sopralluogo eliminato, permesso). */
  definitivo?: boolean;
};

/** Il primo passo del caricamento diretto di una foto: il link firmato e la ricevuta. */
export type PrenotazioneFoto = { ok: true; indirizzo: string; ricevuta: string } | { ok: false; messaggio: string; definitivo: boolean };

/** Una foto arrivata: caricata dal server o confermata dopo l'invio diretto. */
export type EsitoFoto = { ok: true } | { ok: false; messaggio: string; definitivo: boolean };

/** I nomi dei campi di «Concludi», per il riepilogo degli errori. */
export const NOMI_CAMPI_CONCLUSIONE = { giudizio: "Giudizio", inizio: "Inizio", fine: "Fine" } as const;

/** I nomi delle colonne nello storico delle modifiche. */
export const NOMI_STORICO: Readonly<Record<string, string>> = {
  quando: "Inizio",
  fine: "Fine",
  stato: "Stato",
  note: "Note",
  verifiche: "Check list rapida",
  giudizio: "Giudizio",
  presenti: "Chi c'era",
};
