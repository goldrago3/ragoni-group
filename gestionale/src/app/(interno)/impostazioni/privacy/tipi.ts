// I nomi dei campi della conferma di cancellazione, per il riepilogo degli errori (qui e non in
// azioni.ts: un file "use server" esporta solo funzioni).
export const NOMI_CAMPI_CANCELLAZIONE = {
  letto: "Conferma di lettura",
  nome: "Nome della persona",
} as const;
