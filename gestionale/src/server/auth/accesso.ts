// I passi dell'accesso, uguali in produzione e in modalità dimostrativa: password, seconda
// verifica, attivazione dell'app di autenticazione, inviti, recupero della password, uscita.
//
// Difese:
// - messaggio unico per email sbagliata, password sbagliata, profilo sospeso o inesistente;
// - blocco dopo 5 tentativi falliti in 15 minuti per la stessa email (password e codice
//   separati), più un limite per indirizzo IP su tutti i tentativi; il conto per email non si
//   scavalca con le richieste in parallelo (prenotaTentativo);
// - email e IP non si salvano: solo impronte HMAC con il segreto del server;
// - ogni accesso, rifiuto, blocco e uscita finisce nel registro attività;
// - le password nuove seguono le regole di password.ts;
// - senza la password attuale la password si sceglie solo nella sessione aperta da un link
//   dell'email (invito o recupero), finché vale il permesso scritto in quel momento
//   (permesso-password.ts), e poi si rientra con la password nuova;
// - nel gestionale si entra solo con la password: una sessione nata da un link dell'email serve a
//   scegliere la password, a scrivere il codice prima di sceglierla e a uscire, non a lavorare né
//   a cambiare la seconda verifica (SessioneAccesso.conPassword; utenteCorrente la rifiuta).
import "server-only";
import { createHmac } from "node:crypto";
import { cookies, headers } from "next/headers";
import { segreto } from "../ambiente";
import { come, servizio, sql, type IdentitaUtente, type Transazione } from "../db";
import { casaDi, destinazioneSicura, eInterno, eRuolo, type Ruolo } from "../ruoli";
import { servizioAccesso } from "./index";
import { controllaPassword } from "./password";
import {
  COOKIE_PERMESSO_PASSWORD,
  DURATA_PERMESSO_SECONDI,
  permessoPasswordValido,
  valorePermessoPassword,
  type TipoLink,
} from "./permesso-password";
import { adesso } from "./scadenza";
import { GuastoSupabase, OPZIONI_COOKIE } from "./supabase";
import type { AttivazioneMfa, ServizioAccesso, SessioneAccesso } from "./tipi";

export const MESSAGGI = {
  credenziali: "Email o password non corretti.",
  troppi: "Troppi tentativi. Riprova tra 15 minuti.",
  codice: "Codice non valido. Controlla l'ora del telefono e riprova.",
  sessione: "La sessione è scaduta: rifai l'accesso.",
  invito: "Il link dell'invito non è valido o è scaduto. Chiedi un nuovo invito.",
  link: "Il link non è valido o è scaduto. Chiedine uno nuovo.",
  password: "Non è stato possibile cambiare la password. Riprova.",
} as const;

/** Le pagine dove si sceglie la password dopo un link: stanno nel registro quando un permesso manca. */
const PAGINA_RECUPERO = "/accesso/nuova-password/scegli";
const PAGINA_INVITO = "/accesso/invito/password";

const FINESTRA_MINUTI = 15;
const MASSIMO_FALLITI = 5;
const MASSIMO_PER_IP = 30;
const MASSIMO_RECUPERI = 3;

type Fase = "password" | "mfa" | "recupero";

export type Esito = { ok: true; destinazione: string } | { ok: false; messaggio: string };

/** Impronta non reversibile (HMAC con il segreto del server) di un'email o di un IP. */
export function improntaDi(tipo: "email" | "ip", valore: string): string {
  return createHmac("sha256", segreto()).update(`${tipo}:${valore.trim().toLowerCase()}`).digest("hex");
}

/** L'IP di chi chiede. Su Vercel queste intestazioni le scrive la piattaforma, non il browser. */
async function ipRichiesta(): Promise<string> {
  const intestazioni = await headers();
  return (
    intestazioni.get("x-real-ip") ?? intestazioni.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "sconosciuto"
  );
}

const identitaServizio = servizio("tentativi di accesso");

/**
 * Mette in fila, fino alla fine della transazione, chi conta e scrive tentativi per la stessa
 * email nella stessa fase. Il conto va fatto con una query successiva: in read committed ogni
 * query vede i tentativi scritti da chi aveva il lucchetto prima.
 */
async function lucchetto(tx: Transazione, emailImpronta: string, fase: Fase): Promise<void> {
  await tx.esegui(sql`select pg_advisory_xact_lock(hashtextextended(${`tentativi:${fase}:${emailImpronta}`}, 0))`);
}

