"use server";
// Azioni del campionario: non scrivono niente, mostrano solo il giro completo
// (Server Action, messaggio flash, redirect).
import { redirect } from "next/navigation";
import { scriviFlash } from "@/ui/server";
import { kitAttivo } from "./guardia";

/** «Esci» nel campionario: torna al campionario con un messaggio, senza chiudere niente. */
export async function esciDiProva(): Promise<void> {
  if (!kitAttivo()) return;
  await scriviFlash({ tipo: "info", testo: "Nel campionario «Esci» non chiude la sessione.", dettaglio: "Nel gestionale vero porta alla pagina di accesso." });
  redirect("/kit");
}

/** «Archivia» della scheda modello: chiede conferma nel Dialogo, poi torna all'elenco con l'esito. */
export async function archiviaDiProva(dati: FormData): Promise<void> {
  if (!kitAttivo()) return;
  const codice = String(dati.get("codice") ?? "");
  await scriviFlash({ tipo: "successo", testo: `${codice} archiviato.`, dettaglio: "Nel campionario non cambia niente: è solo l'esempio del messaggio." });
  redirect("/kit/pipeline");
}

/** «Carica documenti» della scheda modello: conta i file e torna alla scheda. */
export async function caricaDiProva(dati: FormData): Promise<void> {
  if (!kitAttivo()) return;
  const file = dati.getAll("documenti").filter((voce): voce is File => voce instanceof File && voce.size > 0);
  const codice = String(dati.get("codice") ?? "ML-031");
  await scriviFlash(
    file.length > 0
      ? { tipo: "successo", testo: file.length === 1 ? "1 documento caricato." : `${file.length} documenti caricati.`, dettaglio: "Nel campionario i file non vengono salvati." }
      : { tipo: "errore", testo: "Nessun file scelto.", dettaglio: "Scegli almeno un documento e premi di nuovo «Carica documenti»." },
  );
  redirect(`/kit/scheda?codice=${encodeURIComponent(codice)}&scheda=documenti`);
}
