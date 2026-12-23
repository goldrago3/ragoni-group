// Il modulo del Calcolo ROI: i valori come li scrive una persona (testo all'italiana), la loro
// lettura in numeri e la conversione nei dati del motore dei conti (@/conti).
// La forma segue il foglio «Calcolo ROI definitivo»: due colonne, TARGET e BEST, per prezzo
// d'acquisto, durata e voci di spesa; il dettaglio degli altri costi uguale nei due scenari; i
// parametri che il calcolo può cambiare per sé; le celle gialle della cessione del preliminare.
// Funzioni pure, senza Zod (lo schema del server è in schema.ts): le usa il modulo nel browser per
// il ricalcolo mentre si scrive e l'azione sul server per il salvataggio, così le regole sono le stesse.
// Un campo vuoto resta «mancante» (null nel motore), mai zero. Il BEST lasciato vuoto vale come il
// TARGET (D-067): nel foglio la colonna BEST parte uguale alla colonna TARGET.
import {
  CANALI,
  NOMI_ALTRI_COSTI,
  NOMI_VOCI_SPESA,
  numeroValido,
  REGIMI_ACQUISTO,
  SCENARI_ROI,
  VOCI_ALTRI_COSTI,
  type Canale,
  type InputCalcoloRoi,
  type InputCessionePreliminare,
  type ParametriDelCalcolo,
  type PerScenarioRoi,
  type RegimeAcquisto,
  type ScenarioRoi,
  type UnitaFinale,
  type UnitaIniziale,
  type ValoreScenariRoi,
  type VoceAltriCosti,
} from "@/conti";
import { formatoNumero, leggiNumero } from "@/lib/formato";

// ── Costanti ────────────────────────────────────────────────────────────────────────────────────

/** Le voci di spesa che si scrivono a mano per scenario (le altre le calcola il motore). */
export const VOCI_SEMPLICI = ["notaioOneriAsta", "opere", "imprevisti", "tecnicoPratiche"] as const;
export type VoceSemplice = (typeof VOCI_SEMPLICI)[number];

export const TIPI_ROI = ["preventivo", "definitivo"] as const;
export type TipoRoi = (typeof TIPI_ROI)[number];

export const SUPERFICI = ["commerciali", "netti", "balconi", "lordi", "giardino"] as const;
export type Superficie = (typeof SUPERFICI)[number];

export const NOMI_SUPERFICI: Record<Superficie, string> = {
  commerciali: "Mq commerciali",
  netti: "Mq netti",
  balconi: "Mq di balconi",
  lordi: "Mq lordi",
  giardino: "Mq di giardino",
};

/** I due scenari come si leggono nelle schermate: le parole del foglio, senza maiuscole. */
export const NOMI_SCENARI: Record<ScenarioRoi, string> = { target: "Target", migliore: "Best" };

/** Al massimo tante unità per elenco: bastano per qualsiasi frazionamento. */
export const MASSIMO_RIGHE = 50;

/** I parametri che un calcolo può cambiare per sé, nell'ordine del foglio (celle PARAMETRI). */
export const PARAMETRI_MODULO = [
  "provvigioneAcquisto",
  "provvigioneVendita",
  "tassoDenaroAnnuo",
  "accontoOperePercentuale",
  "accontoOpereEuro",
  "roiOffertaMax",
  "roiPrezzoLimite",
  "impostaUtile",
  "sogliaLavoriEuroMq",
] as const satisfies readonly (keyof ParametriDelCalcolo)[];
export type ParametroModulo = (typeof PARAMETRI_MODULO)[number];

/** Come si scrive un parametro: in punti percentuali («3,66»), in euro o in euro al mq. */
export type UnitaParametro = "percento" | "euro" | "euroMq";

