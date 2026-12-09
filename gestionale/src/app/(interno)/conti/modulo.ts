// Il modulo del Calcolo ROI: i valori come li scrive una persona (testo all'italiana), la loro
// lettura in numeri e la conversione nei dati del motore dei conti (@/conti).
// Funzioni pure, senza Zod (lo schema del server è in schema.ts): le usa il modulo nel browser per
// l'anteprima e l'azione sul server per il salvataggio, così le regole sono le stesse.
// Un campo vuoto resta «mancante» (null nel motore), mai zero.
import {
  CANALI,
  NOMI_ALTRI_COSTI,
  NOMI_VOCI_SPESA,
  REGIMI_ACQUISTO,
  SCENARI,
  VOCI_ALTRI_COSTI,
  VOCI_SOVRASCRIVIBILI,
  eValorePerScenario,
  numeroValido,
  type Canale,
  type CostoDenaroCessione,
  type Importo,
  type ImportoOPercentuale,
  type InputCalcoloRoi,
  type InputCessionePreliminare,
  type PerScenario,
  type RegimeAcquisto,
  type Scenario,
  type UnitaFinale,
  type UnitaIniziale,
  type ValoreScenari,
  type VoceAltriCosti,
  type VoceSovrascrivibile,
} from "@/conti";
import { formatoNumero, leggiNumero } from "@/lib/formato";

// ── Costanti ────────────────────────────────────────────────────────────────────────────────────

/** Le voci di spesa che si scrivono a mano (le altre le calcola il motore o stanno negli altri costi). */
export const VOCI_SEMPLICI = ["notaioOneriAsta", "opere", "imprevisti", "tecnicoPratiche"] as const;
export type VoceSemplice = (typeof VOCI_SEMPLICI)[number];

export const TIPI_ROI = ["preventivo", "definitivo"] as const;
export type TipoRoi = (typeof TIPI_ROI)[number];

/** Agenzia e provvigione della cessione: un importo o una percentuale. */
export const MODI_IMPORTO = ["importo", "percentuale"] as const;
export type ModoImporto = (typeof MODI_IMPORTO)[number];

/** Costo del denaro della cessione: non indicato, a tasso o come importo. */
export const MODI_DENARO = ["nessuno", "tasso", "importo"] as const;
export type ModoDenaro = (typeof MODI_DENARO)[number];

export const SUPERFICI = ["commerciali", "netti", "balconi", "lordi", "giardino"] as const;
export type Superficie = (typeof SUPERFICI)[number];

export const NOMI_SUPERFICI: Record<Superficie, string> = {
  commerciali: "Mq commerciali",
  netti: "Mq netti",
  balconi: "Mq di balconi",
  lordi: "Mq lordi",
  giardino: "Mq di giardino",
};

export const NOMI_SCENARI: Record<Scenario, string> = { peggiore: "Peggiore", target: "Target", migliore: "Migliore" };

/** Al massimo tante unità per elenco: bastano per qualsiasi frazionamento. */
export const MASSIMO_RIGHE = 50;

/** I gruppi di voci per scenario, come stanno nei valori del modulo. */
export type GruppoVoci = "voci" | "altriCosti" | "sovrascritture";

// ── Valori del modulo (testo) ───────────────────────────────────────────────────────────────────

/** Una voce di spesa: uguale nei tre scenari (tutti) oppure diversa per scenario. */
export interface ValoriVoce {
  diverse: boolean;
  tutti: string;
  peggiore: string;
  target: string;
  migliore: string;
}

export interface RigaUnitaIniziale {
  nome: string;
  mq: string;
}

export interface RigaUnitaFinale {
  nome: string;
  mq: string;
  /** Il prezzo atteso: è lo scenario target. */
  prezzo: string;
}

export interface ValoriCessione {
  attiva: boolean;
  prezzoPreliminare: string;
  caparra: string;
  notaioRegistrazione: string;
  utileMinimo: string;
  agenziaTipo: ModoImporto;
  agenziaValore: string;
  lavori: string;
  valoreCessione: string;
  provvigioneTipo: ModoImporto;
  provvigioneValore: string;
  denaroTipo: ModoDenaro;
  /** In punti percentuali, come si scrive: «3,5». */
  denaroTasso: string;
  denaroMesi: string;
  denaroEsposizione: string;
  denaroImporto: string;
}

