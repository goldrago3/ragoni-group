"use client";
// Stampa la pagina (il prospetto di ripartizione ha il suo foglio di stampa: operazioni.module.css).
import { Pulsante } from "@/ui";

export function PulsanteStampa({ etichetta = "Stampa" }: { etichetta?: string }) {
  return (
    <Pulsante type="button" variante="secondario" icona="scarica" onClick={() => window.print()}>
      {etichetta}
    </Pulsante>
  );
}
