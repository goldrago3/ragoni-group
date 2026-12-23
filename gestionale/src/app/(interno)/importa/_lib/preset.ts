// L'importazione da Google Sheets ed Excel: dai fogli di oggi alle tabelle del gestionale.
// Qui le regole pure, senza database: quali colonne riconosce ogni preset, dove sta la riga delle
// intestazioni, come si legge ogni cella («250.000 €», «16/12/2026», «Da vedere»,
// «Cagliari - Via delle Prove 25 (Marina)»). Il server (src/server/moduli/importa.ts) scrive solo le
// righe che passano da qui, con le stesse regole di «Nuovo annuncio» e dello strumento MCP.
//
// I preset nascono dalle intestazioni vere del foglio Mercato_Libero_Scouting (schede Pipeline e
// Archivio, dicembre 2026). Una colonna in più nel foglio si ignora e si elenca; una colonna
// che manca lascia vuoto il campo. Nessuna cella si inventa: un valore che non si capisce si
// scarta con un avviso, e la riga entra lo stesso se ha almeno il comune.
import type { Tipologia } from "@/app/(interno)/immobili/valori";
import {
  CATEGORIE,
  MOTIVI,
  NOMI_CATEGORIE,
  NOMI_MOTIVI,
  NOMI_OCCUPAZIONI,
  NOMI_STATI,
  NOMI_STRUTTURE,
  OCCUPAZIONI,
  STATI_VIVI,
  STRUTTURE,
  type Categoria,
  type Motivo,
  type Occupazione,
  type StatoVivo,
  type Struttura,
} from "@/app/(interno)/mercato/valori";
import { NOMI_CATEGORIE as NOMI_CATEGORIE_RUBRICA, type Categoria as CategoriaContatto, type TipoContatto } from "@/app/(interno)/rubrica/valori";
import { NOMI_VOCI, TIPI_MOVIMENTO, type TipoMovimento, type Voce } from "@/app/(interno)/cassa/valori";
import { leggiNumero } from "@/lib/formato";
import { normalizzaLink } from "@/lib/link";

// ---------------------------------------------------------------------------------------------
// Preset

export const PRESET = ["pipeline", "archivio", "lotti", "censimento", "rubrica", "movimenti", "prezziario", "esiti"] as const;
export type Preset = (typeof PRESET)[number];

export const CAMPI = [
  "immobile",
  "comune",
  "link",
  "agenzia",
  "mq",
  "prezzo",
  "semaforo",
  "perche",
  "struttura",
  "stato",
  "motivo",
  "prossimaMossa",
  "quando",
  "noteMie",
  "noteAi",
  "occupazione",
  "categoria",
  "data",
  "arrivatoA",
  "procedura",
  "delegato",
  "esperimento",
  "offertaMinima",
  "prezzoBase",
  "termineOfferte",
  "dataAsta",
  "visitaEntro",
  "visita",
  "nota",
  "tipologiaTesto",
  "vistoIl",
  "nome",
  "azienda",
  "attivita",
  "ruolo",
  "zona",
  "telefono",
  "email",
  "conosciuto",
  "voto",
  "statoRapporto",
  "ultimoContatto",
  "noteContatto",
  "salvadanaio",
  "tipoMovimento",
  "verso",
  "voce",
  "descrizione",
  "importo",
  "documento",
  "noteMovimento",
  "lavorazione",
  "categoriaLavoro",
  "unita",
  "prezzoUnitario",
  "impresa",
  "cantiere",
  "prezzoRegionale",
  "nostroMax",
  "noi",
  "esitoAsta",
  "aggiudicazione",
] as const;
export type Campo = (typeof CAMPI)[number];

export const NOMI_CAMPI: Record<Campo, string> = {
  immobile: "Immobile",
  comune: "Comune",
  link: "Link annuncio",
  agenzia: "Agenzia o contatto",
  mq: "Superficie",
  prezzo: "Prezzo richiesto",
  semaforo: "Semaforo",
  perche: "Perché",
  struttura: "Struttura",
  stato: "Stato",
  motivo: "Motivo dell'archiviazione",
  prossimaMossa: "Prossima mossa",
  quando: "Quando",
  noteMie: "Note mie",
  noteAi: "Note AI",
  occupazione: "Occupazione",
  categoria: "Categoria",
  data: "Data dell'archiviazione",
  arrivatoA: "Arrivato a",
  procedura: "Procedura",
  delegato: "Delegato e custode",
  esperimento: "Esperimento",
  offertaMinima: "Offerta minima",
  prezzoBase: "Prezzo base",
  termineOfferte: "Termine per le offerte",
  dataAsta: "Data dell'asta",
  visitaEntro: "Visita entro",
  visita: "Visita",
  nota: "Nota",
  tipologiaTesto: "Tipologia",
  vistoIl: "Visto il",
  nome: "Nome",
  azienda: "Agenzia, impresa o studio",
  attivita: "Che cosa fa",
  ruolo: "Ruolo",
  zona: "Zona",
  telefono: "Telefono",
  email: "Email",
  conosciuto: "Come l'ho conosciuto",
  voto: "Voto",
  statoRapporto: "Stato",
  ultimoContatto: "Ultimo contatto",
  noteContatto: "Note",
  salvadanaio: "Salvadanaio",
  tipoMovimento: "Tipo di movimento",
  verso: "Verso salvadanaio",
  voce: "Voce",
  descrizione: "Descrizione",
  importo: "Importo",
  documento: "Documento",
  noteMovimento: "Note",
  lavorazione: "Lavorazione",
  categoriaLavoro: "Categoria",
  unita: "Unità di misura",
  prezzoUnitario: "Prezzo",
  impresa: "Impresa",
  cantiere: "Cantiere",
  prezzoRegionale: "Prezzario Sardegna",
  nostroMax: "Nostro max",
  noi: "Che cosa abbiamo fatto",
  esitoAsta: "Esito",
  aggiudicazione: "Aggiudicata a",
};

/** Le intestazioni che ogni campo riconosce, già normalizzate (normalizzaIntestazione). */
const ALIAS: Record<Campo, readonly string[]> = {
  immobile: ["immobile", "indirizzo", "annuncio"],
  comune: ["comune", "citta"],
  link: ["linkannuncio", "link", "url"],
  agenzia: ["agenzia", "contatto", "referente", "agente"],
  mq: ["mq", "superficie", "metriquadri", "mqcommerciali"],
  prezzo: ["prezzorichiesto", "prezzo", "richiesto"],
  semaforo: ["semaforo"],
  perche: ["perche"],
  struttura: ["struttura"],
  stato: ["stato"],
  motivo: ["motivo", "motivosearchivi", "motivoarchiviazione"],
  prossimaMossa: ["prossimamossa"],
  quando: ["quando"],
  noteMie: ["notemie"],
  noteAi: ["noteai", "noteclaude"],
  occupazione: ["occupazione"],
  categoria: ["categoria"],
  data: ["data", "archiviatoil", "dataarchiviazione"],
  arrivatoA: ["arrivatoa"],
  procedura: ["procedura", "rge"],
  delegato: ["contatto", "delegato", "custode"],
  esperimento: ["esp", "esperimento"],
  offertaMinima: ["offertaminima", "minima"],
  prezzoBase: ["prezzobase", "base", "basedasta"],
  termineOfferte: ["termineofferte", "termine"],
  dataAsta: ["dataasta", "asta"],
  visitaEntro: ["visitaentro"],
  visita: ["visita"],
  nota: ["nota", "note"],
  tipologiaTesto: ["tipologia", "tipo"],
  vistoIl: ["vistoil", "visto"],
  nome: ["nome", "nomeecognome", "ragionesociale"],
  azienda: ["agenzia", "impresa", "ditta", "studio", "societa", "azienda"],
  attivita: ["cosatratta", "lavorichefa", "specialita", "capitaleecondizioni", "capitale"],
  ruolo: ["ruolo"],
  zona: ["zona", "citta", "comune"],
  telefono: ["telefono", "cellulare", "tel"],
  email: ["email", "mail"],
  conosciuto: ["comelhoconosciuto", "conosciuto"],
  voto: ["voto", "voto15"],
  statoRapporto: ["stato"],
  ultimoContatto: ["ultimocontatto"],
  noteContatto: ["note", "nota"],
  salvadanaio: ["salvadanaio"],
  tipoMovimento: ["tipo", "tipomovimento"],
  verso: ["verso", "versosalvadanaio", "versosalvadanaiosolospostamenti"],
  voce: ["voce", "vocesolospeseeincassi"],
  descrizione: ["descrizione", "causale"],
  importo: ["importo"],
  documento: ["documento"],
  noteMovimento: ["note", "nota"],
  lavorazione: ["lavorazione", "voce"],
  categoriaLavoro: ["categoria"],
  unita: ["um", "unitadimisura", "unita"],
  prezzoUnitario: ["prezzo", "prezzounitario"],
  impresa: ["impresa", "ditta"],
  cantiere: ["cantiere"],
  prezzoRegionale: ["prezzariosardegna", "prezzariosardegna2024", "prezzarioregionale"],
  nostroMax: ["nostromax"],
  noi: ["noi", "cosaabbiamofatto"],
  esitoAsta: ["esito"],
  aggiudicazione: ["aggiudicataa", "aggiudicazione", "prezzodiaggiudicazione"],
};

