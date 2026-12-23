// Contenitori della pagina: Sezione (un pannello con un titolo), Riquadro (un blocco chiuso, per
// esempio «Prossime scadenze» a lato), e tre aiuti di impaginazione per non scrivere CSS nelle
// pagine: Colonne, Pila, Fila. Sezione e Riquadro sono superfici (data-pannello): bianche, con gli
// angoli morbidi; una dentro l'altra si appiattiscono da sole (vedi contenitori.module.css).
import { useId, type ReactNode } from "react";
import { classi } from "./classi";
import stili from "./contenitori.module.css";

type Livello = 2 | 3 | 4;

function Titolo({ livello, id, className, children }: { livello: Livello; id: string; className?: string; children: ReactNode }) {
  if (livello === 3) return <h3 id={id} className={className}>{children}</h3>;
  if (livello === 4) return <h4 id={id} className={className}>{children}</h4>;
  return <h2 id={id} className={className}>{children}</h2>;
}

export interface SezioneProps {
  titolo: ReactNode;
  children: ReactNode;
  /** Livello del titolo: 2 sotto il titolo della pagina, 3 dentro un'altra sezione. */
  livello?: Livello;
  /** Una riga sotto il titolo: che cosa contiene, da dove vengono i numeri. */
  descrizione?: ReactNode;
  /** Comandi della sezione, a destra del titolo: «Aggiungi spesa», «Vedi tutte». */
  azioni?: ReactNode;
  /** Ancora per i collegamenti interni (#costi). */
  id?: string;
  className?: string;
}

export function Sezione({ titolo, children, livello = 2, descrizione, azioni, id, className }: SezioneProps) {
  const idTitolo = useId();
  return (
    <section id={id} className={classi(stili.sezione, className)} aria-labelledby={idTitolo} data-livello={livello} data-pannello="">
      <header className={stili.testa}>
        <div className={stili.testaTesto}>
          <Titolo livello={livello} id={idTitolo} className={stili.titoloSezione}>
            {titolo}
          </Titolo>
          {descrizione ? <p className={stili.descrizione}>{descrizione}</p> : null}
        </div>
        {azioni ? <div className={stili.azioni}>{azioni}</div> : null}
      </header>
      {children}
    </section>
  );
}

export interface RiquadroProps {
  children: ReactNode;
  titolo?: ReactNode;
  livello?: Livello;
  /** Comando in alto a destra: «Modifica», «Vedi tutte». */
  azioni?: ReactNode;
  /** Riga in fondo, sotto un filetto: totale, collegamento, data di aggiornamento. */
  piede?: ReactNode;
  /** filo = pannello bianco (di norma); carta = fondo grigio caldo senza bordo, per i blocchi secondari. */
  variante?: "filo" | "carta";
  className?: string;
}

export function Riquadro({ children, titolo, livello = 3, azioni, piede, variante = "filo", className }: RiquadroProps) {
  const idTitolo = useId();
  return (
    <section
      className={classi(stili.riquadro, className)}
      data-variante={variante}
      data-pannello=""
      aria-labelledby={titolo ? idTitolo : undefined}
    >
      {titolo || azioni ? (
        <header className={stili.riquadroTesta}>
          {titolo ? (
            <Titolo livello={livello} id={idTitolo} className={stili.titoloRiquadro}>
              {titolo}
            </Titolo>
          ) : (
            <span />
          )}
          {azioni ? <div className={stili.azioni}>{azioni}</div> : null}
        </header>
      ) : null}
      <div className={stili.riquadroCorpo}>{children}</div>
      {piede ? <footer className={stili.riquadroPiede}>{piede}</footer> : null}
    </section>
  );
}

export interface ColonneProps {
  children: ReactNode;
  /**
   * Proporzioni sullo schermo largo; sul telefono le colonne vanno una sotto l'altra.
   * "2-1" = contenuto e colonna laterale; "1-1" = due metà; "1-1-1" = tre terzi.
   */
  schema?: "2-1" | "1-2" | "1-1" | "1-1-1" | "3-2";
  /** Colonne alte uguali: per i riquadri in fila, così i piedi stanno sulla stessa riga. */
  stessaAltezza?: boolean;
  className?: string;
}

export function Colonne({ children, schema = "2-1", stessaAltezza = false, className }: ColonneProps) {
  return (
    <div className={classi(stili.colonne, className)} data-schema={schema} data-stessa-altezza={stessaAltezza ? "" : undefined}>
      {children}
    </div>
  );
}

type Spazio = "stretto" | "medio" | "largo" | "sezioni";

export interface PilaProps {
  children: ReactNode;
  /** stretto 8 px, medio 16 px, largo 32 px, sezioni 48–64 px (tra le sezioni di una pagina). */
  spazio?: Spazio;
  className?: string;
}

/** Elementi uno sotto l'altro, con lo stesso spazio tra tutti. */
export function Pila({ children, spazio = "medio", className }: PilaProps) {
  return (
    <div className={classi(stili.pila, className)} data-spazio={spazio}>
      {children}
    </div>
  );
}

export interface FilaProps {
  children: ReactNode;
  spazio?: Exclude<Spazio, "sezioni">;
  /** inizio (di norma), fine (comandi a destra), tra (agli estremi). */
  allinea?: "inizio" | "fine" | "tra";
  className?: string;
}

/** Elementi uno accanto all'altro che vanno a capo quando non c'è posto: pulsanti, etichette. */
export function Fila({ children, spazio = "stretto", allinea = "inizio", className }: FilaProps) {
  return (
    <div className={classi(stili.fila, className)} data-spazio={spazio} data-allinea={allinea}>
      {children}
    </div>
  );
}
