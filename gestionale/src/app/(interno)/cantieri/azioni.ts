"use server";
// Le azioni del modulo Cantieri. Ognuna ricomincia da capo: chi è (ruolo giusto), che cosa ha
// scritto (schema Zod di _lib/schemi.ts), e scrive con i suoi permessi (comeUtente nel modulo
// del server): le policy del database valgono sempre. Un tecnico non scrive su un cantiere non
// suo anche se chiama l'azione a mano: la RLS non glielo fa vedere né toccare.
//
// Chi fa che cosa:
// - amministratore e soci: tutto (dati, squadra, computo, preventivi, varianti, pagamenti,
//   cronoprogramma, prezziario);
// - impresa assegnata: prepara e presenta i suoi SAL (funzione presenta_sal);
// - direttore dei lavori: approva o rimanda i SAL presentati (funzione approva_sal);
// - tutta la squadra: diario con le foto e avanzamento delle attività.
//
// I comandi di riga (cambia stato, togli, segna pagato) tornano alla pagina con un messaggio;
// i moduli restituiscono lo stato con gli errori campo per campo.
import { revalidatePath } from "next/cache";
import { redirect, RedirectType } from "next/navigation";
import type { z } from "zod";
import { formatoData, formatoEuro } from "@/lib/formato";
import type { StatoAzione } from "@/lib/moduli";
import { richiediInterno, richiediUtente, type Utente } from "@/server/contesto";
import { caricaDocumento, confermaCaricamento, preparaCaricamento, type NuovoDocumento } from "@/server/documenti";
import { leggiModulo, messaggioDa } from "@/server/moduli/azioni";
import {
  annullaPagamento,
  approvaSal,
  aggiornaAvanzamento,
  aggiornaRitenutaSal,
  assegnaAlCantiere,
  baseSal,
  cambiaStatoPreventivo,
  creaCantiere,
  decidiVariante,
  eId,
  eNumeroSalDoppio,
  eliminaAttivita,
  eliminaPreventivo,
  eliminaSal,
  eliminaVariante,
  eliminaVoceComputo,
  eliminaVoceDiario,
  leggiCantiere,
  leggiSal,
  leggiVoceDiario,
  modificaCantiere,
  presentaSalImpresa,
  riapriSal,
  riportaSalApprovato,
  salvaAttivita,
  salvaPagamento,
  salvaPreventivo,
  salvaSalInterno,
  salvaVariante,
  salvaVociPreventivo,
  salvaVoceComputo,
  salvaVoceDiario,
  segnaPagamentoFatto,
  segnaSalPagato,
  togliDalCantiere,
  type DatiSalDb,
  type VoceDiario,
} from "@/server/moduli/cantieri";
import { eliminaPrezzo, leggiPrezzo, registraPrezzo, registraPrezziDaPreventivo } from "@/server/moduli/prezziario";
import { eInterno } from "@/server/ruoli";
import { scriviFlash } from "@/ui/server";
import { indirizzoCantiere, indirizzoLavorazione, NOMI_RUOLI_CANTIERE, NOMI_STATI_PREVENTIVO, NOMI_STATI_VARIANTE, type SchedaCantiere } from "./_lib/nomi";
import { vociDelSal } from "./_lib/sal";
import {
  schemaApprovaSal,
  schemaAssegnazione,
  schemaAttivita,
  schemaAttivitaSemplice,
  schemaAvanzamento,
  schemaDecisioneVariante,
  schemaDiarioSemplice,
  schemaEliminaPrezzo,
  schemaEliminaVoceComputo,
  schemaFineDiario,
  schemaModificaCantiere,
  schemaNuovoCantiere,
  schemaPagamento,
  schemaPagamentoSemplice,
  schemaPrezzo,
  schemaPreventivo,
  schemaPreventivoSemplice,
  schemaRitenutaSal,
  schemaSal,
  schemaSalSemplice,
  schemaSegnaPagato,
  schemaStatoPreventivo,
  schemaTogliAssegnazione,
  schemaVariante,
  schemaVarianteSemplice,
  schemaVoceComputo,
  schemaVoceDiario,
  schemaVociPreventivo,
  statoCoerente,
} from "./_lib/schemi";
import type { EsitoVoceDiario, PrenotazioneFoto } from "./tipi";

/** Interni e collaboratori: i comandi della squadra (SAL, diario, avanzamento) li usano tutti. */
const RUOLI = ["amministratore", "socio", "collaboratore"] as const;

/** Dopo un cambio: la scheda del cantiere con tutte le sue parti, e l'elenco. */
function aggiorna(cantiereId: string) {
  revalidatePath(`/cantieri/${cantiereId}`, "layout");
  revalidatePath("/cantieri");
}

