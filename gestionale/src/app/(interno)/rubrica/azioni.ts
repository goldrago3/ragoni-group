"use server";
// Le azioni della rubrica: nuova persona (con il controllo dei doppioni), modifica, archivio ed
// eliminazione; storico dei contatti; collegamenti; dati riservati (solo l'amministratore).
// Ognuna ricomincia da capo: chi è (richiediInterno o richiediAdmin), che cosa ha scritto
// (schemi.ts) e scrive con i suoi permessi (comeUtente, dentro src/server/moduli/rubrica.ts e
// src/server/riservati.ts): le policy del database valgono sempre.
import { revalidatePath } from "next/cache";
import { redirect, RedirectType } from "next/navigation";
import type { StatoAzione } from "@/lib/moduli";
import { richiediAdmin, richiediInterno } from "@/server/contesto";
import { leggiModulo, messaggioDa } from "@/server/moduli/azioni";
import {
  aggiungiCollegamento,
  aggiungiStorico,
  archiviaContatto,
  creaContatto,
  eliminaContatto,
  eliminaStorico,
  salvaContatto,
  schedaContatto,
  statoRiservati,
  togliCollegamento,
} from "@/server/moduli/rubrica";
import { leggiRiservati, salvaRiservati } from "@/server/riservati";
import { scriviFlash } from "@/ui/server";
import {
  schemaArchivia,
  schemaCollega,
  schemaContatto,
  schemaContattoId,
  schemaModificaContatto,
  schemaRiservatiModulo,
  schemaStorico,
  schemaTogliCollegamento,
  schemaVoceStorico,
} from "./schemi";
import type { StatoNuovoContatto, StatoRiservati } from "./tipi";
import { AGGIUNTO_STORICO, eUuid, leggiDestinazione } from "./valori";

/** Nome e recapiti di una persona compaiono in tutti i moduli (mercato, aste, cantieri…): si ridisegna tutto. */
function aggiornaTutto() {
  revalidatePath("/", "layout");
}

/** La scheda e l'elenco (ultimo contatto). */
function aggiornaScheda(contattoId: string) {
  revalidatePath(`/rubrica/${contattoId}`);
  revalidatePath("/rubrica");
}

/** Il ritorno dopo un comando dato con un modulo senza stato (Dialogo, menu): sempre una pagina della rubrica. */
function schedaDi(contattoId: string | undefined, ancora = ""): string {
  return contattoId && eUuid(contattoId) ? `/rubrica/${contattoId}${ancora}` : "/rubrica";
}

// ─── La persona ─────────────────────────────────────────────────────────────────────────────

export async function creaContattoAzione(_prima: StatoNuovoContatto, dati: FormData): Promise<StatoNuovoContatto> {
  const utente = await richiediInterno();
  const letto = leggiModulo(dati, schemaContatto);
  if (!letto.ok) return letto.stato;
  // «Crea comunque»: l'id del doppione che chi scrive ha visto e vuole ignorare.
  const ancheSe = dati.get("ancheSeDoppione");
  let id: string;
  try {
    const esito = await creaContatto(utente, letto.dati, { ancheSeDoppione: typeof ancheSe === "string" && eUuid(ancheSe) ? ancheSe : undefined });
    if (!esito.creato) {
      return {
        valori: letto.valori,
        doppione: esito.doppione,
        messaggio: `${esito.doppione.nome} è già in rubrica: apri la sua scheda, oppure crea comunque un contatto nuovo se è un'altra persona.`,
      };
    }
    id = esito.id;
  } catch (errore) {
    return { messaggio: messaggioDa(errore), valori: letto.valori };
  }
  aggiornaTutto();
  await scriviFlash({ tipo: "successo", testo: `${letto.dati.nome} è in rubrica`, dettaglio: "Da qui puoi registrare chiamate e incontri e collegare la persona a immobili, operazioni e cantieri." });
  redirect(`/rubrica/${id}`, RedirectType.replace);
}

export async function salvaContattoAzione(_prima: StatoNuovoContatto, dati: FormData): Promise<StatoNuovoContatto> {
  const utente = await richiediInterno();
  const letto = leggiModulo(dati, schemaModificaContatto);
  if (!letto.ok) return letto.stato;
  const { contatto, ...campi } = letto.dati;
  try {
    await salvaContatto(utente, contatto, campi);
  } catch (errore) {
    return { messaggio: messaggioDa(errore), valori: letto.valori };
  }
  aggiornaTutto();
  await scriviFlash({ tipo: "successo", testo: "Scheda salvata" });
  redirect(`/rubrica/${contatto}`, RedirectType.replace);
}

