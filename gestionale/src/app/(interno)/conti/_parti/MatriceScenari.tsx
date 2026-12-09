// La tabella voci × scenari del Calcolo ROI: le righe di contoPerScenari (risultato.ts), una
// colonna per scenario. Sul computer si vedono i tre scenari affiancati; sul telefono uno alla
// volta, scelto con il selettore che passa chi la usa (Schede con l'indirizzo nella pagina del
// risultato, pulsanti nell'anteprima del modulo). Senza stato e senza "use client": la disegnano
// sia la pagina (server) sia l'anteprima (browser).
import type { ReactNode } from "react";
import { SCENARI, type Scenario } from "@/conti";
import { EtichettaStima, Importo, Numero, Percentuale, type Soglie } from "@/ui";
import { NOMI_SCENARI } from "../modulo";
import type { FormatoCella, GruppoConto } from "../risultato";
import stili from "../conti.module.css";

export interface MatriceScenariProps {
  gruppi: readonly GruppoConto[];
  /** Che cosa mostra la tabella: per i lettori di schermo e in testa sul computer. */
  didascalia: string;
  /** Lo scenario che si vede sul telefono. */
  scelto: Scenario;
  /** Il comando per cambiare scenario sul telefono. */
  selettore?: ReactNode;
  /** Le soglie del ROI (offerta max e prezzo limite): danno il tono alla riga del ROI. */
  soglieRoi?: Soglie | null;
}

function Valore({ formato, valore, soglie }: { formato: FormatoCella; valore: number | null; soglie?: Soglie }) {
  switch (formato) {
    case "percentuale":
      return <Percentuale frazione={valore} decimali={2} soglie={soglie} />;
    case "mesi":
      return <Numero valore={valore} decimali={1} unita="mesi" />;
    case "euroMq":
      return <Importo valore={valore} decimali={0} alMq />;
    case "euro":
      return <Importo valore={valore} decimali={0} />;
  }
}

export function MatriceScenari({ gruppi, didascalia, scelto, selettore, soglieRoi }: MatriceScenariProps) {
  const conStima = gruppi.some((gruppo) => gruppo.righe.some((riga) => riga.stima));
  return (
    <div className={stili.matriceContenitore}>
      {selettore}
      <div className={stili.scorrimento}>
        <table className={stili.matrice} data-scelto={scelto}>
          <caption className={stili.didascaliaMatrice}>{didascalia}</caption>
          <thead>
            <tr>
              <th scope="col" className={stili.testaVoce}>
                Voce
              </th>
              {SCENARI.map((scenario) => (
                <th key={scenario} scope="col" className={stili.testaScenario} data-scenario={scenario}>
                  {NOMI_SCENARI[scenario]}
                </th>
              ))}
            </tr>
          </thead>
          {gruppi.map((gruppo) => (
            <tbody key={gruppo.chiave}>
              <tr>
                <th scope="rowgroup" colSpan={SCENARI.length + 1} className={stili.cellaGruppo}>
                  {gruppo.titolo}
                </th>
              </tr>
              {gruppo.righe.map((riga) => (
                <tr key={riga.chiave} className={stili.rigaConto} data-tipo={riga.tipo}>
                  <th scope="row" className={stili.voceRiga}>
                    {riga.etichetta}
                    {riga.stima ? <span className={stili.segnoStima}>stima</span> : null}
                  </th>
                  {SCENARI.map((scenario) => (
                    <td key={scenario} className={stili.cellaScenario} data-scenario={scenario}>
                      <Valore formato={riga.formato} valore={riga.valori[scenario]} soglie={riga.roi && soglieRoi ? soglieRoi : undefined} />
                      {riga.aMano.includes(scenario) ? <span className={stili.manuale}>scritto a mano</span> : null}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          ))}
        </table>
      </div>
      <p className={stili.nota}>
        Una voce vuota resta «—»: nel totale conta zero, ma i controlli la segnalano.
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
