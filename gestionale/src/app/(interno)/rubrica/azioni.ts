"use server";
// Le azioni della rubrica: scheda nuova (con il controllo dei doppioni), modifica, archivio,
// storico dei contatti (aggiungi, togli), collegamenti scritti a mano (aggiungi, togli) e i dati
// riservati (mostra, salva: solo l'amministratore). Ognuna ricomincia da capo: chi è, che cosa ha
// scritto (schema Zod), e scrive con i suoi permessi (comeUtente: le policy valgono sempre).
// Un file "use server" esporta solo funzioni async: forme e stati sono in tipi.ts.
import { revalidatePath } from "next/cache";
import { redirect, RedirectType } from "next/navigation";
import { z } from "zod";
import { campo, type StatoAzione } from "@/lib/moduli";
import { richiediAdmin, richiediInterno } from "@/server/contesto";
import { ErroreDati } from "@/server/db";
import { leggiModulo, messaggioDa } from "@/server/moduli/azioni";
import {
  aggiungiCollegamento,
  aggiungiVoceStorico,
  archiviaContatto,
  creaContatto,
  modificaContatto,
  statoContatto,
  togliCollegamento,
  togliVoceStorico,
} from "@/server/moduli/rubrica";
import { leggiRiservati, salvaRiservati, schemaRiservati } from "@/server/riservati";
import { scriviFlash } from "@/ui/server";
import type { StatoContatto, StatoRiservati } from "./tipi";
import {
  CATEGORIE,
  confermaVoce,
  DATA_ORA,
  eId,
  leggiRiferimento,
  NOMI_RUOLI_COLLEGAMENTO,
  normalizzaSito,
  partitaIvaValida,
  pulisciPartitaIva,
  RUOLI_COLLEGAMENTO,
  TIPI_CONTATTO,
  TIPI_STORICO,
} from "./valori";

/** Dopo un cambio: l'elenco e tutte le schede della rubrica. */
function aggiornaPagine() {
  revalidatePath("/rubrica", "layout");
}

/** La scheda di una persona (solo con un id valido: mai un indirizzo che arriva dal modulo). */
function scheda(id: string, ancora?: string): string {
  if (!eId(id)) return "/rubrica";
  return ancora ? `/rubrica/${id}#${ancora}` : `/rubrica/${id}`;
}

// ---------------------------------------------------------------------------------------------
// Scheda: nuova e modifica

/** Un testo facoltativo trasformato prima del controllo (vuoto resta vuoto). */
function trasformato(trasforma: (testo: string) => string, schema: z.ZodType) {
  return z.preprocess((v) => (typeof v === "string" && v.trim() !== "" ? trasforma(v.trim()) : v), schema);
}

/** Sito e LinkedIn: «www.esempio.it» va bene come «https://www.esempio.it». */
const indirizzoWeb = trasformato(normalizzaSito, campo.link()).refine(
  (v) => typeof v !== "string" || v.length <= 300,
  "Al massimo 300 caratteri.",
) as z.ZodType<string | undefined>;

/** Le caselle con lo stesso nome arrivano come elenco; una sola come testo; nessuna come assente. */
const categorie = z.preprocess(
  (v) => (v === undefined ? [] : Array.isArray(v) ? v : [v]),
  z.array(z.enum(CATEGORIE, { error: "Categoria non valida: scegli tra quelle dell'elenco." })),
);

const campiContatto = {
  tipo: campo.scelta(TIPI_CONTATTO, { obbligatorio: "Scegli se è una persona o una società." }),
  nome: campo.testo({ obbligatorio: "Scrivi il nome: nome e cognome, o la ragione sociale.", massimo: 160 }),
  categorie,
  telefono: campo
    .testo({ massimo: 40 })
    .refine((v) => v === undefined || /\d/.test(v), "Scrivi un numero di telefono, per esempio +39 000 000 0000."),
  email: campo.email(),
  pec: campo.email(),
  sito: indirizzoWeb,
  linkedin: indirizzoWeb,
  azienda: campo.testo({ massimo: 160 }),
  ruoloAziendale: campo.testo({ massimo: 80 }),
  partitaIva: trasformato(pulisciPartitaIva, campo.testo({ massimo: 20 })).refine(
    (v) => typeof v !== "string" || partitaIvaValida(v),
    "Partita IVA non valida: 11 cifre, controlla di averle scritte tutte giuste.",
  ) as z.ZodType<string | undefined>,
  codiceDestinatario: trasformato((v) => v.toUpperCase(), campo.testo({ massimo: 7 })).refine(
    (v) => typeof v !== "string" || /^[A-Z0-9]{7}$/.test(v),
    "Il codice destinatario ha 7 caratteri, lettere e cifre (per esempio 0000000).",
  ) as z.ZodType<string | undefined>,
  indirizzo: campo.testo({ massimo: 200 }),
  cap: trasformato((v) => v.toUpperCase(), campo.testo({ massimo: 10 })).refine(
    (v) => typeof v !== "string" || /^[0-9A-Z -]{3,10}$/.test(v),
    "CAP non valido: per l'Italia 5 cifre, per esempio 09100.",
  ) as z.ZodType<string | undefined>,
  comune: campo.testo({ massimo: 80 }),
  provincia: campo.testo({ massimo: 40 }),
  nazione: trasformato((v) => v.toUpperCase(), campo.testo({ massimo: 2 })).refine(
    (v) => typeof v !== "string" || /^[A-Z]{2}$/.test(v),
    "La nazione si scrive con le due lettere del codice: IT, FR, DE…",
  ) as z.ZodType<string | undefined>,
  nazionalita: campo.testo({ massimo: 60 }),
  note: campo.testo({ massimo: 8000 }),
};

