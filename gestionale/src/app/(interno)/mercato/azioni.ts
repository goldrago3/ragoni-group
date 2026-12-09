"use server";
// Le azioni della Pipeline: aggiungere un annuncio (con il controllo dei doppioni), cambiare
// stato dalla riga, archiviare con il motivo, rimettere in Pipeline, modificare i campi
// dell'annuncio. Ognuna ricomincia da capo: chi è, che cosa ha scritto (schema Zod), e scrive
// con i suoi permessi (le policy del database valgono sempre).
import { revalidatePath } from "next/cache";
import { redirect, RedirectType } from "next/navigation";
import { z } from "zod";
import { campo, type StatoAzione } from "@/lib/moduli";
import { richiediInterno } from "@/server/contesto";
import { leggiModulo, messaggioDa } from "@/server/moduli/azioni";
import type { NuovoContatto } from "@/server/annunci";
import { archiviaAnnuncio, cambiaStato, creaAnnuncio, rimettiInPipeline, salvaAnnuncio } from "@/server/moduli/mercato";
import { scriviFlash } from "@/ui/server";
import { eUuid, TIPOLOGIE } from "../immobili/valori";
import type { StatoNuovoAnnuncio } from "./tipi";
import {
  CATEGORIE,
  destinazioneRitorno,
  MOTIVI,
  NOMI_MOTIVI,
  NOMI_STATI,
  notaContatto,
  OCCUPAZIONI,
  STATI_VIVI,
  STRUTTURE,
} from "./valori";

/** Le pagine che mostrano gli annunci: dopo un cambio vanno ridisegnate. */
function aggiornaPagine(beneId?: string) {
  revalidatePath("/mercato", "layout");
  if (beneId) revalidatePath(`/immobili/${beneId}`, "layout");
}

const campiContatto = {
  contattoId: campo.id(),
  contattoNome: campo.testo({ massimo: 160 }),
  contattoTelefono: campo.testo({ massimo: 40 }),
  contattoEmail: campo.email(),
  contattoPrivato: campo.casella(),
};

interface CampiContatto {
  contattoId?: string | undefined;
  contattoNome?: string | undefined;
  contattoTelefono?: string | undefined;
  contattoEmail?: string | undefined;
  contattoPrivato: boolean;
}

/** Un contatto si sceglie dalla rubrica oppure si scrive nuovo: non tutti e due. */
function controllaContatto(d: CampiContatto, ctx: z.RefinementCtx) {
  if (d.contattoId && d.contattoNome) {
    ctx.addIssue({
      code: "custom",
      path: ["contattoNome"],
      message: "Hai già scelto un contatto dalla rubrica: lascia vuoto il nome, oppure togli la scelta.",
    });
  }
  if (!d.contattoNome && (d.contattoTelefono || d.contattoEmail)) {
    ctx.addIssue({ code: "custom", path: ["contattoNome"], message: "Scrivi il nome del contatto nuovo: persona o agenzia." });
  }
}

function nuovoContattoDa(d: CampiContatto): NuovoContatto | undefined {
  if (!d.contattoNome) return undefined;
  return { nome: d.contattoNome, telefono: d.contattoTelefono, email: d.contattoEmail, privato: d.contattoPrivato };
}

const campiAnnuncio = {
  prezzoRichiesto: campo.importo({ minimo: 1 }),
  struttura: campo.scelta(STRUTTURE, { obbligatorio: "Scegli la struttura: se non è ancora chiara, «Da decidere»." }),
  categoria: campo.scelta(CATEGORIE),
  prossimaMossa: campo.testo({ massimo: 300 }),
  quando: campo.data(),
  fonte: campo.testo({ massimo: 80 }),
};

const schemaNuovo = z
  .object({
    link: campo.link(),
    comune: campo.testo({ obbligatorio: "Scrivi il comune, per esempio Città Esempio.", massimo: 80 }),
    via: campo.testo({ massimo: 120 }),
    civico: campo.testo({ massimo: 20 }),
    interno: campo.testo({ massimo: 40 }),
    zona: campo.testo({ massimo: 60 }),
    tipologia: campo.scelta(TIPOLOGIE),
    mq: campo.numero({ minimo: 1, massimo: 100_000 }, 2),
    occupazione: campo.scelta(OCCUPAZIONI),
    stato: campo.scelta(STATI_VIVI, { obbligatorio: "Scegli lo stato di partenza." }),
    noteMie: campo.testo({ massimo: 8000 }),
    ...campiAnnuncio,
    ...campiContatto,
  })
  .superRefine(controllaContatto);

