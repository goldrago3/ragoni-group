// Il campionario non esiste in produzione: il controllo sta qui per tutte le pagine di /kit
// e di nuovo in testa a ogni pagina (vedi guardia.ts).
import type { Metadata } from "next";
import type { ReactNode } from "react";
import { soloKit } from "./guardia";

export const metadata: Metadata = {
  title: { template: "%s | Campionario | Ragoni Group", default: "Campionario | Ragoni Group" },
};

export default function LayoutKit({ children }: { children: ReactNode }) {
  soloKit();
  return children;
}
