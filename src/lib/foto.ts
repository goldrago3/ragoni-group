// Una foto del sito è un file di src/assets (Astro ne conosce già le misure) oppure, per le schede
// che arrivano dal gestionale, l'indirizzo pubblico della foto nel bucket «foto»: in quel caso
// Astro deve leggerne le misure al build (inferSize).
import type { ImageMetadata } from "astro";

export type Sorgente = ImageMetadata | string;

export function misure(src: Sorgente): { inferSize?: true } {
  return typeof src === "string" ? { inferSize: true } : {};
}
