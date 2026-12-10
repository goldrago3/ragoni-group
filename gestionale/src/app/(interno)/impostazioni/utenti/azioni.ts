"use server";
// Le azioni di Utenti e inviti, solo per l'amministratore: invitare, revocare un invito, cambiare
// ruolo, sospendere e riattivare, azzerare la seconda verifica. Ognuna ricomincia da capo: chi è,
// che cosa ha scritto, poi scrive con i suoi permessi.
import { revalidatePath } from "next/cache";
import { redirect, RedirectType } from "next/navigation";
import { z } from "zod";
import { campo } from "@/lib/moduli";
import { richiediAdmin } from "@/server/contesto";
import { leggiModulo, messaggioDa } from "@/server/moduli/azioni";
import {
  azzeraSecondaVerificaDi,
  cambiaRuolo,
  indirizzoGestionale,
  invitaPersona,
  revocaInvito,
  riattivaPersona,
  sospendiPersona,
} from "@/server/moduli/impostazioni";
import { NOMI_RUOLI, RUOLI } from "@/server/ruoli";
import { scriviFlash } from "@/ui/server";
import { RUOLI_CON_SCHEDA, type StatoModuloInvito } from "./tipi";

const ELENCO = "/impostazioni/utenti";

const schemaInvito = z.object({
  email: campo.email({ obbligatorio: "Scrivi l'email della persona." }),
  nome: campo.testo({ obbligatorio: "Scrivi nome e cognome.", massimo: 120 }),
  ruolo: campo.scelta(RUOLI, { obbligatorio: "Scegli il ruolo." }),
  lingua: campo.scelta(["it", "en"] as const, { obbligatorio: "Scegli la lingua." }),
  contatto: campo.id(),
});

export async function invitaAzione(_prima: StatoModuloInvito, dati: FormData): Promise<StatoModuloInvito> {
  const utente = await richiediAdmin();
  const letto = leggiModulo(dati, schemaInvito);
  if (!letto.ok) return letto.stato;
  const { email, nome, ruolo, lingua, contatto } = letto.dati;
  if (RUOLI_CON_SCHEDA.includes(ruolo) && !contatto) {
    return {
      messaggio: "Controlla i campi segnati.",
      errori: { contatto: "Per questo ruolo serve la scheda in rubrica: è da lì che il gestionale sa quali dati mostrargli." },
      valori: letto.valori,
    };
  }
  let esito: Awaited<ReturnType<typeof invitaPersona>>;
  try {
    esito = await invitaPersona(utente, { email, nome, ruolo, lingua, contattoId: contatto });
  } catch (errore) {
    return { messaggio: messaggioDa(errore), valori: letto.valori };
  }
  revalidatePath(ELENCO, "layout");
  if (esito.link) {
    // Dimostrazione: nessuna email parte, il link si copia e si manda a mano.
    const link = esito.link.startsWith("/") ? `${await indirizzoGestionale()}${esito.link}` : esito.link;
    return { ok: true, messaggio: `Invito creato per ${esito.email}.`, invito: { email: esito.email, link } };
  }
  await scriviFlash({
    tipo: "successo",
    testo: `Invito mandato a ${esito.email}.`,
    dettaglio: "Arriva un'email con il link per scegliere la password. Se il link scade, revoca l'invito e mandane uno nuovo.",
  });
  redirect(ELENCO);
}

function idDa(dati: FormData, nome: string): string | null {
  const valore = String(dati.get(nome) ?? "");
  return z.uuid().safeParse(valore).success ? valore : null;
}

export async function revocaInvitoAzione(dati: FormData): Promise<void> {
  const utente = await richiediAdmin();
  const id = idDa(dati, "invito");
  try {
    if (!id) throw new Error("Invito non valido.");
    const esito = await revocaInvito(utente, id);
    await scriviFlash({ tipo: "successo", testo: `Invito a ${esito.email} revocato: il link non apre più niente.` });
  } catch (errore) {
    await scriviFlash({ tipo: "errore", testo: id ? messaggioDa(errore) : "Invito non valido: ricarica la pagina." });
  }
  revalidatePath(ELENCO, "layout");
  redirect(ELENCO, RedirectType.replace);
}