export async function creaAnnuncioAzione(_prima: StatoNuovoAnnuncio, dati: FormData): Promise<StatoNuovoAnnuncio> {
  const utente = await richiediInterno();
  const letto = leggiModulo(dati, schemaNuovo);
  if (!letto.ok) return letto.stato;
  const d = letto.dati;
  let esito;
  try {
    esito = await creaAnnuncio(utente, {
      link: d.link,
      comune: d.comune,
      via: d.via,
      civico: d.civico,
      interno: d.interno,
      zona: d.zona,
      tipologia: d.tipologia,
      mq: d.mq,
      occupazione: d.occupazione,
      prezzoRichiesto: d.prezzoRichiesto,
      struttura: d.struttura,
      stato: d.stato,
      categoria: d.categoria,
      prossimaMossa: d.prossimaMossa,
      quando: d.quando,
      fonte: d.fonte,
      contattoId: d.contattoId,
      nuovoContatto: nuovoContattoDa(d),
      // Il campo c'è solo per l'amministratore; il database respinge comunque gli altri.
      noteMie: utente.eAdmin ? d.noteMie : undefined,
    });
  } catch (errore) {
    return { messaggio: messaggioDa(errore), valori: letto.valori };
  }
  if (!esito.creato) {
    const { doppione } = esito;
    return {
      messaggio:
        doppione.per === "link"
          ? `Questo annuncio c'è già: ${doppione.codice}, con lo stesso link.`
          : `Questo immobile c'è già: ${doppione.codice}, allo stesso indirizzo.`,
      valori: letto.valori,
      doppione: { beneId: doppione.beneId, codice: doppione.codice, nome: doppione.nome, per: doppione.per, archiviato: doppione.stato === "archiviato" },
    };
  }
  aggiornaPagine(esito.beneId);
  const nota = notaContatto(esito.contatto);
  await scriviFlash({ tipo: "successo", testo: `${esito.codice} aggiunto alla Pipeline.`, dettaglio: nota ? `${esito.nome}. ${nota}` : esito.nome });
  redirect(`/immobili/${esito.beneId}`);
}

const schemaAnnuncio = z
  .object({
    bene: campo.id({ obbligatorio: "Immobile mancante: riapri la scheda e riprova." }),
    link: campo.link(),
    stato: campo.scelta(STATI_VIVI),
    ...campiAnnuncio,
    ...campiContatto,
  })
  .superRefine(controllaContatto);

/** Modifica i campi della Pipeline dalla scheda (o mette in Pipeline un immobile che non c'era). */
export async function salvaAnnuncioAzione(_prima: StatoAzione, dati: FormData): Promise<StatoAzione> {
  const utente = await richiediInterno();
  const letto = leggiModulo(dati, schemaAnnuncio);
  if (!letto.ok) return letto.stato;
  const d = letto.dati;
  let esito;
  try {
    esito = await salvaAnnuncio(utente, d.bene, {
      link: d.link,
      contattoId: d.contattoId,
      nuovoContatto: nuovoContattoDa(d),
      prezzoRichiesto: d.prezzoRichiesto,
      struttura: d.struttura,
      stato: d.stato,
      categoria: d.categoria,
      prossimaMossa: d.prossimaMossa,
      quando: d.quando,
      fonte: d.fonte,
    });
  } catch (errore) {
    return { messaggio: messaggioDa(errore), valori: letto.valori };
  }
  aggiornaPagine(d.bene);
  await scriviFlash({
    tipo: "successo",
    testo: esito.creato ? `${esito.codice} messo in Pipeline.` : `Annuncio di ${esito.codice} salvato.`,
    dettaglio: notaContatto(esito.contatto) ?? undefined,
  });
  redirect(`/immobili/${d.bene}`);
}

