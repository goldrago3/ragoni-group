"use server";
// Le azioni della vetrina del sito: scrivere un immobile o un progetto (nuovo o corretto) e
// metterlo online o toglierlo. Solo interni; i dati passano da Zod e si scrivono con i permessi
// di chi scrive. Un file "use server" esporta solo funzioni async.
import { revalidatePath } from "next/cache";
import { redirect, RedirectType } from "next/navigation";
import { z } from "zod";
import { campo, type StatoAzione } from "@/lib/moduli";
import { aggiornaSito, fraseAggiornaSito } from "@/server/aggiorna-sito";
import { richiediInterno } from "@/server/contesto";
import { leggiModulo, messaggioDa } from "@/server/moduli/azioni";
import { pubblicaVetrina, scriviImmobileSito, scriviProgettoSito } from "@/server/moduli/vetrina";
import { scriviFlash } from "@/ui/server";
import { CONTRATTI, INTERVENTI, SLUG, STATI_VETRINA, TIPI_VETRINA } from "./valori";

function aggiorna() {
  revalidatePath("/sito", "layout");
}

const slug = z.preprocess(
  (v) => (typeof v === "string" ? v.trim().toLowerCase() : v),
  z.union([z.literal(""), z.string().regex(SLUG, "Solo lettere minuscole, cifre e trattini, per esempio «bilocale-via-roma».")]),
);

const schemaImmobile = z.object({
  id: campo.id(),
  slug: slug.optional(),
  pubblicato: campo.casella(),
  titolo: campo.testo({ obbligatorio: "Scrivi il titolo dell'annuncio.", massimo: 200 }),
  titoloEn: campo.testo({ massimo: 200 }),
  contratto: campo.scelta(CONTRATTI, { obbligatorio: "Scegli vendita o affitto." }),
  stato: campo.scelta(STATI_VETRINA, { obbligatorio: "Scegli lo stato." }),
  citta: campo.testo({ obbligatorio: "Scrivi la città.", massimo: 80 }),
  zona: campo.testo({ massimo: 80 }),
  indirizzo: campo.testo({ massimo: 200 }),
  tipo: campo.scelta(TIPI_VETRINA, { obbligatorio: "Scegli il tipo." }),
  mq: campo.numero({ obbligatorio: "Scrivi la superficie.", minimo: 1, massimo: 100000 }, 2),
  locali: campo.intero({ minimo: 1, massimo: 100 }),
  bagni: campo.intero({ minimo: 1, massimo: 50 }),
  piano: campo.testo({ massimo: 40 }),
  classeEnergetica: campo.testo({ massimo: 10 }),
  prezzo: campo.importo({ minimo: 1 }),
  sintesi: campo.testo({ obbligatorio: "Scrivi due righe per l'elenco del sito.", massimo: 400 }),
  sintesiEn: campo.testo({ massimo: 400 }),
  testo: campo.testo({ massimo: 20000 }),
  testoEn: campo.testo({ massimo: 20000 }),
  pubblicatoIl: campo.data(),
});

export async function scriviImmobileSitoAzione(_prima: StatoAzione, dati: FormData): Promise<StatoAzione> {
  const utente = await richiediInterno();
  const letto = leggiModulo(dati, schemaImmobile);
  if (!letto.ok) return letto.stato;
  const { id, slug: scritto, ...d } = letto.dati;
  let salvato;
  try {
    salvato = await scriviImmobileSito(utente, id ?? null, { ...d, slug: scritto || undefined });
  } catch (errore) {
    return { messaggio: messaggioDa(errore), valori: letto.valori };
  }
  await scriviFlash({ tipo: "successo", testo: id ? `«${salvato.titolo}» salvato.` : `«${salvato.titolo}» aggiunto alla vetrina.`, dettaglio: d.pubblicato ? "È online sul sito." : "Non è ancora online: spunta «Pubblicato sul sito» quando è pronto." });
  aggiorna();
  redirect(`/sito/immobili/${salvato.id}`, RedirectType.replace);
}

