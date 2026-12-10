// I valori della modalità sopralluogo e le regole pure che li usano: le voci della check list
// rapida con i loro valori brevi, esiti e giudizi, come si leggono e si uniscono le verifiche
// salvate (colonna sopralluoghi.verifiche), i campi che il taccuino salva da solo, le ore dei
// campi del modulo e l'elenco «Chi c'era». Niente dipendenze dal server né dal browser: valgono
// uguali nelle pagine, nelle azioni, nel file server e nelle prove (valori.test.ts).
import { FUSO } from "@/lib/formato";
import { normalizza } from "@/lib/ricerca";
import type { Tono } from "@/ui/tono";
import { STATI_CHIUSI } from "../aste/_parti/regole";

// ─── Esiti e giudizi ─────────────────────────────────────────────────────────────────────────

/** Com'è una voce: a posto, da guardare meglio, un problema (gli esiti delle verifiche della 0006). */
export const ESITI = ["ok", "da_verificare", "ko"] as const;
export type Esito = (typeof ESITI)[number];

export const TONI_ESITI: Record<Esito, Tono> = { ok: "positivo", da_verificare: "attenzione", ko: "negativo" };

/** Il nome generico di un esito: per le verifiche scritte fuori dalla check list rapida (prima, o da Claude). */
export const NOMI_ESITI: Record<Esito, string> = { ok: "A posto", da_verificare: "Da verificare", ko: "Problema" };

/** Il giudizio finale del sopralluogo (vincolo check della 0006). */
export const GIUDIZI = ["promosso", "dubbio", "bocciato"] as const;
export type Giudizio = (typeof GIUDIZI)[number];

export const INFO_GIUDIZI: Record<Giudizio, { nome: string; descrizione: string; tono: Tono }> = {
  promosso: { nome: "Promosso", descrizione: "Vale un'offerta o un approfondimento.", tono: "positivo" },
  dubbio: { nome: "Dubbio", descrizione: "Serve un altro passaggio prima di decidere.", tono: "attenzione" },
  bocciato: { nome: "Bocciato", descrizione: "Non fa per noi.", tono: "negativo" },
};

export function eEsito(valore: unknown): valore is Esito {
  return typeof valore === "string" && (ESITI as readonly string[]).includes(valore);
}

export function eGiudizio(valore: unknown): valore is Giudizio {
  return typeof valore === "string" && (GIUDIZI as readonly string[]).includes(valore);
}

// ─── Check list rapida ───────────────────────────────────────────────────────────────────────

/** Lunghezze massime: uguali nei campi, nelle azioni e nei vincoli del database. */
export const MASSIMO_NOTE = 8000;
export const MASSIMO_PRESENTI = 500;
export const MASSIMO_NOTA_VOCE = 300;

export const CHIAVI_VOCI = [
  "stato_generale",
  "impianto_elettrico",
  "impianto_idraulico",
  "infissi",
  "umidita",
  "tetto_facciata",
  "luce",
  "rumori",
  "parti_comuni",
  "occupazione",
] as const;
export type ChiaveVoce = (typeof CHIAVI_VOCI)[number];

export interface VoceRapida {
  chiave: ChiaveVoce;
  nome: string;
  /** Una parola in più sotto il nome, se serve. */
  aiuto?: string;
  /** Il valore breve di ogni esito: si mostrano in quest'ordine, dal buono al cattivo. */
  valori: Readonly<Record<Esito, string>>;
}

/**
 * Le voci che si guardano in ogni appartamento. Tre valori brevi per voce, uno per esito: così
 * il riepilogo conta i problemi allo stesso modo per tutte, e la scheda immobile («da guardare»)
 * legge le verifiche senza conoscere le voci. La check list documentale (visure, titoli,
 * condominio…) è un'altra cosa e resta nella scheda dell'immobile.
 */
