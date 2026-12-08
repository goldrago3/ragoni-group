// Campi e stato del modulo modello. Stanno qui perché un file "use server" può esportare solo
// funzioni asincrone: tipi e costanti condivisi tra azione e modulo vanno in un file a parte.

export const CAMPI = [
  "indirizzo",
  "comune",
  "zona",
  "piano",
  "ascensore",
  "tipologia",
  "superficie",
  "condizioni",
  "classe",
  "anno",
  "prezzo",
  "rivendita",
  "lavori",
  "mesi",
  "dataAnnuncio",
  "fonte",
  "link",
  "referente",
  "telefono",
  "note",
  "avvisoPrezzo",
] as const;

export type CampoImmobile = (typeof CAMPI)[number];

export interface StatoModulo {
  /** Messaggio di errore per campo: che cosa non va e come si corregge. */
  errori: Partial<Record<CampoImmobile, string>>;
  /** I valori inviati, per riempire di nuovo il modulo dopo un errore. */
  valori: Partial<Record<CampoImmobile, string>>;
}

export const STATO_INIZIALE: StatoModulo = { errori: {}, valori: { comune: "Cagliari", avvisoPrezzo: "1" } };

/** Il nome di ogni campo come lo legge chi corregge (riepilogo degli errori). */
export const NOMI_CAMPI: Record<CampoImmobile, string> = {
  indirizzo: "Indirizzo",
  comune: "Comune",
  zona: "Zona",
  piano: "Piano",
  ascensore: "Ascensore",
  tipologia: "Tipologia",
  superficie: "Superficie commerciale",
  condizioni: "Condizioni",
  classe: "Classe energetica",
  anno: "Anno di costruzione",
  prezzo: "Prezzo richiesto",
  rivendita: "Rivendita stimata",
  lavori: "Costo dei lavori",
  mesi: "Durata prevista",
  dataAnnuncio: "Data dell'annuncio",
  fonte: "Fonte",
  link: "Annuncio",
  referente: "Referente",
  telefono: "Telefono",
  note: "Note",
  avvisoPrezzo: "Avviso di prezzo",
};
