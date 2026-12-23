// Calcolo ROI preventivo: riproduce il foglio «Calcolo ROI preventivo» del template.
// È il conto veloce prima del sopralluogo: un prezzo d'acquisto, una durata, e per i due scenari
// (TARGET e BEST) la vendita e sette voci di spesa scritte a mano. Niente acconto opere, niente oneri
// finanziari, niente imposta sull'utile, niente offerta max: quelli sono del Definitivo.
import { avviso, ciSonoErrori, elenco, eOggetto, errore } from "./controlli";
import { esitoDaRoi, CANALI, type Canale, type Esito, type EsitoScenario } from "./calcolo-roi";
import { eDataIso } from "./date";
import { calcolaImposteAcquisto, messaggioSenzaRendita, type RisultatoImposte } from "./imposte";
import { dividi, numeroValido, statoNumero, type StatoNumero } from "./numeri";
import {
  controllaParametriCalcoloRoi,
  parametriDelCalcolo,
  REGIMI_ACQUISTO,
  regolaDelRegime,
  type ParametriCalcoloRoi,
  type ParametriDelCalcolo,
  type ParametriUsati,
  type RegimeAcquisto,
} from "./parametri";
import { espandiImportoRoi, perOgniScenarioRoi, statoPerScenarioRoi } from "./scenari";
import {
  ETICHETTA_STIMA_FISCALE,
  ETICHETTE_SCENARI_ROI,
  SCENARI_ROI,
  type Controllo,
  type DataIso,
  type EtichettaStimaFiscale,
  type Importo,
  type PerScenarioRoi,
  type ScenarioRoi,
  type ValoreScenariRoi,
} from "./tipi";

/** Le voci di spesa del preventivo scritte a mano, nell'ordine del foglio (righe 18-24). */
export const VOCI_PREVENTIVO = [
  "opere",
  "bagnoImpianti",
  "imprevisti",
  "puliziaApePratiche",
  "arretratiCondominio",
  "notaioFormalita",
  "altro",
] as const;
export type VocePreventivo = (typeof VOCI_PREVENTIVO)[number];

export const NOMI_VOCI_PREVENTIVO: Record<VocePreventivo, string> = {
  opere: "Opere / rinfrescata",
  bagnoImpianti: "Bagno, impianti, scaldabagno",
  imprevisti: "Imprevisti",
  puliziaApePratiche: "Pulizia, APE, pratiche",
  arretratiCondominio: "Arretrati condominio",
  notaioFormalita: "Compenso delegato / notaio e formalità",
  altro: "Altro",
};

export interface InputPreventivo {
  immobile?: string | null;
  link?: string | null;
  /** Prezzo d'acquisto: uno solo, uguale nei due scenari (cella C6). */
  prezzoAcquisto: number | null;
  /** Predefinito: privato, seconda casa. */
  regime?: RegimeAcquisto;
  renditaCatastale?: number | null;
  /** Predefinito: mercato libero. Alle aste la provvigione d'acquisto predefinita è zero. */
  canale?: Canale;
  /** Durata in mesi: una sola, uguale nei due scenari (cella C9). */
  durataMesi: number | null;
  /** Vendita totale: un numero vale nei due scenari, oppure uno per scenario (riga 12). */
  vendita: ValoreScenariRoi<number | null>;
  /** Le sette voci di spesa, ciascuna uguale nei due scenari o diversa per scenario. */
  voci?: Partial<Record<VocePreventivo, ValoreScenariRoi<Importo>>>;
  /** Del calcolo si possono cambiare le due provvigioni e le due soglie del ROI. */
  parametri?: Pick<ParametriDelCalcolo, "provvigioneAcquisto" | "provvigioneVendita" | "roiOffertaMax" | "roiPrezzoLimite"> | null;
}

export type CodiceControlloPreventivo =
  | "parametri_non_validi"
  | "dati_mancanti"
  | "dati_non_validi"
  | "durata_non_positiva"
  | "voci_non_compilate"
  | "importo_negativo"
  | "senza_rendita";