/** Un tentativo già scritto come fallito, in attesa di sapere com'è andato. */
interface Prenotazione {
  id: string;
  /** I falliti contati prima di questo: con 4, questo è l'ultimo concesso. */
  precedenti: number;
}

/**
 * Prenota un tentativo di password o di codice, prima di provarlo: conta i falliti per l'email
 * dopo l'ultimo riuscito, negli ultimi 15 minuti, e se sono meno di 5 scrive subito il tentativo
 * come fallito (diventa riuscito solo se lo è). Conto e scrittura stanno nella stessa transazione,
 * dietro il lucchetto: dieci richieste in parallelo non leggono tutte «nessun fallito» per poi
 * provare dieci password, ognuna conta anche quelle partite prima (ASVS V6.3.1).
 * null = già troppi tentativi: password o codice non si provano nemmeno.
 */
async function prenotaTentativo(emailImpronta: string, ipImpronta: string, fase: "password" | "mfa"): Promise<Prenotazione | null> {
  return come(identitaServizio, async (tx) => {
    await lucchetto(tx, emailImpronta, fase);
    const conto = await tx.una<{ falliti: number }>(sql`
      select count(*)::integer as falliti from public.tentativi_accesso t
      where t.email_impronta = ${emailImpronta} and t.fase = ${fase} and not t.riuscito
        and t.quando > now() - make_interval(mins => ${FINESTRA_MINUTI})
        and t.quando > coalesce((
          select max(r.quando) from public.tentativi_accesso r
          where r.email_impronta = ${emailImpronta} and r.fase = ${fase} and r.riuscito
        ), '-infinity'::timestamptz)
    `);
    const precedenti = conto?.falliti ?? 0;
    if (precedenti >= MASSIMO_FALLITI) return null;
    const riga = await tx.una<{ id: string }>(sql`
      insert into public.tentativi_accesso (email_impronta, ip_impronta, fase, riuscito)
      values (${emailImpronta}, ${ipImpronta}, ${fase}, false)
      returning id::text as id
    `);
    if (!riga) throw new Error("Tentativo di accesso non registrato.");
    return { id: riga.id, precedenti };
  });
}

/**
 * Prova password o codice per il tentativo prenotato. Se la prova si rompe (Supabase non
 * risponde) il tentativo si toglie: non ha detto niente sulla password, e chi riprova dopo un
 * guasto non deve trovarsi bloccato.
 */
async function prova<T>(prenotazione: Prenotazione, controllo: () => Promise<T>): Promise<T> {
  try {
    return await controllo();
  } catch (errore) {
    await come(identitaServizio, (tx) =>
      tx.esegui(sql`delete from public.tentativi_accesso where id = ${prenotazione.id}::bigint`),
    );
    throw errore;
  }
}

/** Il tentativo prenotato è riuscito: i falliti di prima non contano più. */
async function tentativoRiuscito(prenotazione: Prenotazione): Promise<void> {
  await come(identitaServizio, (tx) =>
    tx.esegui(sql`update public.tentativi_accesso set riuscito = true where id = ${prenotazione.id}::bigint`),
  );
}

/** Dopo un tentativo fallito: true se era l'ultimo concesso (da adesso l'email è bloccata). */
function ultimoConcesso(prenotazione: Prenotazione): boolean {
  return prenotazione.precedenti + 1 >= MASSIMO_FALLITI;
}

/**
 * Conta una richiesta del link di recupero per l'email, con lo stesso lucchetto: false = già
 * 3 negli ultimi 15 minuti.
 */
async function prenotaRecupero(emailImpronta: string, ipImpronta: string): Promise<boolean> {
  return come(identitaServizio, async (tx) => {
    await lucchetto(tx, emailImpronta, "recupero");
    const conto = await tx.una<{ quanti: number }>(sql`
      select count(*)::integer as quanti from public.tentativi_accesso
      where email_impronta = ${emailImpronta} and fase = 'recupero'
        and quando > now() - make_interval(mins => ${FINESTRA_MINUTI})
    `);
    if ((conto?.quanti ?? 0) >= MASSIMO_RECUPERI) return false;
    await tx.esegui(sql`
      insert into public.tentativi_accesso (email_impronta, ip_impronta, fase, riuscito)
      values (${emailImpronta}, ${ipImpronta}, 'recupero', true)
    `);
    return true;
  });
}

/** Conta il tentativo per l'IP: false = troppi tentativi da qui. */
async function entroLimiteIp(ipImpronta: string, chiave = "accesso", limite = MASSIMO_PER_IP): Promise<boolean> {
  const riga = await come(identitaServizio, (tx) =>
    tx.una<{ ok: boolean }>(
      sql`select public.consuma_frequenza(${`${chiave}:${ipImpronta}`}, ${limite}, ${FINESTRA_MINUTI * 60}) as ok`,
    ),
  );
  return riga?.ok === true;
}

