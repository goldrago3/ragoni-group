// Il riepilogo annuale in PDF dell'investitore stesso: /area/riepilogo?anno=AAAA (senza anno,
// l'anno scorso). Vale solo il suo contatto (quello del suo profilo): nessun parametro sceglie la
// persona, e il database comunque gli fa leggere solo le sue posizioni firmate. Nella sua lingua.
// Si scarica (attachment), senza restare in nessuna cache; lo scaricamento va nel registro.
import type { NextRequest } from "next/server";
import { adesso, dataIso } from "@/lib/formato";
import { richiediUtente } from "@/server/contesto";
import {
  annoDa,
  datiRiepilogoAnnuale,
  nomeFileRiepilogo,
  pdfRiepilogoAnnuale,
  registraScaricamentoRiepilogo,
  rispostaPdf,
  rispostaTesto,
} from "@/server/moduli/riepilogo-annuale";

const TESTI = {
  it: {
    nessuno: "Riepilogo non disponibile: il tuo profilo non è ancora collegato alle tue operazioni. Scrivici e lo sistemiamo.",
    anno: "Anno non valido: scrivi un anno di quattro cifre, dal 2000 a quello in corso.",
  },
  en: {
    nessuno: "Summary not available: your profile is not linked to your deals yet. Write to us and we will fix it.",
    anno: "Invalid year: write a four-digit year, from 2000 to the current one.",
  },
} as const;

export async function GET(richiesta: NextRequest) {
  const utente = await richiediUtente({ ruoli: ["investitore"] });
  const testi = TESTI[utente.lingua];
  if (!utente.contattoId) return rispostaTesto(testi.nessuno, 404);

  const oggi = dataIso(adesso());
  const anno = annoDa(richiesta.nextUrl.searchParams.get("anno"), oggi);
  if (anno === null) return rispostaTesto(testi.anno, 400);

  const dati = await datiRiepilogoAnnuale(utente, utente.contattoId, anno, oggi);
  if (!dati) return rispostaTesto(testi.nessuno, 404);

  const byte = await pdfRiepilogoAnnuale(dati, utente.lingua);
  try {
    await registraScaricamentoRiepilogo(utente, utente.contattoId, anno);
  } catch {
    // Il registro è un di più: se non si scrive, il documento si consegna lo stesso.
  }
  return rispostaPdf(byte, nomeFileRiepilogo(anno, dati.persona));
}
