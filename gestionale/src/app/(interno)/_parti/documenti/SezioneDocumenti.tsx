// La sezione «Documenti» di una scheda: l'elenco dei documenti legati (con i permessi di chi
// guarda) e, se può caricare, il modulo per aggiungerne. Ogni documento si apre con un link
// firmato di breve durata (/documenti/[id]/apri), e l'apertura finisce nel registro attività.
// Nella scheda di un'operazione gli interni scelgono anche a quale investitore appartiene un
// documento: senza, lo vedono tutti gli investitori dell'operazione (policy documenti_investitore).
// I documenti d'identità li vede e li carica solo l'amministratore: agli altri non si elencano e il
// tipo non si propone (tipiCaricabili; l'azione lo rifiuta comunque).
//
//   <SezioneDocumenti utente={utente} legame={{ beneId: bene.id }} percorso={`/immobili/${bene.id}`} />
import Link from "next/link";
import { formatoData, formatoNumero } from "@/lib/formato";
import type { Utente } from "@/server/contesto";
import { NOMI_TIPI_DOCUMENTO, TIPI_DOCUMENTO, type TipoDocumento } from "@/server/documenti";
import { documentiDi, investitoriOperazione, type Legame } from "@/server/moduli/documenti";
import { eInterno } from "@/server/ruoli";
import { EtichettaStato, Sezione, Vuoto } from "@/ui";
import { ModuloDocumento } from "./ModuloDocumento";
import stili from "./documenti.module.css";
import { tipiCaricabili } from "./valori";

export interface SezioneDocumentiProps {
  utente: Utente;
  legame: Legame;
  /** La pagina in cui sta la sezione: si aggiorna dopo un caricamento. */
  percorso: string;
  titolo?: string;
  /** Il tipo proposto nel modulo: «visura» sulla scheda immobile, «sal» sul cantiere. */
  tipoPredefinito?: TipoDocumento;
  /** false = solo elenco (per esempio nelle pagine di sola lettura). */
  carica?: boolean;
  /** Caselle di visibilità nel modulo (solo per gli interni). */
  visibilita?: { cliente?: boolean; investitori?: boolean };
}

function peso(byte: number): string {
  if (byte < 1024 * 1024) return `${formatoNumero(Math.max(1, Math.round(byte / 1024)))} kB`;
  return `${formatoNumero(byte / (1024 * 1024), { decimali: 1, minimiDecimali: 1 })} MB`;
}

function opzioniTipi(eAdmin: boolean) {
  return tipiCaricabili(TIPI_DOCUMENTO, eAdmin).map((tipo) => ({ valore: tipo, etichetta: NOMI_TIPI_DOCUMENTO[tipo] }));
}

export async function SezioneDocumenti({
  utente,
  legame,
  percorso,
  titolo = "Documenti",
  tipoPredefinito = "altro",
  carica = true,
  visibilita,
}: SezioneDocumentiProps) {
  const interno = eInterno(utente.ruolo);
  const [documenti, investitori] = await Promise.all([
    documentiDi(utente, legame),
    interno && visibilita?.investitori && "operazioneId" in legame ? investitoriOperazione(utente, legame.operazioneId) : null,
  ]);
  const nomi = new Map((investitori ?? []).map((k) => [k.id, k.nome]));
  const campoLegame = Object.fromEntries(Object.entries(legame)) as Record<string, string>;

  return (
    <Sezione titolo={titolo} descrizione={documenti.length > 0 ? `${documenti.length} ${documenti.length === 1 ? "documento" : "documenti"}` : undefined}>
      {documenti.length === 0 ? (
        <Vuoto titolo="Nessun documento" compatto livello={3}>
          {carica ? "Carica visure, planimetrie, contratti e foto: restano qui, con la data e chi li ha caricati." : null}
        </Vuoto>
      ) : (
        <ul className={stili.elenco}>
          {documenti.map((d) => (
            <li key={d.id} className={stili.voce}>
              <Link href={`/documenti/${d.id}/apri`} className={stili.apri} prefetch={false}>
                <span className={stili.titolo}>{d.titolo}</span>
                <span className={`${stili.dettagli} grigio piccolo`}>
                  {NOMI_TIPI_DOCUMENTO[d.tipo]} · {formatoData(d.data_documento ?? d.creato_il)} · {peso(d.dimensione)}
                </span>
              </Link>
              {interno && (d.visibile_cliente || d.visibile_investitori) ? (
                <span className={stili.etichette}>
                  {d.visibile_cliente ? <EtichettaStato tono="neutro">Cliente</EtichettaStato> : null}
                  {d.visibile_investitori ? (
                    <EtichettaStato tono="neutro">
                      {investitori && d.contatto_id ? `Solo per ${nomi.get(d.contatto_id) ?? "una persona"}` : "Investitori"}
                    </EtichettaStato>
                  ) : null}
                </span>
              ) : null}
            </li>
          ))}
        </ul>
      )}
      {carica ? (
        <details className={stili.aggiungi}>
          <summary className={stili.aggiungiTitolo}>Carica un documento</summary>
          <ModuloDocumento
            legame={campoLegame}
            tipi={opzioniTipi(utente.eAdmin)}
            tipoPredefinito={tipoPredefinito === "identita" && !utente.eAdmin ? "altro" : tipoPredefinito}
            percorso={percorso}
            visibilita={interno ? visibilita : undefined}
            investitori={investitori?.map((k) => ({ valore: k.id, etichetta: k.nome }))}
          />
        </details>
      ) : null}
    </Sezione>
  );
}