/** Un evento nel registro attività: con l'utente, se si sa chi è; altrimenti come sistema. */
async function evento(nome: string, dettagli: Record<string, unknown> | null, utente?: IdentitaUtente) {
  await come(utente ?? identitaServizio, (tx) =>
    tx.esegui(sql`select public.registra_evento(${nome}, ${dettagli ? JSON.stringify(dettagli) : null}::jsonb)`),
  );
}

/** Nel registro solo l'inizio dell'impronta: basta a collegare i tentativi, non a risalire all'email. */
function traccia(emailImpronta: string) {
  return { email: emailImpronta.slice(0, 12) };
}

/**
 * L'identità con cui i passi dell'accesso scrivono i loro eventi nel registro, che non guarda il
 * ruolo. «Seconda verifica attiva» è la risposta prudente: con aal1 il database non apre altro.
 */
function identitaWeb(utenteId: string, aal: "aal1" | "aal2"): IdentitaUtente {
  return { tipo: "utente", utenteId, aal, mfaAttiva: true, canale: "web" };
}

async function profilo(utenteId: string): Promise<{ nome: string; ruolo: Ruolo; attivo: boolean } | null> {
  const riga = await come(servizio("controllo del profilo all'accesso"), (tx) =>
    tx.una<{ nome: string; ruolo: string; attivo: boolean }>(
      sql`select nome, ruolo, attivo from public.profili where id = ${utenteId}`,
    ),
  );
  if (!riga || !eRuolo(riga.ruolo)) return null;
  return { nome: riga.nome, ruolo: riga.ruolo, attivo: riga.attivo };
}

function conDa(percorso: string, da: string | null | undefined): string {
  const sicura = destinazioneSicura(da, "");
  return sicura ? `${percorso}?da=${encodeURIComponent(sicura)}` : percorso;
}

/** Dopo la password: seconda verifica, attivazione obbligatoria o pagina di partenza. */
function dopoPassword(ruolo: Ruolo, serveMfa: boolean, da?: string | null): string {
  if (serveMfa) return conDa("/accesso/verifica", da);
  if (eInterno(ruolo)) return conDa("/accesso/mfa", da);
  return destinazioneSicura(da, casaDi(ruolo));
}

export async function accediConPassword(emailGrezza: string, password: string, da?: string | null): Promise<Esito> {
  const email = emailGrezza.trim().toLowerCase();
  const emailImpronta = improntaDi("email", email);
  const ipImpronta = improntaDi("ip", await ipRichiesta());

  const prenotazione = (await entroLimiteIp(ipImpronta)) ? await prenotaTentativo(emailImpronta, ipImpronta, "password") : null;
  if (!prenotazione) return { ok: false, messaggio: MESSAGGI.troppi };

  const accesso = servizioAccesso();
  const esito = await prova(prenotazione, () => accesso.accedi(email, password));
  const persona = esito.ok ? await profilo(esito.utenteId) : null;

  if (!esito.ok || !persona?.attivo) {
    // Profilo sospeso o mancante: la sessione appena aperta si chiude, con lo stesso messaggio.
    if (esito.ok) await accesso.esci();
    await evento("accesso_negato", traccia(emailImpronta));
    if (ultimoConcesso(prenotazione)) {
      await evento("blocco_accesso", { ...traccia(emailImpronta), fase: "password" });
      return { ok: false, messaggio: MESSAGGI.troppi };
    }
    return { ok: false, messaggio: MESSAGGI.credenziali };
  }

  await tentativoRiuscito(prenotazione);
  await evento("accesso", null, identitaWeb(esito.utenteId, "aal1"));
  return { ok: true, destinazione: dopoPassword(persona.ruolo, esito.serveMfa, da) };
}

