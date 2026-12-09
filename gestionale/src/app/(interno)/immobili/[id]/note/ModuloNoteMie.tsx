"use client";
// Il modulo delle Note mie: un campo solo, per l'amministratore. Client solo per useActionState.
import { useActionState } from "react";
import { STATO_VUOTO } from "@/lib/moduli";
import { AreaTesto, BarraAzioni, Pulsante } from "@/ui";
import { RiepilogoErrori } from "../../../_parti/RiepilogoErrori";
import { idCampo } from "../../../_parti/valori";
import { salvaNoteMieAzione } from "../../azioni";
import { NOMI_CAMPI_NOTE } from "../../tipi";
import moduli from "../../../mercato/moduli.module.css";

export function ModuloNoteMie({ beneId, testo }: { beneId: string; testo: string }) {
  const [stato, invia, inAttesa] = useActionState(salvaNoteMieAzione, STATO_VUOTO);
  const valore = stato.valori?.noteMie ?? testo;

  return (
    <form action={invia} noValidate className={moduli.modulo}>
      <input type="hidden" name="bene" value={beneId} />
      <RiepilogoErrori stato={stato} nomi={NOMI_CAMPI_NOTE} />
      <AreaTesto
        id={idCampo("noteMie")}
        etichetta="Note mie"
        nome="noteMie"
        righe={10}
        defaultValue={valore}
        errore={stato.errori?.noteMie}
        maxLength={8000}
        aiuto="Fino a 8.000 caratteri. Vuoto = nessuna nota."
        facoltativo
      />
      <BarraAzioni nota="Le leggono anche i soci; Claude e le automazioni non possono scriverle.">
        <Pulsante href={`/immobili/${beneId}`} variante="secondario">
          Annulla
        </Pulsante>
        <Pulsante type="submit" disabled={inAttesa}>
          {inAttesa ? "Salvataggio…" : "Salva le note"}
        </Pulsante>
      </BarraAzioni>
    </form>
  );
}