const schemaProgetto = z.object({
  id: campo.id(),
  slug: slug.optional(),
  pubblicato: campo.casella(),
  titolo: campo.testo({ obbligatorio: "Scrivi il titolo del progetto.", massimo: 200 }),
  titoloEn: campo.testo({ massimo: 200 }),
  citta: campo.testo({ obbligatorio: "Scrivi la città.", massimo: 80 }),
  intervento: campo.scelta(INTERVENTI, { obbligatorio: "Scegli l'intervento." }),
  mq: campo.numero({ obbligatorio: "Scrivi la superficie.", minimo: 1, massimo: 100000 }, 2),
  durataMesi: campo.numero({ obbligatorio: "Scrivi quanti mesi è durato.", minimo: 0.5, massimo: 999 }, 1),
  anno: campo.intero({ obbligatorio: "Scrivi l'anno.", minimo: 2000, massimo: 2100 }),
  unitaPrima: campo.intero({ minimo: 1, massimo: 100 }),
  unitaDopo: campo.intero({ minimo: 1, massimo: 100 }),
  sintesi: campo.testo({ obbligatorio: "Scrivi due righe per l'elenco del sito.", massimo: 400 }),
  sintesiEn: campo.testo({ massimo: 400 }),
  testo: campo.testo({ massimo: 20000 }),
  testoEn: campo.testo({ massimo: 20000 }),
});

export async function scriviProgettoSitoAzione(_prima: StatoAzione, dati: FormData): Promise<StatoAzione> {
  const utente = await richiediInterno();
  const letto = leggiModulo(dati, schemaProgetto);
  if (!letto.ok) return letto.stato;
  const { id, slug: scritto, ...d } = letto.dati;
  let salvato;
  try {
    salvato = await scriviProgettoSito(utente, id ?? null, { ...d, slug: scritto || undefined });
  } catch (errore) {
    return { messaggio: messaggioDa(errore), valori: letto.valori };
  }
  await scriviFlash({ tipo: "successo", testo: id ? `«${salvato.titolo}» salvato.` : `«${salvato.titolo}» aggiunto ai progetti.`, dettaglio: d.pubblicato ? "È online sul sito." : "Non è ancora online: spunta «Pubblicato sul sito» quando è pronto." });
  aggiorna();
  redirect(`/sito/progetti/${salvato.id}`, RedirectType.replace);
}

const schemaPubblica = z.object({
  id: campo.id({ obbligatorio: "Scheda non valida: ricarica la pagina." }),
  tabella: campo.scelta(["immobili", "progetti"] as const, { obbligatorio: "Scheda non valida." }),
  pubblicato: campo.scelta(["1", "0"] as const, { obbligatorio: "Comando non valido." }),
});

/** Online o fuori dal sito, con un tocco dalla scheda. */
export async function pubblicaVetrinaAzione(dati: FormData): Promise<void> {
  const utente = await richiediInterno();
  const letto = leggiModulo(dati, schemaPubblica);
  if (!letto.ok) {
    await scriviFlash({ tipo: "errore", testo: letto.stato.messaggio ?? "Comando non valido." });
    redirect("/sito/immobili", RedirectType.replace);
  }
  const d = letto.dati;
  try {
    const { titolo } = await pubblicaVetrina(utente, d.tabella, d.id, d.pubblicato === "1");
    const sito = await aggiornaSito();
    await scriviFlash({ tipo: "successo", testo: d.pubblicato === "1" ? `«${titolo}» è online sul sito.` : `«${titolo}» tolto dal sito.`, dettaglio: fraseAggiornaSito(sito) });
  } catch (errore) {
    await scriviFlash({ tipo: "errore", testo: messaggioDa(errore) });
  }
  aggiorna();
  redirect(`/sito/${d.tabella}/${d.id}`, RedirectType.replace);
}

const schemaAggiorna = z.object({ torna: z.string().regex(/^\/sito\/(immobili|progetti)(\/[0-9a-f-]{36})?$/).catch("/sito/immobili") });

/** «Aggiorna il sito»: dopo aver cambiato testi o foto di una scheda già online. */
export async function aggiornaSitoAzione(dati: FormData): Promise<void> {
  await richiediInterno();
  const letto = schemaAggiorna.parse({ torna: dati.get("torna") });
  const esito = await aggiornaSito();
  await scriviFlash(
    esito === "avviato"
      ? { tipo: "successo", testo: "Aggiornamento del sito avviato.", dettaglio: "In qualche minuto il sito mostra la vetrina di adesso." }
      : { tipo: "errore", testo: esito === "errore" ? "Vercel non ha risposto: riprova tra poco." : "Il collegamento con Vercel non è configurato (SITO_DEPLOY_HOOK)." },
  );
  redirect(letto.torna, RedirectType.replace);
}
