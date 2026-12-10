// La rubrica: categorie, tipi dello storico, ruoli dei collegamenti e le regole pure dei recapiti
// (telefono, WhatsApp, email, sito). Stanno in un file senza dipendenze dal server perché le usano
// le pagine, i moduli client, il file del server (src/server/moduli/rubrica.ts) e le prove
// (valori.test.ts). I valori ammessi sono quelli dei vincoli della migrazione 0005: la prova sul
// database (test/db/moduli/rubrica.test.ts) lo controlla, così codice e vincoli non si separano.

// ---------------------------------------------------------------------------------------------
// Persone e società

export const TIPI_CONTATTO = ["persona", "societa"] as const;
export type TipoContatto = (typeof TIPI_CONTATTO)[number];
export const NOMI_TIPI_CONTATTO: Record<TipoContatto, string> = { persona: "Persona", societa: "Società" };

/** Le categorie del vincolo di contatti.categorie, nell'ordine in cui si mostrano: prima quelle di tutti i giorni. */
export const CATEGORIE = [
  "investitore",
  "agente",
  "impresa",
  "impiantista",
  "tecnico",
  "professionista",
  "cliente",
  "socio",
  "venditore",
  "delegato",
  "custode",
  "notaio",
  "fornitore",
  "partner",
  "altro",
] as const;
export type Categoria = (typeof CATEGORIE)[number];

export const NOMI_CATEGORIE: Record<Categoria, string> = {
  investitore: "Investitore",
  agente: "Agente immobiliare",
  impresa: "Impresa",
  impiantista: "Impiantista",
  tecnico: "Tecnico",
  professionista: "Professionista",
  cliente: "Cliente",
  socio: "Socio",
  venditore: "Venditore",
  delegato: "Delegato",
  custode: "Custode",
  notaio: "Notaio",
  fornitore: "Fornitore",
  partner: "Partner",
  altro: "Altro",
};

export const NOMI_CATEGORIE_PLURALI: Record<Categoria, string> = {
  investitore: "Investitori",
  agente: "Agenti immobiliari",
  impresa: "Imprese",
  impiantista: "Impiantisti",
  tecnico: "Tecnici",
  professionista: "Professionisti",
  cliente: "Clienti",
  socio: "Soci",
  venditore: "Venditori",
  delegato: "Delegati",
  custode: "Custodi",
  notaio: "Notai",
  fornitore: "Fornitori",
  partner: "Partner",
  altro: "Altri",
};

/** Le categorie con il filtro rapido sempre in vista in cima all'elenco; le altre compaiono se qualcuno le ha. */
export const CATEGORIE_RAPIDE: readonly Categoria[] = ["investitore", "agente", "impresa", "impiantista", "tecnico", "professionista", "cliente"];

export function eCategoria(valore: string): valore is Categoria {
  return (CATEGORIE as readonly string[]).includes(valore);
}

/** «Agente immobiliare, Venditore»; null se non ha categorie (si mostra «—»). */
export function descriviCategorie(categorie: readonly string[]): string | null {
  const nomi = CATEGORIE.filter((c) => categorie.includes(c)).map((c) => NOMI_CATEGORIE[c]);
  return nomi.length > 0 ? nomi.join(", ") : null;
}

// ---------------------------------------------------------------------------------------------
// Elenco: che cosa mostrare e in che ordine (le chiavi stanno nell'indirizzo)

export const STATI_ELENCO = ["attivi", "archiviati", "tutti"] as const;
export type StatoElenco = (typeof STATI_ELENCO)[number];
export const NOMI_STATI_ELENCO: Record<StatoElenco, string> = { attivi: "In rubrica", archiviati: "Archiviati", tutti: "Tutti" };

export const ORDINI = ["nome", "contattato", "aggiornato", "creato"] as const;
export type OrdineRubrica = (typeof ORDINI)[number];

/** Il verso di partenza di ogni ordine: il nome dalla A, le date dalla più recente. */
export function versoPredefinito(ordine: OrdineRubrica): "asc" | "desc" {
  return ordine === "nome" ? "asc" : "desc";
}

// ---------------------------------------------------------------------------------------------
// Storico dei contatti

export const TIPI_STORICO = ["chiamata", "messaggio", "email", "incontro", "sopralluogo", "nota"] as const;
export type TipoStorico = (typeof TIPI_STORICO)[number];
export const NOMI_TIPI_STORICO: Record<TipoStorico, string> = {
  chiamata: "Chiamata",
  messaggio: "Messaggio",
  email: "Email",
  incontro: "Incontro",
  sopralluogo: "Sopralluogo",
  nota: "Nota",
};

