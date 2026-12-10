// Indirizzo che non esiste, fuori dalle pagine interne e dall'area: una pagina sola, senza menu,
// perché chi arriva qui potrebbe non aver fatto l'accesso.
import type { Metadata } from "next";
import { Pulsante, Vuoto } from "@/ui";

export const metadata: Metadata = { title: "Pagina non trovata" };

export default function NonTrovataRadice() {
  return (
    <main id="contenuto">
      <Vuoto titolo="Pagina non trovata" azione={<Pulsante href="/">Vai alla pagina iniziale</Pulsante>}>
        L&apos;indirizzo è sbagliato o la pagina non esiste più.
      </Vuoto>
    </main>
  );
}
