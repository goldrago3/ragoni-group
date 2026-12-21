"use server";
// Le azioni delle foto della vetrina: caricare (una foto per chiamata, già ridotta dal browser),
// correggere il testo alternativo, spostare e togliere. Solo interni. Un file "use server"
// esporta solo funzioni async.
import { revalidatePath } from "next/cache";
import { redirect, RedirectType } from "next/navigation";
import { z } from "zod";
import { campo } from "@/lib/moduli";
import { richiediInterno } from "@/server/contesto";
import { leggiModulo, messaggioDa } from "@/server/moduli/azioni";
import { caricaFotoVetrina, correggiFotoVetrina, MOMENTI, spostaFotoVetrina, togliFotoVetrina } from "@/server/moduli/foto-vetrina";
import { scriviFlash } from "@/ui/server";

const TABELLE = ["immobili", "progetti"] as const;

function aggiorna(tabella: string, id: string) {
  revalidatePath(`/sito/${tabella}/${id}`);
  revalidatePath(`/sito/${tabella}`);
}

const schemaCarica = z.object({
  tabella: campo.scelta(TABELLE, { obbligatorio: "Scheda non valida." }),
  scheda: campo.id({ obbligatorio: "Scheda non valida: ricarica la pagina." }),
  momento: campo.scelta(MOMENTI),
});

export type EsitoCaricamento = { ok: true } | { ok: false; errore: string };

/** Carica una foto: la chiama il browser, una alla volta, e legge l'esito senza cambiare pagina. */
export async function caricaFotoVetrinaAzione(dati: FormData): Promise<EsitoCaricamento> {
  const utente = await richiediInterno();
  const letto = leggiModulo(dati, schemaCarica);
  if (!letto.ok) return { ok: false, errore: letto.stato.messaggio ?? "Dati non validi: ricarica la pagina." };
  const file = dati.get("foto");
  if (!(file instanceof File) || file.size === 0) return { ok: false, errore: "Nessuna foto scelta." };
  const d = letto.dati;
  try {
    await caricaFotoVetrina(utente, d.tabella, d.scheda, { nome: file.name, contenuto: new Uint8Array(await file.arrayBuffer()) }, { momento: d.tabella === "progetti" ? d.momento : undefined });
  } catch (errore) {
    return { ok: false, errore: messaggioDa(errore) };
  }
  aggiorna(d.tabella, d.scheda);
  return { ok: true };
}

const schemaFoto = z.object({
  tabella: campo.scelta(TABELLE, { obbligatorio: "Scheda non valida." }),
  scheda: campo.id({ obbligatorio: "Scheda non valida: ricarica la pagina." }),
  foto: campo.id({ obbligatorio: "Foto non valida: ricarica la pagina." }),
});

/** Le azioni su una foto: leggono il modulo, fanno, scrivono l'esito e tornano alle foto della scheda. */
async function conFoto<S extends z.ZodType<{ tabella: string; scheda: string }>>(dati: FormData, schema: S, fa: (d: z.output<S>) => Promise<string>): Promise<never> {
  const letto = leggiModulo(dati, schema);
  if (!letto.ok) {
    await scriviFlash({ tipo: "errore", testo: letto.stato.messaggio ?? "Comando non valido." });
    redirect("/sito", RedirectType.replace);
  }
  const d = letto.dati;
  try {
    await scriviFlash({ tipo: "successo", testo: await fa(d) });
  } catch (errore) {
    await scriviFlash({ tipo: "errore", testo: messaggioDa(errore) });
  }
  aggiorna(d.tabella, d.scheda);
  redirect(`/sito/${d.tabella}/${d.scheda}#foto`, RedirectType.replace);
}

const schemaCorreggi = schemaFoto.extend({
  alt: campo.testo({ massimo: 200 }),
  altEn: campo.testo({ massimo: 200 }),
  momento: campo.scelta(MOMENTI),
});

export async function correggiFotoVetrinaAzione(dati: FormData): Promise<void> {
  const utente = await richiediInterno();
  await conFoto(dati, schemaCorreggi, async (d) => {
    await correggiFotoVetrina(utente, d.tabella, d.foto, { alt: d.alt ?? "", altEn: d.altEn ?? "", momento: d.tabella === "progetti" ? d.momento : undefined });
    return "Descrizione della foto salvata.";
  });
}

const schemaSposta = schemaFoto.extend({ verso: campo.scelta(["prima", "dopo"] as const, { obbligatorio: "Comando non valido." }) });

export async function spostaFotoVetrinaAzione(dati: FormData): Promise<void> {
  const utente = await richiediInterno();
  await conFoto(dati, schemaSposta, async (d) => {
    await spostaFotoVetrina(utente, d.tabella, d.foto, d.verso);
    return "Ordine delle foto aggiornato.";
  });
}

export async function togliFotoVetrinaAzione(dati: FormData): Promise<void> {
  const utente = await richiediInterno();
  await conFoto(dati, schemaFoto, async (d) => {
    await togliFotoVetrina(utente, d.tabella, d.foto);
    return "Foto tolta dalla scheda e dal sito.";
  });
}
