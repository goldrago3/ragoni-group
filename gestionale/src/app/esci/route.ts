// «Esci» del guscio: un modulo POST (mai un collegamento GET, che un'altra pagina potrebbe
// aprire). Il controllo dell'origine lo fa src/proxy.ts su ogni richiesta che scrive.
import { NextResponse } from "next/server";
import { esci } from "@/server/auth/accesso";

export async function POST(richiesta: Request): Promise<Response> {
  await esci();
  return NextResponse.redirect(new URL("/accesso?esito=uscito", richiesta.url), 303);
}

export function GET(richiesta: Request): Response {
  return NextResponse.redirect(new URL("/", richiesta.url), 303);
}
