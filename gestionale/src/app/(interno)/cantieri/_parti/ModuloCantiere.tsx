"use client";
// Il modulo dei dati di un cantiere, nuovo o da modificare. Un cantiere nuovo è per un cliente
// (consulenza di Ragoni Renovation: immobile del cliente e cliente) o per una nostra operazione
// (Ragoni Group): la scelta mostra i campi giusti. Client per useActionState e per la scelta.
import { useActionState, useState } from "react";
import { STATO_VUOTO } from "@/lib/moduli";
import { AreaTesto, BarraAzioni, CampoData, CampoImporto, GrigliaCampi, Gruppo, Pulsante, Scelta, Selezione, type Opzione } from "@/ui";
import { RiepilogoErrori } from "../../_parti/RiepilogoErrori";
import { idCampo } from "../../_parti/valori";
import { NOMI_STATI_CANTIERE, STATI_CANTIERE } from "../_lib/nomi";
import { creaCantiereAzione, modificaCantiereAzione } from "../azioni";
import { NOMI_CAMPI_CANTIERE } from "../tipi";
import stili from "../cantieri.module.css";

const OPZIONI_STATI: Opzione[] = STATI_CANTIERE.map((s) => ({ valore: s, etichetta: NOMI_STATI_CANTIERE[s].etichetta }));

const COMMITTENTI = [
  { valore: "cliente", etichetta: "Un cliente", descrizione: "Consulenza di Ragoni Renovation: l'immobile è del cliente, che paga imprese e tecnici." },
  { valore: "operazione", etichetta: "Una nostra operazione", descrizione: "Ragoni Group: i lavori sono su un immobile di un'operazione." },
];

export interface ModuloCantiereProps {
  /** Il cantiere da modificare; senza, il modulo ne crea uno nuovo. */
  cantiereId?: string;
  /** Per un cantiere nuovo: immobili dei clienti, clienti e operazioni. */
  opzioni?: { beni: Opzione[]; clienti: Opzione[]; operazioni: Opzione[] };
  /** In modifica: i clienti, solo se il cantiere è di un cliente (il cliente si può correggere). */
  clienti?: Opzione[];
  iniziali: Readonly<Record<string, string>>;
  annulla: string;
}

