// Esportazione dei dati di una persona (artt. 15 e 20 del GDPR): un file JSON da scaricare e da
// consegnare a chi l'ha chiesto. Solo l'amministratore, con un modulo POST e mai con un
// collegamento GET: l'esportazione scrive l'evento esportazione_dati nel registro, e un link si
// potrebbe aprire da un'altra pagina (il controllo dell'origine lo fa src/proxy.ts su ogni richiesta
// che scrive). Il file non resta in nessuna cache. Se qualcosa non va si torna alla pagina Privacy
// con il messaggio.
import { NextResponse } from "next/server";
import { richiediAdmin } from "@/server/contesto";
import { messaggioDa } from "@/server/moduli/azioni";
import { esportaDatiContatto } from "@/server/moduli/privacy";
import { scriviFlash } from "@/ui/server";
import { PAGINA_PRIVACY, paginaPrivacy } from "../valori";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

async function torna(richiesta: Request, percorso: string, testo: string): Promise<Response> {
  await scriviFlash({ tipo: "errore", testo });
  return NextResponse.redirect(new URL(percorso, richiesta.url), 303);
}

export async function POST(richiesta: Request): Promise<Response> {
  const utente = await richiediAdmin();
  const dati = await richiesta.formData().catch(() => null);
  const id = String(dati?.get("contatto") ?? "");
  if (!UUID.test(id)) return torna(richiesta, PAGINA_PRIVACY, "Persona non valida: sceglila di nuovo dalla Privacy.");

  try {
    const file = await esportaDatiContatto(utente, id);
    return new Response(file.contenuto, {
      headers: {
        "Content-Type": "application/json; charset=utf-8",
        // Il nome del file è fatto solo di lettere, cifre e trattini (nomeFileEsportazione).
        "Content-Disposition": `attachment; filename="${file.nomeFile}"`,
        "Cache-Control": "no-store, max-age=0",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch (errore) {
    return torna(richiesta, paginaPrivacy(id), messaggioDa(errore));
  }
}

/** Aperto come collegamento: niente esportazione, si torna alla pagina. */
export function GET(richiesta: Request): Response {
  return NextResponse.redirect(new URL(PAGINA_PRIVACY, richiesta.url), 303);
}
