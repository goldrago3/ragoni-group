"use server";
// Le azioni dell'area riservata: avvisi letti, avvisi via email, lingua, richiesta dei propri
// dati, cambio della password. Ognuna ricomincia da capo, anche se la pagina l'ha già fatto:
// chi è e con che ruolo, che cosa manda (schema Zod), la scrittura con i suoi permessi
// (comeUtente, nelle funzioni di src/server/moduli/area.ts), il messaggio nella sua lingua.
// Tornano solo a indirizzi dell'area, scritti qui.
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import type { Lingua } from "@/lib/formato";
import type { StatoAzione } from "@/lib/moduli";
import { cambiaPasswordDaDentro } from "@/server/auth/accesso";
import { richiediUtente } from "@/server/contesto";
import { traduciErrore } from "@/server/db/errori";
import { apriAvviso, richiediMieiDati, salvaAvvisiEmail, salvaLinguaArea, segnaAvvisiLetti } from "@/server/moduli/area";
import { leggiModulo, messaggioDa } from "@/server/moduli/azioni";
import { PERCORSI_AREA } from "@/ui/area/navigazione";
import { scriviFlash } from "@/ui/server";
import { messaggioPassword } from "./frasi";
import { testiArea } from "./testi";

/**
 * Il messaggio di un errore nella lingua di chi usa l'area. messaggioDa fa passare redirect e
 * notFound e scrive nei log gli errori inattesi (solo il nome); in inglese si dice il tipo di
 * problema, senza dettagli.
 */
function messaggioArea(errore: unknown, lingua: Lingua): string {
  const italiano = messaggioDa(errore);
  if (lingua === "it") return italiano;
  const t = testiArea(lingua);
  return traduciErrore(errore).codice === "permesso" ? t.errori.permesso : t.errori.generico;
}

const schemaVuoto = z.object({});

// ─── Avvisi ─────────────────────────────────────────────────────────────────────────────────

/**
 * Il layout dell'area non si ridisegna da solo quando si resta nell'area: dopo aver segnato
 * avvisi come letti si chiede di rifarlo, così il numero nel menu cambia subito (specifica §6.11).
 */
function aggiornaContatoreAvvisi(): void {
  revalidatePath(PERCORSI_AREA.riepilogo, "layout");
}

/** «Segna tutti come letti»: il contatore del menu torna a zero. */
export async function segnaTuttiLettiAzione(dati: FormData): Promise<void> {
  const utente = await richiediUtente({ ruoli: ["investitore"] }, PERCORSI_AREA.avvisi);
  const t = testiArea(utente.lingua);
  const letto = leggiModulo(dati, schemaVuoto);
  if (!letto.ok) {
    await scriviFlash({ tipo: "errore", testo: t.errori.modulo });
    redirect(PERCORSI_AREA.avvisi);
  }
  try {
    await segnaAvvisiLetti(utente);
  } catch (errore) {
    await scriviFlash({ tipo: "errore", testo: messaggioArea(errore, utente.lingua) });
    redirect(PERCORSI_AREA.avvisi);
  }
  aggiornaContatoreAvvisi();
  await scriviFlash({ tipo: "successo", testo: t.avvisi.segnati });
  redirect(PERCORSI_AREA.avvisi);
}

const schemaAvviso = z.object({ avviso: z.uuid() });

/** Il clic su un avviso: lo segna come letto e apre la scheda della sua operazione. */
export async function apriAvvisoAzione(dati: FormData): Promise<void> {
  const utente = await richiediUtente({ ruoli: ["investitore"] }, PERCORSI_AREA.avvisi);
  const t = testiArea(utente.lingua);
  const letto = leggiModulo(dati, schemaAvviso);
  if (!letto.ok) {
    await scriviFlash({ tipo: "errore", testo: t.errori.modulo });
    redirect(PERCORSI_AREA.avvisi);
  }
  let operazione: string | null;
  try {
    operazione = await apriAvviso(utente, letto.dati.avviso);
  } catch (errore) {
    await scriviFlash({ tipo: "errore", testo: messaggioArea(errore, utente.lingua) });
    redirect(PERCORSI_AREA.avvisi);
  }
  aggiornaContatoreAvvisi();
  // L'id viene dal database ed è un uuid: l'indirizzo resta dentro l'area.
  redirect(operazione ? `${PERCORSI_AREA.operazioni}/${operazione}` : PERCORSI_AREA.avvisi);
}

const TIPI = ["lavori", "venduta", "pagamento"] as const;

// Le caselle con lo stesso nome arrivano come elenco; una sola come testo; nessuna, assente.
const schemaAvvisiEmail = z.object({
  tipi: z.preprocess((v) => (v === undefined ? [] : Array.isArray(v) ? v : [v]), z.array(z.enum(TIPI)).max(TIPI.length)),
});

