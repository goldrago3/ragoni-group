// Accesso di produzione con Supabase Auth. La sessione vive in cookie HttpOnly scritti dal
// server: il browser non tocca mai i token. Nessuna registrazione pubblica: gli utenti
// nascono da un invito dell'amministratore (in Supabase va disattivato «Allow new users to
// sign up», DA_FARE_LUCA.md).
import "server-only";
import { cookies } from "next/headers";
import { createServerClient } from "@supabase/ssr";
import { createClient, isAuthRetryableFetchError, type AuthError, type SupabaseClient, type User } from "@supabase/supabase-js";
import { ambiente, richiesta } from "../ambiente";
import { conPasswordDaAmr, oraAccessoDaAmr } from "./scadenza";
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

/**
 * Supabase Auth non ha risposto sul merito di password o codice. supabase-js non lancia: un guasto
 * arriva come { error }, proprio come una password sbagliata. Per i controlli che contano i
 * tentativi (password, codice, password attuale) qui si lancia: prova() in src/server/auth/accesso.ts
 * toglie il tentativo prenotato, e un disservizio di Supabase non blocca le email per 15 minuti né
 * riempie il registro di accesso_negato e mfa_negata.
 */
export class GuastoSupabase extends Error {
  constructor(operazione: string, stato: number | undefined) {
    super(`Supabase Auth non ha risposto (${operazione}${stato ? `, HTTP ${stato}` : ""}).`);
    this.name = "GuastoSupabase";
  }
}

/**
 * Un errore che non dice niente su credenziali o codice: rete o risposta illeggibile (nessuno
 * stato, oppure 0: AuthRetryableFetchError, AuthUnknownError), Supabase fermo (5xx) o il suo limite
 * di frequenza (429), che conta le richieste del server, cioè di tutti. Password e codice sbagliati
 * sono 4xx con il loro codice (invalid_credentials, mfa_verification_failed).
 */
export function eGuasto(errore: AuthError): boolean {
  const stato = errore.status;
  return isAuthRetryableFetchError(errore) || stato === undefined || stato === 0 || stato === 429 || stato >= 500;
}

/** Lancia se l'errore è un guasto; altrimenti lo lascia a chi risponde «sbagliato». */
function fermaSeGuasto(errore: AuthError | null, operazione: string): void {
  if (errore && eGuasto(errore)) throw new GuastoSupabase(operazione, errore.status);
}

/** C'è almeno un'app di autenticazione confermata tra i fattori di questo utente? */
function conFattoreVerificato(utente: User | null | undefined): boolean {
  return (utente?.factors ?? []).some((fattore) => fattore.status === "verified");
}

/**
 * La persona ha un'app di autenticazione attiva? Lo dice Supabase Auth, a cui si chiede l'utente
 * del token (GET /user), mai i dati dell'utente che il cookie porta accanto al token: quelli non
 * sono firmati, e chi ha solo la password toglierebbe da lì i fattori per non farsi chiedere il
 * codice (SICUREZZA.md, lacuna C23). Per questo qui non si usa getAuthenticatorAssuranceLevel(),
 * che senza argomenti conta proprio i fattori del cookie.
 * null = Supabase non riconosce più la sessione (chiusa da un altro dispositivo, utente tolto):
 * per il gestionale non c'è nessuna sessione. Un guasto si lancia: senza risposta non si sa.
 */
async function secondaVerificaAttiva(supabase: SupabaseClient, utenteId: string): Promise<boolean | null> {
  const { data, error } = await supabase.auth.getUser();
  fermaSeGuasto(error, "lettura della seconda verifica");
  if (error || data.user?.id !== utenteId) return null;
  return conFattoreVerificato(data.user);
}

/**
 * Il token d'accesso della sessione che il browser ha adesso, se ne ha una. Si legge dal cookie con
 * getSession(), ed è l'unico uso che se ne fa: non decide niente (i dati dell'utente che il cookie
 * porta accanto al token non sono firmati, e qui non si toccano), dice solo a Supabase quale
 * sessione chiudere, e Supabase il token lo ricontrolla da sé.
 */
async function tokenInUso(supabase: SupabaseClient): Promise<string | null> {
  try {
    const { data } = await supabase.auth.getSession();
    const token = data.session?.access_token;
    return typeof token === "string" && token ? token : null;
  } catch {
    return null;
  }
}

/**
 * Chiude su Supabase la sessione di quel token, e solo quella (POST /logout con scope «local»).
 * Serve dopo un accesso riuscito, per la sessione che il browser aveva prima. Se non riesce
 * l'accesso vale lo stesso: resta una riga nei log, e quella sessione nel gestionale scade da sola.
 * 401, 403 e 404 vogliono dire che era già chiusa o scaduta: non sono errori.
 */
async function chiudiSessioneDi(supabase: SupabaseClient, token: string): Promise<void> {
  try {
    const { error } = await supabase.auth.admin.signOut(token, "local");
    if (error && ![401, 403, 404].includes(error.status ?? 0)) {
      console.error("[accesso] sessione precedente non chiusa:", error.status ?? error.name);
    }
  } catch (errore) {
    console.error("[accesso] sessione precedente non chiusa:", errore instanceof Error ? errore.name : typeof errore);
  }
}

const ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

/**
 * L'id della sessione (claim session_id) dal token che Supabase ha appena dato in risposta alla
 * conferma di un link. Qui il token si legge senza verificarne la firma, ed è giusto solo qui: non
 * arriva dal browser ma da Supabase, in risposta a questa richiesta, come i fattori di `accedi`.
 * Una verifica (getClaims) vorrebbe un'altra chiamata, e se fallisse il link sarebbe già consumato
 * senza che la persona abbia potuto scegliere la password. null se il token non è di questa
 * persona o non porta un id di sessione.
 */
function sessioneDelToken(token: string, utenteId: string): string | null {
  try {
    const corpo: unknown = JSON.parse(Buffer.from(token.split(".")[1] ?? "", "base64url").toString("utf8"));
    if (typeof corpo !== "object" || corpo === null) return null;
    const { sub, session_id: sessione } = corpo as { sub?: unknown; session_id?: unknown };
    return sub === utenteId && typeof sessione === "string" && ID.test(sessione) ? sessione : null;
  } catch {
    return null;
  }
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
      const utenteId = String(claims.sub);
      const aal = claims.aal === "aal2" ? "aal2" : "aal1";
      // aal2 sta nel token firmato, e ci si arriva solo con il codice di un'app confermata: l'app
      // c'è. Con aal1 il token non dice se la persona ne ha una: lo si chiede a Supabase.
      const mfaAttiva = aal === "aal2" ? true : await secondaVerificaAttiva(supabase, utenteId);
      if (mfaAttiva === null) return null;
      return {
        utenteId,
        email: String(claims.email ?? ""),
        aal,
        sessioneId: String(claims.session_id ?? ""),
        mfaAttiva,
        // «amr» ha un'ora per ogni metodo usato nella sessione: la più vecchia è l'accesso.
        accessoIl: oraAccessoDaAmr(claims.amr),
        // E dice com'è nata: con «password» dal modulo d'accesso, senza da un link dell'email.
        conPassword: conPasswordDaAmr(claims.amr),
      };
    },

    async accedi(email, password) {
      const supabase = await clientUtente();
      // La sessione che il browser ha già: lasciata a metà dell'accesso, o aperta dal link di
      // un'email. Il token si legge prima, perché l'accesso lo sostituisce nei cookie.
      const prima = await tokenInUso(supabase);
      const { data, error } = await supabase.auth.signInWithPassword({ email, password });
      fermaSeGuasto(error, "accesso con la password");
      if (error || !data.user) return { ok: false };
      // Accesso riuscito: quella di prima si chiude (ASVS V7.2.4; SICUREZZA.md, lacuna C39). Con
      // una password sbagliata resta com'è: chi sbaglia a metà di un recupero non lo perde.
      if (prima && prima !== data.session?.access_token) await chiudiSessioneDi(supabase, prima);
      // I fattori sono quelli della risposta di Supabase a questo accesso, non quelli di un cookie.
      return { ok: true, utenteId: data.user.id, serveMfa: conFattoreVerificato(data.user) };
    },

    async verificaMfa(codice) {
      const supabase = await clientUtente();
      const fattori = await supabase.auth.mfa.listFactors();
      // Senza l'elenco dei fattori il codice non si è nemmeno provato: un guasto, non un codice sbagliato.
      fermaSeGuasto(fattori.error, "elenco dei fattori");
      const totp = fattori.data?.totp?.find((f) => f.status === "verified");
      if (!totp) return false;
      const { error } = await supabase.auth.mfa.challengeAndVerify({ factorId: totp.id, code: codice });
      fermaSeGuasto(error, "verifica del codice");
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
      fermaSeGuasto(error, "attivazione della seconda verifica");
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

    async cambiaPassword(nuova, attuale) {
      const supabase = await clientUtente();
      // Con la password attuale Supabase la ricontrolla da sé, se il progetto lo chiede; senza
      // (dopo un link) la accetta solo dalla sessione aperta da un link o da chi non ne ha ancora una.
      const { error } = await supabase.auth.updateUser(attuale ? { password: nuova, current_password: attuale } : { password: nuova });
      return !error;
    },

    async verificaPassword(email, password) {
      // Un client a parte, senza cookie: la sessione che apre si chiude subito e quella del
      // browser non cambia (resta al livello aal2 a cui era).
      const prova = createClient(richiesta("NEXT_PUBLIC_SUPABASE_URL"), richiesta("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY"), {
        auth: { autoRefreshToken: false, persistSession: false },
      });
      const { data, error } = await prova.auth.signInWithPassword({ email, password });
      fermaSeGuasto(error, "controllo della password attuale");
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
      const { data, error } = await supabase.auth.verifyOtp({ token_hash: token, type: tipo === "invito" ? "invite" : "recovery" });
      if (error || !data.user || !data.session) return null;
      const sessioneId = sessioneDelToken(data.session.access_token, data.user.id);
      if (!sessioneId) {
        // Una sessione che non dice il suo id non può ricevere il permesso della password: si chiude.
        await supabase.auth.signOut({ scope: "local" });
        return null;
      }
      return { utenteId: data.user.id, sessioneId };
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
