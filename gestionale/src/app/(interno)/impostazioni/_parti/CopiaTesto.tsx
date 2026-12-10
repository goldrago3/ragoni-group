"use client";
// Un testo da copiare (token, link d'invito, comandi) con il pulsante «Copia»: se gli appunti non
// sono disponibili il testo resta selezionabile e lo si copia a mano.
import { useState } from "react";
import { Pulsante } from "@/ui";
import stili from "../impostazioni.module.css";

export function CopiaTesto({ testo, etichetta, multiriga = false }: { testo: string; etichetta: string; multiriga?: boolean }) {
  const [esito, setEsito] = useState<"" | "copiato" | "errore">("");

  async function copia() {
    try {
      await navigator.clipboard.writeText(testo);
      setEsito("copiato");
    } catch {
      setEsito("errore");
    }
  }

  return (
    <div className={stili.copia}>
      <span className={stili.etichettaCopia}>{etichetta}</span>
      <pre className={multiriga ? stili.blocco : stili.codiceRiga} tabIndex={0} aria-label={etichetta}>
        {testo}
      </pre>
      <div className={stili.comandi}>
        <Pulsante type="button" variante="secondario" icona="documenti" onClick={copia}>
          {esito === "copiato" ? "Copiato" : "Copia"}
        </Pulsante>
        <span role="status" className="piccolo grigio">
          {esito === "copiato" ? "Copiato negli appunti." : esito === "errore" ? "Copia non riuscita: seleziona il testo e copialo a mano." : ""}
        </span>
      </div>
    </div>
  );
}
