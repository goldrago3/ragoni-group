// I valori di una versione, come si leggono: percentuali, importi, soglie per zona, righe. In sola
// lettura, con la forma del gruppo; un valore che manca si vede «—», mai zero.
import { Dato, ElencoDati } from "@/ui";
import type { CampoForma } from "./forme";
import { testoImportoOPercentuale, testoLeggibile } from "./valori";
import stili from "../impostazioni.module.css";

type Oggetto = Record<string, unknown>;

function eOggetto(valore: unknown): valore is Oggetto {
  return typeof valore === "object" && valore !== null && !Array.isArray(valore);
}

function Valore({ definizione, valore }: { definizione: CampoForma; valore: unknown }) {
  switch (definizione.tipo) {
    case "gruppo":
      return (
        <Dato termine={definizione.etichetta} largo>
          <ValoriGruppo campi={definizione.campi} valore={eOggetto(valore) ? valore : {}} />
        </Dato>
      );
    case "importo_o_percentuale":
      return <Dato termine={definizione.etichetta}>{testoImportoOPercentuale(valore)}</Dato>;
    case "righe": {
      const righe = Array.isArray(valore) ? valore.filter(eOggetto) : [];
      return (
        <Dato termine={definizione.etichetta} largo>
          {righe.length === 0 ? (
            "—"
          ) : (
            <ul className={stili.elenco}>
              {righe.map((riga, indice) => (
                <li key={indice}>
                  {definizione.colonne.map((colonna) => `${colonna.etichetta}: ${testoLeggibile(colonna, riga[colonna.chiave])}`).join(" · ")}
                </li>
              ))}
            </ul>
          )}
        </Dato>
      );
    }
    case "elenco": {
      const voci: unknown[] = Array.isArray(valore) ? valore : [];
      return (
        <Dato termine={definizione.etichetta}>
          {voci.length === 0 ? "—" : voci.map((voce) => testoLeggibile(definizione.elemento, voce)).join(" · ")}
        </Dato>
      );
    }
    case "mappa": {
      const voci = eOggetto(valore) ? Object.entries(valore) : [];
      return (
        <Dato termine={definizione.etichetta} largo>
          {voci.length === 0 ? (
            "—"
          ) : (
            <ul className={stili.elenco}>
              {voci.map(([nome, voce]) => (
                <li key={nome}>
                  {nome}: {testoLeggibile(definizione.valore, voce)}
                </li>
              ))}
            </ul>
          )}
        </Dato>
      );
    }
    case "fisso":
      return (
        <Dato termine={definizione.etichetta} largo>
          {valore === undefined ? "—" : <pre className={stili.blocco}>{JSON.stringify(valore, null, 2)}</pre>}
        </Dato>
      );
    default:
      return (
        <Dato termine={definizione.etichetta} nota={definizione.aiuto}>
          {testoLeggibile(definizione, valore)}
        </Dato>
      );
  }
}

export function ValoriGruppo({ campi, valore }: { campi: readonly CampoForma[]; valore: Oggetto }) {
  return (
    <ElencoDati>
      {campi.map((definizione) => (
        <Valore key={definizione.chiave} definizione={definizione} valore={valore[definizione.chiave]} />
      ))}
    </ElencoDati>
  );
}