export async function archiviaContattoAzione(dati: FormData): Promise<void> {
  const utente = await richiediInterno();
  const letto = leggiModulo(dati, schemaArchivia);
  const contatto = typeof dati.get("contatto") === "string" ? String(dati.get("contatto")) : undefined;
  if (!letto.ok) {
    await scriviFlash({ tipo: "errore", testo: letto.stato.messaggio ?? "Comando non valido: riapri la scheda e riprova." });
    redirect(schedaDi(contatto), RedirectType.replace);
  }
  const archivia = letto.dati.archivia === "si";
  try {
    await archiviaContatto(utente, letto.dati.contatto, archivia);
    await scriviFlash(
      archivia
        ? { tipo: "successo", testo: "Contatto archiviato", dettaglio: "Non compare più nell'elenco della rubrica: storico, collegamenti e documenti restano." }
        : { tipo: "successo", testo: "Contatto rimesso in rubrica" },
    );
    aggiornaTutto();
  } catch (errore) {
    await scriviFlash({ tipo: "errore", testo: messaggioDa(errore) });
  }
  redirect(schedaDi(letto.dati.contatto), RedirectType.replace);
}

export async function eliminaContattoAzione(dati: FormData): Promise<void> {
  const utente = await richiediInterno();
  const letto = leggiModulo(dati, schemaContattoId);
  if (!letto.ok) {
    await scriviFlash({ tipo: "errore", testo: letto.stato.messaggio ?? "Comando non valido: riapri la scheda e riprova." });
    redirect("/rubrica", RedirectType.replace);
  }
  let nome: string;
  try {
    nome = await eliminaContatto(utente, letto.dati.contatto);
  } catch (errore) {
    await scriviFlash({ tipo: "errore", testo: messaggioDa(errore) });
    redirect(schedaDi(letto.dati.contatto), RedirectType.replace);
  }
  aggiornaTutto();
  await scriviFlash({ tipo: "successo", testo: `${nome} eliminato dalla rubrica` });
  redirect("/rubrica", RedirectType.replace);
}

// ─── Storico ────────────────────────────────────────────────────────────────────────────────

/** Una voce dello storico: resta nella scheda (il modulo si svuota per la prossima). */
export async function aggiungiStoricoAzione(_prima: StatoAzione, dati: FormData): Promise<StatoAzione> {
  const utente = await richiediInterno();
  const letto = leggiModulo(dati, schemaStorico);
  if (!letto.ok) return letto.stato;
  const { contatto, tipo, testo, quando, riguarda } = letto.dati;
  try {
    await aggiungiStorico(utente, contatto, { tipo, testo, quando, riguarda: riguarda ? leggiDestinazione(riguarda) : null });
  } catch (errore) {
    return { messaggio: messaggioDa(errore), valori: letto.valori };
  }
  aggiornaScheda(contatto);
  return { ok: true, conferma: AGGIUNTO_STORICO[tipo] };
}

export async function eliminaStoricoAzione(dati: FormData): Promise<void> {
  const utente = await richiediInterno();
  const letto = leggiModulo(dati, schemaVoceStorico);
  const contatto = typeof dati.get("contatto") === "string" ? String(dati.get("contatto")) : undefined;
  if (!letto.ok) {
    await scriviFlash({ tipo: "errore", testo: letto.stato.messaggio ?? "Comando non valido: riapri la scheda e riprova." });
    redirect(schedaDi(contatto, "#storico"), RedirectType.replace);
  }
  try {
    await eliminaStorico(utente, letto.dati.contatto, letto.dati.voce);
    aggiornaScheda(letto.dati.contatto);
    await scriviFlash({ tipo: "successo", testo: "Voce eliminata dallo storico" });
  } catch (errore) {
    await scriviFlash({ tipo: "errore", testo: messaggioDa(errore) });
  }
  redirect(schedaDi(letto.dati.contatto, "#storico"), RedirectType.replace);
}

// ─── Collegamenti ───────────────────────────────────────────────────────────────────────────