export const VOCI_RAPIDE: readonly VoceRapida[] = [
  { chiave: "stato_generale", nome: "Stato generale", valori: { ok: "Buono", da_verificare: "Da rinfrescare", ko: "Da ristrutturare" } },
  { chiave: "impianto_elettrico", nome: "Impianto elettrico", valori: { ok: "A posto", da_verificare: "Da verificare", ko: "Da rifare" } },
  { chiave: "impianto_idraulico", nome: "Impianto idraulico", valori: { ok: "A posto", da_verificare: "Da verificare", ko: "Da rifare" } },
  { chiave: "infissi", nome: "Infissi", valori: { ok: "Buoni", da_verificare: "Da sistemare", ko: "Da cambiare" } },
  { chiave: "umidita", nome: "Umidità e muffe", valori: { ok: "Assenti", da_verificare: "Qualche traccia", ko: "Presenti" } },
  { chiave: "tetto_facciata", nome: "Tetto e facciata", aiuto: "Se si vedono.", valori: { ok: "In ordine", da_verificare: "Non visibili", ko: "Da sistemare" } },
  { chiave: "luce", nome: "Luce ed esposizione", valori: { ok: "Buona", da_verificare: "Discreta", ko: "Scarsa" } },
  { chiave: "rumori", nome: "Rumori", valori: { ok: "Silenzioso", da_verificare: "Qualche rumore", ko: "Rumoroso" } },
  { chiave: "parti_comuni", nome: "Parti comuni", valori: { ok: "In ordine", da_verificare: "Trascurate", ko: "Da rifare" } },
  { chiave: "occupazione", nome: "Occupazione", valori: { ok: "Libero", da_verificare: "Da chiarire", ko: "Occupato" } },
];

/** Una verifica salvata nel sopralluogo: un elemento della colonna verifiche (jsonb). */
export interface Verifica {
  /** Il nome leggibile della voce: c'è sempre, anche nelle verifiche scritte prima o da Claude. */
  voce: string;
  /** La voce della check list rapida («impianto_elettrico»). */
  chiave?: string;
  /** Manca se della voce c'è solo la nota. */
  esito?: Esito;
  /** Il valore breve scelto («Da rifare»), per chi legge il dato senza il gestionale. */
  valore?: string;
  nota?: string;
}

function testoPulito(valore: unknown, massimo: number): string | undefined {
  if (typeof valore !== "string") return undefined;
  const pulito = valore.trim().slice(0, massimo);
  return pulito || undefined;
}

/** Le verifiche lette dal database, ripulite: solo oggetti con una voce; un esito sconosciuto diventa assente. */
export function leggiVerifiche(valore: unknown): Verifica[] {
  if (!Array.isArray(valore)) return [];
  const verifiche: Verifica[] = [];
  for (const elemento of valore) {
    if (!elemento || typeof elemento !== "object" || Array.isArray(elemento)) continue;
    const dati = elemento as Record<string, unknown>;
    const voce = testoPulito(dati.voce, 200);
    if (!voce) continue;
    const chiave = testoPulito(dati.chiave, 60);
    const valoreBreve = testoPulito(dati.valore, 80);
    const nota = testoPulito(dati.nota, 2000);
    verifiche.push({
      voce,
      ...(chiave ? { chiave } : {}),
      ...(eEsito(dati.esito) ? { esito: dati.esito } : {}),
      ...(valoreBreve ? { valore: valoreBreve } : {}),
      ...(nota ? { nota } : {}),
    });
  }
  return verifiche;
}

const PER_NOME = new Map(VOCI_RAPIDE.map((v) => [normalizza(v.nome), v]));

/**
 * La voce della check list rapida a cui appartiene una verifica: per chiave, oppure per nome (le
 * verifiche scritte prima della check list rapida, o da Claude, hanno solo il nome).
 */
export function voceDi(verifica: Verifica): VoceRapida | undefined {
  if (verifica.chiave) return VOCI_RAPIDE.find((v) => v.chiave === verifica.chiave);
  return PER_NOME.get(normalizza(verifica.voce));
}

export interface StatoVoce {
  esito: Esito | null;
  nota: string;
}
export type StatiVoci = Record<ChiaveVoce, StatoVoce>;

