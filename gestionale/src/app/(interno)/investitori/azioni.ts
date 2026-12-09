"use server";
// Le azioni di soci e investitori: creare e modificare una posizione (nasce in bozza), firmarla con
// la stima all'avvio, aggiornare le stime a ogni rendiconto, cambiarne lo stato, cancellare una
// bozza; aggiungere, modificare, segnare fatti, annullare e cancellare i flussi del calendario.
// Ognuna ricomincia da capo: chi è (solo interni), che cosa ha scritto (schema Zod), e scrive con
// i suoi permessi (le policy e i trigger del database valgono sempre).
import { revalidatePath } from "next/cache";
import { redirect, RedirectType } from "next/navigation";
import { z } from "zod";
import { adesso, dataIso } from "@/lib/formato";
import { campo, type StatoAzione } from "@/lib/moduli";
import { richiediInterno } from "@/server/contesto";
import { leggiModulo, messaggioDa } from "@/server/moduli/azioni";
import {
  aggiornaStime,
  aggiungiFlusso,
  annullaFlussoFatto,
  cambiaStatoPosizione,
  creaPosizione,
  eliminaFlusso,
  eliminaPosizione,
  firmaPosizione,
  generaFlussiDalPiano,
  modificaFlusso,
  modificaPosizione,
  segnaFlussoFatto,
  segnaFlussoFattoOggi,
  type DatiPosizione,
} from "@/server/moduli/investitori";
import { scriviFlash } from "@/ui/server";
import {
  campiStima,
  destinazioneRitorno,
  eUuid,
  FORMULE,
  leggiStimeDalModulo,
  NOMI_STATI_POSIZIONE,
  NOMI_TIPI_FLUSSO,
  PERIODICITA_INTERESSI,
  TIPI_FLUSSO,
  VOCI_PER_FORMULA,
  VOCI_STIMA,
} from "./valori";

/** Le pagine del modulo mostrano gli stessi numeri: dopo una scrittura si ridisegnano tutte. */
function aggiornaPagine() {
  revalidatePath("/investitori", "layout");
}

function paginaPosizione(id: string): string {
  return `/investitori/posizioni/${id}`;
}

function oggi(): string {
  return dataIso(adesso());
}

function controllaCampi(valori: Record<string, string>, errori: Record<string, string>): StatoAzione | null {
  return Object.keys(errori).length > 0 ? { messaggio: "Controlla i campi segnati.", errori, valori } : null;
}

// ─── Posizione: creare e modificare ───────────────────────────────────────────────────────────

const TIPI_COMPENSO = ["percentuale", "fisso"] as const;

const schemaPosizione = z
  .object({
    id: campo.id(),
    contattoId: campo.id(),
    operazioneId: campo.id(),
    formula: campo.scelta(FORMULE, { obbligatorio: "Scegli la formula: prestito, quota dell'utile o per suo conto." }),
    capitale: campo.importo({ obbligatorio: "Scrivi il capitale, per esempio 50.000.", minimo: 1 }),
    tassoAnnuo: campo.percentuale(),
    periodicitaInteressi: campo.scelta(PERIODICITA_INTERESSI),
    quotaUtile: campo.percentuale(),
    tipoCompenso: campo.scelta(TIPI_COMPENSO),
    compensoPercentuale: campo.percentuale(),
    compensoFisso: campo.importo(),
    dataInizio: campo.data(),
    durataMesi: campo.intero({ minimo: 1, massimo: 600 }),
    contrattoId: campo.id(),
    note: campo.testo({ massimo: 2000 }),
  })
  .superRefine((d, ctx) => {
    const segna = (nome: string, message: string) => ctx.addIssue({ code: "custom", path: [nome], message });
    if (!d.id) {
      if (!d.contattoId) segna("contattoId", "Scegli la persona.");
      if (!d.operazioneId) segna("operazioneId", "Scegli l'operazione.");
    }
    if (d.durataMesi !== undefined && !d.dataInizio) segna("dataInizio", "Scrivi anche la data di inizio: la scadenza si conta da lì.");
    if (d.formula === "prestito" && d.tassoAnnuo === undefined) segna("tassoAnnuo", "Scrivi il tasso annuo del contratto, per esempio 8.");
    if (d.formula === "quota_utile" && !d.quotaUtile) segna("quotaUtile", "Scrivi la quota dell'utile, per esempio 30.");
    if (d.formula === "conto_investitore") {
      if (!d.tipoCompenso) segna("tipoCompenso", "Scegli come si conta il nostro compenso: in percentuale dell'utile o fisso.");
      else if (d.tipoCompenso === "percentuale" && d.compensoPercentuale === undefined) {
        segna("compensoPercentuale", "Scrivi il compenso in percentuale dell'utile, per esempio 20.");
      } else if (d.tipoCompenso === "fisso" && d.compensoFisso === undefined) {
        segna("compensoFisso", "Scrivi il compenso fisso in euro, per esempio 5.000.");
      }
    }
  });

