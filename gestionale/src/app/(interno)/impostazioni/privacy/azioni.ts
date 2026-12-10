"use server";
// Le azioni della Privacy, tutte solo dell'amministratore: cancellare i dati di una persona (dopo
// la doppia conferma: aver letto che cosa resta e scritto il nome), applicare adesso i tempi di
// conservazione, cancellare i dati arrivati dal sito per un'email. Il lavoro lo fanno le funzioni
// del database della 0010, che controllano di nuovo chi chiama e scrivono l'evento nel registro.
import { revalidatePath } from "next/cache";
import { redirect, RedirectType } from "next/navigation";
import { z } from "zod";
import { campo, type StatoAzione } from "@/lib/moduli";
import { richiediAdmin } from "@/server/contesto";
import { leggiModulo, messaggioDa } from "@/server/moduli/azioni";
import { applicaConservazione, cancellaDatiContatto, cancellaDatiSito, personaPrivacy } from "@/server/moduli/privacy";
import { scriviFlash } from "@/ui/server";
import { confermaNome, paginaPrivacy } from "./valori";

const schemaCancellazione = z.object({
  contatto: campo.id({ obbligatorio: "Persona mancante: riapri la pagina dalla Privacy." }),
  letto: campo.casella(),
  nome: campo.testo({ obbligatorio: "Scrivi il nome della persona, come compare in testa alla pagina.", massimo: 200 }),
});

function quanti(numero: number, uno: string, piu: string): string {
  return `${numero} ${numero === 1 ? uno : piu}`;
}

export async function cancellaDatiAzione(_prima: StatoAzione, dati: FormData): Promise<StatoAzione> {
  const utente = await richiediAdmin();
  const letto = leggiModulo(dati, schemaCancellazione);
  if (!letto.ok) return letto.stato;
  const { contatto, nome } = letto.dati;

  let persona: Awaited<ReturnType<typeof personaPrivacy>>;
  try {
    persona = await personaPrivacy(utente, contatto);
  } catch (errore) {
    return { messaggio: messaggioDa(errore), valori: letto.valori };
  }
  if (!persona) return { messaggio: "Persona non trovata: forse la scheda è stata tolta dalla rubrica.", valori: letto.valori };

  // La doppia conferma: aver letto che cosa si cancella e che cosa resta, e il nome scritto a mano.
  const errori: Record<string, string> = {};
  if (!letto.dati.letto) errori.letto = "Spunta la casella: conferma di aver letto che cosa si cancella e che cosa resta.";
  if (!confermaNome(nome, persona.nome)) errori.nome = `Il nome non corrisponde: scrivi «${persona.nome}».`;
  if (Object.keys(errori).length > 0) return { messaggio: "Controlla i campi segnati.", errori, valori: letto.valori };

  let esito: Awaited<ReturnType<typeof cancellaDatiContatto>>;
  try {
    esito = await cancellaDatiContatto(utente, contatto);
  } catch (errore) {
    return { messaggio: messaggioDa(errore), valori: letto.valori };
  }

  const dettagli: string[] = [
    esito.esito === "completa"
      ? "La scheda ora si chiama «Persona cancellata» ed è archiviata; restano le righe che servono ai conti, legate alla scheda anonima."
      : "Restano nome, azienda e ruolo, indirizzo e dati fiscali, per gli obblighi di legge. Quando finiscono, torna qui e completa la cancellazione.",
    // Il registro nasconde i dati personali (0024) e non si modifica: va detto anche qui.
    "Il registro attività non si modifica: nelle voci già scritte nome, recapiti, indirizzo e note sono nascosti; restano leggibili categorie, partita IVA e date.",
  ];
  if (esito.accessiSospesi > 0) dettagli.push(`${quanti(esito.accessiSospesi, "accesso sospeso", "accessi sospesi")}.`);
  if (esito.documenti > 0) {
    dettagli.push(
      `${quanti(esito.documenti, "documento resta collegato", "documenti restano collegati")} alla scheda: il gestionale non cancella ancora i file; se non servono per legge, vanno tolti a mano dall'archivio.`,
    );
  }
  // Il nome cambia ovunque: rubrica, ricerca, area riservata, elenchi dei moduli.
  revalidatePath("/", "layout");
  await scriviFlash({
    tipo: "successo",
    testo: esito.esito === "completa" ? `Dati di ${esito.nome} cancellati.` : `Dati di ${esito.nome} cancellati in parte.`,
    dettaglio: dettagli.join(" "),
  });
  redirect(paginaPrivacy(contatto));
}

function ritornoDa(dati: FormData): string {
  return paginaPrivacy(String(dati.get("contatto") ?? ""));
}

export async function applicaConservazioneAzione(dati: FormData): Promise<void> {
  const utente = await richiediAdmin();
  const torna = ritornoDa(dati);
  try {
    const esito = await applicaConservazione(utente);
    const voci = [
      esito.richieste > 0 ? quanti(esito.richieste, "richiesta dal sito", "richieste dal sito") : null,
      esito.iscritti > 0 ? quanti(esito.iscritti, "iscritto agli avvisi", "iscritti agli avvisi") : null,
      esito.tentativi > 0 ? quanti(esito.tentativi, "tentativo di accesso", "tentativi di accesso") : null,
      esito.contatori > 0 ? quanti(esito.contatori, "contatore tecnico", "contatori tecnici") : null,
    ].filter((voce): voce is string => voce !== null);
    await scriviFlash(
      voci.length === 0
        ? { tipo: "info", testo: "Niente da cancellare: tutti i dati sono dentro i tempi di conservazione." }
        : { tipo: "successo", testo: "Tempi di conservazione applicati.", dettaglio: `Cancellati: ${voci.join(", ")}.` },
    );
  } catch (errore) {
    await scriviFlash({ tipo: "errore", testo: messaggioDa(errore) });
  }
  revalidatePath("/", "layout");
  redirect(torna, RedirectType.replace);
}

const schemaSito = z.object({ email: campo.email({ obbligatorio: "Scrivi l'email della persona." }) });

export async function cancellaDatiSitoAzione(dati: FormData): Promise<void> {
  const utente = await richiediAdmin();
  const torna = ritornoDa(dati);
  const letto = leggiModulo(dati, schemaSito);
  if (!letto.ok) {
    await scriviFlash({ tipo: "errore", testo: letto.stato.errori?.email ?? "Scrivi un'email valida.", dettaglio: "Nessun dato è stato cancellato." });
    redirect(torna, RedirectType.replace);
  }
  const { email } = letto.dati;
  try {
    const esito = await cancellaDatiSito(utente, email);
    await scriviFlash(
      esito.richieste + esito.iscritti === 0
        ? {
            tipo: "info",
            testo: `Nessun dato del sito per ${email}.`,
            dettaglio: "Nessuna richiesta né iscrizione con questa email. La verifica resta comunque nel registro.",
          }
        : {
            tipo: "successo",
            testo: `Dati del sito cancellati per ${email}.`,
            dettaglio: `Cancellate ${quanti(esito.richieste, "richiesta", "richieste")} e ${quanti(esito.iscritti, "iscrizione agli avvisi", "iscrizioni agli avvisi")}.`,
          },
    );
  } catch (errore) {
    await scriviFlash({ tipo: "errore", testo: messaggioDa(errore) });
  }
  revalidatePath("/", "layout");
  redirect(torna, RedirectType.replace);
}
