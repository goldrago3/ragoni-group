// Max veloce da annuncio: il prezzo massimo d'acquisto stimato in un minuto, dai mq e dalla zona.
//
//   prezzo max = (V / (1 + ROI max) - lavori × (1 + imprevisti) - pratiche - forfait - V × provv. vendita)
//                / (1 + imposte + provv. acquisto)
//
// con V = uscita del peggiore = mq × uscita €/mq della zona. Il prezzo limite usa il ROI limite.
// I lavori di riferimento sono un intervallo (mq × lavori €/mq minimi e massimi): si calcolano entrambi.
import { avviso, errore } from "./controlli";
import { numeroValido } from "./numeri";
import { controllaParametriMaxVeloce, type ParametriMaxVeloce } from "./parametri";
import { ETICHETTA_STIMA_FISCALE, type Controllo, type EtichettaStimaFiscale } from "./tipi";

export interface InputMaxVeloce {
  /** Mq commerciali dell'annuncio. */
  mq: number | null;
  /** Zona tra quelle dei parametri (uscitePerZona). */
  zona?: string | null;
  /** Uscita €/mq del peggiore scritta a mano: vale più della zona. */
  uscitaEuroMq?: number | null;
  /** Tecnico e pratiche stimate per l'annuncio, in euro. Vuoto = mancante (conta zero, con avviso). */
  pratiche?: number | null;
  /** Asta o privato senza agenzia: niente provvigione d'acquisto. */
  senzaProvvigioneAcquisto?: boolean;
}

export interface EstremoMaxVeloce {
  lavoriEuroMq: number;
  lavori: number;
  /** Null se con questi numeri nessun prezzo ≥ 0 regge. */
  prezzoMax: number | null;
  prezzoLimite: number | null;
}

export type CodiceControlloMaxVeloce = "parametri_non_validi" | "dati_mancanti" | "zona_sconosciuta" | "pratiche_non_indicate" | "non_regge";

export interface RisultatoMaxVeloce {
  etichettaFiscale: EtichettaStimaFiscale;
  validiDal: string;
  uscitaEuroMq: number | null;
  /** V: l'uscita del peggiore. */
  uscita: number | null;
  conLavoriMinimi: EstremoMaxVeloce | null;
  conLavoriMassimi: EstremoMaxVeloce | null;
  controlli: Controllo<CodiceControlloMaxVeloce>[];
}

/** Cerca la zona com'è scritta, poi senza badare a maiuscole e spazi. */
function uscitaDellaZona(zona: string, uscite: Record<string, number>): number | null {
  const esatta = uscite[zona];
  if (esatta !== undefined) return numeroValido(esatta);
  const pulita = zona.trim().toLowerCase();
  for (const [nome, valore] of Object.entries(uscite)) {
    if (nome.trim().toLowerCase() === pulita) return numeroValido(valore);
  }
  return null;
}

/** La formula del max veloce per un ROI e un costo dei lavori. Può venire negativa. */
export function formulaMaxVeloce(dati: {
  uscita: number;
  roi: number;
  lavori: number;
  pratiche: number;
  senzaProvvigioneAcquisto: boolean;
  parametri: ParametriMaxVeloce;
}): number {
  const { uscita, roi, lavori, pratiche, parametri } = dati;
  const provvigioneAcquisto = dati.senzaProvvigioneAcquisto ? 0 : parametri.provvigioneAcquisto;
  const numeratore =
    uscita / (1 + roi) -
    lavori * (1 + parametri.imprevisti) -
    pratiche -
    parametri.forfait -
    uscita * parametri.provvigioneVendita;
  return numeratore / (1 + parametri.imposte + provvigioneAcquisto);
}

export function calcolaMaxVeloce(input: InputMaxVeloce, parametri: ParametriMaxVeloce): RisultatoMaxVeloce {
  const controlli: Controllo<CodiceControlloMaxVeloce>[] = [...controllaParametriMaxVeloce(parametri)];
  const parametriValidi = controlli.length === 0;

  const mq = numeroValido(input.mq);
  if (mq === null || mq <= 0) controlli.push(errore("dati_mancanti", "Mancano i mq dell'annuncio."));

  let uscitaEuroMq = numeroValido(input.uscitaEuroMq);
  if (uscitaEuroMq === null) {
    const zona = input.zona?.trim() ?? "";
    if (zona === "") {
      controlli.push(errore("dati_mancanti", "Manca la zona (o l'uscita €/mq del peggiore)."));
    } else {
      uscitaEuroMq = uscitaDellaZona(zona, parametri.uscitePerZona);
      if (uscitaEuroMq === null) {
        controlli.push(errore("zona_sconosciuta", `La zona «${zona}» non è tra quelle dei parametri.`));
      }
    }
  }

  let pratiche = numeroValido(input.pratiche);
  if (pratiche === null) {
    controlli.push(avviso("pratiche_non_indicate", "Tecnico e pratiche non indicati: contati zero."));
    pratiche = 0;
  }

  const uscita = parametriValidi && mq !== null && mq > 0 && uscitaEuroMq !== null ? mq * uscitaEuroMq : null;

  const estremo = (lavoriEuroMq: number): EstremoMaxVeloce | null => {
    if (uscita === null || mq === null) return null;
    const lavori = mq * lavoriEuroMq;
    const prezzo = (roi: number): number | null => {
      const valore = formulaMaxVeloce({
        uscita,
        roi,
        lavori,
        pratiche,
        senzaProvvigioneAcquisto: input.senzaProvvigioneAcquisto === true,
        parametri,
      });
      return valore >= 0 ? valore : null;
    };
    return { lavoriEuroMq, lavori, prezzoMax: prezzo(parametri.roiMax), prezzoLimite: prezzo(parametri.roiLimite) };
  };

  const conLavoriMinimi = estremo(parametri.lavoriEuroMq.minimo);
  const conLavoriMassimi = estremo(parametri.lavoriEuroMq.massimo);
  // Il ROI limite è più basso del ROI max: se manca il prezzo limite manca anche il prezzo max.
  if (conLavoriMassimi !== null && conLavoriMassimi.prezzoMax === null) {
    controlli.push(
      avviso(
        "non_regge",
        conLavoriMassimi.prezzoLimite === null
          ? "Con i lavori al massimo dell'intervallo nessun prezzo d'acquisto arriva né al ROI max né al ROI limite."
          : "Con i lavori al massimo dell'intervallo nessun prezzo d'acquisto arriva al ROI max.",
      ),
    );
  }

  return {
    etichettaFiscale: ETICHETTA_STIMA_FISCALE,
    validiDal: parametri.validiDal,
    uscitaEuroMq,
    uscita,
    conLavoriMinimi,
    conLavoriMassimi,
    controlli,
  };
}
