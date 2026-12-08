"use client";
// Email e password. Client solo per useActionState: il controllo vero è sul server.
import Link from "next/link";
import { useActionState } from "react";
import { Avviso, Campo, Pulsante } from "@/ui";
import { accedi } from "./azioni";
import type { StatoModulo } from "./tipi";
import stili from "./accesso.module.css";

export function ModuloAccesso({ da }: { da?: string }) {
  const [stato, invia, inAttesa] = useActionState(accedi, {} as StatoModulo);
  return (
    <form action={invia} className={stili.modulo}>
      {stato.messaggio ? (
        <Avviso tipo="errore" ruolo="alert" titolo={stato.messaggio} />
      ) : null}
      <input type="hidden" name="da" value={da ?? ""} />
      <Campo etichetta="Email" nome="email" tipo="email" autoComplete="username" defaultValue={stato.email} required autoFocus />
      <Campo etichetta="Password" nome="password" tipo="password" autoComplete="current-password" required />
      <div className={stili.comandi}>
        <Pulsante type="submit" pieno disabled={inAttesa}>
          {inAttesa ? "Accesso in corso…" : "Entra"}
        </Pulsante>
      </div>
      <div className={stili.collegamenti}>
        <Link href="/accesso/recupero">Password dimenticata?</Link>
      </div>
    </form>
  );
}