export async function verificaSecondoPasso(codice: string, da?: string | null): Promise<Esito> {
  const accesso = servizioAccesso();
  const sessione = await accesso.leggiSessione();
  if (!sessione) return { ok: false, messaggio: MESSAGGI.sessione };
  // La sessione aperta da un link scrive il codice solo durante il recupero, per poi scegliere la
  // password, e finché vale il suo permesso: senza, non le serve più a niente e si chiude.
  if (!sessione.conPassword && !(await permessoDaLink(sessione, "recupero"))) {
    await segnaSessioneDaLink(sessione, "/accesso/verifica");
    await chiudiDaLink(accesso);
    return { ok: false, messaggio: MESSAGGI.link };
  }
  const persona = await profilo(sessione.utenteId);
  if (!persona?.attivo) {
    await accesso.esci();
    return { ok: false, messaggio: MESSAGGI.sessione };
  }

  const emailImpronta = improntaDi("email", sessione.email);
  const ipImpronta = improntaDi("ip", await ipRichiesta());
  const prenotazione = (await entroLimiteIp(ipImpronta)) ? await prenotaTentativo(emailImpronta, ipImpronta, "mfa") : null;
  if (!prenotazione) {
    await accesso.esci();
    return { ok: false, messaggio: MESSAGGI.troppi };
  }

  const pulito = codice.replace(/\s/g, "");
  const ok = /^\d{6}$/.test(pulito) && (await prova(prenotazione, () => accesso.verificaMfa(pulito)));
  if (!ok) {
    // Ogni codice sbagliato resta nel registro con la persona (ASVS V16.3.1): sono pochi, perché
    // al quinto il gestionale blocca, e chi li prova ha già la password giusta o il link di recupero.
    await evento("mfa_negata", { ...traccia(emailImpronta), fase: "verifica" }, identitaWeb(sessione.utenteId, "aal1"));
    if (ultimoConcesso(prenotazione)) {
      await evento("blocco_accesso", { ...traccia(emailImpronta), fase: "mfa" });
      await accesso.esci();
      return { ok: false, messaggio: MESSAGGI.troppi };
    }
    return { ok: false, messaggio: MESSAGGI.codice };
  }
  await tentativoRiuscito(prenotazione);
  await evento("mfa_verificata", null, identitaWeb(sessione.utenteId, "aal2"));
  // Dopo il codice chi è entrato con la password va dove stava andando; la sessione del recupero
  // torna a scegliere la password, qualunque cosa dica «da»: altrove non entrerebbe.
  return { ok: true, destinazione: sessione.conPassword ? destinazioneSicura(da, casaDi(persona.ruolo)) : PAGINA_RECUPERO };
}

export type EsitoInizio = { ok: true; attivazione: AttivazioneMfa } | { ok: false; motivo: "sessione" | "attiva" };

/**
 * Il primo passo dell'attivazione: il segreto nuovo da mettere nell'app. Chi ha già un'app attiva
 * non ne aggiunge un'altra da qui, nemmeno chiamando l'azione senza passare dalla pagina: con la
 * sola password si aggiungerebbe la propria e si avrebbe il codice. Se cambia telefono, la azzera
 * l'amministratore (D-025). E l'app la attiva chi è entrato con la password: dalla sessione di un
 * link dell'email basterebbe la casella di posta della persona per metterci la propria.
 */
export async function iniziaAttivazione(): Promise<EsitoInizio> {
  const accesso = servizioAccesso();
  const sessione = await accesso.leggiSessione();
  if (!sessione) return { ok: false, motivo: "sessione" };
  if (!sessione.conPassword) {
    await segnaSessioneDaLink(sessione, "/accesso/mfa");
    return { ok: false, motivo: "sessione" };
  }
  if (sessione.mfaAttiva) return { ok: false, motivo: "attiva" };
  return { ok: true, attivazione: await accesso.iniziaAttivazioneMfa() };
}

export async function confermaAttivazione(fattoreId: string, codice: string, da?: string | null): Promise<Esito> {
  const accesso = servizioAccesso();
  const sessione = await accesso.leggiSessione();
  if (!sessione) return { ok: false, messaggio: MESSAGGI.sessione };
  if (!sessione.conPassword) {
    await segnaSessioneDaLink(sessione, "/accesso/mfa");
    return { ok: false, messaggio: MESSAGGI.sessione };
  }
  // Con un'app già attiva qui non c'è niente da confermare, e il codice non si prova nemmeno: la
  // pagina dell'attivazione manda alla seconda verifica, o a casa se il codice è già stato scritto.
  if (sessione.mfaAttiva) return { ok: true, destinazione: conDa("/accesso/mfa", da) };
  const persona = await profilo(sessione.utenteId);
  if (!persona?.attivo) return { ok: false, messaggio: MESSAGGI.sessione };

  const emailImpronta = improntaDi("email", sessione.email);
  const ipImpronta = improntaDi("ip", await ipRichiesta());
  const prenotazione = await prenotaTentativo(emailImpronta, ipImpronta, "mfa");
  if (!prenotazione) {
    await accesso.esci();
    return { ok: false, messaggio: MESSAGGI.troppi };
  }
  const pulito = codice.replace(/\s/g, "");
  const ok = /^\d{6}$/.test(pulito) && (await prova(prenotazione, () => accesso.confermaAttivazioneMfa(fattoreId, pulito)));
  if (!ok) {
    await evento("mfa_negata", { ...traccia(emailImpronta), fase: "attivazione" }, identitaWeb(sessione.utenteId, "aal1"));
    // Come per il codice all'accesso: il quinto sbagliato blocca, finisce nel registro e chiude la sessione.
    if (ultimoConcesso(prenotazione)) {
      await evento("blocco_accesso", { ...traccia(emailImpronta), fase: "mfa" });
      await accesso.esci();
      return { ok: false, messaggio: MESSAGGI.troppi };
    }
    return { ok: false, messaggio: MESSAGGI.codice };
  }
  await tentativoRiuscito(prenotazione);
  await evento("mfa_attivata", null, identitaWeb(sessione.utenteId, "aal2"));
  return { ok: true, destinazione: destinazioneSicura(da, casaDi(persona.ruolo)) };
}

