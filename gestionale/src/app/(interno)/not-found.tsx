// Indirizzo sbagliato, o una scheda che non esiste o che non si può vedere: lo stesso messaggio,
// così non si capisce dall'esterno quali codici esistono.
import type { Metadata } from "next";
import { IntestazionePagina, Pulsante, Vuoto } from "@/ui";

export const metadata: Metadata = { title: "Pagina non trovata" };

export default function NonTrovata() {
  return (
    <>
      <IntestazionePagina titolo="Pagina non trovata" />
      <Vuoto titolo="Qui non c'è niente da vedere" azione={<Pulsante href="/">Vai al cruscotto</Pulsante>}>
        L&apos;indirizzo è sbagliato, oppure la scheda non esiste più o non rientra tra quelle che puoi vedere. Cercala
        con la ricerca in alto.
      </Vuoto>
    </>
  );
}
