// Chi sta usando il gestionale in questa richiesta, e i controlli di accesso delle pagine e
// delle azioni. Le policy del database decidono comunque cosa si legge e si scrive: questi
// controlli servono a mandare ognuno nel posto giusto e a fermare prima chi non c'entra.
import "server-only";
import { cache } from "react";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { segreto } from "./ambiente";
import { servizioAccesso, type SessioneAccesso } from "./auth";
import { segnaSessioneDaLink } from "./auth/accesso";
import { controllaSessione, COOKIE_ATTIVITA } from "./auth/scadenza";
import { come, servizio, sql, type IdentitaUtente, type Transazione } from "./db";
import { casaDi, eInterno, eRuolo, type Ruolo } from "./ruoli";

export interface Utente {
  id: string;
  email: string;
  nome: string;
  ruolo: Ruolo;
  lingua: "it" | "en";
  contattoId: string | null;
  aal: "aal1" | "aal2";
  mfaAttiva: boolean;
  sessioneId: string;
  /** Con questa identità le query girano con i permessi della persona (RLS). */
  identita: IdentitaUtente;
  eAdmin: boolean;
}

/**
 * La scadenza delle sessioni (60 minuti d'inattività, 12 ore al massimo) la fa valere il proxy, che
 * chiude la sessione e manda all'accesso. Qui si ricontrolla senza scrivere niente, per le richieste
 * che il proxy lascia passare senza guardarle (il prefetch dei collegamenti): una sessione scaduta
 * non vede dati nemmeno lì.
 */
async function scaduta(sessione: SessioneAccesso): Promise<boolean> {
  const attivita = (await cookies()).get(COOKIE_ATTIVITA)?.value;
  const esito = await controllaSessione(segreto(), { id: sessione.sessioneId, accessoIl: sessione.accessoIl }, attivita);
  return esito.scaduta;
}

/** La sessione della richiesta com'è, letta una volta sola per richiesta. */
const sessioneCorrente = cache((): Promise<SessioneAccesso | null> => servizioAccesso().leggiSessione());

/**
 * L'utente della richiesta, letto una volta sola per richiesta. null = nessuna sessione valida per
 * lavorare: nessuna, scaduta, o nata da un link dell'email invece che dalla password. Nel
 * gestionale si entra con la password (e il codice, per chi ha l'app): la sessione che il link di
 * un invito o di un recupero apre serve a scegliere la password, e un link magico chiesto a Supabase
 * direttamente non apre niente (SICUREZZA.md, lacuna C38). Passa tutto da qui: pagine, azioni e
 * l'identità con cui si legge il database.
 */
export const utenteCorrente = cache(async (): Promise<Utente | null> => {
  const sessione = await sessioneCorrente();
  if (!sessione || !sessione.conPassword || (await scaduta(sessione))) return null;
  const identita: IdentitaUtente = {
    tipo: "utente",
    utenteId: sessione.utenteId,
    aal: sessione.aal,
    mfaAttiva: sessione.mfaAttiva,
    canale: "web",
    sessioneId: sessione.sessioneId,
  };
  // Il proprio profilo si legge sempre (policy profili_lettura), anche prima della seconda verifica.
  const profilo = await come(identita, (tx) =>
    tx.una<{
      nome: string;
      email: string;
      ruolo: string;
      lingua: string;
      contatto_id: string | null;
      attivo: boolean;
      admin: boolean;
    }>(sql`
      select p.nome, p.email, p.ruolo, p.lingua, p.contatto_id, p.attivo,
        exists (select 1 from public.amministratori a where a.id = p.id) as admin
      from public.profili p where p.id = ${sessione.utenteId}
    `),
  );
  if (!profilo || !profilo.attivo || !eRuolo(profilo.ruolo)) return null;
  return {
    id: sessione.utenteId,
    email: profilo.email,
    nome: profilo.nome,
    ruolo: profilo.ruolo,
    lingua: profilo.lingua === "en" ? "en" : "it",
    contattoId: profilo.contatto_id,
    aal: sessione.aal,
    mfaAttiva: sessione.mfaAttiva,
    sessioneId: sessione.sessioneId,
    identita,
    eAdmin: profilo.admin && profilo.ruolo === "amministratore",
  };
});

export interface Requisiti {
  /** Ruoli ammessi; senza, basta essere entrati. */
  ruoli?: readonly Ruolo[];
  /** Solo l'amministratore (con la seconda verifica). */
  admin?: boolean;
}

