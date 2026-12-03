// Punto d'ingresso dei testi: `testi("it")` o `testi("en")`.
import type { Lingua } from "../percorsi";
import { en } from "./en";
import { it, type Contenuti } from "./it";

export type { Contenuti };

export function testi(lingua: Lingua): Contenuti {
  return lingua === "en" ? en : it;
}

/** Sostituisce i segnaposto {nome} di una frase: componi("{n} mesi", { n: 4 }). */
export function componi(frase: string, valori: Record<string, string | number>): string {
  return frase.replace(/\{(\w+)\}/g, (_, chiave: string) => String(valori[chiave] ?? ""));
}
