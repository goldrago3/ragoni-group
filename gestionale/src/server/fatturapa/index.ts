// Fattura elettronica (FatturaPA, formato FPR12): generazione dell'XML di una fattura attiva e
// validazione con lo schema ufficiale. Solo server: la validazione legge lo schema dal disco.
//
//   const { xml, nomeFile, avvisi } = generaFatturaPA(fattura, cedente);
//   const { valida, errori } = await validaFatturaPA(xml);
//
// L'invio allo SDI è in src/server/sdi.
import "server-only";

export { controllaFattura, generaFatturaPA } from "./genera";
export { codiceFiscaleValido, ibanValido, normalizzaIban, normalizzaPartitaIva, partitaIvaValida } from "./identificativi";
export * from "./tipi";
export { DIMENSIONE_MASSIMA, validaFatturaPA, type EsitoValidazione, type OpzioniValidazione } from "./valida";
