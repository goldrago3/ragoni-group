"use client";
// La conferma finale della cancellazione: la casella «ho letto» e il nome della persona scritto a
// mano. Solo con entrambi l'azione chiama cancella_dati_contatto.
import { useActionState } from "react";
import { STATO_VUOTO } from "@/lib/moduli";
import { BarraAzioni, Campo, Casella, Pulsante } from "@/ui";
import { RiepilogoErrori } from "../../../_parti/RiepilogoErrori";
import { idCampo } from "../../../_parti/valori";
import { cancellaDatiAzione } from "../azioni";
import { NOMI_CAMPI_CANCELLAZIONE } from "../tipi";
import stili from "../../impostazioni.module.css";

export function ModuloCancellazione({ contattoId, nome, parziale, indietro }: { contattoId: string; nome: string; parziale: boolean; indietro: string }) {
  const [stato, invia, inAttesa] = useActionState(cancellaDatiAzione, STATO_VUOTO);
  return (
    <form action={invia} noValidate className={stili.modulo}>
      <input type="hidden" name="contatto" value={contattoId} />
      <RiepilogoErrori stato={stato} nomi={NOMI_CAMPI_CANCELLAZIONE} />
      <Casella
        id={idCampo("letto")}
        nome="letto"
        etichetta="Ho letto che cosa si cancella e che cosa resta. Non si torna indietro."
        errore={stato.errori?.letto}
        defaultChecked={Boolean(stato.valori?.letto)}
      />
      <Campo
        id={idCampo("nome")}
        nome="nome"
        etichetta="Per confermare, scrivi il nome della persona"
        aiuto={`Così com'è in rubrica: ${nome}`}
        autoComplete="off"
        spellCheck={false}
        defaultValue={stato.valori?.nome ?? ""}
        errore={stato.errori?.nome}
        maxLength={200}
      />
      <BarraAzioni nota="Dal gestionale i dati cancellati non si recuperano più.">
        <Pulsante href={indietro} variante="secondario">
          Annulla
        </Pulsante>
        <Pulsante type="submit" variante="pericolo" disabled={inAttesa}>
          {inAttesa ? "Cancellazione…" : parziale ? "Cancella i dati (in parte)" : "Cancella i dati"}
        </Pulsante>
      </BarraAzioni>
    </form>
  );
}
