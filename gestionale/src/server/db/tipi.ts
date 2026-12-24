// Chi sta chiedendo al database e come si lavora dentro una transazione.
import type { Frammento } from "./sql";

/**
 * Un utente che ha fatto l'accesso: le query girano con il ruolo `authenticated` e i suoi
 * claims, quindi valgono le policy RLS, come per una chiamata a Supabase con il suo token.
 */
export interface IdentitaUtente {
  tipo: "utente";
  utenteId: string;
  /** aal2 = seconda verifica (MFA) fatta in questa sessione. */
  aal: "aal1" | "aal2";
  /**
   * La persona ha un'app di autenticazione attiva? Il dato verificato della sessione
   * (SessioneAccesso.mfaAttiva), non una supposizione: arriva al database nei claims, e con `aal1`
   * collaboratori, investitori e clienti hanno il loro ruolo solo se qui c'è `false` (migrazione
   * 0048). Chi l'ha attivata non legge niente finché non scrive il codice.
   */
  mfaAttiva: boolean;
  /** Da dove arriva la richiesta: finisce nel registro attività. */
  canale: "web" | "mcp";
  sessioneId?: string;
}

/**
 * Il server stesso (ruolo `service_role`): solo per ciò che non appartiene a un utente,
 * come i tentativi di accesso, i contatori e l'accettazione degli inviti.
 */
export interface IdentitaServizio {
  tipo: "servizio";
  /** Perché si usa il ruolo di servizio: compare nei messaggi d'errore. */
  motivo: string;
}

export type Identita = IdentitaUtente | IdentitaServizio;

export type Riga = Record<string, unknown>;

export interface Transazione {
  /** Tutte le righe della query. */
  righe<T extends Riga = Riga>(query: Frammento): Promise<T[]>;
  /** La prima riga, oppure null. */
  una<T extends Riga = Riga>(query: Frammento): Promise<T | null>;
  /** Esegue e restituisce quante righe ha toccato. */
  esegui(query: Frammento): Promise<number>;
}

export interface Database {
  /** Esegue `lavoro` in una transazione con l'identità indicata: tutto o niente. */
  come<T>(identita: Identita, lavoro: (tx: Transazione) => Promise<T>): Promise<T>;
  chiudi(): Promise<void>;
}

/** I claims che le policy leggono con auth.uid() e auth.jwt(). */
export function claimsDi(identita: Identita): Record<string, string> {
  if (identita.tipo === "servizio") return { role: "service_role" };
  return {
    sub: identita.utenteId,
    role: "authenticated",
    aal: identita.aal,
    // Come «canale», lo scrive solo il server: «assente» è l'unica parola che apre a aal1 (0048).
    seconda_verifica: identita.mfaAttiva ? "attiva" : "assente",
    canale: identita.canale,
    ...(identita.sessioneId ? { session_id: identita.sessioneId } : {}),
  };
}

export function ruoloDi(identita: Identita): "authenticated" | "service_role" {
  return identita.tipo === "servizio" ? "service_role" : "authenticated";
}
