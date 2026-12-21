"use server";
// L'importazione dai fogli: un'azione sola, in due passi scelti dal pulsante («Prova senza
// scrivere» e «Importa»). Il file non resta sul server: si rimanda a ogni passo.
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { campo } from "@/lib/moduli";
import { richiediInterno } from "@/server/contesto";
import { leggiModulo, messaggioDa } from "@/server/moduli/azioni";
import { importaFoglio, leggiFile, leggiTesto } from "@/server/moduli/importa";
import { PRESET } from "./_lib/preset";
import { DIMENSIONE_MASSIMA, type StatoImportaFoglio } from "./tipi";

const schema = z.object({
  preset: campo.scelta(PRESET, { obbligatorio: "Scegli che cosa importi." }),
  modo: campo.scelta(["prova", "importa"] as const),
  testo: campo.testo({ massimo: DIMENSIONE_MASSIMA }),
});

export async function importaFoglioAzione(_prima: StatoImportaFoglio, dati: FormData): Promise<StatoImportaFoglio> {
  const utente = await richiediInterno();
  const letto = leggiModulo(dati, schema);
  if (!letto.ok) return letto.stato;
  const { preset, testo } = letto.dati;
  const prova = letto.dati.modo !== "importa";
  const valore = dati.get("file");
  const file = valore instanceof File && valore.size > 0 ? valore : null;
  if (file && file.size > DIMENSIONE_MASSIMA) {
    return { messaggio: "Il file è troppo grande.", errori: { file: "Il file supera i 4 MB: dividilo in due." }, valori: letto.valori };
  }
  if (!file && !testo) {
    return { messaggio: "Scegli un file oppure incolla le righe del foglio.", errori: { file: "Scegli il file Excel o CSV, oppure incolla le righe qui sotto." }, valori: letto.valori };
  }
  try {
    const righe = file ? (await leggiFile(new Uint8Array(await file.arrayBuffer()), preset)).righe : leggiTesto(testo ?? "");
    const esito = await importaFoglio(utente, preset, righe, prova);
    if (!prova && (esito.conteggi.creati > 0 || (preset === "rubrica" && esito.conteggi.doppioni > 0))) {
      revalidatePath(preset === "prezziario" ? "/cantieri/prezziario" : preset === "movimenti" ? "/cassa" : preset === "rubrica" ? "/rubrica" : preset === "lotti" || preset === "censimento" || preset === "esiti" ? "/aste" : "/mercato", "layout");
    }
    return { esito, origine: file ? file.name : "righe incollate", valori: letto.valori, ok: true };
  } catch (errore) {
    return { messaggio: messaggioDa(errore), valori: letto.valori };
  }
}
