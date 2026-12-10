// I dati dell'operazione: struttura, tipo, offerta, preliminare, rogito, chiusura e note, con il
// comando per modificarli. Un'operazione senza storia (da offrire o abbandonata) si elimina, con
// conferma: l'immobile resta.
import type { SchedaOperazione } from "@/server/moduli/operazioni";
import { Data, Dato, Dialogo, ElencoDati, Importo, Pulsante, Riquadro } from "@/ui";
import { eliminaOperazioneAzione } from "../azioni";
import { NOMI_STRUTTURE, NOMI_TIPI } from "../valori";
import stili from "../operazioni.module.css";

function DataEImporto({ data, importo }: { data: string | null; importo: number | null }) {
  if (!data && importo === null) return <span className="grigio">Non ancora</span>;
  return (
    <>
      <Importo valore={importo} decimali={0} /> · <Data valore={data} />
    </>
  );
}

export function DatiOperazione({ scheda }: { scheda: SchedaOperazione }) {
  const eliminabile = scheda.stato === "da_offrire" || scheda.stato === "abbandonata";
  const modulo = `modulo-elimina-${scheda.id}`;
  return (
    <Riquadro
      titolo="Dati dell'operazione"
      azioni={
        <Pulsante href={`/operazioni/${scheda.id}/modifica`} variante="filo" icona="matita">
          Modifica
        </Pulsante>
      }
      piede={
        eliminabile ? (
          <Dialogo
            titolo={`Eliminare l'operazione ${scheda.codice}?`}
            descrizione="Si eliminano anche gate, cronoprogramma, unità e prospetti. L'immobile resta, con la sua scheda e la check list."
            apri={{ etichetta: "Elimina l'operazione", variante: "pericolo" }}
            azioni={
              <Pulsante type="submit" form={modulo} variante="pericolo">
                Elimina {scheda.codice}
              </Pulsante>
            }
          >
            <form id={modulo} action={eliminaOperazioneAzione}>
              <input type="hidden" name="id" value={scheda.id} />
              <p>Se l&apos;operazione ha già un salvadanaio o posizioni dei soci non si elimina: lasciala abbandonata.</p>
            </form>
          </Dialogo>
        ) : undefined
      }
    >
      <ElencoDati>
        <Dato termine="Struttura">{NOMI_STRUTTURE[scheda.struttura]}</Dato>
        <Dato termine="Tipo">{scheda.tipo ? NOMI_TIPI[scheda.tipo] : <span className="grigio">Da scegliere</span>}</Dato>
        <Dato termine="Offerta">
          <DataEImporto data={scheda.dataOfferta} importo={scheda.importoOfferta} />
        </Dato>
        <Dato termine="Preliminare">{scheda.dataPreliminare ? <Data valore={scheda.dataPreliminare} /> : <span className="grigio">Non ancora</span>}</Dato>
        <Dato termine="Acquisto (rogito)">
          <DataEImporto data={scheda.dataAcquisto} importo={scheda.prezzoAcquisto} />
        </Dato>
        <Dato termine="Chiusura">{scheda.dataChiusura ? <Data valore={scheda.dataChiusura} /> : <span className="grigio">Non ancora</span>}</Dato>
        <Dato termine="Durata prevista">{scheda.durataPrevistaMesi ? `${scheda.durataPrevistaMesi} mesi` : <span className="grigio">Mancante</span>}</Dato>
        <Dato termine="Aperta il">
          <Data valore={scheda.creatoIl} />
        </Dato>
      </ElencoDati>
      {scheda.note ? <p className={stili.note}>{scheda.note}</p> : null}
    </Riquadro>
  );
}
