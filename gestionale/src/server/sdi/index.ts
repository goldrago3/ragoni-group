// Invio delle fatture elettroniche allo SDI tramite un intermediario (per ora solo simulato).
//
//   const sdi = scegliInvioSdi();                         // da SDI_FORNITORE, «finto» se manca
//   const { identificativo, stato } = await sdi.invia({ xml, nomeFile });
//   const esito = await sdi.stato(identificativo);       // { stato, ricevute }
import "server-only";

export { creaSdiFinto, type OpzioniSdiFinto } from "./finto";
export { INTERMEDIARI_PREVISTI, scegliInvioSdi, type OpzioniScelta } from "./scegli";
export * from "./tipi";
