// Il permesso di scegliere una password senza scrivere quella attuale (SICUREZZA.md, lacuna C24).
//
// Senza la password attuale la password si sceglie in due soli casi: accettando un invito e dopo il
// link di recupero. Tutti e due cominciano da un link arrivato per email, che apre una sessione. Ma
// «c'è una sessione» non dice che viene da lì: con una sessione qualunque (rubata, o trovata su un
// computer lasciato aperto) si chiamerebbero le stesse azioni, e chi l'ha presa cambierebbe la
// password lasciando fuori la persona. Per questo, quando il server apre la sessione da un link
// (apriDaLink in accesso.ts), scrive anche questo permesso in un cookie HttpOnly, e le due azioni
// lo chiedono (scegliPassword e accettaInvito, non solo le loro pagine):
//
// - è firmato con GESTIONALE_SEGRETO (HMAC-SHA-256): il browser non lo costruisce e non lo cambia;
// - è legato alla persona e alla sessione appena aperta (session_id): copiato in un'altra sessione,
//   anche della stessa persona, non vale. Il codice della seconda verifica non cambia la sessione,
//   quindi chi ha l'app di autenticazione scrive il codice e poi sceglie la password;
// - è legato al tipo di link: quello dell'invito non apre il recupero, e viceversa;
// - vale poco (15 minuti dopo il recupero, un'ora dopo l'invito), con la scadenza dentro la firma:
//   allungare la vita del cookie non serve;
// - si usa una volta: cambiata la password, il cookie si toglie.
//
// Il token di Supabase non basta a distinguere: per ogni link confermato con il suo codice
// (POST /verify) Supabase Auth scrive nel claim «amr» lo stesso metodo, «otp», che sia un invito,
// un recupero o un accesso con il link magico.
//
// Niente "server-only" né moduli di Node, come scadenza.ts: il nome del cookie lo importa anche il
// proxy, e la logica si prova da sola.
import { adesso, firma, firmaValida } from "./scadenza";

export const COOKIE_PERMESSO_PASSWORD = "rg_permesso_password";

export type TipoLink = "invito" | "recupero";

/**
 * Quanto vale il permesso, da quando il link apre la sessione. Dopo il recupero un quarto d'ora: il
 * tempo di scrivere il codice dell'app (chi ce l'ha) e scegliere la password; chi ci mette di più
 * chiede da sé un link nuovo. Dopo l'invito un'ora, quanto la sessione resta aperta senza attività:
 * il link dell'invito si usa una volta sola, e chi lo lascia scadere deve farsi invitare di nuovo
 * dall'amministratore.
 */
export const DURATA_PERMESSO_SECONDI: Record<TipoLink, number> = { invito: 60 * 60, recupero: 15 * 60 };

/** A chi è legato un permesso: tipo di link, persona e sessione aperta dal link. */
export interface LegamePermesso {
  tipo: TipoLink;
  utenteId: string;
  sessioneId: string;
}

const SCOPO = "permesso-password";
const ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const FORMA = /^(invito|recupero)\.(\d{1,12})\.([A-Za-z0-9_-]+)$/;

/**
 * Il testo che si firma. Persona e sessione devono essere id veri: una sessione che non dice chi è
 * (un token senza session_id) non ha niente a cui legare il permesso, e non lo riceve.
 */
function daFirmare(legame: LegamePermesso, scadeIl: number): string | null {
  if (!ID.test(legame.utenteId) || !ID.test(legame.sessioneId) || !Number.isSafeInteger(scadeIl) || scadeIl <= 0) return null;
  return `${legame.tipo}.${legame.utenteId}.${legame.sessioneId}.${scadeIl}`;
}

/** Il valore del cookie: «tipo.scadenza.firma». Persona e sessione stanno solo dentro la firma. */
export async function valorePermessoPassword(segreto: string, legame: LegamePermesso, scadeIl: number): Promise<string> {
  const testo = daFirmare(legame, scadeIl);
  if (!testo) throw new Error("Permesso della password senza una persona e una sessione a cui legarlo.");
  return `${legame.tipo}.${scadeIl}.${await firma(segreto, SCOPO, testo)}`;
}

/**
 * Il cookie arrivato dal browser è un permesso valido per questa sessione, per questo tipo di link,
 * e non è scaduto? Un cookie che manca, cambiato, scaduto, di un altro tipo, di un'altra persona o
 * di un'altra sessione dà false.
 */
export async function permessoPasswordValido(
  segreto: string,
  legame: LegamePermesso,
  valore: string | undefined,
  ora: number = adesso(),
): Promise<boolean> {
  const parti = FORMA.exec(valore ?? "");
  if (!parti) return false;
  const [, tipo = "", scadenza = "", ricevuta = ""] = parti;
  const scadeIl = Number(scadenza);
  if (tipo !== legame.tipo || scadeIl <= ora) return false;
  const testo = daFirmare(legame, scadeIl);
  if (testo === null) return false;
  return firmaValida(segreto, SCOPO, testo, ricevuta);
}