export const UNITA_PARAMETRI: Record<ParametroModulo, UnitaParametro> = {
  provvigioneAcquisto: "percento",
  provvigioneVendita: "percento",
  tassoDenaroAnnuo: "percento",
  accontoOperePercentuale: "percento",
  accontoOpereEuro: "euro",
  roiOffertaMax: "percento",
  roiPrezzoLimite: "percento",
  impostaUtile: "percento",
  sogliaLavoriEuroMq: "euroMq",
};

export const NOMI_PARAMETRI: Record<ParametroModulo, string> = {
  provvigioneAcquisto: "Provvigione d'acquisto, IVA inclusa",
  provvigioneVendita: "Provvigione di vendita, IVA inclusa",
  tassoDenaroAnnuo: "Costo del denaro all'anno",
  accontoOperePercentuale: "Acconto opere, in percentuale",
  accontoOpereEuro: "Acconto opere, in euro",
  roiOffertaMax: "Soglia ROI dell'offerta max",
  roiPrezzoLimite: "Soglia ROI del prezzo limite",
  impostaUtile: "Imposta sull'utile",
  sogliaLavoriEuroMq: "Soglia dei lavori al mq",
};

/** Fin dove può arrivare una percentuale scritta nel modulo: le due soglie del ROI oltre il 100%. */
export const MASSIMO_PUNTI: Record<ParametroModulo, number> = {
  provvigioneAcquisto: 100,
  provvigioneVendita: 100,
  tassoDenaroAnnuo: 100,
  accontoOperePercentuale: 100,
  accontoOpereEuro: 100,
  roiOffertaMax: 1000,
  roiPrezzoLimite: 1000,
  impostaUtile: 100,
  sogliaLavoriEuroMq: 100,
};

// ── Valori del modulo (testo) ───────────────────────────────────────────────────────────────────

/** Una cella per scenario: TARGET e BEST. Il BEST vuoto vale come il TARGET. */
export interface CoppiaScenari {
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
  /** Il prezzo di chiusura realistico: è il TARGET. */
  prezzo: string;
  /** Il BEST scritto a mano; vuoto = lo calcola il motore dal prezzo. */
  prezzoMigliore: string;
}

/** Le celle gialle del foglio «CESSIONE DEL PRELIMINARE». */
export interface ValoriCessione {
  /** Prezzo d'acquisto scritto nel preliminare; vuoto = quello dell'acquisto. */
  prezzo: CoppiaScenari;
  caparra: string;
  notaioRegistrazione: string;
  utileMinimo: string;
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
  renditaCatastale: string;
  superfici: Record<Superficie, string>;
  unitaIniziali: RigaUnitaIniziale[];
  unitaFinali: RigaUnitaFinale[];
  prezzoAcquisto: CoppiaScenari;
  durataMesi: CoppiaScenari;
  voci: Record<VoceSemplice, CoppiaScenari>;
  /** Il dettaglio degli altri costi: un valore per voce, uguale nei due scenari. */
  altriCosti: Record<VoceAltriCosti, string>;
  /** Le percentuali in punti («3,66»), gli importi in euro. Vuoto = vale il predefinito in vigore. */
  parametri: Record<ParametroModulo, string>;
  cessione: ValoriCessione;
}

// ── Dati letti (numeri) ─────────────────────────────────────────────────────────────────────────
// La forma che esce dallo schema del server (schema.ts) e dalla lettura tollerante del browser
// (datiDaValori): numeri già letti, undefined dove il campo è vuoto. Le percentuali dei parametri
// sono già frazioni (0,0366), come le vuole il motore.

export interface CoppiaLetta {
  target?: number;
  migliore?: number;
}

export interface DatiCessione {
  prezzo: CoppiaLetta;
  caparra?: number;
  notaioRegistrazione?: number;
  utileMinimo?: number;
}

