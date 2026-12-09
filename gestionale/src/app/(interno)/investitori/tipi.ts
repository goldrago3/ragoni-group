// I nomi dei campi dei moduli di soci e investitori, come li legge chi corregge (riepilogo degli
// errori). Stanno qui perché un file "use server" può esportare solo funzioni asincrone: tipi e
// costanti condivisi tra azioni e moduli vanno a parte.
import { campiStima, DESCRIZIONE_VOCI, VOCI_STIMA } from "./valori";

export const NOMI_CAMPI_POSIZIONE: Readonly<Record<string, string>> = {
  contattoId: "Persona",
  operazioneId: "Operazione",
  formula: "Formula",
  capitale: "Capitale",
  tassoAnnuo: "Tasso annuo",
  periodicitaInteressi: "Quando si pagano gli interessi",
  quotaUtile: "Quota dell'utile",
  tipoCompenso: "Compenso di gestione",
  compensoPercentuale: "Compenso in percentuale dell'utile",
  compensoFisso: "Compenso fisso",
  dataInizio: "Data di inizio",
  durataMesi: "Durata",
  contrattoId: "Contratto",
  note: "Note",
};

/** Data, nota e i due campi (peggiore e target) di ogni voce. */
export const NOMI_CAMPI_STIME: Readonly<Record<string, string>> = {
  data: "Data",
  nota: "Nota",
  ...Object.fromEntries(
    VOCI_STIMA.flatMap((voce) => {
      const nomi = campiStima(voce);
      const etichetta = DESCRIZIONE_VOCI[voce].etichetta;
      return [
        [nomi.peggiore, `${etichetta}: peggiore`],
        [nomi.target, `${etichetta}: target`],
      ];
    }),
  ),
};

export const NOMI_CAMPI_FLUSSO: Readonly<Record<string, string>> = {
  tipo: "Tipo",
  dataPrevista: "Data prevista",
  importoPrevisto: "Importo previsto",
  note: "Note",
  fatto: "Già fatto",
  dataEffettiva: "Data effettiva",
  importoEffettivo: "Importo effettivo",
};

export const NOMI_CAMPI_FATTO: Readonly<Record<string, string>> = {
  data: "Data",
  importo: "Importo",
};
