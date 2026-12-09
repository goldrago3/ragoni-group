"use server";
// Le azioni del modulo conti: salvare un Calcolo ROI (nuovo o nuova versione), salvare come
// Definitivo, eliminare una versione, salvare un max veloce su un immobile. Ognuna ricomincia da
// capo: chi è (solo amministratore e soci, con la seconda verifica), che cosa ha scritto (schema
// Zod), poi il server rifà i conti con i parametri in vigore (i numeri del browser non si salvano
// mai) e scrive con i permessi di chi chiede: le policy del database valgono sempre.
import { revalidatePath } from "next/cache";
import { redirect, RedirectType } from "next/navigation";
import type { StatoAzione } from "@/lib/moduli";
import { richiediInterno } from "@/server/contesto";
import { leggiModulo, messaggioDa } from "@/server/moduli/azioni";
import {
  eliminaCalcolo,
  salvaCalcoloRoi,
  salvaComeDefinitivo,
  salvaMaxVeloce,
  type CalcoloEliminato,
  type CalcoloSalvato,
} from "@/server/moduli/conti";
import { scriviFlash } from "@/ui/server";
import { inputDaDati } from "./modulo";
import { schemaCalcolo, schemaIdCalcolo, schemaMaxVeloce } from "./schema";
import { nomeCalcolo, testoEsitoBene } from "./tipi";

/** Le pagine che mostrano calcoli, offerta max e prezzo limite: dopo un salvataggio vanno ridisegnate. */
function aggiornaPagine(beneId: string) {
  revalidatePath("/conti", "layout");
  revalidatePath(`/immobili/${beneId}`, "layout");
  revalidatePath("/mercato", "layout");
  revalidatePath("/aste", "layout");
}

/** La seconda riga del messaggio: che cosa è successo all'immobile, e se i parametri erano di esempio. */
function dettaglioSalvato(salvato: CalcoloSalvato): string {
  const parti = [testoEsitoBene(salvato.bene, salvato.codice)];
  if (salvato.parametriEsempio) parti.push("Attenzione: è calcolato con parametri di esempio, non con quelli veri.");
  return parti.join(" ");
}

async function confermaSalvato(salvato: CalcoloSalvato) {
  aggiornaPagine(salvato.beneId);
  await scriviFlash({
    tipo: "successo",
    testo: `${nomeCalcolo(salvato.tipo, salvato.versione)} di ${salvato.codice} salvato.`,
    dettaglio: dettaglioSalvato(salvato),
  });
}

/** Salva il modulo del Calcolo ROI come versione nuova (preventivo o definitivo) e apre il risultato. */
export async function salvaCalcoloAzione(_prima: StatoAzione, dati: FormData): Promise<StatoAzione> {
  const utente = await richiediInterno();
  const letto = leggiModulo(dati, schemaCalcolo);
  if (!letto.ok) return letto.stato;
  const { input, cessione } = inputDaDati(letto.dati);
  let salvato: CalcoloSalvato;
  try {
    salvato = await salvaCalcoloRoi(utente, {
      beneId: letto.dati.beneId,
      tipo: letto.dati.tipo,
      titolo: letto.dati.titolo ?? null,
      input,
      cessione,
    });
  } catch (errore) {
    return { messaggio: messaggioDa(errore), valori: letto.valori };
  }
  await confermaSalvato(salvato);
  redirect(`/conti/${salvato.id}`);
}

/** «Salva come Definitivo» dalla pagina del risultato: gli stessi dati, ricalcolati con i parametri di oggi. */
export async function salvaDefinitivoAzione(dati: FormData): Promise<void> {
  const utente = await richiediInterno();
  const letto = leggiModulo(dati, schemaIdCalcolo);
  if (!letto.ok) {
    await scriviFlash({ tipo: "errore", testo: letto.stato.errori?.id ?? letto.stato.messaggio ?? "Calcolo non valido." });
    redirect("/conti", RedirectType.replace);
  }
  const id = letto.dati.id;
  let salvato: CalcoloSalvato;
  try {
    salvato = await salvaComeDefinitivo(utente, id);
  } catch (errore) {
    await scriviFlash({ tipo: "errore", testo: messaggioDa(errore) });
    redirect(`/conti/${id}`, RedirectType.replace);
  }
  await confermaSalvato(salvato);
  redirect(`/conti/${salvato.id}`);
}

/** Elimina una versione (dopo la conferma nel dialogo) e rimette in linea l'immobile. */
export async function eliminaCalcoloAzione(dati: FormData): Promise<void> {
  const utente = await richiediInterno();
  const letto = leggiModulo(dati, schemaIdCalcolo);
  if (!letto.ok) {
    await scriviFlash({ tipo: "errore", testo: letto.stato.errori?.id ?? letto.stato.messaggio ?? "Calcolo non valido." });
    redirect("/conti", RedirectType.replace);
  }
  const id = letto.dati.id;
  let eliminato: CalcoloEliminato;
  try {
    eliminato = await eliminaCalcolo(utente, id);
  } catch (errore) {
    await scriviFlash({ tipo: "errore", testo: messaggioDa(errore) });
    redirect(`/conti/${id}`, RedirectType.replace);
  }
  aggiornaPagine(eliminato.beneId);
  await scriviFlash({
    tipo: "successo",
    testo: `${nomeCalcolo(eliminato.tipo, eliminato.versione)} di ${eliminato.codice} eliminato.`,
    dettaglio: eliminato.beneRiallineato
      ? `Offerta max e prezzo limite di ${eliminato.codice} ora vengono dai calcoli rimasti.`
      : `Offerta max e prezzo limite di ${eliminato.codice} non cambiano.`,
  });
  redirect(`/conti?bene=${eliminato.beneId}`, RedirectType.replace);
}

/** «Salva sull'immobile» del max veloce: il server lo rifà con i parametri in vigore e lo salva. */
export async function salvaMaxVeloceAzione(_prima: StatoAzione, dati: FormData): Promise<StatoAzione> {
  const utente = await richiediInterno();
  const letto = leggiModulo(dati, schemaMaxVeloce);
  if (!letto.ok) return letto.stato;
  const d = letto.dati;
  let salvato: CalcoloSalvato;
  try {
    salvato = await salvaMaxVeloce(utente, {
      beneId: d.bene,
      input: {
        mq: d.mq,
        zona: d.aMano ? null : (d.zona ?? null),
        uscitaEuroMq: d.aMano ? (d.uscita ?? null) : null,
        pratiche: d.pratiche ?? null,
        senzaProvvigioneAcquisto: d.senza,
      },
    });
  } catch (errore) {
    return { messaggio: messaggioDa(errore), valori: letto.valori };
  }
  await confermaSalvato(salvato);
  redirect(`/conti/${salvato.id}`);
}
