// Gli aiuti comuni alle azioni dei moduli (i file "use server" delle pagine):
// - leggiModulo: dal FormData a un oggetto controllato da uno schema Zod, con l'errore di ogni
//   campo in italiano e i valori da rimettere nel modulo;
// - messaggioDa: qualunque errore diventa un messaggio uniforme (mai tabelle, query, dettagli).
//
// Lo schema tipico di un'azione:
//
//   export async function salvaAnnuncio(_prima: StatoAzione, dati: FormData): Promise<StatoAzione> {
//     const utente = await richiediInterno();               // sempre: anche se la pagina l'ha già fatto
//     const letto = leggiModulo(dati, schemaAnnuncio);
//     if (!letto.ok) return letto.stato;
//     try {
//       await salvaNelDb(utente, letto.dati);                 // con comeUtente: valgono le policy
//     } catch (errore) {
//       return { messaggio: messaggioDa(errore), valori: letto.valori };
//     }
//     await scriviFlash({ tipo: "successo", testo: "Annuncio salvato" });
//     redirect("/mercato");
//   }
import "server-only";
import { unstable_rethrow } from "next/navigation";
import { z } from "zod";
import type { StatoAzione } from "@/lib/moduli";
import { ErroreDati, traduciErrore } from "../db/errori";
import { ParametriMancanti } from "../parametri";

const NASCOSTI = /^\$ACTION_/;
const MASSIMO_CAMPO = 20_000;
/**
 * Nomi di campo che su un oggetto JavaScript toccano il prototipo (ASVS V15.3.6): «__proto__»
 * con due valori renderebbe un elenco il prototipo dei campi. Nessun modulo li usa: si scartano.
 */
const NOMI_VIETATI = new Set(["__proto__", "constructor", "prototype"]);

/**
 * I campi di testo di un modulo: un valore per nome, più valori (caselle con lo stesso nome)
 * come elenco. I file restano fuori: si leggono a parte con dati.get().
 */
export function campiDa(dati: FormData): Record<string, string | string[]> {
  // Senza prototipo: un campo che si chiama come un metodo degli oggetti («toString»,
  // «hasOwnProperty») resta un campo qualunque e i campi non ereditano niente.
  const campi: Record<string, string | string[]> = Object.create(null);
  for (const nome of new Set(dati.keys())) {
    if (NASCOSTI.test(nome) || NOMI_VIETATI.has(nome)) continue;
    const valori = dati
      .getAll(nome)
      .filter((v): v is string => typeof v === "string")
      .map((v) => v.slice(0, MASSIMO_CAMPO));
    if (valori.length === 1) campi[nome] = valori[0] as string;
    else if (valori.length > 1) campi[nome] = valori;
  }
  return campi;
}

/** I valori da rimettere nel modulo dopo un errore (solo testo, un valore per campo). */
function valoriDa(campi: Record<string, string | string[]>): Record<string, string> {
  const valori: Record<string, string> = {};
  for (const [nome, valore] of Object.entries(campi)) {
    // Le password non tornano mai indietro.
    if (/password|attuale|conferma/i.test(nome)) continue;
    valori[nome] = Array.isArray(valore) ? valore.join("\n") : valore;
  }
  return valori;
}

export type Letto<T> = { ok: true; dati: T; valori: Record<string, string> } | { ok: false; stato: StatoAzione };

/** Controlla il modulo con lo schema: i dati puliti, oppure lo stato con gli errori per campo. */
export function leggiModulo<S extends z.ZodType>(dati: FormData, schema: S, extra: Record<string, unknown> = {}): Letto<z.output<S>> {
  const campi = campiDa(dati);
  const valori = valoriDa(campi);
  const esito = schema.safeParse({ ...campi, ...extra });
  if (esito.success) return { ok: true, dati: esito.data, valori };
  const errori: Record<string, string> = {};
  let generale: string | undefined;
  for (const problema of esito.error.issues) {
    const nome = problema.path.map(String).join(".");
    if (!nome) generale ??= problema.message;
    else errori[nome] ??= problema.message;
  }
  return {
    ok: false,
    stato: { messaggio: generale ?? "Controlla i campi segnati.", errori, valori },
  };
}

/**
 * Il messaggio da mostrare per un errore. redirect() e notFound() passano (sono errori di Next);
 * gli errori del database diventano messaggi uniformi; quelli inattesi finiscono nei log del
 * server con il solo nome, mai con i dati.
 */
export function messaggioDa(errore: unknown): string {
  unstable_rethrow(errore);
  if (errore instanceof ParametriMancanti) return errore.message;
  if (errore instanceof z.ZodError) return errore.issues[0]?.message ?? "Dati non validi.";
  const tradotto = traduciErrore(errore);
  if (!(errore instanceof ErroreDati) && tradotto.codice === "sconosciuto") {
    console.error("[azione]", errore instanceof Error ? errore.name : typeof errore);
  }
  return tradotto.message;
}