/**
 * Crea una posizione in bozza (persona e operazione scelte) o salva quella che c'è (campo id):
 * i campi di un'altra formula si svuotano, la scadenza si conta dalla data di inizio.
 */
export async function salvaPosizioneAzione(_prima: StatoAzione, dati: FormData): Promise<StatoAzione> {
  const utente = await richiediInterno();
  const letto = leggiModulo(dati, schemaPosizione);
  if (!letto.ok) return letto.stato;
  const d = letto.dati;
  const prestito = d.formula === "prestito";
  const conto = d.formula === "conto_investitore";
  const campi: Omit<DatiPosizione, "operazioneId" | "contattoId"> = {
    formula: d.formula,
    capitale: d.capitale,
    tassoAnnuo: prestito ? (d.tassoAnnuo ?? null) : null,
    periodicitaInteressi: prestito ? (d.periodicitaInteressi ?? "scadenza") : null,
    quotaUtile: prestito ? null : (d.quotaUtile ?? null),
    compensoPercentuale: conto && d.tipoCompenso === "percentuale" ? (d.compensoPercentuale ?? null) : null,
    compensoFisso: conto && d.tipoCompenso === "fisso" ? (d.compensoFisso ?? null) : null,
    dataInizio: d.dataInizio ?? null,
    durataMesi: d.durataMesi ?? null,
    note: d.note ?? null,
    contrattoId: d.contrattoId ?? null,
  };
  let id: string;
  try {
    if (d.id) {
      await modificaPosizione(utente, d.id, campi);
      id = d.id;
    } else {
      // Lo schema ha già chiesto persona e operazione per una posizione nuova.
      id = await creaPosizione(utente, { ...campi, contattoId: d.contattoId ?? "", operazioneId: d.operazioneId ?? "" });
    }
  } catch (errore) {
    return { messaggio: messaggioDa(errore), valori: letto.valori };
  }
  aggiornaPagine();
  await scriviFlash(
    d.id
      ? { tipo: "successo", testo: "Posizione salvata." }
      : {
          tipo: "successo",
          testo: "Posizione creata in bozza.",
          dettaglio: "La persona non la vede finché non è firmata. Alla firma si scrivono le stime all'avvio.",
        },
  );
  redirect(paginaPosizione(id));
}

// ─── Firma e stime ────────────────────────────────────────────────────────────────────────────

const schemaFirma = z.object({
  id: campo.id({ obbligatorio: "Posizione mancante: riapri la scheda e riprova." }),
  formula: campo.scelta(FORMULE),
  data: campo.data({ obbligatorio: "Scrivi la data della firma." }),
  nota: campo.testo({ massimo: 1000 }),
});

/**
 * Firma: la stima all'avvio (tutte le voci della formula, ognuna con peggiore e target) e la
 * posizione attiva, in una sola transazione. Da qui la persona la vede nella sua area.
 */
export async function firmaAzione(_prima: StatoAzione, dati: FormData): Promise<StatoAzione> {
  const utente = await richiediInterno();
  const letto = leggiModulo(dati, schemaFirma);
  if (!letto.ok) return letto.stato;
  const { id, formula, data, nota } = letto.dati;
  const { stime, errori } = leggiStimeDalModulo(VOCI_STIMA, letto.valori);
  // La formula nel modulo serve solo a dire quale campo manca: il controllo vero lo rifà il server.
  if (formula) {
    for (const voce of VOCI_PER_FORMULA[formula]) {
      const nomi = campiStima(voce);
      if (!stime.some((s) => s.voce === voce) && !errori[nomi.peggiore] && !errori[nomi.target]) {
        errori[nomi.peggiore] = "Alla firma serve anche questa stima: scrivi il valore peggiore e il target.";
      }
    }
  }
  if (data > oggi()) errori.data = "La data della firma non può essere nel futuro.";
  const problemi = controllaCampi(letto.valori, errori);
  if (problemi) return problemi;
  try {
    await firmaPosizione(utente, id, { dataFirma: data, stime, nota: nota ?? null });
  } catch (errore) {
    return { messaggio: messaggioDa(errore), valori: letto.valori };
  }
  aggiornaPagine();
  await scriviFlash({
    tipo: "successo",
    testo: "Posizione firmata: ora è attiva.",
    dettaglio: "La stima all'avvio resta quella di oggi. Se la persona ha l'accesso all'area riservata, da ora vede la posizione.",
  });
  redirect(paginaPosizione(id));
}