const schemaNuovo = z.object({ ...campiContatto, ancheSeDoppione: campo.casella() });
const schemaModifica = z.object({ contatto: campo.id({ obbligatorio: "Contatto mancante: riapri la scheda e riprova." }), ...campiContatto });

const PER_DOPPIONE = { email: "la stessa email", telefono: "lo stesso telefono", nome: "lo stesso nome" } as const;

export async function creaContattoAzione(_prima: StatoContatto, dati: FormData): Promise<StatoContatto> {
  const utente = await richiediInterno();
  const letto = leggiModulo(dati, schemaNuovo);
  if (!letto.ok) return letto.stato;
  const { ancheSeDoppione, ...d } = letto.dati;
  let esito;
  try {
    esito = await creaContatto(utente, d, { ancheSeDoppione });
  } catch (errore) {
    return { messaggio: messaggioDa(errore), valori: letto.valori };
  }
  if (esito.esito === "doppione") {
    const { doppione } = esito;
    return {
      messaggio: `«${doppione.nome}» è già in rubrica, con ${PER_DOPPIONE[doppione.per]}${doppione.archiviato ? " (è tra gli archiviati)" : ""}.`,
      valori: letto.valori,
      doppione,
    };
  }
  aggiornaPagine();
  await scriviFlash({ tipo: "successo", testo: `${esito.nome} aggiunto alla rubrica.` });
  redirect(scheda(esito.id));
}

export async function modificaContattoAzione(_prima: StatoContatto, dati: FormData): Promise<StatoContatto> {
  const utente = await richiediInterno();
  const letto = leggiModulo(dati, schemaModifica);
  if (!letto.ok) return letto.stato;
  const { contatto, ...d } = letto.dati;
  let esito;
  try {
    esito = await modificaContatto(utente, contatto, d);
  } catch (errore) {
    return { messaggio: messaggioDa(errore), valori: letto.valori };
  }
  aggiornaPagine();
  await scriviFlash({ tipo: "successo", testo: `Scheda di ${esito.nome} salvata.` });
  redirect(scheda(contatto));
}

const schemaArchivio = z.object({
  contatto: campo.id({ obbligatorio: "Contatto mancante." }),
  archiviato: campo.casella(),
});

/** Archivia o rimette in rubrica (comando della scheda, con conferma). */
export async function archiviaContattoAzione(dati: FormData): Promise<void> {
  const utente = await richiediInterno();
  const letto = leggiModulo(dati, schemaArchivio);
  if (!letto.ok) {
    await scriviFlash({ tipo: "errore", testo: letto.stato.messaggio ?? "Comando non valido." });
    redirect("/rubrica", RedirectType.replace);
  }
  const { contatto, archiviato } = letto.dati;
  try {
    const esito = await archiviaContatto(utente, contatto, archiviato);
    await scriviFlash(
      archiviato
        ? {
            tipo: "successo",
            testo: `${esito.nome} archiviato.`,
            dettaglio: "Non compare più nella rubrica di lavoro; storico e collegamenti restano. Si rimette in rubrica da qui.",
          }
        : { tipo: "successo", testo: `${esito.nome} è di nuovo in rubrica.` },
    );
  } catch (errore) {
    await scriviFlash({ tipo: "errore", testo: messaggioDa(errore) });
  }
  aggiornaPagine();
  redirect(scheda(contatto), RedirectType.replace);
}

// ---------------------------------------------------------------------------------------------
// Storico dei contatti

