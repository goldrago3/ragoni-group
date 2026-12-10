// I valori della cassa, comuni alle pagine, ai moduli che girano nel browser e al server: tipi di
// movimento e di salvadanaio, voci del consuntivo, nomi leggibili, quali campi chiede ogni tipo di
// movimento, dove si torna dopo un comando. Niente dati e niente database qui: i conti stanno nel
// motore (@/conti), i vincoli nel database (migrazione 0007), e le prove controllano che i valori
// scritti qui coincidano con quelli dei vincoli.
import { eDataIso, TIPI_MOVIMENTO, type TipoMovimento } from "@/conti";
import { formatoNumero } from "@/lib/formato";
import type { GruppoOpzioni, Opzione, Tono } from "@/ui";

export { TIPI_MOVIMENTO, type TipoMovimento };

// ---------------------------------------------------------------------------------------------
// Movimenti

export const NOMI_TIPI: Record<TipoMovimento, string> = {
  versamento: "Versamento",
  restituzione: "Restituzione",
  spesa: "Spesa",
  incasso: "Incasso",
  spostamento: "Spostamento",
};

/** Una riga per tipo, sotto la scelta nel modulo: che cosa succede ai soldi. */
export const DESCRIZIONI_TIPI: Record<TipoMovimento, string> = {
  versamento: "Una persona mette soldi sul conto comune.",
  restituzione: "Soldi che tornano a una persona: escono dal conto.",
  spesa: "Un pagamento: esce dal conto, oppure è pagato di tasca.",
  incasso: "Soldi che entrano: vendite, caparre, rimborsi.",
  spostamento: "Da un salvadanaio a un altro: la banca non cambia.",
};

/** Il colore dell'etichetta del tipo: verde se i soldi entrano, rosso se escono, neutro se si spostano. */
export const TONI_TIPI: Record<TipoMovimento, Tono> = {
  versamento: "positivo",
  restituzione: "negativo",
  spesa: "negativo",
  incasso: "positivo",
  spostamento: "neutro",
};

/** Come è pagato: dal conto, di tasca (prestito all'operazione) o non ancora (impegno, «bloccato»). */
export const PAGAMENTI = ["banca", "tasca", "previsto"] as const;
export type Pagamento = (typeof PAGAMENTI)[number];

/** Le voci dei movimenti: le stesse del Calcolo ROI, per il consuntivo (vincolo di movimenti.voce). */
export const VOCI = [
  "acquisto",
  "imposte",
  "provvigione_acquisto",
  "notaio",
  "oneri_asta",
  "opere",
  "imprevisti",
  "tecnico",
  "condominio",
  "comune_catasto",
  "mutuo",
  "utenze",
  "assicurazione",
  "avvocato",
  "staging",
  "provvigione_vendita",
  "interessi",
  "compenso_gestione",
  "caparra",
  "vendita",
  "cessione_preliminare",
  "rimborso",
  "altro",
] as const;
export type Voce = (typeof VOCI)[number];

export const NOMI_VOCI: Record<Voce, string> = {
  acquisto: "Prezzo d'acquisto",
  imposte: "Imposte",
  provvigione_acquisto: "Provvigione d'acquisto",
  notaio: "Notaio",
  oneri_asta: "Oneri d'asta",
  opere: "Opere",
  imprevisti: "Imprevisti",
  tecnico: "Tecnico e pratiche",
  condominio: "Condominio",
  comune_catasto: "Comune e catasto",
  mutuo: "Mutuo",
  utenze: "Utenze e volture",
  assicurazione: "Assicurazione",
  avvocato: "Avvocato",
  staging: "Staging, render e pulizie",
  provvigione_vendita: "Provvigione di vendita",
  interessi: "Interessi",
  compenso_gestione: "Compenso di gestione",
  caparra: "Caparra",
  vendita: "Vendita",
  cessione_preliminare: "Cessione del preliminare",
  rimborso: "Rimborso",
  altro: "Altro",
};

/** Le voci a gruppi, nell'ordine di un'operazione: si trovano prima in una tendina lunga. */
export const GRUPPI_VOCI: readonly { gruppo: string; voci: readonly Voce[] }[] = [
  { gruppo: "Acquisto", voci: ["acquisto", "imposte", "provvigione_acquisto", "notaio", "oneri_asta", "caparra"] },
  { gruppo: "Lavori", voci: ["opere", "imprevisti", "tecnico"] },
  {
    gruppo: "Gestione",
    voci: ["condominio", "comune_catasto", "utenze", "assicurazione", "avvocato", "staging", "mutuo", "interessi", "compenso_gestione"],
  },
  { gruppo: "Vendita", voci: ["vendita", "cessione_preliminare", "provvigione_vendita"] },
  { gruppo: "Altro", voci: ["rimborso", "altro"] },
];

