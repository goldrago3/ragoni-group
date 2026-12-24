// Le regole pure del cruscotto, senza database né React: le usano il server
// (src/server/moduli/cruscotto.ts), la pagina e le prove (valori.test.ts).
// - i periodi che si scelgono dall'indirizzo (scadenze entro 7 o 30 giorni, esiti delle aste di
//   sempre o degli ultimi 12 mesi): ogni vista si salva e si manda a un socio;
// - le date dell'andamento della cassa (l'ultimo giorno di ogni mese, e oggi);
// - il capitale ancora impegnato nelle operazioni, dagli apporti calcolati dal motore dei conti;
// - i mesi effettivi di un'operazione, arrotondati come nel Consuntivo della scheda operazione;
// - i nomi dei tipi dello scadenzario, quanto c'è da pagare e da incassare (e quante scadenze senza
//   importo restano fuori dalle somme), la data che conta per un'offerta e il loro ordine;
// - il saluto in testa alla pagina, secondo l'ora di Roma, e il nome con cui salutare.
// I conti veri (saldi, quadratura, consuntivo, margine dei cantieri, esiti) restano nel motore:
// qui solo come si raccolgono e si mettono in fila.
import {
  aggiungiMesi,
  centesimi,
  componiData,
  confrontaDate,
  daCentesimi,
  eDataIso,
  giorniNelMese,
  inCentesimi,
  scomponiData,
  sommaImporti,
  type ApportoPersona,
  type DataIso,
} from "@/conti";
import { dataIso, formatoOra } from "@/lib/formato";
import { mesiTra } from "../investitori/valori";

// ─── Il saluto in testa alla pagina ─────────────────────────────────────────────────────────────

/** L'ora del giorno a Roma, da 0 a 23: chi apre il gestionale da un altro fuso legge il saluto di qui. */
export function oraDiRoma(istante: Date): number {
  return Number.parseInt(formatoOra(istante), 10);
}

/** «Buongiorno» fino alle 13, «Buon pomeriggio» fino alle 18, poi «Buonasera» (anche di notte, fino alle 5). */
export function saluto(istante: Date): "Buongiorno" | "Buon pomeriggio" | "Buonasera" {
  const ora = oraDiRoma(istante);
  if (ora >= 5 && ora < 13) return "Buongiorno";
  if (ora >= 13 && ora < 18) return "Buon pomeriggio";
  return "Buonasera";
}

/** Il nome con cui salutare: la prima parola del nome intero («Aldo Esempio» diventa «Aldo»). */
export function nomeDiBattesimo(nome: string): string {
  return nome.trim().split(/\s+/)[0] ?? "";
}

// ─── Periodi nell'indirizzo ─────────────────────────────────────────────────────────────────────

/** Fin dove guardano le scadenze: 7 giorni (di norma) o 30. È il valore di ?entro=. */
export const ORIZZONTI = ["7", "30"] as const;
export type Orizzonte = (typeof ORIZZONTI)[number];
export const ORIZZONTE_PREDEFINITO: Orizzonte = "7";
export const NOMI_ORIZZONTI: Record<Orizzonte, string> = { "7": "7 giorni", "30": "30 giorni" };

export function giorniOrizzonte(orizzonte: Orizzonte): number {
  return orizzonte === "30" ? 30 : 7;
}

/** Quali esiti delle aste contano nelle statistiche: tutti (di norma) o gli ultimi 12 mesi. È ?esiti=. */
export const PERIODI_ESITI = ["tutti", "12mesi"] as const;
export type PeriodoEsiti = (typeof PERIODI_ESITI)[number];
export const PERIODO_ESITI_PREDEFINITO: PeriodoEsiti = "tutti";
export const NOMI_PERIODI_ESITI: Record<PeriodoEsiti, string> = { tutti: "Tutti", "12mesi": "Ultimi 12 mesi" };

/** Il primo giorno del periodo degli esiti (compreso), o null per tutti. */
export function inizioPeriodoEsiti(periodo: PeriodoEsiti, oggi: DataIso): DataIso | null {
  return periodo === "12mesi" ? aggiungiMesi(oggi, -12) : null;
}

// ─── Date ───────────────────────────────────────────────────────────────────────────────────────