export interface DatiModulo {
  beneId: string;
  tipo: TipoRoi;
  titolo?: string;
  immobile?: string;
  link?: string;
  regime: RegimeAcquisto;
  canale: Canale;
  renditaCatastale?: number;
  superfici: Partial<Record<Superficie, number>>;
  unitaIniziali: { nome?: string; mq?: number }[];
  unitaFinali: { nome?: string; mq?: number; prezzo?: number; prezzoMigliore?: number }[];
  prezzoAcquisto: CoppiaLetta;
  durataMesi: CoppiaLetta;
  voci: Record<VoceSemplice, CoppiaLetta>;
  altriCosti: Partial<Record<VoceAltriCosti, number>>;
  parametri: Partial<Record<ParametroModulo, number>>;
  cessione: DatiCessione;
}

// ── Aiuti ───────────────────────────────────────────────────────────────────────────────────────

/** Un oggetto per ogni chiave, nell'ordine dell'elenco. */
export function perOgni<K extends string, T>(chiavi: readonly K[], crea: (chiave: K) => T): Record<K, T> {
  return Object.fromEntries(chiavi.map((chiave) => [chiave, crea(chiave)])) as Record<K, T>;
}

/**
 * Il nome di un campo nel modulo: il percorso dei dati con i punti («voci.opere.target»). È anche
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

/** Una frazione (0,0366) come punti percentuali da scrivere nel campo («3,66»). */
export function testoPercento(valore: unknown): string {
  const numero = numeroValido(valore);
  return numero === null ? "" : testoNumero(numero * 100, 4);
}

/** Il valore di un parametro come si scrive nel suo campo: punti percentuali oppure euro. */
export function testoParametro(parametro: ParametroModulo, valore: unknown): string {
  return UNITA_PARAMETRI[parametro] === "percento" ? testoPercento(valore) : testoNumero(valore);
}

/**
 * Rimette in ordine un numero appena scritto («150000» → «150.000»). Un testo che non è un numero
 * resta com'è: lo corregge chi scrive, e intanto il conto lo segnala.
 */
export function ordinaNumero(testo: string, decimali = 2): string {
  if (testo.trim() === "") return "";
  const numero = leggiNumero(testo);
  return numero === null ? testo : testoNumero(numero, decimali);
}

function vuoto(testo: string | undefined): boolean {
  return testo === undefined || testo.trim() === "";
}

// ── Leggere e scrivere un campo dal suo nome ────────────────────────────────────────────────────
// Il nome di un campo è il percorso del suo valore («voci.opere.target», «unitaFinali.2.prezzo»):
// la schermata legge e scrive ogni cella con queste due funzioni, così nome del campo, stato del
// modulo e schema del server non possono andare ciascuno per conto suo.

/** Il testo di un campo dal suo nome; vuoto se il percorso non porta a un testo. */
export function testoCampo(valori: ValoriModulo, nome: string): string {
  let nodo: unknown = valori;
  for (const parte of nome.split(".")) {
    if (Array.isArray(nodo)) nodo = nodo[Number(parte)];
    else if (eOggetto(nodo) && Object.hasOwn(nodo, parte)) nodo = nodo[parte];
    else return "";
  }
  return typeof nodo === "string" ? nodo : "";
}

/**
 * I valori del modulo con un campo cambiato, senza toccare gli oggetti di prima. Cambia solo un
 * testo che c'è già: un nome che non porta a un testo lascia tutto com'è.
 */
export function conCampo(valori: ValoriModulo, nome: string, testo: string): ValoriModulo {
  const scrivi = (nodo: unknown, parti: readonly string[]): unknown => {
    const [parte, ...resto] = parti;
    if (parte === undefined) return typeof nodo === "string" ? testo : nodo;
    if (Array.isArray(nodo)) {
      const indice = Number(parte);
      return nodo.map((voce: unknown, i) => (i === indice ? scrivi(voce, resto) : voce));
    }
    if (eOggetto(nodo) && Object.hasOwn(nodo, parte)) return { ...nodo, [parte]: scrivi(nodo[parte], resto) };
    return nodo;
  };
  return scrivi(valori, nome.split(".")) as ValoriModulo;
}

// ── Valori vuoti e iniziali ─────────────────────────────────────────────────────────────────────

