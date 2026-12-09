"use server";
// Le azioni della scheda immobile: dati dell'immobile, Note mie (solo l'amministratore) e voci
// della check list documentale (nuova, modifica, cambio rapido di stato, voci tipiche,
// eliminazione). Ognuna ricomincia da capo: chi è, che cosa ha scritto (schema Zod), e scrive con
// i suoi permessi: le policy del database valgono sempre.
import { revalidatePath } from "next/cache";
import { redirect, RedirectType } from "next/navigation";
import { z } from "zod";
import { adesso, dataIso } from "@/lib/formato";
import { campo, type StatoAzione } from "@/lib/moduli";
import { richiediAdmin, richiediInterno } from "@/server/contesto";
import { leggiModulo, messaggioDa } from "@/server/moduli/azioni";
import {
  aggiungiVoce,
  aggiungiVociTipiche,
  cambiaStatoVoce,
  eliminaVoce,
  modificaImmobile,
  modificaVoce,
  salvaNoteMie,
} from "@/server/moduli/immobili";
import { scriviFlash } from "@/ui/server";
import { OCCUPAZIONI } from "../mercato/valori";
import { eUuid, indirizzoScheda, NOMI_SEZIONI, NOMI_STATI_VOCE, SEZIONI, STATI_VOCE, TIPOLOGIE } from "./valori";

/** Dopo un cambio: la scheda e le pagine del mercato che mostrano l'immobile vanno ridisegnate. */
function aggiornaPagine(beneId: string) {
  revalidatePath(`/immobili/${beneId}`, "layout");
  revalidatePath("/mercato", "layout");
}

/** Dove tornare dopo un comando rapido della check list, se il comando non è andato a buon fine. */
function ritornoChecklist(bene: FormDataEntryValue | null): string {
  const id = typeof bene === "string" ? bene : "";
  return eUuid(id) ? indirizzoScheda(id, "checklist") : "/mercato";
}

const MANCA_IMMOBILE = "Immobile mancante: riapri la scheda e riprova.";

// ---------------------------------------------------------------------------------------------
// Dati dell'immobile

const CAP = /^[0-9]{5}$/;
const CATEGORIA_CATASTALE = /^[A-F]\/[0-9]{1,2}$/;

const schemaImmobile = z
  .object({
    bene: campo.id({ obbligatorio: MANCA_IMMOBILE }),
    comune: campo.testo({ obbligatorio: "Scrivi il comune, per esempio Città Esempio.", massimo: 80 }),
    via: campo.testo({ massimo: 120 }),
    civico: campo.testo({ massimo: 20 }),
    interno: campo.testo({ massimo: 40 }),
    zona: campo.testo({ massimo: 60 }),
    provincia: campo.testo({ massimo: 40 }),
    cap: campo.testo({ massimo: 5 }).refine((v) => v === undefined || CAP.test(v), "Il CAP ha 5 cifre, per esempio 09100."),
    tipologia: campo.scelta(TIPOLOGIE),
    piano: campo.testo({ massimo: 40 }),
    mqCommerciali: campo.numero({ minimo: 1, massimo: 100_000 }, 2),
    mqNetti: campo.numero({ minimo: 1, massimo: 100_000 }, 2),
    mqBalconi: campo.numero({ minimo: 0, massimo: 100_000 }, 2),
    mqLordi: campo.numero({ minimo: 1, massimo: 100_000 }, 2),
    mqGiardino: campo.numero({ minimo: 0, massimo: 1_000_000 }, 2),
    unitaIniziali: campo.intero({ minimo: 1, massimo: 999 }),
    foglio: campo.testo({ massimo: 20 }),
    particella: campo.testo({ massimo: 20 }),
    subalterno: campo.testo({ massimo: 40 }),
    // «a/2», «A 2» o «A/2»: si scrive come lo vuole il catasto.
    categoriaCatastale: campo
      .testo({ massimo: 8 })
      .transform((v) => v?.toUpperCase().replace(/\s+/g, "").replace(/^([A-F])(\d)/, "$1/$2"))
      .refine((v) => v === undefined || CATEGORIA_CATASTALE.test(v), "Scrivi la categoria come la scrive il catasto, per esempio A/2."),
    rendita: campo.importo({ massimo: 10_000_000 }),
    occupazione: campo.scelta(OCCUPAZIONI),
    link: campo.link(),
    offertaMax: campo.importo({ massimo: 100_000_000 }),
    prezzoLimite: campo.importo({ massimo: 100_000_000 }),
  })
  .superRefine((d, ctx) => {
    if (d.offertaMax !== undefined && d.prezzoLimite !== undefined && d.prezzoLimite < d.offertaMax) {
      ctx.addIssue({ code: "custom", path: ["prezzoLimite"], message: "Il prezzo limite non può essere più basso dell'offerta max." });
    }
  });

