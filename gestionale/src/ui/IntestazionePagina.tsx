// La testa di ogni pagina: percorso, titolo in Bodoni, riga sotto, stato e comandi.
// L'azione principale («Nuovo immobile», «Salva») sul telefono si stacca e resta in basso,
// sopra la barra rapida, dove arriva il pollice.
import Link from "next/link";
import type { ReactNode } from "react";
import { classi } from "./classi";
import stili from "./IntestazionePagina.module.css";

export interface Briciola {
  etichetta: string;
  /** Senza indirizzo è un gruppo del menu che non ha una pagina sua («Mercato libero»): solo testo. */
  href?: string;
}

export interface IntestazionePaginaProps {
  titolo: ReactNode;
  /** Le pagine sopra questa, dalla più generale: [{ etichetta: "Mercato libero" }, { etichetta: "Pipeline", href: "/mercato" }]. */
  briciole?: Briciola[];
  /** Sopra il titolo, in piccolo: il codice («ML-031»), lo stato, la data. */
  sopratitolo?: ReactNode;
  /** Sotto il titolo: che cosa si vede o una riga di contesto («Trilocale, 85 m², 2° piano»). */
  sottotitolo?: ReactNode;
  /** Comandi secondari, a destra del titolo: Pulsante secondario o filo, MenuAzioni. */
  azioni?: ReactNode;
  /** Il comando principale. Sul telefono diventa la fascia fissa in basso. */
  azionePrincipale?: ReactNode;
  /** Sotto la testa, prima del filetto: di solito le Schede. */
  children?: ReactNode;
  className?: string;
}

export function IntestazionePagina({ titolo, briciole, sopratitolo, sottotitolo, azioni, azionePrincipale, children, className }: IntestazionePaginaProps) {
  return (
    <header className={classi(stili.intestazione, children ? stili.conSchede : undefined, className)}>
      {briciole && briciole.length > 0 ? (
        <nav aria-label="Percorso" className={stili.percorso}>
          <ol>
            {briciole.map((briciola, indice) => (
              // Due briciole possono puntare allo stesso indirizzo: la chiave è la posizione.
              <li key={`${indice}-${briciola.etichetta}`}>
                {briciola.href ? <Link href={briciola.href}>{briciola.etichetta}</Link> : <span className={stili.gruppo}>{briciola.etichetta}</span>}
                <span aria-hidden="true" className={stili.separatore}>
                  /
                </span>
              </li>
            ))}
          </ol>
        </nav>
      ) : null}
      <div className={stili.riga}>
        <div className={stili.testo}>
          {sopratitolo ? <div className={stili.sopratitolo}>{sopratitolo}</div> : null}
          <h1 className={stili.titolo}>{titolo}</h1>
          {sottotitolo ? <div className={stili.sottotitolo}>{sottotitolo}</div> : null}
        </div>
        {azioni || azionePrincipale ? (
          <div className={stili.azioni}>
            {azioni}
            {azionePrincipale ? (
              <div className={stili.principale} data-azione-fissa="">
                {azionePrincipale}
              </div>
            ) : null}
          </div>
        ) : null}
      </div>
      {children ? <div className={stili.sotto}>{children}</div> : null}
    </header>
  );
}

export interface BarraAzioniProps {
  children: ReactNode;
  /** Testo a sinistra: «Modifiche non salvate», «Ultimo salvataggio alle 18:30». */
  nota?: ReactNode;
  className?: string;
}

/**
 * I comandi in fondo a un modulo lungo: restano attaccati al bordo basso mentre si scorre.
 * Il principale va per ultimo (a destra sul computer, in fondo sul telefono).
 */
export function BarraAzioni({ children, nota, className }: BarraAzioniProps) {
  return (
    <div className={classi(stili.barraAzioni, className)} data-azione-fissa="">
      {nota ? <p className={stili.barraNota}>{nota}</p> : null}
      <div className={stili.barraComandi}>{children}</div>
    </div>
  );
}
