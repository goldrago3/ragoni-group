"use server";
// Le azioni delle fatture: scrivere una bozza o registrare una ricevuta (con le righe), e poi i
// passaggi della scheda: emettere, inviare allo SDI, chiedere l'esito, riportare in bozza,
// annullare, segnare pagata, togliere il pagamento, eliminare, la nota interna. Ognuna ricomincia
// da capo: chi è (solo interni), che cosa ha scritto, e scrive con i suoi permessi (comeUtente).
// Le regole (stati, numeri, controllo FatturaPA) sono nel server: src/server/moduli/fatture.ts.
// Un file "use server" esporta solo funzioni async: forme e costanti sono in tipi.ts.
import { revalidatePath } from "next/cache";
import { redirect, RedirectType } from "next/navigation";
import { z } from "zod";
import { adesso, dataIso } from "@/lib/formato";
import { campo, type StatoAzione } from "@/lib/moduli";
import { richiediInterno, type Utente } from "@/server/contesto";
import { campiDa, leggiModulo, messaggioDa } from "@/server/moduli/azioni";
import {
  aggiornaEsitoSdi,
  annullaFattura,
  controllaDatiFattura,
  creaFattura,
  eliminaFattura,
  emettiFattura,
  inviaFatturaSdi,
  preparaProgressivo,
  riportaInBozza,
  salvaFattura,
  salvaNotaFattura,
  segnaPagata,
  togliPagamento,
} from "@/server/moduli/fatture";
import type { Flash } from "@/ui";
import { scriviFlash } from "@/ui/server";
import { datiDaModulo, rimappaErrori } from "./_lib/modulo";
import { nomeStato } from "./tipi";

const PERCORSO = "/fatture";
const eId = (valore: unknown): valore is string => z.uuid().safeParse(valore).success;

/** Dopo un cambio: elenco, schede, scadenzario e cruscotto (le fatture aperte ci compaiono). */
function aggiorna() {
  revalidatePath(PERCORSO, "layout");
  revalidatePath("/scadenze", "layout");
  revalidatePath("/");
}

/** La scheda di una fattura (solo con un id valido: mai un indirizzo che arriva dal modulo). */
function scheda(id: string | undefined, ancora?: string): string {
  if (!eId(id)) return PERCORSO;
  return ancora ? `${PERCORSO}/${id}#${ancora}` : `${PERCORSO}/${id}`;
}

/** I campi del modulo come testo (un valore per nome). */
function campiTesto(dati: FormData): Record<string, string> {
  const campi: Record<string, string> = {};
  for (const [nome, valore] of Object.entries(campiDa(dati))) campi[nome] = Array.isArray(valore) ? (valore[0] ?? "") : valore;
  return campi;
}

// ─── Scrivere: bozza nuova, fattura ricevuta, modifica ─────────────────────────────────────

/** Crea (senza il campo «fattura») o corregge una fattura, con tutte le righe insieme. */
export async function scriviFatturaAzione(_prima: StatoAzione, dati: FormData): Promise<StatoAzione> {
  const utente = await richiediInterno();
  const campi = campiTesto(dati);
  const fatturaId = eId(campi.fattura) ? campi.fattura : undefined;
  const { dati: fattura, errori, indici } = datiDaModulo(campi);
  // Gli errori di scrittura (un numero che non è un numero) vincono su quelli delle regole.
  const tutti = { ...rimappaErrori(controllaDatiFattura(fattura), indici), ...errori };
  if (Object.keys(tutti).length > 0) return { messaggio: "Controlla i campi segnati.", errori: tutti, valori: campi };

  let esito;
  try {
    esito = fatturaId ? await salvaFattura(utente, fatturaId, fattura) : await creaFattura(utente, fattura);
  } catch (errore) {
    return { messaggio: messaggioDa(errore), valori: campi };
  }
  if (!esito.ok) return { messaggio: "Controlla i campi segnati.", errori: rimappaErrori(esito.errori, indici), valori: campi };

  await scriviFlash(
    fatturaId
      ? { tipo: "successo", testo: `Fattura ${esito.numero} salvata.` }
      : fattura.direzione === "attiva"
        ? { tipo: "successo", testo: "Bozza salvata.", dettaglio: "Quando è pronta, controllala ed emettila: prenderà il numero della serie." }
        : { tipo: "successo", testo: `Fattura ${esito.numero} registrata.`, dettaglio: "È tra quelle da pagare, con la sua scadenza." },
  );
  aggiorna();
  redirect(scheda(esito.id));
}

