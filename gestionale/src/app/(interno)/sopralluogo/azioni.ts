"use server";
// Le azioni della modalità sopralluogo. Ognuna ricomincia da capo: solo un interno con la
// seconda verifica (richiediInterno), il modulo controllato con uno schema Zod, la scrittura con
// i permessi di chi chiede (comeUtente nel modulo del server: i sopralluoghi sono solo degli
// interni anche per il database).
//
// - inizia, riapri, elimina: comandi da un modulo normale, tornano con un messaggio;
// - salva il taccuino: chiamata dal telefono a ogni tocco (check list, note, chi c'era), salva
//   solo i pezzi cambiati e risponde con l'ora del salvataggio, senza ricaricare la pagina;
//   senza JavaScript lo stesso modulo salva tutto e torna alla pagina;
// - concludi (o correggi ore e giudizio): modulo con gli errori campo per campo;
// - foto: una alla volta, sempre con il link firmato verso l'archivio (prepara, invio dal
//   browser con l'avanzamento, conferma): la foto si conta solo quando è confermata.
import { revalidatePath } from "next/cache";
import { redirect, RedirectType } from "next/navigation";
import { z } from "zod";
import { campo, type StatoAzione } from "@/lib/moduli";
import { richiediInterno } from "@/server/contesto";
import { confermaCaricamento, preparaCaricamento } from "@/server/documenti";
import { ErroreDati } from "@/server/db";
import { leggiModulo, messaggioDa } from "@/server/moduli/azioni";
import {
  ERRORI_ORE,
  chiudiSopralluogo,
  creaSopralluogo,
  documentoFoto,
  eliminaSopralluogo,
  fotoGiaSalvata,
  ricevutaScaduta,
  riapriSopralluogo,
  salvaTaccuino,
} from "@/server/moduli/sopralluogo";
import { scriviFlash } from "@/ui/server";
import type { EsitoConferma, EsitoTaccuino, PrenotazioneFoto } from "./tipi";
import { CHIAVI_VOCI, ESITI, FORMATO_CAMPO_ORA, GIUDIZI, MASSIMO_NOTA_VOCE, MASSIMO_NOTE, MASSIMO_PRESENTI, eGiudizio, modificheDa } from "./valori";

const ID_SOPRALLUOGO = campo.id({ obbligatorio: "Sopralluogo non riconosciuto: ricarica la pagina." });

/** Le pagine che mostrano i sopralluoghi: la scelta, il sopralluogo, la scheda dell'immobile. */
function aggiorna(sopralluogoId: string | null, beneId: string): void {
  revalidatePath("/sopralluogo");
  if (sopralluogoId) revalidatePath(`/sopralluogo/${sopralluogoId}`);
  revalidatePath(`/immobili/${beneId}`);
}

// ─── Inizio ──────────────────────────────────────────────────────────────────────────────────

const SCHEMA_INIZIO = z.object({
  chiave: campo.id({ obbligatorio: "Modulo scaduto: ricarica la pagina." }),
  bene: campo.id({ obbligatorio: "Immobile non riconosciuto: sceglilo di nuovo." }),
  presenti: campo.testo({ massimo: MASSIMO_PRESENTI }),
});