/** Tutto il modulo come lo scrive una persona: ogni numero è testo («185.000», «12,5»). */
export interface ValoriModulo {
  beneId: string;
  tipo: TipoRoi;
  titolo: string;
  immobile: string;
  link: string;
  regime: RegimeAcquisto;
  canale: Canale;
  vendutoDaPrivatoSenzaAgenzia: boolean;
  renditaCatastale: string;
  superfici: Record<Superficie, string>;
  unitaIniziali: RigaUnitaIniziale[];
  unitaFinali: RigaUnitaFinale[];
  prezzoAcquisto: string;
  durataMesi: PerScenario<string>;
  voci: Record<VoceSemplice, ValoriVoce>;
  altriCosti: Record<VoceAltriCosti, ValoriVoce>;
  sovrascritture: Record<VoceSovrascrivibile, ValoriVoce>;
  cessione: ValoriCessione;
}

// ── Dati letti (numeri) ─────────────────────────────────────────────────────────────────────────
// La forma che esce dallo schema del server (schema.ts) e dalla lettura tollerante del browser
// (datiDaValori): numeri già letti, undefined dove il campo è vuoto. Le percentuali restano in
// punti («3,5» → 3.5): le porta in frazione inputDaDati.

export interface VoceLetta {
  diverse: boolean;
  tutti?: number;
  peggiore?: number;
  target?: number;
  migliore?: number;
}

export interface DatiCessione {
  attiva: boolean;
  prezzoPreliminare?: number;
  caparra?: number;
  notaioRegistrazione?: number;
  utileMinimo?: number;
  agenziaTipo: ModoImporto;
  agenziaValore?: number;
  lavori?: number;
  valoreCessione?: number;
  provvigioneTipo: ModoImporto;
  provvigioneValore?: number;
  denaroTipo: ModoDenaro;
  denaroTasso?: number;
  denaroMesi?: number;
  denaroEsposizione?: number;
  denaroImporto?: number;
}

export interface DatiModulo {
  beneId: string;
  tipo: TipoRoi;
  titolo?: string;
  immobile?: string;
  link?: string;
  regime: RegimeAcquisto;
  canale: Canale;
  vendutoDaPrivatoSenzaAgenzia: boolean;
  renditaCatastale?: number;
  superfici: Partial<Record<Superficie, number>>;
  unitaIniziali: { nome?: string; mq?: number }[];
  unitaFinali: { nome?: string; mq?: number; prezzo?: number }[];
  prezzoAcquisto?: number;
  durataMesi: Partial<PerScenario<number>>;
  voci: Record<VoceSemplice, VoceLetta>;
  altriCosti: Record<VoceAltriCosti, VoceLetta>;
  sovrascritture: Record<VoceSovrascrivibile, VoceLetta>;
  cessione: DatiCessione;
}

// ── Aiuti ───────────────────────────────────────────────────────────────────────────────────────

/** Un oggetto per ogni chiave, nell'ordine dell'elenco. */
export function perOgni<K extends string, T>(chiavi: readonly K[], crea: (chiave: K) => T): Record<K, T> {
  return Object.fromEntries(chiavi.map((chiave) => [chiave, crea(chiave)])) as Record<K, T>;
}

/**
 * Il nome di un campo nel modulo: il percorso dei dati con i punti («voci.opere.peggiore»). È anche
 * la chiave dei suoi errori (leggiModulo unisce il percorso di Zod con i punti), e l'id HTML del
 * campo è idCampo(nome) delle parti comuni (_parti/valori.ts): il riepilogo degli errori ci porta
 * con un collegamento.
 */
export function nomeCampo(...parti: (string | number)[]): string {
  return parti.join(".");
}

function eOggetto(valore: unknown): valore is Record<string, unknown> {
  return typeof valore === "object" && valore !== null && !Array.isArray(valore);
}

function oggetto(valore: unknown): Record<string, unknown> {
  return eOggetto(valore) ? valore : {};
}

function arrotondaA(valore: number, decimali: number): number {
  return Math.round(valore * 10 ** decimali) / 10 ** decimali;
}

