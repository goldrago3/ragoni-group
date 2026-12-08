"use server";
// Caricamento dei documenti dalle schede (immobile, operazione, cantiere, persona). Due strade:
// fino a 4 MB il file passa da qui; oltre, fino a 50 MB, il browser lo manda all'archivio con
// un link firmato e poi chiede la conferma (src/server/documenti.ts). In entrambi i casi la
// scheda si scrive con i permessi di chi carica: un tecnico non carica sui cantieri non suoi.
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { campo, type StatoAzione } from "@/lib/moduli";
import { richiediUtente } from "@/server/contesto";
import { caricaDocumento, confermaCaricamento, preparaCaricamento, TIPI_DOCUMENTO, type NuovoDocumento } from "@/server/documenti";
import { leggiModulo, messaggioDa } from "@/server/moduli/azioni";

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

function aggiorna(percorso: string | undefined) {
  if (percorso) revalidatePath(percorso);
}

/** File fino a 4 MB, nel modulo stesso. */
export async function caricaDocumentoAzione(_prima: StatoAzione, dati: FormData): Promise<StatoAzione> {
  const utente = await richiediUtente({ ruoli: RUOLI });
  const letto = leggiModulo(dati, schema);
  if (!letto.ok) return letto.stato;
  const file = dati.get("file");
  if (!(file instanceof File) || file.size === 0) {
    return { messaggio: "Scegli il file da caricare.", errori: { file: "Scegli il file da caricare." }, valori: letto.valori };
  }
  try {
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
  const nome = String(dati.get("nomeFile") ?? "").slice(0, 300);
  const dimensione = Number(dati.get("dimensione"));
  const mime = String(dati.get("mime") ?? "").slice(0, 120);
  try {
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
