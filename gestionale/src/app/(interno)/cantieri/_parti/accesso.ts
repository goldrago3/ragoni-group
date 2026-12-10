// Che cosa serve a ogni pagina di un cantiere: il cantiere (o 404), quante cose ci sono in ogni
// sua parte, e che cosa può fare chi la apre. Le pagine chiamano prima richiediUtente (o
// richiediInterno) e poi apriCantiere: un cantiere che la RLS non fa vedere è un 404, come uno
// che non esiste.
import "server-only";
import { notFound } from "next/navigation";
import { dataIso, adesso } from "@/lib/formato";
import type { Utente } from "@/server/contesto";
import { conteggiCantiere, eId, leggiCantiere, type Cantiere, type ConteggiCantiere } from "@/server/moduli/cantieri";
import { eInterno } from "@/server/ruoli";

/** Chi entra nelle pagine dei cantieri: interni e collaboratori (i clienti hanno l'area riservata). */
export const RUOLI_CANTIERI = ["amministratore", "socio", "collaboratore"] as const;

export interface CantiereAperto {
  utente: Utente;
  cantiere: Cantiere;
  conteggi: ConteggiCantiere;
  /** Amministratore o socio: scrive tutto. */
  interno: boolean;
  tecnico: boolean;
  direttore: boolean;
  impresa: boolean;
  /** Interni, tecnico e direttore dei lavori: vedono tutti i preventivi, i SAL e i pagamenti. */
  vedeTutto: boolean;
  /** La pagina del cantiere. */
  percorso: string;
}

export async function apriCantiere(utente: Utente, id: string): Promise<CantiereAperto> {
  if (!eId(id)) notFound();
  const [cantiere, conteggi] = await Promise.all([leggiCantiere(utente, id), conteggiCantiere(utente, id)]);
  if (!cantiere) notFound();
  const interno = eInterno(utente.ruolo);
  const tecnico = cantiere.miei_ruoli.includes("tecnico");
  const direttore = cantiere.miei_ruoli.includes("direttore_lavori");
  const impresa = cantiere.miei_ruoli.includes("impresa");
  return {
    utente,
    cantiere,
    conteggi,
    interno,
    tecnico,
    direttore,
    impresa,
    vedeTutto: interno || tecnico || direttore,
    percorso: `/cantieri/${cantiere.id}`,
  };
}

/** Un id di una parte del cantiere (voce, SAL, pagamento…) dall'indirizzo: valido o 404. */
export function idDallIndirizzo(id: string): string {
  if (!eId(id)) notFound();
  return id;
}

/** Oggi, come data 'AAAA-MM-GG' (fuso di Roma). */
export function oggi(): string {
  return dataIso(adesso());
}