export function statiVuoti(): StatiVoci {
  return Object.fromEntries(CHIAVI_VOCI.map((chiave) => [chiave, { esito: null, nota: "" }])) as StatiVoci;
}

/** Lo stato di ogni voce della check list rapida, e le altre verifiche (fuori elenco) da mostrare e conservare. */
export function statoCheckList(verifiche: readonly Verifica[]): { voci: StatiVoci; altre: Verifica[] } {
  const voci = statiVuoti();
  const viste = new Set<ChiaveVoce>();
  const altre: Verifica[] = [];
  for (const verifica of verifiche) {
    const voce = voceDi(verifica);
    if (!voce || viste.has(voce.chiave)) {
      altre.push(verifica);
      continue;
    }
    viste.add(voce.chiave);
    voci[voce.chiave] = { esito: verifica.esito ?? null, nota: verifica.nota ?? "" };
  }
  return { voci, altre };
}

export interface ModificaVoce {
  chiave: ChiaveVoce;
  esito: Esito | null;
  nota: string | null;
}

function verificaDa(voce: VoceRapida, modifica: ModificaVoce): Verifica | null {
  const nota = modifica.nota?.trim().slice(0, MASSIMO_NOTA_VOCE) ?? "";
  if (!modifica.esito && !nota) return null;
  return {
    voce: voce.nome,
    chiave: voce.chiave,
    ...(modifica.esito ? { esito: modifica.esito, valore: voce.valori[modifica.esito] } : {}),
    ...(nota ? { nota } : {}),
  };
}

/**
 * Le verifiche dopo una modifica: le voci toccate si riscrivono al loro posto (o si tolgono, se
 * non hanno più né valore né nota), tutto il resto resta com'era e nello stesso ordine; le voci
 * nuove vanno in fondo, nell'ordine della check list. Così due persone che segnano voci diverse
 * nello stesso momento non si cancellano a vicenda.
 */
export function unisciVerifiche(esistenti: unknown, modifiche: readonly ModificaVoce[]): Verifica[] {
  const perChiave = new Map(modifiche.map((m) => [m.chiave, m]));
  const fatte = new Set<ChiaveVoce>();
  const risultato: Verifica[] = [];
  for (const verifica of leggiVerifiche(esistenti)) {
    const voce = voceDi(verifica);
    const modifica = voce ? perChiave.get(voce.chiave) : undefined;
    if (!voce || !modifica) {
      risultato.push(verifica);
      continue;
    }
    // Un doppione della stessa voce: resta solo la versione nuova.
    if (fatte.has(voce.chiave)) continue;
    fatte.add(voce.chiave);
    const nuova = verificaDa(voce, modifica);
    if (nuova) risultato.push(nuova);
  }
  for (const voce of VOCI_RAPIDE) {
    const modifica = perChiave.get(voce.chiave);
    if (!modifica || fatte.has(voce.chiave)) continue;
    const nuova = verificaDa(voce, modifica);
    if (nuova) risultato.push(nuova);
  }
  return risultato;
}

/** Il valore breve da mostrare: quello della voce per l'esito, il valore salvato o il nome generico dell'esito. */
export function valoreDi(verifica: Verifica): string | null {
  if (!verifica.esito) return null;
  const voce = voceDi(verifica);
  return voce ? voce.valori[verifica.esito] : (verifica.valore ?? NOMI_ESITI[verifica.esito]);
}

/** Quante verifiche ci sono e com'è andata, per il riepilogo («2 problemi, 1 da verificare»). */
export function riassuntoVerifiche(verifiche: readonly Verifica[]): { totale: number; ok: number; daVerificare: number; ko: number } {
  return {
    totale: verifiche.length,
    ok: verifiche.filter((v) => v.esito === "ok").length,
    daVerificare: verifiche.filter((v) => v.esito === "da_verificare").length,
    ko: verifiche.filter((v) => v.esito === "ko").length,
  };
}

/** Le voci della check list rapida senza valore né nota: nel riepilogo si dice che non sono state viste. */
export function vociNonViste(voci: StatiVoci): VoceRapida[] {
  return VOCI_RAPIDE.filter((v) => voci[v.chiave].esito === null && voci[v.chiave].nota.trim() === "");
}

