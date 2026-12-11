// I numeri dell'area riservata, calcolati dalle partecipazioni dell'investitore che guarda (le sue
// posizioni firmate, con flussi e stime) e dalle sue operazioni. Funzioni pure, senza database:
// le pagine le chiamano con quello che legge src/server/moduli/area.ts, e le prove le chiamano
// con dati scritti a mano (calcoli.test.ts).
//
// Le regole della specifica (design/area-investitori/SPEC.md §1 e §3.2):
// - le cifre vengono dai movimenti registrati (data e importo effettivi), mai da campi scritti a
//   mano; il capitale dei contratti serve solo alla verifica incrociata;
// - ogni cifra futura è una stima con due valori, peggiore e target;
// - nessuna percentuale aggregata: prestiti e quote dell'utile non si sommano in un rendimento.
import {
  DESCRIZIONE_VOCI,
  risultatoPrevisto,
  VOCI_PER_FORMULA,
  type Flusso,
  type Formula,
  type PosizioneConConti,
  type Stima,
  type StimeInVigore,
  type TipoValoreStima,
  type VoceStima,
} from "@/app/(interno)/investitori/valori";

// ─── Forma dei dati ─────────────────────────────────────────────────────────────────────────

export interface UnitaArea {
  nome: string;
  mq: number | null;
  /** Lo stato nel gestionale: progetto, in_vendita, proposta, preliminare, venduta. */
  stato: string;
  /** Venduta: prezzo di vendita; in vendita: prezzo richiesto; altrimenti null. */
  prezzo: number | null;
  /** Data del rogito, per le vendute. */
  data: string | null;
}

export interface AggiornamentoCantiere {
  data: string;
  testo: string;
}

/** Un'operazione come la vede l'investitore (funzione area_operazioni della 0036). */
export interface OperazioneArea {
  id: string;
  codice: string;
  nome: string;
  stato: string;
  tipo: string | null;
  canale: string | null;
  comune: string | null;
  dataAcquisto: string | null;
  dataChiusura: string | null;
  durataPrevistaMesi: number | null;
  inizioLavori: string | null;
  fineLavori: string | null;
  /** Percentuali 0-100: fatto e previsto a oggi dal cronoprogramma. */
  lavoriRealizzato: number | null;
  lavoriPrevisto: number | null;
  prossimaTappa: string | null;
  prossimaData: string | null;
  unita: UnitaArea[];
  aggiornamenti: AggiornamentoCantiere[];
}

export interface Scenari {
  peggiore: number;
  target: number;
}

// ─── Aiuti ──────────────────────────────────────────────────────────────────────────────────

/** Somma al centesimo: 0,1 + 0,2 fa 0,3 anche qui. */
export function somma(valori: Iterable<number>): number {
  let centesimi = 0;
  for (const valore of valori) centesimi += Math.round(valore * 100);
  return centesimi / 100;
}

const INCASSI: readonly Flusso["tipo"][] = ["rimborso_capitale", "interessi", "distribuzione_utile"];

/** Una partecipazione è aperta finché non è conclusa (rimborsata, chiusa o tutto ricevuto). */
export function aperta(p: Pick<PosizioneConConti, "rendiconto">): boolean {
  return !p.rendiconto.conclusa;
}

/** Il mese 'AAAA-MM' di una data 'AAAA-MM-GG'. */
export function meseDi(data: string): string {
  return data.slice(0, 7);
}

/** Il mese dopo: '2026-12' → '2027-01'. */
export function meseDopo(mese: string): string {
  const anno = Number(mese.slice(0, 4));
  const numero = Number(mese.slice(5, 7));
  return numero === 12 ? `${anno + 1}-01` : `${anno}-${String(numero + 1).padStart(2, "0")}`;
}

/**
 * La chiave per ordinare una data certa ('AAAA-MM-GG') e un mese stimato ('AAAA-MM') sulla
 * stessa linea: il mese vale come la sua fine, così un pagamento certo nello stesso mese viene
 * prima di una stima.
 */