/** Dove tornare se un comando di riga non va: la parte del cantiere, o l'elenco. */
function ritorno(dati: FormData, scheda: SchedaCantiere): string {
  const id = dati.get("cantiereId");
  return typeof id === "string" && eId(id) ? indirizzoCantiere(id, scheda) : "/cantieri";
}

function primoErrore(stato: StatoAzione): string {
  return Object.values(stato.errori ?? {})[0] ?? stato.messaggio ?? "Comando non valido: ricarica la pagina e riprova.";
}

interface Fatto {
  testo: string;
  dettaglio?: string;
  /** Dove andare dopo, se non è la parte del cantiere da cui si è partiti. */
  destinazione?: string;
}

/** Un comando di riga: legge, esegue, scrive il messaggio e torna alla pagina. */
async function comando<S extends z.ZodType>(dati: FormData, schema: S, scheda: SchedaCantiere, esegui: (d: z.output<S>) => Promise<Fatto>): Promise<void> {
  let destinazione = ritorno(dati, scheda);
  const letto = leggiModulo(dati, schema);
  if (!letto.ok) {
    await scriviFlash({ tipo: "errore", testo: primoErrore(letto.stato) });
    redirect(destinazione, RedirectType.replace);
  }
  try {
    const fatto = await esegui(letto.dati);
    if (fatto.destinazione) destinazione = fatto.destinazione;
    await scriviFlash({ tipo: "successo", testo: fatto.testo, dettaglio: fatto.dettaglio });
  } catch (errore) {
    await scriviFlash({ tipo: "errore", testo: messaggioDa(errore) });
  }
  redirect(destinazione, RedirectType.replace);
}

// ─── Cantiere e squadra ─────────────────────────────────────────────────────────────────

export async function creaCantiereAzione(_prima: StatoAzione, dati: FormData): Promise<StatoAzione> {
  const utente = await richiediInterno();
  const letto = leggiModulo(dati, schemaNuovoCantiere);
  if (!letto.ok) return letto.stato;
  const { committente, beneId, clienteId, operazioneId, ...d } = letto.dati;
  let id: string;
  try {
    id = await creaCantiere(
      utente,
      committente === "operazione" ? { operazioneId: operazioneId as string } : { beneId: beneId as string, clienteId: clienteId as string },
      d,
    );
  } catch (errore) {
    return { messaggio: messaggioDa(errore), valori: letto.valori };
  }
  aggiorna(id);
  await scriviFlash({ tipo: "successo", testo: "Cantiere creato.", dettaglio: "Adesso assegna la squadra e scrivi il computo metrico." });
  redirect(indirizzoCantiere(id));
}

export async function modificaCantiereAzione(_prima: StatoAzione, dati: FormData): Promise<StatoAzione> {
  const utente = await richiediInterno();
  const letto = leggiModulo(dati, schemaModificaCantiere);
  if (!letto.ok) return letto.stato;
  const { cantiereId, clienteId, ...d } = letto.dati;
  try {
    await modificaCantiere(utente, cantiereId, clienteId, d);
  } catch (errore) {
    return { messaggio: messaggioDa(errore), valori: letto.valori };
  }
  aggiorna(cantiereId);
  await scriviFlash({ tipo: "successo", testo: "Dati del cantiere salvati." });
  redirect(indirizzoCantiere(cantiereId));
}

export async function assegnaAzione(dati: FormData): Promise<void> {
  const utente = await richiediInterno();
  await comando(dati, schemaAssegnazione, "riepilogo", async (d) => {
    await assegnaAlCantiere(utente, d.cantiereId, d.utenteId, d.ruolo);
    aggiorna(d.cantiereId);
    return {
      testo: `Persona assegnata come ${NOMI_RUOLI_CANTIERE[d.ruolo].toLowerCase()}.`,
      dettaglio: "Da adesso trova il cantiere tra i suoi, anche dal telefono.",
      destinazione: `/cantieri/${d.cantiereId}/modifica#squadra`,
    };
  });
}

export async function togliAssegnazioneAzione(dati: FormData): Promise<void> {
  const utente = await richiediInterno();
  await comando(dati, schemaTogliAssegnazione, "riepilogo", async (d) => {
    await togliDalCantiere(utente, d.cantiereId, d.assegnazioneId);
    aggiorna(d.cantiereId);
    return { testo: "Persona tolta dalla squadra del cantiere.", destinazione: `/cantieri/${d.cantiereId}/modifica#squadra` };
  });
}

// ─── Computo metrico ────────────────────────────────────────────────────────────────────

