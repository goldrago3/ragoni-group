"use client";
// Il modulo con cui si lavora una richiesta o un iscritto del sito: lo stato e le note interne.
// Una colonna sola: sul telefono si compila dall'alto in basso.
import { useActionState } from "react";
import { STATO_VUOTO, type StatoAzione } from "@/lib/moduli";
import { AreaTesto, GrigliaCampi, Pulsante, Selezione, type Opzione } from "@/ui";
import { RiepilogoErrori } from "../_parti/RiepilogoErrori";
import { idCampo } from "../_parti/valori";
import { MASSIMO_NOTE, NOMI_CAMPI_LAVORA } from "./valori";
import stili from "./sito.module.css";

export interface ModuloLavoraProps {
  id: string;
  stato: string;
  note: string;
  stati: readonly Opzione[];
  azione: (prima: StatoAzione, dati: FormData) => Promise<StatoAzione>;
}

export function ModuloLavora({ id, stato: statoIniziale, note, stati, azione }: ModuloLavoraProps) {
  const [stato, invia, inAttesa] = useActionState(azione, STATO_VUOTO);
  const scritti = stato.valori;
  const errori = stato.errori ?? {};
  return (
    <form action={invia} className={stili.modulo}>
      <RiepilogoErrori stato={stato} nomi={NOMI_CAMPI_LAVORA} />
      <input type="hidden" name="id" value={id} />
      <GrigliaCampi>
        <Selezione id={idCampo("stato")} etichetta="Stato" nome="stato" opzioni={stati} defaultValue={scritti?.stato ?? statoIniziale} errore={errori.stato} larghezza="meta" />
        <AreaTesto
          id={idCampo("note")}
          etichetta="Note"
          nome="note"
          righe={4}
          defaultValue={scritti?.note ?? note}
          errore={errori.note}
          maxLength={MASSIMO_NOTE}
          aiuto="Solo per noi: chi ha chiamato, quando, che cosa si è detto."
          facoltativo
          larghezza="piena"
        />
      </GrigliaCampi>
      <div className={stili.comandi}>
        <Pulsante type="submit" disabled={inAttesa}>
          {inAttesa ? "Salvo…" : "Salva"}
        </Pulsante>
      </div>
    </form>
  );
}
