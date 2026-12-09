// Stato e nomi dei campi dei moduli della Pipeline. Stanno qui perché un file "use server" può
// esportare solo funzioni asincrone: tipi e costanti condivisi tra azioni e moduli vanno a parte.
import type { StatoAzione } from "@/lib/moduli";

/** Dopo «Aggiungi alla Pipeline»: oltre agli errori, l'eventuale immobile che c'è già. */
export interface StatoNuovoAnnuncio extends StatoAzione {
  doppione?: {
    beneId: string;
    codice: string;
    nome: string;
    per: "link" | "indirizzo";
    archiviato: boolean;
  };
}

export const STATO_NUOVO_ANNUNCIO: StatoNuovoAnnuncio = {};

/** Il nome di ogni campo come lo legge chi corregge (riepilogo degli errori). */
export const NOMI_CAMPI_ANNUNCIO: Record<string, string> = {
  link: "Link dell'annuncio",
  comune: "Comune",
  via: "Via",
  civico: "Civico",
  interno: "Interno",
  zona: "Zona",
  tipologia: "Tipologia",
  mq: "Superficie commerciale",
  occupazione: "Occupazione",
  prezzoRichiesto: "Prezzo richiesto",
  struttura: "Struttura",
  stato: "Stato",
  categoria: "Categoria",
  prossimaMossa: "Prossima mossa",
  quando: "Quando",
  fonte: "Fonte",
  contattoId: "Contatto in rubrica",
  contattoNome: "Nome del contatto",
  contattoTelefono: "Telefono del contatto",
  contattoEmail: "Email del contatto",
  noteMie: "Note mie",
};

/** L'id di un campo nella pagina: il riepilogo degli errori ci porta con un collegamento. */
export function idCampo(campo: string): string {
  return `campo-${campo}`;
}
