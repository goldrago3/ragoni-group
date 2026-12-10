"use server";
// Le azioni dei parametri: una versione nuova di un gruppo, prima mostrata (differenze e controlli)
// e poi salvata. Si salva solo ciò che si è visto: l'impronta dell'anteprima deve coincidere.
import { createHash } from "node:crypto";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { formatoData } from "@/lib/formato";
import { richiediAdmin } from "@/server/contesto";
import { leggiModulo, messaggioDa } from "@/server/moduli/azioni";
import { creaVersioneParametri, storicoParametri } from "@/server/moduli/impostazioni";
import { scriviFlash } from "@/ui/server";
import { eGruppoNoto, formaDi } from "./forme";
import type { Anteprima, StatoVersione } from "./tipi";
import {
  controllaData,
  controllaVersione,
  differenze,
  nomiDeiCampi,
  prossimaVersione,
  schemaVersione,
  testoCanonico,
  valoreDa,
  versioneInVigore,
} from "./valori";

const CHIAVE = /^[a-z][a-z0-9_]{0,59}$/;

export async function versioneAzione(_prima: StatoVersione, dati: FormData): Promise<StatoVersione> {
  const utente = await richiediAdmin();
  const chiave = String(dati.get("chiave") ?? "");
  if (!CHIAVE.test(chiave)) return { messaggio: "Gruppo di parametri non valido: riapri la pagina e riprova." };

  let storico: Awaited<ReturnType<typeof storicoParametri>>;
  try {
    storico = await storicoParametri(utente, chiave);
  } catch (errore) {
    return { messaggio: messaggioDa(errore) };
  }
  const { oggi, versioni } = storico;
  if (versioni.length === 0 && !eGruppoNoto(chiave)) return { messaggio: "Gruppo di parametri non trovato." };
  const inVigore = versioneInVigore(versioni, oggi);
  const base = inVigore ?? prossimaVersione(versioni, oggi) ?? versioni[0] ?? null;
  const forma = formaDi(chiave, base?.valore);

  const nomiInviati = [...new Set(dati.keys())];
  const letto = leggiModulo(dati, schemaVersione(forma.campi, nomiInviati));
  if (!letto.ok) return { ...letto.stato, nomi: nomiDeiCampi(forma.campi, letto.stato.valori ?? {}) };

  const campi = letto.dati as Record<string, unknown>;
  const validoDal = String(campi.validoDal);
  const nota = String(campi.nota);
  const valore = valoreDa(forma.campi, campi, nomiInviati, base?.valore);
  const nomi = nomiDeiCampi(forma.campi, letto.valori);

  const motore = controllaVersione(forma.controllo, valore, validoDal);
  const data = controllaData(validoDal, oggi, versioni);
  const { cambi, invariati } = differenze(forma.campi, inVigore?.valore, valore);
  const errori = [...data.errori, ...motore.errori];
  const avvisi = [...data.avvisi, ...motore.avvisi];
  if (cambi.length === 0 && inVigore) {
    // Stessi valori: ha senso solo per confermare come veri i valori di esempio.
    if (inVigore.esempio) avvisi.push("I valori restano quelli di esempio: salvando diventano i valori veri del gruppo.");
    else errori.push("Nessun valore cambia rispetto alla versione in vigore: non serve una versione nuova.");
  }

  const impronta = createHash("sha256").update(testoCanonico({ chiave, valore, validoDal, nota })).digest("hex");
  const anteprima: Anteprima = { cambi, invariati, errori, avvisi, impronta, validoDal, primaVersione: inVigore === null };

  if (campi.intento !== "salva") return { valori: letto.valori, anteprima, nomi };
  if (campi.controllo !== impronta) {
    return { valori: letto.valori, anteprima, nomi, messaggio: "I valori sono cambiati dopo l'anteprima: controlla le differenze qui sotto e salva di nuovo." };
  }
  if (errori.length > 0) return { valori: letto.valori, anteprima, nomi, messaggio: "La versione non si può salvare: correggi gli errori segnati." };

  try {
    await creaVersioneParametri(utente, { chiave, valore, validoDal, nota });
  } catch (errore) {
    return { valori: letto.valori, anteprima, nomi, messaggio: messaggioDa(errore) };
  }
  // I parametri entrano nei conti di tutto il gestionale e nella striscia «Parametri di esempio».
  revalidatePath("/", "layout");
  await scriviFlash({ tipo: "successo", testo: `Versione nuova di «${forma.nome}» salvata: vale dal ${formatoData(validoDal)}.`, dettaglio: nota });
  redirect(`/impostazioni/parametri/${chiave}`);
}
