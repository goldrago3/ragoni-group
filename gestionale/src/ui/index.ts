// Il sistema di componenti del gestionale. Si importa tutto da qui:
//
//   import { Guscio, IntestazionePagina, Tabella, Importo, type Colonna } from "@/ui";
//
// Fanno eccezione le funzioni che leggono o scrivono i cookie (messaggi flash):
//
//   import { MessaggioFlash, scriviFlash } from "@/ui/server";
//
// Istruzioni, regole e palette: src/ui/LEGGIMI.md. Campionario: /kit (solo in sviluppo).

export type { Lingua } from "@/lib/formato";
export { classi } from "./classi";

// Toni, soglie e parametri dell'indirizzo
export { PAROLE_TONO, parolaTono, TONI, tonoDaSoglie, tonoScadenza, type Soglie, type Tono } from "./tono";
export {
  conParametri,
  leggiOrdinamento,
  paginaDa,
  parametro,
  parametroTra,
  type ModificheParametri,
  type Ordinamento,
  type Parametri,
  type Verso,
} from "./url";

// Gusci e navigazione
export { Guscio, type AzioneEsci, type GuscioProps, type UtenteGuscio } from "./guscio/Guscio";
export { ModuloUscita, type ModuloUscitaProps } from "./guscio/ModuloUscita";
export {
  iniziali,
  NAVIGAZIONE,
  NOMI_RUOLI,
  PERCORSI_GUSCIO,
  RUOLI,
  voceAttiva,
  vociPerRuolo,
  vociRapide,
  type Ruolo,
  type SezioneMenu,
  type SezioneVisibile,
  type VoceMenu,
  type VoceVisibile,
} from "./navigazione";
export { AreaGuscio, type AreaGuscioProps, type PersonaArea } from "./area/AreaGuscio";
export type { ContatoreArea, ContatoriArea } from "./area/NavArea";
export { FornitoreLinguaArea, useLinguaArea } from "./area/LinguaArea";
export { DIZIONARIO_AREA, NOMI_LINGUE, paroleArea, type ChiaveArea } from "./area/dizionario";
export { PERCORSI_AREA, vociArea, type RuoloArea, type VoceArea } from "./area/navigazione";

// Pagina
export { BarraAzioni, IntestazionePagina, type BarraAzioniProps, type Briciola, type IntestazionePaginaProps } from "./IntestazionePagina";
export {
  Colonne,
  Fila,
  Pila,
  Riquadro,
  Sezione,
  type ColonneProps,
  type FilaProps,
  type PilaProps,
  type RiquadroProps,
  type SezioneProps,
} from "./contenitori";
export { Schede, type Scheda, type SchedeProps } from "./Schede";
export { Paginazione, type PaginazioneProps } from "./Paginazione";

// Comandi
export {
  Pulsante,
  type DimensionePulsante,
  type PulsanteBottoneProps,
  type PulsanteLinkProps,
  type PulsanteProps,
  type VariantePulsante,
} from "./Pulsante";
export { MenuAzioni, SeparatoreAzioni, VoceAzione, type MenuAzioniProps, type VoceAzioneProps } from "./MenuAzioni";
export { Dialogo, FinestraDialogo, type ApriDialogo, type DialogoProps, type FinestraDialogoProps } from "./Dialogo";

// Dati
export { Icona, Segno, SegnoMarchio, type IconaProps, type NomeIcona, type SegnoProps } from "./icone";
export { EtichettaBozza, EtichettaStato, EtichettaStima, TESTO_STIMA, type EtichettaStatoProps } from "./stato";
export {
  Assente,
  Data,
  DataRelativa,
  Importo,
  Numero,
  Percentuale,
  Superficie,
  type DataProps,
  type DataRelativaProps,
  type FormatoData,
  type GiudizioNumero,
  type ImportoProps,
  type NumeroProps,
  type PercentualeProps,
} from "./numeri";
export { GruppoKpi, Kpi, type GruppoKpiProps, type KpiProps } from "./Kpi";
export { Dato, ElencoDati, type DatoProps, type ElencoDatiProps } from "./ElencoDati";
export { Tabella, type Colonna, type TabellaProps, type TipoColonna } from "./Tabella";
export { Filtri, MenuOrdina, type FiltriProps, type FiltroAttivo, type MenuOrdinaProps } from "./Filtri";
export {
  BarraAvanzamento,
  GraficoBarre,
  Sparkline,
  type BarraAvanzamentoProps,
  type DatoGrafico,
  type FormatoValore,
  type GraficoBarreProps,
  type SparklineProps,
} from "./grafici";
export { Galleria, type Foto, type GalleriaProps } from "./Galleria";

// Avvisi
export { Avviso, Vuoto, type AvvisoProps, type TipoAvviso, type VuotoProps } from "./avvisi";
export { codificaFlash, COOKIE_FLASH, decodificaFlash, OPZIONI_COOKIE_FLASH, PARAMETRO_ESITO, type Flash } from "./flash";

// Moduli
export {
  AreaTesto,
  Campo,
  CampoData,
  CampoImporto,
  CampoNumero,
  Casella,
  GrigliaCampi,
  Gruppo,
  Interruttore,
  Scelta,
  Selezione,
  type AreaTestoProps,
  type CampoDataProps,
  type CampoImportoProps,
  type CampoNumeroProps,
  type CampoProps,
  type CasellaProps,
  type GruppoOpzioni,
  type GruppoProps,
  type InterruttoreProps,
  type LarghezzaCampo,
  type Opzione,
  type SceltaProps,
  type SelezioneProps,
} from "./campi";
export { CaricaFile, type CaricaFileProps } from "./CaricaFile";
