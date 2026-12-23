// Icone a filo e segni di stato, disegnati in SVG: nessuna libreria e nessun carattere di simboli
// (il carattere dei testi non ha ●, ▲, ✓). Tratto da 1,5 con le punte arrotondate. Sono sempre
// decorativi (aria-hidden): il significato lo porta il testo accanto, visibile o per i lettori di
// schermo.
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
  // Le voci del menu che non avevano un disegno.
  oggi: (
    <>
      <circle cx="12" cy="12" r="3.75" />
      <path d="M12 3.25v2M12 18.75v2M3.25 12h2M18.75 12h2M5.8 5.8l1.4 1.4M16.8 16.8l1.4 1.4M18.2 5.8l-1.4 1.4M7.2 16.8l-1.4 1.4" />
    </>
  ),
  conti: (
    <>
      <path d="M6.5 3.5h11v17h-11zM9.25 6.75h5.5v3h-5.5z" />
      <path d="M9.4 13.5h.2M11.9 13.5h.2M14.4 13.5h.2M9.4 16.75h.2M11.9 16.75h.2M14.4 16.75h.2" strokeWidth="1.9" />
    </>
  ),
  investitori: (
    <>
      <circle cx="9" cy="8.5" r="3.25" />
      <path d="M3.25 19.75c.6-3.5 2.8-5.4 5.75-5.4s5.15 1.9 5.75 5.4M15.25 5.6a3.25 3.25 0 0 1 0 5.8M17.4 14.8c1.8.7 2.95 2.35 3.35 4.95" />
    </>
  ),
  renovation: <path d="M4.5 4.5h12v4.5h-12zM16.5 6.75H19.5v5.25H12v2.75M10.75 14.75h2.5v5h-2.5z" />,
  rubrica: (
    <>
      <path d="M6.5 3.5H18v17H6.5zM4.5 8h2M4.5 12h2M4.5 16h2" />
      <circle cx="12.25" cy="9.75" r="2" />
      <path d="M9 15.75c.5-1.65 1.7-2.55 3.25-2.55s2.75.9 3.25 2.55" />
    </>
  ),
  sito: (
    <>
      <circle cx="12" cy="12" r="8.5" />
      <path d="M3.5 12h17M12 3.5c2.5 2.3 3.75 5.1 3.75 8.5S14.5 18.2 12 20.5c-2.5-2.3-3.75-5.1-3.75-8.5S9.5 5.8 12 3.5z" />
    </>
  ),
  impostazioni: (
    <>
      <path d="M4 7h8.5M17.5 7H20M4 12h2.5M11.5 12H20M4 17h10.5M19.5 17h.5" />
      <circle cx="15" cy="7" r="2.25" />
      <circle cx="9" cy="12" r="2.25" />
      <circle cx="17" cy="17" r="2.25" />
    </>
  ),
  scudo: <path d="M12 3.5 5 6.25v5.25c0 4.2 2.8 7.3 7 9 4.2-1.7 7-4.8 7-9V6.25z" />,
  barra: <path d="M3.5 5h17v14h-17zM9 5v14" />,
  spunta: <path d="M5 12.5 9.5 17 19 7.5" />,
} satisfies Record<string, ReactNode>;

export type NomeIcona = keyof typeof TRATTI;

export interface IconaProps {
  nome: NomeIcona;
  /** Lato in pixel. Di norma 20; 16 dentro i pulsanti piccoli. */
  dimensione?: number;
  className?: string;
}

/**
 * La «R» del marchio, la stessa dell'icona del sito pubblico: un disegno, non un carattere, quindi
 * resta uguale anche prima che arrivi il carattere. Sta in un riquadro di 64 unità, con il margine
 * dell'icona già dentro.
 */
export const TRACCIATO_R =
  "M15.49 50V14H36.43Q38.85 14 40.78 14.43Q42.71 14.86 44.16 15.7Q45.62 16.55 46.58 17.75Q47.55 18.95 48.03 20.48Q48.51 22.01 48.51 23.86Q48.51 27.29 46.77 29.6Q45.02 31.9 41.95 32.77V33.08Q43.91 33.39 45.17 34.27Q46.44 35.14 47.05 36.56Q47.67 37.97 47.67 39.99V46.25Q47.67 47.22 47.74 48.11Q47.81 49 48.15 50H40.93Q40.66 49.21 40.59 48.28Q40.52 47.35 40.52 46.24V41.13Q40.52 39.36 40.01 38.23Q39.49 37.1 38.21 36.56Q36.92 36.01 34.59 36.01H21.97V30.72H34.32Q38.18 30.72 39.73 29.12Q41.27 27.51 41.27 24.96Q41.27 23.5 40.78 22.46Q40.29 21.43 39.36 20.79Q38.43 20.14 37.16 19.85Q35.89 19.56 34.32 19.56H22.61V50Z";

/**
 * La «R» da sola, senza tessera, nel colore del testo: per i fondi grandi (la metà color cementina
 * della pagina di accesso). Decorativa: il nome lo dice il testo accanto. La misura la dà la classe.
 */
export function SegnoMarchio({ className }: { className?: string }) {
  return (
    <svg className={className} viewBox="14 13 36 38" fill="currentColor" aria-hidden="true" focusable="false">
      <path d={TRACCIATO_R} />
    </svg>
  );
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
      strokeLinecap="round"
      strokeLinejoin="round"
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
