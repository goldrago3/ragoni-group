"use client";
// Il comando principale del sopralluogo concluso, nella fascia in basso: la scheda dell'immobile.
// Finché ci sono foto da caricare dice quante e porta alla loro coda: salgono anche cambiando
// pagina, ma chi ha appena scattato deve vederle arrivare prima di andarsene.
import { Pulsante } from "@/ui";
import { conteggi } from "../_lib/coda";
import { useFotoSopralluogo } from "./ContestoFoto";

export function AzioneConcluso({ scheda }: { scheda: string }) {
  const { coda } = useFotoSopralluogo();
  const { daCaricare } = conteggi(coda);
  if (daCaricare > 0) {
    return (
      <Pulsante href="#foto" icona="carica">
        {daCaricare === 1 ? "1 foto in caricamento" : `${daCaricare} foto in caricamento`}
      </Pulsante>
    );
  }
  return (
    <Pulsante href={scheda} icona="destra" iconaDopo>
      Scheda immobile
    </Pulsante>
  );
}