export interface DefinizionePreset {
  nome: string;
  descrizione: string;
  /** La scheda del file Excel da leggere, se c'è; se no la prima. */
  scheda: string;
  campi: readonly Campo[];
}

export const PRESET_IMPORT: Record<Preset, DefinizionePreset> = {
  pipeline: {
    nome: "Pipeline del mercato libero",
    descrizione: "La scheda Pipeline del foglio Mercato_Libero_Scouting: ogni riga diventa un immobile in Pipeline.",
    scheda: "Pipeline",
    campi: ["immobile", "comune", "link", "agenzia", "mq", "prezzo", "semaforo", "perche", "struttura", "stato", "prossimaMossa", "quando", "noteMie", "noteAi", "occupazione", "categoria"],
  },
  archivio: {
    nome: "Archivio del mercato libero",
    descrizione: "La scheda Archivio dello stesso foglio: ogni riga entra già archiviata, con motivo, data e fin dove eravamo arrivati.",
    scheda: "Archivio",
    campi: ["data", "immobile", "comune", "link", "agenzia", "mq", "prezzo", "semaforo", "perche", "motivo", "arrivatoA", "noteMie", "noteAi", "categoria"],
  },
  lotti: {
    nome: "Lotti vivi delle aste",
    descrizione: "La scheda «Aste sardegna» del foglio Aste Giudiziarie Scouting: ogni riga diventa un lotto promosso, quelle in Watchlist vanno in Watchlist.",
    scheda: "Aste sardegna",
    campi: ["immobile", "comune", "link", "procedura", "delegato", "mq", "occupazione", "esperimento", "offertaMinima", "prezzoBase", "semaforo", "perche", "termineOfferte", "dataAsta", "visitaEntro", "visita", "stato", "prossimaMossa", "quando", "nota", "noteMie"],
  },
  censimento: {
    nome: "Censimento delle aste",
    descrizione: "La scheda Censimento dello stesso foglio: ogni lotto entra con il suo stato (Nuovo, Promosso, Watchlist); i chiusi e gli scartati restano nel foglio.",
    scheda: "Censimento",
    campi: ["immobile", "comune", "link", "procedura", "tipologiaTesto", "mq", "esperimento", "offertaMinima", "prezzoBase", "dataAsta", "termineOfferte", "semaforo", "perche", "stato", "vistoIl", "nota", "noteMie"],
  },
  rubrica: {
    nome: "Rubrica contatti",
    descrizione:
      "Il foglio Rubrica contatti: con il file Excel si leggono tutte le schede (Investitori, Agenti, Imprese, Impiantisti, Tecnici, Professionisti), con le righe incollate la scheda che incolli. Chi c'è già in rubrica non si crea due volte: prende la categoria nuova.",
    scheda: "Investitori",
    campi: ["nome", "azienda", "attivita", "ruolo", "zona", "telefono", "email", "conosciuto", "voto", "statoRapporto", "ultimoContatto", "noteContatto"],
  },
  esiti: {
    nome: "Archivio esiti delle aste",
    descrizione:
      "La scheda Archivio del foglio Aste Giudiziarie Scouting: ogni riga diventa un lotto chiuso con il suo esito (deserta, aggiudicata, rinviata) e il nostro max, per le statistiche; quelle senza esito entrano come scartate.",
    scheda: "Archivio",
    campi: ["immobile", "comune", "link", "procedura", "tipologiaTesto", "mq", "esperimento", "dataAsta", "prezzoBase", "offertaMinima", "nostroMax", "noi", "esitoAsta", "aggiudicazione", "nota"],
  },
  prezziario: {
    nome: "Prezziario",
    descrizione:
      "La scheda Prezziario della Rubrica contatti: ogni riga diventa un prezzo dell'impresa, che deve esserci già in rubrica (importa prima la Rubrica). Lo stesso prezzo (lavorazione, unità, prezzo, impresa e data) non entra due volte.",
    scheda: "Prezziario",
    campi: ["lavorazione", "categoriaLavoro", "unita", "prezzoUnitario", "impresa", "cantiere", "data", "prezzoRegionale", "noteMovimento"],
  },
  movimenti: {
  nome: "Movimenti di cassa",
  descrizione:
    "La scheda MOVIMENTI del foglio «Impresa immobiliare - Cassa e amministrazione»: ogni riga diventa un movimento nel salvadanaio con lo stesso nome (che deve esserci già in Cassa). Un movimento già registrato (stessa data, salvadanaio, tipo, importo e descrizione) non entra due volte.",
  scheda: "MOVIMENTI",
  campi: ["data", "salvadanaio", "tipoMovimento", "verso", "voce", "descrizione", "importo", "documento", "noteMovimento"],
},
};


/** Le schede della Rubrica contatti, nell'ordine del foglio: lo Storico e il Prezziario no. */
export const SCHEDE_RUBRICA = ["Investitori", "Agenti immobiliari", "Imprese", "Impiantisti", "Tecnici", "Professionisti"] as const;

/** Quante righe si importano al massimo in un colpo: l'Archivio di oggi ne ha circa 410. */
export const RIGHE_MASSIME = 1000;
/** Quante righe sopra i dati si guardano per trovare le intestazioni (il foglio ne ha 3 di titolo). */
const RIGHE_DI_TESTA = 15;

// ---------------------------------------------------------------------------------------------
// Intestazioni

/** Minuscolo, senza accenti, solo lettere e cifre: «Motivo (se archivi)» → «motivosearchivi». */
export function normalizzaIntestazione(testo: string): string {
  return testo
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "");
}

export type Mappatura = Partial<Record<Campo, number>>;

export interface Intestazione {
  /** L'indice della riga delle intestazioni (da 0), o -1 se non si trova. */
  indice: number;
  mappatura: Mappatura;
  /** Le colonne del foglio che il preset non usa, con il loro nome. */
  ignorate: string[];
}

function campoDi(intestazione: string, campi: readonly Campo[]): Campo | null {
  const chiave = normalizzaIntestazione(intestazione);
  if (!chiave) return null;
  for (const c of campi) if (ALIAS[c].includes(chiave)) return c;
  // «Motivo (se archivi)» e simili: comincia con un alias lungo almeno 5 lettere.
  for (const c of campi) if (ALIAS[c].some((a) => a.length >= 5 && chiave.startsWith(a))) return c;
  return null;
}

/** La mappatura di una riga candidata: ogni campo alla prima colonna che lo riconosce. */
export function mappaRiga(riga: readonly string[], preset: Preset): Intestazione & { riconosciute: number } {
  const campi = PRESET_IMPORT[preset].campi;
  const mappatura: Mappatura = {};
  const ignorate: string[] = [];
  riga.forEach((cella, i) => {
    const campo = campoDi(cella, campi);
    if (campo && mappatura[campo] === undefined) mappatura[campo] = i;
    else if (cella.trim()) ignorate.push(cella.trim());
  });
  return { indice: -1, mappatura, ignorate, riconosciute: Object.keys(mappatura).length };
}

function eIntestazione(m: { mappatura: Mappatura; riconosciute: number }, preset: Preset): boolean {
  if (m.riconosciute < 3) return false;
  if (preset === "rubrica") return m.mappatura.nome !== undefined;
  if (preset === "movimenti") return m.mappatura.salvadanaio !== undefined && m.mappatura.importo !== undefined;
  if (preset === "prezziario") return m.mappatura.lavorazione !== undefined && m.mappatura.prezzoUnitario !== undefined;
  return m.mappatura.immobile !== undefined || m.mappatura.comune !== undefined;
}

/**
 * La riga delle intestazioni: la prima, tra le prime 15, che riconosce almeno tre colonne e una
 * tra Immobile e Comune. Il titolo e le istruzioni in cima al foglio si saltano così.
 */
export function trovaIntestazione(righe: readonly (readonly string[])[], preset: Preset): Intestazione {
  for (let i = 0; i < Math.min(righe.length, RIGHE_DI_TESTA); i++) {
    const m = mappaRiga(righe[i] ?? [], preset);
    if (eIntestazione(m, preset)) {
      return { indice: i, mappatura: m.mappatura, ignorate: m.ignorate };
    }
  }
  return { indice: -1, mappatura: {}, ignorate: [] };
}

// ---------------------------------------------------------------------------------------------
// Celle

/** Dal nome leggibile al valore del database, senza badare a maiuscole, accenti e spazi. */
function daNome<T extends string>(valori: readonly T[], nomi: Record<T, string>, testo: string): T | null {
  const chiave = normalizzaIntestazione(testo);
  if (!chiave) return null;
  for (const v of valori) if (normalizzaIntestazione(nomi[v]) === chiave || normalizzaIntestazione(v) === chiave) return v;
  return null;
}