// ─── I campi del taccuino (check list, note, chi c'era) ──────────────────────────────────────

/** Ogni pezzo che il taccuino salva da solo: le note, chi c'era, ogni voce della check list. */
export type CampoTaccuino = "note" | "presenti" | `voce:${ChiaveVoce}`;
export const TUTTI_I_CAMPI: readonly CampoTaccuino[] = ["note", "presenti", ...CHIAVI_VOCI.map((c) => `voce:${c}` as const)];

export function eCampoTaccuino(valore: string): valore is CampoTaccuino {
  return (TUTTI_I_CAMPI as readonly string[]).includes(valore);
}

export interface ValoriTaccuino {
  note: string;
  presenti: string;
  voci: StatiVoci;
}

/** I campi del modulo da mandare all'azione per salvare solo i pezzi indicati: gli altri non si toccano. */
export function campiDaSalvare(valori: ValoriTaccuino, campi: readonly CampoTaccuino[]): [string, string][] {
  const coppie: [string, string][] = [["campi", campi.join(",")]];
  for (const campo of campi) {
    if (campo === "note") coppie.push(["note", valori.note]);
    else if (campo === "presenti") coppie.push(["presenti", valori.presenti]);
    else {
      const chiave = campo.slice("voce:".length) as ChiaveVoce;
      const stato = valori.voci[chiave];
      coppie.push([`esito_${chiave}`, stato.esito ?? ""], [`nota_${chiave}`, stato.nota]);
    }
  }
  return coppie;
}

export interface ModificheTaccuino {
  note?: string | null;
  presenti?: string | null;
  voci?: ModificaVoce[];
}

/**
 * Dall'azione: i campi indicati, già controllati, diventano le modifiche da scrivere. Senza
 * elenco («tutti», il modulo mandato senza JavaScript) si salva tutto; un nome sconosciuto si
 * ignora. Un campo vuoto vale «cancellato».
 */
export function modificheDa(campi: string | undefined, letti: Readonly<Record<string, string | undefined>>): ModificheTaccuino {
  const elenco = !campi || campi === "tutti" ? TUTTI_I_CAMPI : campi.split(",").map((c) => c.trim()).filter(eCampoTaccuino);
  const modifiche: ModificheTaccuino = {};
  const voci: ModificaVoce[] = [];
  for (const campo of new Set(elenco)) {
    if (campo === "note") modifiche.note = letti.note ?? null;
    else if (campo === "presenti") modifiche.presenti = letti.presenti ?? null;
    else {
      const chiave = campo.slice("voce:".length) as ChiaveVoce;
      const esito = letti[`esito_${chiave}`];
      voci.push({ chiave, esito: eEsito(esito) ? esito : null, nota: letti[`nota_${chiave}`] ?? null });
    }
  }
  if (voci.length > 0) modifiche.voci = voci;
  return modifiche;
}

// ─── Ore ─────────────────────────────────────────────────────────────────────────────────────

const ORE_ROMA = new Intl.DateTimeFormat("en-CA", {
  timeZone: FUSO,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});

/** Il valore di un campo data e ora (datetime-local) che scrive l'ora di Roma: «2026-12-10T10:32». */
export const FORMATO_CAMPO_ORA = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2})?$/;

/** Un istante (ISO) come valore del campo data e ora, nell'ora di Roma; vuoto se manca. */
export function perCampoOra(istante: string | null | undefined): string {
  if (!istante) return "";
  const data = new Date(istante);
  if (Number.isNaN(data.getTime())) return "";
  const parti = Object.fromEntries(ORE_ROMA.formatToParts(data).map((p) => [p.type, p.value]));
  return `${parti.year}-${parti.month}-${parti.day}T${parti.hour}:${parti.minute}`;
}