/** Il messaggio dopo «Aggiungi allo storico», con l'accordo giusto. */
export const AGGIUNTO_STORICO: Record<TipoStorico, string> = {
  chiamata: "Chiamata aggiunta allo storico.",
  messaggio: "Messaggio aggiunto allo storico.",
  email: "Email aggiunta allo storico.",
  incontro: "Incontro aggiunto allo storico.",
  sopralluogo: "Sopralluogo aggiunto allo storico.",
  nota: "Nota aggiunta allo storico.",
};

export function eTipoStorico(valore: string): valore is TipoStorico {
  return (TIPI_STORICO as readonly string[]).includes(valore);
}

const DATA_ORA = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2}))?$/;

/**
 * Data e ora del campo «Quando» (datetime-local, ora di Roma: «2026-12-10T15:30»): vera se è un
 * giorno e un'ora che esistono (niente 31 aprile né 25:00) e dal 2000 in poi.
 */
export function dataOraValida(valore: string): boolean {
  const parti = DATA_ORA.exec(valore);
  if (!parti) return false;
  const [anno, mese, giorno, ore, minuti] = parti.slice(1, 6).map(Number) as [number, number, number, number, number];
  if (anno < 2000 || mese < 1 || mese > 12 || ore > 23 || minuti > 59) return false;
  const giorni = new Date(Date.UTC(anno, mese, 0)).getUTCDate();
  return giorno >= 1 && giorno <= giorni;
}

// ---------------------------------------------------------------------------------------------
// Collegamenti con immobili, operazioni e cantieri

export const RUOLI_COLLEGAMENTO = [
  "agente",
  "venditore",
  "proprietario",
  "delegato",
  "custode",
  "notaio",
  "impresa",
  "impiantista",
  "tecnico",
  "direttore_lavori",
  "investitore",
  "acquirente",
  "cliente",
  "partner",
  "altro",
] as const;
export type RuoloCollegamento = (typeof RUOLI_COLLEGAMENTO)[number];

