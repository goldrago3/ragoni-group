"use server";
// Le azioni del sito pubblico nel gestionale: lavorare una richiesta o un iscritto (stato e note),
// mettere in rubrica la persona di una richiesta, disiscrivere chi lo chiede. Ognuna ricomincia
// da capo: chi è (solo interni), che cosa ha scritto (Zod), e scrive con i suoi permessi.
// Un file "use server" esporta solo funzioni async: forme e costanti sono in valori.ts.
import { revalidatePath } from "next/cache";
import { redirect, RedirectType } from "next/navigation";
import { z } from "zod";
import { campo, type StatoAzione } from "@/lib/moduli";
import { richiediInterno } from "@/server/contesto";
import { leggiModulo, messaggioDa } from "@/server/moduli/azioni";
import { disiscrivi, lavoraIscritto, lavoraRichiesta, richiestaInRubrica } from "@/server/moduli/sito";
import { scriviFlash } from "@/ui/server";
import { MASSIMO_NOTE, NOMI_STATI_ISCRITTO, NOMI_STATI_RICHIESTA, STATI_ISCRITTO, STATI_RICHIESTA } from "./valori";

const eId = (valore: unknown): valore is string => z.uuid().safeParse(valore).success;

function aggiorna() {
  revalidatePath("/sito", "layout");
  revalidatePath("/");
}

const schemaRichiesta = z.object({
  id: campo.id({ obbligatorio: "Richiesta non valida: ricarica la pagina." }),
  stato: campo.scelta(STATI_RICHIESTA, { obbligatorio: "Scegli lo stato." }),
  note: campo.testo({ massimo: MASSIMO_NOTE }),
});

/** Stato e note di una richiesta, dalla sua scheda. */
export async function lavoraRichiestaAzione(_prima: StatoAzione, dati: FormData): Promise<StatoAzione> {
  const utente = await richiediInterno();
  const letto = leggiModulo(dati, schemaRichiesta);
  if (!letto.ok) return letto.stato;
  const d = letto.dati;
  try {
    const { nome } = await lavoraRichiesta(utente, d.id, { stato: d.stato, note: d.note });
    await scriviFlash({ tipo: "successo", testo: `Richiesta di ${nome}: ${NOMI_STATI_RICHIESTA[d.stato].toLowerCase()}.` });
  } catch (errore) {
    return { messaggio: messaggioDa(errore), valori: letto.valori };
  }
  aggiorna();
  redirect(`/sito/richieste/${d.id}`, RedirectType.replace);
}

/** La persona della richiesta in rubrica (quella che c'è già o una nuova): si va alla sua scheda. */
export async function richiestaInRubricaAzione(dati: FormData): Promise<void> {
  const utente = await richiediInterno();
  const id = dati.get("id");
  if (!eId(id)) {
    await scriviFlash({ tipo: "errore", testo: "Richiesta non valida: ricarica la pagina." });
    redirect("/sito/richieste", RedirectType.replace);
  }
  let destinazione = `/sito/richieste/${id}`;
  try {
    const c = await richiestaInRubrica(utente, id);
    await scriviFlash({ tipo: "successo", testo: c.nuovo ? `${c.nome} aggiunto in rubrica.` : `${c.nome} era già in rubrica.` });
    destinazione = `/rubrica/${c.id}`;
  } catch (errore) {
    await scriviFlash({ tipo: "errore", testo: messaggioDa(errore) });
  }
  aggiorna();
  revalidatePath("/rubrica", "layout");
  redirect(destinazione, RedirectType.replace);
}

const schemaIscritto = z.object({
  id: campo.id({ obbligatorio: "Iscritto non valido: ricarica la pagina." }),
  stato: campo.scelta(STATI_ISCRITTO, { obbligatorio: "Scegli lo stato." }),
  note: campo.testo({ massimo: MASSIMO_NOTE }),
});

/** Stato e note di un iscritto, dalla sua scheda. */
export async function lavoraIscrittoAzione(_prima: StatoAzione, dati: FormData): Promise<StatoAzione> {
  const utente = await richiediInterno();
  const letto = leggiModulo(dati, schemaIscritto);
  if (!letto.ok) return letto.stato;
  const d = letto.dati;
  try {
    const { email } = await lavoraIscritto(utente, d.id, { stato: d.stato, note: d.note });
    await scriviFlash({ tipo: "successo", testo: `${email}: ${NOMI_STATI_ISCRITTO[d.stato].toLowerCase()}.` });
  } catch (errore) {
    return { messaggio: messaggioDa(errore), valori: letto.valori };
  }
  aggiorna();
  redirect(`/sito/iscritti/${d.id}`, RedirectType.replace);
}

/** Revoca il consenso di un iscritto (dopo la conferma nella scheda). */
export async function disiscriviAzione(dati: FormData): Promise<void> {
  const utente = await richiediInterno();
  const id = dati.get("id");
  if (!eId(id)) {
    await scriviFlash({ tipo: "errore", testo: "Iscritto non valido: ricarica la pagina." });
    redirect("/sito/iscritti", RedirectType.replace);
  }
  try {
    const { email } = await disiscrivi(utente, id);
    await scriviFlash({ tipo: "successo", testo: `${email} disiscritto: non riceve più gli avvisi.` });
  } catch (errore) {
    await scriviFlash({ tipo: "errore", testo: messaggioDa(errore) });
  }
  aggiorna();
  redirect(`/sito/iscritti/${id}`, RedirectType.replace);
}
