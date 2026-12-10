// Le regole pure del sopralluogo da telefono: le voci della check list rapida con i loro valori
// brevi, i giudizi, la lettura e l'unione delle verifiche salvate (colonna jsonb), la durata,
// chi c'era e i conti della coda delle foto. Niente server né browser: le usano le pagine, le
// azioni, il file del server (src/server/moduli/sopralluogo.ts) e le prove (valori.test.ts).
import { ASSENTE, formatoData } from "@/lib/formato";
import type { Tono } from "@/ui";

// ─── Check list rapida ────────────────────────────────────────────────────────────────────

/**
 * L'esito di una verifica, nel formato che leggono anche la scheda immobile e Claude: «ko» e
 * «da_verificare» sono le voci «da guardare». Ogni valore breve della check list ha il suo.
 */
export const ESITI = ["ok", "da_verificare", "ko"] as const;
export type Esito = (typeof ESITI)[number];

export const NOMI_ESITI: Record<Esito, { nome: string; tono: Tono }> = {
  ok: { nome: "In ordine", tono: "positivo" },
  da_verificare: { nome: "Da guardare", tono: "attenzione" },
  ko: { nome: "Da sistemare", tono: "negativo" },
};

export interface ValoreVoce {
  readonly valore: string;
  readonly nome: string;
  readonly esito: Esito;
}

export interface VoceRapida {
  readonly chiave: string;
  readonly nome: string;
  /** Che cosa guardare: una riga, si legge in piedi. */
  readonly aiuto: string;
  readonly valori: readonly ValoreVoce[];
}

/** Al massimo tanti caratteri nella nota di una voce: due righe dettate. */
export const MASSIMO_NOTA_VOCE = 300;
export const MASSIMO_NOTE = 8000;
export const MASSIMO_PRESENTI = 500;

/**
 * Le voci della check list rapida, nell'ordine in cui si gira un appartamento. I valori sono
 * brevi (si toccano col pollice) e dicono già quanto pesano: la parola, non il colore. Le voci
 * documentali (visure, conformità, condominio) stanno nella check list della scheda immobile.
 */