export const NOMI_RUOLI_COLLEGAMENTO: Record<RuoloCollegamento, string> = {
  agente: "Agente",
  venditore: "Venditore",
  proprietario: "Proprietario",
  delegato: "Delegato",
  custode: "Custode",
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

export function eRuoloCollegamento(valore: string): valore is RuoloCollegamento {
  return (RUOLI_COLLEGAMENTO as readonly string[]).includes(valore);
}

/** La categoria in rubrica → il ruolo più probabile quando si collega la persona a qualcosa. */
const RUOLO_DA_CATEGORIA: Partial<Record<Categoria, RuoloCollegamento>> = {
  agente: "agente",
  venditore: "venditore",
  delegato: "delegato",
  custode: "custode",
  notaio: "notaio",
  impresa: "impresa",
  impiantista: "impiantista",
  tecnico: "tecnico",
  investitore: "investitore",
  socio: "investitore",
  cliente: "cliente",
  partner: "partner",
};

/** Il ruolo proposto collegando una persona: quello della sua prima categoria che ne ha uno. */
export function ruoloSuggerito(categorie: readonly string[]): RuoloCollegamento | undefined {
  for (const categoria of categorie) {
    if (!eCategoria(categoria)) continue;
    const ruolo = RUOLO_DA_CATEGORIA[categoria];
    if (ruolo) return ruolo;
  }
  return undefined;
}

/** A che cosa si collega una persona (e a che cosa si riferisce una voce dello storico). */
export const DESTINAZIONI = ["bene", "operazione", "cantiere"] as const;
export type Destinazione = (typeof DESTINAZIONI)[number];
export const NOMI_DESTINAZIONI: Record<Destinazione, string> = { bene: "Immobile", operazione: "Operazione", cantiere: "Cantiere" };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

/** Un identificativo valido (la stessa regola di z.uuid()): si controlla prima di ogni query. */
export function eUuid(valore: unknown): valore is string {
  return typeof valore === "string" && UUID.test(valore);
}

/** «bene:<id>» nei moduli (una sola scelta tra immobili, operazioni e cantieri). */
export function scriviDestinazione(tipo: Destinazione, id: string): string {
  return `${tipo}:${id}`;
}

/** Il contrario di scriviDestinazione; null se il valore non è una destinazione valida. */
export function leggiDestinazione(valore: unknown): { tipo: Destinazione; id: string } | null {
  if (typeof valore !== "string") return null;
  const parti = valore.split(":");
  if (parti.length !== 2) return null;
  const [tipo, id] = parti;
  const scelto = DESTINAZIONI.find((d) => d === tipo);
  return scelto && eUuid(id) ? { tipo: scelto, id } : null;
}

/** L'indirizzo della scheda di un immobile, di un'operazione o di un cantiere. */
export function schedaDi(tipo: Destinazione, id: string): string {
  return tipo === "bene" ? `/immobili/${id}` : tipo === "operazione" ? `/operazioni/${id}` : `/cantieri/${id}`;
}

/**
 * Da dove viene un collegamento che nessuno ha scritto a mano: lo dicono i dati degli altri
 * moduli (l'agente di un annuncio, il delegato di un lotto, l'investitore di una posizione…).
 */
export const FONTI_LEGAME = [
  "annuncio",
  "delegato",
  "custode",
  "posizione",
  "acquirente",
  "assegnazione",
  "committente",
  "preventivo",
  "pagamenti",
  "cliente_renovation",
  "partner",
  "incarico",
  "fattura",
] as const;
export type FonteLegame = (typeof FONTI_LEGAME)[number];

export const NOMI_FONTI_LEGAME: Record<FonteLegame, string> = {
  annuncio: "Contatto dell'annuncio",
  delegato: "Delegato alla vendita",
  custode: "Custode",
  posizione: "Posizione",
  acquirente: "Acquirente",
  assegnazione: "Assegnato al cantiere",
  committente: "Committente",
  preventivo: "Preventivo",
  pagamenti: "Pagamenti",
  cliente_renovation: "Cliente Ragoni Renovation",
  partner: "Ha segnalato il cliente",
  incarico: "Incarico Renovation",
  fattura: "Fattura",
};

/** Dove porta un legame: un immobile, un'operazione, un cantiere, un'altra persona, una fattura o un cliente Renovation. */
export type TipoLegame = Destinazione | "contatto" | "fattura" | "renovation";

/** Un legame che dicono gli altri moduli: la riga che lo crea (riferimento) e la cosa a cui porta (destinazione). */
export interface Legame {
  fonte: FonteLegame;
  tipo: TipoLegame;
  destinazioneId: string;
  /** La riga dell'altro modulo: il lotto, la posizione, l'unità venduta, il preventivo, la fattura… */
  riferimentoId: string;
  codice: string | null;
  nome: string;
  /** Lo stato tecnico della riga («da_offrire»): si mostra con parolaStato. */
  stato: string | null;
  importo: number | null;
  data: string | null;
  /** Il dato in più della fonte: ruolo nel cantiere, formula, tribunale e RGE, numero del preventivo… */
  dettaglio: string | null;
}

/** I legami raggruppati come si leggono nella scheda. */
export const GRUPPI_LEGAMI: readonly { chiave: string; titolo: string; fonti: readonly FonteLegame[] }[] = [
  { chiave: "immobili", titolo: "Immobili e aste", fonti: ["annuncio", "delegato", "custode"] },
  { chiave: "operazioni", titolo: "Operazioni", fonti: ["posizione", "acquirente"] },
  { chiave: "cantieri", titolo: "Cantieri", fonti: ["assegnazione", "committente", "preventivo", "pagamenti"] },
  { chiave: "renovation", titolo: "Ragoni Renovation", fonti: ["cliente_renovation", "partner", "incarico"] },
  { chiave: "fatture", titolo: "Fatture", fonti: ["fattura"] },
];

/**
 * La pagina giusta per un legame: il lotto all'asta, la posizione dell'investitore, la vendita
 * dell'unità, il preventivo, i pagamenti del cantiere, la persona segnalata, la fattura
 * (lo stesso indirizzo della ricerca globale); altrimenti la scheda della destinazione.
 * null se non c'è una pagina (il cliente Renovation, che non ha ancora un modulo).
 */
export function indirizzoLegame(legame: Pick<Legame, "fonte" | "tipo" | "destinazioneId" | "riferimentoId">): string | null {
  const { fonte, tipo, destinazioneId, riferimentoId } = legame;
  switch (fonte) {
    case "delegato":
    case "custode":
      return `/aste/${riferimentoId}`;
    case "posizione":
      return `/investitori/posizioni/${riferimentoId}`;
    case "acquirente":
      return `/operazioni/${destinazioneId}/vendite/${riferimentoId}`;
    case "preventivo":
      return `/cantieri/${destinazioneId}/preventivi/${riferimentoId}`;
    case "pagamenti":
      return `/cantieri/${destinazioneId}/pagamenti`;
    case "partner":
      return `/rubrica/${destinazioneId}`;
    case "fattura":
      return `/fatture/${riferimentoId}`;
    default:
      return tipo === "bene" || tipo === "operazione" || tipo === "cantiere" ? schedaDi(tipo, destinazioneId) : null;
  }
}

// ---------------------------------------------------------------------------------------------
// Recapiti da toccare

const CARATTERI_TELEFONO = /^\+?[\d\s().\-/]+$/;

/**
 * Un numero di telefono che si può chiamare: solo cifre, spazi e i segni dei numeri (+ all'inizio,
 * parentesi, punto, trattino, barra), da 6 a 15 cifre come per collegamentoTelefono (_parti/valori.ts).
 * Si controlla nel modulo, così ogni numero salvato diventa un collegamento tel:.
 */
export function telefonoValido(telefono: string): boolean {
  const pulito = telefono.trim();
  if (!CARATTERI_TELEFONO.test(pulito)) return false;
  const cifre = pulito.replace(/\D/g, "").length;
  return cifre >= 6 && cifre <= 15;
}

/**
 * Il numero per WhatsApp, internazionale e senza «+» (393331234567); null se non è un numero
 * WhatsApp sicuro. Un numero italiano senza prefisso vale solo se è un cellulare (3xx, 9 o 10
 * cifre); con +39 lo stesso, perché i fissi (+39 0…) non hanno WhatsApp; gli altri paesi con il
 * prefisso scritto (+ o 00), da 8 a 15 cifre. Meglio nessun pulsante che uno che apre la chat
 * di qualcun altro.
 */
export function numeroWhatsApp(telefono: string | null | undefined): string | null {
  if (!telefono) return null;
  const pulito = telefono.trim();
  if (!CARATTERI_TELEFONO.test(pulito)) return null;
  let cifre = pulito.replace(/\D/g, "");
  let internazionale = pulito.startsWith("+");
  if (!internazionale && cifre.startsWith("00")) {
    cifre = cifre.slice(2);
    internazionale = true;
  }
  if (!internazionale) {
    if (!/^3\d{8,9}$/.test(cifre)) return null;
    cifre = `39${cifre}`;
  }
  if (cifre.startsWith("39")) return /^393\d{8,9}$/.test(cifre) ? cifre : null;
  if (cifre.startsWith("0") || cifre.length < 8 || cifre.length > 15) return null;
  return cifre;
}

/** Il collegamento wa.me che apre la chat; null se il numero non va bene (numeroWhatsApp). */
export function collegamentoWhatsApp(telefono: string | null | undefined): string | null {
  const numero = numeroWhatsApp(telefono);
  return numero ? `https://wa.me/${numero}` : null;
}

const EMAIL = /^[^\s@<>()[\]\\,;:"]+@[^\s@<>()[\]\\,;:"]+\.[^\s@<>()[\]\\,;:"]+$/;

/** mailto: per un'email che sembra vera; null altrimenti (si mostra il testo com'è). */
export function collegamentoEmail(email: string | null | undefined): string | null {
  if (!email) return null;
  const pulita = email.trim();
  return EMAIL.test(pulita) ? `mailto:${pulita}` : null;
}

/**
 * Il collegamento a un sito o a un profilo: solo http e https. «www.esempio.it» scritto senza
 * https:// (dati vecchi o importati) diventa https://www.esempio.it; il resto resta testo.
 */
export function collegamentoWeb(indirizzo: string | null | undefined): string | null {
  if (!indirizzo) return null;
  const pulito = indirizzo.trim();
  const completo = /^https?:\/\//i.test(pulito) ? pulito : /^[\w-]+(\.[\w-]+)+([/?#]\S*)?$/.test(pulito) ? `https://${pulito}` : null;
  if (!completo) return null;
  try {
    const url = new URL(completo);
    return url.protocol === "https:" || url.protocol === "http:" ? url.toString() : null;
  } catch {
    return null;
  }
}

// ---------------------------------------------------------------------------------------------
// Dati riservati: come si mostrano

/** L'IBAN coperto, con le sole ultime quattro cifre (quelle che il database tiene in chiaro). */
export function mascheraIban(finale: string | null): string {
  return finale ? `•••• •••• ${finale}` : "•••• •••• ••••";
}

/** L'IBAN in gruppi da quattro, come sul conto: «IT60 X054 2811 1010 0000 0123 456». */
export function formattaIban(iban: string): string {
  return iban.replace(/\s+/g, "").toUpperCase().replace(/(.{4})(?=.)/g, "$1 ");
}

// ---------------------------------------------------------------------------------------------
// Testi

/** Lo stato tecnico di un'altra tabella («da_offrire») come si legge: «Da offrire». */
export function parolaStato(stato: string | null): string | null {
  if (!stato) return null;
  const parole = stato.replaceAll("_", " ").trim();
  return parole ? parole.charAt(0).toUpperCase() + parole.slice(1) : null;
}

/** «1 contatto», «3 contatti». */
export function quanti(numero: number, [uno, piu]: readonly [string, string]): string {
  return `${numero.toLocaleString("it-IT")} ${numero === 1 ? uno : piu}`;
}
