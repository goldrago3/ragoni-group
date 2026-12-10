// Quello che serve davanti alla porta: com'è l'immobile in quattro dati, a che punto è in
// Pipeline o all'asta, e chi chiamare se non apre nessuno (l'agente, il custode) con il numero
// da toccare. Sotto, il collegamento alla check list documentale, che resta nella scheda.
import type { ContestoBene } from "@/server/moduli/sopralluogo";
import { Assente, Data, Dato, ElencoDati, EtichettaStato, Pulsante, Sezione, Superficie, type Tono } from "@/ui";
import { Telefono } from "../../_parti/Telefono";
import { NOMI_STATI_LOTTO, NOMI_TIPOLOGIE } from "../../immobili/valori";
import { nomeDi, NOMI_OCCUPAZIONI, NOMI_STATI, TONI_STATI } from "../../mercato/valori";
import stili from "../sopralluogo.module.css";

function tonoAnnuncio(stato: string): Tono {
  return (TONI_STATI as Readonly<Record<string, Tono>>)[stato] ?? "neutro";
}

export function AllaPorta({ contesto }: { contesto: ContestoBene }) {
  const { bene, annuncio, lotto } = contesto;
  const contatti = [
    annuncio && (annuncio.agente || annuncio.telefono) ? { ruolo: "Agente", nome: annuncio.agente, telefono: annuncio.telefono } : null,
    lotto && (lotto.custode || lotto.telefono) ? { ruolo: "Custode", nome: lotto.custode, telefono: lotto.telefono } : null,
  ].filter((c) => c !== null);
  return (
    <Sezione titolo="Alla porta" id="alla-porta">
      <ElencoDati colonne={2} etichetta="L'immobile">
        <Dato termine="Tipologia">{nomeDi(NOMI_TIPOLOGIE, bene.tipologia) ?? <Assente />}</Dato>
        <Dato termine="Piano">{bene.piano ?? <Assente />}</Dato>
        <Dato termine="Superficie">
          <Superficie mq={bene.mq} />
        </Dato>
        <Dato termine="Occupazione">{nomeDi(NOMI_OCCUPAZIONI, bene.occupazione) ?? <Assente />}</Dato>
        {annuncio ? (
          <Dato
            termine="Pipeline"
            nota={
              annuncio.prossimaMossa || annuncio.quando ? (
                <>
                  {annuncio.prossimaMossa ?? "Prossima mossa"}
                  {annuncio.quando ? (
                    <>
                      {" · "}
                      <Data valore={annuncio.quando} />
                    </>
                  ) : null}
                </>
              ) : undefined
            }
          >
            <EtichettaStato tono={tonoAnnuncio(annuncio.stato)}>{nomeDi(NOMI_STATI, annuncio.stato)}</EtichettaStato>
          </Dato>
        ) : null}
        {lotto ? (
          <Dato
            termine="Asta"
            nota={
              lotto.visita ? (
                <>
                  Visita <Data valore={lotto.visita} formato="data-ora" />
                </>
              ) : undefined
            }
          >
            <EtichettaStato>{nomeDi(NOMI_STATI_LOTTO, lotto.stato)}</EtichettaStato>
          </Dato>
        ) : null}
      </ElencoDati>
      {contatti.length > 0 ? (
        <ul className={stili.contatti} aria-label="Chi chiamare">
          {contatti.map((c) => (
            <li key={c.ruolo} className={stili.contatto}>
              <span className={stili.ruolo}>{c.ruolo}</span>
              <strong>{c.nome ?? <Assente />}</strong>
              {c.telefono ? <Telefono numero={c.telefono} grande /> : <span className={stili.ruolo}>Telefono non in rubrica</span>}
            </li>
          ))}
        </ul>
      ) : null}
    </Sezione>
  );
}

/** La check list documentale (visure, titoli, condominio…) si tiene nella scheda: qui il conto e il collegamento. */
export function ChecklistDocumentale({ beneId, checklist }: { beneId: string; checklist: ContestoBene["checklist"] }) {
  const { totale, chiuse, problemi } = checklist;
  return (
    <Sezione
      titolo="Check list documentale"
      descrizione="Visure, titoli, impianti, condominio: si segue nella scheda dell'immobile."
      azioni={
        <Pulsante href={`/immobili/${beneId}#checklist`} variante="filo" dimensione="piccolo" icona="destra" iconaDopo>
          Apri
        </Pulsante>
      }
    >
      <p className={stili.schedaRiga}>
        {totale === 0 ? "Nessuna voce ancora." : `${chiuse} di ${totale} voci chiuse`}
        {problemi > 0 ? (
          <>
            {" · "}
            <EtichettaStato tono="negativo">{problemi === 1 ? "1 problema" : `${problemi} problemi`}</EtichettaStato>
          </>
        ) : null}
      </p>
    </Sezione>
  );
}
