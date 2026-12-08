// Menu di azioni secondarie («Duplica», «Archivia», «Scarica PDF») su <details>/<summary>:
// si apre con un clic, Invio o spazio, senza JavaScript. Il guscio lo chiude con Esc, con un
// clic fuori e cambiando pagina (data-tendina). Non è il widget ARIA «menu»: è una tendina di
// collegamenti e pulsanti normali, che si raggiungono con Tab.
import Link from "next/link";
import type { ButtonHTMLAttributes, ReactNode } from "react";
import { classi } from "./classi";
import { Icona, type NomeIcona } from "./icone";
import stili from "./MenuAzioni.module.css";

export interface MenuAzioniProps {
  children: ReactNode;
  /** Il testo del comando; con `soloIcona` diventa il nome per i lettori di schermo. */
  etichetta?: string;
  /** Solo i tre puntini: per le righe delle tabelle e gli spazi stretti. */
  soloIcona?: boolean;
  /** Da che parte si apre la tendina. */
  allinea?: "sinistra" | "destra";
  className?: string;
}

export function MenuAzioni({ children, etichetta = "Altre azioni", soloIcona, allinea = "destra", className }: MenuAzioniProps) {
  return (
    <details className={classi(stili.menu, className)} data-tendina data-allinea={allinea}>
      <summary className={stili.comando} data-solo-icona={soloIcona ? "" : undefined}>
        {soloIcona ? <span className="solo-lettori">{etichetta}</span> : <span>{etichetta}</span>}
        <Icona nome={soloIcona ? "puntini" : "giu"} dimensione={soloIcona ? 20 : 16} className={soloIcona ? undefined : stili.freccia} />
      </summary>
      <ul className={stili.tendina}>{children}</ul>
    </details>
  );
}

interface VoceComune {
  children: ReactNode;
  icona?: NomeIcona;
  /** Azione che cancella o non si annulla: in rosso, e meglio se chiede conferma. */
  pericolo?: boolean;
}

export type VoceAzioneProps =
  | (VoceComune & { href: string; scarica?: boolean })
  | (VoceComune & Omit<ButtonHTMLAttributes<HTMLButtonElement>, "children" | "style" | "className"> & { href?: undefined });

/**
 * Una voce: collegamento se ha `href`, altrimenti pulsante. Un pulsante può inviare un modulo
 * altrove nella pagina con `form="id-modulo"`, o stare dentro un <form action={…}>.
 */
export function VoceAzione(props: VoceAzioneProps) {
  if (typeof props.href === "string") {
    const { href, scarica, icona, pericolo, children } = props;
    const contenuto = (
      <>
        {icona ? <Icona nome={icona} dimensione={18} /> : null}
        <span>{children}</span>
      </>
    );
    return (
      <li>
        {scarica ? (
          <a href={href} download className={stili.voce} data-pericolo={pericolo ? "" : undefined}>
            {contenuto}
          </a>
        ) : (
          <Link href={href} className={stili.voce} data-pericolo={pericolo ? "" : undefined}>
            {contenuto}
          </Link>
        )}
      </li>
    );
  }
  const { icona, pericolo, children, type = "button", href: _href, ...attributi } = props;
  return (
    <li>
      <button type={type} className={stili.voce} data-pericolo={pericolo ? "" : undefined} {...attributi}>
        {icona ? <Icona nome={icona} dimensione={18} /> : null}
        <span>{children}</span>
      </button>
    </li>
  );
}

/** Un filetto tra gruppi di voci: solo visivo, i lettori di schermo lo saltano. */
export function SeparatoreAzioni() {
  return <li aria-hidden="true" className={stili.separatore} />;
}
