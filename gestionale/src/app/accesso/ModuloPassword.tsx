"use client";
// Scelta della password (dopo l'invito o il link di recupero): due campi uguali, regole scritte
// prima e non dopo l'errore.
import { useActionState } from "react";
import { Avviso, Campo, Pulsante } from "@/ui";
import type { StatoModulo } from "./tipi";
import stili from "./accesso.module.css";

export interface ModuloPasswordProps {
  azione: (prima: StatoModulo, dati: FormData) => Promise<StatoModulo>;
  /** Il testo del pulsante: «Entra nel gestionale», «Salva la password». */
  pulsante: string;
  email: string;
}

export function ModuloPassword({ azione, pulsante, email }: ModuloPasswordProps) {
  const [stato, invia, inAttesa] = useActionState(azione, {} as StatoModulo);
  return (
    <form action={invia} className={stili.modulo}>
      {stato.messaggio ? <Avviso tipo="errore" ruolo="alert" titolo={stato.messaggio} /> : null}
      {/* Per i gestori di password: sanno a quale account legare la password nuova. */}
      <input type="email" name="username" value={email} autoComplete="username" readOnly hidden />
      <Campo
        etichetta="Password nuova"
        nome="password"
        tipo="password"
        autoComplete="new-password"
        minLength={12}
        // Come il testo d'aiuto: più di 72 caratteri il server li rifiuta sempre. Il limite vero è
        // in byte (MASSIMO_BYTE in src/server/auth/password.ts, le lettere accentate ne valgono due):
        // quello lo controlla il server.
        maxLength={72}
        aiuto="Da 12 a 72 caratteri: meglio una frase lunga che una parola complicata. Niente password comuni, né il tuo nome, la tua email o il nome dell'azienda."
        required
        autoFocus
      />
      <Campo etichetta="Ripeti la password" nome="conferma" tipo="password" autoComplete="new-password" minLength={12} maxLength={72} required />
      <div className={stili.comandi}>
        <Pulsante type="submit" pieno disabled={inAttesa}>
          {inAttesa ? "Salvataggio…" : pulsante}
        </Pulsante>
      </div>
    </form>
  );
}
