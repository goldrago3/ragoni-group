"use server";
// Le azioni delle Aste: lotto nuovo e modifica, inserimento rapido nel censimento, passaggi del
// censimento dalla riga, scarto col motivo, esito della gara, ricalcolo del max veloce, esito
// tolto per sbaglio. Ognuna ricomincia da capo: chi è (amministratore o socio), che cosa ha
// scritto (schema Zod) e scrive con i suoi permessi: le policy del database valgono sempre.
import { revalidatePath } from "next/cache";
import { redirect, RedirectType } from "next/navigation";
import { z } from "zod";
import { ETICHETTA_STIMA_FISCALE } from "@/conti";
import { formatoEuro } from "@/lib/formato";
import { campo, type StatoAzione } from "@/lib/moduli";
import { richiediInterno } from "@/server/contesto";
import {
  aggiornaLotto,
  cambiaCensimento,
  creaLotto,
  eliminaEsito,
  ImmobileSenzaLotto,
  inserisciLottoRapido,
  registraEsito,
  ricalcolaMaxVeloce,
  schemaEsito,
  schemaInserimentoRapido,
  schemaLotto,
  schemaScarto,
  type EsitoMaxVeloce,
  type EsitoSalvato,
} from "@/server/moduli/aste";
import { leggiModulo, messaggioDa } from "@/server/moduli/azioni";
import { scriviFlash } from "@/ui/server";
import { NOMI_PASSAGGIO, ordinale, PASSAGGI_RAPIDI, ritornoSicuro } from "./_parti/regole";

/** Dopo ogni scrittura: le pagine delle aste, la scheda dell'immobile, i calcoli (il max veloce) e il cruscotto. */
function aggiornaPagine() {
  revalidatePath("/aste", "layout");
  revalidatePath("/immobili", "layout");
  revalidatePath("/conti", "layout");
  revalidatePath("/");
}

const ID = z.uuid();

/** L'id del lotto da un campo nascosto: null se manca o è scritto male. */
function idDa(dati: FormData, nome = "lotto"): string | null {
  const letto = ID.safeParse(String(dati.get(nome) ?? ""));
  return letto.success ? letto.data : null;
}

function euro(valore: number | null): string {
  return formatoEuro(valore, { decimali: 0 });
}

/** Il max veloce in una riga, per il messaggio dopo il salvataggio. */
function testoMaxVeloce(esito: EsitoMaxVeloce | null): string {
  if (!esito) return "Max veloce non calcolato: servono mq e zona.";
  if (!esito.salvato) return `Max veloce non salvato: ${esito.messaggi[0] ?? "con questi dati non regge."}`;
  return `Max veloce ${euro(esito.prezzoMax)}, limite ${euro(esito.prezzoLimite)} (${ETICHETTA_STIMA_FISCALE.toLowerCase()}).`;
}

// ── Lotto: nuovo e modifica ─────────────────────────────────────────────────────────────────────

/**
 * Il modulo completo: con il campo nascosto «lotto» modifica, senza crea. Con «bene» il lotto nuovo
 * va su un immobile che c'è già: dalla pagina /aste/nuovo?bene=… o dalla casella «Sì, è lo stesso
 * immobile» che il modulo mostra quando il server trova lo stesso immobile senza lotto. Le Note
 * mie solo dall'amministratore.
 */
export async function salvaLottoAzione(_prima: StatoAzione, dati: FormData): Promise<StatoAzione> {
  const utente = await richiediInterno();
  const daModificare = dati.has("lotto");
  const lottoId = idDa(dati);
  if (daModificare && !lottoId) return { messaggio: "Lotto mancante: riapri la pagina del lotto e riprova." };
  const conImmobile = !daModificare && dati.has("bene");
  const beneId = conImmobile ? idDa(dati, "bene") : null;
  if (conImmobile && !beneId) return { messaggio: "Immobile mancante: riapri la pagina e riprova." };
  const letto = leggiModulo(dati, schemaLotto);
  if (!letto.ok) return letto.stato;
  // Il database rifiuta le Note mie di chiunque non sia l'amministratore: agli altri non si mandano.
  const opzioni = utente.eAdmin ? { noteMie: letto.dati.noteMie ?? null } : {};
  let esito;
  try {
    esito = lottoId
      ? await aggiornaLotto(utente, lottoId, letto.dati, opzioni)
      : await creaLotto(utente, letto.dati, beneId ? { ...opzioni, beneId } : opzioni);
  } catch (errore) {
    // Lo stesso immobile senza lotto: il modulo propone di aggiungergli il lotto, senza perdere ciò che è scritto.
    if (errore instanceof ImmobileSenzaLotto) {
      return { messaggio: messaggioDa(errore), valori: { ...letto.valori, abbinaBene: errore.beneId, abbinaCodice: errore.codiceBene } };
    }
    return { messaggio: messaggioDa(errore), valori: letto.valori };
  }
  aggiornaPagine();
  await scriviFlash({
    tipo: "successo",
    testo: lottoId ? `Lotto ${esito.codice} salvato.` : beneId ? `Lotto aggiunto a ${esito.codice}.` : `Lotto ${esito.codice} aggiunto.`,
    dettaglio: esito.maxVeloce ? `${esito.nome}. ${testoMaxVeloce(esito.maxVeloce)}` : esito.nome,
  });
  redirect(`/aste/${esito.id}`);
}

