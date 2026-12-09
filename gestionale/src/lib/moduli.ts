// I moduli delle pagine: lo stato dopo l'invio (useActionState) e i campi più comuni come
// schemi Zod che leggono i valori come li scrive una persona: «185.000», «4,75» nel campo
// percentuale, una casella spuntata, una data del selettore. Vale nel server (le azioni
// controllano sempre i dati con questi schemi) e nel browser (tipi): nessuna dipendenza dal server.
//
//   const schema = z.object({
//     prezzo: campo.importo({ obbligatorio: "Scrivi il prezzo richiesto." }),
//     provvigione: campo.percentuale(),        // «4,75» → 0.0475
//     quando: campo.data(),                     // facoltativa
//     note: campo.testo({ massimo: 2000 }),     // facoltativo
//     libero: campo.casella(),
//   });
import { z } from "zod";
import { leggiNumero } from "./formato";

/** Lo stato di un modulo dopo l'invio. Vuoto all'inizio. */
export interface StatoAzione {
  /** Un errore generale, in cima al modulo (di solito dal database: permesso, doppione…). */
  messaggio?: string;
  /** Errore per campo: nome del campo → che cosa non va e come si corregge. */
  errori?: Record<string, string>;
  /** I valori inviati, per riempire di nuovo il modulo dopo un errore. */
  valori?: Record<string, string>;
  /** Fatto, senza cambiare pagina (per esempio una nota aggiunta in fondo all'elenco). */
  ok?: boolean;
  /** Che cosa è stato fatto, quando ok: «Nota aggiunta». */
  conferma?: string;
}

export const STATO_VUOTO: StatoAzione = {};

/** Un campo lasciato vuoto vale «non compilato», mai stringa vuota né zero. */
function vuotoComeAssente(valore: unknown): unknown {
  return typeof valore === "string" && valore.trim() === "" ? undefined : valore;
}

function comeNumero(valore: unknown): unknown {
  if (typeof valore !== "string") return valore;
  if (valore.trim() === "") return undefined;
  const numero = leggiNumero(valore);
  // Un testo che non è un numero resta testo: Zod dirà «scrivi un numero».
  return numero ?? valore;
}

interface Obbligo {
  /** Messaggio se manca: con questo il campo è obbligatorio. */
  obbligatorio?: string;
}

interface OpzioniTesto extends Obbligo {
  massimo?: number;
  minimo?: number;
}

interface OpzioniNumero extends Obbligo {
  minimo?: number;
  massimo?: number;
}

/** Lo schema di un campo: obbligatorio se c'è il messaggio, altrimenti può mancare. */
export type Schema<O, T> = O extends { obbligatorio: string } ? z.ZodType<T, unknown> : z.ZodType<T | undefined, unknown>;

/**
 * Il messaggio di un valore assente o del tipo sbagliato. Va dato al tipo di base: Zod non usa
 * il messaggio di z.preprocess per gli errori dello schema interno.
 */
function errore(obbligatorio: string | undefined, sbagliato: string) {
  return { error: (problema: { input?: unknown }) => (problema.input === undefined ? (obbligatorio ?? sbagliato) : sbagliato) };
}

/** Obbligatorio o facoltativo, con la pulizia del valore prima del controllo. */
function forma<O extends Obbligo, T>(opzioni: O | undefined, pulisci: (v: unknown) => unknown, base: z.ZodType<T>): Schema<O, T> {
  const schema = opzioni?.obbligatorio ? z.preprocess(pulisci, base) : z.preprocess(pulisci, base.optional());
  return schema as unknown as Schema<O, T>;
}

function testo<O extends OpzioniTesto>(opzioni?: O): Schema<O, string> {
  const { obbligatorio, massimo = 500, minimo } = opzioni ?? {};
  let base = z.string(errore(obbligatorio, "Scrivi un testo.")).trim().max(massimo, `Al massimo ${massimo} caratteri.`);
  if (minimo) base = base.min(minimo, `Almeno ${minimo} caratteri.`);
  return forma(opzioni, vuotoComeAssente, base);
}

function numeroCon<O extends OpzioniNumero>(opzioni: O | undefined, decimali: number | null, messaggio: string, predefiniti: OpzioniNumero = {}): Schema<O, number> {
  const { obbligatorio, minimo, massimo } = { ...predefiniti, ...opzioni };
  let base: z.ZodType<number> = z.number(errore(obbligatorio, messaggio)).refine(Number.isFinite, messaggio);
  if (minimo !== undefined) base = base.refine((v) => v >= minimo, `Il valore minimo è ${minimo.toLocaleString("it-IT")}.`);
  if (massimo !== undefined) base = base.refine((v) => v <= massimo, `Il valore massimo è ${massimo.toLocaleString("it-IT")}.`);
  if (decimali !== null) base = base.transform((v) => Math.round(v * 10 ** decimali) / 10 ** decimali);
  return forma(opzioni, comeNumero, base);
}

