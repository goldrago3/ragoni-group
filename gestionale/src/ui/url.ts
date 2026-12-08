// Indirizzi con i parametri di ricerca: filtri, ordinamento e pagine sono tutti in GET,
// così ogni vista si può salvare nei preferiti, mandare a un socio e riaprire uguale.

/** I parametri come li dà Next a una pagina (`await props.searchParams`). */
export type Parametri = Record<string, string | string[] | undefined>;

/** Il primo valore di un parametro, senza spazi ai lati; undefined se manca o è vuoto. */
export function parametro(parametri: Parametri, nome: string): string | undefined {
  const valore = parametri[nome];
  const primo = Array.isArray(valore) ? valore[0] : valore;
  const pulito = primo?.trim();
  return pulito ? pulito : undefined;
}

/** Il valore di un parametro solo se è tra quelli permessi, altrimenti il predefinito. */
export function parametroTra<T extends string>(parametri: Parametri, nome: string, permessi: readonly T[], predefinito: T): T;
export function parametroTra<T extends string>(parametri: Parametri, nome: string, permessi: readonly T[]): T | undefined;
export function parametroTra<T extends string>(parametri: Parametri, nome: string, permessi: readonly T[], predefinito?: T): T | undefined {
  const valore = parametro(parametri, nome);
  return permessi.find((permesso) => permesso === valore) ?? predefinito;
}

/** Un numero di pagina valido (da 1 in su). */
export function paginaDa(parametri: Parametri, nome = "pagina"): number {
  const numero = Number(parametro(parametri, nome));
  return Number.isInteger(numero) && numero > 0 ? numero : 1;
}

export type ModificheParametri = Record<string, string | number | null | undefined>;

/**
 * L'indirizzo con i parametri di adesso più le modifiche. Un valore null, undefined o vuoto
 * toglie il parametro. L'ordine dei parametri resta quello di partenza.
 *
 *   conParametri("/mercato", { zona: "Marina", pagina: "3" }, { pagina: undefined, ordina: "prezzo" })
 *   // "/mercato?zona=Marina&ordina=prezzo"
 */
export function conParametri(percorso: string, parametri: Parametri, modifiche: ModificheParametri = {}): string {
  const ricerca = new URLSearchParams();
  for (const [nome, valore] of Object.entries(parametri)) {
    if (nome in modifiche) continue;
    for (const singolo of Array.isArray(valore) ? valore : [valore]) {
      if (singolo !== undefined && singolo !== "") ricerca.append(nome, singolo);
    }
  }
  for (const [nome, valore] of Object.entries(modifiche)) {
    if (valore !== null && valore !== undefined && valore !== "") ricerca.set(nome, String(valore));
  }
  const testo = ricerca.toString();
  return testo ? `${percorso}?${testo}` : percorso;
}

export type Verso = "asc" | "desc";

/** Come è ordinata una tabella e come si cambia ordine (sempre con un collegamento GET). */
export interface Ordinamento {
  chiave: string;
  verso: Verso;
  /** L'indirizzo che ordina per `chiave` nel `verso` dato. Torna alla prima pagina. */
  href: (chiave: string, verso: Verso) => string;
}

/**
 * Legge `ordina` e `verso` dai parametri, accettando solo le colonne permesse.
 *
 *   const ordinamento = leggiOrdinamento(parametri, {
 *     percorso: "/mercato",
 *     consentite: ["codice", "prezzo", "aggiornato"],
 *     predefinito: { chiave: "aggiornato", verso: "desc" },
 *   });
 */
export function leggiOrdinamento(
  parametri: Parametri,
  { percorso, consentite, predefinito }: { percorso: string; consentite: readonly string[]; predefinito: { chiave: string; verso: Verso } },
): Ordinamento {
  const chiave = parametroTra(parametri, "ordina", consentite, predefinito.chiave);
  const verso = parametroTra(parametri, "verso", ["asc", "desc"] as const, chiave === predefinito.chiave ? predefinito.verso : "asc");
  return {
    chiave,
    verso,
    href: (nuovaChiave, nuovoVerso) => conParametri(percorso, parametri, { ordina: nuovaChiave, verso: nuovoVerso, pagina: undefined }),
  };
}