export const VOCI: readonly VoceRapida[] = [
  {
    chiave: "stato_generale",
    nome: "Stato generale",
    aiuto: "Pavimenti, pareti, bagni, cucina.",
    valori: [
      { valore: "buono", nome: "Buono", esito: "ok" },
      { valore: "da_rinfrescare", nome: "Da rinfrescare", esito: "da_verificare" },
      { valore: "da_ristrutturare", nome: "Da ristrutturare", esito: "ko" },
    ],
  },
  {
    chiave: "impianto_elettrico",
    nome: "Impianto elettrico",
    aiuto: "Quadro, salvavita, prese, certificazione.",
    valori: [
      { valore: "a_norma", nome: "A norma", esito: "ok" },
      { valore: "da_verificare", nome: "Da verificare", esito: "da_verificare" },
      { valore: "da_rifare", nome: "Da rifare", esito: "ko" },
    ],
  },
  {
    chiave: "impianto_idraulico",
    nome: "Impianto idraulico",
    aiuto: "Tubi, scarichi, caldaia, pressione dell'acqua.",
    valori: [
      { valore: "in_ordine", nome: "In ordine", esito: "ok" },
      { valore: "da_verificare", nome: "Da verificare", esito: "da_verificare" },
      { valore: "da_rifare", nome: "Da rifare", esito: "ko" },
    ],
  },
  {
    chiave: "infissi",
    nome: "Infissi",
    aiuto: "Finestre, porte, tapparelle, doppi vetri.",
    valori: [
      { valore: "buoni", nome: "Buoni", esito: "ok" },
      { valore: "da_sistemare", nome: "Da sistemare", esito: "da_verificare" },
      { valore: "da_cambiare", nome: "Da cambiare", esito: "ko" },
    ],
  },
  {
    chiave: "umidita",
    nome: "Umidità e muffe",
    aiuto: "Angoli, soffitti, sotto le finestre, bagno.",
    valori: [
      { valore: "nessuna", nome: "Nessuna", esito: "ok" },
      { valore: "qualche_traccia", nome: "Qualche traccia", esito: "da_verificare" },
      { valore: "evidenti", nome: "Evidenti", esito: "ko" },
    ],
  },
  {
    chiave: "tetto_facciata",
    nome: "Tetto e facciata",
    aiuto: "Se si vedono: crepe, intonaco, gronde.",
    valori: [
      { valore: "buoni", nome: "Buoni", esito: "ok" },
      { valore: "da_sistemare", nome: "Da sistemare", esito: "ko" },
      { valore: "non_visibili", nome: "Non visibili", esito: "da_verificare" },
    ],
  },
  {
    chiave: "luce",
    nome: "Luce ed esposizione",
    aiuto: "Affacci, piano, ore di sole.",
    valori: [
      { valore: "ottima", nome: "Ottima", esito: "ok" },
      { valore: "media", nome: "Media", esito: "da_verificare" },
      { valore: "scarsa", nome: "Scarsa", esito: "ko" },
    ],
  },
  {
    chiave: "rumori",
    nome: "Rumori",
    aiuto: "Strada, vicini, locali, ascensore.",
    valori: [
      { valore: "silenzioso", nome: "Silenzioso", esito: "ok" },
      { valore: "qualche_rumore", nome: "Qualche rumore", esito: "da_verificare" },
      { valore: "rumoroso", nome: "Rumoroso", esito: "ko" },
    ],
  },
  {
    chiave: "parti_comuni",
    nome: "Parti comuni",
    aiuto: "Scale, androne, ascensore, cortile.",
    valori: [
      { valore: "curate", nome: "Curate", esito: "ok" },
      { valore: "da_sistemare", nome: "Da sistemare", esito: "ko" },
      { valore: "non_ci_sono", nome: "Non ci sono", esito: "ok" },
    ],
  },
  {
    chiave: "occupazione",
    nome: "Occupazione",
    aiuto: "Chi ci vive oggi: nessuno, il proprietario, un inquilino o qualcuno senza titolo.",
    valori: [
      { valore: "libero", nome: "Libero", esito: "ok" },
      { valore: "proprietario", nome: "Proprietario", esito: "da_verificare" },
      { valore: "inquilino", nome: "Inquilino", esito: "da_verificare" },
      { valore: "senza_titolo", nome: "Senza titolo", esito: "ko" },
    ],
  },
];

/** Quello che si compila per ogni voce: un valore breve e una nota, tutti e due facoltativi. */
export interface VoceCompilata {
  valore: string | null;
  nota: string;
}
export type VociCompilate = Record<string, VoceCompilata>;

/** Una verifica salvata che non è tra le voci rapide (scritta da Claude o prima di questo modulo). */
export interface AltraVerifica {
  voce: string;
  esito: Esito | null;
  nota: string | null;
}

export interface VerificheLette {
  voci: VociCompilate;
  altre: AltraVerifica[];
}

export function voceDa(chiave: string): VoceRapida | undefined {
  return VOCI.find((v) => v.chiave === chiave);
}

export function valoreDi(voce: VoceRapida, valore: string | null | undefined): ValoreVoce | undefined {
  return valore ? voce.valori.find((v) => v.valore === valore) : undefined;
}

export function eEsito(valore: unknown): valore is Esito {
  return typeof valore === "string" && (ESITI as readonly string[]).includes(valore);
}

function testoPulito(valore: unknown, massimo: number): string | null {
  if (typeof valore !== "string") return null;
  const pulito = valore.trim();
  return pulito ? pulito.slice(0, massimo) : null;
}

function oggetto(valore: unknown): valore is Record<string, unknown> {
  return typeof valore === "object" && valore !== null && !Array.isArray(valore);
}

/** Una voce della check list rapida salvata da questo modulo (si riconosce dalla chiave). */
function eVoceRapida(elemento: unknown): boolean {
  return oggetto(elemento) && typeof elemento.chiave === "string" && voceDa(elemento.chiave) !== undefined;
}