export const campo = {
  /** Testo su una riga o più righe; vuoto = assente (facoltativo) o errore (obbligatorio). */
  testo,

  /** Importo in euro, al centesimo, mai negativo salvo `minimo` diverso: «185.000», «1.250,50». */
  importo: <O extends OpzioniNumero>(opzioni?: O) =>
    numeroCon(opzioni, 2, "Scrivi un importo in euro, per esempio 185.000 o 1.250,50.", { minimo: 0, massimo: 1_000_000_000 }),

  /** Un numero qualsiasi (superfici, mesi, quantità); `decimali` arrotonda. */
  numero: <O extends OpzioniNumero>(opzioni?: O, decimali: number | null = null) =>
    numeroCon(opzioni, decimali, "Scrivi un numero, per esempio 85 o 12,5."),

  /** Un numero intero (unità, mesi). */
  intero: <O extends OpzioniNumero>(opzioni?: O): Schema<O, number> => {
    const { obbligatorio, minimo, massimo } = opzioni ?? {};
    const messaggio = "Scrivi un numero intero, per esempio 3.";
    let base = z.number(errore(obbligatorio, messaggio)).int(messaggio);
    if (minimo !== undefined) base = base.min(minimo, `Il valore minimo è ${minimo.toLocaleString("it-IT")}.`);
    if (massimo !== undefined) base = base.max(massimo, `Il valore massimo è ${massimo.toLocaleString("it-IT")}.`);
    return forma(opzioni, comeNumero, base);
  },

  /** Percentuale scritta come la legge una persona («4,75» nel campo con «%») e salvata come frazione (0,0475). */
  percentuale: <O extends OpzioniNumero>(opzioni?: O): Schema<O, number> => {
    const { obbligatorio, minimo = 0, massimo = 100 } = opzioni ?? {};
    const messaggio = "Scrivi una percentuale, per esempio 4,75.";
    const base = z
      .number(errore(obbligatorio, messaggio))
      .refine(Number.isFinite, messaggio)
      .refine((v) => v >= minimo && v <= massimo, `La percentuale va da ${minimo} a ${massimo}.`)
      .transform((v) => Math.round(v * 1e6) / 1e8);
    return forma(opzioni, comeNumero, base);
  },

  /** Data dal selettore (AAAA-MM-GG). */
  data: <O extends Obbligo>(opzioni?: O): Schema<O, string> =>
    forma(opzioni, vuotoComeAssente, z.iso.date(errore(opzioni?.obbligatorio, "Scrivi una data valida."))),

  /** Casella: spuntata = true, assente = false. */
  casella: () => z.preprocess((v) => v === "on" || v === "1" || v === "true" || v === true, z.boolean()),

  /** Una scelta tra valori ammessi (Selezione o Scelta). */
  scelta: <const T extends readonly [string, ...string[]], O extends Obbligo = Obbligo>(valori: T, opzioni?: O): Schema<O, T[number]> =>
    forma(opzioni, vuotoComeAssente, z.enum(valori, errore(opzioni?.obbligatorio, "Scegli uno dei valori dell'elenco.")) as unknown as z.ZodType<T[number]>),

  /** L'identificativo di una riga (campo nascosto o selezione). */
  id: <O extends Obbligo>(opzioni?: O): Schema<O, string> =>
    forma(opzioni, vuotoComeAssente, z.uuid(errore(opzioni?.obbligatorio, "Elemento non valido."))),

  /** Un indirizzo web http o https (annunci, avvisi d'asta, profili). */
  link: <O extends Obbligo>(opzioni?: O): Schema<O, string> =>
    forma(
      opzioni,
      vuotoComeAssente,
      z
        .string(errore(opzioni?.obbligatorio, "L'indirizzo deve iniziare con https://."))
        .trim()
        .max(2000, "Indirizzo troppo lungo.")
        .refine((v) => /^https?:\/\/[^\s]+$/i.test(v), "L'indirizzo deve iniziare con https://."),
    ),

  /** Email. */
  email: <O extends Obbligo>(opzioni?: O): Schema<O, string> =>
    forma(opzioni, vuotoComeAssente, z.email(errore(opzioni?.obbligatorio, "Scrivi un'email valida, per esempio nome@esempio.it.")).max(254)),
};