export const COPPIA_VUOTA: CoppiaScenari = { target: "", migliore: "" };

export function rigaUnitaFinale(numero: number): RigaUnitaFinale {
  return { nome: `Unità ${numero}`, mq: "", prezzo: "", prezzoMigliore: "" };
}

export function rigaUnitaIniziale(numero: number): RigaUnitaIniziale {
  return { nome: `Unità ${numero}`, mq: "" };
}

export const CESSIONE_VUOTA: ValoriCessione = {
  prezzo: { ...COPPIA_VUOTA },
  caparra: "",
  notaioRegistrazione: "",
  utileMinimo: "",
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
    prezzoAcquisto: { ...COPPIA_VUOTA },
    durataMesi: { ...COPPIA_VUOTA },
    voci: perOgni(VOCI_SEMPLICI, () => ({ ...COPPIA_VUOTA })),
    altriCosti: perOgni(VOCI_ALTRI_COSTI, () => ""),
    parametri: perOgni(PARAMETRI_MODULO, () => ""),
    cessione: { ...CESSIONE_VUOTA, prezzo: { ...COPPIA_VUOTA } },
  };
}

// ── Dal calcolo salvato al modulo (nuova versione) ──────────────────────────────────────────────

function testoDa(valore: unknown): string {
  return typeof valore === "string" ? valore : "";
}

/**
 * Una coppia TARGET e BEST dai dati salvati: un numero solo vale nei due scenari, un oggetto ne ha
 * uno per scenario (anche quello dei calcoli vecchi a tre scenari: il peggiore non serve più). Il
 * BEST uguale al TARGET si lascia vuoto, così chi cambia il TARGET cambia anche lui.
 */
function coppiaDa(valore: unknown): CoppiaScenari {
  if (!eOggetto(valore)) return { target: testoNumero(valore), migliore: "" };
  const target = numeroValido(valore.target);
  const migliore = numeroValido(valore.migliore);
  return { target: testoNumero(target), migliore: migliore === null || migliore === target ? "" : testoNumero(migliore) };
}

/** Un valore unico dai dati salvati: nei calcoli vecchi poteva essere per scenario, allora vale il target. */
function unicoDa(valore: unknown): string {
  return testoNumero(eOggetto(valore) ? valore.target : valore);
}

function regimeDa(valore: unknown): RegimeAcquisto {
  return REGIMI_ACQUISTO.find((regime) => regime === valore) ?? "privato_seconda_casa";
}

function canaleDa(valore: unknown): Canale {
  return CANALI.find((canale) => canale === valore) ?? "mercato_libero";
}

