// API pubblica del motore dei conti: si importa da "@/conti".
// TypeScript puro, gira identico nel browser e sul server. Le spiegazioni sono in LEGGIMI.md.

// Tipi comuni, numeri, date, scenari
export { ETICHETTA_STIMA_FISCALE, ETICHETTE_SCENARI_ROI, SCENARI, SCENARI_ROI } from "./tipi";
export type {
  Controllo,
  DataIso,
  EtichettaStimaFiscale,
  Importo,
  ImportoOPercentuale,
  LivelloControllo,
  PerScenario,
  PerScenarioRoi,
  Scenario,
  ScenarioRoi,
  ValoreScenari,
  ValoreScenariRoi,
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
export {
  espandiImporto,
  espandiImportoRoi,
  eValorePerScenario,
  eValorePerScenarioRoi,
  perOgniScenario,
  perOgniScenarioRoi,
  statoPerScenarioRoi,
  uguale,
  ugualeRoi,
} from "./scenari";
export { ciSonoErrori, TASSO_ANNUO_MASSIMO } from "./controlli";

// Parametri
export {
  completaParametriImposte,
  controllaParametriCalcoloRoi,
  controllaParametriMaxVeloce,
  controllaParametriRenovation,
  NOMI_REGIMI,
  parametriDelCalcolo,
  REGIMI_ACQUISTO,
  regolaDelRegime,
  scegliInVigore,
} from "./parametri";
export type {
  AccontoOpere,
  CodiceControlloParametri,
  ImpostaFissa,
  ParametriCalcolo,
  ParametriCalcoloRoi,
  ParametriConti,
  ParametriDelCalcolo,
  ParametriImposte,
  ParametriMaxVeloce,
  ParametriRenovation,
  ParametriUsati,
  ParametriVendite,
  RegimeAcquisto,
  RegolaImposteAcquisto,
  Scaglione,
} from "./parametri";
export { PARAMETRI_ESEMPIO } from "./parametri-esempio";

// Formule di base
export { annualizza, lavoriNonAnticipati, oneriFinanziari, roeAnnuo, roiDa, utileNetto } from "./formule";

// Imposte e vendite
export { calcolaImposteAcquisto, imposteSulPrezzo } from "./imposte";
export type { DatiImposteAcquisto, ImposteSulPrezzo, RisultatoImposte } from "./imposte";
export { calcolaVendite, prezzoListino, prezzoMigliore, prezzoPeggiore } from "./vendite";
export type { RisultatoVendite, UnitaFinale, VenditaUnita } from "./vendite";

// Calcolo ROI (definitivo), preventivo e cessione del preliminare
export {
  CANALI,
  calcolaRoi,
  esitoDaRoi,
  ETICHETTE_ESITO,
  NOMI_ALTRI_COSTI,
  NOMI_VOCI_SPESA,
  VOCI_ALTRI_COSTI,
  VOCI_SPESA,
} from "./calcolo-roi";
export type {
  Canale,
  CodiceControlloRoi,
  ControlliFoglio,
  Esito,
  EsitoScenario,
  InputCalcoloRoi,
  RisultatoCalcoloRoi,
  RisultatoScenario,
  StatoAltriCosti,
  Superfici,
  UnitaIniziale,
  VoceAltriCosti,
  VoceSpesa,
} from "./calcolo-roi";
export { calcolaPreventivo, NOMI_VOCI_PREVENTIVO, VOCI_PREVENTIVO } from "./preventivo";
export type {
  CodiceControlloPreventivo,
  InputPreventivo,
  RisultatoPreventivo,
  ScenarioPreventivo,
  VocePreventivo,
} from "./preventivo";
export { calcolaCessionePreliminare } from "./cessione-preliminare";
export type {
  CodiceControlloCessione,
  InputCessionePreliminare,
  RisultatoCessionePreliminare,
  ScenarioCessione,
  SeLaCessioneSalta,
} from "./cessione-preliminare";

// Max veloce
export { calcolaMaxVeloce, formulaMaxVeloce } from "./max-veloce";
export type { CodiceControlloMaxVeloce, EstremoMaxVeloce, InputMaxVeloce, RisultatoMaxVeloce } from "./max-veloce";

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
