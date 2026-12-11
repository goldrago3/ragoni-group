"use client";
// Stampa la pagina: l'offerta pulita, senza menu né comandi (renovation.module.css, @media print).
import { Pulsante } from "@/ui";

export function PulsanteStampa({ etichetta = "Stampa" }: { etichetta?: string }) {
  return (
    <Pulsante type="button" icona="scarica" onClick={() => window.print()}>
      {etichetta}
    </Pulsante>
  );
}
