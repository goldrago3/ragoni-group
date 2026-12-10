"use server";
// Le azioni delle operazioni: nuova operazione, dati, passaggi di stato, gate, cronoprogramma,
// unità in vendita e prospetto di ripartizione. Ognuna ricomincia da capo: chi è (solo interni),
// che cosa ha scritto (schema Zod) e scrive con i suoi permessi: le policy del database valgono
// sempre. Dopo ogni azione un messaggio (flash) e la pagina giusta.
import { revalidatePath } from "next/cache";
import { redirect, RedirectType } from "next/navigation";
import { z } from "zod";
import { adesso, dataIso } from "@/lib/formato";
import { campo, type StatoAzione } from "@/lib/moduli";
import { richiediInterno } from "@/server/contesto";
import { leggiModulo, messaggioDa } from "@/server/moduli/azioni";
import {
  aggiornaGate,
  annullaApprovazione,
  approvaRipartizione,
  cambiaStatoOperazione,
  controllaDatiOperazione,
  creaOperazione,
  eliminaAttivita,
  eliminaOperazione,
  eliminaRipartizione,
  eliminaUnita,
  modificaOperazione,
  operazioneDaId,
  salvaAttivita,
  salvaRipartizione,
  salvaUnita,
} from "@/server/moduli/operazioni";
import { scriviFlash } from "@/ui/server";
import {
  campiRichiesti,
  controllaUnita,
  eUuid,
  GATE,
  NOMI_GATE,
  NOMI_STATI,
  NOMI_STATI_GATE,
  STATI_ATTIVITA,
  STATI_GATE,
  STATI_OPERAZIONE,
  STATI_UNITA,
  STRUTTURE,
  TIPI_OPERAZIONE,
} from "./valori";

const MANCA_OPERAZIONE = "Operazione mancante: riapri la scheda e riprova.";

/** Dopo un cambio: elenco e schede delle operazioni, l'immobile e i rendiconti dei soci. */
function aggiornaPagine() {
  revalidatePath("/operazioni", "layout");
  revalidatePath("/immobili", "layout");
  revalidatePath("/investitori", "layout");
}

/** La pagina di un'operazione (o l'elenco, se l'id non è valido): mai un indirizzo scritto da fuori. */
function paginaDi(id: FormDataEntryValue | null, sotto = ""): string {
  return typeof id === "string" && eUuid(id) ? `/operazioni/${id}${sotto}` : "/operazioni";
}

function oggi(): string {
  return dataIso(adesso());
}

/** Un prezzo: in euro e mai zero (il database vuole importi positivi). */
const prezzo = (massimo = 100_000_000) =>
  campo.importo({ massimo }).refine((v) => v === undefined || v > 0, "Scrivi un importo maggiore di zero.");

// ---------------------------------------------------------------------------------------------
// Nuova operazione

const schemaNuova = z.object({
  bene: campo.id({ obbligatorio: "Scegli l'immobile da cui nasce l'operazione." }),
  struttura: campo.scelta(STRUTTURE, { obbligatorio: "Scegli la struttura dell'operazione." }),
  tipo: campo.scelta(TIPI_OPERAZIONE),
  durataPrevistaMesi: campo.intero({ minimo: 1, massimo: 120 }),
  note: campo.testo({ massimo: 8000 }),
});

export async function creaOperazioneAzione(_prima: StatoAzione, dati: FormData): Promise<StatoAzione> {
  const utente = await richiediInterno();
  const letto = leggiModulo(dati, schemaNuova);
  if (!letto.ok) return letto.stato;
  const { bene, ...resto } = letto.dati;
  let esito;
  try {
    esito = await creaOperazione(utente, { beneId: bene, ...resto });
  } catch (errore) {
    return { messaggio: messaggioDa(errore), valori: letto.valori };
  }
  aggiornaPagine();
  await scriviFlash({ tipo: "successo", testo: `Operazione ${esito.codice} aperta: è «Da offrire», con i cinque gate aperti.`, dettaglio: esito.nome });
  redirect(`/operazioni/${esito.id}`);
}