function cessioneDa(valore: unknown): ValoriCessione {
  if (!eOggetto(valore)) return { ...CESSIONE_VUOTA, prezzo: { ...COPPIA_VUOTA } };
  // Nei calcoli salvati prima dei due fogli il prezzo si chiamava «prezzoPreliminare».
  const prezzo = valore.prezzoAcquisto ?? valore.prezzoPreliminare;
  return {
    prezzo: coppiaDa(prezzo),
    caparra: testoNumero(valore.caparra),
    notaioRegistrazione: testoNumero(valore.notaioRegistrazione),
    utileMinimo: testoNumero(valore.utileMinimo),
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
  const parametri = oggetto(d.parametri);
  const unitaFinali = (Array.isArray(d.unitaFinali) ? (d.unitaFinali as unknown[]) : []).slice(0, MASSIMO_RIGHE).map((voce) => {
    const unita = oggetto(voce);
    return {
      nome: testoDa(unita.nome),
      mq: testoNumero(unita.mq),
      prezzo: testoNumero(unita.prezzo),
      prezzoMigliore: testoNumero(unita.prezzoMigliore),
    };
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
    renditaCatastale: testoNumero(d.renditaCatastale),
    superfici: perOgni(SUPERFICI, (superficie) => testoNumero(superfici[superficie])),
    unitaIniziali: unitaIniziali.length > 0 ? unitaIniziali : [rigaUnitaIniziale(1)],
    unitaFinali: unitaFinali.length > 0 ? unitaFinali : [rigaUnitaFinale(1)],
    prezzoAcquisto: coppiaDa(d.prezzoAcquisto),
    durataMesi: coppiaDa(d.durataMesi),
    voci: perOgni(VOCI_SEMPLICI, (voce) => coppiaDa(d[voce])),
    altriCosti: perOgni(VOCI_ALTRI_COSTI, (voce) => unicoDa(altriCosti[voce])),
    parametri: perOgni(PARAMETRI_MODULO, (parametro) => testoParametro(parametro, parametri[parametro])),
    cessione: cessioneDa(d.cessione),
  };
}

// ── Dal modulo ai numeri (lettura tollerante, per il ricalcolo nel browser) ──────────────────────

export interface Lettura {
  dati: DatiModulo;
  /** I campi scritti ma non validi (testo, negativi): nel ricalcolo valgono vuoti. */
  nonValidi: string[];
}

/**
 * Legge i valori del modulo come farà lo schema del server, ma senza fermarsi agli errori: un
 * campo scritto male vale vuoto e finisce in `nonValidi`. Serve al ricalcolo mentre si scrive;
 * al salvataggio decide lo schema (schema.ts), con i messaggi per campo.
 */
export function datiDaValori(valori: ValoriModulo): Lettura {
  const nonValidi: string[] = [];
  // Come lo schema del server: niente negativi, al centesimo.
  const numero = (nome: string, testo: string, decimali = 2): number | undefined => {
    if (vuoto(testo)) return undefined;
    const letto = leggiNumero(testo);
    if (letto === null || letto < 0) {
      nonValidi.push(nome);
      return undefined;
    }
    return arrotondaA(letto, decimali);
  };
  const coppia = (nome: string, c: CoppiaScenari): CoppiaLetta => ({
    target: numero(nomeCampo(nome, "target"), c.target),
    migliore: numero(nomeCampo(nome, "migliore"), c.migliore),
  });
  const parametro = (chiave: ParametroModulo): number | undefined => {
    const nome = nomeCampo("parametri", chiave);
    const testo = valori.parametri[chiave];
    if (UNITA_PARAMETRI[chiave] !== "percento") return numero(nome, testo);
    if (vuoto(testo)) return undefined;
    const punti = leggiNumero(testo);
    if (punti === null || punti < 0 || punti > MASSIMO_PUNTI[chiave]) {
      nonValidi.push(nome);
      return undefined;
    }
    return frazione(punti);
  };

  const dati: DatiModulo = {
    beneId: valori.beneId,
    tipo: valori.tipo,
    titolo: vuoto(valori.titolo) ? undefined : valori.titolo.trim(),
    immobile: vuoto(valori.immobile) ? undefined : valori.immobile.trim(),
    link: vuoto(valori.link) ? undefined : valori.link.trim(),
    regime: valori.regime,
    canale: valori.canale,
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
      prezzoMigliore: numero(nomeCampo("unitaFinali", indice, "prezzoMigliore"), riga.prezzoMigliore),
    })),
    prezzoAcquisto: coppia("prezzoAcquisto", valori.prezzoAcquisto),
    durataMesi: coppia("durataMesi", valori.durataMesi),
    voci: perOgni(VOCI_SEMPLICI, (chiave) => coppia(nomeCampo("voci", chiave), valori.voci[chiave])),
    altriCosti: perOgni(VOCI_ALTRI_COSTI, (chiave) => numero(nomeCampo("altriCosti", chiave), valori.altriCosti[chiave])),
    parametri: perOgni(PARAMETRI_MODULO, parametro),
    cessione: {
      prezzo: coppia("cessione.prezzo", valori.cessione.prezzo),
      caparra: numero("cessione.caparra", valori.cessione.caparra),
      notaioRegistrazione: numero("cessione.notaioRegistrazione", valori.cessione.notaioRegistrazione),
      utileMinimo: numero("cessione.utileMinimo", valori.cessione.utileMinimo),
    },
  };
  return { dati, nonValidi };
}