export const OPZIONI_VOCI: GruppoOpzioni[] = GRUPPI_VOCI.map(({ gruppo, voci }) => ({
  gruppo,
  opzioni: voci.map((voce) => ({ valore: voce, etichetta: NOMI_VOCI[voce] })),
}));

export function eVoce(valore: unknown): valore is Voce {
  return typeof valore === "string" && (VOCI as readonly string[]).includes(valore);
}

/** Il filtro «Mostra» dell'elenco dei movimenti. */
export const FILTRI_SOLO = ["in_banca", "fuori_banca", "previsti"] as const;
export type FiltroSolo = (typeof FILTRI_SOLO)[number];
export const NOMI_FILTRI_SOLO: Record<FiltroSolo, string> = {
  in_banca: "Solo quelli che toccano la banca",
  fuori_banca: "Solo le spese di tasca (prestiti)",
  previsti: "Solo i previsti (non ancora pagati)",
};

/** Il documento allegato a un movimento: i tipi dell'archivio che servono qui. */
export const TIPI_DOCUMENTO_MOVIMENTO = ["ricevuta", "fattura", "contratto", "altro"] as const;
export type TipoDocumentoMovimento = (typeof TIPI_DOCUMENTO_MOVIMENTO)[number];
export const NOMI_TIPI_DOCUMENTO_MOVIMENTO: Record<TipoDocumentoMovimento, string> = {
  ricevuta: "Ricevuta o contabile",
  fattura: "Fattura",
  contratto: "Contratto",
  altro: "Altro",
};

/**
 * Il file più grande che si manda: il limite dei moduli del server è 4 MB (next.config,
 * bodySizeLimit) per tutto il modulo, file e campi insieme; 64 kB restano per i campi. Oltre,
 * Next rifiuterebbe il modulo prima dell'azione, senza un messaggio chiaro: lo si ferma prima.
 */
export const DIMENSIONE_MASSIMA_FILE = 4 * 1024 * 1024 - 64 * 1024;

// ---------------------------------------------------------------------------------------------
// Salvadanai

export const TIPI_SALVADANAIO = ["persona", "operazione", "generale"] as const;
export type TipoSalvadanaio = (typeof TIPI_SALVADANAIO)[number];

export const NOMI_TIPI_SALVADANAIO: Record<TipoSalvadanaio, string> = {
  persona: "Persona",
  operazione: "Operazione",
  generale: "Generale",
};

export const DESCRIZIONI_TIPI_SALVADANAIO: Record<TipoSalvadanaio, string> = {
  persona: "I soldi di una persona non ancora messi in un'operazione.",
  operazione: "I soldi di un'operazione: entrano con versamenti e spostamenti, escono con le spese.",
  generale: "Un fondo che non è di una persona né di un'operazione, per esempio le spese della banca.",
};

/** Quello che serve per dare un nome a un salvadanaio. */
export interface SalvadanaioDaNominare {
  tipo: TipoSalvadanaio;
  nome: string;
  contatto_nome?: string | null;
  operazione_codice?: string | null;
  operazione_nome?: string | null;
}

/**
 * Il nome che si mostra: per un'operazione codice e nome dell'immobile («ML-031 · Città - Via 1»),
 * uguali in tutto il gestionale; per una persona il nome in rubrica; per gli altri il nome scritto.
 */
export function nomeSalvadanaio(s: SalvadanaioDaNominare): string {
  if (s.tipo === "operazione" && s.operazione_codice) return `${s.operazione_codice} · ${s.operazione_nome ?? s.nome}`;
  if (s.tipo === "persona" && s.contatto_nome) return s.contatto_nome;
  return s.nome;
}

/** Un salvadanaio nelle tendine. */
export interface OpzioneSalvadanaio {
  id: string;
  tipo: TipoSalvadanaio;
  nome: string;
  attivo: boolean;
}

const GRUPPI_SALVADANAI: readonly { tipo: TipoSalvadanaio; gruppo: string }[] = [
  { tipo: "operazione", gruppo: "Operazioni" },
  { tipo: "persona", gruppo: "Persone" },
  { tipo: "generale", gruppo: "Generali" },
];

