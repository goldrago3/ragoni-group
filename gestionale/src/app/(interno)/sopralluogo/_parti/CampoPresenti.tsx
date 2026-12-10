"use client";
// «Chi c'era»: un campo di testo libero (nomi separati da virgole) e, sotto, i nomi che servono
// più spesso (noi, l'agente, il custode) da toccare per aggiungerli o toglierli. Senza
// JavaScript resta il campo di testo, che basta.
import { useState } from "react";
import { Campo } from "@/ui";
import { MASSIMO_PRESENTI, alternaPresente, cePresente } from "../valori";
import stili from "../sopralluogo.module.css";

export interface CampoPresentiProps {
  valore: string;
  /** Il testo nuovo; `tocco` = è arrivato da un nome toccato (si salva subito), non dalla tastiera. */
  onCambia: (valore: string, tocco: boolean) => void;
  persone: readonly string[];
  errore?: string;
}

export function CampoPresenti({ valore, onCambia, persone, errore }: CampoPresentiProps) {
  return (
    <div>
      <Campo
        etichetta="Chi c'era"
        nome="presenti"
        value={valore}
        onChange={(evento) => onCambia(evento.target.value, false)}
        maxLength={MASSIMO_PRESENTI}
        autoComplete="off"
        aiuto="Nomi separati da virgole: noi, l'agente, il proprietario, il custode."
        errore={errore}
        facoltativo
      />
      {persone.length > 0 ? (
        <ul className={stili.persone} aria-label="Aggiungi con un tocco">
          {persone.map((nome) => (
            <li key={nome}>
              <button type="button" className={stili.persona} aria-pressed={cePresente(valore, nome)} onClick={() => onCambia(alternaPresente(valore, nome), true)}>
                {nome}
              </button>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}

/** Lo stesso campo in un modulo normale (l'inizio del sopralluogo): il valore lo tiene lui. */
export function CampoPresentiLibero({ iniziale, persone }: { iniziale: string; persone: readonly string[] }) {
  const [valore, setValore] = useState(iniziale);
  return <CampoPresenti valore={valore} onCambia={setValore} persone={persone} />;
}