/** Da punti percentuali a frazione, come campo.percentuale: 4,75 → 0,0475. */
export function frazione(punti: number): number {
  return Math.round(punti * 1e6) / 1e8;
}

/** Un numero come lo scriverebbe una persona («185.000», «12,5»); vuoto se non è un numero. */
export function testoNumero(valore: unknown, decimali = 2): string {
  const numero = numeroValido(valore);
  return numero === null ? "" : formatoNumero(numero, { decimali, minimiDecimali: 0 });
}

/** Una frazione (0,035) come punti percentuali da scrivere nel campo («3,5»). */
function testoPercento(valore: unknown): string {
  const numero = numeroValido(valore);
  return numero === null ? "" : testoNumero(numero * 100, 4);
}

function vuoto(testo: string | undefined): boolean {
  return testo === undefined || testo.trim() === "";
}

// ── Valori vuoti e iniziali ─────────────────────────────────────────────────────────────────────

export const VOCE_VUOTA: ValoriVoce = { diverse: false, tutti: "", peggiore: "", target: "", migliore: "" };

export function rigaUnitaFinale(numero: number): RigaUnitaFinale {
  return { nome: `Unità ${numero}`, mq: "", prezzo: "" };
}

export function rigaUnitaIniziale(numero: number): RigaUnitaIniziale {
  return { nome: `Unità ${numero}`, mq: "" };
}

export const CESSIONE_VUOTA: ValoriCessione = {
  attiva: false,
  prezzoPreliminare: "",
  caparra: "",
  notaioRegistrazione: "",
  utileMinimo: "",
  agenziaTipo: "importo",
  agenziaValore: "",
  lavori: "",
  valoreCessione: "",
  provvigioneTipo: "importo",
  provvigioneValore: "",
  denaroTipo: "nessuno",
  denaroTasso: "",
  denaroMesi: "",
  denaroEsposizione: "",
  denaroImporto: "",
};

/** Quello che serve di un immobile per partire con un calcolo nuovo. */
export interface BeneModulo {
  id: string;
  nome: string;
  canale: string;
  link: string | null;
  mqCommerciali: number | null;
  mqNetti: number | null;
  mqBalconi: number | null;
  mqLordi: number | null;
  mqGiardino: number | null;
  unitaIniziali: number | null;
  rendita: number | null;
}

/**
 * Il modulo di un calcolo nuovo: i dati che l'immobile ha già (superfici, rendita, link, canale),
 * il resto vuoto. Prezzi, durate e spese non si inventano: restano da scrivere.
 */
export function valoriIniziali(bene: BeneModulo): ValoriModulo {
  const quanteUnita = Math.min(Math.max(Math.trunc(bene.unitaIniziali ?? 1), 1), 20);
  const unitaIniziali =
    quanteUnita === 1
      ? [{ nome: "Unità 1", mq: testoNumero(bene.mqCommerciali) }]
      : Array.from({ length: quanteUnita }, (_, indice) => rigaUnitaIniziale(indice + 1));
  return {
    beneId: bene.id,
    tipo: "preventivo",
    titolo: "",
    immobile: bene.nome,
    link: bene.link ?? "",
    regime: "privato_seconda_casa",
    canale: bene.canale === "asta" ? "asta" : "mercato_libero",
    vendutoDaPrivatoSenzaAgenzia: false,
    // Una rendita zero nel database vuol dire che non la sappiamo.
    renditaCatastale: bene.rendita !== null && bene.rendita > 0 ? testoNumero(bene.rendita) : "",
    superfici: {
      commerciali: testoNumero(bene.mqCommerciali),
      netti: testoNumero(bene.mqNetti),
      balconi: testoNumero(bene.mqBalconi),
      lordi: testoNumero(bene.mqLordi),
      giardino: testoNumero(bene.mqGiardino),
    },
    unitaIniziali,
    unitaFinali: [{ ...rigaUnitaFinale(1), mq: quanteUnita === 1 ? testoNumero(bene.mqCommerciali) : "" }],
    prezzoAcquisto: "",
    durataMesi: { peggiore: "", target: "", migliore: "" },
    voci: perOgni(VOCI_SEMPLICI, () => ({ ...VOCE_VUOTA })),
    altriCosti: perOgni(VOCI_ALTRI_COSTI, () => ({ ...VOCE_VUOTA })),
    sovrascritture: perOgni(VOCI_SOVRASCRIVIBILI, () => ({ ...VOCE_VUOTA })),
    cessione: { ...CESSIONE_VUOTA },
  };
}

