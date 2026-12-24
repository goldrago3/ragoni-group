// La tabella voci × scenari del Calcolo ROI: le righe di contoPerScenari e di contoCessione
// (risultato.ts), con le due colonne del foglio, Target e Best. Solo numeri calcolati: le celle da
// scrivere sono nel modulo (ModuloCalcolo), che usa lo stesso foglio di stile. Senza stato e senza
// "use client": la disegnano sia la pagina del risultato (server) sia il modulo (browser).
import { esitoDaRoi, SCENARI_ROI } from "@/conti";
import { EtichettaStima, Importo, Numero, Percentuale, type Tono } from "@/ui";
import { NOMI_SCENARI } from "../modulo";
import type { FormatoCella, GruppoConto } from "../risultato";
import { TONI_ESITI } from "../tipi";
import stili from "../foglio.module.css";

/** Le due soglie del ROI del calcolo: offerta max (passa) e prezzo limite (borderline). */
export interface SoglieRoi {
  roiOffertaMax: number;
  roiPrezzoLimite: number;
}

export interface MatriceScenariProps {
  gruppi: readonly GruppoConto[];
  /** Che cosa mostra la tabella, per i lettori di schermo. */
  didascalia: string;
  /** Le soglie del ROI: danno il tono alle righe del ROI, con la stessa regola dell'esito. */
  soglieRoi?: SoglieRoi | null;
}

/** Una cifra del conto: gli importi senza il simbolo dell'euro, come nelle celle di un foglio. */
export function ValoreConto({ formato, valore, tono }: { formato: FormatoCella; valore: number | null; tono?: Tono }) {
  switch (formato) {
    case "percentuale":
      return <Percentuale frazione={valore} decimali={2} tono={tono} />;
    case "quota":
      return <Percentuale frazione={valore} decimali={0} />;
    case "mesi":
      return <Numero valore={valore} decimali={1} unita="mesi" />;
    case "euroMq":
      return <Importo valore={valore} decimali={0} alMq />;
    case "euro":
      return <Numero valore={valore} decimali={0} />;
  }
}

export function MatriceScenari({ gruppi, didascalia, soglieRoi }: MatriceScenariProps) {
  const conStima = gruppi.some((gruppo) => gruppo.righe.some((riga) => riga.stima));
  return (
    <div>
      <div className={stili.scorrimento}>
        <table className={stili.foglio}>
          <caption className="solo-lettori">{didascalia}</caption>
          <colgroup>
            <col />
            {SCENARI_ROI.map((scenario) => (
              <col key={scenario} className={stili.colonnaScenario} />
            ))}
          </colgroup>
          <thead>
            <tr>
              <th scope="col">Voce</th>
              {SCENARI_ROI.map((scenario) => (
                <th key={scenario} scope="col" className={stili.testaScenario}>
                  {NOMI_SCENARI[scenario]}
                </th>
              ))}
            </tr>
          </thead>
          {gruppi.map((gruppo) => (
            <tbody key={gruppo.chiave}>
              <tr className={stili.gruppo}>
                <th scope="rowgroup" colSpan={SCENARI_ROI.length + 1}>
                  {gruppo.titolo}
                </th>
              </tr>
              {gruppo.righe.map((riga) => (
                <tr key={riga.chiave} className={stili.riga} data-tipo={riga.tipo} data-compatta="">
                  <th scope="row" className={stili.voce}>
                    {riga.etichetta}
                    {riga.stima ? <span className={stili.segnoStima}>stima</span> : null}
                  </th>
                  {SCENARI_ROI.map((scenario) => {
                    const valore = riga.valori[scenario];
                    const tono = riga.roi && soglieRoi && valore !== null ? TONI_ESITI[esitoDaRoi(valore, soglieRoi)] : undefined;
                    return (
                      <td key={scenario} className={stili.calcolata}>
                        <ValoreConto formato={riga.formato} valore={valore} tono={tono} />
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          ))}
        </table>
      </div>
      <p className={stili.nota}>
        Importi in euro. Una voce vuota resta «—»: nel totale conta zero, ma i controlli la segnalano.
        {conStima ? (
          <>
            {" "}
            Le righe segnate «stima» sono conti fiscali: <EtichettaStima />
          </>
        ) : null}
      </p>
    </div>
  );
}
