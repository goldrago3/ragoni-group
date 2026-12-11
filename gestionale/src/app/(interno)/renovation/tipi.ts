// I nomi dei campi dei moduli Renovation, come li legge chi corregge (riepilogo degli errori), e i
// nomi delle colonne nello storico. Stanno qui perché un file "use server" esporta solo funzioni
// asincrone: le costanti condivise tra azioni, moduli e pagine vanno a parte.

export const NOMI_CAMPI_CLIENTE: Readonly<Record<string, string>> = {
  modo: "Chi è",
  contattoId: "Persona in rubrica",
  nome: "Nome e cognome",
  nazionalita: "Nazionalità",
  telefono: "Telefono",
  email: "Email",
  linkedin: "LinkedIn",
  primoContatto: "Primo contatto",
  comeCiHaConosciuti: "Come ci ha conosciuti",
  partnerId: "Partner che l'ha segnalato",
  profilo: "Profilo",
  cosaCerca: "Cosa cerca",
  zona: "Zona",
  budget: "Budget",
  servizio: "Servizio",
  stato: "Stato",
  prossimoPasso: "Prossimo passo",
  quando: "Quando",
  note: "Note interne",
};

export const NOMI_CAMPI_OFFERTA: Readonly<Record<string, string>> = {
  clienteId: "Cliente",
  data: "Data",
  validaFino: "Valida fino al",
  budgetLavori: "Budget lavori",
  prezzoVendita: "Prezzo di vendita",
  voci: "Voci del listino",
  note: "Note per il cliente",
};

export const NOMI_CAMPI_VOCE: Readonly<Record<string, string>> = {
  tipo: "Tipo di voce",
  voce: "Voce del listino",
  prezzoVendita: "Prezzo di vendita",
  servizio: "Servizio",
  descrizione: "Descrizione",
  importo: "Importo",
  scalabile: "Si scala dalla fee",
};

export const NOMI_CAMPI_INCARICO: Readonly<Record<string, string>> = {
  dataFirma: "Data della firma",
  budgetLavori: "Budget lavori",
  prezzoVendita: "Prezzo di vendita",
  scomputo: "Già pagato, da scalare",
  feeConcordata: "Fee concordata",
  cantiereId: "Cantiere",
  contrattoId: "Contratto",
  note: "Note per il cliente",
};

export const NOMI_CAMPI_TRANCHE: Readonly<Record<string, string>> = {
  descrizione: "Descrizione",
  importo: "Importo",
  scadenza: "Scadenza",
};

export const NOMI_STORICO_CLIENTE: Readonly<Record<string, string>> = {
  primo_contatto: "Primo contatto",
  come_ci_ha_conosciuti: "Come ci ha conosciuti",
  partner_id: "Partner",
  profilo: "Profilo",
  cosa_cerca: "Cosa cerca",
  zona: "Zona",
  budget: "Budget",
  servizio: "Servizio",
  stato: "Stato",
  prossimo_passo: "Prossimo passo",
  quando: "Quando",
  note: "Note interne",
};

export const NOMI_STORICO_OFFERTA: Readonly<Record<string, string>> = {
  numero: "Numero",
  data: "Data",
  valida_fino: "Valida fino al",
  stato: "Stato",
  budget_lavori: "Budget lavori",
  imponibile: "Imponibile",
  note: "Note per il cliente",
};

export const NOMI_STORICO_INCARICO: Readonly<Record<string, string>> = {
  servizio: "Servizio",
  data_firma: "Data della firma",
  budget_lavori: "Budget lavori",
  prezzo_vendita: "Prezzo di vendita",
  fee_calcolata: "Fee di listino",
  scomputo: "Già pagato, scalato",
  fee_concordata: "Fee concordata",
  stato: "Stato",
  cantiere_id: "Cantiere",
  contratto_id: "Contratto",
  note: "Note per il cliente",
};