export async function salvaVoceComputoAzione(_prima: StatoAzione, dati: FormData): Promise<StatoAzione> {
  const utente = await richiediInterno();
  const letto = leggiModulo(dati, schemaVoceComputo);
  if (!letto.ok) return letto.stato;
  const { cantiereId, voceId, prezziarioId, ...d } = letto.dati;
  try {
    // Dal prezziario: quello che non è scritto nel modulo si prende dal prezzo scelto.
    const prezzo = prezziarioId ? await leggiPrezzo(utente, prezziarioId) : null;
    if (prezziarioId && !prezzo) return { messaggio: "Il prezzo scelto non è più nel prezziario.", valori: letto.valori };
    await salvaVoceComputo(utente, cantiereId, voceId, {
      codice: d.codice ?? prezzo?.codiceRegionale ?? undefined,
      categoria: d.categoria ?? prezzo?.categoria ?? "",
      descrizione: d.descrizione ?? prezzo?.lavorazione ?? "",
      unitaMisura: d.unitaMisura ?? prezzo?.unitaMisura ?? "",
      quantita: d.quantita,
      prezzoRiferimento: d.prezzoRiferimento ?? prezzo?.prezzoUnitario,
    });
  } catch (errore) {
    return { messaggio: messaggioDa(errore), valori: letto.valori };
  }
  aggiorna(cantiereId);
  await scriviFlash({ tipo: "successo", testo: voceId ? "Voce del computo salvata." : "Voce aggiunta al computo." });
  redirect(indirizzoCantiere(cantiereId, "computo"));
}

export async function eliminaVoceComputoAzione(dati: FormData): Promise<void> {
  const utente = await richiediInterno();
  await comando(dati, schemaEliminaVoceComputo, "computo", async (d) => {
    await eliminaVoceComputo(utente, d.cantiereId, d.voceId);
    aggiorna(d.cantiereId);
    return { testo: "Voce tolta dal computo.", dettaglio: "Le voci dei preventivi e dei SAL collegate restano, senza voce di computo." };
  });
}

// ─── Preventivi ─────────────────────────────────────────────────────────────────────────

export async function salvaPreventivoAzione(_prima: StatoAzione, dati: FormData): Promise<StatoAzione> {
  const utente = await richiediInterno();
  const letto = leggiModulo(dati, schemaPreventivo);
  if (!letto.ok) return letto.stato;
  const { cantiereId, preventivoId, ...d } = letto.dati;
  let id: string;
  try {
    id = await salvaPreventivo(utente, cantiereId, preventivoId, d);
  } catch (errore) {
    return { messaggio: messaggioDa(errore), valori: letto.valori };
  }
  aggiorna(cantiereId);
  await scriviFlash({
    tipo: "successo",
    testo: preventivoId ? "Preventivo salvato." : "Preventivo aggiunto.",
    dettaglio: preventivoId ? undefined : "Scrivi i prezzi dell'impresa voce per voce: servono per il confronto e per i SAL.",
  });
  redirect(`/cantieri/${cantiereId}/preventivi/${id}`);
}

export async function salvaVociPreventivoAzione(_prima: StatoAzione, dati: FormData): Promise<StatoAzione> {
  const utente = await richiediInterno();
  const letto = leggiModulo(dati, schemaVociPreventivo);
  if (!letto.ok) return letto.stato;
  const d = letto.dati;
  let esito: { voci: number; totale: number };
  try {
    esito = await salvaVociPreventivo(
      utente,
      d.cantiereId,
      d.preventivoId,
      d.righe.map((r) => ({
        id: r.id,
        computoVoceId: r.computoVoceId,
        descrizione: r.descrizione,
        unitaMisura: r.unitaMisura,
        quantita: r.quantita,
        prezzoUnitario: r.prezzoUnitario,
        importo: r.importo,
      })),
      d.togli,
      d.aggiornaTotale,
    );
  } catch (errore) {
    return { messaggio: messaggioDa(errore), valori: letto.valori };
  }
  aggiorna(d.cantiereId);
  await scriviFlash({
    tipo: "successo",
    testo: `Voci del preventivo salvate: ${esito.voci}.`,
    dettaglio: d.aggiornaTotale ? `Il totale ora è la somma delle voci: ${formatoEuro(esito.totale)}.` : undefined,
  });
  redirect(`/cantieri/${d.cantiereId}/preventivi/${d.preventivoId}`);
}

export async function statoPreventivoAzione(dati: FormData): Promise<void> {
  const utente = await richiediInterno();
  await comando(dati, schemaStatoPreventivo, "preventivi", async (d) => {
    await cambiaStatoPreventivo(utente, d.cantiereId, d.preventivoId, d.stato);
    aggiorna(d.cantiereId);
    return {
      testo: `Preventivo segnato «${NOMI_STATI_PREVENTIVO[d.stato].etichetta}».`,
      dettaglio: d.stato === "scelto" ? "Conta nel margine e l'impresa entra tra le persone del cantiere." : undefined,
    };
  });
}

export async function eliminaPreventivoAzione(dati: FormData): Promise<void> {
  const utente = await richiediInterno();
  await comando(dati, schemaPreventivoSemplice, "preventivi", async (d) => {
    await eliminaPreventivo(utente, d.cantiereId, d.preventivoId);
    aggiorna(d.cantiereId);
    return { testo: "Preventivo tolto.", destinazione: indirizzoCantiere(d.cantiereId, "preventivi") };
  });
}

