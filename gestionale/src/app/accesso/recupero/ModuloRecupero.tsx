"use client";
// Richiesta del link per una password nuova. La risposta è la stessa che l'email esista o no:
// da qui non si scopre chi ha un accesso.
import { useActionState } from "react";
import { Avviso, Campo, Pulsante } from "@/ui";
import { chiediLinkRecupero } from "../azioni";
import type { StatoRecupero } from "../tipi";
import stili from "../accesso.module.css";

export function ModuloRecupero() {
  const [stato, invia, inAttesa] = useActionState(chiediLinkRecupero, { inviato: false } as StatoRecupero);
  if (stato.inviato) {
    return (
      <div className={stili.modulo}>
        <Avviso tipo="successo" ruolo="status" titolo="Richiesta ricevuta">
          {stato.messaggio}
        </Avviso>
        {stato.linkDimostrativo ? (
          <Avviso tipo="info" titolo="Dimostrazione: in produzione questo link arriva per email">
            <a href={stato.linkDimostrativo}>Apri il link per la password nuova</a>
          </Avviso>
        ) : null}
      </div>
    );
  }
  return (
    <form action={invia} className={stili.modulo}>
      {stato.messaggio ? <Avviso tipo="errore" ruolo="alert" titolo={stato.messaggio} /> : null}
      <Campo etichetta="Email" nome="email" tipo="email" autoComplete="username" required autoFocus />
      <div className={stili.comandi}>
        <Pulsante type="submit" pieno disabled={inAttesa}>
          {inAttesa ? "Invio…" : "Mandami il link"}
        </Pulsante>
      </div>
    </form>
  );
}