/** Salva i dati dell'immobile (indirizzo, superfici, catasto, occupazione, link, max e limite). */
export async function modificaImmobileAzione(_prima: StatoAzione, dati: FormData): Promise<StatoAzione> {
  const utente = await richiediInterno();
  const letto = leggiModulo(dati, schemaImmobile);
  if (!letto.ok) return letto.stato;
  const { bene, ...immobile } = letto.dati;
  let esito;
  try {
    esito = await modificaImmobile(utente, bene, immobile);
  } catch (errore) {
    return { messaggio: messaggioDa(errore), valori: letto.valori };
  }
  aggiornaPagine(bene);
  await scriviFlash({ tipo: "successo", testo: `Dati di ${esito.codice} salvati.`, dettaglio: esito.nome });
  redirect(`/immobili/${bene}`);
}

// ---------------------------------------------------------------------------------------------
// Note mie

const schemaNote = z.object({
  bene: campo.id({ obbligatorio: MANCA_IMMOBILE }),
  noteMie: campo.testo({ massimo: 8000 }),
});

/** Le Note mie: solo l'amministratore (anche il database lo impone, con il trigger proteggi_note_mie). */
export async function salvaNoteMieAzione(_prima: StatoAzione, dati: FormData): Promise<StatoAzione> {
  const utente = await richiediAdmin();
  const letto = leggiModulo(dati, schemaNote);
  if (!letto.ok) return letto.stato;
  const { bene, noteMie } = letto.dati;
  let esito;
  try {
    esito = await salvaNoteMie(utente, bene, noteMie);
  } catch (errore) {
    return { messaggio: messaggioDa(errore), valori: letto.valori };
  }
  aggiornaPagine(bene);
  await scriviFlash({ tipo: "successo", testo: noteMie ? `Note mie di ${esito.codice} salvate.` : `Note mie di ${esito.codice} svuotate.` });
  redirect(`/immobili/${bene}`);
}

// ---------------------------------------------------------------------------------------------
// Check list documentale

const campiVoce = {
  voce: campo.testo({ obbligatorio: "Scrivi la voce, per esempio Visura catastale.", massimo: 200 }),
  stato: campo.scelta(STATI_VOCE, { obbligatorio: "Scegli lo stato della voce." }),
  data: campo.data(),
  fornitore: campo.testo({ massimo: 80 }),
  documentoId: campo.id(),
  note: campo.testo({ massimo: 2000 }),
};

const schemaNuovaVoce = z.object({
  bene: campo.id({ obbligatorio: MANCA_IMMOBILE }),
  sezione: campo.scelta(SEZIONI, { obbligatorio: "Scegli la sezione della check list." }),
  ...campiVoce,
});

/** Una voce nuova, in fondo alla sua sezione. */
export async function aggiungiVoceAzione(_prima: StatoAzione, dati: FormData): Promise<StatoAzione> {
  const utente = await richiediInterno();
  const letto = leggiModulo(dati, schemaNuovaVoce);
  if (!letto.ok) return letto.stato;
  const { bene, sezione, ...voce } = letto.dati;
  try {
    await aggiungiVoce(utente, bene, sezione, voce);
  } catch (errore) {
    return { messaggio: messaggioDa(errore), valori: letto.valori };
  }
  aggiornaPagine(bene);
  await scriviFlash({ tipo: "successo", testo: `Voce «${voce.voce}» aggiunta: ${NOMI_SEZIONI[sezione]}.` });
  redirect(indirizzoScheda(bene, "checklist"));
}

const schemaVoce = z.object({
  idVoce: campo.id({ obbligatorio: "Voce mancante: riapri la scheda e riprova." }),
  ...campiVoce,
});

/** Modifica di una voce: nome, stato, data, chi la fornisce, documento, note. */
export async function modificaVoceAzione(_prima: StatoAzione, dati: FormData): Promise<StatoAzione> {
  const utente = await richiediInterno();
  const letto = leggiModulo(dati, schemaVoce);
  if (!letto.ok) return letto.stato;
  const { idVoce, ...voce } = letto.dati;
  let esito;
  try {
    esito = await modificaVoce(utente, idVoce, voce);
  } catch (errore) {
    return { messaggio: messaggioDa(errore), valori: letto.valori };
  }
  aggiornaPagine(esito.beneId);
  await scriviFlash({ tipo: "successo", testo: `Voce «${esito.voce}» salvata.` });
  redirect(indirizzoScheda(esito.beneId, "checklist"));
}

