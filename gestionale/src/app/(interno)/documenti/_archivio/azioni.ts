"use server";
// Le azioni dell'archivio: modifica dei dati di un documento (interni) e cancellazione (solo
// l'amministratore: una scheda, o più documenti di una persona insieme, per la privacy). Ognuna
// ricomincia da capo: chi è, che cosa ha scritto (Zod), e scrive con i suoi permessi (comeUtente:
// le policy valgono sempre). Il caricamento resta in _parti/documenti/azioni.ts.
// Un file "use server" esporta solo funzioni async: forme e costanti sono in tipi.ts.
import { revalidatePath } from "next/cache";
import { redirect, RedirectType } from "next/navigation";
import { z } from "zod";
import { campo, type StatoAzione } from "@/lib/moduli";
import { richiediAdmin, richiediInterno } from "@/server/contesto";
import { TIPI_DOCUMENTO } from "@/server/documenti";
import { eliminaDocumenti, MASSIMO_ELIMINABILI, modificaDocumento } from "@/server/moduli/archivio-documenti";
import { leggiModulo, messaggioDa } from "@/server/moduli/azioni";
import { scriviFlash } from "@/ui/server";
import { idValido, PERCORSO_ARCHIVIO } from "./tipi";

/** Dopo un cambio: l'elenco e tutte le schede dell'archivio. */
function aggiornaArchivio() {
  revalidatePath(PERCORSO_ARCHIVIO, "layout");
}

/** La scheda di un documento (solo con un id valido: mai un indirizzo che arriva dal modulo). */
function scheda(id: string | undefined): string {
  const valido = idValido(id);
  return valido ? `${PERCORSO_ARCHIVIO}/${valido}` : PERCORSO_ARCHIVIO;
}

const schemaModifica = z.object({
  documento: campo.id({ obbligatorio: "Documento non valido: ricarica la pagina." }),
  titolo: campo.testo({ obbligatorio: "Scrivi un titolo, per esempio «Visura catastale».", massimo: 200 }),
  tipo: campo.scelta(TIPI_DOCUMENTO, { obbligatorio: "Scegli il tipo di documento." }),
  dataDocumento: campo.data(),
  beneId: campo.id(),
  operazioneId: campo.id(),
  cantiereId: campo.id(),
  contattoId: campo.id(),
  visibileCliente: campo.casella(),
  visibileInvestitori: campo.casella(),
  visibileCollaboratori: campo.casella(),
});

export async function modificaDocumentoAzione(_prima: StatoAzione, dati: FormData): Promise<StatoAzione> {
  const utente = await richiediInterno();
  const letto = leggiModulo(dati, schemaModifica);
  if (!letto.ok) return letto.stato;
  const d = letto.dati;
  if (!d.beneId && !d.operazioneId && !d.cantiereId && !d.contattoId) {
    const messaggio = "Scegli che cosa riguarda il documento: un immobile, un'operazione, un cantiere o una persona.";
    return { messaggio, errori: { legame: messaggio }, valori: letto.valori };
  }
  try {
    await modificaDocumento(utente, d.documento, {
      titolo: d.titolo,
      tipo: d.tipo,
      dataDocumento: d.dataDocumento,
      beneId: d.beneId,
      operazioneId: d.operazioneId,
      cantiereId: d.cantiereId,
      contattoId: d.contattoId,
      visibileCliente: d.visibileCliente,
      visibileInvestitori: d.visibileInvestitori,
      visibileCollaboratori: d.visibileCollaboratori,
    });
  } catch (errore) {
    return { messaggio: messaggioDa(errore), valori: letto.valori };
  }
  await scriviFlash({ tipo: "successo", testo: `Documento «${d.titolo}» salvato.` });
  aggiornaArchivio();
  redirect(scheda(d.documento), RedirectType.replace);
}

const schemaElimina = z.object({ documento: campo.id({ obbligatorio: "Documento non valido: ricarica la pagina." }) });

/** Toglie un documento e il suo file: solo l'amministratore, dopo la conferma nella scheda. */
export async function eliminaDocumentoAzione(dati: FormData): Promise<void> {
  const utente = await richiediAdmin();
  const letto = leggiModulo(dati, schemaElimina);
  if (!letto.ok) {
    await scriviFlash({ tipo: "errore", testo: letto.stato.messaggio ?? "Comando non valido." });
    redirect(PERCORSO_ARCHIVIO, RedirectType.replace);
  }
  const { documento } = letto.dati;
  let titolo: string | undefined;
  try {
    const [tolto] = await eliminaDocumenti(utente, [documento]);
    titolo = tolto?.titolo;
  } catch (errore) {
    await scriviFlash({ tipo: "errore", testo: messaggioDa(errore) });
    redirect(scheda(documento), RedirectType.replace);
  }
  await scriviFlash({
    tipo: "successo",
    testo: titolo ? `Documento «${titolo}» eliminato.` : "Documento eliminato.",
    dettaglio: "Scheda e file sono stati tolti dall'archivio. La cancellazione resta nel registro attività.",
  });
  aggiornaArchivio();
  redirect(PERCORSO_ARCHIVIO, RedirectType.replace);
}

const schemaEliminaTanti = z.object({
  persona: campo.id(),
  documenti: z
    .array(z.uuid("Documento non valido: ricarica la pagina."))
    .min(1, "Scegli almeno un documento da eliminare.")
    .max(MASSIMO_ELIMINABILI, `Al massimo ${MASSIMO_ELIMINABILI} documenti alla volta.`),
});

/**
 * Toglie insieme i documenti scelti di una persona (per esempio quando chiede di cancellare i suoi
 * dati): solo l'amministratore, dopo la conferma. Si torna all'archivio filtrato sulla persona.
 */
export async function eliminaDocumentiAzione(dati: FormData): Promise<void> {
  const utente = await richiediAdmin();
  const scelti = dati.getAll("documenti").filter((v): v is string => typeof v === "string");
  const letto = leggiModulo(dati, schemaEliminaTanti, { documenti: scelti });
  const ritorno = (persona: string | undefined) => {
    const valida = idValido(persona);
    return valida ? `${PERCORSO_ARCHIVIO}?persona=${valida}` : PERCORSO_ARCHIVIO;
  };
  if (!letto.ok) {
    const persona = idValido(String(dati.get("persona") ?? ""));
    await scriviFlash({ tipo: "errore", testo: Object.values(letto.stato.errori ?? {})[0] ?? letto.stato.messaggio ?? "Comando non valido." });
    redirect(persona ? `${ritorno(persona)}&elimina=1` : PERCORSO_ARCHIVIO, RedirectType.replace);
  }
  const { persona, documenti } = letto.dati;
  let quanti = 0;
  try {
    quanti = (await eliminaDocumenti(utente, documenti)).length;
  } catch (errore) {
    await scriviFlash({ tipo: "errore", testo: messaggioDa(errore) });
    redirect(ritorno(persona), RedirectType.replace);
  }
  await scriviFlash({
    tipo: "successo",
    testo: quanti === 1 ? "Un documento eliminato." : `${quanti} documenti eliminati.`,
    dettaglio: "Schede e file sono stati tolti dall'archivio. Le cancellazioni restano nel registro attività.",
  });
  aggiornaArchivio();
  redirect(ritorno(persona), RedirectType.replace);
}
