// I passi dell'accesso, uguali in produzione e in modalità dimostrativa: password, seconda
// verifica, attivazione dell'app di autenticazione, inviti, recupero della password, uscita.
//
// Difese:
// - messaggio unico per email sbagliata, password sbagliata, profilo sospeso o inesistente;
// - blocco dopo 5 tentativi falliti in 15 minuti per la stessa email (password e codice
//   separati), più un limite per indirizzo IP su tutti i tentativi;
// - email e IP non si salvano: solo impronte HMAC con il segreto del server;
// - ogni accesso, rifiuto, blocco e uscita finisce nel registro attività.
import "server-only";
import { createHmac } from "node:crypto";
import { headers } from "next/headers";
import { segreto } from "../ambiente";
import { come, servizio, sql, type IdentitaUtente } from "../db";
import { casaDi, destinazioneSicura, eInterno, eRuolo, type Ruolo } from "../ruoli";
import { servizioAccesso } from "./index";
import type { AttivazioneMfa } from "./tipi";

export const MESSAGGI = {
  credenziali: "Email o password non corretti.",
  troppi: "Troppi tentativi. Riprova tra 15 minuti.",
  codice: "Codice non valido. Controlla l'ora del telefono e riprova.",
  sessione: "La sessione è scaduta: rifai l'accesso.",
  invito: "Il link dell'invito non è valido o è scaduto. Chiedi un nuovo invito.",
  link: "Il link non è valido o è scaduto. Chiedine uno nuovo.",
  password: "Non è stato possibile cambiare la password. Riprova.",
} as const;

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

/** Quanti tentativi falliti dopo l'ultimo riuscito, negli ultimi 15 minuti. */
async function falliti(emailImpronta: string, fase: Fase): Promise<number> {
  const riga = await come(identitaServizio, (tx) =>
    tx.una<{ falliti: number }>(sql`
      select count(*)::integer as falliti from public.tentativi_accesso t
      where t.email_impronta = ${emailImpronta} and t.fase = ${fase} and not t.riuscito
        and t.quando > now() - make_interval(mins => ${FINESTRA_MINUTI})
        and t.quando > coalesce((
          select max(r.quando) from public.tentativi_accesso r
          where r.email_impronta = ${emailImpronta} and r.fase = ${fase} and r.riuscito
        ), '-infinity'::timestamptz)
    `),
  );
  return riga?.falliti ?? 0;
}

