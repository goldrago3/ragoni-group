// Consuntivo: ROI, ROE annuo e ROE netto realizzati, con le stesse formule del Calcolo ROI.
// Un dato che manca e un dato scritto male (testo, NaN, infinito, negativo) sono cose diverse: tutti e
// due danno un errore e i conti che ne dipendono valgono null, mai un numero falso.
import { avviso, eOggetto, elenco, errore } from "./controlli";
import { roeAnnuo, roiDa, utileNetto } from "./formule";
import { numeroValido, statoNumero } from "./numeri";
import type { ParametriCalcolo } from "./parametri";
import { ETICHETTA_STIMA_FISCALE, type Controllo, type EtichettaStimaFiscale } from "./tipi";

export interface InputConsuntivo {
  /** Tutte le spese sostenute, provvigioni comprese. */
  speseTotali: number | null;
  /** Tutti gli incassi delle vendite. */
  incassi: number | null;
  /** Il massimo capitale uscito prima degli incassi (cash out effettivo). */
  cashOut: number | null;
  /** Mesi effettivi dell'operazione. */
  mesi: number | null;
}

/** I numeri previsti, per vedere gli scostamenti (es. lo scenario target del Calcolo ROI). */
export interface PrevisioneConsuntivo {
  utile?: number | null;
  roi?: number | null;
  roeAnnuo?: number | null;
}

export type CodiceControlloConsuntivo =
  | "dati_mancanti"
  | "dati_non_validi"
  | "parametri_non_validi"
  | "durata_non_positiva"
  | "cash_out_non_positivo";

export interface RisultatoConsuntivo {
  etichettaFiscale: EtichettaStimaFiscale;
  utile: number | null;
  roi: number | null;
  roeAnnuo: number | null;
  /** Null anche se l'imposta sull'utile dei parametri non è valida (lo dicono i controlli). */
  utileNetto: number | null;
  roeNettoAnnuo: number | null;
  /** Realizzato - previsto. Null senza previsione. */
  scostamenti: { utile: number | null; roi: number | null; roeAnnuo: number | null } | null;
  controlli: Controllo<CodiceControlloConsuntivo>[];
}

function differenza(realizzato: number | null, previsto: unknown): number | null {
  const atteso = numeroValido(previsto);
  return realizzato === null || atteso === null ? null : realizzato - atteso;
}

export function calcolaConsuntivo(
  input: InputConsuntivo,
  parametri: Pick<ParametriCalcolo, "impostaUtile">,
  previsione?: PrevisioneConsuntivo,
): RisultatoConsuntivo {
  const controlli: Controllo<CodiceControlloConsuntivo>[] = [];

  // Spese e incassi sono importi: negativi non hanno senso (il segno dell'utile lo dà la differenza).
  // Il cash out e i mesi possono essere qualsiasi numero: se non sono positivi lo dicono i controlli sotto.
  const dati: [unknown, string, boolean][] = [
    [input.speseTotali, "spese totali", true],
    [input.incassi, "incassi", true],
    [input.cashOut, "cash out", false],
    [input.mesi, "mesi effettivi", false],
  ];
  const mancanti: string[] = [];
  const nonNumeri: string[] = [];
  const negativi: string[] = [];
  const letti = dati.map(([valore, nome, nonNegativo]): number | null => {
    const stato = statoNumero(valore);
    if (stato === "mancante") {
      mancanti.push(nome);
      return null;
    }
    if (stato === "non_valido") {
      nonNumeri.push(nome);
      return null;
    }
    if (nonNegativo && (valore as number) < 0) {
      negativi.push(nome);
      return null;
    }
    return valore as number;
  });
  const [spese = null, incassi = null, cashOut = null, mesi = null] = letti;
  if (mancanti.length > 0) controlli.push(errore("dati_mancanti", `Mancano: ${elenco(mancanti)}.`));
  if (nonNumeri.length > 0) controlli.push(errore("dati_non_validi", `Non sono numeri validi: ${elenco(nonNumeri)}.`));
  if (negativi.length > 0) controlli.push(errore("dati_non_validi", `Non possono essere negativi: ${elenco(negativi)}.`));
  if (mesi !== null && mesi <= 0) {
    controlli.push(errore("durata_non_positiva", "I mesi effettivi devono essere più di zero: senza, il ROE annuo non si calcola."));
  }
  if (cashOut !== null && cashOut <= 0) {
    controlli.push(avviso("cash_out_non_positivo", "Il cash out non è positivo: il ROE annuo non si calcola."));
  }

  // L'imposta sull'utile arriva dai parametri (anche come JSON): se non è una percentuale tra 0 e 1,
  // utile netto e ROE netto non si calcolano.
  const impostaLetta = numeroValido(eOggetto(parametri) ? parametri.impostaUtile : undefined);
  const impostaUtile = impostaLetta !== null && impostaLetta >= 0 && impostaLetta <= 1 ? impostaLetta : null;
  if (impostaUtile === null) {
    controlli.push(
      errore(
        "parametri_non_validi",
        "L'imposta sull'utile deve essere una percentuale tra 0% e 100% (frazione: 0.24 = 24%): utile netto e ROE netto non calcolati.",
      ),
    );
  }

  const utile = spese === null || incassi === null ? null : incassi - spese;
  const mesiValidi = mesi !== null && mesi > 0 ? mesi : null;
  const roi = roiDa(utile, spese);
  const roe = roeAnnuo(utile, cashOut, mesiValidi);
  const netto = utile === null || impostaUtile === null ? null : utileNetto(utile, impostaUtile);
  const prevista: unknown = previsione;

  return {
    etichettaFiscale: ETICHETTA_STIMA_FISCALE,
    utile,
    roi,
    roeAnnuo: roe,
    utileNetto: netto,
    roeNettoAnnuo: roeAnnuo(netto, cashOut, mesiValidi),
    scostamenti: eOggetto(prevista)
      ? {
          utile: differenza(utile, prevista.utile),
          roi: differenza(roi, prevista.roi),
          roeAnnuo: differenza(roe, prevista.roeAnnuo),
        }
      : null,
    controlli,
  };
}