const schemaStatoVoce = z.object({
  idVoce: campo.id({ obbligatorio: "Voce mancante." }),
  stato: campo.scelta(STATI_VOCE, { obbligatorio: "Scegli il nuovo stato." }),
});

/** Cambio rapido di stato dalla scheda (anche dal telefono): la data diventa quella di oggi. */
export async function cambiaStatoVoceAzione(dati: FormData): Promise<void> {
  const utente = await richiediInterno();
  let destinazione = ritornoChecklist(dati.get("bene"));
  const letto = leggiModulo(dati, schemaStatoVoce);
  if (!letto.ok) {
    await scriviFlash({ tipo: "errore", testo: letto.stato.errori?.stato ?? letto.stato.messaggio ?? "Comando non valido." });
    redirect(destinazione, RedirectType.replace);
  }
  try {
    const esito = await cambiaStatoVoce(utente, letto.dati.idVoce, letto.dati.stato, dataIso(adesso()));
    destinazione = indirizzoScheda(esito.beneId, "checklist");
    aggiornaPagine(esito.beneId);
    await scriviFlash({ tipo: "successo", testo: `«${esito.voce}» ora è «${NOMI_STATI_VOCE[letto.dati.stato]}».` });
  } catch (errore) {
    await scriviFlash({ tipo: "errore", testo: messaggioDa(errore) });
  }
  redirect(destinazione, RedirectType.replace);
}

const schemaVociTipiche = z.object({
  bene: campo.id({ obbligatorio: MANCA_IMMOBILE }),
  // Senza sezione: le voci tipiche di tutte le sezioni.
  sezione: campo.scelta(SEZIONI),
});

/** Le voci tipiche di una sezione (o di tutte): quelle che ci sono già restano come sono. */
export async function vociTipicheAzione(dati: FormData): Promise<void> {
  const utente = await richiediInterno();
  const destinazione = ritornoChecklist(dati.get("bene"));
  const letto = leggiModulo(dati, schemaVociTipiche);
  if (!letto.ok) {
    await scriviFlash({ tipo: "errore", testo: letto.stato.errori?.sezione ?? letto.stato.messaggio ?? "Comando non valido." });
    redirect(destinazione, RedirectType.replace);
  }
  const { bene, sezione } = letto.dati;
  try {
    const { aggiunte } = await aggiungiVociTipiche(utente, bene, sezione);
    const dove = sezione ? ` (${NOMI_SEZIONI[sezione]})` : "";
    await scriviFlash(
      aggiunte === 0
        ? { tipo: "info", testo: `Le voci tipiche c'erano già tutte${dove}: niente da aggiungere.` }
        : {
            tipo: "successo",
            testo: `${aggiunte === 1 ? "Aggiunta 1 voce tipica" : `Aggiunte ${aggiunte} voci tipiche`}${dove}.`,
            dettaglio: "Quelle che non servono si segnano «Non serve»; quelle che mancano si aggiungono a mano.",
          },
    );
  } catch (errore) {
    await scriviFlash({ tipo: "errore", testo: messaggioDa(errore) });
  }
  aggiornaPagine(bene);
  redirect(destinazione, RedirectType.replace);
}

const schemaElimina = z.object({ idVoce: campo.id({ obbligatorio: "Voce mancante." }) });

/** Toglie una voce dalla check list (dopo la conferma nella finestra di dialogo). */
export async function eliminaVoceAzione(dati: FormData): Promise<void> {
  const utente = await richiediInterno();
  let destinazione = ritornoChecklist(dati.get("bene"));
  const letto = leggiModulo(dati, schemaElimina);
  if (!letto.ok) {
    await scriviFlash({ tipo: "errore", testo: letto.stato.messaggio ?? "Comando non valido." });
    redirect(destinazione, RedirectType.replace);
  }
  try {
    const esito = await eliminaVoce(utente, letto.dati.idVoce);
    destinazione = indirizzoScheda(esito.beneId, "checklist");
    aggiornaPagine(esito.beneId);
    await scriviFlash({ tipo: "successo", testo: `Voce «${esito.voce}» tolta dalla check list.` });
  } catch (errore) {
    await scriviFlash({ tipo: "errore", testo: messaggioDa(errore) });
  }
  redirect(destinazione, RedirectType.replace);
}