const schemaAggiorna = z.object({
  id: campo.id({ obbligatorio: "Posizione mancante: riapri la scheda e riprova." }),
  data: campo.data({ obbligatorio: "Scrivi la data del rendiconto." }),
  nota: campo.testo({ massimo: 1000 }),
});

/** Le stime aggiornate a un rendiconto: una riga nuova per ogni voce scritta, lo storico resta. */
export async function aggiornaStimeAzione(_prima: StatoAzione, dati: FormData): Promise<StatoAzione> {
  const utente = await richiediInterno();
  const letto = leggiModulo(dati, schemaAggiorna);
  if (!letto.ok) return letto.stato;
  const { id, data, nota } = letto.dati;
  const { stime, errori } = leggiStimeDalModulo(VOCI_STIMA, letto.valori);
  if (data > oggi()) errori.data = "La data del rendiconto non può essere nel futuro.";
  const problemi = controllaCampi(letto.valori, errori);
  if (problemi) return problemi;
  if (stime.length === 0) return { messaggio: "Scrivi almeno una stima, con il valore peggiore e il target.", valori: letto.valori };
  let quante: number;
  try {
    quante = await aggiornaStime(utente, id, { validaDal: data, stime, nota: nota ?? null });
  } catch (errore) {
    return { messaggio: messaggioDa(errore), valori: letto.valori };
  }
  aggiornaPagine();
  await scriviFlash({
    tipo: "successo",
    testo: quante === 1 ? "Stima aggiornata: 1 voce." : `Stime aggiornate: ${quante} voci.`,
    dettaglio: "Le stime di prima restano nello storico; la stima all'avvio non cambia.",
  });
  redirect(paginaPosizione(id));
}

// ─── Comandi della posizione ──────────────────────────────────────────────────────────────────

const STATI_DOPO_FIRMA = ["attiva", "rimborsata", "chiusa"] as const;

const schemaStato = z.object({
  id: campo.id({ obbligatorio: "Posizione mancante." }),
  stato: campo.scelta(STATI_DOPO_FIRMA, { obbligatorio: "Scegli il nuovo stato." }),
});

/** Attiva, rimborsata o chiusa (una firmata non torna in bozza). */
export async function cambiaStatoPosizioneAzione(dati: FormData): Promise<void> {
  const utente = await richiediInterno();
  const grezzo = String(dati.get("id") ?? "");
  const torna = eUuid(grezzo) ? paginaPosizione(grezzo) : "/investitori";
  const letto = leggiModulo(dati, schemaStato);
  if (!letto.ok) {
    await scriviFlash({ tipo: "errore", testo: letto.stato.messaggio ?? "Comando non valido." });
    redirect(torna, RedirectType.replace);
  }
  try {
    await cambiaStatoPosizione(utente, letto.dati.id, letto.dati.stato);
    await scriviFlash({ tipo: "successo", testo: `La posizione ora è «${NOMI_STATI_POSIZIONE[letto.dati.stato]}».` });
  } catch (errore) {
    await scriviFlash({ tipo: "errore", testo: messaggioDa(errore) });
  }
  aggiornaPagine();
  redirect(torna, RedirectType.replace);
}

const schemaId = z.object({ id: campo.id({ obbligatorio: "Elemento mancante: riapri la pagina e riprova." }) });

/** Cancella una bozza (dopo la conferma), con i suoi flussi e le sue stime. */
export async function eliminaPosizioneAzione(dati: FormData): Promise<void> {
  const utente = await richiediInterno();
  const letto = leggiModulo(dati, schemaId);
  if (!letto.ok) {
    await scriviFlash({ tipo: "errore", testo: letto.stato.messaggio ?? "Comando non valido." });
    redirect("/investitori", RedirectType.replace);
  }
  const torna = destinazioneRitorno(String(dati.get("torna") ?? ""), "/investitori");
  try {
    await eliminaPosizione(utente, letto.dati.id);
  } catch (errore) {
    await scriviFlash({ tipo: "errore", testo: messaggioDa(errore) });
    redirect(paginaPosizione(letto.dati.id), RedirectType.replace);
  }
  aggiornaPagine();
  await scriviFlash({ tipo: "successo", testo: "Bozza cancellata.", dettaglio: "Con i suoi flussi e le sue stime: la persona non l'aveva mai vista." });
  redirect(torna, RedirectType.replace);
}

