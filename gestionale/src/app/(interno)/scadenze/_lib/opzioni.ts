// Le scelte del modulo di una scadenza (tipi e «Riguarda») e i valori di partenza, da una scheda o
// dall'indirizzo (?data=, ?legame=, ?tipo=). Puro, con le prove: le pagine lo usano così com'è.
import { formatoNumero } from "@/lib/formato";
import type { GruppoOpzioni, Opzione } from "@/ui";
import type { ValoriScadenza } from "../ModuloScadenza";
import { NOMI_TIPI_SCADENZARIO, TIPI_SCADENZA, type TipoScadenza } from "../tipi";

type Voce = { id: string; codice: string; nome: string };

export interface ScelteLegameScadenza {
  operazioni: readonly Voce[];
  cantieri: readonly Voce[];
  beni: readonly Voce[];
}

/** La parte della scheda che serve al modulo. */
export interface ScadenzaDaModificare {
  id: string;
  titolo: string;
  data: string;
  tipo: TipoScadenza;
  importo: number | null;
  note: string | null;
  operazione_id: string | null;
  operazione_codice: string | null;
  operazione_nome: string | null;
  cantiere_id: string | null;
  cantiere_codice: string | null;
  cantiere_nome: string | null;
  bene_id: string | null;
  bene_codice: string | null;
  bene_nome: string | null;
}

export function opzioniTipi(): Opzione[] {
  return TIPI_SCADENZA.map((t) => ({ valore: t, etichetta: NOMI_TIPI_SCADENZARIO[t] ?? t }));
}

function nomeVoce(codice: string | null, nome: string | null): string {
  return [codice, nome].filter(Boolean).join(" · ") || "Senza nome";
}

/**
 * Il legame di una scadenza come valore del modulo. Se ne ha più d'uno (scritta altrove), vale
 * lo stesso ordine dello scadenzario: operazione, poi cantiere, poi immobile.
 */
export function legameDi(s: Pick<ScadenzaDaModificare, "operazione_id" | "cantiere_id" | "bene_id">): string {
  if (s.operazione_id) return `operazione:${s.operazione_id}`;
  if (s.cantiere_id) return `cantiere:${s.cantiere_id}`;
  if (s.bene_id) return `bene:${s.bene_id}`;
  return "";
}

/**
 * «Riguarda»: operazioni, cantieri e immobili in tre gruppi, col codice davanti. Il legame attuale
 * si aggiunge se non è tra le scelte (archiviato, o oltre il limite): salvando non si perde.
 */
export function opzioniLegami(scelte: ScelteLegameScadenza, attuale?: { valore: string; etichetta: string }): GruppoOpzioni[] {
  const gruppi: GruppoOpzioni[] = [
    { gruppo: "Operazioni", opzioni: scelte.operazioni.map((v) => ({ valore: `operazione:${v.id}`, etichetta: nomeVoce(v.codice, v.nome) })) },
    { gruppo: "Cantieri", opzioni: scelte.cantieri.map((v) => ({ valore: `cantiere:${v.id}`, etichetta: nomeVoce(v.codice, v.nome) })) },
    { gruppo: "Immobili", opzioni: scelte.beni.map((v) => ({ valore: `bene:${v.id}`, etichetta: nomeVoce(v.codice, v.nome) })) },
  ];
  const presenti = gruppi.filter((g) => g.opzioni.length > 0);
  if (!attuale?.valore || presenti.some((g) => g.opzioni.some((o) => o.valore === attuale.valore))) return presenti;
  return [{ gruppo: "Attuale", opzioni: [attuale] }, ...presenti];
}

/** Il legame attuale di una scheda, con il nome da mostrare. */
export function legameAttuale(s: ScadenzaDaModificare): { valore: string; etichetta: string } | undefined {
  const valore = legameDi(s);
  if (!valore) return undefined;
  if (s.operazione_id) return { valore, etichetta: nomeVoce(s.operazione_codice, s.operazione_nome) };
  if (s.cantiere_id) return { valore, etichetta: nomeVoce(s.cantiere_codice, s.cantiere_nome) };
  return { valore, etichetta: nomeVoce(s.bene_codice, s.bene_nome) };
}

/** I valori del modulo per correggere una scadenza: l'importo scritto all'italiana. */
export function valoriDaScheda(s: ScadenzaDaModificare): ValoriScadenza {
  return {
    id: s.id,
    titolo: s.titolo,
    data: s.data,
    tipo: s.tipo,
    importo: s.importo === null ? "" : formatoNumero(s.importo, { decimali: 2, minimiDecimali: 0 }),
    legame: legameDi(s),
    note: s.note ?? "",
  };
}

const DATA = /^\d{4}-\d{2}-\d{2}$/;

/**
 * I valori di una scadenza nuova dall'indirizzo: la data (?data=), il tipo (?tipo=) e che cosa
 * riguarda (?legame=, solo se è tra le scelte). Il resto vuoto: la data non si indovina.
 */
export function valoriNuovi(
  richiesta: { data?: string | undefined; tipo?: string | undefined; legame?: string | undefined },
  legami: readonly GruppoOpzioni[],
): ValoriScadenza {
  const data = richiesta.data && DATA.test(richiesta.data) && !Number.isNaN(Date.parse(`${richiesta.data}T00:00:00Z`)) ? richiesta.data : "";
  const tipo = (TIPI_SCADENZA as readonly string[]).includes(richiesta.tipo ?? "") ? (richiesta.tipo as string) : "altro";
  const cercato = richiesta.legame?.toLowerCase();
  const legame = cercato && legami.some((g) => g.opzioni.some((o) => o.valore === cercato)) ? cercato : "";
  return { titolo: "", data, tipo, importo: "", legame, note: "" };
}
