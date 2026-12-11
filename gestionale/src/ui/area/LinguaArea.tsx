"use client";
// La lingua dell'area per i componenti che girano nel browser e non la ricevono dal server: la
// pagina d'errore (app/area/error.tsx) sta dentro il guscio ma Next la disegna da sola, senza
// i dati della pagina. Il guscio mette qui la lingua della persona; fuori dal guscio è null.
import { createContext, use, type ReactNode } from "react";
import type { Lingua } from "@/lib/formato";

const Contesto = createContext<Lingua | null>(null);

export function FornitoreLinguaArea({ lingua, children }: { lingua: Lingua; children?: ReactNode }) {
  return <Contesto value={lingua}>{children}</Contesto>;
}

/** La lingua dell'area di chi guarda; null fuori dal guscio dell'area. */
export function useLinguaArea(): Lingua | null {
  return use(Contesto);
}
