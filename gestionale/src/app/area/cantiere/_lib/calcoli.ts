// I conti dell'area del cliente di Ragoni Renovation, senza database: l'avanzamento dei lavori
// dal cronoprogramma che il cliente vede (la stessa regola di avanzamento_lavori, 0036, per gli
// investitori), la spesa (preventivo approvato più varianti approvate, contro il pagato alle
// imprese) e lo stato dei SAL come lo legge il cliente.

export interface AttivitaPerAvanzamento {
  titolo: string;
  fase: string | null;
  inizio: string | null;
  fine: string | null;
  completamento: number;
  stato: "da_fare" | "in_corso" | "fatta" | "bloccata";
}

export interface Avanzamento {
  /** Fatto (0-100), pesato sui giorni quando tutte le attività hanno le date. */
  realizzato: number;
  /** Previsto a oggi dal cronoprogramma; null se manca qualche data. */
  previsto: number | null;
  prossima: { titolo: string; data: string | null } | null;
}

const GIORNO = 86_400_000;

function giorni(da: string, a: string): number {
  return Math.round((Date.parse(`${a}T00:00:00Z`) - Date.parse(`${da}T00:00:00Z`)) / GIORNO);
}

/** L'avanzamento del cantiere; null senza attività. `oggi` in formato AAAA-MM-GG. */
export function avanzamento(attivita: readonly AttivitaPerAvanzamento[], oggi: string): Avanzamento | null {
  if (attivita.length === 0) return null;
  const datate = attivita.every((a) => a.inizio !== null && a.fine !== null);
  const voci = attivita.map((a) => ({
    a,
    fatto: a.stato === "fatta" ? 100 : Math.min(100, Math.max(0, a.completamento)),
    peso: datate ? giorni(a.inizio as string, a.fine as string) + 1 : 1,
  }));
  const pesoTotale = voci.reduce((s, v) => s + v.peso, 0);
  const realizzato = Math.round(voci.reduce((s, v) => s + v.fatto * v.peso, 0) / pesoTotale);
  let previsto: number | null = null;
  if (datate) {
    const atteso = voci.reduce((s, v) => {
      const inizio = v.a.inizio as string;
      const fine = v.a.fine as string;
      if (oggi < inizio) return s;
      if (oggi >= fine) return s + 100 * v.peso;
      return s + 100 * (giorni(inizio, oggi) + 1);
    }, 0);
    previsto = Math.round(atteso / pesoTotale);
  }
  const daFare = voci
    .filter((v) => v.fatto < 100)
    .sort((x, y) => {
      const dx = x.a.fine ?? x.a.inizio;
      const dy = y.a.fine ?? y.a.inizio;
      if (dx === dy) return 0;
      if (dx === null) return 1;
      if (dy === null) return -1;
      return dx < dy ? -1 : 1;
    })[0];
  return { realizzato, previsto, prossima: daFare ? { titolo: daFare.a.titolo, data: daFare.a.fine ?? daFare.a.inizio } : null };
}

export interface FaseCantiere {
  nome: string;
  stato: "fatta" | "inCorso" | "daFare";
}

/** Le fasi in ordine di cronoprogramma: fatta se tutte le sue attività sono finite, in corso se una è iniziata. */
export function fasi(attivita: readonly AttivitaPerAvanzamento[]): FaseCantiere[] {
  const ordine: string[] = [];
  const gruppi = new Map<string, AttivitaPerAvanzamento[]>();
  for (const a of attivita) {
    const nome = a.fase?.trim() || a.titolo;
    if (!gruppi.has(nome)) {
      gruppi.set(nome, []);
      ordine.push(nome);
    }
    gruppi.get(nome)?.push(a);
  }
  return ordine.map((nome) => {
    const voci = gruppi.get(nome) ?? [];
    const fatta = voci.every((a) => a.stato === "fatta" || a.completamento >= 100);
    const iniziata = voci.some((a) => a.stato !== "da_fare" || a.completamento > 0);
    return { nome, stato: fatta ? "fatta" : iniziata ? "inCorso" : "daFare" };
  });
}

export interface Spesa {
  preventivo: number | null;
  varianti: number;
  totale: number | null;
  pagato: number;
  resta: number | null;
}

/** Totale = preventivo + varianti approvate; da pagare = totale - pagato. Senza budget, niente totale. */
export function spesa(
  budget: number | null,
  varianti: readonly { importo: number; stato: string }[],
  pagamenti: readonly { importo: number; stato: string }[],
): Spesa {
  const approvate = varianti.filter((v) => v.stato === "approvata").reduce((s, v) => s + v.importo, 0);
  const pagato = pagamenti.filter((p) => p.stato === "pagato").reduce((s, p) => s + p.importo, 0);
  const totale = budget === null ? null : budget + approvate;
  return { preventivo: budget, varianti: approvate, totale, pagato, resta: totale === null ? null : totale - pagato };
}

export type StatoSalCliente = "inControllo" | "approvato" | "pagato" | "rimandato";

/** Il SAL come lo legge il cliente: lo controlla il direttore dei lavori prima che arrivi a lui. */
export function statoSalCliente(stato: string): StatoSalCliente | null {
  if (stato === "presentato") return "inControllo";
  if (stato === "approvato") return "approvato";
  if (stato === "pagato") return "pagato";
  if (stato === "respinto") return "rimandato";
  return null;
}
