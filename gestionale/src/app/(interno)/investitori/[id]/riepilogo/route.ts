// Il riepilogo annuale in PDF di una persona, per chi lavora nel gestionale:
// /investitori/[id]/riepilogo?anno=AAAA&lingua=it|en. Senza anno vale l'anno scorso; senza lingua,
// quella del profilo della persona (o l'italiano). Si legge con i permessi di chi chiede e si
// scarica (attachment), senza restare in nessuna cache; lo scaricamento va nel registro attività.
import type { NextRequest } from "next/server";
import { adesso, dataIso, type Lingua } from "@/lib/formato";
import { richiediInterno } from "@/server/contesto";
import { eUuid } from "@/server/moduli/investitori";
import {
  annoDa,
  datiRiepilogoAnnuale,
  nomeFileRiepilogo,
  pdfRiepilogoAnnuale,
  registraScaricamentoRiepilogo,
  rispostaPdf,
  rispostaTesto,
} from "@/server/moduli/riepilogo-annuale";

export async function GET(richiesta: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const utente = await richiediInterno();
  const { id } = await params;
  if (!eUuid(id)) return rispostaTesto("Persona non trovata.", 404);

  const oggi = dataIso(adesso());
  const anno = annoDa(richiesta.nextUrl.searchParams.get("anno"), oggi);
  if (anno === null) return rispostaTesto("Anno non valido: scrivi un anno di quattro cifre, dal 2000 a quello in corso.", 400);

  const dati = await datiRiepilogoAnnuale(utente, id, anno, oggi);
  if (!dati) return rispostaTesto("Persona non trovata.", 404);

  const chiesta = richiesta.nextUrl.searchParams.get("lingua");
  const lingua: Lingua = chiesta === "it" || chiesta === "en" ? chiesta : (dati.lingua ?? "it");
  const byte = await pdfRiepilogoAnnuale(dati, lingua);
  try {
    await registraScaricamentoRiepilogo(utente, id, anno);
  } catch {
    // Il registro è un di più: se non si scrive, il documento si consegna lo stesso.
  }
  return rispostaPdf(byte, nomeFileRiepilogo(anno, dati.persona));
}
