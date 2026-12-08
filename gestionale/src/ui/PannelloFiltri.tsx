"use client";
// Il pannello dei campi dei filtri: sul telefono si apre e si chiude con «Filtri»; sul computer
// è sempre aperto e il pulsante non c'è (lo decide il CSS, non JavaScript: niente salti).
import { useId, useState, type ReactNode } from "react";
import { Icona } from "./icone";
import stili from "./Filtri.module.css";

export function PannelloFiltri({ conteggio, children }: { conteggio: number; children: ReactNode }) {
  const [aperto, setAperto] = useState(false);
  const id = useId();
  return (
    <>
      <button type="button" className={stili.apri} aria-expanded={aperto} aria-controls={id} onClick={() => setAperto((prima) => !prima)}>
        <Icona nome="filtri" dimensione={18} />
        <span>Filtri</span>
        {conteggio > 0 ? (
          <span className={stili.conteggio}>
            <span className="solo-lettori">, attivi: </span>
            {conteggio}
          </span>
        ) : null}
        <Icona nome="giu" dimensione={16} className={stili.freccia} />
      </button>
      <div id={id} className={stili.pannello} data-aperto={aperto ? "" : undefined}>
        {children}
      </div>
    </>
  );
}