export function chiaveData(data: string, mese: boolean): string {
  return mese ? `${data}-31` : data;
}

function fatti(flussi: readonly Flusso[]): Flusso[] {
  return flussi.filter((f) => f.dataEffettiva !== null && f.importoEffettivo !== null);
}

function ultima(date: readonly (string | null)[]): string | null {
  let massima: string | null = null;
  for (const data of date) if (data !== null && (massima === null || data > massima)) massima = data;
  return massima;
}

// ─── Panoramica: le cifre (§3.2) ────────────────────────────────────────────────────────────

export interface NumeriPanoramica {
  /** Tutti i versamenti registrati. */
  versato: number;
  /** Capitale rimborsato, da tutti i rimborsi registrati. */
  rientrato: number;
  /** Interessi e utili incassati, dall'inizio. */
  incassati: number;
  /** Capitale ancora investito nelle partecipazioni aperte: versato meno rimborsato. */
  investitoOggi: number;
  aperte: number;
  chiuse: number;
  /**
   * La verifica incrociata della specifica: il capitale investito oggi deve tornare con il
   * versato meno il rientrato e con il capitale dei contratti aperti. Se non torna, manca un
   * movimento (o una perdita di capitale in un'operazione chiusa).
   */
  verifica: { daMovimenti: number; daContratti: number; torna: boolean };
}

export function numeriPanoramica(partecipazioni: readonly PosizioneConConti[]): NumeriPanoramica {
  const aperte = partecipazioni.filter(aperta);
  const versato = somma(partecipazioni.map((p) => p.rendiconto.versato));
  const rientrato = somma(partecipazioni.map((p) => p.rendiconto.restituito));
  const incassati = somma(partecipazioni.flatMap((p) => [p.rendiconto.interessi, p.rendiconto.utile]));
  const investitoOggi = somma(aperte.map((p) => p.rendiconto.capitaleInCorso));
  const daMovimenti = somma([versato, -rientrato]);
  const daContratti = somma(aperte.map((p) => p.posizione.capitale));
  return {
    versato,
    rientrato,
    incassati,
    investitoOggi,
    aperte: aperte.length,
    chiuse: partecipazioni.length - aperte.length,
    verifica: { daMovimenti, daContratti, torna: investitoOggi === daMovimenti && investitoOggi === daContratti },
  };
}

// ─── Panoramica: il risultato previsto delle partecipazioni aperte ─────────────────────────

export interface PrevistoAperte {
  /** Somma di interessi ancora da ricevere e utile, nei due scenari; null se non c'è niente da sommare. */
  scenari: Scenari | null;
  /** Le partecipazioni aperte che non hanno ancora una stima (e nessun interesse del contratto da contare). */
  senzaStima: PosizioneConConti[];
  /** Per almeno un prestito senza stima si contano gli interessi del contratto ancora da pagare. */
  daContratto: boolean;
}

/** Gli interessi del contratto ancora da pagare di un prestito: certi, uguali nei due scenari. */
function interessiDaContratto(p: PosizioneConConti): number | null {
  const previsti = p.flussi.filter((f) => f.tipo === "interessi" && f.dataEffettiva === null);
  return previsti.length > 0 ? somma(previsti.map((f) => f.importoPrevisto)) : null;
}

export function previstoAperte(partecipazioni: readonly PosizioneConConti[]): PrevistoAperte {
  const parti: Scenari[] = [];
  const senzaStima: PosizioneConConti[] = [];
  let daContratto = false;
  for (const p of partecipazioni.filter(aperta)) {
    const stimato = risultatoPrevisto(p.stimeInVigore);
    if (stimato) {
      parti.push(stimato);
      continue;
    }
    const contratto = p.posizione.formula === "prestito" ? interessiDaContratto(p) : null;
    if (contratto !== null) {
      parti.push({ peggiore: contratto, target: contratto });
      daContratto = true;
    } else {
      senzaStima.push(p);
    }
  }
  return {
    scenari: parti.length > 0 ? { peggiore: somma(parti.map((s) => s.peggiore)), target: somma(parti.map((s) => s.target)) } : null,
    senzaStima,
    daContratto,
  };
}