/** La data `giorni` giorni dopo (o prima, se negativi) una data AAAA-MM-GG, nel calendario. */
export function aggiungiGiorni(data: DataIso, giorni: number): DataIso {
  const parti = scomponiData(data);
  if (!parti) throw new RangeError(`aggiungiGiorni: '${data}' non è una data AAAA-MM-GG.`);
  if (!Number.isInteger(giorni)) throw new RangeError(`aggiungiGiorni: i giorni vanno interi, non ${giorni}.`);
  const giorno = new Date(Date.UTC(parti.anno, parti.mese - 1, parti.giorno + giorni));
  return componiData({ anno: giorno.getUTCFullYear(), mese: giorno.getUTCMonth() + 1, giorno: giorno.getUTCDate() });
}

/**
 * Le date dell'andamento della cassa, dalla più vecchia: l'ultimo giorno di ognuno dei `punti - 1`
 * mesi prima di quello di oggi, poi oggi. Con 12 punti è un anno, mese per mese, fino a oggi.
 */
export function dateAndamento(oggi: DataIso, punti = 12): DataIso[] {
  const parti = scomponiData(oggi);
  if (!parti) throw new RangeError(`dateAndamento: '${oggi}' non è una data AAAA-MM-GG.`);
  const primoDelMese = componiData({ anno: parti.anno, mese: parti.mese, giorno: 1 });
  const date: DataIso[] = [];
  for (let indietro = Math.max(Math.trunc(punti), 1) - 1; indietro >= 1; indietro -= 1) {
    const mese = scomponiData(aggiungiMesi(primoDelMese, -indietro));
    if (mese) date.push(componiData({ anno: mese.anno, mese: mese.mese, giorno: giorniNelMese(mese.anno, mese.mese) }));
  }
  date.push(oggi);
  return date;
}

/**
 * I mesi effettivi di un'operazione per il consuntivo: dall'acquisto (o dal primo movimento) alla
 * chiusura (o a oggi), al decimo di mese. Sono quelli del Consuntivo della scheda operazione, così
 * il ROE del cruscotto è lo stesso della scheda. Null senza inizio, o se l'inizio viene dopo la fine.
 */
export function mesiEffettivi(inizio: string | null, fine: string): number | null {
  if (!inizio || !eDataIso(inizio) || !eDataIso(fine) || confrontaDate(inizio, fine) > 0) return null;
  return Math.round(mesiTra(inizio, fine) * 10) / 10;
}

// ─── Importi ────────────────────────────────────────────────────────────────────────────────────

/** Una somma al centesimo. Un importo mancante non entra nel totale: chi chiama sa se ce ne sono. */
export function somma(valori: readonly (number | null)[]): number {
  return centesimi(sommaImporti(valori));
}

/**
 * Il capitale ancora impegnato in ogni salvadanaio di operazione: per ogni persona quello che ha
 * messo meno quello che le è tornato (il netto di chiHaMessoCosa, nel motore dei conti), solo se è
 * positivo. Chi ha già riavuto il capitale, magari con l'utile, non ha più niente di impegnato: conta
 * zero, non un numero negativo che coprirebbe il capitale ancora fuori degli altri.
 */
export function capitaleImpegnato(
  apporti: readonly Pick<ApportoPersona, "salvadanaio" | "netto">[],
  salvadanaiOperazione: ReadonlySet<string>,
): Map<string, number> {
  const perSalvadanaio = new Map<string, number>();
  for (const apporto of apporti) {
    if (!salvadanaiOperazione.has(apporto.salvadanaio) || !Number.isFinite(apporto.netto)) continue;
    const netto = inCentesimi(apporto.netto);
    perSalvadanaio.set(apporto.salvadanaio, (perSalvadanaio.get(apporto.salvadanaio) ?? 0) + Math.max(netto, 0));
  }
  return new Map([...perSalvadanaio].map(([id, centesimiImpegnati]) => [id, daCentesimi(centesimiImpegnati)]));
}

// ─── Scadenzario ────────────────────────────────────────────────────────────────────────────────

/** I tipi della vista scadenzario (migrazione 0010): quelli delle scadenze scritte a mano e gli altri. */
export const TIPI_SCADENZARIO = [
  "pagamento",
  "incasso",
  "fiscale",
  "documento",
  "appuntamento",
  "altro",
  "asta_termine",
  "asta_gara",
  "visita",
  "prossima_mossa",
  "attivita",
] as const;
export type TipoScadenzario = (typeof TIPI_SCADENZARIO)[number];

export const NOMI_TIPI_SCADENZARIO: Record<TipoScadenzario, string> = {
  pagamento: "Da pagare",
  incasso: "Da incassare",
  fiscale: "Scadenza fiscale",
  documento: "Documento",
  appuntamento: "Appuntamento",
  altro: "Scadenza",
  asta_termine: "Termine offerte",
  asta_gara: "Asta",
  visita: "Visita",
  prossima_mossa: "Prossima mossa",
  attivita: "Attività",
};

