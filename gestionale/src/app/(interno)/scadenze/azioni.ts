"use server";
// Le azioni dello scadenzario: scrivere una scadenza a mano (nuova o corretta), segnarla fatta,
// annullarla o riaprirla, eliminarla. Ognuna ricomincia da capo: chi è (solo interni: la tabella
// scadenze è loro, 0009), che cosa ha scritto (Zod), e scrive con i suoi permessi (comeUtente).
// Le altre voci dello scadenzario (fatture, aste, flussi, attività) si cambiano nella loro scheda.
// Un file "use server" esporta solo funzioni async: forme e costanti sono in tipi.ts.
import { revalidatePath } from "next/cache";
import { redirect, RedirectType } from "next/navigation";
import { z } from "zod";
import { campo, type StatoAzione } from "@/lib/moduli";
import { richiediInterno } from "@/server/contesto";
import { leggiModulo, messaggioDa } from "@/server/moduli/azioni";
import { creaScadenza, eliminaScadenza, salvaScadenza, statoScadenza } from "@/server/moduli/fatture";
import { scriviFlash } from "@/ui/server";
import { GRUPPI, leggiLegame, ORIZZONTI, STATI_SCADENZA, TIPI_SCADENZA } from "./tipi";

const PERCORSO = "/scadenze";
const eId = (valore: unknown): valore is string => z.uuid().safeParse(valore).success;

/** Dopo un cambio: lo scadenzario, le schede e il cruscotto (mostra le prossime scadenze). */
function aggiorna() {
  revalidatePath(PERCORSO, "layout");
  revalidatePath("/");
}

/** La scheda di una scadenza (solo con un id valido: mai un indirizzo che arriva dal modulo). */
function scheda(id: string | undefined): string {
  return eId(id) ? `${PERCORSO}/${id}` : PERCORSO;
}

/**
 * Il ritorno allo scadenzario con i filtri di prima. Ricostruito dai soli valori ammessi
 * (gruppo e orizzonte): niente che arrivi dal modulo finisce nell'indirizzo così com'è.
 */
function elenco(mostra: unknown, settimane: unknown): string {
  const parametri = new URLSearchParams();
  if (typeof mostra === "string" && (GRUPPI as readonly string[]).includes(mostra)) parametri.set("mostra", mostra);
  if (typeof settimane === "string" && (ORIZZONTI as readonly string[]).includes(settimane) && settimane !== "8") parametri.set("settimane", settimane);
  const testo = parametri.toString();
  return testo ? `${PERCORSO}?${testo}` : PERCORSO;
}

const schemaScadenza = z.object({
  scadenza: campo.id(),
  titolo: campo.testo({ obbligatorio: "Scrivi che cosa scade, per esempio «Rata IMU» o «Saldo impresa».", massimo: 200 }),
  data: campo.data({ obbligatorio: "Scrivi la data." }),
  tipo: campo.scelta(TIPI_SCADENZA, { obbligatorio: "Scegli il tipo." }),
  importo: campo.importo(),
  legame: campo.testo({ massimo: 60 }),
  note: campo.testo({ massimo: 1000 }),
});

/** Crea (senza il campo «scadenza») o corregge una scadenza scritta a mano. */
export async function scriviScadenzaAzione(_prima: StatoAzione, dati: FormData): Promise<StatoAzione> {
  const utente = await richiediInterno();
  const letto = leggiModulo(dati, schemaScadenza);
  if (!letto.ok) return letto.stato;
  const d = letto.dati;
  const legame = leggiLegame(d.legame);
  if (legame === null) {
    const messaggio = "Scegli dall'elenco l'operazione, il cantiere o l'immobile.";
    return { messaggio, errori: { legame: messaggio }, valori: letto.valori };
  }
  const scadenza = { titolo: d.titolo, data: d.data, tipo: d.tipo, importo: d.importo, note: d.note, ...legame };
  let id = d.scadenza;
  try {
    if (id) await salvaScadenza(utente, id, scadenza);
    else id = (await creaScadenza(utente, scadenza)).id;
  } catch (errore) {
    return { messaggio: messaggioDa(errore), valori: letto.valori };
  }
  await scriviFlash({ tipo: "successo", testo: d.scadenza ? "Scadenza salvata." : `Scadenza «${d.titolo}» aggiunta allo scadenzario.` });
  aggiorna();
  redirect(scheda(id), RedirectType.replace);
}

const schemaStato = z.object({
  scadenza: campo.id({ obbligatorio: "Scadenza non valida: ricarica la pagina." }),
  stato: campo.scelta(STATI_SCADENZA, { obbligatorio: "Stato non valido." }),
  ritorno: campo.scelta(["elenco", "scheda"] as const),
  mostra: campo.testo({ massimo: 20 }),
  settimane: campo.testo({ massimo: 5 }),
});

/** Che cosa dire dopo il cambio di stato: il titolo, e dove finisce la voce. */
const DOPO_STATO = {
  aperta: { fatto: "riaperta", dove: "Torna nello scadenzario." },
  fatta: { fatto: "segnata come fatta", dove: "Non compare più nello scadenzario." },
  annullata: { fatto: "annullata", dove: "Non compare più nello scadenzario." },
} as const;

/** Fatta, annullata o di nuovo da fare: dall'elenco («Fatta») o dalla scheda. */
export async function statoScadenzaAzione(dati: FormData): Promise<void> {
  const utente = await richiediInterno();
  const letto = leggiModulo(dati, schemaStato);
  if (!letto.ok) {
    await scriviFlash({ tipo: "errore", testo: letto.stato.messaggio ?? "Comando non valido." });
    redirect(PERCORSO, RedirectType.replace);
  }
  const d = letto.dati;
  const ritorno = d.ritorno === "elenco" ? elenco(d.mostra, d.settimane) : scheda(d.scadenza);
  try {
    const { titolo } = await statoScadenza(utente, d.scadenza, d.stato);
    await scriviFlash({ tipo: "successo", testo: `«${titolo}» ${DOPO_STATO[d.stato].fatto}.`, dettaglio: DOPO_STATO[d.stato].dove });
  } catch (errore) {
    await scriviFlash({ tipo: "errore", testo: messaggioDa(errore) });
  }
  aggiorna();
  redirect(ritorno, RedirectType.replace);
}

const schemaElimina = z.object({ scadenza: campo.id({ obbligatorio: "Scadenza non valida: ricarica la pagina." }) });

/** Elimina una scadenza scritta a mano (dopo la conferma nella scheda). Resta nel registro. */
export async function eliminaScadenzaAzione(dati: FormData): Promise<void> {
  const utente = await richiediInterno();
  const letto = leggiModulo(dati, schemaElimina);
  if (!letto.ok) {
    await scriviFlash({ tipo: "errore", testo: letto.stato.messaggio ?? "Comando non valido." });
    redirect(PERCORSO, RedirectType.replace);
  }
  try {
    const { titolo } = await eliminaScadenza(utente, letto.dati.scadenza);
    await scriviFlash({ tipo: "successo", testo: `Scadenza «${titolo}» eliminata.` });
  } catch (errore) {
    await scriviFlash({ tipo: "errore", testo: messaggioDa(errore) });
    aggiorna();
    redirect(scheda(letto.dati.scadenza), RedirectType.replace);
  }
  aggiorna();
  redirect(PERCORSO, RedirectType.replace);
}