// ─── Panoramica: il prossimo incasso previsto ───────────────────────────────────────────────

export interface ScenarioIncasso {
  /** 'AAAA-MM-GG' se la data è certa, 'AAAA-MM' se viene da una stima. */
  data: string;
  mese: boolean;
  importo: number;
}

export type CosaIncasso =
  | { tipo: "rata"; n: number; di: number }
  | { tipo: "interessi" }
  | { tipo: "rimborso" }
  | { tipo: "rientro"; prestito: boolean };

export interface Incasso {
  partecipazione: PosizioneConConti;
  cosa: CosaIncasso;
  /** Data e importo fissati dal contratto: i due scenari coincidono. */
  certo: boolean;
  peggiore: ScenarioIncasso;
  target: ScenarioIncasso;
  /** La data prevista (target) è già passata e il pagamento non è registrato. */
  scaduto: boolean;
}

/** Le rate del contratto ancora da pagare di un prestito: interessi e rimborso del capitale. */
function incassiCerti(p: PosizioneConConti, oggi: string): Incasso[] {
  const interessi = [...p.flussi.filter((f) => f.tipo === "interessi")].sort((a, b) =>
    a.dataPrevista === b.dataPrevista ? a.id.localeCompare(b.id) : a.dataPrevista < b.dataPrevista ? -1 : 1,
  );
  return p.flussi
    .filter((f) => f.dataEffettiva === null && (f.tipo === "interessi" || f.tipo === "rimborso_capitale"))
    .map((f) => {
      const n = interessi.findIndex((i) => i.id === f.id) + 1;
      const cosa: CosaIncasso =
        f.tipo === "rimborso_capitale" ? { tipo: "rimborso" } : interessi.length > 1 ? { tipo: "rata", n, di: interessi.length } : { tipo: "interessi" };
      const scenario: ScenarioIncasso = { data: f.dataPrevista, mese: false, importo: f.importoPrevisto };
      return { partecipazione: p, cosa, certo: true, peggiore: scenario, target: { ...scenario }, scaduto: f.dataPrevista < oggi };
    });
}

/**
 * Il rientro stimato: il mese del rientro (o della chiusura) con capitale più utile (o più
 * interessi ancora da ricevere), nei due scenari. Senza stima del capitale non si dice niente.
 */
function incassoStimato(p: PosizioneConConti, oggi: string): Incasso | null {
  const stime = p.stimeInVigore;
  const quando = stime.rientro ?? stime.chiusura;
  const guadagno = stime.utile ?? stime.interessi_da_ricevere;
  if (!quando || !stime.rimborso || !guadagno) return null;
  const scenario = (s: "peggiore" | "target"): ScenarioIncasso => ({
    data: quando[s],
    mese: true,
    importo: somma([Number(stime.rimborso?.[s] ?? 0), Number(guadagno[s])]),
  });
  const target = scenario("target");
  return {
    partecipazione: p,
    cosa: { tipo: "rientro", prestito: p.posizione.formula === "prestito" },
    certo: false,
    peggiore: scenario("peggiore"),
    target,
    scaduto: chiaveData(target.data, true) < oggi,
  };
}

/**
 * Il primo incasso previsto, per data target, tra le rate del contratto dei prestiti (certe) e
 * i rientri stimati delle altre partecipazioni aperte. A pari data, prima quello certo.
 */
