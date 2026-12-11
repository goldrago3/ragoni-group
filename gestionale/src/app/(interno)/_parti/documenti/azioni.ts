"use server";
// Caricamento dei documenti dalle schede (immobile, operazione, cantiere, persona). Due strade:
// fino a 4 MB il file passa da qui; oltre, fino a 50 MB, il browser lo manda all'archivio con
// un link firmato e poi chiede la conferma (src/server/documenti.ts). In entrambi i casi la
// scheda si scrive con i permessi di chi carica: un tecnico non carica sui cantieri non suoi.
// Nella scheda di un'operazione, prima di scrivere, si controlla di chi è il documento
// (erroreInvestitore in valori.ts): un contratto per gli investitori senza la sua persona lo
// vedrebbero tutti. I documenti d'identità li carica solo l'amministratore (ERRORE_IDENTITA).
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { campo, type StatoAzione } from "@/lib/moduli";
import { richiediUtente, type Utente } from "@/server/contesto";
import { caricaDocumento, confermaCaricamento, preparaCaricamento, TIPI_DOCUMENTO, type NuovoDocumento } from "@/server/documenti";
import { leggiModulo, messaggioDa } from "@/server/moduli/azioni";
import { investitoriOperazione } from "@/server/moduli/documenti";
import { ERRORE_IDENTITA, erroreInvestitore } from "./valori";

const RUOLI = ["amministratore", "socio", "collaboratore"] as const;

const schema = z.object({
  titolo: campo.testo({ obbligatorio: "Scrivi un titolo, per esempio «Visura catastale».", massimo: 200 }),
  tipo: campo.scelta(TIPI_DOCUMENTO, { obbligatorio: "Scegli il tipo di documento." }),
  dataDocumento: campo.data(),
  beneId: campo.id(),
  operazioneId: campo.id(),
  cantiereId: campo.id(),
  contattoId: campo.id(),
  visibileCliente: campo.casella(),
  visibileInvestitori: campo.casella(),
  visibileCollaboratori: campo.casella(),
  /** La pagina da aggiornare dopo il caricamento. */
  percorso: z.string().regex(/^\/[a-z0-9/_-]*$/i).max(200).optional(),
});

function nuovoDocumento(d: z.output<typeof schema>): NuovoDocumento {
  return {
    titolo: d.titolo,
    tipo: d.tipo,
    dataDocumento: d.dataDocumento,
    beneId: d.beneId,
    operazioneId: d.operazioneId,
    cantiereId: d.cantiereId,
    contattoId: d.contattoId,
    visibileCliente: d.visibileCliente,
    visibileInvestitori: d.visibileInvestitori,
    visibileCollaboratori: d.visibileCollaboratori,
  };
}

/**
 * Di chi è il documento, con gli investitori veri dell'operazione letti con i permessi di chi
 * carica. A chi non è interno investitoriOperazione non dice niente: una persona scelta da lui
 * non passa. Null se va bene, se no lo stato con l'errore sul campo.
 */
async function erroreSullaPersona(utente: Utente, d: z.output<typeof schema>): Promise<StatoAzione | null> {
  if (!d.operazioneId) return null;
  const investitori = (await investitoriOperazione(utente, d.operazioneId)).map((k) => k.id);
  const errore = erroreInvestitore(d, investitori);
  return errore ? { messaggio: errore, errori: { contattoId: errore } } : null;
}

/**
 * Il tipo «identita» da chi non è amministratore: il modulo non lo propone, ma un modulo scritto a
 * mano può mandarlo. Si ferma qui, con l'errore sul campo, prima del file e del link firmato.
 */
function erroreSulTipo(utente: Utente, d: z.output<typeof schema>): StatoAzione | null {
  if (d.tipo !== "identita" || utente.eAdmin) return null;
  return { messaggio: ERRORE_IDENTITA, errori: { tipo: ERRORE_IDENTITA } };
}

function aggiorna(percorso: string | undefined) {
  if (percorso) revalidatePath(percorso);
}

/** File fino a 4 MB, nel modulo stesso. */
export async function caricaDocumentoAzione(_prima: StatoAzione, dati: FormData): Promise<StatoAzione> {
  const utente = await richiediUtente({ ruoli: RUOLI });
  const letto = leggiModulo(dati, schema);
  if (!letto.ok) return letto.stato;
  const tipo = erroreSulTipo(utente, letto.dati);
  if (tipo) return { ...tipo, valori: letto.valori };
  const file = dati.get("file");
  if (!(file instanceof File) || file.size === 0) {
    return { messaggio: "Scegli il file da caricare.", errori: { file: "Scegli il file da caricare." }, valori: letto.valori };
  }
  try {
    const persona = await erroreSullaPersona(utente, letto.dati);
    if (persona) return { ...persona, valori: letto.valori };
    await caricaDocumento(utente, file, nuovoDocumento(letto.dati));
  } catch (errore) {
    return { messaggio: messaggioDa(errore), valori: letto.valori };
  }
  aggiorna(letto.dati.percorso);
  return { ok: true, conferma: `Documento «${letto.dati.titolo}» caricato.` };
}

export type Prenotazione = { ok: true; indirizzo: string; ricevuta: string } | { ok: false; stato: StatoAzione };

/** File grandi, primo passo: controlli e link firmato per mandare il file all'archivio. */
export async function preparaCaricamentoAzione(dati: FormData): Promise<Prenotazione> {
  const utente = await richiediUtente({ ruoli: RUOLI });
  const letto = leggiModulo(dati, schema);
  if (!letto.ok) return letto;
  const tipo = erroreSulTipo(utente, letto.dati);
  if (tipo) return { ok: false, stato: { ...tipo, valori: letto.valori } };
  const nome = String(dati.get("nomeFile") ?? "").slice(0, 300);
  const dimensione = Number(dati.get("dimensione"));
  const mime = String(dati.get("mime") ?? "").slice(0, 120);
  try {
    // Qui, prima del link firmato: la conferma riprende i dati della ricevuta così come sono.
    const persona = await erroreSullaPersona(utente, letto.dati);
    if (persona) return { ok: false, stato: { ...persona, valori: letto.valori } };
    const { indirizzo, ricevuta } = await preparaCaricamento(utente, { nome, dimensione, mime }, nuovoDocumento(letto.dati));
    return { ok: true, indirizzo, ricevuta };
  } catch (errore) {
    return { ok: false, stato: { messaggio: messaggioDa(errore), valori: letto.valori } };
  }
}

/** File grandi, secondo passo: il file è arrivato; si controlla e si scrive la scheda. */
export async function confermaCaricamentoAzione(ricevuta: string, percorso?: string): Promise<StatoAzione> {
  const utente = await richiediUtente({ ruoli: RUOLI });
  try {
    await confermaCaricamento(utente, String(ricevuta).slice(0, 8000));
  } catch (errore) {
    return { messaggio: messaggioDa(errore) };
  }
  if (percorso && /^\/[a-z0-9/_-]*$/i.test(percorso) && percorso.length <= 200) revalidatePath(percorso);
  return { ok: true, conferma: "Documento caricato." };
}
