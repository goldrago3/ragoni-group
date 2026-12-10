// I cinque gate dell'operazione: conformità urbanistica e catastale, frazionabilità o cambio
// d'uso, occupazione, titolo e vincoli, condominio. Per ognuno lo stato, chi lo deve chiudere,
// chi l'ha chiuso e quando (lo scrive il database), le note. Per l'acquisto vanno chiusi tutti.
import type { RigaGate } from "@/server/moduli/operazioni";
import { Avviso, Data, EtichettaStato, Pulsante, Sezione, Vuoto } from "@/ui";
import {
  DESCRIZIONI_GATE,
  dopoAcquisto,
  GATE,
  NOMI_GATE,
  NOMI_STATI_GATE,
  riepilogoGate,
  TONI_STATI_GATE,
  type StatoOperazione,
} from "../valori";
import stili from "../operazioni.module.css";

export function SezioneGate({ operazioneId, stato, gate }: { operazioneId: string; stato: StatoOperazione; gate: readonly RigaGate[] }) {
  const r = riepilogoGate(gate);
  const descrizione = `${r.chiusi} di ${GATE.length} chiusi${r.sospesi > 0 ? `, ${r.sospesi} in condizione sospensiva` : ""}. Per segnare l'acquisto vanno chiusi tutti.`;
  return (
    <Sezione id="gate" titolo="Gate" descrizione={descrizione}>
      {dopoAcquisto(stato) && r.daChiudere.length > 0 ? (
        <Avviso tipo="attenzione" titolo="Gate non chiusi dopo l'acquisto">
          Da chiudere o da spiegare nelle note: {r.daChiudere.join(", ")}.
        </Avviso>
      ) : null}
      {gate.length === 0 ? (
        <Vuoto titolo="I gate di questa operazione non ci sono: chiedi all'amministratore di ricrearli." compatto />
      ) : (
        <ul className={stili.gate}>
          {gate.map((g) => (
            <li key={g.id} className={stili.gateRiga}>
              <div className={stili.gateTesta}>
                <span className={stili.gateNome}>{NOMI_GATE[g.gate]}</span>
                <EtichettaStato tono={TONI_STATI_GATE[g.stato]}>{NOMI_STATI_GATE[g.stato]}</EtichettaStato>
              </div>
              <Pulsante href={`/operazioni/${operazioneId}/gate/${g.gate}`} variante="secondario" aria-label={`Aggiorna il gate ${NOMI_GATE[g.gate]}`}>
                Aggiorna
              </Pulsante>
              <div className={stili.gateDettagli}>
                <p>{DESCRIZIONI_GATE[g.gate]}</p>
                <p>Chi lo chiude: {g.responsabile ?? "da assegnare"}</p>
                {g.stato !== "aperto" && g.chiusoIl ? (
                  <p>
                    {g.stato === "chiuso" ? "Chiuso" : "Segnato"} da {g.chiusoDa ?? "persona non più attiva"} il <Data valore={g.chiusoIl} formato="data-ora" />
                  </p>
                ) : null}
                {g.note ? <p className={stili.note}>{g.note}</p> : null}
              </div>
            </li>
          ))}
        </ul>
      )}
    </Sezione>
  );
}
