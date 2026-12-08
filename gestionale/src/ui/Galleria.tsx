// Galleria di foto (sopralluoghi, cantieri, immobili): griglia di miniature uguali, ognuna porta
// alla foto intera. Usa <img> semplice con larghezza e altezza: next/image scrive un attributo
// style, che la nostra CSP blocca.
import type { ReactNode } from "react";
import { classi } from "./classi";
import stili from "./Galleria.module.css";

export interface Foto {
  /** Indirizzo della miniatura. */
  src: string;
  /** Che cosa si vede: «Bagno, umidità sotto la finestra». Vuoto solo se la didascalia dice già tutto. */
  alt: string;
  larghezza: number;
  altezza: number;
  /** Indirizzo della foto intera; di norma uguale a src. */
  href?: string;
  didascalia?: ReactNode;
}

export interface GalleriaProps {
  foto: Foto[];
  /** Nome della galleria per i lettori di schermo: «Foto del sopralluogo del 5 dicembre». */
  etichetta: string;
  /** Miniature più piccole, per le schede con molte foto. */
  fitta?: boolean;
  className?: string;
}

export function Galleria({ foto, etichetta, fitta, className }: GalleriaProps) {
  return (
    <ul className={classi(stili.galleria, className)} aria-label={etichetta} data-fitta={fitta ? "" : undefined}>
      {foto.map((immagine, indice) => (
        <li key={`${immagine.src}-${indice}`}>
          <figure className={stili.foto}>
            <a href={immagine.href ?? immagine.src} className={stili.collegamento} target="_blank" rel="noopener">
              {/* eslint-disable-next-line @next/next/no-img-element -- next/image scrive un attributo style, vietato dalla CSP */}
              <img
                src={immagine.src}
                alt={immagine.alt}
                width={immagine.larghezza}
                height={immagine.altezza}
                loading={indice < 4 ? "eager" : "lazy"}
                decoding="async"
                className={stili.immagine}
              />
              <span className="solo-lettori"> (si apre in una nuova scheda)</span>
            </a>
            {immagine.didascalia ? <figcaption className={stili.didascalia}>{immagine.didascalia}</figcaption> : null}
          </figure>
        </li>
      ))}
    </ul>
  );
}
