// Il caso inventato delle prove del modulo dei conti (modulo, risultato, database). Serve solo alle
// prove: nessuna pagina lo importa.
// È l'«Esempio A» di src/conti/prove/accettazione.esempio.json (un trilocale diviso in due, privato
// seconda casa senza rendita), scritto nella forma in cui il gestionale salva un calcolo. Gli attesi
// non vengono dal motore: sono quelli del file di accettazione, calcolati da una replica indipendente
// delle formule del foglio «Calcolo ROI». Nomi e numeri di fantasia: il repository è pubblico.
import { PARAMETRI_ESEMPIO, type InputCalcoloRoi, type InputCessionePreliminare, type ParametriCalcoloRoi } from "@/conti";
import esempio from "@/conti/prove/accettazione.esempio.json";
import { nomeCampo, type ValoriModulo } from "./modulo";

/** I dati del calcolo come li salva il modulo: un numero solo dove TARGET e BEST sono uguali. */
export const INPUT: InputCalcoloRoi = {
  immobile: "Comune Prova - Via Finta 1 (Centro)",
  link: null,
  unitaIniziali: [{ nome: "Trilocale", mq: 118 }],
  unitaFinali: [
    { nome: "Bilocale A", mq: 64, prezzo: 203000, prezzoMigliore: null },
    { nome: "Bilocale B", mq: 54, prezzo: 151000, prezzoMigliore: null },
  ],
  superfici: { commerciali: 118, netti: null, balconi: null, lordi: null, giardino: null },
  regime: "privato_seconda_casa",
  renditaCatastale: null,
  canale: "mercato_libero",
  prezzoAcquisto: 148000,
  durataMesi: { target: 12, migliore: 10 },
  notaioOneriAsta: 2500,
  opere: 88000,
  imprevisti: { target: 9000, migliore: 6000 },
  tecnicoPratiche: 8000,
  altriCosti: {
    condominio: 1200,
    comuneCatasto: 600,
    costiMutuo: 0,
    utenzeVolture: 400,
    assicurazione: 300,
    avvocato: 0,
    stagingRenderPulizie: 1500,
    altroForfait: 1000,
  },
  parametri: null,
};

/** Le celle gialle della cessione del preliminare, inventate: il prezzo è quello dell'acquisto. */
export const CESSIONE: InputCessionePreliminare = { prezzoAcquisto: null, caparra: 15000, notaioRegistrazione: 1500, utileMinimo: 40000 };

/** I tre gruppi di parametri che il gestionale salva con un Calcolo ROI: qui quelli di esempio. */
export const PARAMETRI_ROI: ParametriCalcoloRoi = {
  calcolo: PARAMETRI_ESEMPIO.calcolo,
  vendite: PARAMETRI_ESEMPIO.vendite,
  imposte: PARAMETRI_ESEMPIO.imposte,
};

/** Le celle calcolate di uno scenario del foglio, con i nomi del file di accettazione. */
export interface AttesiScenario {
  vendita: number;
  imposte: number;
  provvigioneAcquisto: number;
  altriCosti: number;
  provvigioneVendita: number;
  oneriFinanziari: number;
  speseTotali: number;
  utileLordo: number;
  servono: number;
  roi: number;
  roeAnnuo: number;
  /** Come nella riga ESITO del foglio: PASSA, BORDERLINE, SOTTO TARGET. */
  esito: string;
}

export interface Attesi {
  target: AttesiScenario;
  best: AttesiScenario;
  offertaMax: number;
  prezzoLimite: number;
}

const caso = esempio.casi.find((voce) => voce.nome.startsWith("Esempio A"));
if (!caso) throw new Error("Nel file di accettazione manca l'Esempio A: le prove del modulo dei conti partono da lì.");

/** I risultati attesi dell'Esempio A, dal file di accettazione. */
export const ATTESI = caso.attesi as unknown as Attesi;

/** Gli scarti ammessi dal file di accettazione: mezzo centesimo sugli importi, 1e-9 sui rapporti. */
export const TOLLERANZE = esempio.tolleranze;

/**
 * I campi che il modulo del browser manda per questi valori: nella schermata ogni cella ha per nome
 * il percorso del suo valore («voci.opere.target», «unitaFinali.1.prezzo»), e manda il testo
 * com'è scritto, all'italiana.
 */
export function campiInviati(valori: ValoriModulo): Record<string, string> {
  const campi: Record<string, string> = {};
  const visita = (nodo: unknown, percorso: readonly (string | number)[]) => {
    if (typeof nodo === "string") campi[nomeCampo(...percorso)] = nodo;
    else if (Array.isArray(nodo)) nodo.forEach((voce: unknown, indice) => visita(voce, [...percorso, indice]));
    else if (typeof nodo === "object" && nodo !== null) for (const [chiave, voce] of Object.entries(nodo)) visita(voce, [...percorso, chiave]);
  };
  visita(valori, []);
  return campi;
}
