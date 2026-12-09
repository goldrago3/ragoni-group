// «/accedi» è l'indirizzo che il sito pubblico usa per l'area riservata (AREA_RISERVATA_URL in
// src/lib/config.ts del sito, ramo area-riservata): porta alla pagina di accesso vera,
// /accesso, con gli stessi parametri. Resta sullo stesso dominio: niente rimandi altrove.
import { NextResponse, type NextRequest } from "next/server";

export function GET(richiesta: NextRequest): NextResponse {
  const destinazione = richiesta.nextUrl.clone();
  destinazione.pathname = "/accesso";
  return NextResponse.redirect(destinazione, 307);
}
