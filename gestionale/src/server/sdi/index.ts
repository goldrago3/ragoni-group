// Invio delle fatture elettroniche allo SDI tramite un intermediario (per ora solo simulato).
//
//   const sdi = scegliInvioSdi();                         // da SDI_FORNITORE, «finto» se manca
//   const { identificativo, stato } = await sdi.invia({ xml, nomeFile });
//   const esito = await sdi.stato(identificativo);       // { stato, ricevute }
//   const statoFattura = statoFatturaDopoInvio(esito.stato, fattura.stato); // per fatture.stato
import "server-only";

export { creaSdiFinto, type OpzioniSdiFinto } from "./finto";
export { INTERMEDIARI_PREVISTI, scegliInvioSdi, sdiFinto, type OpzioniScelta } from "./scegli";
export { STATI_FATTURA, statoFatturaDopoInvio, type StatoFattura } from "./stati";
export * from "./tipi";