/** I flussi di un prestito dal piano del contratto: versamento, interessi, capitale alla scadenza. */
export async function generaFlussiAzione(dati: FormData): Promise<void> {
  const utente = await richiediInterno();
  const letto = leggiModulo(dati, schemaId);
  if (!letto.ok) {
    await scriviFlash({ tipo: "errore", testo: letto.stato.messaggio ?? "Comando non valido." });
    redirect("/investitori", RedirectType.replace);
  }
  try {
    const quanti = await generaFlussiDalPiano(utente, letto.dati.id);
    await scriviFlash({
      tipo: "successo",
      testo: quanti === 1 ? "1 flusso aggiunto dal piano." : `${quanti} flussi aggiunti dal piano.`,
      dettaglio: "Con le date e gli importi del contratto. Si segnano fatti quando il denaro passa davvero.",
    });
  } catch (errore) {
    await scriviFlash({ tipo: "errore", testo: messaggioDa(errore) });
  }
  aggiornaPagine();
  redirect(paginaPosizione(letto.dati.id), RedirectType.replace);
}

// ─── Flussi ───────────────────────────────────────────────────────────────────────────────────

const schemaFlusso = z
  .object({
    id: campo.id(),
    posizione: campo.id(),
    tipo: campo.scelta(TIPI_FLUSSO, { obbligatorio: "Scegli il tipo." }),
    dataPrevista: campo.data({ obbligatorio: "Scrivi la data prevista." }),
    importoPrevisto: campo.importo({ obbligatorio: "Scrivi l'importo previsto, per esempio 1.500.", minimo: 0.01 }),
    note: campo.testo({ massimo: 500 }),
    fatto: campo.casella(),
    dataEffettiva: campo.data(),
    importoEffettivo: campo.importo({ minimo: 0.01 }),
  })
  .superRefine((d, ctx) => {
    if (!d.id && !d.posizione) ctx.addIssue({ code: "custom", path: [], message: "Posizione mancante: riapri la scheda e riprova." });
    if (d.fatto && !d.dataEffettiva) ctx.addIssue({ code: "custom", path: ["dataEffettiva"], message: "Scrivi quando è stato fatto." });
  });

/**
 * Un flusso nuovo nel calendario di una posizione (campo posizione), anche già fatto; oppure il
 * previsto di un flusso ancora da fare (campo id): tipo, data, importo, note.
 */
export async function salvaFlussoAzione(_prima: StatoAzione, dati: FormData): Promise<StatoAzione> {
  const utente = await richiediInterno();
  const letto = leggiModulo(dati, schemaFlusso);
  if (!letto.ok) return letto.stato;
  const d = letto.dati;
  const errori: Record<string, string> = {};
  if (!d.id && d.fatto && d.dataEffettiva && d.dataEffettiva > oggi()) {
    errori.dataEffettiva = "La data non può essere nel futuro: un pagamento si segna quando è fatto.";
  }
  const problemi = controllaCampi(letto.valori, errori);
  if (problemi) return problemi;
  const flusso = { tipo: d.tipo, dataPrevista: d.dataPrevista, importoPrevisto: d.importoPrevisto, note: d.note ?? null };
  let posizioneId: string;
  try {
    if (d.id) {
      posizioneId = await modificaFlusso(utente, d.id, flusso);
    } else {
      posizioneId = d.posizione ?? "";
      const fatto = d.fatto && d.dataEffettiva ? { data: d.dataEffettiva, importo: d.importoEffettivo ?? d.importoPrevisto } : null;
      await aggiungiFlusso(utente, posizioneId, { ...flusso, fatto });
    }
  } catch (errore) {
    return { messaggio: messaggioDa(errore), valori: letto.valori };
  }
  aggiornaPagine();
  await scriviFlash({
    tipo: "successo",
    testo: d.id ? "Flusso salvato." : `Flusso aggiunto al calendario: ${NOMI_TIPI_FLUSSO[d.tipo].toLowerCase()}.`,
    dettaglio: !d.id && d.fatto ? "Segnato già fatto, con data e importo veri." : undefined,
  });
  redirect(paginaPosizione(posizioneId));
}