/**
 * Accende la cessione del preliminare con due comodità visibili e modificabili: il prezzo del
 * preliminare parte dal prezzo d'acquisto, il costo del denaro dal tasso dei parametri in vigore.
 */
export function attivaCessione(valori: ValoriModulo, tassoDenaroAnnuo: number | null): ValoriModulo {
  const cessione = { ...valori.cessione, attiva: true };
  if (vuoto(cessione.prezzoPreliminare)) cessione.prezzoPreliminare = valori.prezzoAcquisto;
  if (cessione.denaroTipo === "nessuno" && tassoDenaroAnnuo !== null) {
    cessione.denaroTipo = "tasso";
    cessione.denaroTasso = testoPercento(tassoDenaroAnnuo);
  }
  return { ...valori, cessione };
}

// ── Dal calcolo salvato al modulo (nuova versione) ──────────────────────────────────────────────

function testoDa(valore: unknown): string {
  return typeof valore === "string" ? valore : "";
}

function voceDa(valore: unknown): ValoriVoce {
  if (eValorePerScenario(valore)) {
    const [peggiore, target, migliore] = SCENARI.map((scenario) => numeroValido(valore[scenario]));
    // Tre valori uguali si scrivono una volta sola.
    if (peggiore === target && target === migliore) return { ...VOCE_VUOTA, tutti: testoNumero(target) };
    return { diverse: true, tutti: "", peggiore: testoNumero(peggiore), target: testoNumero(target), migliore: testoNumero(migliore) };
  }
  return { ...VOCE_VUOTA, tutti: testoNumero(valore) };
}

function regimeDa(valore: unknown): RegimeAcquisto {
  return REGIMI_ACQUISTO.find((regime) => regime === valore) ?? "privato_seconda_casa";
}

function canaleDa(valore: unknown): Canale {
  return CANALI.find((canale) => canale === valore) ?? "mercato_libero";
}

function cessioneDa(valore: unknown): ValoriCessione {
  if (!eOggetto(valore)) return { ...CESSIONE_VUOTA };
  const agenzia = oggetto(valore.agenziaPreliminare);
  const provvigione = oggetto(valore.provvigioneCessione);
  const denaro = oggetto(valore.costoDenaro);
  const modo = (voce: Record<string, unknown>): ModoImporto => (voce.tipo === "percentuale" ? "percentuale" : "importo");
  const valoreDi = (voce: Record<string, unknown>): string =>
    voce.tipo === "percentuale" ? testoPercento(voce.valore) : testoNumero(voce.valore);
  return {
    attiva: true,
    prezzoPreliminare: testoNumero(valore.prezzoPreliminare),
    caparra: testoNumero(valore.caparra),
    notaioRegistrazione: testoNumero(valore.notaioRegistrazione),
    utileMinimo: testoNumero(valore.utileMinimo),
    agenziaTipo: modo(agenzia),
    agenziaValore: valoreDi(agenzia),
    lavori: testoNumero(valore.lavori),
    valoreCessione: testoNumero(valore.valoreCessione),
    provvigioneTipo: modo(provvigione),
    provvigioneValore: valoreDi(provvigione),
    denaroTipo: denaro.tipo === "tasso" ? "tasso" : denaro.tipo === "importo" ? "importo" : "nessuno",
    denaroTasso: denaro.tipo === "tasso" ? testoPercento(denaro.tassoAnnuo) : "",
    denaroMesi: denaro.tipo === "tasso" ? testoNumero(denaro.mesi) : "",
    denaroEsposizione: denaro.tipo === "tasso" ? testoNumero(denaro.esposizione) : "",
    denaroImporto: denaro.tipo === "importo" ? testoNumero(denaro.valore) : "",
  };
}

/**
 * Il modulo di una nuova versione, dai dati di un calcolo salvato (InputCalcoloRoi più, se c'è, la
 * cessione del preliminare). I dati arrivano da un JSON: tutto quello che non ha la forma giusta
 * diventa un campo vuoto, mai un'eccezione.
 */
