// I controlli del motore dei conti (errori e avvisi in italiano), prima gli errori. Senza stato:
// li mostrano la pagina del risultato e l'anteprima del modulo.
import type { Controllo } from "@/conti";
import { Segno } from "@/ui";
import { NOMI_SCENARI } from "../modulo";
import stili from "../conti.module.css";

export function ElencoControlli({
  controlli,
  vuoto = "Nessun controllo da segnalare: i dati ci sono tutti.",
}: {
  controlli: readonly Controllo[];
  vuoto?: string;
}) {
  if (controlli.length === 0) return <p className={stili.nota}>{vuoto}</p>;
  const ordinati = [...controlli].sort((a, b) => (a.livello === b.livello ? 0 : a.livello === "errore" ? -1 : 1));
  return (
    <ul className={stili.controlli}>
      {ordinati.map((controllo, indice) => {
        // Il «peggiore» resta solo nei calcoli vecchi, a tre scenari.
        const scenario = controllo.scenario ? (controllo.scenario === "peggiore" ? "peggiore" : NOMI_SCENARI[controllo.scenario].toLowerCase()) : null;
        // Molti messaggi del motore nominano già lo scenario («dello scenario TARGET»): non si ripete.
        const giaDetto = scenario !== null && controllo.messaggio.toLowerCase().includes(`scenario ${scenario}`);
        return (
          <li key={`${controllo.codice}-${controllo.scenario ?? "tutti"}-${indice}`} className={stili.controllo} data-livello={controllo.livello}>
            <Segno tono={controllo.livello === "errore" ? "negativo" : "attenzione"} />
            <span>
              <span className="solo-lettori">{controllo.livello === "errore" ? "Errore: " : "Avviso: "}</span>
              {controllo.messaggio}
              {scenario !== null && !giaDetto ? <span className={stili.scenarioControllo}> (scenario {scenario})</span> : null}
            </span>
          </li>
        );
      })}
    </ul>
  );
}
