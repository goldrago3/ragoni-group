// Le differenze tra due versioni, voce per voce: si usa nella scheda del gruppo e nell'anteprima.
import type { Differenza } from "./valori";
import stili from "../impostazioni.module.css";

const PAROLE = { cambiato: "cambia", aggiunto: "nuova voce", tolto: "voce tolta" } as const;

export function CambiVersione({ cambi }: { cambi: readonly Differenza[] }) {
  return (
    <ul className={stili.cambi}>
      {cambi.map((cambio) => (
        <li key={cambio.chiave} className={stili.cambio} data-tipo={cambio.tipo}>
          <span className={stili.voce}>{cambio.voce}</span>
          <span className={stili.valori}>
            <span className="solo-lettori">{PAROLE[cambio.tipo]}: da </span>
            <span className={stili.prima}>{cambio.prima}</span>
            <span className={stili.freccia} aria-hidden="true">
              →
            </span>
            <span className="solo-lettori"> a </span>
            <strong>{cambio.dopo}</strong>
          </span>
        </li>
      ))}
    </ul>
  );
}