// ─── I passaggi della scheda ──────────────────────────────────────────────────────────────

const schemaFattura = z.object({ fattura: campo.id({ obbligatorio: "Fattura non valida: ricarica la pagina." }) });

/**
 * Un passaggio su una fattura: chi è, quale fattura, il lavoro, il messaggio. Si torna sempre
 * alla scheda (o all'elenco, se la fattura non c'è più), con il messaggio in cima.
 */
async function suFattura(dati: FormData, lavoro: (utente: Utente, id: string) => Promise<Flash>, ancora?: string): Promise<void> {
  const utente = await richiediInterno();
  const letto = leggiModulo(dati, schemaFattura);
  if (!letto.ok) {
    await scriviFlash({ tipo: "errore", testo: letto.stato.messaggio ?? "Comando non valido." });
    redirect(PERCORSO, RedirectType.replace);
  }
  const id = letto.dati.fattura;
  try {
    await scriviFlash(await lavoro(utente, id));
  } catch (errore) {
    await scriviFlash({ tipo: "errore", testo: messaggioDa(errore) });
  }
  aggiorna();
  redirect(scheda(id, ancora), RedirectType.replace);
}

export async function emettiFatturaAzione(dati: FormData): Promise<void> {
  await suFattura(dati, async (utente, id) => {
    const { numero, avvisi } = await emettiFattura(utente, id);
    return {
      tipo: "successo",
      testo: `Fattura emessa con il numero ${numero}.`,
      dettaglio: avvisi.length > 0 ? `Da guardare: ${avvisi.map((a) => a.messaggio).join(" ")}` : "Adesso si può inviare allo SDI.",
    };
  });
}

export async function inviaSdiAzione(dati: FormData): Promise<void> {
  await suFattura(
    dati,
    async (utente, id) => {
      const esito = await inviaFatturaSdi(utente, id);
      const stato = nomeStato(esito.stato, "attiva").toLowerCase();
      const dettagli = [
        esito.messaggio,
        esito.ricevuteLette ? null : "Le ricevute dello SDI non sono ancora arrivate: tra qualche minuto usa «Controlla l'esito».",
        esito.avvisoArchivio ? `La copia del file non è finita nei documenti: ${esito.avvisoArchivio}` : null,
        esito.avvisi.length > 0 ? `Da guardare: ${esito.avvisi.map((a) => a.messaggio).join(" ")}` : null,
      ].filter((d): d is string => Boolean(d));
      return {
        tipo: esito.stato === "scartata" ? "errore" : "successo",
        testo: esito.simulato ? `[Simulazione] Inviata allo SDI finto: ${stato}. Non è partito niente.` : `Fattura inviata allo SDI: ${stato}.`,
        dettaglio: dettagli.join(" ").slice(0, 600) || undefined,
      };
    },
    "sdi",
  );
}

export async function aggiornaEsitoAzione(dati: FormData): Promise<void> {
  await suFattura(
    dati,
    async (utente, id) => {
      const esito = await aggiornaEsitoSdi(utente, id);
      const stato = nomeStato(esito.stato, "attiva").toLowerCase();
      return esito.cambiato
        ? { tipo: esito.stato === "scartata" ? "errore" : "successo", testo: `Esito dallo SDI: ${stato}.`, dettaglio: esito.messaggio?.slice(0, 600) ?? undefined }
        : { tipo: "info", testo: "Nessuna novità dallo SDI.", dettaglio: "Riprova più tardi: la consegna può richiedere qualche minuto, a volte qualche giorno." };
    },
    "sdi",
  );
}

