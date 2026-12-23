// Etichette brevi: lo stato di una cosa (pipeline, aste, operazioni, fatture), la stima fiscale
// da validare, la bozza. Una pastiglia con la tinta tenue dell'esito, il segno e la parola nel
// colore pieno: la forma del segno cambia con l'esito, si leggono anche senza vedere i colori.
import type { ReactNode } from "react";
import { Segno } from "./icone";
import type { Tono } from "./tono";
import stili from "./stato.module.css";

export interface EtichettaStatoProps {
  /** Vedi tono.ts: neutro, positivo, attenzione, negativo, spento. */
  tono?: Tono;
  children: ReactNode;
  /** Testo in più per i lettori di schermo, per esempio «offerta in scadenza». */
  descrizione?: string;
  className?: string;
}

/**
 *   <EtichettaStato tono="attenzione">Proposta</EtichettaStato>
 *   <EtichettaStato tono="negativo">Scaduta</EtichettaStato>
 */
export function EtichettaStato({ tono = "neutro", children, descrizione, className }: EtichettaStatoProps) {
  return (
    <span className={className ? `${stili.stato} ${className}` : stili.stato} data-tono={tono}>
      <Segno tono={tono} />
      <span>
        {children}
        {descrizione ? <span className="solo-lettori">, {descrizione}</span> : null}
      </span>
    </span>
  );
}

/** Il testo che accompagna ogni calcolo fiscale: è lo stesso del motore dei conti. */
export const TESTO_STIMA = "Stima, da validare col commercialista";

/** Accanto a imposte, utili netti e ripartizioni: sono stime, non conti del commercialista. */
export function EtichettaStima({ children = TESTO_STIMA, className }: { children?: ReactNode; className?: string }) {
  return <span className={className ? `${stili.stima} ${className}` : stili.stima}>{children}</span>;
}

/** Un documento non ancora definitivo: informative, contratti, rendiconti da rivedere. */
export function EtichettaBozza({ className }: { className?: string }) {
  return <span className={className ? `${stili.bozza} ${className}` : stili.bozza}>Bozza</span>;
}
