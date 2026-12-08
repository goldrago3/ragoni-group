// Consuntivo: ROI, ROE annuo e ROE netto realizzati, con le stesse formule del Calcolo ROI.
import { avviso, elenco, errore } from "./controlli";
import { roeAnnuo, roiDa, utileNetto } from "./formule";
import { numeroValido } from "./numeri";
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

export type CodiceControlloConsuntivo = "dati_mancanti" | "durata_non_positiva" | "cash_out_non_positivo";

export interface RisultatoConsuntivo {
  etichettaFiscale: EtichettaStimaFiscale;
  utile: number | null;
  roi: number | null;
  roeAnnuo: number | null;
  utileNetto: number | null;
  roeNettoAnnuo: number | null;
  /** Realizzato - previsto. Null senza previsione. */
  scostamenti: { utile: number | null; roi: number | null; roeAnnuo: number | null } | null;
  controlli: Controllo<CodiceControlloConsuntivo>[];
}

function differenza(realizzato: number | null, previsto: number | null | undefined): number | null {
  const atteso = numeroValido(previsto);
  return realizzato === null || atteso === null ? null : realizzato - atteso;
}

export function calcolaConsuntivo(
  input: InputConsuntivo,
  parametri: Pick<ParametriCalcolo, "impostaUtile">,
  previsione?: PrevisioneConsuntivo,
): RisultatoConsuntivo {
  const controlli: Controllo<CodiceControlloConsuntivo>[] = [];
  const spese = numeroValido(input.speseTotali);
  const incassi = numeroValido(input.incassi);
  const cashOut = numeroValido(input.cashOut);
  const mesi = numeroValido(input.mesi);

  const mancanti: string[] = [];
  if (spese === null) mancanti.push("spese totali");
  if (incassi === null) mancanti.push("incassi");
  if (cashOut === null) mancanti.push("cash out");
  if (mesi === null) mancanti.push("mesi effettivi");
  if (mancanti.length > 0) controlli.push(errore("dati_mancanti", `Mancano: ${elenco(mancanti)}.`));
  if (mesi !== null && mesi <= 0) {
    controlli.push(errore("durata_non_positiva", "I mesi effettivi devono essere più di zero: senza, il ROE annuo non si calcola."));
  }
  if (cashOut !== null && cashOut <= 0) {
    controlli.push(avviso("cash_out_non_positivo", "Il cash out non è positivo: il ROE annuo non si calcola."));
  }

  const utile = spese === null || incassi === null ? null : incassi - spese;
  const mesiValidi = mesi !== null && mesi > 0 ? mesi : null;
  const roi = roiDa(utile, spese);
  const roe = roeAnnuo(utile, cashOut, mesiValidi);
  const netto = utile === null ? null : utileNetto(utile, parametri.impostaUtile);

  return {
    etichettaFiscale: ETICHETTA_STIMA_FISCALE,
    utile,
    roi,
    roeAnnuo: roe,
    utileNetto: netto,
    roeNettoAnnuo: roeAnnuo(netto, cashOut, mesiValidi),
    scostamenti:
      previsione === undefined
        ? null
        : {
            utile: differenza(utile, previsione.utile),
            roi: differenza(roi, previsione.roi),
            roeAnnuo: differenza(roe, previsione.roeAnnuo),
          },
    controlli,
  };
}