/** L'inserimento rapido del censimento: il lotto nasce «nuovo», da studiare, col max veloce calcolato dal server. */
export async function inserisciRapidoAzione(_prima: StatoAzione, dati: FormData): Promise<StatoAzione> {
  const utente = await richiediInterno();
  const letto = leggiModulo(dati, schemaInserimentoRapido);
  if (!letto.ok) return letto.stato;
  let esito;
  try {
    esito = await inserisciLottoRapido(utente, letto.dati);
  } catch (errore) {
    return { messaggio: messaggioDa(errore), valori: letto.valori };
  }
  aggiornaPagine();
  await scriviFlash({
    tipo: "successo",
    testo: `${esito.codice} è nel censimento, da studiare.`,
    dettaglio: `${esito.nome}. ${testoMaxVeloce(esito.maxVeloce)}`,
  });
  redirect(`/aste/censimento?evidenzia=${esito.id}`);
}

// ── Censimento ─────────────────────────────────────────────────────────────────────────────────

const schemaPassaggio = z.object({
  lotto: campo.id({ obbligatorio: "Lotto mancante: ricarica la pagina e riprova." }),
  verso: campo.scelta(PASSAGGI_RAPIDI, { obbligatorio: "Comando non valido: ricarica la pagina e riprova." }),
});

/** Promuovi, watchlist, tra i nuovi, riapri: un comando di riga, senza JavaScript. Torna dove si era. */
export async function cambiaCensimentoAzione(dati: FormData): Promise<void> {
  const utente = await richiediInterno();
  const torna = ritornoSicuro(String(dati.get("torna") ?? ""), "/aste");
  const letto = leggiModulo(dati, schemaPassaggio);
  if (!letto.ok) {
    await scriviFlash({ tipo: "errore", testo: letto.stato.messaggio ?? "Comando non valido." });
    redirect(torna, RedirectType.replace);
  }
  try {
    const esito = await cambiaCensimento(utente, letto.dati.lotto, letto.dati.verso);
    await scriviFlash({ tipo: "successo", testo: `${esito.codice} ${NOMI_PASSAGGIO[letto.dati.verso].fatto}.`, dettaglio: esito.nome });
  } catch (errore) {
    await scriviFlash({ tipo: "errore", testo: messaggioDa(errore) });
  }
  aggiornaPagine();
  redirect(torna, RedirectType.replace);
}

/** Lo scarto, dalla sua pagina di conferma: il motivo resta sul lotto. */
export async function scartaLottoAzione(_prima: StatoAzione, dati: FormData): Promise<StatoAzione> {
  const utente = await richiediInterno();
  const lottoId = idDa(dati);
  if (!lottoId) return { messaggio: "Lotto mancante: riapri la pagina del lotto e riprova." };
  const torna = ritornoSicuro(String(dati.get("torna") ?? ""), `/aste/${lottoId}`);
  const letto = leggiModulo(dati, schemaScarto);
  if (!letto.ok) return letto.stato;
  let esito;
  try {
    esito = await cambiaCensimento(utente, lottoId, "scartato", letto.dati.motivo);
  } catch (errore) {
    return { messaggio: messaggioDa(errore), valori: letto.valori };
  }
  aggiornaPagine();
  await scriviFlash({ tipo: "successo", testo: `${esito.codice} scartato: resta nel censimento con il motivo.`, dettaglio: esito.nome });
  redirect(torna);
}