// ---------------------------------------------------------------------------------------------
// Dati dell'operazione

const schemaDati = z.object({
  id: campo.id({ obbligatorio: MANCA_OPERAZIONE }),
  struttura: campo.scelta(STRUTTURE, { obbligatorio: "Scegli la struttura dell'operazione." }),
  tipo: campo.scelta(TIPI_OPERAZIONE),
  durataPrevistaMesi: campo.intero({ minimo: 1, massimo: 120 }),
  dataOfferta: campo.data(),
  importoOfferta: prezzo(),
  dataPreliminare: campo.data(),
  dataAcquisto: campo.data(),
  prezzoAcquisto: prezzo(),
  dataChiusura: campo.data(),
  note: campo.testo({ massimo: 8000 }),
});

export async function modificaOperazioneAzione(_prima: StatoAzione, dati: FormData): Promise<StatoAzione> {
  const utente = await richiediInterno();
  const letto = leggiModulo(dati, schemaDati);
  if (!letto.ok) return letto.stato;
  const { id, ...campi } = letto.dati;
  const op = await operazioneDaId(utente, id);
  if (!op) return { messaggio: "Operazione non trovata: forse è stata eliminata.", valori: letto.valori };
  const errori = controllaDatiOperazione(op.stato, campi);
  if (Object.keys(errori).length > 0) return { messaggio: "Controlla i campi segnati.", errori, valori: letto.valori };
  let esito;
  try {
    esito = await modificaOperazione(utente, id, campi);
  } catch (errore) {
    return { messaggio: messaggioDa(errore), valori: letto.valori };
  }
  aggiornaPagine();
  await scriviFlash({ tipo: "successo", testo: `Dati di ${esito.codice} salvati.`, dettaglio: esito.nome });
  redirect(`/operazioni/${id}`);
}

// ---------------------------------------------------------------------------------------------
// Passaggi di stato

const schemaStato = z.object({
  id: campo.id({ obbligatorio: MANCA_OPERAZIONE }),
  verso: campo.scelta(STATI_OPERAZIONE, { obbligatorio: "Scegli il nuovo stato." }),
  dataOfferta: campo.data(),
  importoOfferta: prezzo(),
  dataPreliminare: campo.data(),
  dataAcquisto: campo.data(),
  prezzoAcquisto: prezzo(),
  dataChiusura: campo.data(),
  motivo: campo.testo({ massimo: 500 }),
});

export async function cambiaStatoAzione(_prima: StatoAzione, dati: FormData): Promise<StatoAzione> {
  const utente = await richiediInterno();
  const letto = leggiModulo(dati, schemaStato);
  if (!letto.ok) return letto.stato;
  const { id, verso, ...campi } = letto.dati;
  const op = await operazioneDaId(utente, id);
  if (!op) return { messaggio: "Operazione non trovata: forse è stata eliminata.", valori: letto.valori };
  const errori = campiRichiesti(op, verso, campi);
  if (Object.keys(errori).length > 0) return { messaggio: "Controlla i campi segnati.", errori, valori: letto.valori };
  let esito;
  try {
    esito = await cambiaStatoOperazione(utente, id, verso, campi, oggi());
  } catch (errore) {
    return { messaggio: messaggioDa(errore), valori: letto.valori };
  }
  aggiornaPagine();
  await scriviFlash({
    tipo: "successo",
    testo: `${esito.codice}: da «${NOMI_STATI[esito.da]}» a «${NOMI_STATI[esito.verso]}».`,
    dettaglio: esito.verso === "chiusa" ? "Ora prepara il prospetto di ripartizione, alla voce Ripartizione." : esito.nome,
  });
  redirect(`/operazioni/${id}`);
}

