"use server";
// Il registro attività si legge e basta: l'unica azione è la verifica della catena delle impronte
// (solo l'amministratore), che non cambia niente e dice se qualcuno ha alterato il database fuori
// dal gestionale. Se la catena si rompe, si va dritti alla prima voce che non torna.
import { redirect, RedirectType } from "next/navigation";
import { formatoNumero } from "@/lib/formato";
import { richiediAdmin } from "@/server/contesto";
import { messaggioDa } from "@/server/moduli/azioni";
import { verificaRegistro } from "@/server/moduli/impostazioni";
import { scriviFlash } from "@/ui/server";

const ELENCO = "/impostazioni/registro";
/** Si torna all'elenco con gli stessi filtri: solo questo percorso, con un indirizzo pulito. */
const RITORNO = /^\/impostazioni\/registro(?:\?[A-Za-z0-9_\-=&%.]{0,500})?$/;

export async function verificaRegistroAzione(dati: FormData): Promise<void> {
  const utente = await richiediAdmin();
  const richiesto = String(dati.get("torna") ?? "");
  let destinazione = RITORNO.test(richiesto) ? richiesto : ELENCO;
  try {
    const esito = await verificaRegistro(utente);
    if (esito.primaRotta === null) {
      await scriviFlash({
        tipo: "successo",
        testo: "Registro integro: nessuna voce è stata alterata.",
        dettaglio: `Catena delle impronte ricalcolata su ${formatoNumero(esito.righe)} ${esito.righe === 1 ? "voce" : "voci"}, dalla prima all'ultima.`,
      });
    } else {
      await scriviFlash({
        tipo: "errore",
        testo: `Registro alterato: la voce n. ${esito.primaRotta} non torna con la catena delle impronte.`,
        dettaglio:
          "Qualcuno ha cambiato o tolto voci direttamente nel database, fuori dal gestionale. Da questa voce in poi il registro non è affidabile: non toccare niente e avvisa subito l'assistenza tecnica.",
      });
      destinazione = `${ELENCO}/${esito.primaRotta}`;
    }
  } catch (errore) {
    await scriviFlash({ tipo: "errore", testo: messaggioDa(errore) });
  }
  redirect(destinazione, RedirectType.replace);
}