/** Uno scenario del preventivo (colonne G e H del foglio). «Null = non si sa», mai zero. */
export interface ScenarioPreventivo {
  scenario: ScenarioRoi;
  vendita: number | null;
  prezzoAcquisto: number | null;
  imposte: number | null;
  dettaglioImposte: RisultatoImposte | null;
  provvigioneAcquisto: number | null;
  /** Le sette voci scritte a mano: una voce vuota resta null ma nel totale conta zero. */
  voci: Record<VocePreventivo, number | null>;
  provvigioneVendita: number | null;
  speseTotali: number | null;
  /** Utile lordo: vendita − spese totali. */
  utile: number | null;
  /** Capitale impiegato: le spese totali senza la provvigione di vendita. */
  capitaleImpiegato: number | null;
  durataMesi: number | null;
  /** ROI = utile / spese totali. */
  roi: number | null;
  /** ROE annuo = (1 + utile / capitale impiegato)^(12 / mesi) − 1. */
  roeAnnuo: number | null;
  /** PASSA, BORDERLINE, SOTTO TARGET. Null se manca la vendita o il ROI non si calcola. */
  esito: EsitoScenario | null;
}

export interface RisultatoPreventivo {
  etichettaFiscale: EtichettaStimaFiscale;
  parametriValidiDal: { calcolo: DataIso | null; imposte: DataIso | null };
  /** I parametri usati. Il preventivo ne guarda quattro: le due provvigioni e le due soglie del ROI. */
  parametri: ParametriUsati | null;
  regime: RegimeAcquisto | null;
  canale: Canale | null;
  scenari: PerScenarioRoi<ScenarioPreventivo>;
  /** L'esito del TARGET, oppure «incompleto» se mancano dati o ci sono errori. */
  esito: Esito;
  controlli: Controllo<CodiceControlloPreventivo>[];
}

function perVocePreventivo<T>(calcola: (voce: VocePreventivo) => T): Record<VocePreventivo, T> {
  return {
    opere: calcola("opere"),
    bagnoImpianti: calcola("bagnoImpianti"),
    imprevisti: calcola("imprevisti"),
    puliziaApePratiche: calcola("puliziaApePratiche"),
    arretratiCondominio: calcola("arretratiCondominio"),
    notaioFormalita: calcola("notaioFormalita"),
    altro: calcola("altro"),
  };
}

function nomiScenari(scenari: readonly ScenarioRoi[]): string {
  return elenco(scenari.map((scenario) => ETICHETTE_SCENARI_ROI[scenario]));
}

function validoDal(parametri: unknown, gruppo: "calcolo" | "imposte"): DataIso | null {
  if (!eOggetto(parametri)) return null;
  const valore = parametri[gruppo];
  return eOggetto(valore) && eDataIso(valore.validiDal) ? valore.validiDal : null;
}

/**
 * Il Calcolo ROI preventivo. I parametri sono i predefiniti in vigore; quelli scritti nel calcolo li
 * sostituiscono. Non lancia eccezioni: dati e parametri sbagliati diventano controlli.
 */