export function prossimoIncasso(partecipazioni: readonly PosizioneConConti[], oggi: string): Incasso | null {
  const candidati: Incasso[] = [];
  for (const p of partecipazioni.filter(aperta)) {
    const certi = p.posizione.formula === "prestito" ? incassiCerti(p, oggi) : [];
    if (certi.length > 0) {
      candidati.push(...certi);
      continue;
    }
    const stimato = incassoStimato(p, oggi);
    if (stimato) candidati.push(stimato);
  }
  candidati.sort((a, b) => {
    const da = chiaveData(a.target.data, a.target.mese);
    const db = chiaveData(b.target.data, b.target.mese);
    if (da !== db) return da < db ? -1 : 1;
    if (a.certo !== b.certo) return a.certo ? -1 : 1;
    return a.partecipazione.posizione.operazioneCodice.localeCompare(b.partecipazione.posizione.operazioneCodice);
  });
  return candidati[0] ?? null;
}

// ─── Panoramica: il grafico versato e rientrato ─────────────────────────────────────────────

export interface PuntoGrafico {
  mese: string;
  /** Versato in tutto fino a quel mese compreso. */
  versato: number;
  /** Rientrato in tutto (capitale più interessi e utili) fino a quel mese compreso. */
  rientrato: number;
  /** Nel mese c'è stato un movimento: va nella tabella dei dati. */
  cambiato: boolean;
}

/**
 * Mese per mese, dal primo versamento al mese in corso: il cumulato di versato e di rientrato.
 * Il compenso di gestione trattenuto non è un incasso e resta fuori.
 */
export function serieGrafico(partecipazioni: readonly PosizioneConConti[], oggi: string): PuntoGrafico[] {
  const movimenti = partecipazioni.flatMap((p) => fatti(p.flussi)).filter((f) => f.tipo !== "compenso_gestione");
  const versamenti = movimenti.filter((f) => f.tipo === "versamento");
  const primo = versamenti.map((f) => f.dataEffettiva as string).sort()[0];
  if (!primo) return [];
  const ultimoMovimento = ultima(movimenti.map((f) => f.dataEffettiva)) ?? oggi;
  const fine = meseDi(ultimoMovimento > oggi ? ultimoMovimento : oggi);
  const perMese = new Map<string, { versato: number; rientrato: number }>();
  for (const f of movimenti) {
    const mese = meseDi(f.dataEffettiva as string);
    const voce = perMese.get(mese) ?? { versato: 0, rientrato: 0 };
    if (f.tipo === "versamento") voce.versato = somma([voce.versato, f.importoEffettivo ?? 0]);
    else if (INCASSI.includes(f.tipo)) voce.rientrato = somma([voce.rientrato, f.importoEffettivo ?? 0]);
    perMese.set(mese, voce);
  }
  const serie: PuntoGrafico[] = [];
  let versato = 0;
  let rientrato = 0;
  // Un rientro prima del primo versamento (dati scritti male) entra nel primo mese.
  for (const [mese, voce] of perMese) {
    if (mese < meseDi(primo)) {
      versato = somma([versato, voce.versato]);
      rientrato = somma([rientrato, voce.rientrato]);
    }
  }
  for (let mese = meseDi(primo); mese <= fine; mese = meseDopo(mese)) {
    const voce = perMese.get(mese);
    if (voce) {
      versato = somma([versato, voce.versato]);
      rientrato = somma([rientrato, voce.rientrato]);
    }
    serie.push({ mese, versato, rientrato, cambiato: voce !== undefined || mese === meseDi(primo) });
  }
  return serie;
}

/**
 * Le tacche dell'asse verticale: da zero a un multiplo tondo sopra il massimo (1, 2 o 5 per una
 * potenza di dieci), in non più di quattro intervalli: 135.000 → 0, 50.000, 100.000, 150.000.
 */
