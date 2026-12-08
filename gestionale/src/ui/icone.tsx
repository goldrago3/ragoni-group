// Icone a filo e segni di stato, disegnati in SVG: nessuna libreria e nessun carattere di simboli
// (Hanken Grotesk non ha ●, ▲, ✓). Sono sempre decorativi (aria-hidden): il significato lo porta
// il testo accanto, visibile o per i lettori di schermo.
import type { ReactNode } from "react";
import type { Tono } from "./tono";
import stili from "./icone.module.css";

const TRATTI = {
  cerca: (
    <>
      <circle cx="10.5" cy="10.5" r="6.25" />
      <path d="M15.25 15.25 20 20" />
    </>
  ),
  menu: <path d="M4 7h16M4 12h16M4 17h16" />,
  chiudi: <path d="M6 6l12 12M18 6 6 18" />,
  giu: <path d="M6 9.5l6 6 6-6" />,
  su: <path d="M6 14.5l6-6 6 6" />,
  destra: <path d="M9.5 6l6 6-6 6" />,
  sinistra: <path d="M14.5 6l-6 6 6 6" />,
  ordina: <path d="M8 9.5l4-4 4 4M8 14.5l4 4 4-4" />,
  piu: <path d="M12 5v14M5 12h14" />,
  matita: <path d="M4.5 19.5h4l10-10-4-4-10 10zM12.5 7.5l4 4" />,
  puntini: (
    <>
      <circle cx="6" cy="12" r="1.1" fill="currentColor" stroke="none" />
      <circle cx="12" cy="12" r="1.1" fill="currentColor" stroke="none" />
      <circle cx="18" cy="12" r="1.1" fill="currentColor" stroke="none" />
    </>
  ),
  filtri: <path d="M4 7h16M7 12h10M10 17h4" />,
  esterno: <path d="M13.5 4.5h6v6M19.5 4.5 11 13M17.5 14v5.5h-13v-13H10" />,
  carica: <path d="M12 15.5V4.5M7.5 9 12 4.5 16.5 9M4.5 14.5v5h15v-5" />,
  scarica: <path d="M12 4.5v11M7.5 11l4.5 4.5 4.5-4.5M4.5 14.5v5h15v-5" />,
  cruscotto: <path d="M4.5 4.5h6v6h-6zM13.5 4.5h6v6h-6zM4.5 13.5h6v6h-6zM13.5 13.5h6v6h-6z" />,
  mercato: <path d="M4.5 10.5 12 4.5l7.5 6v9h-15zM10 19.5v-5h4v5" />,
  aste: <path d="M12.6 3.9l5.5 5.5-3.3 3.3-5.5-5.5zM11.2 11.3 4.5 18M12.5 19.5h7" />,
  sopralluogo: (
    <>
      <path d="M3.5 7.5h17v12h-17zM8.5 7.5 10 4.5h4l1.5 3" />
      <circle cx="12" cy="13.5" r="3.25" />
    </>
  ),
  cantieri: <path d="M4 17.5h16M5.5 17.5a6.5 6.5 0 0 1 13 0M10 11.5V7.5h4v4" />,
  documenti: <path d="M6.5 3.5h7.5l4 4v13h-11.5zM13.5 3.5v4.5h4.5M9.5 12.5h5M9.5 16h5" />,
  calendario: <path d="M4.5 6h15v14h-15zM4.5 10.5h15M8.5 3.5v4M15.5 3.5v4" />,
  operazioni: <path d="M5.5 19.5v-6M12 19.5v-14M18.5 19.5v-9M3.5 19.5h17" />,
  cassa: <path d="M3.5 6.5h17v11h-17zM3.5 10h17M7 14.5h3" />,
  utente: (
    <>
      <circle cx="12" cy="8.5" r="3.75" />
      <path d="M4.5 20c.9-4 3.8-6.25 7.5-6.25s6.6 2.25 7.5 6.25" />
    </>
  ),
  esci: <path d="M13.5 4.5h-8v15h8M10 12h10M16.5 8.5 20 12l-3.5 3.5" />,
} satisfies Record<string, ReactNode>;

export type NomeIcona = keyof typeof TRATTI;

export interface IconaProps {
  nome: NomeIcona;
  /** Lato in pixel. Di norma 20; 16 dentro i pulsanti piccoli. */
  dimensione?: number;
  className?: string;
}

/** Un'icona a filo, sempre decorativa: il testo accanto dice che cosa fa il comando. */
export function Icona({ nome, dimensione = 20, className }: IconaProps) {
  return (
    <svg
      className={className ? `${stili.icona} ${className}` : stili.icona}
      width={dimensione}
      height={dimensione}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.5}
      strokeLinecap="square"
      strokeLinejoin="miter"
      aria-hidden="true"
      focusable="false"
    >
      {TRATTI[nome]}
    </svg>
  );
}

const FORME: Record<Tono, ReactNode> = {
  neutro: <rect x="1.25" y="1.25" width="7.5" height="7.5" />,
  positivo: <circle cx="5" cy="5" r="4.25" />,
  attenzione: <path d="M5 .3 9.7 5 5 9.7.3 5z" />,
  negativo: <path d="M.2 1.4h9.6L5 9.6z" />,
  spento: <circle cx="5" cy="5" r="3.6" fill="none" stroke="currentColor" strokeWidth="1.3" />,
};

export interface SegnoProps {
  tono: Tono;
  className?: string;
}

/**
 * Il segno di uno stato: quadrato (neutro), cerchio (positivo), rombo (attenzione),
 * triangolo in giù (negativo), cerchio vuoto (spento). Il colore viene dal tono.
 */
export function Segno({ tono, className }: SegnoProps) {
  return (
    <svg
      className={className ? `${stili.segno} ${className}` : stili.segno}
      data-tono={tono}
      width="10"
      height="10"
      viewBox="0 0 10 10"
      fill="currentColor"
      aria-hidden="true"
      focusable="false"
    >
      {FORME[tono]}
    </svg>
  );
}
