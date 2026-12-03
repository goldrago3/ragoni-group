// Lettura delle variabili d'ambiente lato server. Niente di questo file arriva al browser.

/** Su Vercel le variabili sono in process.env; in locale Astro le legge da .env.local. */
export function leggi(nome: string): string | undefined {
  const valore = process.env[nome] ?? (import.meta.env as Record<string, string | undefined>)[nome];
  return typeof valore === "string" && valore.trim() !== "" ? valore.trim() : undefined;
}

export interface ConfigurazioneSupabase {
  url: string;
  chiaveSegreta: string;
}

/**
 * La configurazione di Supabase con la chiave segreta, oppure `null`.
 * Il collegamento Supabase–Vercel chiama la chiave `SUPABASE_SECRET_KEY`;
 * `.env.local` usa il nome storico `SUPABASE_SERVICE_ROLE_KEY`: si leggono entrambi.
 */
export function configurazioneSupabase(): ConfigurazioneSupabase | null {
  const url = leggi("SUPABASE_URL") ?? leggi("NEXT_PUBLIC_SUPABASE_URL");
  const chiaveSegreta = leggi("SUPABASE_SECRET_KEY") ?? leggi("SUPABASE_SERVICE_ROLE_KEY");
  if (!url || !chiaveSegreta) return null;
  try {
    if (new URL(url).protocol !== "https:") return null;
  } catch {
    return null;
  }
  return { url, chiaveSegreta };
}