/** Elimina un'operazione senza storia (da offrire o abbandonata): conferma nel dialogo della scheda. */
export async function eliminaOperazioneAzione(dati: FormData): Promise<void> {
  const utente = await richiediInterno();
  const id = dati.get("id");
  const ritorno = paginaDi(id);
  if (typeof id !== "string" || !eUuid(id)) {
    await scriviFlash({ tipo: "errore", testo: MANCA_OPERAZIONE });
    redirect("/operazioni", RedirectType.replace);
  }
  let destinazione = ritorno;
  try {
    const esito = await eliminaOperazione(utente, id);
    aggiornaPagine();
    destinazione = "/operazioni";
    await scriviFlash({ tipo: "successo", testo: `Operazione ${esito.codice} eliminata. L'immobile resta, con la sua scheda.`, dettaglio: esito.nome });
  } catch (errore) {
    await scriviFlash({ tipo: "errore", testo: messaggioDa(errore) });
  }
  redirect(destinazione, RedirectType.replace);
}

// ---------------------------------------------------------------------------------------------
// Gate

const schemaGate = z.object({
  id: campo.id({ obbligatorio: MANCA_OPERAZIONE }),
  gate: campo.scelta(GATE, { obbligatorio: "Gate mancante: riapri la scheda e riprova." }),
  stato: campo.scelta(STATI_GATE, { obbligatorio: "Scegli lo stato del gate." }),
  responsabileId: campo.id(),
  note: campo.testo({ massimo: 2000 }),
});

export async function aggiornaGateAzione(_prima: StatoAzione, dati: FormData): Promise<StatoAzione> {
  const utente = await richiediInterno();
  const letto = leggiModulo(dati, schemaGate);
  if (!letto.ok) return letto.stato;
  const { id, gate, ...campi } = letto.dati;
  if (campi.stato === "condizione_sospensiva" && !campi.note) {
    return {
      messaggio: "Controlla i campi segnati.",
      errori: { note: "Scrivi quale condizione sospensiva c'è nel preliminare e fino a quando vale." },
      valori: letto.valori,
    };
  }
  let esito;
  try {
    esito = await aggiornaGate(utente, id, gate, campi);
  } catch (errore) {
    return { messaggio: messaggioDa(errore), valori: letto.valori };
  }
  aggiornaPagine();
  await scriviFlash({ tipo: "successo", testo: `${esito.codice}: «${NOMI_GATE[gate]}» ora è «${NOMI_STATI_GATE[campi.stato]}».` });
  redirect(`/operazioni/${id}#gate`);
}

// ---------------------------------------------------------------------------------------------
// Cronoprogramma

const schemaAttivita = z.object({
  id: campo.id({ obbligatorio: MANCA_OPERAZIONE }),
  attivita: campo.id(),
  titolo: campo.testo({ obbligatorio: "Scrivi l'attività, per esempio «Pratica di frazionamento».", massimo: 160 }),
  fase: campo.testo({ massimo: 80 }),
  inizio: campo.data(),
  fine: campo.data(),
  completamento: campo.intero({ minimo: 0, massimo: 100 }),
  stato: campo.scelta(STATI_ATTIVITA, { obbligatorio: "Scegli lo stato dell'attività." }),
  responsabileId: campo.id(),
  note: campo.testo({ massimo: 2000 }),
});

export async function salvaAttivitaAzione(_prima: StatoAzione, dati: FormData): Promise<StatoAzione> {
  const utente = await richiediInterno();
  const letto = leggiModulo(dati, schemaAttivita);
  if (!letto.ok) return letto.stato;
  const { id, attivita, ...campi } = letto.dati;
  if (campi.inizio && campi.fine && campi.fine < campi.inizio) {
    return { messaggio: "Controlla i campi segnati.", errori: { fine: "La fine non può venire prima dell'inizio." }, valori: letto.valori };
  }
  let esito;
  try {
    esito = await salvaAttivita(utente, id, attivita, campi);
  } catch (errore) {
    return { messaggio: messaggioDa(errore), valori: letto.valori };
  }
  aggiornaPagine();
  await scriviFlash({ tipo: "successo", testo: attivita ? `Attività «${campi.titolo}» salvata.` : `Attività «${campi.titolo}» aggiunta al cronoprogramma di ${esito.codice}.` });
  redirect(`/operazioni/${id}/cronoprogramma`);
}