export function ModuloCantiere({ cantiereId, opzioni, clienti, iniziali, annulla }: ModuloCantiereProps) {
  const [stato, invia, inAttesa] = useActionState(cantiereId ? modificaCantiereAzione : creaCantiereAzione, STATO_VUOTO);
  const v = stato.valori ?? iniziali;
  const e = stato.errori ?? {};
  const [committente, setCommittente] = useState(v.committente === "operazione" ? "operazione" : "cliente");

  return (
    <form action={invia} noValidate className={stili.modulo}>
      {cantiereId ? <input type="hidden" name="cantiereId" value={cantiereId} /> : null}
      <RiepilogoErrori stato={stato} nomi={NOMI_CAMPI_CANTIERE} />

      {opzioni ? (
        <>
          {/* La scelta cambia i campi sotto: l'evento sale dai pulsanti radio. */}
          <div
            onChange={(evento) => {
              const scelto = evento.target as HTMLInputElement;
              if (scelto.name === "committente") setCommittente(scelto.value);
            }}
          >
            <Scelta
              legenda="Per chi sono i lavori"
              nome="committente"
              opzioni={COMMITTENTI}
              valore={committente}
              errore={e.committente}
              obbligatorio
            />
          </div>
          <GrigliaCampi>
            {committente === "cliente" ? (
              <>
                <Selezione
                  id={idCampo("beneId")}
                  etichetta="Immobile del cliente"
                  nome="beneId"
                  larghezza="meta"
                  vuota={opzioni.beni.length > 0 ? "Scegli l'immobile" : "Nessun immobile di clienti"}
                  opzioni={opzioni.beni}
                  defaultValue={v.beneId ?? ""}
                  errore={e.beneId}
                  aiuto="Gli immobili dei clienti di Ragoni Renovation. Il cantiere prende codice e nome dall'immobile."
                  required
                />
                <Selezione
                  id={idCampo("clienteId")}
                  etichetta="Cliente"
                  nome="clienteId"
                  larghezza="meta"
                  vuota={opzioni.clienti.length > 0 ? "Scegli il cliente" : "Nessun cliente in rubrica"}
                  opzioni={opzioni.clienti}
                  defaultValue={v.clienteId ?? ""}
                  errore={e.clienteId}
                  required
                />
              </>
            ) : (
              <Selezione
                id={idCampo("operazioneId")}
                etichetta="Operazione"
                nome="operazioneId"
                vuota={opzioni.operazioni.length > 0 ? "Scegli l'operazione" : "Nessuna operazione"}
                opzioni={opzioni.operazioni}
                defaultValue={v.operazioneId ?? ""}
                errore={e.operazioneId}
                aiuto="Il cantiere sta sull'immobile dell'operazione."
                required
              />
            )}
          </GrigliaCampi>
        </>
      ) : clienti ? (
        <GrigliaCampi>
          <Selezione
            id={idCampo("clienteId")}
            etichetta="Cliente"
            nome="clienteId"
            opzioni={clienti}
            defaultValue={v.clienteId ?? ""}
            errore={e.clienteId}
            aiuto="L'immobile non si cambia: dà codice e nome al cantiere."
          />
        </GrigliaCampi>
      ) : null}

      <Gruppo legenda="Stato e tempi">
        <GrigliaCampi>
          <Selezione
            id={idCampo("stato")}
            etichetta="Stato"
            nome="stato"
            larghezza="terzo"
            opzioni={OPZIONI_STATI}
            defaultValue={v.stato ?? "preparazione"}
            errore={e.stato}
          />
          <CampoData id={idCampo("inizioPrevisto")} etichetta="Inizio previsto" nome="inizioPrevisto" defaultValue={v.inizioPrevisto} errore={e.inizioPrevisto} facoltativo />
          <CampoData id={idCampo("finePrevista")} etichetta="Fine prevista" nome="finePrevista" defaultValue={v.finePrevista} errore={e.finePrevista} facoltativo />
          <CampoData id={idCampo("inizioEffettivo")} etichetta="Inizio effettivo" nome="inizioEffettivo" defaultValue={v.inizioEffettivo} errore={e.inizioEffettivo} facoltativo />
          <CampoData id={idCampo("fineEffettiva")} etichetta="Fine effettiva" nome="fineEffettiva" defaultValue={v.fineEffettiva} errore={e.fineEffettiva} facoltativo />
        </GrigliaCampi>
      </Gruppo>

      <Gruppo legenda="Budget e lavori">
        <GrigliaCampi>
          <CampoImporto
            id={idCampo("budgetLavori")}
            etichetta="Budget lavori"
            nome="budgetLavori"
            larghezza="terzo"
            defaultValue={v.budgetLavori}
            errore={e.budgetLavori}
            placeholder="Es. 120.000"
            aiuto="Il budget approvato dal cliente, IVA esclusa: è la base del margine. Lo vedono anche tecnico, direttore dei lavori e cliente; le imprese no."
            facoltativo
          />
          <AreaTesto
            id={idCampo("descrizione")}
            etichetta="Descrizione dei lavori"
            nome="descrizione"
            righe={5}
            defaultValue={v.descrizione}
            errore={e.descrizione}
            maxLength={4000}
            aiuto="La legge tutta la squadra del cantiere e il cliente nella sua area: niente note interne."
            facoltativo
          />
        </GrigliaCampi>
      </Gruppo>

      <BarraAzioni nota="I campi senza «(facoltativo)» sono obbligatori.">
        <Pulsante href={annulla} variante="secondario">
          Annulla
        </Pulsante>
        <Pulsante type="submit" disabled={inAttesa}>
          {inAttesa ? "Salvataggio…" : cantiereId ? "Salva il cantiere" : "Crea il cantiere"}
        </Pulsante>
      </BarraAzioni>
    </form>
  );
}