/** I prezzi delle voci del preventivo entrano nel prezziario: righe nuove, mai sovrascritte. */
export async function registraPrezziPreventivoAzione(dati: FormData): Promise<void> {
  const utente = await richiediInterno();
  await comando(dati, schemaPreventivoSemplice, "preventivi", async (d) => {
    const { registrati, saltati } = await registraPrezziDaPreventivo(utente, d.cantiereId, d.preventivoId);
    revalidatePath("/cantieri/prezziario", "layout");
    aggiorna(d.cantiereId);
    return {
      testo: registrati === 1 ? "1 prezzo registrato nel prezziario." : `${registrati} prezzi registrati nel prezziario.`,
      dettaglio: saltati > 0 ? `${saltati} voci saltate: senza prezzo unitario o già registrate da questo preventivo.` : undefined,
      destinazione: `/cantieri/${d.cantiereId}/preventivi/${d.preventivoId}`,
    };
  });
}

// ─── SAL ────────────────────────────────────────────────────────────────────────────────

/**
 * Prepara o presenta un SAL. L'impresa del cantiere lo fa per sé (presenta_sal: l'impresa è
 * quella del suo accesso); un interno lo prepara per un'impresa. L'importo delle voci matura
 * dall'avanzamento sul contratto (vociDelSal); il totale, se non è scritto, è la loro somma.
 */
export async function salvaSalAzione(_prima: StatoAzione, dati: FormData): Promise<StatoAzione> {
  const utente = await richiediUtente({ ruoli: RUOLI });
  const letto = leggiModulo(dati, schemaSal);
  if (!letto.ok) return letto.stato;
  const d = letto.dati;
  const valori = letto.valori;
  let id: string;
  let numero = d.numero;
  try {
    const cantiere = await leggiCantiere(utente, d.cantiereId);
    if (!cantiere) return { messaggio: "Il cantiere non esiste o non è tra i tuoi.", valori };
    const interno = eInterno(utente.ruolo);
    const comeImpresa = !interno && cantiere.miei_ruoli.includes("impresa");
    if (!interno && !comeImpresa) {
      return { messaggio: "Il SAL lo prepara l'impresa del cantiere; il direttore dei lavori lo approva.", valori };
    }
    const impresaId = interno ? d.impresaId : (utente.contattoId ?? undefined);
    if (!impresaId) {
      return interno
        ? { messaggio: "Controlla i campi segnati.", errori: { impresaId: "Scegli l'impresa del SAL." }, valori }
        : { messaggio: "Il tuo accesso non è collegato a un'impresa della rubrica: chiedi a Ragoni di collegarlo.", valori };
    }
    if (d.salId) {
      const sal = await leggiSal(utente, d.cantiereId, d.salId);
      if (!sal) return { messaggio: "Il SAL non esiste o non è tra i tuoi.", valori };
      if (sal.stato !== "bozza") {
        return { messaggio: sal.stato === "respinto" ? "Il SAL è stato rimandato: riaprilo prima di correggerlo." : "Si corregge solo un SAL in bozza.", valori };
      }
      // presenta_sal riconosce il SAL dell'impresa dal numero: in bozza il numero non cambia.
      if (comeImpresa) numero = sal.numero;
    }
    const base = await baseSal(utente, d.cantiereId, impresaId, d.salId);
    const voci = vociDelSal(
      d.righe,
      base.map((b) => ({ computoVoceId: b.computo_voce_id, contratto: b.contratto, precedente: b.precedente })),
    );
    if (!voci.ok) return { messaggio: "Controlla le voci segnate.", errori: voci.errori, valori };
    const importo = d.importo ?? voci.totale;
    if (importo <= 0) {
      return {
        messaggio: "Il SAL non ha importo.",
        errori: { importo: "Scrivi l'avanzamento di almeno una voce, oppure l'importo del SAL." },
        valori,
      };
    }
    const sal: DatiSalDb = { numero, data: d.data, periodoDal: d.periodoDal, periodoAl: d.periodoAl, importo, voci: voci.voci, presenta: d.presenta };
    id = comeImpresa
      ? await presentaSalImpresa(utente, d.cantiereId, sal, d.salId)
      : await salvaSalInterno(utente, d.cantiereId, d.salId, { ...sal, impresaId, ritenuta: d.ritenuta ?? 0, note: d.note });
  } catch (errore) {
    // Un numero già usato dall'impresa: si corregge sul campo, senza toccare l'altro SAL.
    if (eNumeroSalDoppio(errore)) return { messaggio: "Controlla i campi segnati.", errori: { numero: errore.message }, valori };
    return { messaggio: messaggioDa(errore), valori };
  }
  aggiorna(d.cantiereId);
  await scriviFlash(
    d.presenta
      ? { tipo: "successo", testo: `SAL n. ${numero} presentato.`, dettaglio: "Il direttore dei lavori lo trova tra i SAL da approvare." }
      : { tipo: "successo", testo: `SAL n. ${numero} salvato in bozza.`, dettaglio: "Quando è pronto, presentalo al direttore dei lavori." },
  );
  redirect(`/cantieri/${d.cantiereId}/sal/${id}`);
}