/**
 * Chi sta uscendo, per scriverlo nel registro. Se Supabase non risponde non lo si sa (prima del
 * codice la sessione si legge chiedendo a Supabase), e si esce lo stesso, senza l'evento: uscire
 * deve sempre riuscire (telefono perso, computer condiviso).
 */
async function chiEsce(accesso: ServizioAccesso): Promise<SessioneAccesso | null> {
  try {
    return await accesso.leggiSessione();
  } catch (errore) {
    if (errore instanceof GuastoSupabase) return null;
    throw errore;
  }
}

export async function esci(): Promise<void> {
  const accesso = servizioAccesso();
  const sessione = await chiEsce(accesso);
  if (sessione) await evento("uscita", null, identitaWeb(sessione.utenteId, sessione.aal));
  await accesso.esci();
}

export async function esciOvunque(): Promise<void> {
  const accesso = servizioAccesso();
  const sessione = await chiEsce(accesso);
  if (sessione) await evento("uscita_ovunque", null, identitaWeb(sessione.utenteId, sessione.aal));
  await accesso.esciOvunque();
}

/** Chiede il link per una password nuova. La risposta è la stessa che l'email esista o no. */
export async function chiediRecupero(emailGrezza: string): Promise<{ messaggio: string; linkDimostrativo?: string }> {
  const email = emailGrezza.trim().toLowerCase();
  const emailImpronta = improntaDi("email", email);
  const ipImpronta = improntaDi("ip", await ipRichiesta());
  const messaggio = "Se l'indirizzo ha un accesso, arriverà un'email con il link per scegliere una password nuova.";

  if (!(await entroLimiteIp(ipImpronta, "recupero", 10)) || !(await prenotaRecupero(emailImpronta, ipImpronta))) {
    return { messaggio };
  }
  const { link } = await servizioAccesso().recuperaPassword(email);
  return link ? { messaggio, linkDimostrativo: link } : { messaggio };
}

/** Eventi «permesso_negato» dei passi dell'accesso: al massimo uno ogni 10 minuti per persona e per motivo. */
const RIFIUTO_OGNI_SECONDI = 600;

/**
 * Il link dell'email (invito o recupero) apre una sessione e, solo per quella, dà il permesso di
 * scegliere la password senza scrivere quella attuale (permesso-password.ts). Il recupero è per
 * chi ha un profilo attivo, l'invito per chi non ne ha ancora uno: agli altri la sessione appena
 * aperta si chiude, con la stessa risposta di un link scaduto. L'apertura resta nel registro come
 * ogni accesso, con il tipo di link: chi ha la casella di posta di una persona entra così senza
 * conoscerne la password.
 */
export async function apriDaLink(token: string, tipo: TipoLink): Promise<boolean> {
  if (!token || token.length > 2000) return false;
  const accesso = servizioAccesso();
  const aperta = await accesso.confermaLink(token, tipo);
  if (!aperta) return false;
  const identita = identitaWeb(aperta.utenteId, "aal1");
  const persona = await profilo(aperta.utenteId);
  if (tipo === "recupero" ? !persona?.attivo : persona !== null) {
    await accesso.esci();
    await evento("accesso_negato", { metodo: tipo }, identita);
    return false;
  }
  // Prima la riga nel registro, poi il permesso: se il registro non risponde, niente permesso.
  await evento("accesso", { metodo: tipo }, identita);
  const durata = DURATA_PERMESSO_SECONDI[tipo];
  const valore = await valorePermessoPassword(segreto(), { tipo, ...aperta }, adesso() + durata);
  (await cookies()).set(COOKIE_PERMESSO_PASSWORD, valore, { ...OPZIONI_COOKIE, maxAge: durata });
  return true;
}