/** Inizia il sopralluogo adesso e apre la pagina per scattare e segnare la check list. */
export async function iniziaSopralluogoAzione(dati: FormData): Promise<void> {
  const utente = await richiediInterno();
  const letto = leggiModulo(dati, SCHEMA_INIZIO);
  if (!letto.ok) {
    const bene = z.uuid().safeParse(dati.get("bene"));
    await scriviFlash({ tipo: "errore", testo: "Sopralluogo non iniziato", dettaglio: letto.stato.errori?.presenti ?? letto.stato.messaggio });
    redirect(bene.success ? `/sopralluogo/nuovo?bene=${bene.data}` : "/sopralluogo", RedirectType.replace);
  }
  const { chiave, bene, presenti } = letto.dati;
  let id: string;
  let ripreso: boolean;
  try {
    ({ id, ripreso } = await creaSopralluogo(utente, { id: chiave, beneId: bene, presenti }));
  } catch (errore) {
    await scriviFlash({ tipo: "errore", testo: "Sopralluogo non iniziato", dettaglio: messaggioDa(errore) });
    redirect("/sopralluogo", RedirectType.replace);
  }
  aggiorna(id, bene);
  await scriviFlash(
    ripreso
      ? { tipo: "info", testo: "Sopralluogo già in corso", dettaglio: "Qualcuno l'aveva già iniziato su questo immobile: foto e note vanno qui." }
      : { tipo: "successo", testo: "Sopralluogo iniziato", dettaglio: "Scatta le foto e segna la check list: si salva da sé." },
  );
  redirect(`/sopralluogo/${id}`, RedirectType.replace);
}

// ─── Taccuino: check list rapida, note, chi c'era ────────────────────────────────────────────

const SCHEMA_TACCUINO = z.object({
  sopralluogo: ID_SOPRALLUOGO,
  campi: campo.testo({ massimo: 1000 }),
  note: campo.testo({ massimo: MASSIMO_NOTE }),
  presenti: campo.testo({ massimo: MASSIMO_PRESENTI }),
});

/** Le voci della check list rapida: esito_<voce> (uno degli esiti o vuoto) e nota_<voce>. */
const SCHEMA_VOCI = z.object(
  Object.fromEntries(
    CHIAVI_VOCI.flatMap((chiave) => [
      [`esito_${chiave}`, campo.scelta(ESITI)],
      [`nota_${chiave}`, campo.testo({ massimo: MASSIMO_NOTA_VOCE })],
    ]),
  ),
) as unknown as z.ZodType<Record<string, string | undefined>>;

type LettoTaccuino = { ok: true; id: string; aggiornatoIl: string } | { ok: false; stato: StatoAzione };

async function scriviTaccuino(dati: FormData, tutti: boolean): Promise<LettoTaccuino> {
  const utente = await richiediInterno();
  const base = leggiModulo(dati, SCHEMA_TACCUINO);
  if (!base.ok) return base;
  const voci = leggiModulo(dati, SCHEMA_VOCI);
  if (!voci.ok) return voci;
  const { sopralluogo, campi, note, presenti } = base.dati;
  const modifiche = modificheDa(tutti ? "tutti" : campi, { ...voci.dati, note, presenti });
  try {
    const { aggiornatoIl } = await salvaTaccuino(utente, sopralluogo, modifiche);
    return { ok: true, id: sopralluogo, aggiornatoIl };
  } catch (errore) {
    return { ok: false, stato: { messaggio: messaggioDa(errore) } };
  }
}

/** Dal telefono, a ogni modifica: salva solo i campi elencati in «campi» e risponde con l'ora. */
export async function salvaTaccuinoAzione(dati: FormData): Promise<EsitoTaccuino> {
  const esito = await scriviTaccuino(dati, false);
  return esito.ok ? { ok: true, aggiornatoIl: esito.aggiornatoIl } : esito.stato;
}

/** Lo stesso modulo inviato senza JavaScript: salva tutto e torna alla pagina. */
export async function salvaTaccuinoModuloAzione(dati: FormData): Promise<void> {
  const esito = await scriviTaccuino(dati, true);
  const id = z.uuid().safeParse(dati.get("sopralluogo"));
  if (esito.ok) {
    revalidatePath(`/sopralluogo/${esito.id}`);
    await scriviFlash({ tipo: "successo", testo: "Taccuino salvato" });
  } else {
    await scriviFlash({ tipo: "errore", testo: "Taccuino non salvato", dettaglio: esito.stato.messaggio });
  }
  redirect(id.success ? `/sopralluogo/${id.data}` : "/sopralluogo", RedirectType.replace);
}