const schemaFatto = z.object({
  id: campo.id({ obbligatorio: "Flusso mancante: riapri la pagina e riprova." }),
  data: campo.data({ obbligatorio: "Scrivi quando è stato fatto." }),
  importo: campo.importo({ obbligatorio: "Scrivi l'importo vero, per esempio 1.500.", minimo: 0.01 }),
});

/** Segna fatto un flusso con data e importo veri (posizione firmata, data non futura). */
export async function segnaFattoAzione(_prima: StatoAzione, dati: FormData): Promise<StatoAzione> {
  const utente = await richiediInterno();
  const letto = leggiModulo(dati, schemaFatto);
  if (!letto.ok) return letto.stato;
  const { id, data, importo } = letto.dati;
  if (data > oggi()) {
    return { messaggio: "Controlla i campi segnati.", errori: { data: "La data non può essere nel futuro: si segna quando è fatto." }, valori: letto.valori };
  }
  let posizioneId: string;
  try {
    posizioneId = await segnaFlussoFatto(utente, id, { data, importo });
  } catch (errore) {
    return { messaggio: messaggioDa(errore), valori: letto.valori };
  }
  aggiornaPagine();
  await scriviFlash({ tipo: "successo", testo: "Segnato come fatto, con data e importo veri." });
  redirect(paginaPosizione(posizioneId));
}

/** Il comando rapido del calendario: fatto oggi, con l'importo previsto. Torna dove si era. */
export async function segnaFattoOggiAzione(dati: FormData): Promise<void> {
  const utente = await richiediInterno();
  const torna = destinazioneRitorno(String(dati.get("torna") ?? ""), "/investitori/calendario");
  const letto = leggiModulo(dati, schemaId);
  if (!letto.ok) {
    await scriviFlash({ tipo: "errore", testo: letto.stato.messaggio ?? "Comando non valido." });
    redirect(torna, RedirectType.replace);
  }
  try {
    await segnaFlussoFattoOggi(utente, letto.dati.id);
    await scriviFlash({
      tipo: "successo",
      testo: "Segnato come fatto oggi, con l'importo previsto.",
      dettaglio: "Se data o importo sono diversi, correggili dal flusso: «Annulla il pagamento» e segnalo di nuovo.",
    });
  } catch (errore) {
    await scriviFlash({ tipo: "errore", testo: messaggioDa(errore) });
  }
  aggiornaPagine();
  redirect(torna, RedirectType.replace);
}

/** Toglie data e importo effettivi (dopo la conferma): il flusso torna da fare. */
export async function annullaFattoAzione(dati: FormData): Promise<void> {
  const utente = await richiediInterno();
  const letto = leggiModulo(dati, schemaId);
  if (!letto.ok) {
    await scriviFlash({ tipo: "errore", testo: letto.stato.messaggio ?? "Comando non valido." });
    redirect("/investitori/calendario", RedirectType.replace);
  }
  const pagina = `/investitori/flussi/${letto.dati.id}`;
  try {
    await annullaFlussoFatto(utente, letto.dati.id);
    await scriviFlash({ tipo: "successo", testo: "Pagamento annullato: il flusso è di nuovo da fare." });
  } catch (errore) {
    await scriviFlash({ tipo: "errore", testo: messaggioDa(errore) });
  }
  aggiornaPagine();
  redirect(pagina, RedirectType.replace);
}

/** Cancella un flusso ancora da fare (dopo la conferma). */
export async function eliminaFlussoAzione(dati: FormData): Promise<void> {
  const utente = await richiediInterno();
  const letto = leggiModulo(dati, schemaId);
  if (!letto.ok) {
    await scriviFlash({ tipo: "errore", testo: letto.stato.messaggio ?? "Comando non valido." });
    redirect("/investitori/calendario", RedirectType.replace);
  }
  let posizioneId: string;
  try {
    posizioneId = await eliminaFlusso(utente, letto.dati.id);
  } catch (errore) {
    await scriviFlash({ tipo: "errore", testo: messaggioDa(errore) });
    redirect(`/investitori/flussi/${letto.dati.id}`, RedirectType.replace);
  }
  aggiornaPagine();
  await scriviFlash({ tipo: "successo", testo: "Flusso cancellato dal calendario." });
  redirect(paginaPosizione(posizioneId), RedirectType.replace);
}
