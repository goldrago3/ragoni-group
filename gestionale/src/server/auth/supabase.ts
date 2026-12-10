// Accesso di produzione con Supabase Auth. La sessione vive in cookie HttpOnly scritti dal
// server: il browser non tocca mai i token. Nessuna registrazione pubblica: gli utenti
// nascono da un invito dell'amministratore (in Supabase va disattivato «Allow new users to
// sign up», DA_FARE_LUCA.md).
import "server-only";
import { cookies } from "next/headers";
import { createServerClient } from "@supabase/ssr";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { ambiente, richiesta } from "../ambiente";
import { oraAccessoDaAmr } from "./scadenza";
import type { AttivazioneMfa, ServizioAccesso, SessioneAccesso } from "./tipi";

/**
 * I cookie della sessione: mai leggibili da JavaScript, solo HTTPS in produzione, non inviati
 * dalle richieste di altri siti che scrivono. In sviluppo niente `secure`, per provare dal
 * telefono sulla rete di casa (http://192.168…).
 */
export const OPZIONI_COOKIE = {
  httpOnly: true,
  secure: process.env.NODE_ENV === "production",
  sameSite: "lax",
  path: "/",
} as const;

async function clientUtente(): Promise<SupabaseClient> {
  const archivio = await cookies();
  return createServerClient(richiesta("NEXT_PUBLIC_SUPABASE_URL"), richiesta("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY"), {
    cookies: {
      getAll: () => archivio.getAll(),
      setAll: (daImpostare) => {
        try {
          for (const { name, value, options } of daImpostare) {
            archivio.set(name, value, { ...options, ...OPZIONI_COOKIE });
          }
        } catch {
          // Da un Server Component i cookie non si scrivono: li rinnova il proxy.
        }
      },
    },
  });
}

let amministrazione: SupabaseClient | null = null;

/** Il client con la chiave segreta: solo per inviti e cancellazioni, mai per leggere dati. */
function clientAmministrazione(): SupabaseClient {
  amministrazione ??= createClient(richiesta("NEXT_PUBLIC_SUPABASE_URL"), richiesta("SUPABASE_SECRET_KEY"), {
    auth: { autoRefreshToken: false, persistSession: false },
  });
  return amministrazione;
}

function indirizzo(percorso: string): string {
  return new URL(percorso, richiesta("GESTIONALE_URL")).toString();
}

