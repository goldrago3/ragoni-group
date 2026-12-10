// Tipi e nomi condivisi tra le azioni (azioni.ts è un file "use server": esporta solo funzioni)
// e i componenti della modalità sopralluogo.
import type { StatoAzione } from "@/lib/moduli";

/** Il primo passo del caricamento di una foto: il link firmato per l'archivio e la ricevuta da confermare. */
export type PrenotazioneFoto = { ok: true; indirizzo: string; ricevuta: string } | { ok: false; messaggio: string };

/**
 * La conferma di una foto. `riparti`: non è un rifiuto, la foto va rifatta da capo (link nuovo,
 * nuovo invio) e il telefono ci riprova da solo: ricevuta scaduta, file non arrivato all'archivio.
 */
export type EsitoConferma = StatoAzione & { riparti?: boolean };

/** Il salvataggio del taccuino: com'è andata e l'ora dell'ultima modifica nel database. */
export type EsitoTaccuino = StatoAzione & { aggiornatoIl?: string };

/** I nomi dei campi del modulo di chiusura, per il riepilogo degli errori. */
export const NOMI_CAMPI_CHIUSURA = { inizio: "Inizio", fine: "Fine", giudizio: "Giudizio" } as const;

/** I nomi dei campi per lo storico delle modifiche del sopralluogo. */
export const NOMI_CAMPI_STORICO: Readonly<Record<string, string>> = {
  bene_id: "Immobile",
  quando: "Inizio",
  in_corso: "In corso",
  fine: "Fine",
  presenti: "Chi c'era",
  note: "Note",
  giudizio: "Giudizio",
  verifiche: "Check list rapida",
  autore_id: "Fatto da",
};

/** Le foto che si caricano in una volta: oltre, meglio dividere (il telefono tiene tutto in memoria). */
export const MASSIMO_FOTO_PER_VOLTA = 40;