export function scalaGrafico(massimo: number): number[] {
  if (!(massimo > 0)) return [0];
  let potenza = 10 ** Math.floor(Math.log10(massimo) - 1);
  for (;;) {
    for (const fattore of [1, 2, 5]) {
      const passo = fattore * potenza;
      const intervalli = Math.ceil(massimo / passo - 1e-9);
      if (intervalli <= 4) return Array.from({ length: intervalli + 1 }, (_, i) => i * passo);
    }
    potenza *= 10;
  }
}

function tondo(valore: number): number {
  return Math.round(valore * 100) / 100;
}

/**
 * Il percorso SVG a scalini di una serie, in un riquadro 100 × 100 (lo stira il CSS): ogni mese
 * è un tratto orizzontale largo 100/n, e tra un mese e l'altro il valore sale (o scende) in
 * verticale. Il valore massimo dell'asse sta in alto.
 */
export function percorsoScalini(valori: readonly number[], massimoAsse: number): string {
  if (valori.length === 0 || !(massimoAsse > 0)) return "";
  const y = (v: number) => tondo(100 - (v / massimoAsse) * 100);
  const passo = 100 / valori.length;
  let percorso = `M0 ${y(valori[0] ?? 0)}`;
  valori.forEach((valore, i) => {
    if (i > 0) percorso += ` V${y(valore)}`;
    percorso += ` H${tondo(passo * (i + 1))}`;
  });
  return percorso;
}

/** Le posizioni orizzontali (0-100) dell'inizio dei mesi di marzo e settembre: le tacche dell'asse. */
export function tacche(serie: readonly Pick<PuntoGrafico, "mese">[]): number[] {
  const passo = 100 / Math.max(serie.length, 1);
  return serie.flatMap((p, i) => (p.mese.endsWith("-03") || p.mese.endsWith("-09") ? [tondo(passo * i)] : []));
}

// ─── Movimenti ──────────────────────────────────────────────────────────────────────────────

export const TIPI_MOVIMENTO = ["versamento", "rimborso", "interessi", "utile"] as const;
export type TipoMovimento = (typeof TIPI_MOVIMENTO)[number];

const TIPO_DA_FLUSSO: Partial<Record<Flusso["tipo"], TipoMovimento>> = {
  versamento: "versamento",
  rimborso_capitale: "rimborso",
  interessi: "interessi",
  distribuzione_utile: "utile",
};

export interface MovimentoArea {
  id: string;
  data: string;
  tipo: TipoMovimento;
  importo: number;
  verso: "versato" | "ricevuto";
  posizioneId: string;
  operazioneId: string;
  codice: string;
  nome: string;
}

/** I movimenti registrati tra la persona e le sue operazioni, dal più recente. */
export function movimentiDi(partecipazioni: readonly PosizioneConConti[]): MovimentoArea[] {
  const movimenti: MovimentoArea[] = [];
  for (const { posizione, flussi } of partecipazioni) {
    for (const f of fatti(flussi)) {
      const tipo = TIPO_DA_FLUSSO[f.tipo];
      if (!tipo) continue;
      movimenti.push({
        id: f.id,
        data: f.dataEffettiva as string,
        tipo,
        importo: f.importoEffettivo as number,
        verso: tipo === "versamento" ? "versato" : "ricevuto",
        posizioneId: posizione.id,
        operazioneId: posizione.operazioneId,
        codice: posizione.operazioneCodice,
        nome: posizione.operazioneNome,
      });
    }
  }
  return movimenti.sort((a, b) => (a.data === b.data ? a.id.localeCompare(b.id) : a.data < b.data ? 1 : -1));
}

export function filtraMovimenti(
  movimenti: readonly MovimentoArea[],
  filtri: { tipo?: TipoMovimento; operazione?: string },
): MovimentoArea[] {
  return movimenti.filter((m) => (!filtri.tipo || m.tipo === filtri.tipo) && (!filtri.operazione || m.codice === filtri.operazione));
}