export async function eliminaAttivitaAzione(dati: FormData): Promise<void> {
  const utente = await richiediInterno();
  const id = dati.get("id");
  const attivita = dati.get("attivita");
  const destinazione = paginaDi(id, "/cronoprogramma");
  if (typeof id !== "string" || typeof attivita !== "string" || !eUuid(id) || !eUuid(attivita)) {
    await scriviFlash({ tipo: "errore", testo: "Attività mancante: riapri il cronoprogramma e riprova." });
    redirect(destinazione, RedirectType.replace);
  }
  try {
    const esito = await eliminaAttivita(utente, id, attivita);
    aggiornaPagine();
    await scriviFlash({ tipo: "successo", testo: `Attività «${esito.titolo}» eliminata.` });
  } catch (errore) {
    await scriviFlash({ tipo: "errore", testo: messaggioDa(errore) });
  }
  redirect(destinazione, RedirectType.replace);
}

// ---------------------------------------------------------------------------------------------
// Unità in vendita

const schemaUnita = z.object({
  id: campo.id({ obbligatorio: MANCA_OPERAZIONE }),
  unita: campo.id(),
  nome: campo.testo({ obbligatorio: "Scrivi il nome dell'unità, per esempio «Unità A» o «Bilocale piano terra».", massimo: 80 }),
  mq: campo.numero({ minimo: 1, massimo: 100_000 }, 2),
  prezzoAtteso: prezzo(),
  prezzoListino: prezzo(),
  stato: campo.scelta(STATI_UNITA, { obbligatorio: "Scegli lo stato dell'unità." }),
  prezzoVendita: prezzo(),
  acquirenteId: campo.id(),
  dataProposta: campo.data(),
  dataPreliminare: campo.data(),
  dataRogito: campo.data(),
  note: campo.testo({ massimo: 2000 }),
});

export async function salvaUnitaAzione(_prima: StatoAzione, dati: FormData): Promise<StatoAzione> {
  const utente = await richiediInterno();
  const letto = leggiModulo(dati, schemaUnita);
  if (!letto.ok) return letto.stato;
  const { id, unita, ...campi } = letto.dati;
  const errori = controllaUnita(campi);
  if (Object.keys(errori).length > 0) return { messaggio: "Controlla i campi segnati.", errori, valori: letto.valori };
  let esito;
  try {
    esito = await salvaUnita(utente, id, unita, campi);
  } catch (errore) {
    return { messaggio: messaggioDa(errore), valori: letto.valori };
  }
  aggiornaPagine();
  await scriviFlash({ tipo: "successo", testo: unita ? `Unità «${campi.nome}» salvata.` : `Unità «${campi.nome}» aggiunta alle vendite di ${esito.codice}.` });
  redirect(`/operazioni/${id}/vendite`);
}

export async function eliminaUnitaAzione(dati: FormData): Promise<void> {
  const utente = await richiediInterno();
  const id = dati.get("id");
  const unita = dati.get("unita");
  const destinazione = paginaDi(id, "/vendite");
  if (typeof id !== "string" || typeof unita !== "string" || !eUuid(id) || !eUuid(unita)) {
    await scriviFlash({ tipo: "errore", testo: "Unità mancante: riapri le vendite e riprova." });
    redirect(destinazione, RedirectType.replace);
  }
  try {
    const esito = await eliminaUnita(utente, id, unita);
    aggiornaPagine();
    await scriviFlash({ tipo: "successo", testo: `Unità «${esito.nome}» eliminata.` });
  } catch (errore) {
    await scriviFlash({ tipo: "errore", testo: messaggioDa(errore) });
  }
  redirect(destinazione, RedirectType.replace);
}