// ─── Fine, correzione, riapertura, eliminazione ──────────────────────────────────────────────

/** Il campo data e ora del browser («2026-12-10T10:32»), facoltativo. */
const ORA = z.preprocess(
  (v) => (typeof v === "string" && v.trim() === "" ? undefined : v),
  z.string().trim().regex(FORMATO_CAMPO_ORA, "Scrivi giorno e ora, per esempio 10/12/2026 10:30.").optional(),
);

const SCHEMA_CHIUSURA = z.object({
  sopralluogo: ID_SOPRALLUOGO,
  modo: campo.scelta(["concludi", "correggi"], { obbligatorio: "Modulo non riconosciuto: ricarica la pagina." }),
  giudizio: campo.scelta([...GIUDIZI, "dopo"]),
  inizio: ORA,
  fine: ORA,
});

/** Conclude il sopralluogo (adesso o all'ora scritta) col giudizio, o ne corregge ore e giudizio. */
export async function concludiAzione(_prima: StatoAzione, dati: FormData): Promise<StatoAzione> {
  const utente = await richiediInterno();
  const letto = leggiModulo(dati, SCHEMA_CHIUSURA);
  if (!letto.ok) return letto.stato;
  const { sopralluogo, modo, giudizio, inizio, fine } = letto.dati;
  let beneId: string;
  try {
    ({ beneId } = await chiudiSopralluogo(utente, sopralluogo, { modo, giudizio: eGiudizio(giudizio) ? giudizio : null, inizio, fine }));
  } catch (errore) {
    const messaggio = messaggioDa(errore);
    const campoSbagliato = messaggio === ERRORI_ORE.inizioFuturo ? "inizio" : messaggio === ERRORI_ORE.fineAvanti || messaggio === ERRORI_ORE.fineFutura ? "fine" : null;
    return { messaggio, errori: campoSbagliato ? { [campoSbagliato]: messaggio } : undefined, valori: letto.valori };
  }
  aggiorna(sopralluogo, beneId);
  await scriviFlash(
    modo === "concludi"
      ? { tipo: "successo", testo: "Sopralluogo concluso", dettaglio: "Qui sotto il riepilogo, con le foto e il prossimo passo." }
      : { tipo: "successo", testo: "Sopralluogo corretto" },
  );
  redirect(`/sopralluogo/${sopralluogo}`, RedirectType.replace);
}

const SCHEMA_COMANDO = z.object({ sopralluogo: ID_SOPRALLUOGO });

/** Rimette in corso un sopralluogo concluso: per aggiungere foto o voci dal posto. */
export async function riapriAzione(dati: FormData): Promise<void> {
  const utente = await richiediInterno();
  const letto = leggiModulo(dati, SCHEMA_COMANDO);
  if (!letto.ok) {
    await scriviFlash({ tipo: "errore", testo: "Sopralluogo non riaperto", dettaglio: letto.stato.messaggio });
    redirect("/sopralluogo", RedirectType.replace);
  }
  const id = letto.dati.sopralluogo;
  try {
    const { beneId } = await riapriSopralluogo(utente, id);
    aggiorna(id, beneId);
    await scriviFlash({ tipo: "successo", testo: "Sopralluogo riaperto", dettaglio: "Aggiungi foto o voci, poi concludilo di nuovo." });
  } catch (errore) {
    await scriviFlash({ tipo: "errore", testo: "Sopralluogo non riaperto", dettaglio: messaggioDa(errore) });
  }
  redirect(`/sopralluogo/${id}`, RedirectType.replace);
}

