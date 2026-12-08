"use client";
// Il codice di sei cifre dell'app di autenticazione. Sul telefono apre il tastierino numerico e
// propone il codice arrivato (autocomplete one-time-code).
import { useActionState } from "react";
import { Avviso, Campo, Pulsante } from "@/ui";
import { verifica } from "./azioni";
import type { StatoModulo } from "./tipi";
import stili from "./accesso.module.css";

export function ModuloCodice({ da }: { da?: string }) {
  const [stato, invia, inAttesa] = useActionState(verifica, {} as StatoModulo);
  return (
    <form action={invia} className={stili.modulo}>
      {stato.messaggio ? <Avviso tipo="errore" ruolo="alert" titolo={stato.messaggio} /> : null}
      <input type="hidden" name="da" value={da ?? ""} />
      <Campo
        etichetta="Codice di 6 cifre"
        nome="codice"
        inputMode="numeric"
        autoComplete="one-time-code"
        pattern="[0-9 ]{6,7}"
        maxLength={7}
        className={stili.codice}
        aiuto="Lo trovi nell'app di autenticazione, alla voce Ragoni Group."
        required
        autoFocus
      />
      <div className={stili.comandi}>
        <Pulsante type="submit" pieno disabled={inAttesa}>
          {inAttesa ? "Verifica in corso…" : "Conferma"}
        </Pulsante>
      </div>
    </form>
  );
}