/**
 * Per pagine e azioni: chi non è entrato (o ha solo la sessione di un link dell'email) va
 * all'accesso; amministratore e soci senza seconda verifica vanno ad attivarla o a farla; chi non
 * ha il ruolo giusto torna alla sua pagina.
 */
export async function richiediUtente(requisiti: Requisiti = {}, da?: string): Promise<Utente> {
  const utente = await utenteCorrente();
  const indietro = da ?? (await percorsoRichiesta());
  const ritorno = indietro ? `?da=${encodeURIComponent(indietro)}` : "";
  if (!utente) {
    // Chi arriva con la sessione di un link dell'email resta nel registro, poi va all'accesso come gli altri.
    const sessione = await sessioneCorrente();
    if (sessione && !sessione.conPassword) await segnaSessioneDaLink(sessione, percorsoPerRegistro(indietro));
    redirect(`/accesso${ritorno}`);
  }
  if (eInterno(utente.ruolo) && !utente.mfaAttiva) redirect(`/accesso/mfa${ritorno}`);
  if (utente.mfaAttiva && utente.aal !== "aal2") redirect(`/accesso/verifica${ritorno}`);
  if ((requisiti.admin && !utente.eAdmin) || (requisiti.ruoli && !requisiti.ruoli.includes(utente.ruolo))) {
    await segnaPermessoNegato(utente, indietro);
    redirect(casaDi(utente.ruolo));
  }
  return utente;
}

/** Eventi «permesso_negato» al massimo uno ogni 10 minuti per persona. */
const PERMESSO_NEGATO_OGNI_SECONDI = 600;

/**
 * Il percorso da scrivere nel registro: senza query né frammento. x-percorso (e il «da» che le
 * pagine passano) li porta per tornare alla pagina dopo l'accesso, ma ricerche e filtri possono
 * contenere nomi o altri dati personali, e il registro non si cancella né si corregge.
 */
export function percorsoPerRegistro(percorso: string | undefined): string | null {
  return (percorso ?? "").split(/[?#]/, 1)[0]?.slice(0, 200) || null;
}

/**
 * Una persona entrata che chiede una pagina o un'azione del ruolo sbagliato resta nel registro
 * (ASVS V16.3.2), con il percorso (senza la query: percorsoPerRegistro). Al massimo una volta ogni
 * 10 minuti per persona: il registro non si cancella, e una scheda ricaricata o un collegamento
 * vecchio non devono riempirlo. Se il registro non risponde si va avanti lo stesso: il rimando
 * alla pagina giusta conta di più.
 */
async function segnaPermessoNegato(utente: Utente, percorso: string | undefined): Promise<void> {
  try {
    const entro = await come(servizio("limite degli eventi di permesso negato"), (tx) =>
      tx.una<{ ok: boolean }>(
        sql`select public.consuma_frequenza(${`registro:permesso_negato:${utente.id}`}, 1, ${PERMESSO_NEGATO_OGNI_SECONDI}) as ok`,
      ),
    );
    if (!entro?.ok) return;
    const dettagli = { percorso: percorsoPerRegistro(percorso), ruolo: utente.ruolo };
    await comeUtente(utente, (tx) => tx.esegui(sql`select public.registra_evento('permesso_negato', ${JSON.stringify(dettagli)}::jsonb)`));
  } catch (errore) {
    console.error("[permesso negato] evento non scritto:", errore instanceof Error ? errore.name : typeof errore);
  }
}

/**
 * Il percorso della pagina chiesta (lo scrive il proxy), per tornarci dopo l'accesso. Non è
 * un dato fidato: chi lo usa come destinazione lo controlla con destinazioneSicura.
 */
export async function percorsoRichiesta(): Promise<string | undefined> {
  const valore = (await headers()).get("x-percorso");
  return valore && valore.startsWith("/") && !valore.startsWith("//") && valore !== "/" ? valore : undefined;
}

/** Amministratore o socio, con la seconda verifica: chi lavora nel gestionale. */
export function richiediInterno(da?: string): Promise<Utente> {
  return richiediUtente({ ruoli: ["amministratore", "socio"] }, da);
}

export function richiediAdmin(da?: string): Promise<Utente> {
  return richiediUtente({ ruoli: ["amministratore"], admin: true }, da);
}

/** Esegue `lavoro` nel database con i permessi dell'utente (le policy RLS valgono). */
export function comeUtente<T>(utente: Utente, lavoro: (tx: Transazione) => Promise<T>): Promise<T> {
  return come(utente.identita, lavoro);
}
