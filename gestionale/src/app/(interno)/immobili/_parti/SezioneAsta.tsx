// La sezione «Asta» della scheda, in sola lettura: il riepilogo del lotto (procedura, prezzi,
// date, persone). Il lotto si segue e si modifica dalle Aste, che hanno il loro flusso.
import type { LottoScheda } from "@/server/moduli/immobili";
import { Assente, Data, DataRelativa, Dato, ElencoDati, Importo, Numero, Percentuale, Pulsante, Sezione } from "@/ui";
import { nomeDi } from "../../mercato/valori";
import { NOMI_CENSIMENTO, NOMI_MODALITA, NOMI_STATI_LOTTO } from "../valori";

/** Un lotto chiuso o scartato non ha più scadenze: le sue date si scrivono e basta. */
function vivo(lotto: LottoScheda): boolean {
  return lotto.censimento !== "chiuso" && lotto.censimento !== "scartato";
}

export function SezioneAsta({ lotto, oggi }: { lotto: LottoScheda; oggi: string }) {
  const procedura = [lotto.tribunale, lotto.rge ? `RGE ${lotto.rge}` : null, lotto.numeroLotto ? `lotto ${lotto.numeroLotto}` : null]
    .filter((parte): parte is string => Boolean(parte))
    .join(", ");
  const scadenza = (valore: string | null) =>
    vivo(lotto) ? <DataRelativa valore={valore} tipo="scadenza" oggi={oggi} /> : <Data valore={valore} />;

  return (
    <Sezione
      titolo="Asta"
      descrizione="In sola lettura: il lotto si segue dalle Aste."
      azioni={
        <Pulsante href={`/aste/${lotto.id}`} variante="filo" icona="aste">
          Apri il lotto
        </Pulsante>
      }
    >
      <ElencoDati colonne={2}>
        <Dato termine="Procedura" largo>
          {procedura || <Assente />}
        </Dato>
        <Dato termine="Censimento">{nomeDi(NOMI_CENSIMENTO, lotto.censimento) ?? <Assente />}</Dato>
        <Dato termine="Stato del lotto">{nomeDi(NOMI_STATI_LOTTO, lotto.stato) ?? <Assente />}</Dato>
        <Dato termine="Esperimento" numero>
          <Numero valore={lotto.esperimento} />
        </Dato>
        <Dato termine="Modalità">{nomeDi(NOMI_MODALITA, lotto.modalita) ?? <Assente />}</Dato>
        <Dato termine="Prezzo base" numero>
          <Importo valore={lotto.prezzoBase} decimali={0} />
        </Dato>
        <Dato termine="Offerta minima" numero>
          <Importo valore={lotto.offertaMinima} decimali={0} />
        </Dato>
        <Dato termine="Rilancio minimo" numero>
          <Importo valore={lotto.rilancioMinimo} decimali={0} />
        </Dato>
        <Dato termine="Cauzione" numero>
          <Percentuale frazione={lotto.cauzionePercentuale} decimali={2} minimiDecimali={0} />
        </Dato>
        <Dato termine="Termine delle offerte">{scadenza(lotto.termineOfferte)}</Dato>
        <Dato termine="Data dell'asta">{scadenza(lotto.dataAsta)}</Dato>
        <Dato termine="Visita" nota={!lotto.visita && lotto.visitaEntro ? <>Da chiedere entro il <Data valore={lotto.visitaEntro} /></> : undefined}>
          {lotto.visita ? <Data valore={lotto.visita} formato="estesa" /> : <Assente />}
        </Dato>
        <Dato termine="Delegato">{lotto.delegato ?? <Assente />}</Dato>
        <Dato termine="Custode">{lotto.custode ?? <Assente />}</Dato>
        <Dato termine="Prossima mossa" nota={lotto.quando ? scadenza(lotto.quando) : undefined}>
          {lotto.prossimaMossa ?? <Assente />}
        </Dato>
        {lotto.motivoScarto ? (
          <Dato termine="Motivo dello scarto" largo>
            {lotto.motivoScarto}
          </Dato>
        ) : null}
      </ElencoDati>
    </Sezione>
  );
}
