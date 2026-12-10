"use client";
// Cambio della password da dentro: quella attuale, poi la nuova due volte. Le regole sono
// scritte prima, non dopo l'errore.
import { useActionState } from "react";
import { Avviso, Campo, Pulsante } from "@/ui";
import type { StatoModulo } from "@/app/accesso/tipi";
import { cambiaPasswordAzione } from "./azioni";
import stili from "./sicurezza.module.css";

export function ModuloCambioPassword({ email }: { email: string }) {
  const [stato, invia, inAttesa] = useActionState(cambiaPasswordAzione, {} as StatoModulo);
  return (
    <form action={invia} className={stili.modulo}>
      {stato.messaggio ? <Avviso tipo="errore" ruolo="alert" titolo={stato.messaggio} /> : null}
      {/* Per i gestori di password: sanno a quale account legare la password nuova. */}
      <input type="email" name="username" value={email} autoComplete="username" readOnly hidden />
      <Campo etichetta="Password attuale" nome="attuale" tipo="password" autoComplete="current-password" maxLength={128} required />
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
      />
      <Campo etichetta="Ripeti la password nuova" nome="conferma" tipo="password" autoComplete="new-password" minLength={12} maxLength={72} required />
      <div className={stili.comandi}>
        <Pulsante type="submit" disabled={inAttesa}>
          {inAttesa ? "Salvataggio…" : "Cambia la password"}
        </Pulsante>
      </div>
    </form>
  );
}
