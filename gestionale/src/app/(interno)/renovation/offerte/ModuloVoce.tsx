"use client";
// Una voce in più per un'offerta in bozza: dal listino (l'importo lo calcola il server con il
// listino della data dell'offerta, scalando advisory e pacchetto) o scritta a mano per un accordo
// particolare. Client per mostrare solo i campi del tipo e della voce scelti.
import { useActionState, useState, type FormEvent } from "react";
import { STATO_VUOTO } from "@/lib/moduli";
import { Campo, CampoImporto, Casella, GrigliaCampi, Pila, Pulsante, Scelta, Selezione } from "@/ui";
import { RiepilogoErrori } from "../../_parti/RiepilogoErrori";
import { idCampo } from "../../_parti/valori";
import type { VoceDaOffrire } from "../_lib/conti";
import { aggiungiVoceAzione } from "../azioni";
import { NOMI_CAMPI_VOCE } from "../tipi";
import { NOMI_SERVIZI, SERVIZI_RIGA, type ServizioRiga } from "../valori";
import stili from "../renovation.module.css";

const TIPI = [
  { valore: "listino", etichetta: "Dal listino", descrizione: "Prezzo e calcolo del listino in vigore alla data dell'offerta." },
  { valore: "libera", etichetta: "Scritta a mano", descrizione: "Per un accordo particolare: servizio, descrizione e importo." },
];

function sceltaDa(evento: FormEvent<HTMLDivElement>, nome: string): string | null {
  const bersaglio = evento.target;
  return bersaglio instanceof HTMLInputElement && bersaglio.name === nome ? bersaglio.value : null;
}

export interface ModuloVoceProps {
  offertaId: string;
  voci: readonly VoceDaOffrire[];
  /** Senza budget lavori il project management non si calcola: lo si dice prima. */
  conBudget: boolean;
  /** I servizi che l'offerta ha già e che vanno una volta sola: non si offrono di nuovo, nemmeno scritti a mano. */
  giaPresenti?: readonly ServizioRiga[];
}

export function ModuloVoce({ offertaId, voci, conBudget, giaPresenti = [] }: ModuloVoceProps) {
  const [stato, invia, inAttesa] = useActionState(aggiungiVoceAzione, STATO_VUOTO);
  const valori = stato.valori ?? {};
  const errori = stato.errori ?? {};
  const [tipo, setTipo] = useState(valori.tipo === "libera" ? "libera" : "listino");
  const [voce, setVoce] = useState(valori.voce ?? "");
  const scelta = voci.find((v) => v.voce === voce);
  const aiutoVoce = !scelta
    ? "Gli importi li calcola il gestionale."
    : scelta.voce === "project_management" && !conBudget
      ? "Prima scrivi il budget lavori dell'offerta (Modifica): la fee si calcola da lì."
      : scelta.prezzo;

  return (
    <form action={invia} noValidate className={stili.moduloStretto}>
      <input type="hidden" name="offertaId" value={offertaId} />
      <RiepilogoErrori stato={stato} nomi={NOMI_CAMPI_VOCE} />
      <Pila>
        <div
          id={idCampo("tipo")}
          onChange={(evento) => {
            const nuovo = sceltaDa(evento, "tipo");
            if (nuovo === "listino" || nuovo === "libera") setTipo(nuovo);
          }}
        >
          <Scelta legenda="Da dove viene" nome="tipo" opzioni={TIPI} valore={tipo} errore={errori.tipo} inRiga obbligatorio />
        </div>
        {tipo === "listino" ? (
          <GrigliaCampi>
            <Selezione
              id={idCampo("voce")}
              etichetta="Voce del listino"
              nome="voce"
              vuota="Scegli la voce"
              opzioni={voci.map((v) => ({ valore: v.voce, etichetta: v.disponibile ? v.nome : `${v.nome} (manca nel listino)`, disabilitata: !v.disponibile }))}
              defaultValue={valori.voce ?? ""}
              onChange={(evento) => setVoce(evento.currentTarget.value)}
              errore={errori.voce}
              aiuto={aiutoVoce}
              required
            />
            {voce === "programma_investitori" ? (
              <CampoImporto
                id={idCampo("prezzoVendita")}
                etichetta="Prezzo di vendita previsto"
                nome="prezzoVendita"
                larghezza="meta"
                defaultValue={valori.prezzoVendita}
                errore={errori.prezzoVendita}
                placeholder="300.000"
                aiuto="La fee del programma investitori è una sua percentuale."
                required
              />
            ) : null}
          </GrigliaCampi>
        ) : (
          <GrigliaCampi>
            <Selezione
              id={idCampo("servizio")}
              etichetta="Servizio"
              nome="servizio"
              larghezza="meta"
              vuota="Scegli il servizio"
              opzioni={SERVIZI_RIGA.filter((s) => !giaPresenti.includes(s)).map((s) => ({ valore: s, etichetta: NOMI_SERVIZI[s] }))}
              defaultValue={valori.servizio ?? ""}
              errore={errori.servizio}
              required
            />
            <CampoImporto
              id={idCampo("importo")}
              etichetta="Importo"
              nome="importo"
              larghezza="meta"
              defaultValue={valori.importo}
              errore={errori.importo}
              placeholder="500"
              aiuto="IVA esclusa; 0 se è compresa in un'altra voce."
              required
            />
            <Campo
              id={idCampo("descrizione")}
              etichetta="Descrizione"
              nome="descrizione"
              defaultValue={valori.descrizione}
              errore={errori.descrizione}
              aiuto="Come la legge il cliente nell'offerta."
              required
            />
            <Casella
              id={idCampo("scalabile")}
              etichetta="Si scala dalla fee di project management"
              nome="scalabile"
              aiuto="Come advisory e pacchetto: se il cliente firma l'incarico, si toglie dalla fee."
              defaultChecked={valori.scalabile === "1"}
            />
          </GrigliaCampi>
        )}
        <div className={stili.comandi}>
          <Pulsante type="submit" variante="secondario" icona="piu" disabled={inAttesa}>
            {inAttesa ? "Aggiunta…" : "Aggiungi la voce"}
          </Pulsante>
        </div>
      </Pila>
    </form>
  );
}
