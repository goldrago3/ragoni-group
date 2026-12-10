// Rimandi 303 verso una pagina del gestionale, dopo un modulo POST che non passa da una Server
// Action (l'uscita, l'esportazione dei dati di una persona).
//
// L'intestazione Location porta solo il percorso, non un indirizzo assoluto: il browser lo risolve
// sull'indirizzo della richiesta, quindi il rimando resta sempre sulla stessa origine. Un indirizzo
// costruito con new URL(percorso, request.url) può avere un altro nome dell'host (in sviluppo Next
// scrive «localhost» anche quando la pagina è aperta su 127.0.0.1, e dietro un proxy può fare lo
// stesso): per il browser è un'altra origine, e la CSP (form-action 'self', che vale anche per i
// rimandi dopo l'invio di un modulo) blocca l'invio. È successo con «Esci», trovato dalle prove nel
// browser.
import { NextResponse } from "next/server";

/**
 * Vero per un percorso del gestionale: comincia con una sola barra. «//altro.sito» e «/\altro.sito»
 * il browser li leggerebbe come un altro sito, «https://…» è già un altro sito.
 */
export function percorsoInterno(percorso: string): boolean {
  return percorso.startsWith("/") && !percorso.startsWith("//") && !percorso.startsWith("/\\");
}

/**
 * Rimando 303 a un percorso del gestionale. I percorsi arrivano dal codice, non da chi usa la
 * pagina; uno che non è interno porta comunque alla pagina iniziale, mai fuori.
 */
export function rimandoInterno(percorso: string): NextResponse {
  return new NextResponse(null, { status: 303, headers: { Location: percorsoInterno(percorso) ? percorso : "/" } });
}