const schemaStato = z.object({
  bene: campo.id({ obbligatorio: "Immobile mancante." }),
  stato: campo.scelta(STATI_VIVI, { obbligatorio: "Scegli il nuovo stato." }),
});

/** Cambio rapido di stato dalla riga (Pipeline, Chiamate, scheda). Torna dove si era. */
export async function cambiaStatoAzione(dati: FormData): Promise<void> {
  const utente = await richiediInterno();
  const torna = destinazioneRitorno(String(dati.get("torna") ?? ""), "/mercato");
  const letto = leggiModulo(dati, schemaStato);
  if (!letto.ok) {
    await scriviFlash({ tipo: "errore", testo: letto.stato.messaggio ?? "Comando non valido." });
    redirect(torna, RedirectType.replace);
  }
  try {
    const esito = await cambiaStato(utente, letto.dati.bene, letto.dati.stato);
    await scriviFlash({
      tipo: "successo",
      testo: esito.prima === "archiviato" ? `${esito.codice} è tornato in Pipeline: «${NOMI_STATI[esito.stato]}».` : `${esito.codice} ora è «${NOMI_STATI[esito.stato]}».`,
      dettaglio: esito.nome,
    });
  } catch (errore) {
    await scriviFlash({ tipo: "errore", testo: messaggioDa(errore) });
  }
  aggiornaPagine(letto.dati.bene);
  redirect(torna, RedirectType.replace);
}

const schemaArchivia = z.object({
  bene: campo.id({ obbligatorio: "Immobile mancante." }),
  motivo: campo.scelta(MOTIVI, { obbligatorio: "Scegli il motivo: senza motivo non si archivia." }),
});

/** Archivia con il motivo (chiesto dalla pagina di conferma). */
export async function archiviaAzione(dati: FormData): Promise<void> {
  const utente = await richiediInterno();
  const bene = String(dati.get("bene") ?? "");
  const torna = destinazioneRitorno(String(dati.get("torna") ?? ""), eUuid(bene) ? `/immobili/${bene}` : "/mercato");
  const letto = leggiModulo(dati, schemaArchivia);
  if (!letto.ok) {
    await scriviFlash({ tipo: "errore", testo: letto.stato.errori?.motivo ?? letto.stato.messaggio ?? "Controlla i campi." });
    redirect(eUuid(bene) ? `/immobili/${bene}/archivia?torna=${encodeURIComponent(torna)}` : torna, RedirectType.replace);
  }
  try {
    const esito = await archiviaAnnuncio(utente, letto.dati.bene, letto.dati.motivo);
    await scriviFlash({
      tipo: "successo",
      testo: `${esito.codice} archiviato: ${NOMI_MOTIVI[letto.dati.motivo]}.`,
      dettaglio: "È nell'Archivio, con la data e lo stato a cui eravamo arrivati: da lì si rimette in Pipeline.",
    });
  } catch (errore) {
    await scriviFlash({ tipo: "errore", testo: messaggioDa(errore) });
  }
  aggiornaPagine(letto.dati.bene);
  redirect(torna, RedirectType.replace);
}

const schemaRimetti = z.object({ bene: campo.id({ obbligatorio: "Immobile mancante." }) });

/** «Rimetti in Pipeline» dall'Archivio o dalla scheda. */
export async function rimettiAzione(dati: FormData): Promise<void> {
  const utente = await richiediInterno();
  const torna = destinazioneRitorno(String(dati.get("torna") ?? ""), "/mercato/archivio");
  const letto = leggiModulo(dati, schemaRimetti);
  if (!letto.ok) {
    await scriviFlash({ tipo: "errore", testo: letto.stato.messaggio ?? "Comando non valido." });
    redirect(torna, RedirectType.replace);
  }
  try {
    const esito = await rimettiInPipeline(utente, letto.dati.bene);
    await scriviFlash({ tipo: "successo", testo: `${esito.codice} è tornato in Pipeline: «${NOMI_STATI[esito.stato]}».`, dettaglio: esito.nome });
  } catch (errore) {
    await scriviFlash({ tipo: "errore", testo: messaggioDa(errore) });
  }
  aggiornaPagine(letto.dati.bene);
  redirect(torna, RedirectType.replace);
}