/** Tutte le voci vuote: lo stato di partenza del modulo. */
export function vociVuote(): VociCompilate {
  return Object.fromEntries(VOCI.map((v) => [v.chiave, { valore: null, nota: "" }]));
}

/**
 * Le verifiche salvate (jsonb, [{chiave, voce, valore, esito, nota}]): le voci rapide per chiave,
 * le altre così come sono. Un valore che non è più tra quelli della voce si legge come mancante.
 */
export function leggiVerifiche(salvate: unknown): VerificheLette {
  const voci = vociVuote();
  const altre: AltraVerifica[] = [];
  if (!Array.isArray(salvate)) return { voci, altre };
  for (const elemento of salvate) {
    if (!oggetto(elemento)) continue;
    const voce = typeof elemento.chiave === "string" ? voceDa(elemento.chiave) : undefined;
    if (voce) {
      const valore = typeof elemento.valore === "string" ? (valoreDi(voce, elemento.valore)?.valore ?? null) : null;
      voci[voce.chiave] = { valore, nota: testoPulito(elemento.nota, MASSIMO_NOTA_VOCE) ?? "" };
      continue;
    }
    const nome = testoPulito(elemento.voce, 200);
    if (nome) altre.push({ voce: nome, esito: eEsito(elemento.esito) ? elemento.esito : null, nota: testoPulito(elemento.nota, 2000) });
  }
  return { voci, altre };
}

/** Le voci compilate lette dai campi del modulo (valore_<chiave>, nota_<chiave>). */
export function compilateDa(campi: Readonly<Record<string, unknown>>): VociCompilate {
  const voci = vociVuote();
  for (const voce of VOCI) {
    const valore = campi[`valore_${voce.chiave}`];
    const nota = campi[`nota_${voce.chiave}`];
    voci[voce.chiave] = {
      valore: typeof valore === "string" ? (valoreDi(voce, valore)?.valore ?? null) : null,
      nota: testoPulito(nota, MASSIMO_NOTA_VOCE) ?? "",
    };
  }
  return voci;
}

/**
 * Le verifiche da salvare: prima le voci rapide compilate, nell'ordine della check list, con
 * l'esito che viene dal valore; poi le altre già salvate, intatte, così non si perde ciò che ha
 * scritto qualcun altro (Claude, o un sopralluogo di prima).
 */
export function unisciVerifiche(salvate: unknown, compilate: Readonly<VociCompilate>): Record<string, unknown>[] {
  const rapide: Record<string, unknown>[] = [];
  for (const voce of VOCI) {
    const compilata = compilate[voce.chiave];
    if (!compilata) continue;
    const valore = valoreDi(voce, compilata.valore);
    const nota = testoPulito(compilata.nota, MASSIMO_NOTA_VOCE);
    if (!valore && !nota) continue;
    rapide.push({
      chiave: voce.chiave,
      voce: voce.nome,
      ...(valore ? { valore: valore.valore, esito: valore.esito } : {}),
      ...(nota ? { nota } : {}),
    });
  }
  const altre = Array.isArray(salvate) ? salvate.filter((e): e is Record<string, unknown> => oggetto(e) && !eVoceRapida(e)) : [];
  return [...rapide, ...altre];
}

export interface ContoVerifiche {
  /** Voci rapide con un valore. */
  compilate: number;
  totale: number;
  /** Voci con esito «ko» o «da_verificare», comprese le altre (come le conta la scheda immobile). */
  daGuardare: number;
  /** Di quelle, le «ko». */
  daSistemare: number;
}

export function contaVerifiche(lette: VerificheLette): ContoVerifiche {
  let compilate = 0;
  let daGuardare = 0;
  let daSistemare = 0;
  const conta = (esito: Esito | null) => {
    if (esito === "ko" || esito === "da_verificare") daGuardare += 1;
    if (esito === "ko") daSistemare += 1;
  };
  for (const voce of VOCI) {
    const valore = valoreDi(voce, lette.voci[voce.chiave]?.valore);
    if (!valore) continue;
    compilate += 1;
    conta(valore.esito);
  }
  for (const altra of lette.altre) conta(altra.esito);
  return { compilate, totale: VOCI.length, daGuardare, daSistemare };
}

