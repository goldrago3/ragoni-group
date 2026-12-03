// Avviso quando arriva una richiesta: senza, le richieste restano nel database e nessuno le legge.
// Due canali, tutti e due facoltativi: un webhook (Zapier, Make, n8n, Slack…) e una mail con Resend.
// Un avviso che non parte non blocca mai il salvataggio della richiesta.
import { NOME } from "../config";
import { leggi } from "./env";

const ATTESA_MS = 4000;

export interface Avviso {
  tipo: string;
  righe: [etichetta: string, valore: string | number | null][];
}

async function webhook(avviso: Avviso): Promise<void> {
  const indirizzo = leggi("NOTIFICA_WEBHOOK_URL");
  if (!indirizzo) return;
  const corpo = Object.fromEntries(avviso.righe.filter(([, valore]) => valore !== null && valore !== ""));
  const risposta = await fetch(indirizzo, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ sito: NOME, tipo: avviso.tipo, ...corpo }),
    signal: AbortSignal.timeout(ATTESA_MS),
  });
  if (!risposta.ok) throw new Error(`webhook ${risposta.status}`);
}

async function mail(avviso: Avviso): Promise<void> {
  const chiave = leggi("RESEND_API_KEY");
  const da = leggi("NOTIFICA_EMAIL_DA");
  const a = leggi("NOTIFICA_EMAIL_A");
  if (!chiave || !da || !a) return;
  const testo = avviso.righe
    .filter(([, valore]) => valore !== null && valore !== "")
    .map(([etichetta, valore]) => `${etichetta}: ${valore}`)
    .join("\n");
  const risposta = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { authorization: `Bearer ${chiave}`, "content-type": "application/json" },
    body: JSON.stringify({ from: da, to: [a], subject: `Nuova richiesta dal sito: ${avviso.tipo}`, text: testo }),
    signal: AbortSignal.timeout(ATTESA_MS),
  });
  if (!risposta.ok) throw new Error(`resend ${risposta.status}`);
}

/** Manda gli avvisi configurati. Non lancia mai: gli errori finiscono nel registro del server. */
export async function avvisa(avviso: Avviso): Promise<void> {
  const esiti = await Promise.allSettled([webhook(avviso), mail(avviso)]);
  for (const esito of esiti) {
    if (esito.status === "rejected") {
      console.error("[richieste] avviso non inviato:", esito.reason instanceof Error ? esito.reason.message : "errore");
    }
  }
}
