// L'importazione da Google Sheets ed Excel: dai fogli di oggi alle tabelle del gestionale.
// Qui le regole pure, senza database: quali colonne riconosce ogni preset, dove sta la riga delle
// intestazioni, come si legge ogni cella («390.000 €», «16/12/2026», «Da vedere»,
// «Cagliari - Via Olbia 25 (Sonnino)»). Il server (src/server/moduli/importa.ts) scrive solo le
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
import { leggiNumero } from "@/lib/formato";
import { normalizzaLink } from "@/lib/link";

// ---------------------------------------------------------------------------------------------
// Preset

export const PRESET = ["pipeline", "archivio"] as const;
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
};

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

/**
 * La riga delle intestazioni: la prima, tra le prime 15, che riconosce almeno tre colonne e una
 * tra Immobile e Comune. Il titolo e le istruzioni in cima al foglio si saltano così.
 */
export function trovaIntestazione(righe: readonly (readonly string[])[], preset: Preset): Intestazione {
  for (let i = 0; i < Math.min(righe.length, RIGHE_DI_TESTA); i++) {
    const m = mappaRiga(righe[i] ?? [], preset);
    if (m.riconosciute >= 3 && (m.mappatura.immobile !== undefined || m.mappatura.comune !== undefined)) {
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
/** Le parentesi che descrivono invece di dare la zona: «(vicino Via Carmine)», «(palazzina 5 unità)». */
const NON_ZONA = /\d|da chiedere|^(vicino|tra|davanti|affaccio|angolo|non|blocco|dietro|accanto|fronte)\b/i;

export interface Indirizzo {
  comune: string | null;
  via: string | null;
  civico: string | null;
  zona: string | null;
}

/**
 * «Cagliari - Via Olbia 25 (Sonnino)» → comune Cagliari, via «Via Olbia», civico 25, zona Sonnino.
 * «Assemini - Via Po, ufficio 55 mq (centro) - civico da chiedere» → via «Via Po», zona centro:
 * quello che segue la virgola descrive l'immobile e resta nella nota dell'importazione. Una
 * parentesi che descrive («vicino Via Carmine», «palazzina 5 unità») non è una zona; «angolo Via …»
 * si toglie dalla via.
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
  const vuoto: FoglioLetto = { preset, intestazione, pronte: [], scartate: [], vuote: 0, oltre: 0 };
  if (intestazione.indice < 0) return vuoto;
  const dati = righe.slice(intestazione.indice + 1);
  const lette = dati.slice(0, RIGHE_MASSIME);
  vuoto.oltre = Math.max(0, dati.length - RIGHE_MASSIME);
  lette.forEach((riga, i) => {
    const numero = intestazione.indice + 2 + i;
    if (riga.every((c) => !c.trim())) {
      vuoto.vuote += 1;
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
// Dal file alle celle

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