// ─── Giudizio e stato ─────────────────────────────────────────────────────────────────────

export const GIUDIZI = ["promosso", "dubbio", "bocciato"] as const;
export type Giudizio = (typeof GIUDIZI)[number];

export const NOMI_GIUDIZI: Record<Giudizio, { nome: string; descrizione: string; tono: Tono }> = {
  promosso: { nome: "Promosso", descrizione: "Vale la pena andare avanti.", tono: "positivo" },
  dubbio: { nome: "Dubbio", descrizione: "Serve un altro sguardo o un tecnico.", tono: "attenzione" },
  bocciato: { nome: "Bocciato", descrizione: "Non fa per noi.", tono: "negativo" },
};

export function eGiudizio(valore: unknown): valore is Giudizio {
  return typeof valore === "string" && (GIUDIZI as readonly string[]).includes(valore);
}

export const STATI = ["in_corso", "concluso"] as const;
export type StatoSopralluogo = (typeof STATI)[number];

// ─── Orari ────────────────────────────────────────────────────────────────────────────────

const DATA_ORA_LOCALE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2})?$/;

function istante(valore: string): number | null {
  // Il valore del campo data e ora non ha fuso: si legge come UTC, tanto conta la differenza.
  const ms = Date.parse(DATA_ORA_LOCALE.test(valore) ? `${valore}Z` : valore);
  return Number.isNaN(ms) ? null : ms;
}

/**
 * Minuti tra inizio e fine: due istanti ISO, o due valori del campo data e ora
 * ('AAAA-MM-GGTHH:MM'). null se ne manca uno: la durata è mancante, non zero.
 */
export function minutiTra(inizio: string | null | undefined, fine: string | null | undefined): number | null {
  if (!inizio || !fine) return null;
  const da = istante(inizio);
  const a = istante(fine);
  if (da === null || a === null) return null;
  return Math.round((a - da) / 60_000);
}

/** «45 min», «1 h 05 min», «2 h»; «—» se la durata manca. */
export function testoDurata(minuti: number | null): string {
  if (minuti === null || minuti < 0) return ASSENTE;
  if (minuti < 60) return `${minuti} min`;
  const ore = Math.floor(minuti / 60);
  const resto = minuti % 60;
  return resto === 0 ? `${ore} h` : `${ore} h ${String(resto).padStart(2, "0")} min`;
}

// ─── Chi c'era ────────────────────────────────────────────────────────────────────────────

/** I nomi scritti in «Chi c'era», separati da virgole, punti e virgola o a capo. */
export function separaPresenti(testo: string | null | undefined): string[] {
  if (!testo) return [];
  return testo
    .split(/[,;\n]+/)
    .map((nome) => nome.trim())
    .filter(Boolean);
}

function chiaveNome(nome: string): string {
  return nome.toLocaleLowerCase("it").replace(/\s+/g, " ").trim();
}

export function contienePresente(testo: string, nome: string): boolean {
  const chiave = chiaveNome(nome);
  return separaPresenti(testo).some((p) => chiaveNome(p) === chiave);
}

/** Aggiunge il nome a «Chi c'era», o lo toglie se c'è già (un tocco sul suggerimento). */
export function alternaPresente(testo: string, nome: string): string {
  const pulito = nome.trim();
  if (!pulito) return testo;
  const presenti = separaPresenti(testo);
  const chiave = chiaveNome(pulito);
  const altri = presenti.filter((p) => chiaveNome(p) !== chiave);
  const nuovi = altri.length === presenti.length ? [...presenti, pulito] : altri;
  return nuovi.join(", ").slice(0, MASSIMO_PRESENTI);
}

/** I nomi da proporre con un tocco: chi fa il sopralluogo, i soci, le persone dell'immobile. */
export function suggerimentiPresenti(nomi: readonly (string | null | undefined)[], massimo = 10): string[] {
  const visti = new Set<string>();
  const scelti: string[] = [];
  for (const nome of nomi) {
    const pulito = nome?.trim();
    if (!pulito || pulito.length > 80) continue;
    const chiave = chiaveNome(pulito);
    if (visti.has(chiave)) continue;
    visti.add(chiave);
    scelti.push(pulito);
    if (scelti.length >= massimo) break;
  }
  return scelti;
}