export function totaliMovimenti(movimenti: readonly MovimentoArea[]): { versato: number; ricevuto: number } {
  return {
    versato: somma(movimenti.filter((m) => m.verso === "versato").map((m) => m.importo)),
    ricevuto: somma(movimenti.filter((m) => m.verso === "ricevuto").map((m) => m.importo)),
  };
}

/** Le operazioni per il filtro: il Comune, con il codice se due operazioni sono nello stesso Comune. */
export function operazioniPerFiltro(
  partecipazioni: readonly PosizioneConConti[],
  operazioni: Readonly<Record<string, Pick<OperazioneArea, "comune">>>,
): { codice: string; etichetta: string }[] {
  const viste = new Map<string, string>();
  for (const { posizione } of partecipazioni) {
    if (viste.has(posizione.operazioneCodice)) continue;
    viste.set(posizione.operazioneCodice, operazioni[posizione.operazioneId]?.comune ?? posizione.operazioneNome);
  }
  const conteggio = new Map<string, number>();
  for (const comune of viste.values()) conteggio.set(comune, (conteggio.get(comune) ?? 0) + 1);
  return [...viste.entries()]
    .map(([codice, comune]) => ({ codice, etichetta: (conteggio.get(comune) ?? 0) > 1 ? `${comune} (${codice})` : comune }))
    .sort((a, b) => a.etichetta.localeCompare(b.etichetta, "it"));
}

// ─── Operazioni: stato, tappe, unità, foto ──────────────────────────────────────────────────

export type StatoArea = "acquisto" | "acquistata" | "lavori" | "inVendita" | "venduta" | "chiusa" | "interrotta";

function tutteVendute(unita: readonly UnitaArea[]): boolean {
  return unita.length > 0 && unita.every((u) => u.stato === "venduta");
}

/** Lo stato dell'operazione con le parole dell'area. */
export function statoArea(operazione: Pick<OperazioneArea, "stato" | "unita">): StatoArea {
  switch (operazione.stato) {
    case "acquistata":
      return "acquistata";
    case "in_lavori":
      return "lavori";
    case "in_vendita":
      return tutteVendute(operazione.unita) ? "venduta" : "inVendita";
    case "chiusa":
      return "chiusa";
    case "abbandonata":
      return "interrotta";
    default:
      return "acquisto";
  }
}

export const CHIAVI_TAPPE = ["acquisto", "lavori", "inVendita", "venduta", "chiusa"] as const;
export type ChiaveTappa = (typeof CHIAVI_TAPPE)[number];
export type StatoTappa = "fatto" | "inCorso" | "daFare";

export interface Tappa {
  chiave: ChiaveTappa;
  stato: StatoTappa;
  /** Fatta: quando è finita; in corso: da quando. Null se non si sa. */
  data: string | null;
  /** Da fare: il mese stimato (solo la chiusura ha una stima, nei due scenari). */
  stima: { peggiore: string; target: string } | null;
}

/** Quante tappe sono fatte e quale è in corso, per ogni stato. */
const AVANZAMENTO: Record<Exclude<StatoArea, "interrotta">, { fatte: number; inCorso: boolean }> = {
  acquisto: { fatte: 0, inCorso: true },
  acquistata: { fatte: 1, inCorso: false },
  lavori: { fatte: 1, inCorso: true },
  inVendita: { fatte: 2, inCorso: true },
  venduta: { fatte: 4, inCorso: false },
  chiusa: { fatte: 5, inCorso: false },
};

/**
 * Le cinque tappe dell'operazione (acquisto, lavori, in vendita, venduta, chiusa) con il loro
 * stato. Null per un'operazione interrotta: la linea del tempo non ha senso.
 */
