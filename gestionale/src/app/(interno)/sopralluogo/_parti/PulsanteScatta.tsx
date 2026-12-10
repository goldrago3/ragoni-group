"use client";
// Il comando principale del sopralluogo in corso: «Scatta foto», nella fascia in basso dove
// arriva il pollice, da qualsiasi punto della pagina. Apre la fotocamera posteriore; le foto
// vanno nella stessa coda della sezione Foto. Il numero dice quante sono ancora da caricare.
import { useState, type ChangeEvent } from "react";
import { Icona } from "@/ui";
import { conteggi } from "../_lib/coda";
import { useFotoSopralluogo } from "./ContestoFoto";
import stili from "../sopralluogo.module.css";

export function PulsanteScatta() {
  const { coda, motore } = useFotoSopralluogo();
  const [giro, setGiro] = useState(0);
  const { daCaricare } = conteggi(coda);

  function scattate(evento: ChangeEvent<HTMLInputElement>) {
    const file = Array.from(evento.target.files ?? []);
    if (file.length > 0) motore.aggiungi(file);
    setGiro((prima) => prima + 1);
  }

  return (
    <label className={stili.scatta}>
      <input key={giro} type="file" accept="image/*" capture="environment" multiple className="solo-lettori" onChange={scattate} />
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