export async function collegaAzione(_prima: StatoAzione, dati: FormData): Promise<StatoAzione> {
  const utente = await richiediInterno();
  const letto = leggiModulo(dati, schemaCollega);
  if (!letto.ok) return letto.stato;
  const { contatto, destinazione, ruolo, note } = letto.dati;
  const scelta = leggiDestinazione(destinazione);
  if (!scelta) return { errori: { destinazione: "Scegli dall'elenco." }, valori: letto.valori, messaggio: "Controlla i campi segnati." };
  try {
    await aggiungiCollegamento(utente, contatto, { destinazione: scelta, ruolo, note });
  } catch (errore) {
    return { messaggio: messaggioDa(errore), valori: letto.valori };
  }
  aggiornaTutto();
  await scriviFlash({ tipo: "successo", testo: "Collegamento aggiunto" });
  redirect(`/rubrica/${contatto}#collegamenti`, RedirectType.replace);
}

export async function togliCollegamentoAzione(dati: FormData): Promise<void> {
  const utente = await richiediInterno();
  const letto = leggiModulo(dati, schemaTogliCollegamento);
  const contatto = typeof dati.get("contatto") === "string" ? String(dati.get("contatto")) : undefined;
  if (!letto.ok) {
    await scriviFlash({ tipo: "errore", testo: letto.stato.messaggio ?? "Comando non valido: riapri la scheda e riprova." });
    redirect(schedaDi(contatto, "#collegamenti"), RedirectType.replace);
  }
  try {
    await togliCollegamento(utente, letto.dati.contatto, letto.dati.collegamento);
    aggiornaTutto();
    await scriviFlash({ tipo: "successo", testo: "Collegamento tolto" });
  } catch (errore) {
    await scriviFlash({ tipo: "errore", testo: messaggioDa(errore) });
  }
  redirect(schedaDi(letto.dati.contatto, "#collegamenti"), RedirectType.replace);
}

// ─── Dati riservati (solo l'amministratore) ─────────────────────────────────────────────────

/**
 * «Mostra»: decifra codice fiscale, IBAN e documento e li manda solo in questa risposta (mai
 * nell'indirizzo, mai in una pagina che resta in cache). La lettura finisce nel registro
 * attività (leggiRiservati). Un comando, non un collegamento: niente letture per un'anteprima.
 */
export async function mostraRiservatiAzione(_prima: StatoRiservati, dati: FormData): Promise<StatoRiservati> {
  const utente = await richiediAdmin();
  const letto = leggiModulo(dati, schemaContattoId);
  if (!letto.ok) return letto.stato;
  try {
    const chiaro = await leggiRiservati(utente, letto.dati.contatto);
    if (!chiaro) return { messaggio: "Per questa persona non ci sono dati riservati." };
    return { ok: true, dati: chiaro };
  } catch (errore) {
    return { messaggio: messaggioDa(errore) };
  }
}

/**
 * Salva codice fiscale, IBAN e documento, cifrati. Il modulo li manda tutti e tre (riempiti con
 * quelli in chiaro dopo «Mostra»): un campo lasciato vuoto cancella quel dato.
 */
export async function salvaRiservatiAzione(_prima: StatoRiservati, dati: FormData): Promise<StatoRiservati> {
  const utente = await richiediAdmin();
  const letto = leggiModulo(dati, schemaRiservatiModulo);
  if (!letto.ok) return letto.stato;
  const { contatto, codiceFiscale, iban, documento } = letto.dati;
  const nessuno = !codiceFiscale && !iban && !documento;
  try {
    const scheda = await schedaContatto(utente, contatto);
    if (!scheda) return { messaggio: "Persona non trovata: riapri la scheda e riprova.", valori: letto.valori };
    if (scheda.anonimizzatoIl) return { messaggio: "I dati di questa persona sono stati cancellati per la privacy.", valori: letto.valori };
    if (nessuno && !(await statoRiservati(utente, contatto))) {
      return { messaggio: "Scrivi almeno un dato: codice fiscale, IBAN o documento.", valori: letto.valori };
    }
    await salvaRiservati(utente, contatto, { codiceFiscale, iban, documento });
  } catch (errore) {
    return { messaggio: messaggioDa(errore), valori: letto.valori };
  }
  revalidatePath(`/rubrica/${contatto}`);
  await scriviFlash(
    nessuno
      ? { tipo: "successo", testo: "Dati riservati cancellati" }
      : { tipo: "successo", testo: "Dati riservati salvati", dettaglio: "Sono cifrati: per rileggerli usa «Mostra», e la lettura resta nel registro." },
  );
  redirect(`/rubrica/${contatto}#riservati`, RedirectType.replace);
}
