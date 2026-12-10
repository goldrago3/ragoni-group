// Il percorso dell'operazione, da «Da offrire» a «Chiusa»: sette passi in fila sullo schermo largo,
// una barra «passo 4 di 7» sul telefono. Un'operazione abbandonata non ha percorso: lo dice l'avviso.
import type { SchedaOperazione } from "@/server/moduli/operazioni";
import { BarraAvanzamento } from "@/ui";
import { NOMI_STATI, PERCORSO, passoDelPercorso, prossimoPasso } from "../valori";
import stili from "../operazioni.module.css";

export function Percorso({ scheda }: { scheda: Pick<SchedaOperazione, "stato" | "struttura" | "tipo"> }) {
  const passo = passoDelPercorso(scheda.stato);
  if (!passo) return null;
  const indice = passo.passo - 1;
  const dopo = scheda.stato === "chiusa" ? null : prossimoPasso(scheda.stato, scheda.struttura, scheda.tipo);
  return (
    <div>
      <ol className={stili.percorso} aria-label="Percorso dell'operazione">
        {PERCORSO.map((stato, i) => (
          <li
            key={stato}
            className={stili.passo}
            data-fatto={i < indice ? "" : undefined}
            data-attuale={i === indice ? "" : undefined}
            aria-current={i === indice ? "step" : undefined}
          >
            <span className={stili.passoNumero}>{i + 1}</span>
            <span>{NOMI_STATI[stato]}</span>
            {i < indice ? <span className="solo-lettori">(fatto)</span> : null}
          </li>
        ))}
      </ol>
      <div className={stili.percorsoTelefono}>
        <BarraAvanzamento
          etichetta="Percorso"
          valore={passo.passo / passo.di}
          testo={`passo ${passo.passo} di ${passo.di}`}
          nota={`Ora: ${NOMI_STATI[scheda.stato]}${dopo ? ` · poi: ${NOMI_STATI[dopo]}` : ""}`}
        />
      </div>
    </div>
  );
}
