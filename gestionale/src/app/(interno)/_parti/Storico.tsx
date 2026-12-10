// Lo storico di una scheda: chi ha cambiato che cosa e quando, dal registro attività (in sola
// aggiunta). Si mette in fondo alle schede, chiuso: si apre quando serve.
//
//   <Storico utente={utente} tabella="beni" rigaId={bene.id} nomi={{ prezzo_richiesto: "Prezzo richiesto" }} />
//
// Con le tabelle accanto della scheda (stessa chiave), il loro storico entra in quello della scheda:
//
//   <Storico utente={utente} tabella={["posizioni", "posizioni_note"]} rigaId={p.id} nomi={{ testo: "Note" }} />
import { formatoDataOra } from "@/lib/formato";
import type { Utente } from "@/server/contesto";
import { storicoDi } from "@/server/moduli/storico";
import { eInterno } from "@/server/ruoli";
import stili from "./parti.module.css";

const AZIONI = { inserimento: "ha creato", modifica: "ha modificato", cancellazione: "ha cancellato", evento: "evento" } as const;
const CANALI = { web: "", mcp: " tramite Claude", sistema: " (sistema)" } as const;

function valore(v: unknown): string {
  if (v === null || v === undefined || v === "") return "vuoto";
  // I dati personali il registro li scrive come «***» (registra_modifica): non sono un valore.
  if (v === "***") return "nascosto";
  if (typeof v === "boolean") return v ? "sì" : "no";
  if (typeof v === "object") return JSON.stringify(v).slice(0, 120);
  const testo = String(v);
  return testo.length > 120 ? `${testo.slice(0, 117)}…` : testo;
}

export async function Storico({
  utente,
  tabella,
  rigaId,
  nomi = {},
}: {
  utente: Utente;
  /** La tabella della scheda, o lei e le tabelle accanto con la stessa chiave. */
  tabella: string | readonly string[];
  rigaId: string;
  /** Il nome leggibile dei campi: { prezzo_richiesto: "Prezzo richiesto" }. */
  nomi?: Readonly<Record<string, string>>;
}) {
  if (!eInterno(utente.ruolo)) return null;
  const voci = await storicoDi(utente, tabella, rigaId);
  if (voci.length === 0) return null;
  const principale = typeof tabella === "string" ? tabella : tabella[0];
  const tutta = principale ? `/impostazioni/registro?${new URLSearchParams({ tabella: principale, riga: rigaId }).toString()}` : null;
  return (
    <details className={stili.storico}>
      <summary className={stili.storicoTitolo}>Storico delle modifiche ({voci.length})</summary>
      <ol className={stili.storicoElenco}>
        {voci.map((v) => (
          <li key={v.id} className={stili.storicoVoce}>
            <p className="piccolo">
              <span className="cifre">{formatoDataOra(v.quando)}</span> · {v.chi ?? "Sistema"}
              {CANALI[v.canale]} {v.azione === "evento" ? (v.evento ?? AZIONI.evento) : AZIONI[v.azione]}
            </p>
            {v.cambi.length > 0 ? (
              <ul className={`${stili.storicoCambi} piccolo grigio`}>
                {v.cambi.slice(0, 12).map((c) => (
                  <li key={c.campo}>
                    {nomi[c.campo] ?? c.campo.replaceAll("_", " ")}: {valore(c.prima)} → {valore(c.dopo)}
                  </li>
                ))}
              </ul>
            ) : null}
          </li>
        ))}
      </ol>
      {tutta ? (
        <p className="piccolo">
          <a href={tutta}>Tutta la storia nel registro</a>
        </p>
      ) : null}
    </details>
  );
}