const schemaVoce = z.object({
  contatto: campo.id({ obbligatorio: "Contatto mancante: riapri la scheda e riprova." }),
  tipo: campo.scelta(TIPI_STORICO, { obbligatorio: "Scegli com'è andata: chiamata, messaggio, email, incontro…" }),
  testo: campo.testo({ obbligatorio: "Scrivi che cosa vi siete detti, anche in due parole.", massimo: 4000 }),
  quando: campo
    .testo({ massimo: 19 })
    .refine((v) => v === undefined || DATA_ORA.test(v), "Scrivi data e ora valide, oppure lascia vuoto per «adesso»."),
  riferimento: campo
    .testo({ massimo: 60 })
    .refine((v) => v === undefined || leggiRiferimento(v) !== null, "Scegli un immobile, un'operazione o un cantiere dell'elenco."),
});

/** Una voce nello storico, dalla scheda (anche dal telefono, subito dopo la chiamata). */
export async function aggiungiVoceAzione(_prima: StatoAzione, dati: FormData): Promise<StatoAzione> {
  const utente = await richiediInterno();
  const letto = leggiModulo(dati, schemaVoce);
  if (!letto.ok) return letto.stato;
  const d = letto.dati;
  try {
    await aggiungiVoceStorico(utente, {
      contattoId: d.contatto,
      tipo: d.tipo,
      testo: d.testo,
      quando: d.quando,
      riferimento: leggiRiferimento(d.riferimento),
    });
  } catch (errore) {
    return { messaggio: messaggioDa(errore), valori: letto.valori };
  }
  aggiornaPagine();
  return { ok: true, conferma: confermaVoce(d.tipo) };
}

const schemaTogliVoce = z.object({
  voce: campo.id({ obbligatorio: "Voce mancante." }),
  contatto: campo.id({ obbligatorio: "Contatto mancante." }),
});

/** Toglie una voce scritta per sbaglio (con conferma). */
export async function togliVoceAzione(dati: FormData): Promise<void> {
  const utente = await richiediInterno();
  const letto = leggiModulo(dati, schemaTogliVoce);
  if (!letto.ok) {
    await scriviFlash({ tipo: "errore", testo: letto.stato.messaggio ?? "Comando non valido." });
    redirect("/rubrica", RedirectType.replace);
  }
  try {
    await togliVoceStorico(utente, letto.dati.voce);
    await scriviFlash({ tipo: "successo", testo: "Voce tolta dallo storico." });
  } catch (errore) {
    await scriviFlash({ tipo: "errore", testo: messaggioDa(errore) });
  }
  aggiornaPagine();
  redirect(scheda(letto.dati.contatto, "storico"), RedirectType.replace);
}

// ---------------------------------------------------------------------------------------------
// Collegamenti scritti a mano

const schemaCollegamento = z.object({
  contatto: campo.id({ obbligatorio: "Contatto mancante: riapri la scheda e riprova." }),
  // «collegaA» e non «riferimento»: il campo ha un id diverso dal «Riguarda» dello storico (tipi.ts).
  collegaA: campo
    .testo({ obbligatorio: "Scegli l'immobile, l'operazione o il cantiere.", massimo: 60 })
    .refine((v) => leggiRiferimento(v) !== null, "Scegli un immobile, un'operazione o un cantiere dell'elenco."),
  ruolo: campo.scelta(RUOLI_COLLEGAMENTO, { obbligatorio: "Scegli il ruolo della persona." }),
  note: campo.testo({ massimo: 1000 }),
});

export async function aggiungiCollegamentoAzione(_prima: StatoAzione, dati: FormData): Promise<StatoAzione> {
  const utente = await richiediInterno();
  const letto = leggiModulo(dati, schemaCollegamento);
  if (!letto.ok) return letto.stato;
  const d = letto.dati;
  const riferimento = leggiRiferimento(d.collegaA);
  if (!riferimento) return { errori: { collegaA: "Scegli un immobile, un'operazione o un cantiere dell'elenco." }, valori: letto.valori };
  let esito;
  try {
    esito = await aggiungiCollegamento(utente, { contattoId: d.contatto, riferimento, ruolo: d.ruolo, note: d.note });
  } catch (errore) {
    return { messaggio: messaggioDa(errore), valori: letto.valori };
  }
  aggiornaPagine();
  return { ok: true, conferma: `Collegato a ${esito.codice} come ${NOMI_RUOLI_COLLEGAMENTO[d.ruolo].toLowerCase()}.` };
}

