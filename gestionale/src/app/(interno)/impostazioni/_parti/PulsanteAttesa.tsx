"use client";
// Il pulsante che invia un modulo e, finché il server lavora (verifica del registro, pulizie che
// possono durare qualche secondo), si spegne e dice che cosa sta facendo: niente doppi invii.
// Va dentro il <form>: useFormStatus legge solo il modulo che lo contiene.
import type { ReactNode } from "react";
import { useFormStatus } from "react-dom";
import { Pulsante, type NomeIcona, type VariantePulsante } from "@/ui";

export function PulsanteAttesa({
  children,
  inAttesa,
  variante,
  icona,
}: {
  children: ReactNode;
  /** Il testo mentre il server lavora: «Verifica in corso…». */
  inAttesa: string;
  variante?: VariantePulsante;
  icona?: NomeIcona;
}) {
  const { pending } = useFormStatus();
  return (
    <Pulsante type="submit" variante={variante} icona={icona} disabled={pending} aria-busy={pending}>
      {pending ? inAttesa : children}
    </Pulsante>
  );
}
