"use client";
// Dopo che il messaggio flash è comparso: cancella il cookie e toglie ?esito= dall'indirizzo,
// così ricaricando la pagina il messaggio non torna.
import { useEffect } from "react";
import { COOKIE_FLASH, PARAMETRO_ESITO } from "./flash";

export function DimenticaFlash() {
  useEffect(() => {
    document.cookie = `${COOKIE_FLASH}=; Max-Age=0; Path=/; SameSite=Lax`;
    const indirizzo = new URL(window.location.href);
    if (indirizzo.searchParams.has(PARAMETRO_ESITO)) {
      indirizzo.searchParams.delete(PARAMETRO_ESITO);
      // Next.js tiene allineato il router con replaceState: basta passare lo stato che c'è.
      window.history.replaceState(window.history.state, "", indirizzo);
    }
  }, []);
  return null;
}
