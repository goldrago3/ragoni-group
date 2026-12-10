// Le chiamate dei lavori pianificati di Vercel (vercel.json, «crons»): arrivano con
// «Authorization: Bearer <CRON_SECRET>». Senza un segreto lungo configurato non passa niente,
// e il confronto non dice quanti caratteri erano giusti.
import "server-only";
import { timingSafeEqual } from "node:crypto";

/** Almeno 32 caratteri: Vercel lo genera, o si crea con «openssl rand -base64 48». */
const LUNGHEZZA_MINIMA = 32;

export function chiamataDelCron(intestazione: string | null, segreto: string | undefined): boolean {
  if (!segreto || segreto.length < LUNGHEZZA_MINIMA) return false;
  const attesa = Buffer.from(`Bearer ${segreto}`);
  const ricevuta = Buffer.from(intestazione ?? "");
  return attesa.length === ricevuta.length && timingSafeEqual(attesa, ricevuta);
}