export const leggiStato = (t: string): StatoVivo | null => daNome(STATI_VIVI, NOMI_STATI, t);
export const leggiStruttura = (t: string): Struttura | null => daNome(STRUTTURE, NOMI_STRUTTURE, t);
export const leggiOccupazione = (t: string): Occupazione | null => daNome(OCCUPAZIONI, NOMI_OCCUPAZIONI, t);
export function leggiCategoria(t: string): Categoria | null {
  const v = daNome(CATEGORIE, NOMI_CATEGORIE, t);
  if (v) return v;
  const chiave = normalizzaIntestazione(t);
  if (chiave === "frazionamento") return "fraz";
  if (chiave === "cambiodiuso" || chiave === "cambiodestinazione" || chiave === "cambiodestinazioneduso") return "cambio_uso";
  return null;
}
export function leggiMotivo(t: string): Motivo | null {
  const v = daNome(MOTIVI, NOMI_MOTIVI, t);
  if (v) return v;
  // «Prezzo / numeri» scritto «Prezzo» o «Numeri»; «Venduto / ritirato» scritto «Venduto».
  const chiave = normalizzaIntestazione(t);
  return MOTIVI.find((m) => NOMI_MOTIVI[m].split("/").some((p) => normalizzaIntestazione(p) === chiave && chiave.length >= 4)) ?? null;
}

/** «16/12/2026», «16/12/26», «2026-12-16» → «2026-12-16»; null se non è una data vera. */
export function leggiData(testo: string): string | null {
  const t = testo.trim();
  // Il numero di serie di Excel e di Google Sheets (giorni dal 30/12/1899), come arriva da un CSV.
  if (/^\d{5}$/.test(t) && Number(t) > 36_000 && Number(t) < 75_000) {
    return new Date(Date.UTC(1899, 11, 30) + Number(t) * 86_400_000).toISOString().slice(0, 10);
  }
  let anno: number, mese: number, giorno: number;
  let m = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(t);
  if (m) {
    anno = Number(m[1]);
    mese = Number(m[2]);
    giorno = Number(m[3]);
  } else {
    m = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2}|\d{4})$/.exec(t);
    if (!m) return null;
    giorno = Number(m[1]);
    mese = Number(m[2]);
    anno = m[3]!.length === 2 ? 2000 + Number(m[3]) : Number(m[3]);
  }
  const d = new Date(Date.UTC(anno, mese - 1, giorno));
  if (d.getUTCFullYear() !== anno || d.getUTCMonth() !== mese - 1 || d.getUTCDate() !== giorno) return null;
  if (anno < 2000 || anno > 2100) return null;
  return `${anno}-${String(mese).padStart(2, "0")}-${String(giorno).padStart(2, "0")}`;
}

/** Un civico: «25», «25/A», «12b», «25-27», «snc». */
const CIVICO = /^(\d{1,4}([/-]?[a-z]|[/-]\d{1,4})?|snc)$/i;
const DA_CHIEDERE = /\s*[-–,]?\s*(via\s+e\s+)?civico\s+da\s+chiedere\s*/i;
/** Le parentesi che descrivono invece di dare la zona: «(vicino Via delle Prove)», «(palazzina 5 unità)». */
const NON_ZONA = /\d|da chiedere|^(vicino|tra|davanti|affaccio|angolo|non|blocco|dietro|accanto|fronte)\b/i;

export interface Indirizzo {
  comune: string | null;
  via: string | null;
  civico: string | null;
  zona: string | null;
}

/**
 * «Cagliari - Via delle Prove 25 (Marina)» → comune Cagliari, via «Via delle Prove», civico 25, zona
 * Marina. «Assemini - Via dei Collaudi, ufficio 60 mq (centro) - civico da chiedere» → via «Via dei
 * Collaudi», zona centro: quello che segue la virgola descrive l'immobile e resta nella nota
 * dell'importazione. Una parentesi che descrive («vicino Via delle Prove», «palazzina 5 unità») non
 * è una zona; «angolo Via …» si toglie dalla via.
 */
export function leggiImmobile(testo: string): Indirizzo {
  let resto = testo.replace(/\s+/g, " ").trim();
  let comune: string | null = null;
  const trattino = resto.search(/\s[-–]\s/);
  if (trattino > 0) {
    comune = resto.slice(0, trattino).trim() || null;
    resto = resto.slice(trattino + 3).trim();
  }
  resto = resto.replace(DA_CHIEDERE, " ").trim();
  let zona: string | null = null;
  for (let parentesi = /\(([^()]*)\)/.exec(resto); parentesi; parentesi = /\(([^()]*)\)/.exec(resto)) {
    const dentro = parentesi[1]!.trim();
    if (!zona && dentro && dentro.length <= 40 && !NON_ZONA.test(dentro)) zona = dentro;
    resto = `${resto.slice(0, parentesi.index)} ${resto.slice(parentesi.index + parentesi[0].length)}`.replace(/\s+/g, " ").trim();
  }
  const virgola = resto.indexOf(",");
  if (virgola >= 0) resto = resto.slice(0, virgola).trim();
  const angolo = resto.search(/\s(angolo|ang\.)\s/i);
  if (angolo > 0) resto = resto.slice(0, angolo).trim();
  resto = resto.replace(/[-–\s]+$/, "").trim();
  let civico: string | null = null;
  const parole = resto.split(" ");
  const ultima = parole.at(-1) ?? "";
  if (parole.length > 1 && CIVICO.test(ultima)) {
    civico = ultima.toUpperCase();
    parole.pop();
  }
  const via = parole.join(" ").trim() || null;
  return { comune, via: via && via.length > 120 ? via.slice(0, 120) : via, civico, zona };
}

/** La tipologia quando l'immobile la dice in chiaro («negozio 80 mq», «ufficio 55 mq»). */
export function tipologiaDa(testo: string): Tipologia | undefined {
  const t = testo.toLowerCase();
  if (/\b(negozio|locale)\b/.test(t)) return "locale_commerciale";
  if (/\bufficio\b/.test(t)) return "ufficio";
  if (/\b(magazzino|deposito)\b/.test(t)) return "magazzino";
  if (/\b(terratetto|casa)\b/.test(t)) return "casa";
  if (/\bvilla\b/.test(t)) return "villa";
  if (/\b(palazzina|stabile)\b/.test(t)) return "edificio";
  return undefined;
}

// ---------------------------------------------------------------------------------------------
// Righe

/** Una riga pronta: i campi dell'annuncio come li vuole inserisciAnnuncio, più l'archivio. */
export interface RigaPronta {
  /** La riga del foglio (da 1), per dirla a chi importa. */
  numero: number;
  /** Come la riconosce una persona: il testo della colonna Immobile, o comune e via. */
  etichetta: string;
  annuncio: {
    link?: string;
    comune: string;
    via?: string;
    civico?: string;
    zona?: string;
    tipologia?: Tipologia;
    mq?: number;
    occupazione?: Occupazione;
    prezzoRichiesto?: number;
    struttura: Struttura;
    stato: StatoVivo;
    categoria?: Categoria;
    prossimaMossa?: string;
    quando?: string;
    fonte?: string;
    agenzia?: string;
  };
  noteMie?: string;
  /** La nota dell'importazione, che diventa una nota AI: riga d'origine, semaforo, perché, note AI. */
  nota: string;
  archivio?: { motivo: Motivo; data?: string };
  avvisi: string[];
}

export interface RigaScartata {
  numero: number;
  etichetta: string;
  errore: string;
}

export interface FoglioLetto {
  preset: Preset;
  intestazione: Intestazione;
  pronte: RigaPronta[];
  /** Solo con i preset «lotti» e «censimento». */
  lotti: RigaLotto[];
  /** Solo con il preset «rubrica». */
  contatti: RigaContatto[];
  /** Solo con il preset «movimenti». */
  movimenti: RigaMovimentoFoglio[];
  /** Solo con il preset «prezziario». */
  prezzi: RigaPrezzo[];
  scartate: RigaScartata[];
  /** Le righe vuote o di soli spazi: si saltano senza dirlo riga per riga. */
  vuote: number;
  /** Le righe oltre RIGHE_MASSIME, non lette. */
  oltre: number;
}

const MASSIMO_NOTA = 4000;
/** Nella colonna Agenzia, i valori che non sono un contatto: «Da capire», «Privato», «?». */
const SEGNAPOSTO = /^(da capire|da chiedere|privato|privati|proprietario|n\.?d\.?|-+|\?+|boh)$/i;
/** Nella colonna Link, un immobile che non è in pubblicità. */
const OFF_MARKET = /^off[\s-]?market$/i;
const MASSIMO_MOSSA = 300;

function taglia(testo: string, massimo: number): string {
  return testo.length > massimo ? `${testo.slice(0, massimo - 1)}…` : testo;
}