// ── Esiti ───────────────────────────────────────────────────────────────────────────────────────

function testoEsito(esito: EsitoSalvato): string {
  if (esito.seguito === "chiuso") {
    if (esito.esito === "aggiudicato_noi") return `${esito.codice} aggiudicato a noi: il lotto è chiuso e l'esito è nell'archivio.`;
    return `Esito registrato: ${esito.codice} è chiuso e l'esito è nell'archivio.`;
  }
  const dove = esito.seguito === "watchlist" ? "in watchlist" : "tra i lotti vivi";
  if (esito.esito === "rinviata" || esito.esito === "sospesa") {
    return `Rinvio registrato: ${esito.codice} resta al ${ordinale(esito.esperimento)} esperimento, ${dove}.`;
  }
  return `Asta deserta registrata: ${esito.codice} passa al ${ordinale(esito.esperimento)} esperimento, ${dove}.`;
}

/** L'esito della gara di un lotto: va nell'archivio; il lotto si chiude o passa all'esperimento dopo. */
export async function registraEsitoAzione(_prima: StatoAzione, dati: FormData): Promise<StatoAzione> {
  const utente = await richiediInterno();
  const lottoId = idDa(dati);
  if (!lottoId) return { messaggio: "Lotto mancante: riapri la pagina del lotto e riprova." };
  const letto = leggiModulo(dati, schemaEsito);
  if (!letto.ok) return letto.stato;
  let esito;
  try {
    esito = await registraEsito(utente, lottoId, letto.dati);
  } catch (errore) {
    return { messaggio: messaggioDa(errore), valori: letto.valori };
  }
  aggiornaPagine();
  await scriviFlash({ tipo: "successo", testo: testoEsito(esito), dettaglio: esito.nome });
  redirect(`/aste/${lottoId}`);
}

/** Toglie un esito registrato per sbaglio (conferma nel dialogo della scheda del lotto). */
export async function eliminaEsitoAzione(dati: FormData): Promise<void> {
  const utente = await richiediInterno();
  const esitoId = idDa(dati, "esito");
  const lottoId = idDa(dati);
  const torna = lottoId ? `/aste/${lottoId}` : "/aste/esiti";
  if (!esitoId) {
    await scriviFlash({ tipo: "errore", testo: "Esito mancante: ricarica la pagina e riprova." });
    redirect(torna, RedirectType.replace);
  }
  try {
    await eliminaEsito(utente, esitoId);
    await scriviFlash({ tipo: "successo", testo: "Esito tolto dall'archivio.", dettaglio: "Il lotto resta com'era: se va seguito ancora, riaprilo." });
  } catch (errore) {
    await scriviFlash({ tipo: "errore", testo: messaggioDa(errore) });
  }
  aggiornaPagine();
  redirect(torna, RedirectType.replace);
}

// ── Max veloce ─────────────────────────────────────────────────────────────────────────────────

const schemaRicalcolo = z.object({
  lotto: campo.id({ obbligatorio: "Lotto mancante: ricarica la pagina e riprova." }),
  pratiche: campo.importo({ massimo: 1_000_000 }),
});

/** Ricalcola max e limite veloci con mq e zona del bene (solo se non vengono dal Calcolo ROI). */
export async function ricalcolaMaxVeloceAzione(dati: FormData): Promise<void> {
  const utente = await richiediInterno();
  const lottoId = idDa(dati);
  const torna = lottoId ? `/aste/${lottoId}` : "/aste";
  const letto = leggiModulo(dati, schemaRicalcolo);
  if (!letto.ok) {
    await scriviFlash({ tipo: "errore", testo: letto.stato.errori?.pratiche ?? letto.stato.messaggio ?? "Controlla i campi." });
    redirect(torna, RedirectType.replace);
  }
  try {
    const esito = await ricalcolaMaxVeloce(utente, letto.dati.lotto, letto.dati.pratiche ?? null);
    await scriviFlash({
      tipo: "successo",
      testo: `Max veloce di ${esito.codice} aggiornato: ${euro(esito.prezzoMax)}, limite ${euro(esito.prezzoLimite)}.`,
      dettaglio: `${ETICHETTA_STIMA_FISCALE}.`,
    });
  } catch (errore) {
    await scriviFlash({ tipo: "errore", testo: messaggioDa(errore) });
  }
  aggiornaPagine();
  redirect(torna, RedirectType.replace);
}