/** Cancella il sopralluogo; le foto restano tra i documenti dell'immobile. */
export async function eliminaAzione(dati: FormData): Promise<void> {
  const utente = await richiediInterno();
  const letto = leggiModulo(dati, SCHEMA_COMANDO);
  if (!letto.ok) {
    await scriviFlash({ tipo: "errore", testo: "Sopralluogo non eliminato", dettaglio: letto.stato.messaggio });
    redirect("/sopralluogo", RedirectType.replace);
  }
  const id = letto.dati.sopralluogo;
  try {
    const { beneId, codice, foto } = await eliminaSopralluogo(utente, id);
    aggiorna(null, beneId);
    await scriviFlash({
      tipo: "successo",
      testo: "Sopralluogo eliminato",
      dettaglio: foto > 0 ? `${foto === 1 ? "La foto resta" : `Le ${foto} foto restano`} tra i documenti dell'immobile ${codice}.` : undefined,
    });
  } catch (errore) {
    await scriviFlash({ tipo: "errore", testo: "Sopralluogo non eliminato", dettaglio: messaggioDa(errore) });
    redirect(`/sopralluogo/${id}`, RedirectType.replace);
  }
  redirect("/sopralluogo", RedirectType.replace);
}

// ─── Foto ────────────────────────────────────────────────────────────────────────────────────

const SCHEMA_PRENOTAZIONE = z.object({
  sopralluogo: ID_SOPRALLUOGO,
  nomeFile: campo.testo({ obbligatorio: "Foto senza nome.", massimo: 300 }),
  dimensione: campo.intero({ obbligatorio: "Foto vuota.", minimo: 1, massimo: 50 * 1024 * 1024 }),
  mime: campo.testo({ obbligatorio: "Foto di tipo sconosciuto.", massimo: 120 }),
});

/** Primo passo di una foto: controlli e permessi, poi il link firmato per mandarla all'archivio. */
export async function preparaFotoAzione(dati: FormData): Promise<PrenotazioneFoto> {
  const utente = await richiediInterno();
  const letto = leggiModulo(dati, SCHEMA_PRENOTAZIONE);
  if (!letto.ok) return { ok: false, messaggio: Object.values(letto.stato.errori ?? {})[0] ?? letto.stato.messaggio ?? "Foto non valida." };
  const { sopralluogo, nomeFile, dimensione, mime } = letto.dati;
  if (!mime.startsWith("image/")) return { ok: false, messaggio: "Qui vanno solo foto (JPEG, PNG, HEIC o WebP)." };
  try {
    const scheda = await documentoFoto(utente, sopralluogo);
    const { indirizzo, ricevuta } = await preparaCaricamento(utente, { nome: nomeFile, dimensione, mime }, scheda);
    return { ok: true, indirizzo, ricevuta };
  } catch (errore) {
    return { ok: false, messaggio: messaggioDa(errore) };
  }
}

const SCHEMA_CONFERMA = z.object({
  ricevuta: campo.testo({ obbligatorio: "Ricevuta mancante: carica di nuovo la foto.", massimo: 8000 }),
});

/** Ultimo passo: la foto è arrivata all'archivio e diventa un documento del sopralluogo. */
export async function confermaFotoAzione(dati: FormData): Promise<EsitoConferma> {
  const utente = await richiediInterno();
  const letto = leggiModulo(dati, SCHEMA_CONFERMA);
  if (!letto.ok) return letto.stato;
  const { ricevuta } = letto.dati;
  try {
    // Una conferma ripetuta dopo una risposta persa: la foto c'è già, non si tocca.
    if (await fotoGiaSalvata(utente, ricevuta)) return { ok: true, conferma: "Foto salvata." };
    // Rimasta troppo a lungo senza rete dopo l'invio: si rifà il giro con un link nuovo.
    if (ricevutaScaduta(ricevuta)) return { messaggio: "Link della foto scaduto: riparte da capo.", riparti: true };
    await confermaCaricamento(utente, ricevuta);
  } catch (errore) {
    // Il file non è arrivato all'archivio: si rimanda da capo, non è un rifiuto.
    return { messaggio: messaggioDa(errore), riparti: errore instanceof ErroreDati && errore.codice === "non_trovato" };
  }
  return { ok: true, conferma: "Foto salvata." };
}