/** Il direttore dei lavori (o un interno) approva o rimanda: lo decide la funzione approva_sal. */
export async function decidiSalAzione(_prima: StatoAzione, dati: FormData): Promise<StatoAzione> {
  const utente = await richiediUtente({ ruoli: RUOLI });
  const letto = leggiModulo(dati, schemaApprovaSal);
  if (!letto.ok) return letto.stato;
  const d = letto.dati;
  try {
    await approvaSal(utente, d.cantiereId, d.salId, d.esito === "approva", d.nota);
  } catch (errore) {
    return { messaggio: messaggioDa(errore), valori: letto.valori };
  }
  aggiorna(d.cantiereId);
  await scriviFlash(
    d.esito === "approva"
      ? { tipo: "successo", testo: "SAL approvato.", dettaglio: "Conta nell'avanzamento dei lavori; il pagamento lo fa il committente all'impresa." }
      : { tipo: "successo", testo: "SAL rimandato all'impresa.", dettaglio: "L'impresa legge la tua nota, lo riapre, lo corregge e lo ripresenta." },
  );
  redirect(`/cantieri/${d.cantiereId}/sal/${d.salId}`);
}

export async function riapriSalAzione(dati: FormData): Promise<void> {
  const utente = await richiediUtente({ ruoli: RUOLI });
  await comando(dati, schemaSalSemplice, "sal", async (d) => {
    await riapriSal(utente, d.cantiereId, d.salId);
    aggiorna(d.cantiereId);
    return { testo: "SAL riaperto in bozza.", dettaglio: "Correggilo e presentalo di nuovo.", destinazione: `/cantieri/${d.cantiereId}/sal/${d.salId}/modifica` };
  });
}

export async function eliminaSalAzione(dati: FormData): Promise<void> {
  const utente = await richiediInterno();
  await comando(dati, schemaSalSemplice, "sal", async (d) => {
    await eliminaSal(utente, d.cantiereId, d.salId);
    aggiorna(d.cantiereId);
    return { testo: "SAL eliminato.", destinazione: indirizzoCantiere(d.cantiereId, "sal") };
  });
}

export async function salPagatoAzione(dati: FormData): Promise<void> {
  const utente = await richiediInterno();
  await comando(dati, schemaSalSemplice, "sal", async (d) => {
    await segnaSalPagato(utente, d.cantiereId, d.salId);
    aggiorna(d.cantiereId);
    return { testo: "SAL segnato come pagato.", destinazione: `/cantieri/${d.cantiereId}/sal/${d.salId}` };
  });
}

/** Un SAL segnato pagato per errore torna tra gli approvati (non se i pagamenti lo coprono tutto). */
export async function salApprovatoAzione(dati: FormData): Promise<void> {
  const utente = await richiediInterno();
  await comando(dati, schemaSalSemplice, "sal", async (d) => {
    await riportaSalApprovato(utente, d.cantiereId, d.salId);
    aggiorna(d.cantiereId);
    return {
      testo: "SAL rimesso tra gli approvati.",
      dettaglio: "Il residuo da pagare all'impresa torna a contare.",
      destinazione: `/cantieri/${d.cantiereId}/sal/${d.salId}`,
    };
  });
}

export async function ritenutaSalAzione(_prima: StatoAzione, dati: FormData): Promise<StatoAzione> {
  const utente = await richiediInterno();
  const letto = leggiModulo(dati, schemaRitenutaSal);
  if (!letto.ok) return letto.stato;
  const d = letto.dati;
  try {
    await aggiornaRitenutaSal(utente, d.cantiereId, d.salId, d.ritenuta, d.note);
  } catch (errore) {
    return { messaggio: messaggioDa(errore), valori: letto.valori };
  }
  aggiorna(d.cantiereId);
  await scriviFlash({ tipo: "successo", testo: "Ritenuta e note del SAL salvate." });
  redirect(`/cantieri/${d.cantiereId}/sal/${d.salId}`);
}

// ─── Varianti ───────────────────────────────────────────────────────────────────────────

