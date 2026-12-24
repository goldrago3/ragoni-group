// Max veloce da annuncio: il prezzo massimo d'acquisto stimato in un minuto, dai mq e dalla zona.
//
//   prezzo max = (V / (1 + ROI max) - lavori × (1 + imprevisti) - pratiche - forfait - V × provv. vendita)
//                / (1 + imposte + provv. acquisto)
//
// con V = uscita del TARGET = mq × uscita €/mq della zona (il prezzo di chiusura realistico: le soglie
// si giudicano sul TARGET, come nel Calcolo ROI). Il prezzo limite usa il ROI limite.
// I lavori di riferimento sono un intervallo (mq × lavori €/mq minimi e massimi): si calcolano entrambi.
import { avviso, eOggetto, errore } from "./controlli";
import { eDataIso } from "./date";
import { numeroValido, statoNumero } from "./numeri";
import { controllaParametriMaxVeloce, type ParametriMaxVeloce } from "./parametri";
import { ETICHETTA_STIMA_FISCALE, type Controllo, type EtichettaStimaFiscale } from "./tipi";

export interface InputMaxVeloce {
  /** Mq commerciali dell'annuncio. */
  mq: number | null;
  /** Zona tra quelle dei parametri (uscitePerZona). */
  zona?: string | null;
  /** Uscita €/mq del TARGET scritta a mano: vale più della zona. */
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

export type CodiceControlloMaxVeloce =
  | "parametri_non_validi"
  | "dati_mancanti"
  | "dati_non_validi"
  | "zona_sconosciuta"
  | "pratiche_non_indicate"
  | "non_regge";

export interface RisultatoMaxVeloce {
  etichettaFiscale: EtichettaStimaFiscale;
  /** Da quando valgono i parametri usati. Null se i parametri non hanno una data valida. */
  validiDal: string | null;
  uscitaEuroMq: number | null;
  /** V: l'uscita del TARGET. */
  uscita: number | null;
  conLavoriMinimi: EstremoMaxVeloce | null;
  conLavoriMassimi: EstremoMaxVeloce | null;
  controlli: Controllo<CodiceControlloMaxVeloce>[];
}

/** Cerca la zona com'è scritta, poi senza badare a maiuscole e spazi. Solo le zone vere, non il prototipo. */
function uscitaDellaZona(zona: string, uscite: Record<string, number>): number | null {
  if (Object.hasOwn(uscite, zona)) return numeroValido(uscite[zona]);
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

/**
 * Il max veloce di un annuncio. Non lancia eccezioni: con parametri non validi o dati sbagliati
 * (mq, uscita o pratiche negativi o non numerici) i prezzi sono null e i controlli dicono perché.
 */
export function calcolaMaxVeloce(input: InputMaxVeloce, parametri: ParametriMaxVeloce): RisultatoMaxVeloce {
  const controlli: Controllo<CodiceControlloMaxVeloce>[] = [...controllaParametriMaxVeloce(parametri)];
  // Con parametri non validi non si legge nemmeno la tabella delle zone: potrebbe non esserci.
  const validi = controlli.length === 0 ? parametri : null;

  const mqLetti = numeroValido(input.mq);
  const mq = mqLetti !== null && mqLetti > 0 ? mqLetti : null;
  if (statoNumero(input.mq) === "mancante") controlli.push(errore("dati_mancanti", "Mancano i mq dell'annuncio."));
  else if (mq === null) {
    controlli.push(errore("dati_non_validi", "I mq dell'annuncio non sono validi: devono essere un numero maggiore di zero."));
  }

  // L'uscita scritta a mano vale più della zona; scritta male è un errore, non si ripiega sulla zona.
  const uscitaScritta = numeroValido(input.uscitaEuroMq);
  let uscitaEuroMq: number | null = null;
  if (statoNumero(input.uscitaEuroMq) === "non_valido" || (uscitaScritta !== null && uscitaScritta <= 0)) {
    controlli.push(
      errore("dati_non_validi", "L'uscita €/mq scritta a mano non è valida: deve essere un numero maggiore di zero."),
    );
  } else if (uscitaScritta !== null) {
    uscitaEuroMq = uscitaScritta;
  } else {
    const zona = typeof input.zona === "string" ? input.zona.trim() : "";
    if (zona === "") {
      controlli.push(errore("dati_mancanti", "Manca la zona (o l'uscita €/mq del TARGET)."));
    } else if (validi !== null) {
      uscitaEuroMq = uscitaDellaZona(zona, validi.uscitePerZona);
      if (uscitaEuroMq === null) {
        controlli.push(errore("zona_sconosciuta", `La zona «${zona}» non è tra quelle dei parametri.`));
      }
    }
  }

  // Pratiche: vuote contano zero (con avviso); negative o non numeriche sono un errore, perché
  // farebbero salire il prezzo massimo.
  const praticheScritte = numeroValido(input.pratiche);
  let pratiche: number | null = praticheScritte;
  if (statoNumero(input.pratiche) === "mancante") {
    controlli.push(avviso("pratiche_non_indicate", "Tecnico e pratiche non indicati: contati zero."));
    pratiche = 0;
  } else if (praticheScritte === null || praticheScritte < 0) {
    controlli.push(errore("dati_non_validi", "Tecnico e pratiche non sono validi: devono essere un numero non negativo."));
    pratiche = null;
  }

  const uscita = validi !== null && mq !== null && uscitaEuroMq !== null ? mq * uscitaEuroMq : null;

  const estremo = (lavoriEuroMq: number): EstremoMaxVeloce | null => {
    if (validi === null || uscita === null || mq === null || pratiche === null) return null;
    const lavori = mq * lavoriEuroMq;
    const prezzo = (roi: number): number | null => {
      const valore = formulaMaxVeloce({
        uscita,
        roi,
        lavori,
        pratiche,
        senzaProvvigioneAcquisto: input.senzaProvvigioneAcquisto === true,
        parametri: validi,
      });
      return valore >= 0 ? valore : null;
    };
    return { lavoriEuroMq, lavori, prezzoMax: prezzo(validi.roiMax), prezzoLimite: prezzo(validi.roiLimite) };
  };

  const conLavoriMinimi = validi === null ? null : estremo(validi.lavoriEuroMq.minimo);
  const conLavoriMassimi = validi === null ? null : estremo(validi.lavoriEuroMq.massimo);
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
    validiDal: eOggetto(parametri) && eDataIso(parametri.validiDal) ? parametri.validiDal : null,
    uscitaEuroMq,
    uscita,
    conLavoriMinimi,
    conLavoriMassimi,
    controlli,
  };
}
