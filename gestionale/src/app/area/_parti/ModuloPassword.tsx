"use client";
// Il cambio della password dall'area: quella attuale, poi la nuova due volte. La regola è
// scritta prima, non dopo l'errore. I testi arrivano dalla pagina, già nella lingua della persona.
import { useActionState } from "react";
import { STATO_VUOTO } from "@/lib/moduli";
import { Avviso, Campo, Pulsante } from "@/ui";
import { cambiaPasswordAzione } from "./azioni";
import stili from "./area.module.css";

export interface TestiModuloPassword {
  attuale: string;
  nuova: string;
  regola: string;
  ripeti: string;
  salva: string;
  inSalvataggio: string;
  nota: string;
}

export function ModuloPassword({ email, testi }: { email: string; testi: TestiModuloPassword }) {
  const [stato, invia, inAttesa] = useActionState(cambiaPasswordAzione, STATO_VUOTO);
  return (
    <form action={invia} className={stili.modulo}>
      {stato.messaggio ? <Avviso tipo="errore" ruolo="alert" titolo={stato.messaggio} /> : null}
      {/* Per i gestori di password: sanno a quale account legare la password nuova. */}
      <input type="email" name="username" value={email} autoComplete="username" readOnly hidden />
      <Campo etichetta={testi.attuale} nome="attuale" tipo="password" autoComplete="current-password" maxLength={128} required />
      <Campo
        etichetta={testi.nuova}
        nome="password"
        tipo="password"
        autoComplete="new-password"
        // Come in Sicurezza: oltre i 72 caratteri il server la rifiuta sempre; il limite vero (in
        // byte) lo controlla il server.
        minLength={12}
        maxLength={72}
        aiuto={testi.regola}
        required
      />
      <Campo
        etichetta={testi.ripeti}
        nome="conferma"
        tipo="password"
        autoComplete="new-password"
        minLength={12}
        maxLength={72}
        errore={stato.errori?.conferma}
        required
      />
      <p className={stili.nota}>{testi.nota}</p>
      <div className={stili.comandi}>
        <Pulsante type="submit" variante="secondario" disabled={inAttesa}>
          {inAttesa ? testi.inSalvataggio : testi.salva}
        </Pulsante>
      </div>
    </form>
  );
}