export async function salvaVarianteAzione(_prima: StatoAzione, dati: FormData): Promise<StatoAzione> {
  const utente = await richiediInterno();
  const letto = leggiModulo(dati, schemaVariante);
  if (!letto.ok) return letto.stato;
  const { cantiereId, varianteId, ...d } = letto.dati;
  try {
    await salvaVariante(utente, cantiereId, varianteId, d);
  } catch (errore) {
    return { messaggio: messaggioDa(errore), valori: letto.valori };
  }
  aggiorna(cantiereId);
  await scriviFlash({
    tipo: "successo",
    testo: varianteId ? `Variante n. ${d.numero} salvata.` : `Variante n. ${d.numero} proposta.`,
    dettaglio: "Conta nel margine quando è approvata.",
  });
  redirect(indirizzoCantiere(cantiereId, "varianti"));
}

export async function decidiVarianteAzione(dati: FormData): Promise<void> {
  const utente = await richiediInterno();
  await comando(dati, schemaDecisioneVariante, "varianti", async (d) => {
    await decidiVariante(utente, d.cantiereId, d.varianteId, d.decisione, d.data);
    aggiorna(d.cantiereId);
    return {
      testo: `Variante segnata «${NOMI_STATI_VARIANTE[d.decisione].etichetta}».`,
      dettaglio: d.decisione === "approvata" ? "Il suo importo entra nella spesa prevista e nel margine." : undefined,
    };
  });
}

export async function eliminaVarianteAzione(dati: FormData): Promise<void> {
  const utente = await richiediInterno();
  await comando(dati, schemaVarianteSemplice, "varianti", async (d) => {
    await eliminaVariante(utente, d.cantiereId, d.varianteId);
    aggiorna(d.cantiereId);
    return { testo: "Variante tolta.", destinazione: indirizzoCantiere(d.cantiereId, "varianti") };
  });
}

// ─── Pagamenti (dal committente all'impresa o al tecnico: Ragoni non incassa né paga) ─────

export async function salvaPagamentoAzione(_prima: StatoAzione, dati: FormData): Promise<StatoAzione> {
  const utente = await richiediInterno();
  const letto = leggiModulo(dati, schemaPagamento);
  if (!letto.ok) return letto.stato;
  const { cantiereId, pagamentoId, ...d } = letto.dati;
  try {
    await salvaPagamento(utente, cantiereId, pagamentoId, d);
  } catch (errore) {
    return { messaggio: messaggioDa(errore), valori: letto.valori };
  }
  aggiorna(cantiereId);
  await scriviFlash({
    tipo: "successo",
    testo: d.stato === "pagato" ? `Pagamento di ${formatoEuro(d.importo)} registrato.` : `Pagamento di ${formatoEuro(d.importo)} previsto.`,
  });
  redirect(indirizzoCantiere(cantiereId, "pagamenti"));
}

export async function segnaPagatoAzione(dati: FormData): Promise<void> {
  const utente = await richiediInterno();
  await comando(dati, schemaSegnaPagato, "pagamenti", async (d) => {
    await segnaPagamentoFatto(utente, d.cantiereId, d.pagamentoId, d.dataPagamento);
    aggiorna(d.cantiereId);
    return { testo: `Pagamento segnato come fatto il ${formatoData(d.dataPagamento)}.` };
  });
}

export async function annullaPagamentoAzione(dati: FormData): Promise<void> {
  const utente = await richiediInterno();
  await comando(dati, schemaPagamentoSemplice, "pagamenti", async (d) => {
    await annullaPagamento(utente, d.cantiereId, d.pagamentoId);
    aggiorna(d.cantiereId);
    return { testo: "Pagamento annullato.", dettaglio: "Resta nell'elenco, barrato, e non conta più nei totali.", destinazione: indirizzoCantiere(d.cantiereId, "pagamenti") };
  });
}

// ─── Diario e foto ──────────────────────────────────────────────────────────────────────

/** Salva la voce del diario e restituisce il suo id: il browser ci carica poi le foto. */
export async function salvaVoceDiarioAzione(_prima: StatoAzione, dati: FormData): Promise<EsitoVoceDiario> {
  const utente = await richiediUtente({ ruoli: RUOLI });
  const letto = leggiModulo(dati, schemaVoceDiario);
  if (!letto.ok) return letto.stato;
  const { cantiereId, diarioId, ...d } = letto.dati;
  try {
    const id = await salvaVoceDiario(utente, cantiereId, diarioId, d, eInterno(utente.ruolo));
    return { ok: true, diarioId: id };
  } catch (errore) {
    return { messaggio: messaggioDa(errore), valori: letto.valori };
  }
}

/** La voce a cui si attaccano le foto: del cantiere, e per i collaboratori una voce loro. */
async function voceDelleFoto(utente: Utente, dati: FormData): Promise<{ ok: true; voce: VoceDiario; cantiereId: string } | { ok: false; stato: StatoAzione }> {
  const letto = leggiModulo(dati, schemaDiarioSemplice);
  if (!letto.ok) return letto;
  const voce = await leggiVoceDiario(utente, letto.dati.cantiereId, letto.dati.diarioId);
  if (!voce) return { ok: false, stato: { messaggio: "La voce del diario non esiste." } };
  if (!eInterno(utente.ruolo) && voce.autore_id !== utente.id) {
    return { ok: false, stato: { messaggio: "Le foto si aggiungono alle proprie voci del diario." } };
  }
  return { ok: true, voce, cantiereId: letto.dati.cantiereId };
}

