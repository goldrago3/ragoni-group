"use server";
// L'azione delle Chiavi di cifratura, solo per l'amministratore con la seconda verifica: riscrive
// con la chiave attiva i dati riservati cifrati con una più vecchia. Il modulo porta la versione
// che l'amministratore ha visto quando ha confermato: se la chiave attiva è cambiata nel
// frattempo, non si ricifra con un'altra.
import { revalidatePath } from "next/cache";
import { redirect, RedirectType } from "next/navigation";
import { z } from "zod";
import { campo } from "@/lib/moduli";
import { ErroreCifratura } from "@/server/cifratura";
import { richiediAdmin } from "@/server/contesto";
import { leggiModulo, messaggioDa } from "@/server/moduli/azioni";
import { ricifraTutto } from "@/server/riservati";
import { scriviFlash } from "@/ui/server";

const PAGINA = "/impostazioni/chiavi";

const schemaRicifra = z.object({
  versione: campo.intero({ obbligatorio: "Manca la versione della chiave: ricarica la pagina.", minimo: 1 }),
});

function righe(numero: number): string {
  return numero === 1 ? "1 riga" : `${numero.toLocaleString("it-IT")} righe`;
}

export async function ricifraAzione(dati: FormData): Promise<void> {
  const utente = await richiediAdmin();
  const letto = leggiModulo(dati, schemaRicifra);
  if (!letto.ok) {
    await scriviFlash({ tipo: "errore", testo: letto.stato.errori?.versione ?? letto.stato.messaggio ?? "Comando non valido: ricarica la pagina." });
    redirect(PAGINA, RedirectType.replace);
  }
  try {
    const esito = await ricifraTutto(utente, { versioneAttesa: letto.dati.versione });
    await scriviFlash(
      esito.righe === 0
        ? { tipo: "info", testo: `Niente da ricifrare: tutte le righe usano già la chiave versione ${esito.versione}.` }
        : {
            tipo: "successo",
            testo: `Ricifrate ${righe(esito.righe)} con la chiave versione ${esito.versione}.`,
            dettaglio: "Quando nessuna riga usa più una chiave vecchia, la puoi togliere da GESTIONALE_CHIAVI_CIFRATURA.",
          },
    );
  } catch (errore) {
    // Gli errori della cifratura dicono solo quale versione manca o che un dato non si apre:
    // nessun segreto, e all'amministratore servono per sapere che cosa sistemare.
    await scriviFlash({
      tipo: "errore",
      testo: errore instanceof ErroreCifratura ? `Ricifratura annullata, nessun dato è cambiato. ${errore.message}` : messaggioDa(errore),
    });
  }
  revalidatePath(PAGINA);
  redirect(PAGINA, RedirectType.replace);
}
