// I nomi dei campi delle operazioni: per il riepilogo degli errori dei moduli (nomi dei campi del
// modulo) e per lo storico (nomi delle colonne del database). Stanno qui perché azioni.ts è un
// file "use server" ed esporta solo funzioni asincrone.

/** Colonne di operazioni, gate, unità, attività e ripartizioni, come le scrive lo storico. */
export const NOMI_COLONNE: Record<string, string> = {
  stato: "Stato",
  struttura: "Struttura",
  tipo: "Tipo",
  data_offerta: "Data dell'offerta",
  importo_offerta: "Importo offerto",
  data_preliminare: "Data del preliminare",
  data_acquisto: "Data del rogito",
  prezzo_acquisto: "Prezzo d'acquisto",
  data_chiusura: "Data di chiusura",
  durata_prevista_mesi: "Durata prevista (mesi)",
  note: "Note",
  gate: "Gate",
  responsabile_id: "Responsabile",
  chiuso_da: "Chiuso da",
  chiuso_il: "Chiuso il",
  nome: "Nome",
  mq: "Superficie",
  prezzo_atteso: "Prezzo atteso",
  prezzo_listino: "Prezzo di listino",
  prezzo_vendita: "Prezzo di vendita",
  acquirente_id: "Acquirente",
  data_proposta: "Data della proposta",
  data_rogito: "Data del rogito",
  titolo: "Titolo",
  fase: "Fase",
  inizio: "Inizio",
  fine: "Fine",
  completamento: "Completamento",
  versione: "Versione",
  ricavi: "Ricavi",
  costi: "Costi",
  utile: "Utile",
  approvata_il: "Approvata il",
  approvata_da: "Approvata da",
};

export const NOMI_CAMPI_NUOVA: Record<string, string> = {
  bene: "Immobile",
  struttura: "Struttura",
  tipo: "Tipo di operazione",
  durataPrevistaMesi: "Durata prevista",
  note: "Note",
};

export const NOMI_CAMPI_DATI: Record<string, string> = {
  struttura: "Struttura",
  tipo: "Tipo di operazione",
  durataPrevistaMesi: "Durata prevista",
  dataOfferta: "Data dell'offerta",
  importoOfferta: "Importo offerto",
  dataPreliminare: "Data del preliminare",
  dataAcquisto: "Data del rogito",
  prezzoAcquisto: "Prezzo d'acquisto",
  dataChiusura: "Data di chiusura",
  note: "Note",
};

export const NOMI_CAMPI_STATO: Record<string, string> = {
  verso: "Nuovo stato",
  dataOfferta: "Data dell'offerta",
  importoOfferta: "Importo offerto",
  dataPreliminare: "Data del preliminare",
  dataAcquisto: "Data del rogito",
  prezzoAcquisto: "Prezzo d'acquisto",
  dataChiusura: "Data di chiusura",
  motivo: "Motivo",
};

export const NOMI_CAMPI_GATE: Record<string, string> = {
  stato: "Stato del gate",
  responsabileId: "Chi lo chiude",
  note: "Note",
};

export const NOMI_CAMPI_ATTIVITA: Record<string, string> = {
  titolo: "Attività",
  fase: "Fase",
  inizio: "Inizio",
  fine: "Fine",
  completamento: "Completamento",
  stato: "Stato",
  responsabileId: "Responsabile",
  note: "Note",
};

export const NOMI_CAMPI_UNITA: Record<string, string> = {
  nome: "Nome dell'unità",
  mq: "Superficie",
  prezzoAtteso: "Prezzo atteso",
  prezzoListino: "Prezzo di listino",
  stato: "Stato",
  prezzoVendita: "Prezzo di vendita",
  acquirenteId: "Acquirente",
  dataProposta: "Data della proposta",
  dataPreliminare: "Data del compromesso",
  dataRogito: "Data del rogito",
  note: "Note",
};