function documentoFoto(utente: Utente, voce: VoceDiario, cantiereId: string): NuovoDocumento {
  return {
    titolo: `Foto del diario, ${formatoData(voce.data)}`,
    tipo: "foto",
    dataDocumento: voce.data,
    cantiereId,
    diarioId: voce.id,
    // Il cliente le vede con la voce, se un interno l'ha resa visibile; i collaboratori non decidono.
    visibileCliente: eInterno(utente.ruolo) && voce.visibile_cliente,
    visibileInvestitori: false,
    visibileCollaboratori: true,
  };
}

const SOLO_FOTO = "Qui vanno solo foto (JPEG, PNG, HEIC o WebP).";

/** Una foto fino a 4 MB (di norma già ridotta dal browser): passa da qui. */
export async function caricaFotoDiarioAzione(dati: FormData): Promise<StatoAzione> {
  const utente = await richiediUtente({ ruoli: RUOLI });
  const trovata = await voceDelleFoto(utente, dati);
  if (!trovata.ok) return trovata.stato;
  const file = dati.get("file");
  if (!(file instanceof File) || file.size === 0) return { messaggio: "Scegli la foto da caricare." };
  if (!file.type.startsWith("image/")) return { messaggio: SOLO_FOTO };
  try {
    await caricaDocumento(utente, file, documentoFoto(utente, trovata.voce, trovata.cantiereId));
  } catch (errore) {
    return { messaggio: messaggioDa(errore) };
  }
  return { ok: true, conferma: "Foto caricata." };
}

/** Una foto più grande: link firmato per mandarla all'archivio, poi la conferma. */
export async function preparaFotoDiarioAzione(dati: FormData): Promise<PrenotazioneFoto> {
  const utente = await richiediUtente({ ruoli: RUOLI });
  const trovata = await voceDelleFoto(utente, dati);
  if (!trovata.ok) return trovata;
  const nome = String(dati.get("nomeFile") ?? "").slice(0, 300);
  const dimensione = Number(dati.get("dimensione"));
  const mime = String(dati.get("mime") ?? "").slice(0, 120);
  if (!mime.startsWith("image/")) return { ok: false, stato: { messaggio: SOLO_FOTO } };
  try {
    const { indirizzo, ricevuta } = await preparaCaricamento(utente, { nome, dimensione, mime }, documentoFoto(utente, trovata.voce, trovata.cantiereId));
    return { ok: true, indirizzo, ricevuta };
  } catch (errore) {
    return { ok: false, stato: { messaggio: messaggioDa(errore) } };
  }
}

export async function confermaFotoDiarioAzione(ricevuta: string): Promise<StatoAzione> {
  const utente = await richiediUtente({ ruoli: RUOLI });
  try {
    await confermaCaricamento(utente, String(ricevuta).slice(0, 8000));
  } catch (errore) {
    return { messaggio: messaggioDa(errore) };
  }
  return { ok: true, conferma: "Foto caricata." };
}

/** Dopo voce e foto: il messaggio e il ritorno al diario, sulla voce. */
export async function chiudiDiarioAzione(dati: FormData): Promise<void> {
  await richiediUtente({ ruoli: RUOLI });
  const letto = leggiModulo(dati, schemaFineDiario);
  if (!letto.ok) {
    await scriviFlash({ tipo: "errore", testo: primoErrore(letto.stato) });
    redirect(ritorno(dati, "diario"), RedirectType.replace);
  }
  const { cantiereId, diarioId, nuova, caricate = 0, scartate = 0 } = letto.dati;
  aggiorna(cantiereId);
  const salvata = nuova ? "Voce aggiunta al diario" : "Voce del diario salvata";
  const conFoto = caricate === 0 ? "." : caricate === 1 ? ", con 1 foto." : `, con ${caricate} foto.`;
  await scriviFlash(
    scartate > 0
      ? {
          tipo: "attenzione",
          testo: `${salvata}, ma ${scartate === 1 ? "1 foto non è stata caricata" : `${scartate} foto non sono state caricate`}.`,
          dettaglio: "Riprova da «Modifica» sulla voce: le foto già caricate restano.",
        }
      : { tipo: "successo", testo: `${salvata}${conFoto}` },
  );
  redirect(`${indirizzoCantiere(cantiereId, "diario")}#voce-${diarioId}`);
}