/**
 * Le opzioni della tendina dei salvadanai, a gruppi. I salvadanai chiusi non si offrono, tranne
 * quelli in `includi` (il movimento che si sta modificando li usa già); `escludi` toglie il
 * salvadanaio di partenza dalla scelta dell'arrivo di uno spostamento.
 */
export function gruppiSalvadanai(
  salvadanai: readonly OpzioneSalvadanaio[],
  { includi = [], escludi }: { includi?: readonly string[]; escludi?: string } = {},
): GruppoOpzioni[] {
  return GRUPPI_SALVADANAI.map(({ tipo, gruppo }) => ({
    gruppo,
    opzioni: salvadanai
      .filter((s) => s.tipo === tipo && s.id !== escludi && (s.attivo || includi.includes(s.id)))
      .map((s): Opzione => ({ valore: s.id, etichetta: s.attivo ? s.nome : `${s.nome} (chiuso)` })),
  })).filter((g) => g.opzioni.length > 0);
}

// ---------------------------------------------------------------------------------------------
// Quali campi chiede un movimento

export interface OpzionePagamento extends Opzione {
  valore: Pagamento;
  descrizione?: string;
}

export interface CampiMovimento {
  etichettaSalvadanaio: string;
  aiutoSalvadanaio: string;
  verso: boolean;
  voce: boolean;
  /** Come è pagato: null = non si chiede (dal conto). */
  pagamento: readonly OpzionePagamento[] | null;
  /** Il pagamento che vale: quello scelto se il tipo lo permette, se no «banca». */
  scelto: Pagamento;
  /** La persona: null = non si chiede. */
  persona: { etichetta: string; aiuto: string } | null;
  /** Versamento o restituzione su un salvadanaio di persona: la persona è quella del salvadanaio. */
  personaDelSalvadanaio: boolean;
}

const BANCA_SPESA: OpzionePagamento = { valore: "banca", etichetta: "Dal conto comune" };
const TASCA: OpzionePagamento = {
  valore: "tasca",
  etichetta: "Di tasca o in contanti",
  descrizione: "Non passa dalla banca: è un prestito di chi l'ha pagata all'operazione.",
};
const PREVISTA: OpzionePagamento = {
  valore: "previsto",
  etichetta: "Non ancora pagata",
  descrizione: "Un impegno: non tocca la banca e resta bloccato nel salvadanaio.",
};
const INCASSATO: OpzionePagamento = { valore: "banca", etichetta: "Già incassato" };
const DA_INCASSARE: OpzionePagamento = {
  valore: "previsto",
  etichetta: "Non ancora incassato",
  descrizione: "Non tocca la banca finché i soldi non arrivano.",
};

/**
 * I campi che servono al tipo scelto: il modulo mostra solo questi. Le regole sono quelle del
 * motore (validaMovimento) e del database: «verso quale salvadanaio» solo per gli spostamenti, la
 * voce solo per spese e incassi, le spese di tasca solo sul salvadanaio di un'operazione e con chi
 * le ha pagate, la persona per versamenti e restituzioni che non sono su un salvadanaio di persona.
 * Il server controlla comunque tutto da capo.
 */
export function campiPerTipo(
  tipo: TipoMovimento | undefined,
  salvadanaio: TipoSalvadanaio | undefined,
  pagamento: Pagamento | undefined,
): CampiMovimento {
  const spostamento = tipo === "spostamento";
  let opzioni: readonly OpzionePagamento[] | null = null;
  if (tipo === "spesa") opzioni = salvadanaio === "operazione" ? [BANCA_SPESA, TASCA, PREVISTA] : [BANCA_SPESA, PREVISTA];
  if (tipo === "incasso") opzioni = [INCASSATO, DA_INCASSARE];
  const effettivo = opzioni?.some((o) => o.valore === pagamento) ? pagamento : "banca";

  let persona: CampiMovimento["persona"] = null;
  const conPersona = tipo === "versamento" || tipo === "restituzione";
  if (conPersona && salvadanaio !== "persona") {
    persona =
      tipo === "versamento"
        ? { etichetta: "Chi versa", aiuto: "I soldi sono di questa persona: contano in «chi ha messo cosa»." }
        : { etichetta: "A chi tornano i soldi", aiuto: "Si tolgono da quanto questa persona ha messo nell'operazione." };
  }
  if (tipo === "spesa" && effettivo === "tasca") {
    persona = { etichetta: "Chi l'ha pagata di tasca", aiuto: "È un prestito di questa persona all'operazione: conta tra i soldi che ha messo." };
  }
  return {
    etichettaSalvadanaio: spostamento ? "Da quale salvadanaio" : "Salvadanaio",
    aiutoSalvadanaio: spostamento ? "Il salvadanaio da cui escono i soldi." : "Di chi sono i soldi: la persona o l'operazione.",
    verso: spostamento,
    voce: tipo === "spesa" || tipo === "incasso",
    pagamento: opzioni,
    scelto: effettivo ?? "banca",
    persona,
    personaDelSalvadanaio: conPersona && salvadanaio === "persona",
  };
}

