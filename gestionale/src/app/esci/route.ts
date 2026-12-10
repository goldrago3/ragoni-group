// «Esci» del guscio e delle pagine della seconda verifica: un modulo POST (mai un collegamento GET,
// che un'altra pagina potrebbe aprire). Il controllo dell'origine lo fa src/proxy.ts su ogni
// richiesta che scrive.
import { NextResponse } from "next/server";
import { esci } from "@/server/auth/accesso";

/**
 * Dopo l'uscita il browser butta quello che resta del sito: pagine nella cache, cookie, memoria
 * locale (ASVS V14.3.1). Vale solo in HTTPS; i cookie di sessione li toglie comunque esci().
 */
const DATI_DEL_SITO = '"cache", "cookies", "storage"';

export async function POST(richiesta: Request): Promise<Response> {
  await esci();
  const risposta = NextResponse.redirect(new URL("/accesso?esito=uscito", richiesta.url), 303);
  risposta.headers.set("Clear-Site-Data", DATI_DEL_SITO);
  return risposta;
}

export function GET(richiesta: Request): Response {
  return NextResponse.redirect(new URL("/", richiesta.url), 303);
}