// ---------------------------------------------------------------------------------------------
// Prospetto di ripartizione

const schemaSalvaRipartizione = z.object({
  id: campo.id({ obbligatorio: MANCA_OPERAZIONE }),
  // La cassa scritta a mano (può essere negativa: debiti da pagare); vuota = quella del libro cassa.
  cassa: campo.importo({ minimo: -1_000_000_000, massimo: 1_000_000_000 }),
});

/** Salva il prospetto calcolato adesso come nuova versione, in bozza. */
export async function salvaRipartizioneAzione(dati: FormData): Promise<void> {
  const utente = await richiediInterno();
  const letto = leggiModulo(dati, schemaSalvaRipartizione);
  let destinazione = paginaDi(dati.get("id"), "/ripartizione");
  if (!letto.ok) {
    await scriviFlash({ tipo: "errore", testo: letto.stato.errori?.cassa ?? letto.stato.messaggio ?? "Comando non valido." });
    redirect(destinazione, RedirectType.replace);
  }
  try {
    const esito = await salvaRipartizione(utente, letto.dati.id, letto.dati.cassa ?? null, new Date().toISOString());
    aggiornaPagine();
    destinazione = `/operazioni/${letto.dati.id}/ripartizione?versione=${esito.versione}`;
    await scriviFlash({ tipo: "successo", testo: `Prospetto di ${esito.codice} salvato: versione ${esito.versione}, in bozza.` });
  } catch (errore) {
    await scriviFlash({ tipo: "errore", testo: messaggioDa(errore) });
  }
  redirect(destinazione, RedirectType.replace);
}

const schemaVersione = z.object({
  id: campo.id({ obbligatorio: MANCA_OPERAZIONE }),
  ripartizione: campo.id({ obbligatorio: "Versione del prospetto mancante: riapri la pagina e riprova." }),
});

type ComandoVersione = (
  utente: Awaited<ReturnType<typeof richiediInterno>>,
  id: string,
  ripartizione: string,
) => Promise<{ versione: number; codice?: string }>;

/** I comandi su una versione salvata: stessa lettura, stesso ritorno, messaggi diversi. */
async function suVersione(dati: FormData, comando: ComandoVersione, testo: (versione: number) => string): Promise<void> {
  const utente = await richiediInterno();
  const letto = leggiModulo(dati, schemaVersione);
  let destinazione = paginaDi(dati.get("id"), "/ripartizione");
  if (!letto.ok) {
    await scriviFlash({ tipo: "errore", testo: letto.stato.messaggio ?? "Comando non valido." });
    redirect(destinazione, RedirectType.replace);
  }
  try {
    const esito = await comando(utente, letto.dati.id, letto.dati.ripartizione);
    aggiornaPagine();
    destinazione = `/operazioni/${letto.dati.id}/ripartizione`;
    await scriviFlash({ tipo: "successo", testo: testo(esito.versione) });
  } catch (errore) {
    await scriviFlash({ tipo: "errore", testo: messaggioDa(errore) });
  }
  redirect(destinazione, RedirectType.replace);
}

export async function approvaRipartizioneAzione(dati: FormData): Promise<void> {
  await suVersione(dati, approvaRipartizione, (v) => `Versione ${v} del prospetto approvata: è quella che vale per i pagamenti.`);
}

export async function annullaApprovazioneAzione(dati: FormData): Promise<void> {
  await suVersione(dati, annullaApprovazione, (v) => `Approvazione della versione ${v} annullata: è di nuovo una bozza.`);
}

export async function eliminaRipartizioneAzione(dati: FormData): Promise<void> {
  await suVersione(dati, eliminaRipartizione, (v) => `Versione ${v} del prospetto eliminata.`);
}