async function registraTentativo(emailImpronta: string, ipImpronta: string, fase: Fase, riuscito: boolean) {
  await come(identitaServizio, (tx) =>
    tx.esegui(sql`
      insert into public.tentativi_accesso (email_impronta, ip_impronta, fase, riuscito)
      values (${emailImpronta}, ${ipImpronta}, ${fase}, ${riuscito})
    `),
  );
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

function identitaWeb(utenteId: string, aal: "aal1" | "aal2"): IdentitaUtente {
  return { tipo: "utente", utenteId, aal, canale: "web" };
}

async function profilo(utenteId: string): Promise<{ ruolo: Ruolo; attivo: boolean } | null> {
  const riga = await come(servizio("controllo del profilo all'accesso"), (tx) =>
    tx.una<{ ruolo: string; attivo: boolean }>(sql`select ruolo, attivo from public.profili where id = ${utenteId}`),
  );
  if (!riga || !eRuolo(riga.ruolo)) return null;
  return { ruolo: riga.ruolo, attivo: riga.attivo };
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

  if (!(await entroLimiteIp(ipImpronta)) || (await falliti(emailImpronta, "password")) >= MASSIMO_FALLITI) {
    return { ok: false, messaggio: MESSAGGI.troppi };
  }

  const accesso = servizioAccesso();
  const esito = await accesso.accedi(email, password);
  const persona = esito.ok ? await profilo(esito.utenteId) : null;

  if (!esito.ok || !persona?.attivo) {
    // Profilo sospeso o mancante: la sessione appena aperta si chiude, con lo stesso messaggio.
    if (esito.ok) await accesso.esci();
    await registraTentativo(emailImpronta, ipImpronta, "password", false);
    await evento("accesso_negato", traccia(emailImpronta));
    if ((await falliti(emailImpronta, "password")) >= MASSIMO_FALLITI) {
      await evento("blocco_accesso", { ...traccia(emailImpronta), fase: "password" });
      return { ok: false, messaggio: MESSAGGI.troppi };
    }
    return { ok: false, messaggio: MESSAGGI.credenziali };
  }

  await registraTentativo(emailImpronta, ipImpronta, "password", true);
  await evento("accesso", null, identitaWeb(esito.utenteId, "aal1"));
  return { ok: true, destinazione: dopoPassword(persona.ruolo, esito.serveMfa, da) };
}

export async function verificaSecondoPasso(codice: string, da?: string | null): Promise<Esito> {
  const accesso = servizioAccesso();
  const sessione = await accesso.leggiSessione();
  if (!sessione) return { ok: false, messaggio: MESSAGGI.sessione };
  const persona = await profilo(sessione.utenteId);
  if (!persona?.attivo) {
    await accesso.esci();
    return { ok: false, messaggio: MESSAGGI.sessione };
  }

  const emailImpronta = improntaDi("email", sessione.email);
  const ipImpronta = improntaDi("ip", await ipRichiesta());
  if (!(await entroLimiteIp(ipImpronta)) || (await falliti(emailImpronta, "mfa")) >= MASSIMO_FALLITI) {
    await accesso.esci();
    return { ok: false, messaggio: MESSAGGI.troppi };
  }

  const pulito = codice.replace(/\s/g, "");
  const ok = /^\d{6}$/.test(pulito) && (await accesso.verificaMfa(pulito));
  await registraTentativo(emailImpronta, ipImpronta, "mfa", ok);
  if (!ok) {
    if ((await falliti(emailImpronta, "mfa")) >= MASSIMO_FALLITI) {
      await evento("blocco_accesso", { ...traccia(emailImpronta), fase: "mfa" });
      await accesso.esci();
      return { ok: false, messaggio: MESSAGGI.troppi };
    }
    return { ok: false, messaggio: MESSAGGI.codice };
  }
  await evento("mfa_verificata", null, identitaWeb(sessione.utenteId, "aal2"));
  return { ok: true, destinazione: destinazioneSicura(da, casaDi(persona.ruolo)) };
}

export async function iniziaAttivazione(): Promise<AttivazioneMfa | null> {
  const accesso = servizioAccesso();
  const sessione = await accesso.leggiSessione();
  if (!sessione) return null;
  return accesso.iniziaAttivazioneMfa();
}

export async function confermaAttivazione(fattoreId: string, codice: string, da?: string | null): Promise<Esito> {
  const accesso = servizioAccesso();
  const sessione = await accesso.leggiSessione();
  if (!sessione) return { ok: false, messaggio: MESSAGGI.sessione };
  const persona = await profilo(sessione.utenteId);
  if (!persona?.attivo) return { ok: false, messaggio: MESSAGGI.sessione };

  const emailImpronta = improntaDi("email", sessione.email);
  const ipImpronta = improntaDi("ip", await ipRichiesta());
  if ((await falliti(emailImpronta, "mfa")) >= MASSIMO_FALLITI) {
    await accesso.esci();
    return { ok: false, messaggio: MESSAGGI.troppi };
  }
  const pulito = codice.replace(/\s/g, "");
  const ok = /^\d{6}$/.test(pulito) && (await accesso.confermaAttivazioneMfa(fattoreId, pulito));
  await registraTentativo(emailImpronta, ipImpronta, "mfa", ok);
  if (!ok) return { ok: false, messaggio: MESSAGGI.codice };
  await evento("mfa_attivata", null, identitaWeb(sessione.utenteId, "aal2"));
  return { ok: true, destinazione: destinazioneSicura(da, casaDi(persona.ruolo)) };
}

export async function esci(): Promise<void> {
  const accesso = servizioAccesso();
  const sessione = await accesso.leggiSessione();
  if (sessione) await evento("uscita", null, identitaWeb(sessione.utenteId, sessione.aal));
  await accesso.esci();
}

export async function esciOvunque(): Promise<void> {
  const accesso = servizioAccesso();
  const sessione = await accesso.leggiSessione();
  if (sessione) await evento("uscita_ovunque", null, identitaWeb(sessione.utenteId, sessione.aal));
  await accesso.esciOvunque();
}

/** Chiede il link per una password nuova. La risposta è la stessa che l'email esista o no. */
export async function chiediRecupero(emailGrezza: string): Promise<{ messaggio: string; linkDimostrativo?: string }> {
  const email = emailGrezza.trim().toLowerCase();
  const emailImpronta = improntaDi("email", email);
  const ipImpronta = improntaDi("ip", await ipRichiesta());
  const messaggio = "Se l'indirizzo ha un accesso, arriverà un'email con il link per scegliere una password nuova.";

  const giaChiesti = await come(identitaServizio, (tx) =>
    tx.una<{ quanti: number }>(sql`
      select count(*)::integer as quanti from public.tentativi_accesso
      where email_impronta = ${emailImpronta} and fase = 'recupero'
        and quando > now() - make_interval(mins => ${FINESTRA_MINUTI})
    `),
  );
  if (!(await entroLimiteIp(ipImpronta, "recupero", 10)) || (giaChiesti?.quanti ?? 0) >= MASSIMO_RECUPERI) {
    return { messaggio };
  }
  await registraTentativo(emailImpronta, ipImpronta, "recupero", true);
  const { link } = await servizioAccesso().recuperaPassword(email);
  return link ? { messaggio, linkDimostrativo: link } : { messaggio };
}

/** Il link dell'email (invito o recupero) apre una sessione. */
export async function apriDaLink(token: string, tipo: "invito" | "recupero"): Promise<boolean> {
  if (!token || token.length > 2000) return false;
  return servizioAccesso().confermaLink(token, tipo);
}

/**
 * Regole della password: almeno 12 caratteri, non tutta uguale, non l'email. Niente obblighi
 * di simboli (ASVS 2.1.9): conta la lunghezza.
 */
export function controllaPassword(password: string, email: string): string | null {
  if (password.length < 12) return "La password deve avere almeno 12 caratteri.";
  if (password.length > 128) return "La password può avere al massimo 128 caratteri.";
  if (/^(.)\1+$/.test(password)) return "La password non può essere un solo carattere ripetuto.";
  const locale = email.split("@")[0]?.toLowerCase() ?? "";
  if (locale.length >= 4 && password.toLowerCase().includes(locale)) return "La password non può contenere la tua email.";
  return null;
}

/** Password nuova dopo il link di recupero (o dalle impostazioni): chiude le altre sessioni. */
export async function scegliPassword(password: string): Promise<Esito> {
  const accesso = servizioAccesso();
  const sessione = await accesso.leggiSessione();
  if (!sessione) return { ok: false, messaggio: MESSAGGI.sessione };
  const errore = controllaPassword(password, sessione.email);
  if (errore) return { ok: false, messaggio: errore };
  // Con l'app di autenticazione attiva la password si cambia solo dopo il codice (come in Supabase):
  // il link dell'email da solo non basta a scavalcare la seconda verifica.
  if (sessione.mfaAttiva && sessione.aal !== "aal2") {
    return { ok: true, destinazione: conDa("/accesso/verifica", "/accesso/nuova-password/scegli") };
  }
  if (!(await accesso.cambiaPassword(password))) return { ok: false, messaggio: MESSAGGI.password };
  await accesso.esciAltrove();
  await evento("password_cambiata", null, identitaWeb(sessione.utenteId, sessione.aal));
  const persona = await profilo(sessione.utenteId);
  if (!persona?.attivo) {
    await accesso.esci();
    return { ok: false, messaggio: MESSAGGI.sessione };
  }
  return { ok: true, destinazione: dopoPassword(persona.ruolo, sessione.mfaAttiva && sessione.aal !== "aal2", null) };
}

/**
 * Cambio della password da Sicurezza, per chi è già dentro (ASVS 2.1.5-2.1.6): serve la password
 * attuale, i tentativi sbagliati contano per il blocco come all'accesso, le altre sessioni si
 * chiudono e questa resta aperta.
 */
export async function cambiaPasswordDaDentro(attuale: string, nuova: string): Promise<Esito> {
  const accesso = servizioAccesso();
  const sessione = await accesso.leggiSessione();
  if (!sessione || (sessione.mfaAttiva && sessione.aal !== "aal2")) return { ok: false, messaggio: MESSAGGI.sessione };
  const emailImpronta = improntaDi("email", sessione.email);
  const ipImpronta = improntaDi("ip", await ipRichiesta());
  if (!(await entroLimiteIp(ipImpronta)) || (await falliti(emailImpronta, "password")) >= MASSIMO_FALLITI) {
    return { ok: false, messaggio: MESSAGGI.troppi };
  }
  const identita = identitaWeb(sessione.utenteId, sessione.aal);
  if (!(await accesso.verificaPassword(sessione.email, attuale))) {
    await registraTentativo(emailImpronta, ipImpronta, "password", false);
    await evento("accesso_negato", { ...traccia(emailImpronta), motivo: "password attuale" }, identita);
    if ((await falliti(emailImpronta, "password")) >= MASSIMO_FALLITI) {
      await evento("blocco_accesso", { ...traccia(emailImpronta), fase: "password" }, identita);
      return { ok: false, messaggio: MESSAGGI.troppi };
    }
    return { ok: false, messaggio: "La password attuale non è corretta." };
  }
  await registraTentativo(emailImpronta, ipImpronta, "password", true);
  if (nuova === attuale) return { ok: false, messaggio: "La password nuova deve essere diversa da quella attuale." };
  const errore = controllaPassword(nuova, sessione.email);
  if (errore) return { ok: false, messaggio: errore };
  if (!(await accesso.cambiaPassword(nuova))) return { ok: false, messaggio: MESSAGGI.password };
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
 * con ruolo, lingua e scheda in rubrica scritti dall'amministratore nell'invito.
 */
export async function accettaInvito(password: string): Promise<Esito> {
  const accesso = servizioAccesso();
  const sessione = await accesso.leggiSessione();
  if (!sessione) return { ok: false, messaggio: MESSAGGI.invito };
  const errore = controllaPassword(password, sessione.email);
  if (errore) return { ok: false, messaggio: errore };

  const identitaInviti = servizio("accettazione dell'invito");
  const invito = await come(identitaInviti, (tx) =>
    tx.una<{ id: string; ruolo: string }>(sql`
      select id, ruolo from public.inviti
      where email = ${sessione.email.toLowerCase()} and accettato_il is null and revocato_il is null and scade_il > now()
      order by creato_il desc limit 1
    `),
  );
  const esistente = await profilo(sessione.utenteId);
  if (!invito && !esistente) {
    await accesso.esci();
    return { ok: false, messaggio: MESSAGGI.invito };
  }
  if (!(await accesso.cambiaPassword(password))) return { ok: false, messaggio: MESSAGGI.password };

  if (invito) {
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
    await evento("invito_accettato", null, identitaWeb(sessione.utenteId, "aal1"));
  }
  await evento("password_cambiata", null, identitaWeb(sessione.utenteId, "aal1"));

  const persona = await profilo(sessione.utenteId);
  if (!persona?.attivo) {
    await accesso.esci();
    return { ok: false, messaggio: MESSAGGI.invito };
  }
  return { ok: true, destinazione: dopoPassword(persona.ruolo, sessione.mfaAttiva, null) };
}