export function tappeOperazione(operazione: OperazioneArea, stimaChiusura?: Stima): Tappa[] | null {
  const stato = statoArea(operazione);
  if (stato === "interrotta") return null;
  const { fatte, inCorso } = AVANZAMENTO[stato];
  const ultimaVendita = ultima(operazione.unita.map((u) => (u.stato === "venduta" ? u.data : null)));
  const fine: Record<ChiaveTappa, string | null> = {
    acquisto: operazione.dataAcquisto,
    lavori: operazione.fineLavori,
    inVendita: null,
    venduta: ultimaVendita,
    chiusa: operazione.dataChiusura,
  };
  const inizio: Record<ChiaveTappa, string | null> = {
    acquisto: null,
    lavori: operazione.inizioLavori,
    inVendita: operazione.fineLavori,
    venduta: null,
    chiusa: null,
  };
  return CHIAVI_TAPPE.map((chiave, i) => {
    const statoTappa: StatoTappa = i < fatte ? "fatto" : i === fatte && inCorso ? "inCorso" : "daFare";
    return {
      chiave,
      stato: statoTappa,
      data: statoTappa === "fatto" ? fine[chiave] : statoTappa === "inCorso" ? inizio[chiave] : null,
      stima: chiave === "chiusa" && statoTappa === "daFare" && stimaChiusura ? { peggiore: stimaChiusura.peggiore, target: stimaChiusura.target } : null,
    };
  });
}

export type StatoUnitaArea = "daVendere" | "inVendita" | "venduta";

export function statoUnita(stato: string): StatoUnitaArea {
  if (stato === "venduta") return "venduta";
  if (stato === "in_vendita" || stato === "proposta" || stato === "preliminare") return "inVendita";
  return "daVendere";
}

export type FaseFoto = "prima" | "durante" | "dopo";

/** Prima, durante o dopo i lavori, dalla data della foto. */
export function faseFoto(data: string, inizioLavori: string | null, fineLavori: string | null): FaseFoto {
  if (!inizioLavori || data < inizioLavori) return "prima";
  if (fineLavori && data > fineLavori) return "dopo";
  return "durante";
}

/** Prima le partecipazioni aperte (acquisto più recente in alto), poi le chiuse (chiusura più recente in alto). */
export function ordinaPartecipazioni(
  partecipazioni: readonly PosizioneConConti[],
  operazioni: Readonly<Record<string, Pick<OperazioneArea, "dataAcquisto" | "dataChiusura">>>,
): PosizioneConConti[] {
  const data = (p: PosizioneConConti) => {
    const op = operazioni[p.posizione.operazioneId];
    return (aperta(p) ? op?.dataAcquisto : (op?.dataChiusura ?? p.rendiconto.ultimoIncasso)) ?? "";
  };
  return [...partecipazioni].sort((a, b) => {
    if (aperta(a) !== aperta(b)) return aperta(a) ? -1 : 1;
    const da = data(a);
    const db = data(b);
    if (da !== db) return da < db ? 1 : -1;
    return a.posizione.operazioneCodice.localeCompare(b.posizione.operazioneCodice);
  });
}

// ─── Scheda: realizzato, stime, esito ───────────────────────────────────────────────────────

export type VoceRealizzato = "versato" | "interessi" | "rientrato" | "incassato" | "unitaVendute" | "utile" | "durata";

export interface RigaRealizzato {
  voce: VoceRealizzato;
  /** Euro, mesi o unità vendute; null se non si sa. */
  valore: number | null;
  /** Unità vendute: su quante. */
  su?: number;
  /** La data dell'ultimo movimento che conta, e quanti sono. */
  data: string | null;
  movimenti: number;
}

function riga(voce: VoceRealizzato, flussi: readonly Flusso[], valore: number): RigaRealizzato {
  return { voce, valore, data: ultima(flussi.map((f) => f.dataEffettiva)), movimenti: flussi.length };
}

/**
 * Le righe di «Realizzato» di una partecipazione, per formula e stato (specifica §6.7):
 * prestito aperto: versato, interessi, rientrato; quota aperta: versato, incassato finora, unità
 * vendute; conclusa: versato, rientrato, interessi o utile, durata.
 */