// ─── Foto ─────────────────────────────────────────────────────────────────────────────────

/** Il titolo di una foto nei documenti dell'immobile: «Sopralluogo del 10/12/2026 · foto 3». */
export function titoloFoto(giorno: string, numero: number): string {
  return `Sopralluogo del ${formatoData(giorno)} · foto ${Math.max(1, Math.trunc(numero))}`;
}

/** Tentativi automatici per ogni foto prima di chiedere «Riprova». */
export const TENTATIVI_AUTOMATICI = 4;

/** L'attesa prima del tentativo n (1, 2, 3…): 3, 6, 12 secondi… al massimo un minuto. */
export function attesaTentativo(n: number): number {
  return Math.min(60_000, 3000 * 2 ** Math.max(0, Math.trunc(n) - 1));
}

export const STATI_FOTO = ["preparazione", "attesa", "invio", "conferma", "fatta", "errore"] as const;
export type StatoFoto = (typeof STATI_FOTO)[number];

export interface ContoCoda {
  totale: number;
  fatte: number;
  /** Ancora da caricare: in preparazione, in attesa, in invio o in conferma. */
  daFare: number;
  errori: number;
}

export function contaCoda(stati: readonly StatoFoto[]): ContoCoda {
  const fatte = stati.filter((s) => s === "fatta").length;
  const errori = stati.filter((s) => s === "errore").length;
  return { totale: stati.length, fatte, errori, daFare: stati.length - fatte - errori };
}

// ─── Nomi dei valori del database ─────────────────────────────────────────────────────────

export const NOMI_CANALI: Record<string, string> = {
  mercato: "Mercato libero",
  asta: "Asta",
  cliente: "Cliente Renovation",
  altro: "Altro",
};

export const NOMI_TIPOLOGIE: Record<string, string> = {
  appartamento: "Appartamento",
  casa: "Casa",
  villa: "Villa",
  locale_commerciale: "Locale commerciale",
  ufficio: "Ufficio",
  magazzino: "Magazzino",
  terreno: "Terreno",
  box: "Box",
  edificio: "Edificio",
  altro: "Altro",
};

export const NOMI_OCCUPAZIONE: Record<string, string> = {
  libero: "Libero",
  libero_al_rogito: "Libero al rogito",
  occupato: "Occupato",
  locato: "Locato",
  da_chiedere: "Da chiedere",
};

export const NOMI_STATI_ANNUNCIO: Record<string, string> = {
  da_chiamare: "Da chiamare",
  da_vedere: "Da vedere",
  da_offrire: "Da offrire",
  offerta_fatta: "Offerta fatta",
  trattativa: "Trattativa",
  archiviato: "Archiviato",
};

export const NOMI_STATI_LOTTO: Record<string, string> = {
  da_studiare: "Da studiare",
  visita_da_chiedere: "Visita da chiedere",
  visita_fissata: "Visita fissata",
  visitato: "Visitato",
  offerta_in_preparazione: "Offerta in preparazione",
  offerta_depositata: "Offerta depositata",
  aggiudicato: "Aggiudicato",
  non_aggiudicato: "Non aggiudicato",
  rinviata: "Rinviata",
  abbandonato: "Abbandonato",
};

/** Il ruolo di una persona sull'immobile; «annuncio» è chi chiamare scritto nell'annuncio. */
export const NOMI_RUOLI_CONTATTO: Record<string, string> = {
  annuncio: "Contatto dell'annuncio",
  agente: "Agente",
  venditore: "Venditore",
  proprietario: "Proprietario",
  custode: "Custode",
  delegato: "Delegato",
  notaio: "Notaio",
  impresa: "Impresa",
  impiantista: "Impiantista",
  tecnico: "Tecnico",
  direttore_lavori: "Direttore dei lavori",
  investitore: "Investitore",
  acquirente: "Acquirente",
  cliente: "Cliente",
  partner: "Partner",
  altro: "Altro",
};
