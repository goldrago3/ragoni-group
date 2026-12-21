// Il sito pubblico è statico: legge immobili e progetti pubblicati al build (src/lib/vetrina.ts
// alla radice). Quando la vetrina cambia, il gestionale chiede a Vercel un build nuovo con il
// Deploy Hook del sito: una POST senza dati, che non porta niente del gestionale fuori. In pochi
// minuti il sito mostra la vetrina nuova; se il build non riesce resta online quello di prima.
import "server-only";
import { ambiente, modalitaDemo } from "./ambiente";

export type EsitoAggiornaSito = "avviato" | "non_configurato" | "errore";

export async function aggiornaSito(chiama: typeof fetch = fetch): Promise<EsitoAggiornaSito> {
  const hook = ambiente().SITO_DEPLOY_HOOK;
  if (!hook || modalitaDemo()) return "non_configurato";
  try {
    const risposta = await chiama(hook, { method: "POST", signal: AbortSignal.timeout(10_000), cache: "no-store" });
    return risposta.ok ? "avviato" : "errore";
  } catch {
    return "errore";
  }
}

/** La frase da aggiungere al messaggio dopo un cambio della vetrina. */
export function fraseAggiornaSito(esito: EsitoAggiornaSito): string {
  if (esito === "avviato") return "Il sito si aggiorna in qualche minuto.";
  if (esito === "errore") return "Il sito non si è aggiornato da solo: riprova con «Aggiorna il sito».";
  return "Il sito si aggiorna al prossimo build (manca il collegamento con Vercel).";
}
