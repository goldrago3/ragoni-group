// Cambio della lingua dell'area riservata (IT / EN): si salva nel profilo, così vale su ogni
// dispositivo, e si torna alla pagina di prima. È un collegamento (GET), quindi scrive solo
// se la richiesta parte dalle nostre pagine: un link da un altro sito non cambia niente.
import { NextResponse, type NextRequest } from "next/server";
import { comeUtente, utenteCorrente } from "@/server/contesto";
import { sql } from "@/server/db";
import { destinazioneSicura, eEsterno } from "@/server/ruoli";

export async function GET(richiesta: NextRequest) {
  const lingua = richiesta.nextUrl.searchParams.get("lingua");
  const torna = destinazioneSicura(richiesta.nextUrl.searchParams.get("torna"), "/area");
  const destinazione = torna === "/area" || torna.startsWith("/area/") ? torna : "/area";

  // Sec-Fetch-Site: same-origin dalle nostre pagine, none se scritto a mano. Manca solo nei
  // browser vecchi (che comunque non mandano i cookie a richieste di altri siti con SameSite=Lax).
  const sito = richiesta.headers.get("sec-fetch-site");
  const daQui = sito === null || sito === "same-origin" || sito === "none";

  const utente = await utenteCorrente();
  const pronto = utente && eEsterno(utente.ruolo) && (!utente.mfaAttiva || utente.aal === "aal2");
  if (pronto && daQui && (lingua === "it" || lingua === "en") && lingua !== utente.lingua) {
    await comeUtente(utente, (tx) => tx.esegui(sql`select public.imposta_mia_lingua(${lingua})`));
  }
  return NextResponse.redirect(new URL(destinazione, richiesta.nextUrl.origin), 303);
}
