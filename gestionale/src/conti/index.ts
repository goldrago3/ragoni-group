// API pubblica del motore dei conti: si importa da "@/conti".
// TypeScript puro, gira identico nel browser e sul server. Le spiegazioni sono in LEGGIMI.md.

// Tipi comuni, numeri, date, scenari
export { ETICHETTA_STIMA_FISCALE, SCENARI } from "./tipi";
export type {
  Controllo,
  DataIso,
  EtichettaStimaFiscale,
  Importo,
  ImportoOPercentuale,
  LivelloControllo,
  PerScenario,
  Scenario,
  ValoreScenari,
} from "./tipi";
export {
  arrotonda,
  arrotondaPerDifetto,
  arrotondaPerEccesso,
  centesimi,
  daCentesimi,
  dividi,
  inCentesimi,
  numeroValido,
  ripartisciCentesimi,
  sommaImporti,
  statoNumero,
} from "./numeri";
export type { StatoNumero } from "./numeri";
export { aggiungiMesi, componiData, confrontaDate, eDataIso, giorniNelMese, scomponiData } from "./date";
export type { PartiData } from "./date";
export { espandiImporto, eValorePerScenario, perOgniScenario, uguale } from "./scenari";
export { ciSonoErrori, TASSO_ANNUO_MASSIMO } from "./controlli";

// Parametri
export {
  controllaParametriCalcoloRoi,
  controllaParametriMaxVeloce,
  controllaParametriRenovation,
  NOMI_REGIMI,
  REGIMI_ACQUISTO,
  scegliInVigore,
} from "./parametri";
export type {
  AccontoOpere,
  CodiceControlloParametri,
  ImpostaFissa,
  ParametriCalcolo,
  ParametriCalcoloRoi,
  ParametriConti,
  ParametriImposte,
  ParametriMaxVeloce,
  ParametriRenovation,
  ParametriVendite,
  RegimeAcquisto,
  RegolaImposteAcquisto,
  Scaglione,
} from "./parametri";
export { PARAMETRI_ESEMPIO } from "./parametri-esempio";

// Formule di base
export { annualizza, lavoriNonAnticipati, oneriFinanziari, roeAnnuo, roiDa, utileNetto } from "./formule";

// Imposte e vendite
export { calcolaImposteAcquisto } from "./imposte";
export type { DatiImposteAcquisto, RisultatoImposte } from "./imposte";
export { calcolaVendite, prezzoListino, prezzoPeggiore } from "./vendite";
export type { RisultatoVendite, UnitaFinale, VenditaUnita } from "./vendite";

// Calcolo ROI
export {
  CANALI,
  calcolaRoi,
  esitoDaRoi,
  NOMI_ALTRI_COSTI,
  NOMI_VOCI_SPESA,
  VOCI_ALTRI_COSTI,
  VOCI_SOVRASCRIVIBILI,
  VOCI_SPESA,
} from "./calcolo-roi";
export type {
  Canale,
  CodiceControlloRoi,
  Esito,
  InputCalcoloRoi,
  RisultatoCalcoloRoi,
  RisultatoScenario,
  Superfici,
  UnitaIniziale,
  VoceAltriCosti,
  VoceSovrascrivibile,
  VoceSpesa,
} from "./calcolo-roi";
export { cercaUltimoSopraSoglia } from "./risolutore";
export type { OpzioniRicerca } from "./risolutore";

// Max veloce e cessione del preliminare
export { calcolaMaxVeloce, formulaMaxVeloce } from "./max-veloce";
export type { CodiceControlloMaxVeloce, EstremoMaxVeloce, InputMaxVeloce, RisultatoMaxVeloce } from "./max-veloce";
export { calcolaCessionePreliminare } from "./cessione-preliminare";
export type {
  CodiceControlloCessione,
  ContoCessione,
  CostoDenaroCessione,
  InputCessionePreliminare,
  RisultatoCessionePreliminare,
} from "./cessione-preliminare";

// Aste
export {
  analizzaEsitoAsta,
  baseDopoRibasso,
  euroMqAllaMinima,
  mediana,
  offertaMinimaDaBase,
  offertaMinimaDopoRibassi,
  prossimoEsperimento,
  RIBASSI_MASSIMI,
  statisticheEsitiAste,
  triageAsta,
} from "./aste";
export type {
  AnalisiEsitoAsta,
  ColoreTriage,
  DatiProssimoEsperimento,
  EsitoAsta,
  InputTriageAsta,
  RisultatoTriageAsta,
  StatisticheEsitiAste,
} from "./aste";

// Ragoni Renovation
export {
  compensoPartner,
  feeNetta,
  feeProgrammaInvestitori,
  feeProjectManagement,
  rientraNeiMesi,
  totaliConIva,
  tranche,
  vociListino,
} from "./renovation";
export type {
  CodiceControlloRenovation,
  CompensoPartner,
  DettaglioScaglione,
  RisultatoFeeNetta,
  RisultatoFeeProjectManagement,
  RisultatoTranche,
  TotaliConIva,
  VoceListino,
} from "./renovation";

// Ripartizione, cassa, investitori, consuntivo
export { FORMULE_PARTECIPAZIONE, ripartisciOperazione } from "./ripartizione";
export type {
  CodiceControlloRipartizione,
  CompensoGestione,
  FormulaPartecipazione,
  InputRipartizione,
  PartecipanteRipartizione,
  RigaRipartizione,
  RisultatoRipartizione,
} from "./ripartizione";
export {
  chiHaMessoCosa,
  effettoBanca,
  quadratura,
  saldiPerSalvadanaio,
  statoSalvadanaioOperazione,
  TIPI_MOVIMENTO,
  validaMovimento,
} from "./cassa";
export type {
  ApportoPersona,
  CodiceControlloMovimento,
  MovimentoCassa,
  Quadratura,
  Salvadanaio,
  StatoSalvadanaioOperazione,
  TipoMovimento,
} from "./cassa";
export { MESI_MASSIMI_PRESTITO, PERIODICITA_INTERESSI, pianoPrestito, rendimentoDaImporti, rendimentoPosizione } from "./investitori";
export type {
  CodiceControlloInvestitori,
  InputPianoPrestito,
  PeriodicitaInteressi,
  PianoPrestito,
  PosizioneInvestitore,
  RendimentoPosizione,
  RigaPiano,
} from "./investitori";
export { calcolaConsuntivo } from "./consuntivo";
export type { CodiceControlloConsuntivo, InputConsuntivo, PrevisioneConsuntivo, RisultatoConsuntivo } from "./consuntivo";