const schemaTogliCollegamento = z.object({
  collegamento: campo.id({ obbligatorio: "Collegamento mancante." }),
  contatto: campo.id({ obbligatorio: "Contatto mancante." }),
});

export async function togliCollegamentoAzione(dati: FormData): Promise<void> {
  const utente = await richiediInterno();
  const letto = leggiModulo(dati, schemaTogliCollegamento);
  if (!letto.ok) {
    await scriviFlash({ tipo: "errore", testo: letto.stato.messaggio ?? "Comando non valido." });
    redirect("/rubrica", RedirectType.replace);
  }
  try {
    const esito = await togliCollegamento(utente, letto.dati.collegamento);
    await scriviFlash({ tipo: "successo", testo: esito.codice ? `Collegamento con ${esito.codice} tolto.` : "Collegamento tolto." });
  } catch (errore) {
    await scriviFlash({ tipo: "errore", testo: messaggioDa(errore) });
  }
  aggiornaPagine();
  redirect(scheda(letto.dati.contatto, "collegamenti"), RedirectType.replace);
}

// ---------------------------------------------------------------------------------------------
// Dati riservati: solo l'amministratore (lo impongono anche riservati.ts e la policy del database)

/** Senza la chiave di cifratura i dati riservati non si leggono né si scrivono: lo si dice chiaro. */
function messaggioRiservati(errore: unknown): string {
  if (errore instanceof Error && errore.message.startsWith("Manca GESTIONALE_CHIAVI_CIFRATURA")) {
    return "La chiave di cifratura non è configurata: i dati riservati non si possono leggere né salvare finché non c'è.";
  }
  return messaggioDa(errore);
}

const schemaMostra = z.object({ contatto: campo.id({ obbligatorio: "Contatto mancante." }) });

/**
 * Decifra i dati riservati per mostrarli (o per modificarli): la lettura finisce nel registro
 * attività (leggiRiservati). Il valore torna solo al componente che l'ha chiesto, non alla pagina.
 */
export async function rivelaRiservatiAzione(_prima: StatoRiservati, dati: FormData): Promise<StatoRiservati> {
  const utente = await richiediAdmin();
  const letto = leggiModulo(dati, schemaMostra);
  if (!letto.ok) return letto.stato;
  try {
    const riservati = await leggiRiservati(utente, letto.dati.contatto);
    return { ok: true, rivelati: riservati ?? { codiceFiscale: null, iban: null, documento: null } };
  } catch (errore) {
    return { messaggio: messaggioRiservati(errore) };
  }
}

/** Vuoto = da cancellare (null); il resto lo controlla lo schema di riservati.ts. */
function vuotoComeNull(trasforma: (testo: string) => string = (t) => t) {
  return (v: unknown) => {
    if (v === undefined || v === null) return null;
    if (typeof v !== "string") return v;
    const pulito = trasforma(v.trim());
    return pulito === "" ? null : pulito;
  };
}

const schemaSalvaRiservati = z.object({
  contatto: campo.id({ obbligatorio: "Contatto mancante: riapri la scheda e riprova." }),
  codiceFiscale: z.preprocess(
    vuotoComeNull((t) => t.replace(/\s+/g, "")),
    schemaRiservati.shape.codiceFiscale,
  ),
  iban: z.preprocess(vuotoComeNull(), schemaRiservati.shape.iban),
  documento: z.preprocess(vuotoComeNull(), z.string().max(500, "Al massimo 500 caratteri.").nullable()),
});

/** Cifra e salva i dati riservati; un campo vuoto cancella quel dato. Resta sulla scheda. */
export async function salvaRiservatiAzione(_prima: StatoRiservati, dati: FormData): Promise<StatoRiservati> {
  const utente = await richiediAdmin();
  const letto = leggiModulo(dati, schemaSalvaRiservati);
  if (!letto.ok) return letto.stato;
  const { contatto, ...riservati } = letto.dati;
  try {
    const persona = await statoContatto(utente, contatto);
    if (!persona) throw new ErroreDati("non_trovato", "Contatto non trovato.");
    if (persona.anonimizzato) throw new ErroreDati("regola", "I dati di questa persona sono stati cancellati: i dati riservati non si salvano più.");
    await salvaRiservati(utente, contatto, riservati);
  } catch (errore) {
    return { messaggio: messaggioRiservati(errore), valori: letto.valori };
  }
  aggiornaPagine();
  const vuoti = !riservati.codiceFiscale && !riservati.iban && !riservati.documento;
  return { ok: true, conferma: vuoti ? "Dati riservati cancellati." : "Dati riservati salvati, cifrati." };
}
