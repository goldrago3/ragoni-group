// Coppie «nome: valore» di una scheda (dati catastali, condizioni dell'asta, conto economico).
// È un <dl>: ogni Dato è un termine con la sua definizione.
//
//   <ElencoDati colonne={2}>
//     <Dato termine="Prezzo richiesto" numero><Importo valore={189000} decimali={0} /></Dato>
//     <Dato termine="Zona">Marina</Dato>
//   </ElencoDati>
import type { ReactNode } from "react";
import { classi } from "./classi";
import stili from "./ElencoDati.module.css";

export interface ElencoDatiProps {
  children: ReactNode;
  /** 2 = due colonne sullo schermo largo (sul telefono sempre una). */
  colonne?: 1 | 2;
  /** Nome dell'elenco per i lettori di schermo, se non c'è un titolo vicino. */
  etichetta?: string;
  className?: string;
}

export function ElencoDati({ children, colonne = 1, etichetta, className }: ElencoDatiProps) {
  return (
    <dl className={classi(stili.elenco, className)} data-colonne={colonne} aria-label={etichetta}>
      {children}
    </dl>
  );
}

export interface DatoProps {
  termine: ReactNode;
  children: ReactNode;
  /** Valore numerico: allineato a destra, come in un conto. */
  numero?: boolean;
  /** Spiegazione in piccolo sotto il valore: la fonte, la formula, la data. */
  nota?: ReactNode;
  /** Riga di totale o risultato: filetto più scuro sopra e testo più marcato. */
  totale?: boolean;
  /** Occupa tutta la larghezza anche nell'elenco a due colonne (testi lunghi, note). */
  largo?: boolean;
}

export function Dato({ termine, children, numero, nota, totale, largo }: DatoProps) {
  return (
    <div
      className={stili.riga}
      data-numero={numero ? "" : undefined}
      data-totale={totale ? "" : undefined}
      data-largo={largo ? "" : undefined}
    >
      <dt className={stili.termine}>{termine}</dt>
      <dd className={stili.valore}>
        {children}
        {nota ? <span className={stili.nota}>{nota}</span> : null}
      </dd>
    </div>
  );
}