/** Ogni riga del foglio, letta con la mappatura del preset. */
export function leggiFoglio(righe: readonly (readonly string[])[], preset: Preset): FoglioLetto {
  const intestazione = trovaIntestazione(righe, preset);
  const vuoto: FoglioLetto = { preset, intestazione, pronte: [], lotti: [], contatti: [], movimenti: [], prezzi: [], scartate: [], vuote: 0, oltre: 0 };
  let inWatchlist = false;
  if (intestazione.indice < 0) return vuoto;
  if (preset === "rubrica") return leggiRubrica(righe, vuoto);
  const dati = righe.slice(intestazione.indice + 1);
  const lette = dati.slice(0, RIGHE_MASSIME);
  vuoto.oltre = Math.max(0, dati.length - RIGHE_MASSIME);
  lette.forEach((riga, i) => {
    const numero = intestazione.indice + 2 + i;
    const piene = riga.filter((c) => c.trim());
    // Le righe vuote e quelle di titolo (una cella sola, come il banner «WATCHLIST · …») si saltano;
    // sotto il banner della Watchlist i lotti vanno in Watchlist.
    if (piene.length <= 1 && !piene.some((c) => /^https?:\/\//i.test(c.trim()))) {
      if (/^\s*watchlist\b/i.test(piene[0] ?? "")) inWatchlist = true;
      vuoto.vuote += 1;
      return;
    }
    if (preset === "prezziario") {
      const esito = leggiRigaPrezzo(riga, numero, intestazione.mappatura);
      if ("errore" in esito) vuoto.scartate.push(esito);
      else vuoto.prezzi.push(esito);
      return;
    }
    if (preset === "movimenti") {
      const esito = leggiRigaMovimento(riga, numero, intestazione.mappatura);
      if (!esito) vuoto.vuote += 1;
      else if ("errore" in esito) vuoto.scartate.push(esito);
      else vuoto.movimenti.push(esito);
      return;
    }
    if (preset === "lotti" || preset === "censimento" || preset === "esiti") {
      const letta = leggiRigaLotto(riga, numero, intestazione.mappatura, inWatchlist, preset);
      const esito = preset === "esiti" && !("errore" in letta) ? conEsito(letta, riga, intestazione.mappatura) : letta;
      if ("errore" in esito) vuoto.scartate.push(esito);
      else vuoto.lotti.push(esito);
      return;
    }
    const esito = leggiRiga(riga, numero, preset, intestazione.mappatura);
    if ("errore" in esito) vuoto.scartate.push(esito);
    else vuoto.pronte.push(esito);
  });
  return vuoto;
}

export function leggiRiga(riga: readonly string[], numero: number, preset: Preset, mappatura: Mappatura): RigaPronta | RigaScartata {
  const cella = (c: Campo): string => {
    const i = mappatura[c];
    return i === undefined ? "" : (riga[i] ?? "").trim();
  };
  const avvisi: string[] = [];
  const immobile = cella("immobile");
  const indirizzo = leggiImmobile(immobile);
  const comune = cella("comune") || indirizzo.comune;
  const etichetta = immobile || [comune, indirizzo.via].filter(Boolean).join(" - ") || `Riga ${numero}`;
  if (!comune) return { numero, etichetta, errore: "Manca il comune: scrivilo nella colonna Comune o come «Comune - Via …» in Immobile." };
  if (comune.length > 80) return { numero, etichetta, errore: "Il comune è più lungo di 80 caratteri: controlla la colonna." };

  const annuncio: RigaPronta["annuncio"] = { comune, struttura: "da_decidere", stato: "da_chiamare" };
  if (indirizzo.via) annuncio.via = indirizzo.via;
  if (indirizzo.civico) annuncio.civico = indirizzo.civico;
  if (indirizzo.zona) annuncio.zona = indirizzo.zona;
  const tipologia = tipologiaDa(immobile);
  if (tipologia) annuncio.tipologia = tipologia;

  const link = cella("link");
  if (link && OFF_MARKET.test(link)) annuncio.fonte = "Off market";
  else if (link) {
    if (normalizzaLink(link)) annuncio.link = link;
    else avvisi.push(`Link non valido, non importato: «${taglia(link, 60)}».`);
  }
  const mq = cella("mq");
  if (mq) {
    const n = leggiNumero(mq);
    if (n !== null && n > 0 && n < 100_000) annuncio.mq = Math.round(n * 100) / 100;
    else avvisi.push(`Superficie non letta: «${taglia(mq, 30)}».`);
  }
  const prezzo = cella("prezzo");
  if (prezzo) {
    const n = leggiNumero(prezzo);
    if (n !== null && n > 0 && n < 1e10) annuncio.prezzoRichiesto = Math.round(n * 100) / 100;
    else avvisi.push(`Prezzo richiesto non letto: «${taglia(prezzo, 30)}».`);
  }
  const struttura = cella("struttura");
  if (struttura) {
    const v = leggiStruttura(struttura);
    if (v) annuncio.struttura = v;
    else avvisi.push(`Struttura «${taglia(struttura, 30)}» sconosciuta: messa «Da decidere».`);
  }
  // Nella Pipeline lo stato è la colonna Stato; nell'Archivio è «Arrivato a», cioè dove eravamo
  // quando si è archiviato (rimettendolo in Pipeline riparte da lì).
  const stato = preset === "archivio" ? cella("arrivatoA") : cella("stato");
  if (stato) {
    const v = leggiStato(stato);
    if (v) annuncio.stato = v;
    else if (normalizzaIntestazione(stato) === "archiviato" && preset === "pipeline") {
      return { numero, etichetta, errore: "Riga archiviata: va importata con il preset Archivio, dove ha il motivo." };
    } else avvisi.push(`Stato «${taglia(stato, 30)}» sconosciuto: messo «Da chiamare».`);
  }
  const occupazione = cella("occupazione");
  if (occupazione) {
    const v = leggiOccupazione(occupazione);
    if (v) annuncio.occupazione = v;
    else avvisi.push(`Occupazione «${taglia(occupazione, 30)}» sconosciuta: lasciata vuota.`);
  }
  const categoria = cella("categoria");
  if (categoria) {
    const v = leggiCategoria(categoria);
    if (v) annuncio.categoria = v;
    else avvisi.push(`Categoria «${taglia(categoria, 30)}» sconosciuta: lasciata vuota.`);
  }
  const mossa = cella("prossimaMossa");
  if (mossa) {
    if (mossa.length > MASSIMO_MOSSA) avvisi.push("Prossima mossa più lunga di 300 caratteri: tagliata (il testo intero è nella nota).");
    annuncio.prossimaMossa = taglia(mossa, MASSIMO_MOSSA);
  }
  const quando = cella("quando");
  if (quando) {
    const d = leggiData(quando);
    if (d) annuncio.quando = d;
    else avvisi.push(`«Quando» non è una data: «${taglia(quando, 30)}».`);
  }
  const agenzia = cella("agenzia");
  if (agenzia && SEGNAPOSTO.test(agenzia)) {
    if (/privat/i.test(agenzia)) avvisi.push("Contatto «Privato» senza nome: aggiungilo a mano dalla scheda.");
  } else if (agenzia) annuncio.agenzia = taglia(agenzia, 120);

  let archivio: RigaPronta["archivio"];
  if (preset === "archivio") {
    const motivoTesto = cella("motivo");
    let motivo = motivoTesto ? leggiMotivo(motivoTesto) : null;
    if (!motivo) {
      motivo = "altro";
      avvisi.push(motivoTesto ? `Motivo «${taglia(motivoTesto, 30)}» sconosciuto: messo «Altro».` : "Motivo mancante: messo «Altro».");
    }
    archivio = { motivo };
    const data = cella("data");
    if (data) {
      const d = leggiData(data);
      if (d) archivio.data = d;
      else avvisi.push(`Data dell'archiviazione non letta: «${taglia(data, 30)}». Vale la data di oggi.`);
    }
  }

  // La nota dell'importazione: dove era la riga, e ciò che il gestionale non ha come colonna.
  const parti = [`Importato dal foglio (${PRESET_IMPORT[preset].scheda}, riga ${numero}): ${etichetta}.`];
  const semaforo = cella("semaforo");
  const perche = cella("perche");
  if (semaforo || perche) parti.push([semaforo && `Semaforo: ${semaforo}.`, perche && `Perché: ${perche}`].filter(Boolean).join(" "));
  if (mossa.length > MASSIMO_MOSSA) parti.push(`Prossima mossa per intero: ${mossa}`);
  const noteAi = cella("noteAi");
  if (noteAi) parti.push(noteAi);
  const nota = taglia(parti.join("\n"), MASSIMO_NOTA);
  if (parti.join("\n").length > MASSIMO_NOTA) avvisi.push("Note AI più lunghe di 4.000 caratteri: tagliate.");

  const pronta: RigaPronta = { numero, etichetta, annuncio, nota, avvisi };
  const noteMie = cella("noteMie");
  if (noteMie) pronta.noteMie = noteMie;
  if (archivio) pronta.archivio = archivio;
  return pronta;
}

// ---------------------------------------------------------------------------------------------
// Lotti d'asta

export const STATI_LOTTO_IMPORT = ["da_studiare", "visita_da_chiedere", "visita_fissata", "visitato", "offerta_in_preparazione", "offerta_depositata", "rinviata"] as const;
export type StatoLottoImport = (typeof STATI_LOTTO_IMPORT)[number];

/** Gli stati del foglio delle aste («Da analizzare», «Prenotazione visita», …) e quelli del gestionale. */
const STATI_FOGLIO_ASTE: Record<string, StatoLottoImport> = {
  daanalizzare: "da_studiare",
  dastudiare: "da_studiare",
  inverifica: "da_studiare",
  watchlist: "da_studiare",
  prenotazionevisita: "visita_da_chiedere",
  visitadachiedere: "visita_da_chiedere",
  visitarichiesta: "visita_da_chiedere",
  visitafissata: "visita_fissata",
  visitato: "visitato",
  visitata: "visitato",
  offertainpreparazione: "offerta_in_preparazione",
  offertadepositata: "offerta_depositata",
  rinviata: "rinviata",
};

export interface Procedura {
  rge: string | null;
  numeroLotto: string | null;
  tribunale: string | null;
}

/**
 * «RGE 901/2023 · lotto unico» → 901/2023, lotto unico; «F 77/1995 (fallimento) · lotto 1» →
 * F 77/1995, lotto 1; «Ruolo 902/2019 (contenzioso civile, Trib. Sassari) · lotto 3» → anche il
 * tribunale. Senza «Trib.» il tribunale resta vuoto: non si indovina.
 */
export function leggiProcedura(testo: string): Procedura {
  const [primo = "", ...resto] = testo.split("·");
  const tribunale = /trib(?:unale)?\.?\s+(?:di\s+)?([A-ZÀ-Ü][\wÀ-ü' ]{1,60}?)\s*[),]/i.exec(`${primo})`)?.[1]?.trim() ?? null;
  const rgeTesto = primo.replace(/\([^)]*\)/g, " ").replace(/^\s*R\.?G\.?E\.?\s+/i, "").replace(/\s+/g, " ").trim();
  const lotto = /lotto\s+([\w/-]+)/i.exec(resto.join(" "))?.[1] ?? null;
  return { rge: rgeTesto ? rgeTesto.slice(0, 40) : null, numeroLotto: lotto ? lotto.slice(0, 20) : null, tribunale };
}

/** «14/12/26 13:00», «2027-01-12T12:00», «15/12/2026» → data e, se c'è, ora (HH:MM). */
export function leggiDataOra(testo: string): { data: string; ora: string | null } | null {
  const t = testo.trim().replace(/\s+(alle|ore|h)\s+/i, " ");
  const m = /^(.+?)[\sT]+(\d{1,2})[:.](\d{2})$/.exec(t);
  if (m) {
    const data = leggiData(m[1]!);
    const ore = Number(m[2]);
    const minuti = Number(m[3]);
    if (!data || ore > 23 || minuti > 59) return null;
    return { data, ora: `${String(ore).padStart(2, "0")}:${String(minuti).padStart(2, "0")}` };
  }
  const data = leggiData(t);
  return data ? { data, ora: null } : null;
}

export interface RigaLotto {
  numero: number;
  etichetta: string;
  lotto: {
    comune: string;
    /** Obbligatoria come in «Nuovo lotto»: serve al nome dell'immobile. */
    via: string;
    civico?: string;
    zona?: string;
    link?: string;
    mq?: number;
    occupazione?: Occupazione;
    tribunale?: string;
    rge?: string;
    numeroLotto?: string;
    esperimento: number;
    prezzoBase?: number;
    offertaMinima?: number;
    /** Data e ora a Roma, «AAAA-MM-GGTHH:MM», come i campi del modulo del lotto. */
    termineOfferte?: string;
    dataAsta?: string;
    visitaEntro?: string;
    visita?: string;
    censimento: "nuovo" | "promosso" | "watchlist";
    stato: StatoLottoImport;
    prossimaMossa?: string;
    quando?: string;
  };
  noteMie?: string;
  nota: string;
  avvisi: string[];
  /** Solo con il preset «esiti»: come si chiude il lotto e l'esito della sua ultima asta. */
  chiusura?: ChiusuraLotto;
}

function leggiOccupazioneAsta(testo: string): Occupazione | null {
  const v = leggiOccupazione(testo);
  if (v) return v;
  const t = normalizzaIntestazione(testo);
  if (t.startsWith("occupat")) return "occupato";
  if (t.startsWith("locat") || t.startsWith("affittat")) return "locato";
  if (t.startsWith("liber")) return "libero";
  if (t.startsWith("daverific") || t.startsWith("dachieder") || t.startsWith("noninidicat") || t.startsWith("nonindicat")) return "da_chiedere";
  return null;
}

export type EsitoAstaFoglio = "aggiudicato_noi" | "aggiudicato_altri" | "deserta" | "rinviata" | "sospesa";
export type CosaAbbiamoFatto = "niente" | "studiato" | "visitato" | "offerta" | "gara";

export interface ChiusuraLotto {
  censimento: "chiuso" | "scartato";
  stato: "aggiudicato" | "non_aggiudicato" | "abbandonato";
  motivoScarto?: string;
  esito?: {
    esito: EsitoAstaFoglio;
    dataAsta: string;
    esperimento: number;
    prezzoBase?: number;
    offertaMinima?: number;
    nostroMax?: number;
    cosaAbbiamoFatto: CosaAbbiamoFatto;
    prezzoAggiudicazione?: number;
    mq?: number;
  };
}

/** «Non partecipato», «Offerta depositata», «Gara (socio)», «Vinta»… */
export function leggiNoi(testo: string): { cosa: CosaAbbiamoFatto; vinta: boolean } {
  const t = testo.toLowerCase();
  const vinta = /\bvint|aggiudicat/.test(t) && !/non\s+aggiudicat/.test(t);
  if (vinta || /\bgara\b/.test(t)) return { cosa: "gara", vinta };
  if (/offert/.test(t)) return { cosa: "offerta", vinta: false };
  if (/visit|sopralluog/.test(t)) return { cosa: "visitato", vinta: false };
  if (/studi|analizz|analisi/.test(t)) return { cosa: "studiato", vinta: false };
  return { cosa: "niente", vinta: false };
}

const ESITI_FOGLIO: [string, EsitoAstaFoglio][] = [
  ["desert", "deserta"],
  ["rinviat", "rinviata"],
  ["sospes", "sospesa"],
];

/** Il preset «esiti»: alla riga del lotto si aggiungono la chiusura e l'esito dell'asta. */
function conEsito(r: RigaLotto, riga: readonly string[], mappatura: Mappatura): RigaLotto {
  const cella = (c: Campo): string => {
    const i = mappatura[c];
    return i === undefined ? "" : (riga[i] ?? "").trim();
  };
  const testoEsito = cella("esitoAsta");
  const chiave = normalizzaIntestazione(testoEsito);
  const noi = leggiNoi(cella("noi"));
  const nota = cella("nota");
  if (!chiave) {
    // Esito vuoto: un lotto archiviato da noi prima dell'asta.
    r.chiusura = { censimento: "scartato", stato: "abbandonato", ...(nota ? { motivoScarto: taglia(nota, 300) } : {}) };
    return r;
  }
  const aggiudicata = chiave.startsWith("aggiudicat");
  const esito: EsitoAstaFoglio | null = aggiudicata ? (noi.vinta ? "aggiudicato_noi" : "aggiudicato_altri") : (ESITI_FOGLIO.find(([inizio]) => chiave.startsWith(inizio))?.[1] ?? null);
  r.chiusura = { censimento: "chiuso", stato: esito === "aggiudicato_noi" ? "aggiudicato" : esito === "aggiudicato_altri" ? "non_aggiudicato" : "abbandonato" };
  const senzaEsito = (avviso: string) => {
    r.avvisi.push(avviso);
    r.nota = taglia(`${r.nota}\nEsito nel foglio: ${testoEsito}.`, MASSIMO_NOTA);
    return r;
  };
  if (!esito) return senzaEsito(`Esito «${taglia(testoEsito, 30)}»: il lotto entra chiuso, senza esito d'asta (resta nella nota).`);
  const dataAsta = r.lotto.dataAsta?.slice(0, 10);
  if (!dataAsta) return senzaEsito("Senza data dell'asta: il lotto entra chiuso, l'esito resta nella nota.");
  const prezzo = leggiNumero(cella("aggiudicazione"));
  if (aggiudicata && (prezzo === null || prezzo <= 0)) return senzaEsito("Aggiudicata senza prezzo: il lotto entra chiuso, l'esito è da completare a mano.");
  const max = leggiNumero(cella("nostroMax"));
  const e: NonNullable<ChiusuraLotto["esito"]> = { esito, dataAsta, esperimento: r.lotto.esperimento, cosaAbbiamoFatto: noi.cosa };
  if (r.lotto.prezzoBase !== undefined) e.prezzoBase = r.lotto.prezzoBase;
  if (r.lotto.offertaMinima !== undefined) e.offertaMinima = r.lotto.offertaMinima;
  if (max !== null && max >= 0) e.nostroMax = Math.round(max * 100) / 100;
  if (aggiudicata && prezzo !== null) e.prezzoAggiudicazione = Math.round(prezzo * 100) / 100;
  if (r.lotto.mq !== undefined) e.mq = r.lotto.mq;
  r.chiusura.esito = e;
  // Il lotto chiuso non ha più date in corsa: restano nell'esito.
  delete r.lotto.termineOfferte;
  delete r.lotto.dataAsta;
  return r;
}


/** Lo stato della scheda Censimento: il censimento del lotto. Chiusi e scartati non si importano. */
const CENSIMENTI_FOGLIO: Record<string, "nuovo" | "promosso" | "watchlist" | null> = {
  nuovo: "nuovo",
  promosso: "promosso",
  watchlist: "watchlist",
  scartato: null,
  chiuso: null,
};

export function leggiRigaLotto(
  riga: readonly string[],
  numero: number,
  mappatura: Mappatura,
  inWatchlist: boolean,
  preset: "lotti" | "censimento" | "esiti" = "lotti",
): RigaLotto | RigaScartata {
  const cella = (c: Campo): string => {
    const i = mappatura[c];
    return i === undefined ? "" : (riga[i] ?? "").trim();
  };
  const avvisi: string[] = [];
  // «Cagliari (Borgo) - Via dei Collaudi 54-58 · L1»: il «· L1» è il lotto, la parentesi del comune è la zona;
  // «Via delle Prove / ingresso carrabile Via dei Collaudi»: vale la prima via.
  const immobile = cella("immobile");
  const pulito = immobile.replace(/\s*·\s*L\s*\d+\s*$/i, "");
  const conComune = /^([^()\-–]+?)\s*\(([^()]+)\)\s*([-–]\s.*)$/.exec(pulito);
  const daLeggere = conComune ? `${conComune[1]} ${conComune[3]}` : pulito;
  const indirizzo = leggiImmobile(daLeggere.replace(/\s\/\s.*$/, ""));
  if (conComune && !indirizzo.zona && conComune[2]!.trim().length <= 40) indirizzo.zona = conComune[2]!.trim();
  const comune = cella("comune") || indirizzo.comune;
  const etichetta = immobile || `Riga ${numero}`;
  if (!comune) return { numero, etichetta, errore: "Manca il comune: scrivilo come «Comune - Via …» nella colonna Immobile." };

  const statoTesto = cella("stato");
  const watchlist = inWatchlist || normalizzaIntestazione(statoTesto) === "watchlist";
  if (!indirizzo.via) return { numero, etichetta, errore: "Manca la via: scrivila come «Comune - Via …» nella colonna Immobile." };
  let censimento: RigaLotto["lotto"]["censimento"] = watchlist ? "watchlist" : "promosso";
  if (preset === "censimento") {
    const chiave = normalizzaIntestazione(statoTesto);
    const scelto = chiave ? CENSIMENTI_FOGLIO[chiave] : "nuovo";
    if (scelto === null) return { numero, etichetta, errore: `Lotto «${statoTesto}»: chiusi e scartati restano nel foglio, non si importano.` };
    censimento = scelto ?? "nuovo";
    if (scelto === undefined) avvisi.push(`Stato «${taglia(statoTesto, 30)}» sconosciuto: messo «Nuovo».`);
  }
  const lotto: RigaLotto["lotto"] = { comune: comune.slice(0, 80), via: indirizzo.via, esperimento: 1, censimento, stato: "da_studiare" };
  if (indirizzo.civico) lotto.civico = indirizzo.civico;
  if (indirizzo.zona) lotto.zona = indirizzo.zona.slice(0, 60);
  if (statoTesto && preset === "lotti") {
    const v = STATI_FOGLIO_ASTE[normalizzaIntestazione(statoTesto)];
    if (v) lotto.stato = v;
    else avvisi.push(`Stato «${taglia(statoTesto, 30)}» sconosciuto: messo «Da studiare».`);
  }
  const link = cella("link");
  if (link) {
    if (normalizzaLink(link)) lotto.link = link;
    else avvisi.push(`Link non valido, non importato: «${taglia(link, 60)}».`);
  }
  const mq = cella("mq");
  if (mq) {
    const n = leggiNumero(mq);
    if (n !== null && n > 0 && n < 100_000) lotto.mq = Math.round(n * 100) / 100;
    else avvisi.push(`Superficie non letta: «${taglia(mq, 30)}».`);
  }
  const occupazione = cella("occupazione");
  if (occupazione) {
    const v = leggiOccupazioneAsta(occupazione);
    if (v) lotto.occupazione = v;
    else avvisi.push(`Occupazione «${taglia(occupazione, 30)}» sconosciuta: lasciata vuota.`);
  }
  const procedura = cella("procedura");
  if (procedura) {
    const p = leggiProcedura(procedura);
    if (p.rge) lotto.rge = p.rge;
    if (p.numeroLotto) lotto.numeroLotto = p.numeroLotto;
    if (p.tribunale) lotto.tribunale = p.tribunale.slice(0, 80);
  }
  const esperimento = cella("esperimento");
  if (esperimento) {
    const n = leggiNumero(esperimento);
    if (n !== null && Number.isInteger(n) && n >= 1 && n <= 30) lotto.esperimento = n;
    else avvisi.push(`Esperimento «${taglia(esperimento, 10)}» non letto: messo 1.`);
  } else avvisi.push("Esperimento mancante: messo 1.");
  for (const [campo, chiave, nome] of [["prezzoBase", "prezzoBase", "Prezzo base"], ["offertaMinima", "offertaMinima", "Offerta minima"]] as const) {
    const testo = cella(campo);
    if (!testo) continue;
    const n = leggiNumero(testo);
    if (n !== null && n > 0 && n < 1e10) lotto[chiave] = Math.round(n * 100) / 100;
    else avvisi.push(`${nome} non letto: «${taglia(testo, 30)}».`);
  }
  if (lotto.prezzoBase !== undefined && lotto.offertaMinima !== undefined && lotto.offertaMinima > lotto.prezzoBase) {
    avvisi.push("Offerta minima sopra il prezzo base: tolto il prezzo base, da ricontrollare.");
    delete lotto.prezzoBase;
  }
  const istante = (campo: Campo, nome: string): { data: string; ora: string | null } | null => {
    const testo = cella(campo);
    if (!testo) return null;
    const d = leggiDataOra(testo);
    if (!d) avvisi.push(`${nome} non è una data: «${taglia(testo, 30)}» (resta nella nota).`);
    return d;
  };
  const termine = istante("termineOfferte", "Termine per le offerte");
  if (termine) lotto.termineOfferte = `${termine.data}T${termine.ora ?? "12:00"}`;
  const asta = istante("dataAsta", "Data dell'asta");
  if (asta) {
    lotto.dataAsta = `${asta.data}T${asta.ora ?? "00:00"}`;
    // Senza ora, l'asta dello stesso giorno del termine non può venirne prima.
    if (lotto.termineOfferte && lotto.dataAsta < lotto.termineOfferte) lotto.dataAsta = lotto.termineOfferte;
  }
  const entro = cella("visitaEntro");
  if (entro) {
    const d = leggiData(entro);
    if (d) lotto.visitaEntro = d;
    else avvisi.push(`«Visita entro» non è una data: «${taglia(entro, 30)}».`);
  }
  // «Visita»: una data, oppure «richiesta 16/12» o «no», che restano solo nella nota.
  const visitaTesto = cella("visita");
  const visita = visitaTesto ? leggiDataOra(visitaTesto) : null;
  if (visita) lotto.visita = `${visita.data}T${visita.ora ?? "00:00"}`;
  const mossa = cella("prossimaMossa");
  if (mossa) {
    if (mossa.length > MASSIMO_MOSSA) avvisi.push("Prossima mossa più lunga di 300 caratteri: tagliata (il testo intero è nella nota).");
    lotto.prossimaMossa = taglia(mossa, MASSIMO_MOSSA);
  }
  const quando = cella("quando");
  if (quando) {
    const d = leggiData(quando);
    if (d) lotto.quando = d;
    else avvisi.push(`«Quando» non è una data: «${taglia(quando, 30)}».`);
  }

  const parti = [`Importato dal foglio (${PRESET_IMPORT[preset].scheda}, riga ${numero}): ${etichetta}.`];
  if (procedura) parti.push(`Procedura: ${procedura}.`);
  const tipologiaTesto = cella("tipologiaTesto");
  if (tipologiaTesto) parti.push(`Tipologia: ${tipologiaTesto}.`);
  const visto = cella("vistoIl");
  if (visto) parti.push(`Visto il ${visto}.`);
  const delegato = cella("delegato");
  if (delegato) parti.push(`Contatti: ${delegato}.`);
  const semaforo = cella("semaforo");
  const perche = cella("perche");
  if (semaforo || perche) parti.push([semaforo && `Semaforo: ${semaforo}.`, perche && `Perché: ${perche}`].filter(Boolean).join(" "));
  if (visitaTesto && !visita) parti.push(`Visita: ${visitaTesto}.`);
  if (mossa.length > MASSIMO_MOSSA) parti.push(`Prossima mossa per intero: ${mossa}`);
  const nota = cella("nota");
  if (nota) parti.push(nota);
  const testo = parti.join("\n");
  if (testo.length > MASSIMO_NOTA) avvisi.push("Nota più lunga di 4.000 caratteri: tagliata.");
  const pronta: RigaLotto = { numero, etichetta, lotto, nota: taglia(testo, MASSIMO_NOTA), avvisi };
  const noteMie = cella("noteMie");
  if (noteMie) pronta.noteMie = noteMie;
  return pronta;
}

// ---------------------------------------------------------------------------------------------
// Dal file alle celle


// ---------------------------------------------------------------------------------------------
// Movimenti di cassa

/** Un movimento della scheda MOVIMENTI: il salvadanaio è ancora un nome, lo cerca il server. */
export interface RigaMovimentoFoglio {
  numero: number;
  etichetta: string;
  data: string;
  tipo: TipoMovimento;
  salvadanaio: string;
  verso?: string;
  voce?: Voce;
  descrizione: string;
  importo: number;
  note?: string;
  avvisi: string[];
}

/** Le voci della scheda LISTE del foglio della cassa, verso le voci del Calcolo ROI. */
const VOCI_FOGLIO: Record<string, Voce> = {
  prezzodiacquistocauzionecompresa: "acquisto",
  imposteespeseditrasferimento: "imposte",
  spesedastaeprocedura: "oneri_asta",
  lavorieforniture: "opere",
  tecniciepratiche: "tecnico",
  condominio: "condominio",
  utenze: "utenze",
  imuetassesullimmobile: "comune_catasto",
  venditaagenziaannunci: "provvigione_vendita",
  impostesulrisultato: "altro",
  altrespese: "altro",
  prezzodivendita: "vendita",
  altriincassi: "altro",
};

export function leggiVoce(testo: string): Voce | null {
  const chiave = normalizzaIntestazione(testo);
  if (!chiave) return null;
  return VOCI_FOGLIO[chiave] ?? (Object.entries(NOMI_VOCI) as [Voce, string][]).find(([codice, nome]) => normalizzaIntestazione(nome) === chiave || codice === testo.trim())?.[0] ?? null;
}

export function leggiTipoMovimento(testo: string): TipoMovimento | null {
  const t = testo.trim().toLowerCase();
  return (TIPI_MOVIMENTO as readonly string[]).includes(t) ? (t as TipoMovimento) : null;
}

/** Il movimento di una riga, o null per una riga cancellata (restano solo il numero e i calcoli). */
export function leggiRigaMovimento(riga: readonly string[], numero: number, mappatura: Mappatura): RigaMovimentoFoglio | RigaScartata | null {
  const cella = (c: Campo): string => {
    const i = mappatura[c];
    return i === undefined ? "" : (riga[i] ?? "").trim();
  };
  const descrizione = cella("descrizione");
  const salvadanaio = cella("salvadanaio");
  const etichetta = taglia(descrizione || salvadanaio || `Riga ${numero}`, 80);
  // Una riga cancellata nel foglio (da B a J vuote) lascia solo il numero e i calcoli: si salta.
  if (!salvadanaio && !cella("importo") && !descrizione && !cella("tipoMovimento")) return null;
  const data = leggiData(cella("data"));
  if (!data) return { numero, etichetta, errore: `Data non valida: «${cella("data")}».` };
  if (!salvadanaio) return { numero, etichetta, errore: "Manca il salvadanaio." };
  const tipo = leggiTipoMovimento(cella("tipoMovimento"));
  if (!tipo) return { numero, etichetta, errore: `Tipo non riconosciuto: «${cella("tipoMovimento")}» (Versamento, Restituzione, Spesa, Incasso o Spostamento).` };
  const importo = leggiNumero(cella("importo"));
  if (importo === null || importo <= 0) return { numero, etichetta, errore: `Importo non valido: «${cella("importo")}» (sempre positivo).` };
  if (!descrizione) return { numero, etichetta, errore: "Manca la descrizione." };
  const avvisi: string[] = [];
  const note: string[] = [];
  const r: RigaMovimentoFoglio = { numero, etichetta, data, tipo, salvadanaio, descrizione: taglia(descrizione, 300), importo: Math.round(importo * 100) / 100, avvisi };
  if (descrizione.length > 300) {
    note.push(`Descrizione intera: ${descrizione}`);
    avvisi.push("La descrizione supera 300 caratteri: intera nelle note.");
  }
  const verso = cella("verso");
  if (tipo === "spostamento") {
    if (!verso) return { numero, etichetta, errore: "Uno spostamento ha bisogno del salvadanaio di arrivo." };
    r.verso = verso;
  }
  const testoVoce = cella("voce");
  if (tipo === "spesa" || tipo === "incasso") {
    const voce = leggiVoce(testoVoce) ?? (testoVoce ? null : "altro");
    if (!voce) return { numero, etichetta, errore: `Voce non riconosciuta: «${testoVoce}».` };
    r.voce = voce;
    if (!testoVoce) avvisi.push("Senza voce nel foglio: entra come «Altro».");
    else if (voce === "altro" && normalizzaIntestazione(testoVoce) !== "altrespese" && normalizzaIntestazione(testoVoce) !== "altriincassi") note.push(`Voce nel foglio: ${testoVoce}`);
  }
  const documento = cella("documento");
  if (documento) note.push(`Documento: ${documento}`);
  const testo = cella("noteMovimento");
  if (testo) note.push(testo);
  if (note.length > 0) r.note = taglia(note.join("\n"), 2000);
  return r;
}

// ---------------------------------------------------------------------------------------------
// Prezziario

/** Un prezzo della scheda Prezziario: l'impresa è ancora un nome, la cerca il server in rubrica. */
export interface RigaPrezzo {
  numero: number;
  etichetta: string;
  lavorazione: string;
  categoria: string;
  unitaMisura: string;
  prezzoUnitario: number;
  impresa: string;
  data: string;
  note?: string;
  avvisi: string[];
}

export function leggiRigaPrezzo(riga: readonly string[], numero: number, mappatura: Mappatura): RigaPrezzo | RigaScartata {
  const cella = (c: Campo): string => {
    const i = mappatura[c];
    return i === undefined ? "" : (riga[i] ?? "").trim();
  };
  const lavorazione = cella("lavorazione");
  const etichetta = taglia(lavorazione || `Riga ${numero}`, 80);
  if (!lavorazione) return { numero, etichetta, errore: "Manca la lavorazione." };
  if (lavorazione.length > 300) return { numero, etichetta, errore: "La lavorazione supera i 300 caratteri." };
  const prezzo = leggiNumero(cella("prezzoUnitario"));
  if (prezzo === null || prezzo < 0) return { numero, etichetta, errore: `Prezzo non valido: «${cella("prezzoUnitario")}».` };
  const unita = cella("unita");
  if (!unita) return { numero, etichetta, errore: "Manca l'unità di misura." };
  if (unita.length > 12) return { numero, etichetta, errore: `Unità di misura troppo lunga: «${unita}» (al massimo 12 caratteri).` };
  const impresa = cella("impresa");
  if (!impresa) return { numero, etichetta, errore: "Manca l'impresa che ha fatto il prezzo." };
  const data = leggiData(cella("data"));
  if (!data) return { numero, etichetta, errore: `Data non valida: «${cella("data")}».` };
  const avvisi: string[] = [];
  let categoria = cella("categoriaLavoro");
  if (!categoria) {
    categoria = "Varie";
    avvisi.push("Senza categoria nel foglio: entra in «Varie».");
  }
  const note: string[] = [];
  const cantiere = cella("cantiere");
  if (cantiere) note.push(`Cantiere: ${cantiere}`);
  const regionale = cella("prezzoRegionale");
  if (regionale) note.push(`Prezzario Sardegna: ${regionale}`);
  const testo = cella("noteMovimento");
  if (testo) note.push(testo);
  const r: RigaPrezzo = { numero, etichetta, lavorazione, categoria: taglia(categoria, 80), unitaMisura: unita, prezzoUnitario: Math.round(prezzo * 100) / 100, impresa, data, avvisi };
  if (note.length > 0) {
    const tutto = note.join("\n");
    r.note = taglia(tutto, 500);
    if (tutto.length > 500) avvisi.push("Le note superano 500 caratteri: tagliate.");
  }
  return r;
}

// ---------------------------------------------------------------------------------------------
// Rubrica contatti

/** Una persona o una ditta della Rubrica contatti, pronta per la rubrica del gestionale. */
export interface RigaContatto {
  numero: number;
  etichetta: string;
  /** La categoria della scheda da cui viene (Imprese → impresa), più notaio per un notaio. */
  categorie: CategoriaContatto[];
  contatto: {
    tipo: TipoContatto;
    nome: string;
    telefono?: string;
    email?: string;
    azienda?: string;
    ruoloAziendale?: string;
    indirizzo?: string;
    comune?: string;
    note?: string;
  };
  avvisi: string[];
}

/** La categoria dal nome della scheda o dal titolo sopra le intestazioni («IMPRESE EDILI»). */
export function categoriaDaTitolo(testo: string): CategoriaContatto | null {
  const t = normalizzaIntestazione(testo);
  if (t.startsWith("investitor")) return "investitore";
  if (t.startsWith("agent") || t.startsWith("agenzi")) return "agente";
  if (t.startsWith("impiantist")) return "impiantista";
  if (t.startsWith("impres")) return "impresa";
  if (t.startsWith("tecnic")) return "tecnico";
  if (t.startsWith("professionist")) return "professionista";
  return null;
}

/** Senza titolo (righe incollate senza la testa), la categoria dalla colonna dell'azienda. */
function categoriaDaColonna(intestazione: string | undefined, ruolo: string): CategoriaContatto | null {
  const t = normalizzaIntestazione(intestazione ?? "");
  if (t === "agenzia") return "agente";
  if (t === "impresa") return "impresa";
  if (t === "ditta") return "impiantista";
  if (t === "societa") return "investitore";
  if (t === "studio") return /notai|avvocat|commercialist|consulent|broker|assicura|banc|mediator/i.test(ruolo) ? "professionista" : "tecnico";
  return null;
}

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
/** Un nome che è una ditta e non una persona: «Prove Edilizia», «Collaudi Service srl». */
const DITTA = /\b(s\.?r\.?l\.?s?|s\.?n\.?c\.?|s\.?a\.?s\.?|s\.?p\.?a\.?|edilizia|impianti|immobiliare|costruzioni)(\b|$)/i;
/** Valori che non sono un'azienda: «Agenzia da verificare», «?». */
const AZIENDA_VUOTA = /^(.*\bda (verificare|capire|chiedere)|n\.?d\.?|-+|\?+)$/i;
const VIA = /^(via|viale|v\.le|piazza|p\.zza|corso|largo|vico|vicolo|località|loc\.|strada)\b/i;

/** «Monserrato, Via delle Prove 17» → comune e indirizzo; «Quartu S.E.» → solo il comune. */
export function leggiZona(testo: string): { comune?: string; indirizzo?: string } {
  const t = testo.trim();
  if (!t) return {};
  if (VIA.test(t)) return { indirizzo: t };
  const virgola = t.indexOf(",");
  if (virgola < 0) return { comune: t };
  const comune = t.slice(0, virgola).trim();
  const resto = t.slice(virgola + 1).trim();
  return { ...(comune ? { comune } : {}), ...(resto ? { indirizzo: resto } : {}) };
}

/**
 * La Rubrica contatti: una scheda o tutte di fila (il file Excel). Ogni volta che si incontra una
 * riga d'intestazione si riparte con la sua mappatura, e la categoria si prende dal titolo sopra
 * (o dal nome della scheda), se no dal nome della colonna dell'azienda.
 */
function leggiRubrica(righe: readonly (readonly string[])[], foglio: FoglioLetto): FoglioLetto {
  const lette = righe.slice(0, RIGHE_MASSIME + RIGHE_DI_TESTA * SCHEDE_RUBRICA.length);
  foglio.oltre = Math.max(0, righe.length - lette.length);
  let mappatura: Mappatura | null = null;
  let titolo: CategoriaContatto | null = null;
  let intestazioneAzienda: string | undefined;
  lette.forEach((riga, i) => {
    const numero = i + 1;
    const piene = riga.filter((c) => c.trim());
    const sola = piene[0]?.trim() ?? "";
    // Un titolo è in maiuscolo («IMPRESE EDILI») o è il nome della scheda; una riga con il solo
    // nome, sotto le intestazioni, è una persona.
    const eTitolo = sola !== "" && (sola === sola.toUpperCase() || (SCHEDE_RUBRICA as readonly string[]).includes(sola));
    const soloNome = mappatura !== null && mappatura.nome !== undefined && piene.length === 1 && (riga[mappatura.nome] ?? "").trim() === sola;
    if (piene.length <= 1 && (eTitolo || !soloNome)) {
      const daTitolo = eTitolo ? categoriaDaTitolo(sola) : null;
      if (daTitolo) titolo = daTitolo;
      if (mappatura) foglio.vuote += 1;
      return;
    }
    const candidata = mappaRiga(riga, "rubrica");
    if (eIntestazione(candidata, "rubrica")) {
      mappatura = candidata.mappatura;
      intestazioneAzienda = candidata.mappatura.azienda !== undefined ? riga[candidata.mappatura.azienda] : undefined;
      return;
    }
    if (!mappatura) return;
    const esito = leggiRigaContatto(riga, numero, mappatura, titolo, intestazioneAzienda);
    if ("errore" in esito) foglio.scartate.push(esito);
    else foglio.contatti.push(esito);
  });
  return foglio;
}

export function leggiRigaContatto(
  riga: readonly string[],
  numero: number,
  mappatura: Mappatura,
  titolo: CategoriaContatto | null,
  intestazioneAzienda: string | undefined,
): RigaContatto | RigaScartata {
  const cella = (c: Campo): string => {
    const i = mappatura[c];
    return i === undefined ? "" : (riga[i] ?? "").trim();
  };
  const nome = cella("nome");
  const ruolo = cella("ruolo");
  const etichetta = nome || `Riga ${numero}`;
  if (!nome) return { numero, etichetta, errore: "Manca il nome." };
  if (nome.length > 160) return { numero, etichetta: taglia(nome, 60), errore: "Il nome supera i 160 caratteri." };
  const categoria = titolo ?? categoriaDaColonna(intestazioneAzienda, ruolo);
  if (!categoria) return { numero, etichetta, errore: "Non capisco di che scheda è: incolla anche il titolo (per esempio «IMPRESE EDILI») sopra le intestazioni." };
  const categorie: CategoriaContatto[] = [categoria];
  if (/^notai/i.test(ruolo)) categorie.push("notaio");

  const avvisi: string[] = [];
  const note: string[] = [];
  const contatto: RigaContatto["contatto"] = { tipo: DITTA.test(nome) ? "societa" : "persona", nome };
  const azienda = cella("azienda");
  if (azienda && !AZIENDA_VUOTA.test(azienda)) {
    if (azienda.length <= 160) contatto.azienda = azienda;
    else note.push(`Azienda: ${azienda}`);
  }
  if (ruolo) {
    if (ruolo.length <= 80) contatto.ruoloAziendale = ruolo;
    else note.push(`Ruolo: ${ruolo}`);
  }
  const telefono = cella("telefono");
  if (telefono) {
    if (telefono.length <= 40 && /\d{5}/.test(telefono.replace(/\D/g, ""))) contatto.telefono = telefono;
    else {
      note.push(`Telefono: ${telefono}`);
      avvisi.push("Il telefono non sembra un numero: è nelle note.");
    }
  }
  const email = cella("email").toLowerCase();
  if (email) {
    if (EMAIL.test(email) && email.length <= 254) contatto.email = email;
    else {
      note.push(`Email: ${email}`);
      avvisi.push("L'email non sembra un indirizzo: è nelle note.");
    }
  }
  const zona = leggiZona(cella("zona"));
  if (zona.comune && zona.comune.length <= 80) contatto.comune = zona.comune;
  else if (zona.comune) note.push(`Zona: ${zona.comune}`);
  if (zona.indirizzo && zona.indirizzo.length <= 200) contatto.indirizzo = zona.indirizzo;
  else if (zona.indirizzo) note.push(`Indirizzo: ${zona.indirizzo}`);

  const attivita = cella("attivita");
  if (attivita && attivita !== "?") note.push(`${categoria === "investitore" ? "Capitale e condizioni" : "Che cosa fa"}: ${attivita}`);
  const conosciuto = cella("conosciuto");
  if (conosciuto) note.push(`Come l'ho conosciuto: ${conosciuto}`);
  const voto = cella("voto");
  if (voto) note.push(`Voto: ${/^[1-5]$/.test(voto) ? `${voto}/5` : voto}`);
  const statoRapporto = cella("statoRapporto");
  if (statoRapporto) note.push(`Stato: ${statoRapporto}`);
  const ultimo = cella("ultimoContatto");
  if (ultimo) note.push(`Ultimo contatto (dal foglio): ${leggiData(ultimo)?.split("-").reverse().join("/") ?? ultimo}`);
  const testo = cella("noteContatto");
  if (testo) note.push(note.length > 0 ? `\n${testo}` : testo);
  if (note.length > 0) {
    const tutto = note.join("\n");
    contatto.note = taglia(tutto, 8000);
    if (tutto.length > 8000) avvisi.push("Le note superano 8.000 caratteri: tagliate.");
  }
  return { numero, etichetta: `${nome} · ${NOMI_CATEGORIE_RUBRICA[categoria]}`, categorie, contatto, avvisi };
}

/** Una cella di Excel come testo: le date come 16/12/2026, i numeri senza separatore delle migliaia. */
export function testoCella(valore: unknown): string {
  if (valore === null || valore === undefined) return "";
  if (valore instanceof Date) {
    if (Number.isNaN(valore.getTime())) return "";
    return `${String(valore.getUTCDate()).padStart(2, "0")}/${String(valore.getUTCMonth() + 1).padStart(2, "0")}/${valore.getUTCFullYear()}`;
  }
  if (typeof valore === "number") return Number.isFinite(valore) ? String(valore) : "";
  if (typeof valore === "boolean") return valore ? "TRUE" : "FALSE";
  return String(valore);
}
