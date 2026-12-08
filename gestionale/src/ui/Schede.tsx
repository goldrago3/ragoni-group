// Schede come collegamenti: ogni scheda è un indirizzo (/mercato/ML-031/costi), così funzionano
// il tasto indietro, i segnalibri e l'apertura in un'altra finestra. Non è il widget ARIA «tablist»
// (che è per pannelli nella stessa pagina): è una navigazione con la voce corrente marcata.
import Link from "next/link";
import { classi } from "./classi";
import stili from "./Schede.module.css";

export interface Scheda {
  etichetta: string;
  href: string;
  /** Un numero accanto: documenti, offerte, spese. */
  conteggio?: number;
}

export interface SchedeProps {
  schede: Scheda[];
  /** L'href della scheda aperta. */
  attiva: string;
  /** Nome della navigazione per i lettori di schermo: «Sezioni della scheda immobile». */
  etichetta: string;
  className?: string;
}

export function Schede({ schede, attiva, etichetta, className }: SchedeProps) {
  return (
    <nav aria-label={etichetta} className={classi(stili.schede, className)}>
      <ul className={stili.elenco}>
        {schede.map((scheda) => {
          const corrente = scheda.href === attiva;
          return (
            <li key={scheda.href}>
              <Link href={scheda.href} className={stili.scheda} aria-current={corrente ? "page" : undefined} scroll={false}>
                {scheda.etichetta}
                {scheda.conteggio !== undefined ? (
                  <span className={stili.conteggio}>
                    <span className="solo-lettori">, </span>
                    {scheda.conteggio}
                  </span>
                ) : null}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