export function accessoSupabase(): ServizioAccesso {
  return {
    async leggiSessione(): Promise<SessioneAccesso | null> {
      const supabase = await clientUtente();
      // getClaims verifica la firma del token (con le chiavi pubbliche del progetto).
      const { data, error } = await supabase.auth.getClaims();
      if (error || !data?.claims?.sub) return null;
      const claims = data.claims as Record<string, unknown>;
      const livello = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
      return {
        utenteId: String(claims.sub),
        email: String(claims.email ?? ""),
        aal: claims.aal === "aal2" ? "aal2" : "aal1",
        sessioneId: String(claims.session_id ?? ""),
        mfaAttiva: livello.data?.nextLevel === "aal2",
        // «amr» ha un'ora per ogni metodo usato nella sessione: la più vecchia è l'accesso.
        accessoIl: oraAccessoDaAmr(claims.amr),
      };
    },

    async accedi(email, password) {
      const supabase = await clientUtente();
      const { data, error } = await supabase.auth.signInWithPassword({ email, password });
      if (error || !data.user) return { ok: false };
      const livello = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
      return { ok: true, utenteId: data.user.id, serveMfa: livello.data?.nextLevel === "aal2" };
    },

    async verificaMfa(codice) {
      const supabase = await clientUtente();
      const fattori = await supabase.auth.mfa.listFactors();
      const totp = fattori.data?.totp?.find((f) => f.status === "verified");
      if (!totp) return false;
      const { error } = await supabase.auth.mfa.challengeAndVerify({ factorId: totp.id, code: codice });
      return !error;
    },

    async iniziaAttivazioneMfa(): Promise<AttivazioneMfa> {
      const supabase = await clientUtente();
      // Un tentativo lasciato a metà blocca il successivo: si toglie prima.
      const fattori = await supabase.auth.mfa.listFactors();
      for (const fattore of fattori.data?.all ?? []) {
        if (fattore.status === "unverified") await supabase.auth.mfa.unenroll({ factorId: fattore.id });
      }
      const { data, error } = await supabase.auth.mfa.enroll({ factorType: "totp", friendlyName: "App di autenticazione" });
      if (error || !data) throw new Error("Attivazione della seconda verifica non riuscita.");
      return { fattoreId: data.id, segreto: data.totp.secret, indirizzo: data.totp.uri, qr: data.totp.qr_code };
    },

    async confermaAttivazioneMfa(fattoreId, codice) {
      const supabase = await clientUtente();
      const { error } = await supabase.auth.mfa.challengeAndVerify({ factorId: fattoreId, code: codice });
      return !error;
    },

    async esci() {
      const supabase = await clientUtente();
      await supabase.auth.signOut({ scope: "local" });
    },

    async esciOvunque() {
      const supabase = await clientUtente();
      await supabase.auth.signOut({ scope: "global" });
    },

    async esciAltrove() {
      const supabase = await clientUtente();
      await supabase.auth.signOut({ scope: "others" });
    },

    async cambiaPassword(nuova) {
      const supabase = await clientUtente();
      const { error } = await supabase.auth.updateUser({ password: nuova });
      return !error;
    },

    async verificaPassword(email, password) {
      // Un client a parte, senza cookie: la sessione che apre si chiude subito e quella del
      // browser non cambia (resta al livello aal2 a cui era).
      const prova = createClient(richiesta("NEXT_PUBLIC_SUPABASE_URL"), richiesta("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY"), {
        auth: { autoRefreshToken: false, persistSession: false },
      });
      const { data, error } = await prova.auth.signInWithPassword({ email, password });
      if (error || !data.session) return false;
      await prova.auth.signOut({ scope: "local" });
      return true;
    },

    async azzeraMfa(utenteId) {
      const admin = clientAmministrazione().auth.admin.mfa;
      const { data, error } = await admin.listFactors({ userId: utenteId });
      if (error) throw new Error("Azzeramento della seconda verifica non riuscito.");
      // Togliere un fattore verificato chiude tutte le sessioni della persona (Supabase).
      for (const fattore of data.factors) {
        const { error: errore } = await admin.deleteFactor({ id: fattore.id, userId: utenteId });
        if (errore) throw new Error("Azzeramento della seconda verifica non riuscito.");
      }
    },

    async invita(email) {
      const { data, error } = await clientAmministrazione().auth.admin.inviteUserByEmail(email, {
        redirectTo: indirizzo("/accesso/invito"),
      });
      if (error || !data.user) throw new Error("Invito non riuscito.");
      return { utenteId: data.user.id };
    },

    async confermaLink(token, tipo) {
      const supabase = await clientUtente();
      const { error } = await supabase.auth.verifyOtp({ token_hash: token, type: tipo === "invito" ? "invite" : "recovery" });
      return !error;
    },

    async recuperaPassword(email) {
      const supabase = await clientUtente();
      // L'esito non si guarda: la risposta all'utente è la stessa che l'email esista o no.
      await supabase.auth.resetPasswordForEmail(email, { redirectTo: indirizzo("/accesso/nuova-password") });
      return {};
    },

    async eliminaUtente(utenteId) {
      const { error } = await clientAmministrazione().auth.admin.deleteUser(utenteId);
      if (error) throw new Error("Cancellazione dell'utente non riuscita.");
    },
  };
}

/** Per i controlli di configurazione: c'è tutto quello che serve a Supabase? */
export function supabaseConfigurato(): boolean {
  const a = ambiente();
  return Boolean(a.NEXT_PUBLIC_SUPABASE_URL && a.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY && a.GESTIONALE_URL);
}
