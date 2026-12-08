// Apre un documento: controlla che chi chiede lo possa vedere (policy del database), annota
// l'apertura nel registro attività e rimanda a un link firmato che dura un minuto. Vale per
// tutti i ruoli: anche investitori e clienti aprono da qui i documenti resi visibili a loro.
import { NextResponse } from "next/server";
import { richiediUtente } from "@/server/contesto";
import { linkDocumento } from "@/server/documenti";

export async function GET(_richiesta: Request, { params }: { params: Promise<{ id: string }> }) {
  const utente = await richiediUtente();
  const { id } = await params;
  const link = await linkDocumento(utente, id, "scarica");
  if (!link) {
    return new NextResponse("Documento non trovato.", {
      status: 404,
      headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "no-store" },
    });
  }
  const risposta = NextResponse.redirect(new URL(link, _richiesta.url), 303);
  risposta.headers.set("cache-control", "no-store");
  risposta.headers.set("referrer-policy", "no-referrer");
  return risposta;
}