export function valoriDaDatiSalvati(dati: unknown, base: { beneId: string; tipo: TipoRoi; titolo: string | null }): ValoriModulo {
  const d = oggetto(dati);
  const superfici = oggetto(d.superfici);
  const altriCosti = oggetto(d.altriCosti);
  const sovrascritture = oggetto(d.sovrascritture);
  const durata = d.durataMesi;
  const unitaFinali = (Array.isArray(d.unitaFinali) ? (d.unitaFinali as unknown[]) : []).slice(0, MASSIMO_RIGHE).map((voce) => {
    const unita = oggetto(voce);
    return { nome: testoDa(unita.nome), mq: testoNumero(unita.mq), prezzo: testoNumero(unita.prezzo) };
  });
  const unitaIniziali = (Array.isArray(d.unitaIniziali) ? (d.unitaIniziali as unknown[]) : []).slice(0, MASSIMO_RIGHE).map((voce) => {
    const unita = oggetto(voce);
    return { nome: testoDa(unita.nome), mq: testoNumero(unita.mq) };
  });
  return {
    beneId: base.beneId,
    tipo: base.tipo,
    titolo: base.titolo ?? "",
    immobile: testoDa(d.immobile),
    link: testoDa(d.link),
    regime: regimeDa(d.regime),
    canale: canaleDa(d.canale),
    vendutoDaPrivatoSenzaAgenzia: d.vendutoDaPrivatoSenzaAgenzia === true,
    renditaCatastale: testoNumero(d.renditaCatastale),
    superfici: perOgni(SUPERFICI, (superficie) => testoNumero(superfici[superficie])),
    unitaIniziali: unitaIniziali.length > 0 ? unitaIniziali : [rigaUnitaIniziale(1)],
    unitaFinali: unitaFinali.length > 0 ? unitaFinali : [rigaUnitaFinale(1)],
    prezzoAcquisto: testoNumero(d.prezzoAcquisto),
    durataMesi: eValorePerScenario(durata)
      ? { peggiore: testoNumero(durata.peggiore), target: testoNumero(durata.target), migliore: testoNumero(durata.migliore) }
      : { peggiore: testoNumero(durata), target: testoNumero(durata), migliore: testoNumero(durata) },
    voci: perOgni(VOCI_SEMPLICI, (voce) => voceDa(d[voce])),
    altriCosti: perOgni(VOCI_ALTRI_COSTI, (voce) => voceDa(altriCosti[voce])),
    sovrascritture: perOgni(VOCI_SOVRASCRIVIBILI, (voce) => voceDa(sovrascritture[voce])),
    cessione: cessioneDa(d.cessione),
  };
}

// ── Dal modulo ai numeri (lettura tollerante, per l'anteprima nel browser) ───────────────────────

export interface Lettura {
  dati: DatiModulo;
  /** I campi scritti ma non validi (testo, negativi): nell'anteprima valgono vuoti. */
  nonValidi: string[];
}

/**
 * Legge i valori del modulo come farà lo schema del server, ma senza fermarsi agli errori: un
 * campo scritto male vale vuoto e finisce in `nonValidi`. Serve all'anteprima mentre si scrive;
 * al salvataggio decide lo schema (schema.ts), con i messaggi per campo.
 */