// ── Dai numeri al motore dei conti ──────────────────────────────────────────────────────────────

export interface Conversione {
  input: InputCalcoloRoi;
  /** Null se nessuna cella della cessione è scritta: il calcolo è solo d'acquisto. */
  cessione: InputCessionePreliminare | null;
  /** Per ogni unità finale del calcolo, la riga del modulo da cui viene (le righe vuote si saltano). */
  righeUnitaFinali: number[];
}

/**
 * Il valore dei due scenari per il motore. Il BEST vuoto vale come il TARGET: allora basta un
 * numero solo, e il motore lo usa in tutti e due gli scenari.
 */
export function valoreCoppia(coppia: CoppiaLetta): ValoreScenariRoi<number | null> {
  const target = coppia.target ?? null;
  if (coppia.migliore === undefined || coppia.migliore === target) return target;
  return { target, migliore: coppia.migliore };
}

/** I due valori che il motore userà davvero: serve alle schermate per dire che cosa vale nel BEST vuoto. */
export function valoriCoppia(coppia: CoppiaLetta): PerScenarioRoi<number | null> {
  const target = coppia.target ?? null;
  return { target, migliore: coppia.migliore ?? target };
}

function cessioneScritta(cessione: DatiCessione): boolean {
  return (
    cessione.prezzo.target !== undefined ||
    cessione.prezzo.migliore !== undefined ||
    cessione.caparra !== undefined ||
    cessione.notaioRegistrazione !== undefined ||
    cessione.utileMinimo !== undefined
  );
}

/**
 * I dati del motore dei conti dai numeri del modulo. Le righe vuote delle unità si saltano; una
 * voce vuota resta null (mancante); dei parametri passano solo quelli scritti, gli altri restano
 * i predefiniti in vigore.
 */