/** Un importo da rimettere in un campo del modulo: «1.250,50»; vuoto se manca. */
export function testoImporto(valore: number | null | undefined): string {
  return typeof valore === "number" && Number.isFinite(valore) ? formatoNumero(valore, { decimali: 2, minimiDecimali: 2 }) : "";
}

/** Il tipo proposto per un movimento nato da una riga della banca: entra un versamento, esce una spesa. */
export function tipoDaImporto(importo: number): TipoMovimento {
  return importo > 0 ? "versamento" : "spesa";
}

/**
 * I valori proposti per il movimento che nasce da una riga della banca: la data della banca,
 * l'importo senza segno (il segno lo dà il tipo), il tipo dal segno e la descrizione della banca.
 */
export function valoriDaRiga(riga: { data: string; importo: number; descrizione: string }): {
  data: string;
  tipo: TipoMovimento;
  importo: string;
  descrizione: string;
} {
  return { data: riga.data, tipo: tipoDaImporto(riga.importo), importo: testoImporto(Math.abs(riga.importo)), descrizione: riga.descrizione.slice(0, 300) };
}

// ---------------------------------------------------------------------------------------------
// Estratti conto

export const STATI_RIGA = ["da_abbinare", "abbinata", "ignorata"] as const;
export type StatoRiga = (typeof STATI_RIGA)[number];
export const NOMI_STATI_RIGA: Record<StatoRiga, string> = {
  da_abbinare: "Da abbinare",
  abbinata: "Abbinata",
  ignorata: "Ignorata",
};
export const TONI_STATI_RIGA: Record<StatoRiga, Tono> = {
  da_abbinare: "attenzione",
  abbinata: "positivo",
  ignorata: "spento",
};

/** La lettera della colonna, come nei fogli di calcolo: 0 → A, 25 → Z, 26 → AA. */
export function letteraColonna(indice: number): string {
  let resto = Math.max(0, Math.trunc(indice));
  let lettere = "";
  do {
    lettere = String.fromCharCode(65 + (resto % 26)) + lettere;
    resto = Math.floor(resto / 26) - 1;
  } while (resto >= 0);
  return lettere;
}

/** La proposta automatica: stesso importo e data entro questi giorni. */
export const GIORNI_ABBINAMENTO = 3;
/** Nella scelta a mano: i movimenti entro questi giorni dalla riga. */
export const GIORNI_CANDIDATI = 30;
/** Un estratto più lungo si divide per periodo: oltre, l'anteprima e l'abbinamento diventano lenti. */
export const RIGHE_MASSIME_ESTRATTO = 10_000;

// ---------------------------------------------------------------------------------------------
// Dove tornare

/**
 * Dove tornare dopo un comando: solo pagine della cassa (il valore arriva dal modulo, quindi da
 * chiunque). Tutto il resto, indirizzi di altri siti e trucchi compresi, porta al ripiego.
 */
export function ritornoCassa(torna: string | null | undefined, ripiego = "/cassa"): string {
  if (!torna || torna.length > 300) return ripiego;
  if (!/^\/cassa(?:[/?#]|$)/.test(torna)) return ripiego;
  if (torna.includes("//") || /[\\\p{Cc}]/u.test(torna)) return ripiego;
  return torna;
}

/** Un identificativo (uuid) scritto bene: quelli che arrivano dall'indirizzo si controllano prima di chiedere al database. */
export function eUuid(valore: unknown): valore is string {
  return typeof valore === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(valore);
}

/** Una data 'AAAA-MM-GG' dall'indirizzo (filtri), o undefined: il resto si ignora. */
export function dataDaFiltro(valore: string | undefined): string | undefined {
  return valore && /^\d{4}-\d{2}-\d{2}$/.test(valore) && eDataIso(valore) ? valore : undefined;
}
