// Piccole funzioni pure delle pagine del modulo conti (prove accanto, valori.test.ts). Dal modulo
// del server solo tipi: spariscono nella compilazione.
import type { BeneBreve, RigaCalcolo } from "@/server/moduli/conti";
import type { GruppoOpzioni, Opzione } from "@/ui";
import type { TipoRoi } from "./modulo";

/** Il numero che avrà la prossima versione di preventivo e definitivo, dalle versioni salvate. */
export function prossimeVersioni(versioni: readonly Pick<RigaCalcolo, "tipo" | "versione">[]): Record<TipoRoi, number> {
  const prossima = (tipo: TipoRoi) => versioni.reduce((massimo, v) => (v.tipo === tipo ? Math.max(massimo, v.versione) : massimo), 0) + 1;
  return { preventivo: prossima("preventivo"), definitivo: prossima("definitivo") };
}

const NOMI_CANALI_BENE: Record<string, string> = {
  mercato: "Mercato libero",
  asta: "Aste",
  cliente: "Clienti Renovation",
  altro: "Altri immobili",
};

const ORDINE_CANALI = ["mercato", "asta", "cliente", "altro"];

/** L'etichetta di un immobile in una tendina: codice e nome leggibile, come ovunque. */
export function etichettaBene(bene: Pick<BeneBreve, "codice" | "nome">): string {
  return `${bene.codice} · ${bene.nome}`;
}

/** Gli immobili per una tendina, raggruppati per canale (mercato, aste, clienti, altri) e per codice. */
export function opzioniBeni(beni: readonly Pick<BeneBreve, "id" | "codice" | "nome" | "canale">[]): GruppoOpzioni[] {
  const gruppi = new Map<string, Opzione[]>();
  for (const bene of [...beni].sort((a, b) => a.codice.localeCompare(b.codice, "it"))) {
    const opzioni = gruppi.get(bene.canale) ?? [];
    opzioni.push({ valore: bene.id, etichetta: etichettaBene(bene) });
    gruppi.set(bene.canale, opzioni);
  }
  const canali = [...ORDINE_CANALI.filter((canale) => gruppi.has(canale)), ...[...gruppi.keys()].filter((canale) => !ORDINE_CANALI.includes(canale))];
  return canali.map((canale) => ({ gruppo: NOMI_CANALI_BENE[canale] ?? canale, opzioni: gruppi.get(canale) ?? [] }));
}

function pulita(testo: string): string {
  return testo.trim().toLowerCase().replace(/\s+/g, " ");
}

/**
 * La zona dei parametri del max veloce che corrisponde alla zona dell'immobile (maiuscole e spazi
 * non contano). Vuoto se l'immobile non ha zona o se la sua zona non è tra quelle dei parametri.
 */
export function zonaDeiParametri(zona: string | null, uscitePerZona: Readonly<Record<string, number>>): string {
  if (!zona || pulita(zona) === "") return "";
  return Object.keys(uscitePerZona).find((chiave) => pulita(chiave) === pulita(zona)) ?? "";
}