export function datiDaValori(valori: ValoriModulo): Lettura {
  const nonValidi: string[] = [];
  // Come lo schema del server: niente negativi, al centesimo (le percentuali a quattro decimali).
  const numero = (nome: string, testo: string, decimali = 2): number | undefined => {
    if (vuoto(testo)) return undefined;
    const letto = leggiNumero(testo);
    if (letto === null || letto < 0) {
      nonValidi.push(nome);
      return undefined;
    }
    return arrotondaA(letto, decimali);
  };
  const voce = (gruppo: GruppoVoci, chiave: string, v: ValoriVoce): VoceLetta =>
    v.diverse
      ? {
          diverse: true,
          peggiore: numero(nomeCampo(gruppo, chiave, "peggiore"), v.peggiore),
          target: numero(nomeCampo(gruppo, chiave, "target"), v.target),
          migliore: numero(nomeCampo(gruppo, chiave, "migliore"), v.migliore),
        }
      : { diverse: false, tutti: numero(nomeCampo(gruppo, chiave, "tutti"), v.tutti) };
  const c = valori.cessione;
  const cessione: DatiCessione = c.attiva
    ? {
        attiva: true,
        prezzoPreliminare: numero("cessione.prezzoPreliminare", c.prezzoPreliminare),
        caparra: numero("cessione.caparra", c.caparra),
        notaioRegistrazione: numero("cessione.notaioRegistrazione", c.notaioRegistrazione),
        utileMinimo: numero("cessione.utileMinimo", c.utileMinimo),
        agenziaTipo: c.agenziaTipo,
        agenziaValore: numero("cessione.agenziaValore", c.agenziaValore, 4),
        lavori: numero("cessione.lavori", c.lavori),
        valoreCessione: numero("cessione.valoreCessione", c.valoreCessione),
        provvigioneTipo: c.provvigioneTipo,
        provvigioneValore: numero("cessione.provvigioneValore", c.provvigioneValore, 4),
        denaroTipo: c.denaroTipo,
        ...(c.denaroTipo === "tasso"
          ? {
              denaroTasso: numero("cessione.denaroTasso", c.denaroTasso, 4),
              denaroMesi: numero("cessione.denaroMesi", c.denaroMesi),
              denaroEsposizione: numero("cessione.denaroEsposizione", c.denaroEsposizione),
            }
          : {}),
        ...(c.denaroTipo === "importo" ? { denaroImporto: numero("cessione.denaroImporto", c.denaroImporto) } : {}),
      }
    : { attiva: false, agenziaTipo: c.agenziaTipo, provvigioneTipo: c.provvigioneTipo, denaroTipo: c.denaroTipo };

  const dati: DatiModulo = {
    beneId: valori.beneId,
    tipo: valori.tipo,
    titolo: vuoto(valori.titolo) ? undefined : valori.titolo.trim(),
    immobile: vuoto(valori.immobile) ? undefined : valori.immobile.trim(),
    link: vuoto(valori.link) ? undefined : valori.link.trim(),
    regime: valori.regime,
    canale: valori.canale,
    vendutoDaPrivatoSenzaAgenzia: valori.vendutoDaPrivatoSenzaAgenzia,
    renditaCatastale: numero("renditaCatastale", valori.renditaCatastale),
    superfici: perOgni(SUPERFICI, (superficie) => numero(nomeCampo("superfici", superficie), valori.superfici[superficie])),
    unitaIniziali: valori.unitaIniziali.map((riga, indice) => ({
      nome: vuoto(riga.nome) ? undefined : riga.nome.trim(),
      mq: numero(nomeCampo("unitaIniziali", indice, "mq"), riga.mq),
    })),
    unitaFinali: valori.unitaFinali.map((riga, indice) => ({
      nome: vuoto(riga.nome) ? undefined : riga.nome.trim(),
      mq: numero(nomeCampo("unitaFinali", indice, "mq"), riga.mq),
      prezzo: numero(nomeCampo("unitaFinali", indice, "prezzo"), riga.prezzo),
    })),
    prezzoAcquisto: numero("prezzoAcquisto", valori.prezzoAcquisto),
    durataMesi: perOgni(SCENARI, (scenario) => numero(nomeCampo("durataMesi", scenario), valori.durataMesi[scenario])),
    voci: perOgni(VOCI_SEMPLICI, (chiave) => voce("voci", chiave, valori.voci[chiave])),
    altriCosti: perOgni(VOCI_ALTRI_COSTI, (chiave) => voce("altriCosti", chiave, valori.altriCosti[chiave])),
    sovrascritture: perOgni(VOCI_SOVRASCRIVIBILI, (chiave) => voce("sovrascritture", chiave, valori.sovrascritture[chiave])),
    cessione,
  };
  return { dati, nonValidi };
}

// ── Dai numeri al motore dei conti ──────────────────────────────────────────────────────────────

export interface Conversione {
  input: InputCalcoloRoi;
  cessione: InputCessionePreliminare | null;
  /** Per ogni unità finale del calcolo, la riga del modulo da cui viene (le righe vuote si saltano). */
  righeUnitaFinali: number[];
}

