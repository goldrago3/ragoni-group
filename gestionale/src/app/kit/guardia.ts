// Il campionario esiste solo in sviluppo (o con GESTIONALE_KIT=1, per mostrarlo su un'anteprima).
import { notFound } from "next/navigation";

export function kitAttivo(): boolean {
  return process.env.NODE_ENV !== "production" || process.env.GESTIONALE_KIT === "1";
}

/** In produzione, senza GESTIONALE_KIT=1, ogni pagina del campionario è «non trovata». */
export function soloKit(): void {
  if (!kitAttivo()) notFound();
}