export async function preparaFileAzione(dati: FormData): Promise<void> {
  await suFattura(
    dati,
    async (utente, id) => {
      const progressivo = await preparaProgressivo(utente, id);
      return { tipo: "successo", testo: `File pronto (progressivo d'invio ${progressivo}).`, dettaglio: "Adesso si può scaricare o inviare." };
    },
    "sdi",
  );
}

export async function riportaInBozzaAzione(dati: FormData): Promise<void> {
  await suFattura(dati, async (utente, id) => {
    await riportaInBozza(utente, id);
    return { tipo: "successo", testo: "La fattura è di nuovo in bozza.", dettaglio: "Il suo numero è tornato libero: lo riprenderà quando la emetti." };
  });
}

export async function annullaFatturaAzione(dati: FormData): Promise<void> {
  await suFattura(dati, async (utente, id) => {
    const { numero } = await annullaFattura(utente, id);
    return { tipo: "successo", testo: `Fattura ${numero} annullata.`, dettaglio: "Resta nell'elenco, segnata annullata: il numero non si riusa." };
  });
}

const schemaPagamento = z.object({ data: campo.data({ obbligatorio: "Scrivi la data del pagamento." }) });

export async function segnaPagataAzione(dati: FormData): Promise<void> {
  await suFattura(
    dati,
    async (utente, id) => {
      const letto = schemaPagamento.safeParse(campiDa(dati));
      if (!letto.success) return { tipo: "errore", testo: letto.error.issues[0]?.message ?? "Scrivi la data del pagamento." };
      if (letto.data.data > dataIso(adesso())) return { tipo: "errore", testo: "La data del pagamento non può essere nel futuro." };
      await segnaPagata(utente, id, letto.data.data);
      return { tipo: "successo", testo: `Pagamento segnato al ${letto.data.data.split("-").reverse().join("/")}.` };
    },
    "pagamento",
  );
}

export async function togliPagamentoAzione(dati: FormData): Promise<void> {
  await suFattura(
    dati,
    async (utente, id) => {
      await togliPagamento(utente, id);
      return { tipo: "successo", testo: "Pagamento tolto: la fattura è di nuovo da pagare." };
    },
    "pagamento",
  );
}

const schemaNota = z.object({ nota: campo.testo({ massimo: 2000 }) });

export async function salvaNotaAzione(dati: FormData): Promise<void> {
  await suFattura(
    dati,
    async (utente, id) => {
      const letto = schemaNota.safeParse(campiDa(dati));
      if (!letto.success) return { tipo: "errore", testo: letto.error.issues[0]?.message ?? "Nota non valida." };
      await salvaNotaFattura(utente, id, letto.data.nota);
      return { tipo: "successo", testo: letto.data.nota ? "Nota salvata." : "Nota tolta." };
    },
    "nota",
  );
}

/** Elimina una bozza, o una ricevuta registrata per errore: poi si torna all'elenco. */
export async function eliminaFatturaAzione(dati: FormData): Promise<void> {
  const utente = await richiediInterno();
  const letto = leggiModulo(dati, schemaFattura);
  if (!letto.ok) {
    await scriviFlash({ tipo: "errore", testo: letto.stato.messaggio ?? "Comando non valido." });
    redirect(PERCORSO, RedirectType.replace);
  }
  const id = letto.dati.fattura;
  let testo: string;
  try {
    const tolta = await eliminaFattura(utente, id);
    testo = tolta.direzione === "attiva" ? "Bozza eliminata." : `Fattura ricevuta ${tolta.numero} eliminata.`;
  } catch (errore) {
    await scriviFlash({ tipo: "errore", testo: messaggioDa(errore) });
    redirect(scheda(id), RedirectType.replace);
  }
  await scriviFlash({ tipo: "successo", testo, dettaglio: "Resta nel registro attività." });
  aggiorna();
  redirect(PERCORSO, RedirectType.replace);
}