function valoreVoce(voce: VoceLetta): ValoreScenari<Importo> {
  if (!voce.diverse) return voce.tutti ?? null;
  return { peggiore: voce.peggiore ?? null, target: voce.target ?? null, migliore: voce.migliore ?? null };
}

function voceCompilata(voce: VoceLetta): boolean {
  return voce.diverse ? SCENARI.some((scenario) => voce[scenario] !== undefined) : voce.tutti !== undefined;
}

function importoOPercentuale(modo: ModoImporto, valore: number | undefined): ImportoOPercentuale | null {
  if (valore === undefined) return null;
  return modo === "percentuale" ? { tipo: "percentuale", valore: frazione(valore) } : { tipo: "importo", valore };
}

function costoDenaro(cessione: DatiCessione): CostoDenaroCessione | null {
  if (cessione.denaroTipo === "importo") {
    return cessione.denaroImporto === undefined ? null : { tipo: "importo", valore: cessione.denaroImporto };
  }
  if (cessione.denaroTipo === "tasso") {
    // Senza tasso o senza mesi il costo non si sa: resta «non compilato», il motore lo dice.
    if (cessione.denaroTasso === undefined || cessione.denaroMesi === undefined) return null;
    return {
      tipo: "tasso",
      tassoAnnuo: frazione(cessione.denaroTasso),
      mesi: cessione.denaroMesi,
      esposizione: cessione.denaroEsposizione ?? null,
    };
  }
  return null;
}

/**
 * I dati del motore dei conti dai numeri del modulo. Le righe vuote delle unità si saltano; una
 * voce vuota resta null (mancante); le voci scritte a mano ci sono solo se compilate.
 */
export function inputDaDati(dati: DatiModulo): Conversione {
  const righeUnitaFinali: number[] = [];
  const unitaFinali: UnitaFinale[] = [];
  dati.unitaFinali.forEach((riga, indice) => {
    if (riga.nome === undefined && riga.mq === undefined && riga.prezzo === undefined) return;
    righeUnitaFinali.push(indice);
    unitaFinali.push({ nome: riga.nome ?? `Unità ${unitaFinali.length + 1}`, mq: riga.mq ?? null, prezzo: riga.prezzo ?? null });
  });
  const unitaIniziali: UnitaIniziale[] = dati.unitaIniziali
    .filter((riga) => riga.nome !== undefined || riga.mq !== undefined)
    .map((riga, indice) => ({ nome: riga.nome ?? `Unità ${indice + 1}`, mq: riga.mq ?? null }));

  const input: InputCalcoloRoi = {
    immobile: dati.immobile ?? null,
    link: dati.link ?? null,
    unitaIniziali,
    unitaFinali,
    superfici: perOgni(SUPERFICI, (superficie) => dati.superfici[superficie] ?? null),
    regime: dati.regime,
    renditaCatastale: dati.renditaCatastale ?? null,
    canale: dati.canale,
    vendutoDaPrivatoSenzaAgenzia: dati.vendutoDaPrivatoSenzaAgenzia,
    prezzoAcquisto: dati.prezzoAcquisto ?? null,
    durataMesi: perOgni(SCENARI, (scenario) => dati.durataMesi[scenario] ?? null),
    notaioOneriAsta: valoreVoce(dati.voci.notaioOneriAsta),
    opere: valoreVoce(dati.voci.opere),
    imprevisti: valoreVoce(dati.voci.imprevisti),
    tecnicoPratiche: valoreVoce(dati.voci.tecnicoPratiche),
    altriCosti: perOgni(VOCI_ALTRI_COSTI, (voce) => valoreVoce(dati.altriCosti[voce])),
  };
  const manuali = VOCI_SOVRASCRIVIBILI.filter((voce) => voceCompilata(dati.sovrascritture[voce]));
  if (manuali.length > 0) {
    input.sovrascritture = Object.fromEntries(manuali.map((voce) => [voce, valoreVoce(dati.sovrascritture[voce])])) as Partial<
      Record<VoceSovrascrivibile, ValoreScenari<Importo>>
    >;
  }

  const c = dati.cessione;
  const cessione: InputCessionePreliminare | null = c.attiva
    ? {
        prezzoPreliminare: c.prezzoPreliminare ?? null,
        caparra: c.caparra ?? null,
        notaioRegistrazione: c.notaioRegistrazione ?? null,
        utileMinimo: c.utileMinimo ?? null,
        agenziaPreliminare: importoOPercentuale(c.agenziaTipo, c.agenziaValore),
        lavori: c.lavori ?? null,
        valoreCessione: c.valoreCessione ?? null,
        provvigioneCessione: importoOPercentuale(c.provvigioneTipo, c.provvigioneValore),
        costoDenaro: costoDenaro(c),
      }
    : null;
  return { input, cessione, righeUnitaFinali };
}

