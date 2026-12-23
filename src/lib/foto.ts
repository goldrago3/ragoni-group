// Una foto del sito è un file di src/assets (Astro ne conosce già le misure) oppure, per le schede
// che arrivano dal gestionale, l'indirizzo pubblico della foto nel bucket «foto»: in quel caso
// le misure si leggono al build, dal file stesso.
import type { ImageMetadata } from "astro";
import { inferRemoteSize } from "astro:assets";

export type Sorgente = ImageMetadata | string;

export interface Misure {
  width: number;
  height: number;
}

// La stessa fotografia compare in più pagine: le sue misure si leggono una volta sola per build.
const lette = new Map<string, Promise<Misure>>();

/** Larghezza e altezza del file, in pixel. */
export function misureDi(src: Sorgente): Promise<Misure> {
  if (typeof src !== "string") return Promise.resolve({ width: src.width, height: src.height });
  let misure = lette.get(src);
  if (!misure) {
    misure = inferRemoteSize(src).then(({ width, height }) => ({ width, height }));
    lette.set(src, misure);
  }
  return misure;
}

/**
 * Il ritaglio più grande con quelle proporzioni (larghezza diviso altezza) che sta dentro il file.
 * Chiedere di più non serve: il file non si ingrandisce, e ne uscirebbe un ritaglio con altre proporzioni.
 */
export function ritaglio(file: Misure, proporzioni: number, massimo = Number.POSITIVE_INFINITY): Misure {
  const width = Math.floor(Math.min(file.width, file.height * proporzioni, massimo));
  return { width, height: Math.round(width / proporzioni) };
}