/**
 * La sessione è quella aperta da un link di questo tipo, e il suo permesso vale ancora? Lo chiedono
 * le due azioni che scelgono la password senza quella attuale, e le loro pagine per non mostrare un
 * modulo che non servirebbe.
 */
export async function permessoDaLink(sessione: SessioneAccesso, tipo: TipoLink): Promise<boolean> {
  // Il permesso nasce con la sessione che il link apre: una sessione nata dalla password non ne ha.
  if (sessione.conPassword) return false;
  const valore = (await cookies()).get(COOKIE_PERMESSO_PASSWORD)?.value;
  return permessoPasswordValido(segreto(), { tipo, utenteId: sessione.utenteId, sessioneId: sessione.sessioneId }, valore);
}

/**
 * Chi sta recuperando la password: la sessione aperta dal link di recupero, finché vale il suo
 * permesso. Serve alla pagina della seconda verifica, che durante il recupero chiede il codice a chi
 * ha l'app prima di fargli scegliere la password: quella sessione nel gestionale non entra
 * (utenteCorrente la rifiuta), ma il codice lo deve poter scrivere.
 */
export async function sessioneDiRecupero(): Promise<SessioneAccesso | null> {
  const sessione = await servizioAccesso().leggiSessione();
  return sessione && (await permessoDaLink(sessione, "recupero")) ? sessione : null;
}

/** Il permesso si usa una volta: scelta la password, il cookie si toglie. */
async function togliPermesso(): Promise<void> {
  (await cookies()).set(COOKIE_PERMESSO_PASSWORD, "", { ...OPZIONI_COOKIE, maxAge: 0 });
}

/**
 * La sessione nata da un link che non ha più il suo permesso nel gestionale non serve a niente, e
 * per Supabase resta una sessione da cui la password si cambia senza quella attuale: si chiude qui,
 * dove i cookie si possono togliere.
 */
async function chiudiDaLink(accesso: ServizioAccesso): Promise<void> {
  await togliPermesso();
  await accesso.esci();
}

type MotivoRifiuto = "senza il permesso del link" | "profilo già esistente" | "sessione nata da un link";

/**
 * Una riga «permesso_negato» per un passo dell'accesso rifiutato (ASVS V16.3.2), con la pagina e il
 * motivo: al massimo una ogni 10 minuti per persona e per chiave, perché il registro non si
 * cancella. Se il registro non risponde il rifiuto vale lo stesso.
 */
async function segnaRifiuto(sessione: SessioneAccesso, chiave: string, percorso: string | null, motivo: MotivoRifiuto): Promise<void> {
  try {
    const entro = await come(identitaServizio, (tx) =>
      tx.una<{ ok: boolean }>(
        sql`select public.consuma_frequenza(${`registro:${chiave}:${sessione.utenteId}`}, 1, ${RIFIUTO_OGNI_SECONDI}) as ok`,
      ),
    );
    if (entro?.ok) await evento("permesso_negato", { percorso, motivo }, identitaWeb(sessione.utenteId, sessione.aal));
  } catch (errore) {
    console.error("[accesso] rifiuto non scritto nel registro:", errore instanceof Error ? errore.name : typeof errore);
  }
}

/**
 * Una sessione nata da un link dell'email che chiede una pagina o un passo di chi è entrato con la
 * password: resta nel registro. Di solito è una persona che ha lasciato a metà la scelta della
 * password; può essere chi prova a entrare con un link al posto della password, anche con un link
 * magico chiesto a Supabase direttamente, che dalla pagina del link non passa e altrimenti non
 * lascerebbe traccia. La chiama anche richiediUtente (src/server/contesto.ts).
 */
export async function segnaSessioneDaLink(sessione: SessioneAccesso, percorso: string | null): Promise<void> {
  await segnaRifiuto(sessione, "sessione_da_link", percorso, "sessione nata da un link");
}

/**
 * Una sessione che chiede di scegliere la password senza averne il permesso: non viene dal link
 * giusto, o il permesso è scaduto, o la persona ha già un profilo. Niente cambio, e una riga nel
 * registro. Di solito è una persona che ci ha messo troppo; può essere chi ha in mano una sessione
 * non sua.
 */
async function rifiutaPassword(
  sessione: SessioneAccesso,
  pagina: string,
  motivo: "senza il permesso del link" | "profilo già esistente",
  messaggio: string,
): Promise<Esito> {
  await segnaRifiuto(sessione, "password_senza_link", pagina, motivo);
  return { ok: false, messaggio };
}

