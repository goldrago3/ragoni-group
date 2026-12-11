// Il file FatturaPA di una fattura emessa, da scaricare. Prima di ogni scaricamento il file si
// genera di nuovo e si controlla con lo schema ufficiale: se non lo supera non si scarica, e la
// scheda mostra perché (?controllo=schema). Solo interni; per un cliente privato senza partita IVA
// nel file va il codice fiscale, che legge solo l'amministratore (la lettura resta nel registro).
import { NextResponse } from "next/server";
import { z } from "zod";
import { richiediInterno } from "@/server/contesto";
import { messaggioDa } from "@/server/moduli/azioni";
import { fileFatturaPA, type FileFatturaPA } from "@/server/moduli/fatture";
import { scriviFlash } from "@/ui/server";

function torna(richiesta: Request, percorso: string): NextResponse {
  const risposta = NextResponse.redirect(new URL(percorso, richiesta.url), 303);
  risposta.headers.set("cache-control", "no-store");
  return risposta;
}

export async function GET(richiesta: Request, { params }: { params: Promise<{ id: string }> }) {
  const utente = await richiediInterno();
  const { id } = await params;
  if (!z.uuid().safeParse(id).success) return torna(richiesta, "/fatture");
  const scheda = `/fatture/${id}`;

  let file: FileFatturaPA;
  try {
    file = await fileFatturaPA(utente, id);
  } catch (errore) {
    await scriviFlash({ tipo: "errore", testo: messaggioDa(errore) });
    return torna(richiesta, scheda);
  }
  if (!file.ok) {
    await scriviFlash({
      tipo: "errore",
      testo: "Il file non supera il controllo con lo schema ufficiale: non si scarica.",
      dettaglio: file.errori.slice(0, 3).join(" ").slice(0, 400),
    });
    return torna(richiesta, `${scheda}?controllo=schema#sdi`);
  }

  return new NextResponse(file.xml, {
    status: 200,
    headers: {
      "content-type": "application/xml; charset=utf-8",
      // Il nome lo dà il generatore (IT + partita IVA + progressivo): solo lettere, cifre e «_».
      "content-disposition": `attachment; filename="${file.nomeFile}"`,
      "cache-control": "no-store",
      "x-content-type-options": "nosniff",
    },
  });
}
