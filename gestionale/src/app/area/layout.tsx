// Il guscio dell'area riservata: investitori e clienti di Ragoni Renovation, in italiano o in
// inglese. Chi lavora nel gestionale torna alle sue pagine. Come per le pagine interne, ogni
// pagina dell'area richiama comunque richiediUtente, e le policy del database fanno vedere a
// ognuno soltanto ciò che lo riguarda.
import type { ReactNode } from "react";
import { richiediUtente } from "@/server/contesto";
import { AreaGuscio } from "@/ui";

export default async function LayoutArea({ children }: { children: ReactNode }) {
  const utente = await richiediUtente({ ruoli: ["investitore", "cliente"] });
  const ruolo = utente.ruolo === "investitore" ? "investitore" : "cliente";
  return (
    <AreaGuscio persona={{ nome: utente.nome, ruolo }} lingua={utente.lingua}>
      {children}
    </AreaGuscio>
  );
}