/**
 * Password nuova dopo il link di recupero. Vale solo nella sessione aperta dal link, per un quarto
 * d'ora (chi è già dentro la cambia da Sicurezza, con quella attuale: cambiaPasswordDaDentro). Poi si
 * esce da tutti i dispositivi, anche da questo, e si rientra con la password nuova: la sessione del
 * link serve a scegliere la password, non a lavorare.
 */
export async function scegliPassword(password: string): Promise<Esito> {
  const accesso = servizioAccesso();
  const sessione = await accesso.leggiSessione();
  if (!sessione) return { ok: false, messaggio: MESSAGGI.sessione };
  if (!(await permessoDaLink(sessione, "recupero"))) {
    // Chi è entrato con la password resta dentro; la sessione di un link senza più permesso si chiude.
    if (!sessione.conPassword) await chiudiDaLink(accesso);
    return rifiutaPassword(sessione, PAGINA_RECUPERO, "senza il permesso del link", MESSAGGI.link);
  }
  // Senza un profilo attivo non c'è una password da recuperare: chi è sospeso, o non ha ancora
  // accettato l'invito, da qui non la sceglie.
  const persona = await profilo(sessione.utenteId);
  if (!persona?.attivo) {
    await chiudiDaLink(accesso);
    return { ok: false, messaggio: MESSAGGI.sessione };
  }
  // La password non può contenere il nome della persona.
  const errore = controllaPassword(password, { email: sessione.email, nome: persona.nome });
  if (errore) return { ok: false, messaggio: errore };
  // Con l'app di autenticazione attiva la password si cambia solo dopo il codice (come in Supabase):
  // il link dell'email da solo non basta a scavalcare la seconda verifica. Il codice non cambia la
  // sessione, quindi al ritorno il permesso vale ancora.
  if (sessione.mfaAttiva && sessione.aal !== "aal2") {
    return { ok: true, destinazione: conDa("/accesso/verifica", PAGINA_RECUPERO) };
  }
  if (!(await accesso.cambiaPassword(password))) return { ok: false, messaggio: MESSAGGI.password };
  await togliPermesso();
  await evento("password_cambiata", null, identitaWeb(sessione.utenteId, sessione.aal));
  await accesso.esciOvunque();
  return { ok: true, destinazione: "/accesso?esito=password-cambiata" };
}

/**
 * Cambio della password da Sicurezza, per chi è già dentro (ASVS 2.1.5-2.1.6): serve la password
 * attuale, i tentativi sbagliati contano per il blocco come all'accesso, le altre sessioni si
 * chiudono e questa resta aperta.
 */
export async function cambiaPasswordDaDentro(attuale: string, nuova: string): Promise<Esito> {
  const accesso = servizioAccesso();
  const sessione = await accesso.leggiSessione();
  if (!sessione) return { ok: false, messaggio: MESSAGGI.sessione };
  // «Da dentro» è di chi è entrato con la password: la sessione di un link la sceglie con il suo permesso.
  if (!sessione.conPassword) {
    await segnaSessioneDaLink(sessione, "/sicurezza");
    return { ok: false, messaggio: MESSAGGI.sessione };
  }
  if (sessione.mfaAttiva && sessione.aal !== "aal2") return { ok: false, messaggio: MESSAGGI.sessione };
  const emailImpronta = improntaDi("email", sessione.email);
  const ipImpronta = improntaDi("ip", await ipRichiesta());
  const prenotazione = (await entroLimiteIp(ipImpronta)) ? await prenotaTentativo(emailImpronta, ipImpronta, "password") : null;
  if (!prenotazione) return { ok: false, messaggio: MESSAGGI.troppi };
  const identita = identitaWeb(sessione.utenteId, sessione.aal);
  if (!(await prova(prenotazione, () => accesso.verificaPassword(sessione.email, attuale)))) {
    await evento("accesso_negato", { ...traccia(emailImpronta), motivo: "password attuale" }, identita);
    if (ultimoConcesso(prenotazione)) {
      await evento("blocco_accesso", { ...traccia(emailImpronta), fase: "password" }, identita);
      return { ok: false, messaggio: MESSAGGI.troppi };
    }
    return { ok: false, messaggio: "La password attuale non è corretta." };
  }
  await tentativoRiuscito(prenotazione);
  if (nuova === attuale) return { ok: false, messaggio: "La password nuova deve essere diversa da quella attuale." };
  const persona = await profilo(sessione.utenteId);
  const errore = controllaPassword(nuova, { email: sessione.email, nome: persona?.nome });
  if (errore) return { ok: false, messaggio: errore };
  // La password attuale va anche a Supabase, che la ricontrolla se il progetto lo chiede.
  if (!(await accesso.cambiaPassword(nuova, attuale))) return { ok: false, messaggio: MESSAGGI.password };
  await accesso.esciAltrove();
  await evento("password_cambiata", null, identita);
  return { ok: true, destinazione: "/sicurezza?esito=password" };
}

