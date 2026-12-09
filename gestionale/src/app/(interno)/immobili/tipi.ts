// I nomi dei campi dei moduli della scheda immobile, come li legge chi corregge (riepilogo degli
// errori). Stanno qui perché un file "use server" può esportare solo funzioni asincrone.

export const NOMI_CAMPI_IMMOBILE: Record<string, string> = {
  comune: "Comune",
  via: "Via",
  civico: "Civico",
  interno: "Interno",
  zona: "Zona",
  provincia: "Provincia",
  cap: "CAP",
  tipologia: "Tipologia",
  piano: "Piano",
  mqCommerciali: "Superficie commerciale",
  mqNetti: "Superficie netta",
  mqBalconi: "Balconi",
  mqLordi: "Superficie lorda",
  mqGiardino: "Giardino",
  unitaIniziali: "Unità",
  foglio: "Foglio",
  particella: "Particella",
  subalterno: "Subalterno",
  categoriaCatastale: "Categoria catastale",
  rendita: "Rendita catastale",
  occupazione: "Occupazione",
  link: "Link dell'annuncio",
  offertaMax: "Offerta max",
  prezzoLimite: "Prezzo limite",
};

export const NOMI_CAMPI_VOCE: Record<string, string> = {
  sezione: "Sezione",
  voce: "Voce",
  stato: "Stato",
  data: "Data",
  fornitore: "Chi la fornisce",
  documentoId: "Documento collegato",
  note: "Note",
};

export const NOMI_CAMPI_NOTE: Record<string, string> = {
  noteMie: "Note mie",
};
