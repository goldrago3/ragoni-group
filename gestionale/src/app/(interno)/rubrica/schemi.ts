// Gli schemi dei moduli della rubrica: che cosa si accetta da chi scrive, pulito come lo vuole il
// database (email minuscole, partita IVA senza «IT», codici in maiuscolo) e con un messaggio che
// dice come correggere. Stanno qui, e non in azioni.ts, perché un file "use server" esporta solo
// funzioni asincrone e perché così si provano da soli (schemi.test.ts). Le regole del codice
// fiscale e dell'IBAN sono quelle di src/server/riservati.ts, riusate: una regola sola.
import { z } from "zod";
import { campo } from "@/lib/moduli";
import { schemaRiservati } from "@/server/riservati";
import { CATEGORIE, dataOraValida, eCategoria, leggiDestinazione, RUOLI_COLLEGAMENTO, telefonoValido, TIPI_CONTATTO, TIPI_STORICO } from "./valori";

const PERSONA_MANCANTE = "Persona mancante: riapri la scheda e riprova.";
const TELEFONO_SBAGLIATO = "Scrivi solo il numero, da 6 a 15 cifre: per esempio +39 333 1234567.";
const QUANDO_SBAGLIATO = "Scrivi una data e un'ora vere, per esempio 10/12/2026 15:30.";
const SCEGLI_DALL_ELENCO = "Scegli dall'elenco.";

/** Un campo vuoto vale «non compilato», mai stringa vuota. */
function vuotoComeAssente(valore: unknown): unknown {
  return typeof valore === "string" && valore.trim() === "" ? undefined : valore;
}

/** Un testo facoltativo con una forma precisa (partita IVA, CAP…), pulito prima del controllo. */
function formato(pulisci: (valore: string) => string, regola: RegExp, messaggio: string) {
  return z.preprocess(
    (valore) => {
      if (typeof valore !== "string") return valore;
      const pulito = pulisci(valore);
      return pulito === "" ? undefined : pulito;
    },
    z.string({ error: messaggio }).regex(regola, messaggio).optional(),
  );
}

/**
 * Le caselle «categorie»: nessuna, una o più; si tengono nell'ordine dell'elenco e senza doppioni.
 * L'errore sta sul campo intero (non su «categorie.0»), così il modulo lo mostra sotto le caselle.
 */
const categorie = z
  .preprocess((valore) => (valore === undefined ? [] : Array.isArray(valore) ? valore : [valore]), z.array(z.string()))
  .refine((scelte) => scelte.every(eCategoria), "Scegli le categorie dall'elenco.")
  .transform((scelte) => CATEGORIE.filter((c) => scelte.includes(c)));

const email = campo.email().transform((valore) => valore?.toLowerCase());

/** I campi di una persona o di una società, uguali per il nuovo contatto e per la modifica. */
const campiContatto = {
  tipo: campo.scelta(TIPI_CONTATTO, { obbligatorio: "Scegli se è una persona o una società." }),
  nome: campo.testo({ obbligatorio: "Scrivi nome e cognome, o la ragione sociale.", massimo: 160 }),
  categorie,
  telefono: z.preprocess(
    vuotoComeAssente,
    z.string({ error: TELEFONO_SBAGLIATO }).trim().max(40, "Al massimo 40 caratteri.").refine(telefonoValido, TELEFONO_SBAGLIATO).optional(),
  ),
  email,
  pec: email,
  sito: campo.link(),
  linkedin: campo.link(),
  azienda: campo.testo({ massimo: 160 }),
  ruoloAziendale: campo.testo({ massimo: 80 }),
  partitaIva: formato((v) => v.replace(/\s+/g, "").replace(/^IT/i, ""), /^\d{11}$/, "La partita IVA ha 11 cifre, per esempio 01234567890."),
  codiceDestinatario: formato((v) => v.trim().toUpperCase(), /^[A-Z0-9]{7}$/, "Il codice destinatario ha 7 caratteri, lettere e cifre."),
  indirizzo: campo.testo({ massimo: 200 }),
  cap: formato((v) => v.trim().toUpperCase(), /^[0-9A-Z -]{3,10}$/, "Scrivi un CAP valido, per esempio 09100."),
  comune: campo.testo({ massimo: 80 }),
  provincia: campo.testo({ massimo: 40 }),
  // Vuota = Italia, come il predefinito della tabella.
  nazione: z.preprocess(
    (valore) => (typeof valore === "string" && valore.trim() !== "" ? valore.trim().toUpperCase() : "IT"),
    z.string().regex(/^[A-Z]{2}$/, "La nazione si scrive con il codice di due lettere, per esempio IT o FR."),
  ),
  nazionalita: campo.testo({ massimo: 60 }),
  note: campo.testo({ massimo: 8000 }),
};

