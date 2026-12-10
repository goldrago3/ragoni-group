"use client";
// Il comando principale del sopralluogo in corso: «Scatta foto», nella fascia in basso dove
// arriva il pollice, da qualsiasi punto della pagina. Apre la fotocamera posteriore; le foto
// vanno nella stessa coda della sezione Foto. Il numero dice quante sono ancora da caricare.
import { useEffect, useRef, type ChangeEvent } from "react";
import { Icona } from "@/ui";
import { conteggi } from "../_lib/coda";
import { useFotoSopralluogo } from "./ContestoFoto";
import stili from "../sopralluogo.module.css";

export function PulsanteScatta() {
  const { coda, motore } = useFotoSopralluogo();
  const campo = useRef<HTMLInputElement>(null);
  const { daCaricare } = conteggi(coda);

  // Con la connessione lenta si scatta anche prima che la pagina sia pronta: le foto restano nel
  // campo e nessuno le ha ancora prese. Appena la pagina è pronta vanno in coda.
  useEffect(() => {
    const input = campo.current;
    const file = Array.from(input?.files ?? []);
    if (!input || file.length === 0) return;
    input.value = "";
    motore.aggiungi(file);
  }, [motore]);

  function scattate(evento: ChangeEvent<HTMLInputElement>) {
    const file = Array.from(evento.target.files ?? []);
    // Il campo si svuota subito: pronto per le prossime foto, e nessuna si prende due volte.
    evento.target.value = "";
    if (file.length > 0) motore.aggiungi(file);
  }

  return (
    <label className={stili.scatta}>
      <input ref={campo} type="file" accept="image/*" capture="environment" multiple className="solo-lettori" onChange={scattate} />
      <Icona nome="sopralluogo" dimensione={20} />
      <span>Scatta foto</span>
      {daCaricare > 0 ? (
        <span className={stili.contatore}>
          <span className="solo-lettori">, da caricare: </span>
          {daCaricare}
        </span>
      ) : null}
    </label>
  );
}