export function nomeTipoScadenza(tipo: string): string {
  const tipi: readonly string[] = TIPI_SCADENZARIO;
  return tipi.includes(tipo) ? NOMI_TIPI_SCADENZARIO[tipo as TipoScadenzario] : "Scadenza";
}

/** Quante scadenze di un verso (pagamenti o incassi) ci sono, e quante non hanno un importo. */
export type ConteggioVerso = { numero: number; senzaImporto: number };

/**
 * Quanto c'è da pagare e da incassare tra le scadenze date. Le somme valgono null se nessuna
 * scadenza di quel verso ha un importo; i conteggi dicono quante ce ne sono e quante restano fuori
 * dalla somma perché senza importo, così la pagina non scrive «nessun pagamento» quando ce ne sono.
 */
export type TotaliScadenze = {
  daPagare: number | null;
  daIncassare: number | null;
  pagamenti: ConteggioVerso;
  incassi: ConteggioVerso;
};

export function totaliScadenze(righe: readonly { tipo: string; importo: number | null }[]): TotaliScadenze {
  const di = (tipo: string): { totale: number | null; conteggio: ConteggioVerso } => {
    const delVerso = righe.filter((r) => r.tipo === tipo);
    const importi = delVerso.filter((r) => r.importo !== null).map((r) => r.importo);
    return {
      totale: importi.length > 0 ? somma(importi) : null,
      conteggio: { numero: delVerso.length, senzaImporto: delVerso.length - importi.length },
    };
  };
  const pagare = di("pagamento");
  const incassare = di("incasso");
  return { daPagare: pagare.totale, daIncassare: incassare.totale, pagamenti: pagare.conteggio, incassi: incassare.conteggio };
}

// ─── Offerte aperte ─────────────────────────────────────────────────────────────────────────────

/**
 * La data che conta per un'offerta, e di che cosa è: la prossima mossa, se ha una data, altrimenti il
 * giorno dell'asta (a Roma). La pagina lo dice, perché una mossa senza data non sembri fissata per
 * il giorno dell'asta.
 */
export function quandoDellOfferta(offerta: { quando: string | null; dataAsta: string | null }): { data: DataIso; di: "mossa" | "asta" } | null {
  if (offerta.quando && eDataIso(offerta.quando)) return { data: offerta.quando, di: "mossa" };
  return offerta.dataAsta ? { data: dataIso(offerta.dataAsta), di: "asta" } : null;
}

/** Solo la data che conta per un'offerta (quandoDellOfferta): serve a metterle in ordine. */
export function dataDellOfferta(offerta: { quando: string | null; dataAsta: string | null }): DataIso | null {
  return quandoDellOfferta(offerta)?.data ?? null;
}

/** Prima le offerte con la data più vicina, poi quelle senza data; a parità, per codice. */
export function ordinaOfferte<T extends { quando: string | null; dataAsta: string | null; codice: string }>(offerte: readonly T[]): T[] {
  return [...offerte].sort((a, b) => {
    const primaData = dataDellOfferta(a);
    const secondaData = dataDellOfferta(b);
    if (primaData !== secondaData) {
      if (primaData === null) return 1;
      if (secondaData === null) return -1;
      return confrontaDate(primaData, secondaData);
    }
    return a.codice.localeCompare(b.codice, "it");
  });
}

// ─── Pipeline ───────────────────────────────────────────────────────────────────────────────────

/** I conteggi per stato nell'ordine degli stati, con zero per gli stati che non hanno righe. */
export function conteggiInOrdine<S extends string>(stati: readonly S[], righe: readonly { stato: string; numero: number }[]): { stato: S; numero: number }[] {
  return stati.map((stato) => ({ stato, numero: righe.filter((r) => r.stato === stato).reduce((totale, r) => totale + r.numero, 0) }));
}

/** Il segno di uno scostamento di costo: sopra il computo costa di più (da guardare), sotto costa meno. */
export function versoScostamento(scostamento: number | null): "sopra" | "sotto" | "in_linea" | null {
  if (scostamento === null || !Number.isFinite(scostamento)) return null;
  const centesimiScostamento = inCentesimi(scostamento);
  return centesimiScostamento > 0 ? "sopra" : centesimiScostamento < 0 ? "sotto" : "in_linea";
}