const schemaRuolo = z.object({
  persona: campo.id({ obbligatorio: "Persona mancante: riapri la scheda." }),
  ruolo: campo.scelta(RUOLI, { obbligatorio: "Scegli il nuovo ruolo." }),
});

export async function cambiaRuoloAzione(dati: FormData): Promise<void> {
  const utente = await richiediAdmin();
  const letto = leggiModulo(dati, schemaRuolo);
  if (!letto.ok) {
    await scriviFlash({ tipo: "errore", testo: letto.stato.errori?.ruolo ?? letto.stato.messaggio ?? "Comando non valido." });
    redirect(idDa(dati, "persona") ? `${ELENCO}/${idDa(dati, "persona")}` : ELENCO, RedirectType.replace);
  }
  const { persona, ruolo } = letto.dati;
  try {
    const esito = await cambiaRuolo(utente, persona, ruolo);
    await scriviFlash({
      tipo: "successo",
      testo: `${esito.nome} ora è «${NOMI_RUOLI[ruolo]}» (prima «${NOMI_RUOLI[esito.prima]}»).`,
      ...(esito.tokenRevocati > 0 ? { dettaglio: `Token MCP revocati: ${esito.tokenRevocati}. Servono solo a chi lavora nel gestionale.` } : {}),
    });
  } catch (errore) {
    await scriviFlash({ tipo: "errore", testo: messaggioDa(errore) });
  }
  revalidatePath(ELENCO, "layout");
  redirect(`${ELENCO}/${persona}`, RedirectType.replace);
}

export async function sospendiAzione(dati: FormData): Promise<void> {
  const utente = await richiediAdmin();
  const id = idDa(dati, "persona");
  if (!id) {
    await scriviFlash({ tipo: "errore", testo: "Persona non valida: ricarica la pagina." });
    redirect(ELENCO, RedirectType.replace);
  }
  try {
    const esito = await sospendiPersona(utente, id);
    await scriviFlash({
      tipo: "successo",
      testo: `Accesso di ${esito.nome} sospeso: non apre più niente.`,
      dettaglio: esito.tokenRevocati > 0 ? `Token MCP revocati: ${esito.tokenRevocati}.` : "Il profilo resta, per lo storico.",
    });
  } catch (errore) {
    await scriviFlash({ tipo: "errore", testo: messaggioDa(errore) });
  }
  revalidatePath(ELENCO, "layout");
  redirect(`${ELENCO}/${id}`, RedirectType.replace);
}

export async function riattivaAzione(dati: FormData): Promise<void> {
  const utente = await richiediAdmin();
  const id = idDa(dati, "persona");
  if (!id) {
    await scriviFlash({ tipo: "errore", testo: "Persona non valida: ricarica la pagina." });
    redirect(ELENCO, RedirectType.replace);
  }
  try {
    const esito = await riattivaPersona(utente, id);
    await scriviFlash({ tipo: "successo", testo: `Accesso di ${esito.nome} riattivato.`, dettaglio: "I token MCP revocati restano revocati: se servono, se ne crea uno nuovo." });
  } catch (errore) {
    await scriviFlash({ tipo: "errore", testo: messaggioDa(errore) });
  }
  revalidatePath(ELENCO, "layout");
  redirect(`${ELENCO}/${id}`, RedirectType.replace);
}

export async function azzeraMfaAzione(dati: FormData): Promise<void> {
  const utente = await richiediAdmin();
  const id = idDa(dati, "persona");
  if (!id) {
    await scriviFlash({ tipo: "errore", testo: "Persona non valida: ricarica la pagina." });
    redirect(ELENCO, RedirectType.replace);
  }
  try {
    const esito = await azzeraSecondaVerificaDi(utente, id);
    await scriviFlash({
      tipo: "successo",
      testo: `Seconda verifica di ${esito.nome} azzerata.`,
      dettaglio: "Le sue sessioni sono chiuse: al prossimo accesso attiva di nuovo l'app di autenticazione sul telefono nuovo.",
    });
  } catch (errore) {
    await scriviFlash({ tipo: "errore", testo: messaggioDa(errore) });
  }
  revalidatePath(ELENCO, "layout");
  redirect(`${ELENCO}/${id}`, RedirectType.replace);
}
