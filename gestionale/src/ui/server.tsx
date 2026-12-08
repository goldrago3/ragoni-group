// Componenti e funzioni che leggono o scrivono i cookie: solo lato server.
// Stanno fuori da ui/index.ts perché next/headers non può finire nel codice del browser.
//
//   import { MessaggioFlash, scriviFlash } from "@/ui/server";
import { cookies } from "next/headers";
import { Avviso } from "./avvisi";
import { DimenticaFlash } from "./DimenticaFlash";
import { COOKIE_FLASH, OPZIONI_COOKIE_FLASH, PARAMETRO_ESITO, codificaFlash, decodificaFlash, type Flash } from "./flash";
import { parametro, type Parametri } from "./url";

/**
 * Scrive il messaggio da mostrare alla prossima pagina. Solo nelle Server Functions e nei
 * Route Handler (i componenti server non possono scrivere cookie), prima di redirect().
 */
export async function scriviFlash(flash: Flash): Promise<void> {
  const barattolo = await cookies();
  barattolo.set(COOKIE_FLASH, codificaFlash(flash), OPZIONI_COOKIE_FLASH);
}

/** Il messaggio scritto da scriviFlash, se c'è. */
export async function leggiFlash(): Promise<Flash | null> {
  const barattolo = await cookies();
  return decodificaFlash(barattolo.get(COOKIE_FLASH)?.value);
}

export interface MessaggioFlashProps {
  /** I searchParams della pagina, per leggere ?esito=. */
  parametri?: Parametri;
  /** I messaggi per ogni codice di esito: `{ salvato: { tipo: "successo", testo: "Immobile salvato" } }`. */
  messaggi?: Readonly<Record<string, Flash>>;
  className?: string;
}

/**
 * Il messaggio dopo un'azione: prima ?esito= (tradotto con `messaggi`), poi il cookie.
 * Va in cima al contenuto della pagina, sotto IntestazionePagina.
 */
export async function MessaggioFlash({ parametri, messaggi, className }: MessaggioFlashProps) {
  const codice = parametri ? parametro(parametri, PARAMETRO_ESITO) : undefined;
  const daCodice = codice && messaggi && Object.hasOwn(messaggi, codice) ? messaggi[codice] : undefined;
  const flash = daCodice ?? (await leggiFlash());
  if (!flash) return null;
  return (
    <>
      <Avviso tipo={flash.tipo} titolo={flash.testo} ruolo={flash.tipo === "errore" ? "alert" : "status"} className={className}>
        {flash.dettaglio}
      </Avviso>
      <DimenticaFlash />
    </>
  );
}