export async function eliminaVoceDiarioAzione(dati: FormData): Promise<void> {
  const utente = await richiediInterno();
  await comando(dati, schemaDiarioSemplice, "diario", async (d) => {
    await eliminaVoceDiario(utente, d.cantiereId, d.diarioId);
    aggiorna(d.cantiereId);
    return { testo: "Voce tolta dal diario.", dettaglio: "Le sue foto restano tra i documenti del cantiere.", destinazione: indirizzoCantiere(d.cantiereId, "diario") };
  });
}

// ─── Cronoprogramma ─────────────────────────────────────────────────────────────────────

export async function salvaAttivitaAzione(_prima: StatoAzione, dati: FormData): Promise<StatoAzione> {
  const utente = await richiediInterno();
  const letto = leggiModulo(dati, schemaAttivita);
  if (!letto.ok) return letto.stato;
  const { cantiereId, attivitaId, stato, completamento, ...d } = letto.dati;
  try {
    await salvaAttivita(utente, cantiereId, attivitaId, { ...d, ...statoCoerente(stato, completamento ?? 0) });
  } catch (errore) {
    return { messaggio: messaggioDa(errore), valori: letto.valori };
  }
  aggiorna(cantiereId);
  await scriviFlash({ tipo: "successo", testo: attivitaId ? `Attività «${d.titolo}» salvata.` : `Attività «${d.titolo}» aggiunta al cronoprogramma.` });
  redirect(indirizzoCantiere(cantiereId, "cronoprogramma"));
}

/** Stato e avanzamento di un'attività: anche la squadra del cantiere (aggiorna_attivita_cantiere). */
export async function avanzamentoAzione(_prima: StatoAzione, dati: FormData): Promise<StatoAzione> {
  const utente = await richiediUtente({ ruoli: RUOLI });
  const letto = leggiModulo(dati, schemaAvanzamento);
  if (!letto.ok) return letto.stato;
  const { cantiereId, attivitaId, stato, completamento, note } = letto.dati;
  const coerente = statoCoerente(stato, completamento);
  try {
    await aggiornaAvanzamento(utente, cantiereId, attivitaId, { ...coerente, note });
  } catch (errore) {
    return { messaggio: messaggioDa(errore), valori: letto.valori };
  }
  aggiorna(cantiereId);
  await scriviFlash({ tipo: "successo", testo: `Avanzamento salvato: ${coerente.completamento}%.` });
  redirect(indirizzoCantiere(cantiereId, "cronoprogramma"));
}

export async function eliminaAttivitaAzione(dati: FormData): Promise<void> {
  const utente = await richiediInterno();
  await comando(dati, schemaAttivitaSemplice, "cronoprogramma", async (d) => {
    await eliminaAttivita(utente, d.cantiereId, d.attivitaId);
    aggiorna(d.cantiereId);
    return { testo: "Attività tolta dal cronoprogramma.", destinazione: indirizzoCantiere(d.cantiereId, "cronoprogramma") };
  });
}

// ─── Prezziario (storico: un prezzo nuovo è una riga nuova, mai una sovrascrittura) ────────

export async function salvaPrezzoAzione(_prima: StatoAzione, dati: FormData): Promise<StatoAzione> {
  const utente = await richiediInterno();
  const letto = leggiModulo(dati, schemaPrezzo);
  if (!letto.ok) return letto.stato;
  let chiave: string;
  try {
    ({ chiave } = await registraPrezzo(utente, letto.dati));
  } catch (errore) {
    return { messaggio: messaggioDa(errore), valori: letto.valori };
  }
  revalidatePath("/cantieri/prezziario", "layout");
  await scriviFlash({
    tipo: "successo",
    testo: `Prezzo registrato: ${letto.dati.lavorazione}, ${formatoEuro(letto.dati.prezzoUnitario)} al ${letto.dati.unitaMisura}.`,
    dettaglio: "I prezzi di prima restano nello storico.",
  });
  redirect(indirizzoLavorazione(chiave));
}

export async function eliminaPrezzoAzione(dati: FormData): Promise<void> {
  const utente = await richiediInterno();
  const letto = leggiModulo(dati, schemaEliminaPrezzo);
  if (!letto.ok) {
    await scriviFlash({ tipo: "errore", testo: primoErrore(letto.stato) });
    redirect("/cantieri/prezziario", RedirectType.replace);
  }
  let destinazione = "/cantieri/prezziario";
  try {
    const { lavorazione, chiave } = await eliminaPrezzo(utente, letto.dati.prezzoId);
    destinazione = indirizzoLavorazione(chiave);
    revalidatePath("/cantieri/prezziario", "layout");
    await scriviFlash({ tipo: "successo", testo: `Prezzo tolto dallo storico di «${lavorazione}».`, dettaglio: "Si toglie solo un prezzo scritto per sbaglio." });
  } catch (errore) {
    await scriviFlash({ tipo: "errore", testo: messaggioDa(errore) });
  }
  redirect(destinazione, RedirectType.replace);
}
