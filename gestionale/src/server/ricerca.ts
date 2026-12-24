// La ricerca globale: una query sulla vista public.ricerca_globale, che gira con i permessi di
// chi cerca (security_invoker): ognuno trova solo ciò che può vedere. Dalla 0041 anche offerte
// e incarichi di Renovation (solo gli interni), e le fatture con la controparte nel titolo.
// Dalla 0047 il dettaglio (canale, stato, categorie, tipo di documento) esce dalla vista già in
// parole: le stesse del gestionale, confrontate in test/db/ricerca.test.ts.
import "server-only";
import { modelloLike, preparaRicerca } from "@/lib/ricerca";
import { comeUtente, type Utente } from "./contesto";
import { sql, type Frammento } from "./db";

export type TipoRisultato = "bene" | "operazione" | "cantiere" | "contatto" | "documento" | "fattura" | "offerta" | "incarico";

export interface RisultatoRicerca {
  tipo: TipoRisultato;
  id: string;
  codice: string | null;
  titolo: string;
  dettaglio: string | null;
  indirizzo: string;
}

export const NOMI_TIPI_RISULTATO: Record<TipoRisultato, string> = {
  bene: "Immobile",
  operazione: "Operazione",
  cantiere: "Cantiere",
  contatto: "Rubrica",
  documento: "Documento",
  fattura: "Fattura",
  offerta: "Offerta Renovation",
  incarico: "Incarico Renovation",
};

/** La pagina di ogni cosa che si può trovare. */
export function indirizzoDi(tipo: TipoRisultato, id: string): string {
  switch (tipo) {
    case "bene":
      return `/immobili/${id}`;
    case "operazione":
      return `/operazioni/${id}`;
    case "cantiere":
      return `/cantieri/${id}`;
    case "contatto":
      return `/rubrica/${id}`;
    case "documento":
      return `/documenti/${id}`;
    case "fattura":
      return `/fatture/${id}`;
    case "offerta":
      return `/renovation/offerte/${id}`;
    case "incarico":
      return `/renovation/incarichi/${id}`;
  }
}

/** La query della ricerca (separata per provarla sul database): null se non c'è niente da cercare. */
export function queryRicerca(testo: string, limite = 40): Frammento | null {
  const { termini, codice } = preparaRicerca(testo);
  if (termini.length === 0 && !codice) return null;

  const perParole =
    termini.length > 0 ? sql.unisci(termini.map((t) => sql`r.testo_ricerca like ${modelloLike(t)}`), " and ") : null;
  const perCodice = codice ? sql`(r.codice = ${codice} or r.codice like ${`${codice}/%`})` : null;
  const condizione =
    perParole && perCodice ? sql`(${perCodice} or (${perParole}))` : (perCodice ?? perParole ?? sql`false`);

  return sql`
    select r.tipo, r.id, r.codice, r.titolo, r.dettaglio
    from public.ricerca_globale r
    where ${condizione}
    order by (r.codice is not null and r.codice = ${codice ?? ""}) desc,
      case r.tipo when 'bene' then 1 when 'operazione' then 2 when 'cantiere' then 3
        when 'contatto' then 4 when 'fattura' then 5 when 'offerta' then 6 when 'incarico' then 7 else 8 end,
      r.aggiornato_il desc
    limit ${Math.min(Math.max(limite, 1), 100)}
  `;
}

export async function cercaOvunque(utente: Utente, testo: string, limite = 40): Promise<RisultatoRicerca[]> {
  const query = queryRicerca(testo, limite);
  if (!query) return [];
  const righe = await comeUtente(utente, (tx) =>
    tx.righe<{ tipo: TipoRisultato; id: string; codice: string | null; titolo: string; dettaglio: string | null }>(query),
  );
  return righe.map((r) => ({ ...r, indirizzo: indirizzoDi(r.tipo, r.id) }));
}