export const schemaContatto = z.object(campiContatto);

export const schemaModificaContatto = z.object({ contatto: campo.id({ obbligatorio: PERSONA_MANCANTE }), ...campiContatto });

export type DatiModuloContatto = z.output<typeof schemaContatto>;

export const schemaStorico = z.object({
  contatto: campo.id({ obbligatorio: PERSONA_MANCANTE }),
  tipo: campo.scelta(TIPI_STORICO, { obbligatorio: "Scegli com'è andato: chiamata, messaggio, email…" }),
  testo: campo.testo({ obbligatorio: "Scrivi che cosa vi siete detti, anche in due parole.", massimo: 4000 }),
  // Vuoto = adesso. Ora di Roma, come la scrive il selettore del telefono.
  quando: z.preprocess(vuotoComeAssente, z.string({ error: QUANDO_SBAGLIATO }).refine(dataOraValida, QUANDO_SBAGLIATO).optional()),
  riguarda: z.preprocess(vuotoComeAssente, z.string({ error: SCEGLI_DALL_ELENCO }).refine((v) => leggiDestinazione(v) !== null, SCEGLI_DALL_ELENCO).optional()),
});

export const schemaCollega = z.object({
  contatto: campo.id({ obbligatorio: PERSONA_MANCANTE }),
  destinazione: z.preprocess(
    vuotoComeAssente,
    z.string({ error: "Scegli l'immobile, l'operazione o il cantiere." }).refine((v) => leggiDestinazione(v) !== null, SCEGLI_DALL_ELENCO),
  ),
  ruolo: campo.scelta(RUOLI_COLLEGAMENTO, { obbligatorio: "Scegli il ruolo della persona." }),
  note: campo.testo({ massimo: 1000 }),
});

/** Un campo riservato lasciato vuoto cancella il dato (salvaRiservati riceve null). */
function nullSeVuoto(valore: unknown): unknown {
  return valore === undefined || (typeof valore === "string" && valore.trim() === "") ? null : valore;
}

export const schemaRiservatiModulo = z.object({
  contatto: campo.id({ obbligatorio: PERSONA_MANCANTE }),
  codiceFiscale: z.preprocess(nullSeVuoto, schemaRiservati.shape.codiceFiscale),
  iban: z.preprocess(nullSeVuoto, schemaRiservati.shape.iban),
  documento: z.preprocess(nullSeVuoto, z.string().trim().max(500, "Al massimo 500 caratteri.").nullable()),
});

export const schemaContattoId = z.object({ contatto: campo.id({ obbligatorio: PERSONA_MANCANTE }) });

export const schemaArchivia = z.object({
  contatto: campo.id({ obbligatorio: PERSONA_MANCANTE }),
  archivia: campo.scelta(["si", "no"] as const, { obbligatorio: "Comando non valido: riapri la scheda e riprova." }),
});

export const schemaVoceStorico = z.object({
  contatto: campo.id({ obbligatorio: PERSONA_MANCANTE }),
  voce: campo.id({ obbligatorio: "Voce dello storico mancante: riapri la scheda e riprova." }),
});

export const schemaTogliCollegamento = z.object({
  contatto: campo.id({ obbligatorio: PERSONA_MANCANTE }),
  collegamento: campo.id({ obbligatorio: "Collegamento mancante: riapri la scheda e riprova." }),
});
