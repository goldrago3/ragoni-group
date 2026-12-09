"use client";
// Il riepilogo degli errori in cima a un modulo, come nel modulo modello del kit: dopo un invio
// con errori prende il fuoco (chi usa la tastiera o il lettore di schermo parte da lì) e porta a
// ogni campo con un collegamento. Un errore generale senza campi (permesso, doppione) sta nel titolo.
import { useEffect, useRef, type ReactNode } from "react";
import type { StatoAzione } from "@/lib/moduli";
import { Avviso } from "@/ui";
import { idCampo } from "./tipi";
import stili from "./moduli.module.css";

export interface RiepilogoErroriProps {
  stato: StatoAzione;
  /** Il nome leggibile di ogni campo: «Prezzo richiesto». */
  nomi: Readonly<Record<string, string>>;
  /** Comandi sotto il messaggio, per esempio «Apri la scheda» di un doppione. */
  azioni?: ReactNode;
  tipo?: "errore" | "attenzione";
}

export function RiepilogoErrori({ stato, nomi, azioni, tipo = "errore" }: RiepilogoErroriProps) {
  const riquadro = useRef<HTMLDivElement>(null);
  const sbagliati = Object.entries(stato.errori ?? {});
  const daMostrare = sbagliati.length > 0 || Boolean(stato.messaggio);

  useEffect(() => {
    if (daMostrare) riquadro.current?.focus();
  }, [stato, daMostrare]);

  if (!daMostrare) return null;
  const titolo =
    sbagliati.length === 0
      ? stato.messaggio
      : sbagliati.length === 1
        ? "C'è un campo da correggere"
        : `Ci sono ${sbagliati.length} campi da correggere`;
  return (
    <div ref={riquadro} tabIndex={-1} className={stili.riepilogo}>
      <Avviso tipo={tipo} ruolo="alert" titolo={titolo} azioni={azioni}>
        {sbagliati.length > 0 ? (
          <ul className={stili.errori}>
            {sbagliati.map(([campo, messaggio]) => (
              <li key={campo}>
                <a href={`#${idCampo(campo)}`}>
                  {nomi[campo] ?? campo}: {messaggio}
                </a>
              </li>
            ))}
          </ul>
        ) : null}
      </Avviso>
    </div>
  );
}