// ── Nomi dei campi per il riepilogo degli errori ────────────────────────────────────────────────

const NOMI_CAMPI_SEMPLICI: Record<string, string> = {
  beneId: "Immobile",
  tipo: "Tipo di calcolo",
  titolo: "Titolo",
  immobile: "Immobile",
  link: "Link dell'annuncio o della procedura",
  regime: "Regime d'acquisto",
  canale: "Canale",
  renditaCatastale: "Rendita catastale",
  prezzoAcquisto: "Prezzo d'acquisto",
};

const NOMI_CESSIONE: Record<string, string> = {
  prezzoPreliminare: "Prezzo del preliminare",
  caparra: "Caparra",
  notaioRegistrazione: "Notaio e registrazione",
  utileMinimo: "Utile minimo",
  agenziaValore: "Agenzia al preliminare",
  lavori: "Lavori",
  valoreCessione: "Valore della cessione",
  provvigioneValore: "Provvigione sulla cessione",
  denaroTasso: "Tasso del costo del denaro",
  denaroMesi: "Mesi del costo del denaro",
  denaroEsposizione: "Capitale esposto",
  denaroImporto: "Costo del denaro",
};

function nomeScenario(parte: string | undefined): string {
  if (parte === "peggiore" || parte === "target" || parte === "migliore") return `, scenario ${parte}`;
  return "";
}

/** Come si legge il nome di un campo nel riepilogo degli errori: «Opere, scenario peggiore». */
export function etichettaCampo(nome: string): string {
  const [primo = "", secondo, terzo] = nome.split(".");
  const semplice = Object.hasOwn(NOMI_CAMPI_SEMPLICI, primo) ? NOMI_CAMPI_SEMPLICI[primo] : undefined;
  if (semplice && secondo === undefined) return semplice;
  if (primo === "superfici" && secondo && Object.hasOwn(NOMI_SUPERFICI, secondo)) return NOMI_SUPERFICI[secondo as Superficie];
  if (primo === "durataMesi") return `Durata in mesi${nomeScenario(secondo)}`;
  if ((primo === "unitaIniziali" || primo === "unitaFinali") && secondo !== undefined) {
    const numero = Number(secondo) + 1;
    const cosa = terzo === "prezzo" ? "prezzo atteso" : terzo === "mq" ? "mq" : "nome";
    return `${primo === "unitaFinali" ? "Unità finale" : "Unità iniziale"} ${numero}, ${cosa}`;
  }
  if (primo === "unitaIniziali" || primo === "unitaFinali") return primo === "unitaFinali" ? "Unità finali" : "Unità iniziali";
  if (primo === "voci" && secondo && Object.hasOwn(NOMI_VOCI_SPESA, secondo)) {
    return `${NOMI_VOCI_SPESA[secondo as VoceSemplice]}${nomeScenario(terzo)}`;
  }
  if (primo === "altriCosti" && secondo && Object.hasOwn(NOMI_ALTRI_COSTI, secondo)) {
    return `${NOMI_ALTRI_COSTI[secondo as VoceAltriCosti]}${nomeScenario(terzo)}`;
  }
  if (primo === "sovrascritture" && secondo && Object.hasOwn(NOMI_VOCI_SPESA, secondo)) {
    return `${NOMI_VOCI_SPESA[secondo as VoceSovrascrivibile]} scritta a mano${nomeScenario(terzo)}`;
  }
  if (primo === "cessione" && secondo) {
    const parte = (Object.hasOwn(NOMI_CESSIONE, secondo) ? NOMI_CESSIONE[secondo] : undefined) ?? secondo;
    return `Cessione: ${parte.toLowerCase()}`;
  }
  return nome;
}