/**
 * L'amministratore azzera la seconda verifica di una persona (telefono perso o cambiato): via
 * l'app di autenticazione, sessioni chiuse; al prossimo accesso la riattiva. Chi chiama deve
 * aver già controllato che sia l'amministratore (richiediAdmin): qui si ricontrolla nel database.
 */
export async function azzeraSecondaVerifica(amministratore: IdentitaUtente, utenteId: string): Promise<void> {
  const ammesso = await come(amministratore, (tx) =>
    tx.una<{ ok: boolean }>(sql`
      select (select public.e_admin()) and exists (select 1 from public.profili where id = ${utenteId}) as ok
    `),
  );
  if (ammesso?.ok !== true) throw new Error("Operazione non permessa.");
  await servizioAccesso().azzeraMfa(utenteId);
  await evento("mfa_azzerata", { utente: utenteId }, amministratore);
}

/**
 * Accetta l'invito: la persona ha aperto il link e sceglie la password. Il profilo nasce qui,
 * con ruolo, lingua e scheda in rubrica scritti dall'amministratore nell'invito. Vale solo nella
 * sessione aperta dal link dell'invito, finché dura il suo permesso, e solo per chi non ha ancora
 * un profilo. Poi si esce e si entra con email e password, come ogni altra volta.
 */
export async function accettaInvito(password: string): Promise<Esito> {
  const accesso = servizioAccesso();
  const sessione = await accesso.leggiSessione();
  if (!sessione) return { ok: false, messaggio: MESSAGGI.invito };
  if (!(await permessoDaLink(sessione, "invito"))) {
    if (!sessione.conPassword) await chiudiDaLink(accesso);
    return rifiutaPassword(sessione, PAGINA_INVITO, "senza il permesso del link", MESSAGGI.invito);
  }

  const identitaInviti = servizio("accettazione dell'invito");
  const invito = await come(identitaInviti, (tx) =>
    tx.una<{ id: string; nome: string }>(sql`
      select id, nome from public.inviti
      where email = ${sessione.email.toLowerCase()} and accettato_il is null and revocato_il is null and scade_il > now()
      order by creato_il desc limit 1
    `),
  );
  // Chi ha già un profilo da qui non cambia la password, nemmeno con un invito in attesa: la cambia
  // da Sicurezza, con quella attuale, o con il link di recupero, che chiede il codice a chi ha l'app.
  if (await profilo(sessione.utenteId)) {
    await chiudiDaLink(accesso);
    return rifiutaPassword(sessione, PAGINA_INVITO, "profilo già esistente", MESSAGGI.invito);
  }
  if (!invito) {
    await chiudiDaLink(accesso);
    return { ok: false, messaggio: MESSAGGI.invito };
  }
  // Il nome è quello scritto dall'amministratore nell'invito.
  const errore = controllaPassword(password, { email: sessione.email, nome: invito.nome });
  if (errore) return { ok: false, messaggio: errore };
  if (!(await accesso.cambiaPassword(password))) return { ok: false, messaggio: MESSAGGI.password };

  await come(identitaInviti, async (tx) => {
    await tx.esegui(sql`
      insert into public.profili (id, nome, email, ruolo, lingua, contatto_id, invitato_da)
      select ${sessione.utenteId}, i.nome, i.email, i.ruolo, i.lingua, i.contatto_id, i.invitato_da
      from public.inviti i where i.id = ${invito.id}
      on conflict (id) do nothing
    `);
    await tx.esegui(sql`
      update public.inviti set accettato_il = now(), utente_id = ${sessione.utenteId} where id = ${invito.id}
    `);
  });
  // Il permesso si toglie solo adesso: se la scrittura qui sopra non riesce, la persona riprova.
  await togliPermesso();
  await evento("invito_accettato", null, identitaWeb(sessione.utenteId, "aal1"));
  await evento("password_cambiata", null, identitaWeb(sessione.utenteId, "aal1"));
  await accesso.esciOvunque();
  return { ok: true, destinazione: "/accesso?esito=invito-accettato" };
}