export function righeRealizzato(p: PosizioneConConti, unita: readonly UnitaArea[]): RigaRealizzato[] {
  const flussi = fatti(p.flussi);
  const di = (...tipi: Flusso["tipo"][]) => flussi.filter((f) => tipi.includes(f.tipo));
  const r = p.rendiconto;
  const versato = riga("versato", di("versamento"), r.versato);
  if (r.conclusa) {
    const guadagno =
      p.posizione.formula === "prestito" ? riga("interessi", di("interessi"), r.interessi) : riga("utile", di("distribuzione_utile"), r.utile);
    return [
      versato,
      riga("rientrato", di("rimborso_capitale"), r.restituito),
      guadagno,
      { voce: "durata", valore: r.mesi === null ? null : Math.max(1, Math.round(r.mesi)), data: null, movimenti: 0 },
    ];
  }
  if (p.posizione.formula === "prestito") {
    return [versato, riga("interessi", di("interessi"), r.interessi), riga("rientrato", di("rimborso_capitale"), r.restituito)];
  }
  return [
    versato,
    riga("incassato", di(...INCASSI), r.ricevuto),
    {
      voce: "unitaVendute",
      valore: unita.filter((u) => u.stato === "venduta").length,
      su: unita.length,
      data: ultima(unita.map((u) => (u.stato === "venduta" ? u.data : null))),
      movimenti: 0,
    },
  ];
}

export interface RigaStima {
  voce: VoceStima;
  tipo: TipoValoreStima;
  peggiore: string;
  target: string;
}

/** Le voci di stima della formula, nell'ordine in cui si scrivono, solo quelle che ci sono. */
export function righeStima(formula: Formula, stime: StimeInVigore): RigaStima[] {
  return VOCI_PER_FORMULA[formula].flatMap((voce) => {
    const stima = stime[voce];
    return stima ? [{ voce, tipo: DESCRIZIONE_VOCI[voce].tipo, peggiore: stima.peggiore, target: stima.target }] : [];
  });
}

/** Tutte le righe hanno peggiore e target uguali (prestito a tasso fisso): si dice perché. */
export function scenariUguali(righe: readonly RigaStima[]): boolean {
  return righe.length > 0 && righe.every((r) => r.tipo === "euro" ? Number(r.peggiore) === Number(r.target) : r.peggiore === r.target);
}

/** Le note delle stime in vigore (che cosa c'è nello scenario peggiore), senza doppioni. */
export function noteStime(stime: StimeInVigore): string[] {
  const note = Object.values(stime)
    .map((s) => s?.nota?.trim() ?? "")
    .filter((n) => n !== "");
  return [...new Set(note)];
}

export type Esito = "sopra" | "target" | "tra" | "sotto";

/** Dove è caduto il risultato realizzato rispetto ai due scenari scritti all'avvio. */
export function esitoRispettoAvvio(realizzato: number, avvio: Scenari): Esito {
  if (realizzato > avvio.target) return "sopra";
  if (realizzato === avvio.target) return "target";
  if (realizzato >= avvio.peggiore) return "tra";
  return "sotto";
}

/** Il risultato realizzato da confrontare con l'avvio: interessi e utile ricevuti. */
export function guadagnoRealizzato(p: Pick<PosizioneConConti, "rendiconto">): number {
  return somma([p.rendiconto.interessi, p.rendiconto.utile]);
}

/** Il giorno dell'ultimo dato registrato (posizione, stima o movimento): «Dati aggiornati al». */
export function ultimoAggiornamento(partecipazioni: readonly PosizioneConConti[]): string | null {
  const date: string[] = [];
  for (const p of partecipazioni) {
    date.push(p.posizione.aggiornatoIl.slice(0, 10));
    for (const s of p.stime) date.push(s.creatoIl.slice(0, 10));
    for (const f of p.flussi) if (f.dataEffettiva) date.push(f.dataEffettiva);
  }
  return ultima(date);
}
