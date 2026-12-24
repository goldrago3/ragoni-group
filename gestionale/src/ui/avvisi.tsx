// Avvisi e stati vuoti.
// - Avviso: informazione, conferma, attenzione, errore. Il tipo si legge dal segno, dalla parola
//   nascosta per i lettori di schermo e dalla tinta del riquadro: mai dal solo colore.
//   La variante «striscia» è l'avviso compatto, su una riga, che resta finché la condizione vale
//   («Parametri di esempio»): sta in testa al contenuto, non è più una fascia a tutta larghezza.
// - Vuoto: che cosa manca e che cosa fare. Mai una pagina bianca.
import type { ReactNode } from "react";
import { classi } from "./classi";
import { Segno } from "./icone";
import type { Tono } from "./tono";
import stili from "./avvisi.module.css";

export type TipoAvviso = "info" | "successo" | "attenzione" | "errore";

const TONO_AVVISO: Record<TipoAvviso, Tono> = {
  info: "neutro",
  successo: "positivo",
  attenzione: "attenzione",
  errore: "negativo",
};

const PAROLA_AVVISO: Record<TipoAvviso, string> = {
  info: "Informazione:",
  successo: "Fatto:",
  attenzione: "Attenzione:",
  errore: "Errore:",
};

export interface AvvisoProps {
  tipo?: TipoAvviso;
  /** Una frase che dice che cosa è successo: «Offerta non salvata». */
  titolo?: ReactNode;
  children?: ReactNode;
  /** Comandi: «Riprova», «Vai ai parametri». */
  azioni?: ReactNode;
  /** riquadro (di norma) nel contenuto; striscia = avviso compatto su una riga, in testa alla pagina. */
  variante?: "riquadro" | "striscia";
  /**
   * status = annunciato con calma (conferme); alert = annunciato subito (errori dopo un invio).
   * Senza ruolo l'avviso fa parte della pagina e non viene annunciato.
   */
  ruolo?: "status" | "alert";
  className?: string;
}

export function Avviso({ tipo = "info", titolo, children, azioni, variante = "riquadro", ruolo, className }: AvvisoProps) {
  const tono = TONO_AVVISO[tipo];
  return (
    <div className={classi(stili.avviso, className)} data-tipo={tipo} data-variante={variante} role={ruolo}>
      <Segno tono={tono} className={stili.segno} />
      <div className={stili.testo}>
        {titolo ? (
          <p className={stili.titolo}>
            <span className="solo-lettori">{PAROLA_AVVISO[tipo]} </span>
            {titolo}
          </p>
        ) : (
          <span className="solo-lettori">{PAROLA_AVVISO[tipo]} </span>
        )}
        {children ? <div className={stili.corpo}>{children}</div> : null}
      </div>
      {azioni ? <div className={stili.azioni}>{azioni}</div> : null}
    </div>
  );
}

export interface VuotoProps {
  /** Che cosa manca: «Nessun immobile in pipeline». */
  titolo: ReactNode;
  /** Perché, e che cosa si può fare. */
  children?: ReactNode;
  /** Il comando che risolve: di solito un Pulsante. */
  azione?: ReactNode;
  livello?: 2 | 3;
  /** compatto = dentro un riquadro o una tabella, con meno spazio. */
  compatto?: boolean;
  className?: string;
}

export function Vuoto({ titolo, children, azione, livello = 2, compatto, className }: VuotoProps) {
  const Titolo = livello === 3 ? "h3" : "h2";
  return (
    <div className={classi(stili.vuoto, className)} data-compatto={compatto ? "" : undefined}>
      <Titolo className={stili.vuotoTitolo}>{titolo}</Titolo>
      {children ? <div className={stili.vuotoTesto}>{children}</div> : null}
      {azione ? <div className={stili.vuotoAzione}>{azione}</div> : null}
    </div>
  );
}
