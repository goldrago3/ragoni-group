// Il guscio dell'area riservata: investitori e clienti di Ragoni Renovation, in italiano o in
// inglese. Chi lavora nel gestionale torna alle sue pagine. Come per le pagine interne, ogni
// pagina dell'area richiama comunque richiediUtente, e le policy del database fanno vedere a
// ognuno soltanto ciò che lo riguarda.
//
// Accanto ad «Avvisi» il numero di quelli da leggere (specifica §4). Le azioni che li segnano
// letti chiedono di ridisegnare questo layout (revalidatePath in _parti/azioni.ts): navigando
// tra le pagine dell'area il layout non si rifà da solo.
import type { ReactNode } from "react";
import { unstable_rethrow } from "next/navigation";
import { richiediUtente } from "@/server/contesto";
import { contaAvvisiNonLetti } from "@/server/moduli/area";
import { AreaGuscio, type ContatoriArea } from "@/ui";
import { contatoreAvvisi } from "./_parti/frasi";
import { testiArea } from "./_parti/testi";

export default async function LayoutArea({ children }: { children: ReactNode }) {
  const utente = await richiediUtente({ ruoli: ["investitore", "cliente"] });
  const ruolo = utente.ruolo === "investitore" ? "investitore" : "cliente";
  let contatori: ContatoriArea | undefined;
  if (ruolo === "investitore") {
    try {
      const avvisi = contatoreAvvisi(testiArea(utente.lingua), await contaAvvisiNonLetti(utente));
      contatori = avvisi ? { avvisi } : undefined;
    } catch (errore) {
      unstable_rethrow(errore);
      // Senza il numero il menu funziona lo stesso: la pagina degli avvisi dice quali sono nuovi.
      console.error("[area] avvisi da leggere non contati:", errore instanceof Error ? errore.name : typeof errore);
    }
  }
  return (
    <AreaGuscio persona={{ nome: utente.nome, ruolo }} lingua={utente.lingua} contatori={contatori}>
      {children}
    </AreaGuscio>
  );
}
