"use server";
// Le azioni dei token MCP: crearne uno per sé (il token torna una volta sola, nello stato del
// modulo, e nel database resta solo l'impronta) e revocarne uno, il proprio o, per
// l'amministratore, quello di chiunque.
import { revalidatePath } from "next/cache";
import { redirect, RedirectType } from "next/navigation";
import { z } from "zod";
import { campo } from "@/lib/moduli";
import { richiediInterno } from "@/server/contesto";
import { leggiModulo, messaggioDa } from "@/server/moduli/azioni";
import { creaToken, indirizzoGestionale, revocaToken } from "@/server/moduli/impostazioni";
import { scriviFlash } from "@/ui/server";
import { DURATE_TOKEN, istruzioniMcp, NOMI_DURATE, PERMESSI_TOKEN } from "../_parti/valori";
import type { StatoModuloToken } from "./tipi";

const PAGINA = "/impostazioni/token";
/** Dopo la revoca si torna dove si era: la pagina dei token o la scheda della persona. */
const RITORNI = /^\/impostazioni\/(?:token|utenti\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/;

const schemaToken = z.object({
  nome: campo.testo({ obbligatorio: "Dai un nome al token, per esempio dove lo usi.", massimo: 80 }),
  permesso: campo.scelta(PERMESSI_TOKEN, { obbligatorio: "Scegli che cosa può fare Claude." }),
  durata: campo.scelta(DURATE_TOKEN, { obbligatorio: "Scegli quanto dura il token." }),
});

export async function creaTokenAzione(_prima: StatoModuloToken, dati: FormData): Promise<StatoModuloToken> {
  const utente = await richiediInterno();
  const letto = leggiModulo(dati, schemaToken);
  if (!letto.ok) return letto.stato;
  const { nome, permesso, durata } = letto.dati;
  let creato: Awaited<ReturnType<typeof creaToken>>;
  try {
    creato = await creaToken(utente, { nome, permesso, giorni: Number(durata) });
  } catch (errore) {
    return { messaggio: messaggioDa(errore), valori: letto.valori };
  }
  revalidatePath(PAGINA);
  return {
    ok: true,
    messaggio: `Token «${nome}» creato, vale ${NOMI_DURATE[durata]}.`,
    creato: { ...istruzioniMcp(await indirizzoGestionale(), creato.token), token: creato.token, nome, permesso, scadeIl: creato.scadeIl },
  };
}

export async function revocaTokenAzione(dati: FormData): Promise<void> {
  const utente = await richiediInterno();
  const richiesto = String(dati.get("torna") ?? "");
  const torna = RITORNI.test(richiesto) ? richiesto : PAGINA;
  const id = String(dati.get("token") ?? "");
  if (!z.uuid().safeParse(id).success) {
    await scriviFlash({ tipo: "errore", testo: "Token non valido: ricarica la pagina." });
    redirect(torna, RedirectType.replace);
  }
  try {
    const esito = await revocaToken(utente, id);
    await scriviFlash({ tipo: "successo", testo: `Token «${esito.nome}» revocato: da ora Claude non entra più con questo token.` });
  } catch (errore) {
    await scriviFlash({ tipo: "errore", testo: messaggioDa(errore) });
  }
  revalidatePath("/impostazioni", "layout");
  redirect(torna, RedirectType.replace);
}
