"use client";
// Finestra di dialogo sul <dialog> nativo: fuoco intrappolato, Esc per chiudere e sfondo inerte
// li fa il browser. Sul telefono sale dal basso, come un foglio.
//
//   <Dialogo titolo="Archiviare ML-031?" apri={{ etichetta: "Archivia", variante: "pericolo" }}
//     azioni={<Pulsante type="submit" form="archivia" variante="pericolo">Archivia</Pulsante>}>
//     <form id="archivia" action={archivia}>…</form>
//   </Dialogo>
//
// FinestraDialogo è la sola finestra, senza il pulsante: per chi la apre da sé con showModal()
// (per esempio «Esci», che chiede conferma solo se sul telefono c'è lavoro in sospeso).
import { useId, useRef, type MouseEvent, type ReactNode, type Ref } from "react";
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

export interface FinestraDialogoProps {
  titolo: ReactNode;
  children?: ReactNode;
  /** Una riga sotto il titolo: che cosa succede, se si può tornare indietro. */
  descrizione?: ReactNode;
  /** Comandi in fondo, accanto ad «Annulla». Il principale per ultimo. */
  azioni?: ReactNode;
  /** Il testo del pulsante che chiude senza fare niente. */
  annulla?: string;
  larghezza?: "stretta" | "larga";
  className?: string;
  /** Il <dialog>, per aprirlo con showModal(). */
  ref?: Ref<HTMLDialogElement>;
  /** Alla chiusura, in qualunque modo (Esc, sfondo, «Annulla», close()). */
  onClose?: () => void;
}

export interface DialogoProps extends Omit<FinestraDialogoProps, "ref" | "onClose" | "children"> {
  /** Il pulsante che apre il dialogo. */
  apri: ApriDialogo;
  children: ReactNode;
}

export function FinestraDialogo({ titolo, children, descrizione, azioni, annulla = "Annulla", larghezza = "stretta", className, ref, onClose }: FinestraDialogoProps) {
  const idTitolo = useId();
  const idDescrizione = useId();

  function chiudi(evento: MouseEvent<HTMLElement>) {
    evento.currentTarget.closest("dialog")?.close();
  }

  // Un clic sullo sfondo (fuori dal riquadro) chiude, come Esc.
  function cliccaSfondo(evento: MouseEvent<HTMLDialogElement>) {
    if (evento.target === evento.currentTarget) evento.currentTarget.close();
  }

  return (
    <dialog
      ref={ref}
      className={classi(stili.dialogo, className)}
      data-larghezza={larghezza}
      aria-labelledby={idTitolo}
      aria-describedby={descrizione ? idDescrizione : undefined}
      onClick={cliccaSfondo}
      onClose={onClose}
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
        {children ? <div className={stili.corpo}>{children}</div> : null}
        <footer className={stili.piede}>
          <Pulsante variante="secondario" onClick={chiudi}>
            {annulla}
          </Pulsante>
          {azioni}
        </footer>
      </div>
    </dialog>
  );
}

export function Dialogo({ apri, ...finestra }: DialogoProps) {
  const riferimento = useRef<HTMLDialogElement>(null);

  return (
    <>
      <Pulsante
        variante={apri.variante ?? "secondario"}
        dimensione={apri.dimensione}
        icona={apri.icona}
        aria-haspopup="dialog"
        onClick={() => riferimento.current?.showModal()}
      >
        {apri.etichetta}
      </Pulsante>
      <FinestraDialogo ref={riferimento} {...finestra} />
    </>
  );
}
