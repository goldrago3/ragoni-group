"use client";
// Finestra di dialogo sul <dialog> nativo: fuoco intrappolato, Esc per chiudere e sfondo inerte
// li fa il browser. Sul telefono sale dal basso, come un foglio.
//
//   <Dialogo titolo="Archiviare ML-031?" apri={{ etichetta: "Archivia", variante: "pericolo" }}
//     azioni={<Pulsante type="submit" form="archivia" variante="pericolo">Archivia</Pulsante>}>
//     <form id="archivia" action={archivia}>…</form>
//   </Dialogo>
import { useId, useRef, type MouseEvent, type ReactNode } from "react";
import { classi } from "./classi";
import { Icona, type NomeIcona } from "./icone";
import { Pulsante, type DimensionePulsante, type VariantePulsante } from "./Pulsante";
import stili from "./Dialogo.module.css";

export interface ApriDialogo {
  etichetta: string;
  variante?: VariantePulsante;
  dimensione?: DimensionePulsante;
  icona?: NomeIcona;
}

export interface DialogoProps {
  titolo: ReactNode;
  /** Il pulsante che apre il dialogo. */
  apri: ApriDialogo;
  children: ReactNode;
  /** Una riga sotto il titolo: che cosa succede, se si può tornare indietro. */
  descrizione?: ReactNode;
  /** Comandi in fondo, accanto ad «Annulla». Il principale per ultimo. */
  azioni?: ReactNode;
  /** Il testo del pulsante che chiude senza fare niente. */
  annulla?: string;
  larghezza?: "stretta" | "larga";
  className?: string;
}

export function Dialogo({ titolo, apri, children, descrizione, azioni, annulla = "Annulla", larghezza = "stretta", className }: DialogoProps) {
  const finestra = useRef<HTMLDialogElement>(null);
  const idTitolo = useId();
  const idDescrizione = useId();

  function chiudi() {
    finestra.current?.close();
  }

  // Un clic sullo sfondo (fuori dal riquadro) chiude, come Esc.
  function cliccaSfondo(evento: MouseEvent<HTMLDialogElement>) {
    if (evento.target === evento.currentTarget) chiudi();
  }

  return (
    <>
      <Pulsante
        variante={apri.variante ?? "secondario"}
        dimensione={apri.dimensione}
        icona={apri.icona}
        aria-haspopup="dialog"
        onClick={() => finestra.current?.showModal()}
      >
        {apri.etichetta}
      </Pulsante>
      <dialog
        ref={finestra}
        className={classi(stili.dialogo, className)}
        data-larghezza={larghezza}
        aria-labelledby={idTitolo}
        aria-describedby={descrizione ? idDescrizione : undefined}
        onClick={cliccaSfondo}
      >
        <div className={stili.riquadro}>
          <header className={stili.testa}>
            <h2 id={idTitolo} className={stili.titolo}>
              {titolo}
            </h2>
            <button type="button" className={stili.chiudi} onClick={chiudi}>
              <Icona nome="chiudi" />
              <span className="solo-lettori">Chiudi</span>
            </button>
          </header>
          {descrizione ? (
            <p id={idDescrizione} className={stili.descrizione}>
              {descrizione}
            </p>
          ) : null}
          <div className={stili.corpo}>{children}</div>
          <footer className={stili.piede}>
            <Pulsante variante="secondario" onClick={chiudi}>
              {annulla}
            </Pulsante>
            {azioni}
          </footer>
        </div>
      </dialog>
    </>
  );
}
