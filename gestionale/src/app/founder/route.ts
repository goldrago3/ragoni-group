// «/founder» è l'ingresso riservato del gestionale: un indirizzo da ricordare o da tenere tra i
// preferiti, che il sito pubblico non mostra in nessun menu. Porta alla pagina di accesso, e da lì
// chi ha già la sessione arriva subito alla sua pagina d'inizio (lo decide /accesso, in un posto
// solo: ruolo e seconda verifica). I parametri dell'indirizzo non si portano dietro: qui non c'è
// niente da leggere. Resta sullo stesso dominio, come /accedi.
import { NextResponse, type NextRequest } from "next/server";

export function GET(richiesta: NextRequest): NextResponse {
  const destinazione = richiesta.nextUrl.clone();
  destinazione.pathname = "/accesso";
  destinazione.search = "";
  destinazione.hash = "";
  const risposta = NextResponse.redirect(destinazione, 307);
  // L'ingresso non resta in nessuna cache: con o senza sessione la risposta si decide ogni volta.
  risposta.headers.set("cache-control", "private, no-store");
  return risposta;
}
