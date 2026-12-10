// Il cronoprogramma come diagramma a barre nel tempo (Gantt): dove comincia e quanto è lunga la
// barra di ogni attività, in unità di una scala da 0 a SCALA. Le misure vanno negli attributi
// SVG (la CSP non permette gli stili in linea). Funzioni pure, provate in cronoprogramma.test.ts.
import { confrontaDate, eDataIso, type DataIso } from "@/conti";
import { giorniFra } from "./margine";

export const SCALA = 1000;

export interface AttivitaNelTempo {
  id: string;
  inizio: string | null;
  fine: string | null;
  /** Da 0 a 100. */
  completamento: number;
}

export interface Barra {
  id: string;
  /** Inizio e larghezza sulla scala; null se all'attività mancano le date. */
  x: number | null;
  larghezza: number | null;
  /** La parte fatta, sulla stessa scala. */
  fatta: number | null;
  /** Doveva essere finita e non lo è. */
  inRitardo: boolean;
}

export interface Diagramma {
  inizio: DataIso | null;
  fine: DataIso | null;
  /** Dove cade oggi sulla scala; null se oggi è fuori dal periodo. */
  oggi: number | null;
  barre: Barra[];
  /** I primi giorni dei mesi nel periodo, con la loro posizione: le tacche dell'asse. */
  mesi: { data: DataIso; x: number }[];
}

function valida(data: string | null): data is DataIso {
  return eDataIso(data);
}

/** Il periodo del diagramma: dalla prima data all'ultima (attività e, se date, inizio e fine del cantiere). */
export function periodo(attivita: readonly AttivitaNelTempo[], estremi: readonly (string | null)[] = []): { inizio: DataIso; fine: DataIso } | null {
  const date = [...attivita.flatMap((a) => [a.inizio, a.fine]), ...estremi].filter(valida).sort(confrontaDate);
  const inizio = date[0];
  const fine = date[date.length - 1];
  if (!inizio || !fine) return null;
  return { inizio, fine };
}

function primoDelMeseDopo(data: DataIso): DataIso {
  const [anno, mese] = data.split("-").map(Number) as [number, number];
  const prossimo = mese === 12 ? { anno: anno + 1, mese: 1 } : { anno, mese: mese + 1 };
  return `${String(prossimo.anno).padStart(4, "0")}-${String(prossimo.mese).padStart(2, "0")}-01`;
}

export function diagramma(attivita: readonly AttivitaNelTempo[], oggi: DataIso, estremi: readonly (string | null)[] = []): Diagramma {
  const p = periodo(attivita, estremi);
  if (!p) {
    return { inizio: null, fine: null, oggi: null, mesi: [], barre: attivita.map((a) => ({ id: a.id, x: null, larghezza: null, fatta: null, inRitardo: false })) };
  }
  // Un giorno in più: la barra di un'attività di un giorno ha una larghezza.
  const giorni = (giorniFra(p.inizio, p.fine) ?? 0) + 1;
  const posizione = (data: DataIso) => ((giorniFra(p.inizio, data) ?? 0) / giorni) * SCALA;
  const barre = attivita.map((a): Barra => {
    if (!valida(a.inizio) && !valida(a.fine)) return { id: a.id, x: null, larghezza: null, fatta: null, inRitardo: false };
    const da = valida(a.inizio) ? a.inizio : (a.fine as DataIso);
    const a_ = valida(a.fine) ? a.fine : da;
    const x = posizione(da);
    const larghezza = Math.max(posizione(a_) + SCALA / giorni - x, SCALA / giorni);
    const completamento = Math.min(Math.max(a.completamento, 0), 100);
    return {
      id: a.id,
      x,
      larghezza,
      fatta: (larghezza * completamento) / 100,
      inRitardo: completamento < 100 && confrontaDate(a_, oggi) < 0,
    };
  });
  const mesi: { data: DataIso; x: number }[] = [];
  for (let data = primoDelMeseDopo(p.inizio); confrontaDate(data, p.fine) <= 0 && mesi.length < 60; data = primoDelMeseDopo(data)) {
    mesi.push({ data, x: posizione(data) });
  }
  const dentro = confrontaDate(oggi, p.inizio) >= 0 && confrontaDate(oggi, p.fine) <= 0;
  return { inizio: p.inizio, fine: p.fine, oggi: dentro ? posizione(oggi) + SCALA / giorni / 2 : null, barre, mesi };
}