export function calcolaPreventivo(input: InputPreventivo, parametri: ParametriCalcoloRoi): RisultatoPreventivo {
  const controlli: Controllo<CodiceControlloPreventivo>[] = [...controllaParametriCalcoloRoi(parametri)];
  const parametriValidi = controlli.length === 0;

  const regimeRichiesto = input.regime ?? "privato_seconda_casa";
  const regime: RegimeAcquisto | null = REGIMI_ACQUISTO.includes(regimeRichiesto) ? regimeRichiesto : null;
  if (regime === null) controlli.push(errore("dati_non_validi", `Regime d'acquisto sconosciuto: «${String(regimeRichiesto)}».`));
  const canaleRichiesto = input.canale ?? "mercato_libero";
  const canale: Canale | null = CANALI.includes(canaleRichiesto) ? canaleRichiesto : null;
  if (canale === null) controlli.push(errore("dati_non_validi", `Canale sconosciuto: «${String(canaleRichiesto)}».`));

  let usati: ParametriUsati | null = null;
  if (parametriValidi) {
    const letti = parametriDelCalcolo(parametri.calcolo, input.parametri, { senzaAgenzia: canale === "asta" });
    usati = letti.usati;
    for (const problema of letti.problemi) controlli.push(errore("dati_non_validi", problema));
  }

  // Prezzo d'acquisto: uno solo. Mancante o non valido, il conto non si fa (niente conti a prezzo zero).
  const statoPrezzo = statoNumero(input.prezzoAcquisto);
  const prezzoLetto = numeroValido(input.prezzoAcquisto);
  if (statoPrezzo === "mancante") controlli.push(errore("dati_mancanti", "Manca il prezzo d'acquisto."));
  else if (statoPrezzo === "non_valido") controlli.push(errore("dati_non_validi", "Il prezzo d'acquisto non è un numero valido."));
  else if (prezzoLetto !== null && prezzoLetto < 0) {
    controlli.push(errore("dati_non_validi", "Il prezzo d'acquisto non può essere negativo."));
  }
  const prezzo = prezzoLetto !== null && prezzoLetto >= 0 ? prezzoLetto : null;

  // Durata: una sola.
  const statoDurata = statoNumero(input.durataMesi);
  const durata = numeroValido(input.durataMesi);
  if (statoDurata === "mancante") {
    controlli.push(errore("dati_mancanti", "Manca la durata in mesi: senza durata il ROE annuo non si calcola."));
  } else if (statoDurata === "non_valido") {
    controlli.push(errore("dati_non_validi", "La durata in mesi non è un numero valido."));
  } else if (durata !== null && durata <= 0) {
    controlli.push(errore("durata_non_positiva", "La durata deve essere maggiore di zero mesi: senza durata il ROE annuo non si calcola."));
  }
  const mesi = durata !== null && durata > 0 ? durata : 0;

  // Vendita, per scenario.
  const vendite = espandiImportoRoi(input.vendita);
  const statiVendita = statoPerScenarioRoi(input.vendita);
  const senzaVendita = SCENARI_ROI.filter((s) => statiVendita[s] === "mancante" || vendite[s] === 0);
  const venditaNonValida = SCENARI_ROI.filter((s) => statiVendita[s] === "non_valido" || (vendite[s] ?? 0) < 0);
  if (senzaVendita.length > 0) {
    controlli.push(
      errore("dati_mancanti", `Manca la vendita totale: scenario ${nomiScenari(senzaVendita)}. Senza vendita non c'è utile.`),
    );
  }
  if (venditaNonValida.length > 0) {
    controlli.push(
      errore("dati_non_validi", `La vendita totale non è un numero valido (non negativo): scenario ${nomiScenari(venditaNonValida)}.`),
    );
  }

  // Le sette voci di spesa.
  const scritte: Record<string, unknown> = eOggetto(input.voci) ? input.voci : {};
  const valori = perVocePreventivo((voce) => espandiImportoRoi(scritte[voce] as ValoreScenariRoi<Importo> | undefined));
  const stati: Record<VocePreventivo, PerScenarioRoi<StatoNumero>> = perVocePreventivo((voce) => statoPerScenarioRoi(scritte[voce]));
  const vuote = VOCI_PREVENTIVO.filter((voce) => SCENARI_ROI.some((s) => stati[voce][s] === "mancante"));
  const nonValide = VOCI_PREVENTIVO.filter((voce) => SCENARI_ROI.some((s) => stati[voce][s] === "non_valido"));
  const negative = VOCI_PREVENTIVO.filter((voce) => SCENARI_ROI.some((s) => (valori[voce][s] ?? 0) < 0));
  if (vuote.length > 0) {
    controlli.push(
      avviso(
        "voci_non_compilate",
        `Voci non compilate: ${elenco(vuote.map((voce) => NOMI_VOCI_PREVENTIVO[voce]))}. Nel totale contano zero: se la spesa non c'è, scrivi 0.`,
      ),
    );
  }
  if (nonValide.length > 0) {
    controlli.push(
      errore(
        "dati_non_validi",
        `Valori che non sono numeri in: ${elenco(nonValide.map((voce) => NOMI_VOCI_PREVENTIVO[voce]))}. ` +
          "Correggili: finché restano così spese, utile e ROI non si calcolano.",
      ),
    );
  }
  if (negative.length > 0) {
    controlli.push(
      avviso(
        "importo_negativo",
        `Importi negativi in: ${elenco(negative.map((voce) => NOMI_VOCI_PREVENTIVO[voce]))}. Controlla che siano voluti.`,
      ),
    );
  }

  // Rendita catastale.
  const renditaLetta = numeroValido(input.renditaCatastale);
  const renditaNonValida = statoNumero(input.renditaCatastale) === "non_valido" || (renditaLetta !== null && renditaLetta < 0);
  if (renditaNonValida) {
    controlli.push(
      errore("dati_non_validi", "La rendita catastale non è valida: deve essere un numero maggiore di zero (vuota se non la sai)."),
    );
  }
  const regola = usati === null || regime === null ? null : regolaDelRegime(parametri.imposte, regime);
  if (
    eOggetto(regola) &&
    regola.base === "valore_catastale" &&
    typeof regola.aliquota === "number" &&
    !renditaNonValida &&
    !(renditaLetta !== null && renditaLetta > 0)
  ) {
    controlli.push(avviso("senza_rendita", messaggioSenzaRendita(regola.aliquota)));
  }

  // Le imposte dipendono solo dal prezzo: sono uguali nei due scenari.
  const dettaglioImposte =
    usati === null || prezzo === null || regime === null
      ? null
      : calcolaImposteAcquisto({ regime, prezzo, renditaCatastale: input.renditaCatastale ?? null }, parametri.imposte);
  const imposte = dettaglioImposte?.totale ?? null;
  const provvigioneAcquisto = usati === null || prezzo === null ? null : prezzo * usati.provvigioneAcquisto;

  const scenari = perOgniScenarioRoi((scenario): ScenarioPreventivo => {
    const venditaLetta = vendite[scenario];
    const vendita = venditaLetta !== null && venditaLetta > 0 ? venditaLetta : null;
    const voci = perVocePreventivo((voce) => valori[voce][scenario]);
    const vociNonValide = VOCI_PREVENTIVO.some((voce) => stati[voce][scenario] === "non_valido");
    const provvigioneVendita = usati === null || vendita === null ? null : vendita * usati.provvigioneVendita;
    // Spese totali (riga 27): prezzo, imposte, agenzia, le sette voci e la provvigione di vendita.
    const speseTotali =
      prezzo === null || imposte === null || provvigioneAcquisto === null || provvigioneVendita === null || vociNonValide
        ? null
        : VOCI_PREVENTIVO.reduce((somma, voce) => somma + (voci[voce] ?? 0), prezzo + imposte + provvigioneAcquisto) + provvigioneVendita;
    const utile = vendita === null || speseTotali === null ? null : vendita - speseTotali;
    // Capitale impiegato (riga 29): le spese senza la provvigione di vendita, che si paga con l'incasso.
    const capitaleImpiegato = speseTotali === null || provvigioneVendita === null ? null : speseTotali - provvigioneVendita;
    const roi = utile === null || speseTotali === null ? null : dividi(utile, speseTotali);
    const roePeriodo = utile === null || capitaleImpiegato === null ? null : dividi(utile, capitaleImpiegato);
    const roeAnnuo = roePeriodo === null || mesi === 0 ? null : 1 + roePeriodo <= 0 ? -1 : (1 + roePeriodo) ** (12 / mesi) - 1;
    return {
      scenario,
      vendita,
      prezzoAcquisto: prezzo,
      imposte,
      dettaglioImposte,
      provvigioneAcquisto,
      voci,
      provvigioneVendita,
      speseTotali,
      utile,
      capitaleImpiegato,
      durataMesi: durata,
      roi,
      roeAnnuo,
      esito: usati === null || vendita === null || roi === null ? null : esitoDaRoi(roi, usati),
    };
  });

  const esitoTarget = scenari.target.esito;
  return {
    etichettaFiscale: ETICHETTA_STIMA_FISCALE,
    parametriValidiDal: { calcolo: validoDal(parametri, "calcolo"), imposte: validoDal(parametri, "imposte") },
    parametri: usati,
    regime,
    canale,
    scenari,
    esito: usati === null || ciSonoErrori(controlli) || esitoTarget === null ? "incompleto" : esitoTarget,
    controlli,
  };
}