/** Quanto è durato, a parole: «45 min», «1 h 20 min». Null se manca la fine o se viene prima dell'inizio. */
export function durata(inizio: string, fine: string | null): string | null {
  if (!fine) return null;
  const minuti = Math.round((Date.parse(fine) - Date.parse(inizio)) / 60_000);
  if (!Number.isFinite(minuti) || minuti < 0) return null;
  if (minuti < 60) return `${minuti} min`;
  const ore = Math.floor(minuti / 60);
  const resto = minuti % 60;
  return resto === 0 ? `${ore} h` : `${ore} h ${resto} min`;
}

// ─── Chi c'era ───────────────────────────────────────────────────────────────────────────────

/** I nomi scritti in «Chi c'era», separati da virgole o a capo. */
export function nomiPresenti(testo: string): string[] {
  return testo
    .split(/[,;\n]/)
    .map((n) => n.trim())
    .filter(Boolean);
}

export function cePresente(testo: string, nome: string): boolean {
  const cercato = normalizza(nome);
  return cercato !== "" && nomiPresenti(testo).some((n) => normalizza(n) === cercato);
}

/** Tocco su un nome suggerito: se c'è lo toglie, se non c'è lo aggiunge in fondo. */
export function alternaPresente(testo: string, nome: string): string {
  const pulito = nome.trim();
  if (!pulito) return testo;
  const nomi = nomiPresenti(testo);
  const cercato = normalizza(pulito);
  const senza = nomi.filter((n) => normalizza(n) !== cercato);
  const risultato = senza.length === nomi.length ? [...nomi, pulito] : senza;
  return risultato.join(", ").slice(0, MASSIMO_PRESENTI);
}

/** Due istanti nello stesso giorno, nell'ora di Roma (non in quella del server o del telefono). */
export function stessoGiorno(a: string, b: string): boolean {
  const giorno = perCampoOra(a).slice(0, 10);
  return giorno !== "" && giorno === perCampoOra(b).slice(0, 10);
}

/** Quante foto, a parole: «Nessuna foto», «1 foto», «12 foto». */
export function quanteFoto(numero: number): string {
  if (numero <= 0) return "Nessuna foto";
  return `${numero} foto`;
}

// ─── Dopo il sopralluogo ─────────────────────────────────────────────────────────────────────

/** Dove porta il prossimo passo: dare il giudizio, la check list documentale, la scheda dell'immobile. */
export type DovePasso = "giudizio" | "checklist" | "scheda";

/**
 * Che cosa fare dopo, in una riga, dal giudizio e da dove sta l'immobile (stato dell'annuncio in
 * Pipeline, stato del lotto all'asta). Si suggerisce soltanto: gli stati degli altri moduli li
 * cambia chi decide, dalla scheda.
 */
export function prossimoPasso(giudizio: Giudizio | null, dove: { annuncio: string | null; lotto: string | null }): { testo: string; dove: DovePasso } {
  if (!giudizio) return { testo: "Manca il giudizio: dallo quando hai deciso.", dove: "giudizio" };
  if (giudizio === "dubbio") return { testo: "Prima di decidere, segna nella check list documentale che cosa va verificato.", dove: "checklist" };
  // Un lotto chiuso (aggiudicato, non aggiudicato, abbandonato: gli stati del modulo Aste) non ha più un'offerta da preparare.
  const asta = dove.lotto !== null && !(STATI_CHIUSI as readonly string[]).includes(dove.lotto);
  const pipeline = dove.annuncio !== null && dove.annuncio !== "archiviato";
  if (giudizio === "promosso") {
    if (asta) return { testo: "Promosso: aggiorna il lotto all'asta e prepara l'offerta.", dove: "scheda" };
    if (pipeline) return { testo: "Promosso: aggiorna la Pipeline e prepara il calcolo.", dove: "scheda" };
    return { testo: "Promosso: prepara il calcolo dalla scheda dell'immobile.", dove: "scheda" };
  }
  if (asta) return { testo: "Bocciato: scarta il lotto, con il motivo.", dove: "scheda" };
  if (pipeline) return { testo: "Bocciato: archivia l'annuncio in Pipeline, con il motivo.", dove: "scheda" };
  return { testo: "Bocciato: il riepilogo resta nella scheda dell'immobile.", dove: "scheda" };
}