export function inputDaDati(dati: DatiModulo): Conversione {
  const righeUnitaFinali: number[] = [];
  const unitaFinali: UnitaFinale[] = [];
  dati.unitaFinali.forEach((riga, indice) => {
    if (riga.nome === undefined && riga.mq === undefined && riga.prezzo === undefined && riga.prezzoMigliore === undefined) return;
    righeUnitaFinali.push(indice);
    unitaFinali.push({
      nome: riga.nome ?? `Unità ${unitaFinali.length + 1}`,
      mq: riga.mq ?? null,
      prezzo: riga.prezzo ?? null,
      prezzoMigliore: riga.prezzoMigliore ?? null,
    });
  });
  const unitaIniziali: UnitaIniziale[] = dati.unitaIniziali
    .filter((riga) => riga.nome !== undefined || riga.mq !== undefined)
    .map((riga, indice) => ({ nome: riga.nome ?? `Unità ${indice + 1}`, mq: riga.mq ?? null }));

  const scritti = PARAMETRI_MODULO.filter((parametro) => dati.parametri[parametro] !== undefined);
  const parametri: ParametriDelCalcolo | null =
    scritti.length > 0 ? (Object.fromEntries(scritti.map((parametro) => [parametro, dati.parametri[parametro]])) as ParametriDelCalcolo) : null;

  const input: InputCalcoloRoi = {
    immobile: dati.immobile ?? null,
    link: dati.link ?? null,
    unitaIniziali,
    unitaFinali,
    superfici: perOgni(SUPERFICI, (superficie) => dati.superfici[superficie] ?? null),
    regime: dati.regime,
    renditaCatastale: dati.renditaCatastale ?? null,
    canale: dati.canale,
    prezzoAcquisto: valoreCoppia(dati.prezzoAcquisto),
    durataMesi: valoreCoppia(dati.durataMesi),
    notaioOneriAsta: valoreCoppia(dati.voci.notaioOneriAsta),
    opere: valoreCoppia(dati.voci.opere),
    imprevisti: valoreCoppia(dati.voci.imprevisti),
    tecnicoPratiche: valoreCoppia(dati.voci.tecnicoPratiche),
    altriCosti: perOgni(VOCI_ALTRI_COSTI, (voce) => dati.altriCosti[voce] ?? null),
    parametri,
  };

  const c = dati.cessione;
  const cessione: InputCessionePreliminare | null = cessioneScritta(c)
    ? {
        // Vuoto = il prezzo dell'acquisto: lo mette il motore, scenario per scenario.
        prezzoAcquisto: c.prezzo.target === undefined && c.prezzo.migliore === undefined ? null : valoreCoppia(c.prezzo),
        caparra: c.caparra ?? null,
        notaioRegistrazione: c.notaioRegistrazione ?? null,
        utileMinimo: c.utileMinimo ?? null,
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
};

const NOMI_CESSIONE: Record<string, string> = {
  prezzo: "prezzo d'acquisto nel preliminare",
  caparra: "caparra",
  notaioRegistrazione: "notaio e registrazione",
  utileMinimo: "utile minimo",
};

const NOMI_PARTI_UNITA: Record<string, string> = {
  nome: "nome",
  mq: "mq",
  prezzo: "prezzo target",
  prezzoMigliore: "prezzo best",
};

function nomeScenario(parte: string | undefined): string {
  return SCENARI_ROI.some((scenario) => scenario === parte) ? `, ${NOMI_SCENARI[parte as ScenarioRoi].toLowerCase()}` : "";
}

/** Come si legge il nome di un campo nel riepilogo degli errori: «Opere / ristrutturazione, best». */
export function etichettaCampo(nome: string): string {
  const [primo = "", secondo, terzo] = nome.split(".");
  const semplice = Object.hasOwn(NOMI_CAMPI_SEMPLICI, primo) ? NOMI_CAMPI_SEMPLICI[primo] : undefined;
  if (semplice && secondo === undefined) return semplice;
  if (primo === "superfici" && secondo && Object.hasOwn(NOMI_SUPERFICI, secondo)) return NOMI_SUPERFICI[secondo as Superficie];
  if (primo === "prezzoAcquisto") return `Prezzo d'acquisto${nomeScenario(secondo)}`;
  if (primo === "durataMesi") return `Durata in mesi${nomeScenario(secondo)}`;
  if ((primo === "unitaIniziali" || primo === "unitaFinali") && secondo !== undefined) {
    const numero = Number(secondo) + 1;
    const cosa = (terzo !== undefined && Object.hasOwn(NOMI_PARTI_UNITA, terzo) ? NOMI_PARTI_UNITA[terzo] : undefined) ?? "nome";
    return `${primo === "unitaFinali" ? "Unità finale" : "Unità iniziale"} ${numero}, ${cosa}`;
  }
  if (primo === "unitaIniziali" || primo === "unitaFinali") return primo === "unitaFinali" ? "Unità finali" : "Unità iniziali";
  if (primo === "voci" && secondo && Object.hasOwn(NOMI_VOCI_SPESA, secondo)) {
    return `${NOMI_VOCI_SPESA[secondo as VoceSemplice]}${nomeScenario(terzo)}`;
  }
  if (primo === "altriCosti" && secondo && Object.hasOwn(NOMI_ALTRI_COSTI, secondo)) return NOMI_ALTRI_COSTI[secondo as VoceAltriCosti];
  if (primo === "parametri" && secondo && Object.hasOwn(NOMI_PARAMETRI, secondo)) return NOMI_PARAMETRI[secondo as ParametroModulo];
  if (primo === "cessione" && secondo) {
    const parte = (Object.hasOwn(NOMI_CESSIONE, secondo) ? NOMI_CESSIONE[secondo] : undefined) ?? secondo;
    return `Cessione: ${parte}${nomeScenario(terzo)}`;
  }
  return nome;
}
