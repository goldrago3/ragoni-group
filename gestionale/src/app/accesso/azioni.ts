"use server";
// Le azioni delle pagine di accesso. Tutta la logica (limiti, blocchi, registro) è in
// src/server/auth/accesso.ts: qui si leggono i campi, si chiama il passo giusto e si va avanti.
import { redirect, unstable_rethrow } from "next/navigation";
import { z } from "zod";
import { modalitaDemo } from "@/server/ambiente";
import {
  accediConPassword,
  accettaInvito,
  apriDaLink,
  chiediRecupero,
  confermaAttivazione,
  iniziaAttivazione,
  MESSAGGI,
  scegliPassword,
  verificaSecondoPasso,
} from "@/server/auth/accesso";
import { codiceDimostrativo } from "@/server/auth/demo";
import { PASSWORD_DEMO, UTENTI_DEMO, type ChiaveDemo } from "@/server/demo/utenti";
import type { StatoAttivazione, StatoModulo, StatoRecupero } from "./tipi";

const testo = (dati: FormData, nome: string, massimo = 300) => String(dati.get(nome) ?? "").slice(0, massimo);

export async function accedi(_prima: StatoModulo, dati: FormData): Promise<StatoModulo> {
  const email = testo(dati, "email", 254).trim();
  const password = testo(dati, "password", 200);
  if (!z.email().safeParse(email).success || !password) {
    return { messaggio: MESSAGGI.credenziali, email };
  }
  const esito = await accediConPassword(email, password, testo(dati, "da"));
  if (!esito.ok) return { messaggio: esito.messaggio, email };
  redirect(esito.destinazione);
}

/** Solo in modalità dimostrativa: entra come una delle persone di prova, con un clic. */
export async function accediDimostrativo(dati: FormData): Promise<void> {
  if (!modalitaDemo()) redirect("/accesso");
  const chiave = testo(dati, "persona", 40);
  if (!Object.hasOwn(UTENTI_DEMO, chiave)) redirect("/accesso");
  const persona = UTENTI_DEMO[chiave as ChiaveDemo];
  const esito = await accediConPassword(persona.email, PASSWORD_DEMO, testo(dati, "da"));
  redirect(esito.ok ? esito.destinazione : "/accesso");
}

export async function verifica(_prima: StatoModulo, dati: FormData): Promise<StatoModulo> {
  const esito = await verificaSecondoPasso(testo(dati, "codice", 20), testo(dati, "da"));
  if (!esito.ok) {
    if (esito.messaggio === MESSAGGI.sessione || esito.messaggio === MESSAGGI.troppi) {
      redirect(`/accesso?errore=${esito.messaggio === MESSAGGI.troppi ? "troppi" : "sessione"}`);
    }
    // Il recupero della password con il permesso scaduto: si riparte da un link nuovo.
    if (esito.messaggio === MESSAGGI.link) redirect("/accesso/nuova-password?errore=link");
    return { messaggio: esito.messaggio };
  }
  redirect(esito.destinazione);
}

/** In dimostrazione, il codice di adesso per l'attivazione in corso (in produzione: mai). */
async function codiceDemo(): Promise<string | undefined> {
  return modalitaDemo() ? ((await codiceDimostrativo()) ?? undefined) : undefined;
}

/**
 * Attivazione dell'app di autenticazione, un'azione sola in due passi: «inizia» crea il segreto
 * nuovo, poi il codice lo conferma. Il segreto si crea solo col pulsante, mai aprendo la pagina.
 */
export async function passoMfa(prima: StatoAttivazione, dati: FormData): Promise<StatoAttivazione> {
  if (testo(dati, "passo", 20) === "inizia" || prima.fase !== "codice") {
    try {
      const inizio = await iniziaAttivazione();
      if (!inizio.ok) {
        // Con un'app già attiva decide la pagina: alla seconda verifica, o a casa se il codice c'è già.
        const da = testo(dati, "da");
        redirect(inizio.motivo === "attiva" ? `/accesso/mfa${da ? `?da=${encodeURIComponent(da)}` : ""}` : "/accesso?errore=sessione");
      }
      return { fase: "codice", attivazione: inizio.attivazione, codiceDimostrativo: await codiceDemo() };
    } catch (errore) {
      // redirect() funziona lanciando un errore: va lasciato passare.
      unstable_rethrow(errore);
      return { fase: "inizio", messaggio: "Non è stato possibile avviare l'attivazione. Riprova." };
    }
  }
  const esito = await confermaAttivazione(prima.attivazione.fattoreId, testo(dati, "codice", 20), testo(dati, "da"));
  if (!esito.ok) {
    if (esito.messaggio === MESSAGGI.sessione || esito.messaggio === MESSAGGI.troppi) {
      redirect(`/accesso?errore=${esito.messaggio === MESSAGGI.troppi ? "troppi" : "sessione"}`);
    }
    return { ...prima, messaggio: esito.messaggio, codiceDimostrativo: await codiceDemo() };
  }
  redirect(esito.destinazione);
}

/**
 * Il link dell'email si «consuma» solo con questo pulsante: i programmi di posta che aprono i
 * link per controllarli (GET) non devono bruciare l'invito.
 */
export async function apriInvito(dati: FormData): Promise<void> {
  const ok = await apriDaLink(testo(dati, "token_hash", 2000), "invito");
  redirect(ok ? "/accesso/invito/password" : "/accesso/invito?errore=link");
}

export async function sceltaPasswordInvito(_prima: StatoModulo, dati: FormData): Promise<StatoModulo> {
  const password = testo(dati, "password", 200);
  if (password !== testo(dati, "conferma", 200)) return { messaggio: "Le due password non coincidono." };
  const esito = await accettaInvito(password);
  if (!esito.ok) {
    // Invito non più valido, o sessione che non viene dal suo link: il modulo non serve più.
    if (esito.messaggio === MESSAGGI.invito) redirect("/accesso/invito?errore=link");
    return { messaggio: esito.messaggio };
  }
  redirect(esito.destinazione);
}

export async function chiediLinkRecupero(_prima: StatoRecupero, dati: FormData): Promise<StatoRecupero> {
  const email = testo(dati, "email", 254).trim();
  if (!z.email().safeParse(email).success) return { messaggio: "Scrivi l'email con cui entri nel gestionale.", inviato: false };
  const esito = await chiediRecupero(email);
  return { messaggio: esito.messaggio, inviato: true, linkDimostrativo: modalitaDemo() ? esito.linkDimostrativo : undefined };
}

export async function apriRecupero(dati: FormData): Promise<void> {
  const ok = await apriDaLink(testo(dati, "token_hash", 2000), "recupero");
  redirect(ok ? "/accesso/nuova-password/scegli" : "/accesso/nuova-password?errore=link");
}

export async function sceltaPasswordNuova(_prima: StatoModulo, dati: FormData): Promise<StatoModulo> {
  const password = testo(dati, "password", 200);
  if (password !== testo(dati, "conferma", 200)) return { messaggio: "Le due password non coincidono." };
  const esito = await scegliPassword(password);
  if (!esito.ok) {
    // Senza il permesso del link (scaduto, o sessione nata altrove) si riparte da un link nuovo;
    // senza sessione, dall'accesso.
    if (esito.messaggio === MESSAGGI.link) redirect("/accesso/nuova-password?errore=link");
    if (esito.messaggio === MESSAGGI.sessione) redirect("/accesso?errore=sessione");
    return { messaggio: esito.messaggio };
  }
  redirect(esito.destinazione);
}
