// «Esci» del guscio e delle pagine della seconda verifica, ed «Esci da tutti i dispositivi» di
// Sicurezza (il campo ovunque=1): un modulo POST (mai un collegamento GET, che un'altra pagina
// potrebbe aprire). Il controllo dell'origine lo fa src/proxy.ts su ogni richiesta che scrive.
// Tutte e due passano da qui e non da una Server Action, perché solo così la risposta porta
// Clear-Site-Data anche al dispositivo da cui si esce.
import { NextResponse } from "next/server";
import { esci, esciOvunque } from "@/server/auth/accesso";

/**
 * Dopo l'uscita il browser butta quello che resta del sito: pagine nella cache, cookie, memoria
 * locale (ASVS V14.3.1). Vale solo in HTTPS; i cookie di sessione li toglie comunque esci().
 * «cookies» vale per tutto il dominio registrabile: vedi DATI_DEL_SITO in src/proxy.ts.
 */
const DATI_DEL_SITO = '"cache", "cookies", "storage"';

/** Il modulo di Sicurezza manda ovunque=1. Un corpo che non è un modulo vale «solo questo dispositivo». */
async function daTuttiIDispositivi(richiesta: Request): Promise<boolean> {
  try {
    return (await richiesta.formData()).get("ovunque") === "1";
  } catch {
    return false;
  }
}

export async function POST(richiesta: Request): Promise<Response> {
  const ovunque = await daTuttiIDispositivi(richiesta);
  if (ovunque) await esciOvunque();
  else await esci();
  const risposta = NextResponse.redirect(new URL(`/accesso?esito=${ovunque ? "uscito-ovunque" : "uscito"}`, richiesta.url), 303);
  risposta.headers.set("Clear-Site-Data", DATI_DEL_SITO);
  return risposta;
}

export function GET(richiesta: Request): Response {
  return NextResponse.redirect(new URL("/", richiesta.url), 303);
}