/** Per quali avvisi l'investitore vuole anche un'email. */
export async function salvaAvvisiEmailAzione(dati: FormData): Promise<void> {
  const utente = await richiediUtente({ ruoli: ["investitore"] }, PERCORSI_AREA.avvisi);
  const t = testiArea(utente.lingua);
  const letto = leggiModulo(dati, schemaAvvisiEmail);
  if (!letto.ok) {
    await scriviFlash({ tipo: "errore", testo: t.errori.modulo });
    redirect(PERCORSI_AREA.avvisi);
  }
  try {
    await salvaAvvisiEmail(utente, letto.dati.tipi);
  } catch (errore) {
    await scriviFlash({ tipo: "errore", testo: messaggioArea(errore, utente.lingua) });
    redirect(PERCORSI_AREA.avvisi);
  }
  await scriviFlash({ tipo: "successo", testo: t.avvisi.emailSalvate });
  redirect(PERCORSI_AREA.avvisi);
}

// ─── Profilo ────────────────────────────────────────────────────────────────────────────────

const schemaLingua = z.object({ lingua: z.enum(["it", "en"]) });

/** La lingua dell'area e delle email. Il messaggio arriva già nella lingua scelta. */
export async function salvaLinguaAzione(dati: FormData): Promise<void> {
  const utente = await richiediUtente({ ruoli: ["investitore", "cliente"] }, PERCORSI_AREA.profilo);
  const letto = leggiModulo(dati, schemaLingua);
  if (!letto.ok) {
    await scriviFlash({ tipo: "errore", testo: testiArea(utente.lingua).errori.modulo });
    redirect(PERCORSI_AREA.profilo);
  }
  try {
    await salvaLinguaArea(utente, letto.dati.lingua);
  } catch (errore) {
    await scriviFlash({ tipo: "errore", testo: messaggioArea(errore, utente.lingua) });
    redirect(PERCORSI_AREA.profilo);
  }
  await scriviFlash({ tipo: "successo", testo: testiArea(letto.dati.lingua).profilo.linguaSalvata });
  redirect(PERCORSI_AREA.profilo);
}

/**
 * «Richiedi i tuoi dati»: la richiesta resta nel registro per l'amministratore. Nessuna email.
 * Una al giorno per persona: oltre, la conferma è la stessa, perché la prima è già nel registro.
 */
export async function richiediDatiAzione(dati: FormData): Promise<void> {
  const utente = await richiediUtente({ ruoli: ["investitore", "cliente"] }, PERCORSI_AREA.profilo);
  const t = testiArea(utente.lingua);
  const letto = leggiModulo(dati, schemaVuoto);
  if (!letto.ok) {
    await scriviFlash({ tipo: "errore", testo: t.errori.modulo });
    redirect(PERCORSI_AREA.profilo);
  }
  try {
    await richiediMieiDati(utente);
  } catch (errore) {
    await scriviFlash({ tipo: "errore", testo: messaggioArea(errore, utente.lingua) });
    redirect(PERCORSI_AREA.profilo);
  }
  await scriviFlash({ tipo: "successo", testo: t.profilo.richiestaRicevuta, dettaglio: t.profilo.richiestaDettaglio });
  redirect(PERCORSI_AREA.profilo);
}

// Le password non si accorciano né si puliscono: le regole le controlla src/server/auth.
const schemaPassword = z.object({
  attuale: z.string().min(1).max(200),
  password: z.string().min(1).max(200),
  conferma: z.string().min(1).max(200),
});

/**
 * Il cambio della password da dentro l'area: quella attuale, poi la nuova due volte. Blocco dopo
 * i tentativi falliti, regole e registro sono in src/server/auth/accesso.ts; dopo il cambio le
 * sessioni sugli altri dispositivi si chiudono. I messaggi tornano nella lingua della persona.
 */
export async function cambiaPasswordAzione(_prima: StatoAzione, dati: FormData): Promise<StatoAzione> {
  const utente = await richiediUtente({ ruoli: ["investitore", "cliente"] }, PERCORSI_AREA.profilo);
  const t = testiArea(utente.lingua);
  const letto = leggiModulo(dati, schemaPassword);
  if (!letto.ok) return { messaggio: t.errori.modulo };
  const { attuale, password, conferma } = letto.dati;
  if (password !== conferma) {
    return { messaggio: t.profilo.passwordNonCoincidono, errori: { conferma: t.profilo.passwordNonCoincidono } };
  }
  try {
    const esito = await cambiaPasswordDaDentro(attuale, password);
    if (!esito.ok) return { messaggio: messaggioPassword(esito.messaggio, utente.lingua) };
  } catch (errore) {
    return { messaggio: messaggioArea(errore, utente.lingua) };
  }
  await scriviFlash({ tipo: "successo", testo: t.profilo.passwordCambiata, dettaglio: t.profilo.passwordCambiataDettaglio });
  redirect(PERCORSI_AREA.profilo);
}
