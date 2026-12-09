// Dati inventati per il campionario: indirizzi, codici e importi verosimili, nessuna persona vera.
// Le date sono contate da oggi, così le scadenze del campionario restano sempre «vive».
import { adesso, dataIso } from "@/lib/formato";
import type { Tono } from "@/ui";

/** Il giorno 'AAAA-MM-GG' a `giorni` da oggi (negativo = nel passato). */
export function giorno(giorni: number): string {
  return dataIso(new Date(adesso().getTime() + giorni * 86_400_000));
}

export const UTENTE_DI_PROVA = { nome: "Giulia Serra", ruolo: "amministratore" } as const;

// ---------- Pipeline del mercato libero ----------

export const STATI_PIPELINE = {
  nuovo: { etichetta: "Nuovo", tono: "neutro" },
  "da-visitare": { etichetta: "Da visitare", tono: "neutro" },
  visitato: { etichetta: "Visitato", tono: "neutro" },
  offerta: { etichetta: "Offerta fatta", tono: "attenzione" },
  trattativa: { etichetta: "In trattativa", tono: "attenzione" },
  acquistato: { etichetta: "Acquistato", tono: "positivo" },
  scartato: { etichetta: "Scartato", tono: "spento" },
} as const satisfies Record<string, { etichetta: string; tono: Tono }>;

export type StatoPipeline = keyof typeof STATI_PIPELINE;

export interface ImmobilePipeline {
  codice: string;
  indirizzo: string;
  zona: string;
  tipologia: string;
  mq: number;
  piano: string;
  stato: StatoPipeline;
  prezzo: number;
  /** Prezzo massimo per stare nel ROI obiettivo (dal motore dei conti); null se mancano i dati. */
  max: number | null;
  /** Prezzo oltre il quale non regge nemmeno il ROI minimo. */
  limite: number | null;
  aggiornato: string;
  fonte: string;
}

export const ZONE = ["Marina", "Castello", "Stampace", "Villanova", "Bonaria", "San Benedetto", "Poetto", "Quartu Sant'Elena", "Selargius"] as const;

export const PIPELINE: readonly ImmobilePipeline[] = [
  { codice: "ML-031", indirizzo: "Cagliari - Via Esempio 12", zona: "Marina", tipologia: "Trilocale", mq: 85, piano: "2°", stato: "trattativa", prezzo: 189_000, max: 172_000, limite: 181_000, aggiornato: giorno(-2), fonte: "Idealista" },
  { codice: "ML-032", indirizzo: "Cagliari - Vico Modello 3", zona: "Castello", tipologia: "Bilocale", mq: 52, piano: "3°", stato: "da-visitare", prezzo: 118_000, max: 124_000, limite: 131_000, aggiornato: giorno(0), fonte: "Agenzia" },
  { codice: "ML-033", indirizzo: "Cagliari - Via Campione 7", zona: "Stampace", tipologia: "Quadrilocale", mq: 112, piano: "1°", stato: "visitato", prezzo: 214_000, max: 205_000, limite: 219_000, aggiornato: giorno(-5), fonte: "Immobiliare.it" },
  { codice: "ML-034", indirizzo: "Cagliari - Corso Prova 118", zona: "Villanova", tipologia: "Trilocale", mq: 78, piano: "4°", stato: "offerta", prezzo: 164_000, max: 166_500, limite: 174_000, aggiornato: giorno(-1), fonte: "Idealista" },
  { codice: "ML-035", indirizzo: "Cagliari - Via delle Prove 22", zona: "Bonaria", tipologia: "Bilocale", mq: 60, piano: "Terra", stato: "nuovo", prezzo: 139_000, max: null, limite: null, aggiornato: giorno(0), fonte: "Passaparola" },
  { codice: "ML-036", indirizzo: "Quartu Sant'Elena - Via Saggio 14", zona: "Quartu Sant'Elena", tipologia: "Villetta a schiera", mq: 128, piano: "Terra e 1°", stato: "da-visitare", prezzo: 229_000, max: 236_000, limite: 248_000, aggiornato: giorno(-3), fonte: "Agenzia" },
  { codice: "ML-037", indirizzo: "Cagliari - Largo Esempio 5", zona: "San Benedetto", tipologia: "Trilocale", mq: 94, piano: "5°", stato: "scartato", prezzo: 255_000, max: 198_000, limite: 207_000, aggiornato: giorno(-21), fonte: "Immobiliare.it" },
  { codice: "ML-038", indirizzo: "Cagliari - Via Esempio 40", zona: "Marina", tipologia: "Monolocale", mq: 38, piano: "1°", stato: "acquistato", prezzo: 79_000, max: 84_000, limite: 89_000, aggiornato: giorno(-34), fonte: "Asta privata" },
  { codice: "ML-039", indirizzo: "Selargius - Via Modello 9", zona: "Selargius", tipologia: "Quadrilocale", mq: 105, piano: "2°", stato: "visitato", prezzo: 172_000, max: 169_000, limite: 177_500, aggiornato: giorno(-4), fonte: "Idealista" },
  { codice: "ML-040", indirizzo: "Cagliari - Viale Campione 61", zona: "Poetto", tipologia: "Bilocale", mq: 55, piano: "6°", stato: "nuovo", prezzo: 198_000, max: 151_000, limite: 160_000, aggiornato: giorno(-1), fonte: "Idealista" },
  { codice: "ML-041", indirizzo: "Cagliari - Via Saggio 2", zona: "Villanova", tipologia: "Trilocale", mq: 81, piano: "3°", stato: "da-visitare", prezzo: 158_000, max: 161_000, limite: 169_000, aggiornato: giorno(-6), fonte: "Agenzia" },
  { codice: "ML-042", indirizzo: "Cagliari - Piazza Prova 1", zona: "Castello", tipologia: "Attico", mq: 96, piano: "4° e 5°", stato: "offerta", prezzo: 285_000, max: 271_000, limite: 289_000, aggiornato: giorno(-2), fonte: "Immobiliare.it" },
  { codice: "ML-043", indirizzo: "Cagliari - Via Campione 19", zona: "Stampace", tipologia: "Bilocale", mq: 49, piano: "2°", stato: "nuovo", prezzo: 104_000, max: 112_000, limite: 118_000, aggiornato: giorno(0), fonte: "Passaparola" },
  { codice: "ML-044", indirizzo: "Quartu Sant'Elena - Via delle Prove 3", zona: "Quartu Sant'Elena", tipologia: "Trilocale", mq: 88, piano: "1°", stato: "visitato", prezzo: 149_000, max: 143_000, limite: 152_000, aggiornato: giorno(-9), fonte: "Agenzia" },
];

// ---------- Aste ----------

export const STATI_ASTA = {
  studio: { etichetta: "Da studiare", tono: "neutro" },
  perizia: { etichetta: "Perizia letta", tono: "neutro" },
  offerta: { etichetta: "Offerta depositata", tono: "attenzione" },
  aggiudicata: { etichetta: "Aggiudicata", tono: "positivo" },
  deserta: { etichetta: "Deserta", tono: "spento" },
  persa: { etichetta: "Persa", tono: "negativo" },
} as const satisfies Record<string, { etichetta: string; tono: Tono }>;

export interface LottoAsta {
  codice: string;
  procedura: string;
  indirizzo: string;
  stato: keyof typeof STATI_ASTA;
  dataAsta: string;
  base: number;
  minima: number;
  nostroMax: number | null;
}

export const LOTTI: readonly LottoAsta[] = [
  { codice: "AS-010", procedura: "RGE 214/2024", indirizzo: "Cagliari - Via Esempio 77 (Is Mirrionis)", stato: "offerta", dataAsta: giorno(3), base: 96_000, minima: 72_000, nostroMax: 88_500 },
  { codice: "AS-011", procedura: "RGE 37/2025", indirizzo: "Monserrato - Via Campione 30", stato: "perizia", dataAsta: giorno(12), base: 124_500, minima: 93_375, nostroMax: 89_000 },
  { codice: "AS-012", procedura: "RGE 588/2023", indirizzo: "Cagliari - Vico Modello 11 (Castello)", stato: "studio", dataAsta: giorno(26), base: 158_000, minima: 118_500, nostroMax: null },
  { codice: "AS-009", procedura: "RGE 102/2024", indirizzo: "Selargius - Via Saggio 8", stato: "deserta", dataAsta: giorno(-6), base: 87_000, minima: 65_250, nostroMax: 70_000 },
  { codice: "AS-008", procedura: "RGE 9/2024", indirizzo: "Quartu Sant'Elena - Via Prova 45", stato: "aggiudicata", dataAsta: giorno(-40), base: 112_000, minima: 84_000, nostroMax: 97_000 },
];

// ---------- Conti di un immobile (scheda ML-031) ----------

export interface VoceCosto {
  voce: string;
  categoria: "Acquisto" | "Lavori" | "Vendita" | "Gestione";
  importo: number;
  nota?: string;
}

/** Parametri di esempio, non quelli approvati dai soci (lo dice la striscia in testa). */
export const PARAMETRI_ESEMPIO = { roiObiettivo: 0.25, roiMinimo: 0.15, mesi: 8, imposte: 0.279, provvigione: 0.03 } as const;

export interface ContoEconomico {
  voci: VoceCosto[];
  rivendita: number;
  costi: number;
  margine: number;
  imposte: number;
  utile: number;
  /** ROI annualizzato: utile sui costi, riportato a 12 mesi. */
  roi: number;
}

const arrotonda = (valore: number, passo: number) => Math.round(valore / passo) * passo;

/**
 * Il conto economico al prezzo richiesto. Nel modulo vero arriva dal motore dei conti (src/conti);
 * qui si ricava dal prezzo max (ROI obiettivo) e dal limite (ROI minimo) dell'immobile, così i
 * giudizi della scheda (prezzo, ROI, utile) dicono la stessa cosa. Null se mancano i dati.
 */
export function contoEconomico(immobile: ImmobilePipeline): ContoEconomico | null {
  const { max, limite, prezzo, mq } = immobile;
  if (max === null || limite === null || limite <= max) return null;
  const { roiObiettivo, roiMinimo, mesi, imposte: aliquota, provvigione } = PARAMETRI_ESEMPIO;
  const lavori = arrotonda(mq * 453, 100);
  const voci: VoceCosto[] = [
    { voce: "Prezzo di acquisto", categoria: "Acquisto", importo: prezzo },
    { voce: "Imposta di registro (9%)", categoria: "Acquisto", importo: arrotonda(mq * 600 * 0.09, 10), nota: "Sul valore catastale" },
    { voce: "Notaio", categoria: "Acquisto", importo: 2_800 },
    { voce: "Ristrutturazione", categoria: "Lavori", importo: lavori, nota: "Ragoni Renovation, 453 € al metro quadro" },
    { voce: "Direzione lavori e pratiche", categoria: "Lavori", importo: arrotonda(lavori * 0.11, 100) },
    { voce: "Arredo per la vendita", categoria: "Vendita", importo: 3_500 },
    { voce: `Utenze e condominio (${mesi} mesi)`, categoria: "Gestione", importo: 205 * mesi },
  ];
  const senzaProvvigione = voci.reduce((somma, voce) => somma + voce.importo, 0);
  // ROI al prezzo richiesto: l'obiettivo al prezzo max, il minimo al limite, in linea retta.
  const roiAtteso = roiObiettivo - ((prezzo - max) / (limite - max)) * (roiObiettivo - roiMinimo);
  // La rivendita che dà quel ROI: la provvigione dipende dalla rivendita, le imposte solo sugli utili.
  const resa = (roiAtteso * mesi) / 12 / (roiAtteso > 0 ? 1 - aliquota : 1);
  const rivendita = arrotonda((senzaProvvigione * (1 + resa)) / (1 - provvigione * (1 + resa)), 500);
  voci.splice(6, 0, { voce: "Provvigione di vendita (3%)", categoria: "Vendita", importo: arrotonda(rivendita * provvigione, 10) });
  const costi = voci.reduce((somma, voce) => somma + voce.importo, 0);
  const margine = rivendita - costi;
  const imposte = margine > 0 ? Math.round(margine * aliquota) : 0;
  const utile = margine - imposte;
  return { voci, rivendita, costi, margine, imposte, utile, roi: (utile / costi) * (12 / mesi) };
}

// ---------- Operazioni e cassa (grafici del campionario) ----------

export const MARGINI_OPERAZIONI = [
  { etichetta: "OP-2025-04 Via Esempio 40", valore: 0.284, tono: "positivo" },
  { etichetta: "OP-2025-06 Via Campione 2", valore: 0.212, tono: "attenzione" },
  { etichetta: "OP-2026-01 Vico Modello 8", valore: 0.318, tono: "positivo" },
  { etichetta: "OP-2026-02 Via Saggio 21", valore: 0.096, tono: "negativo" },
  { etichetta: "OP-2026-03 Largo Prova 4", valore: 0.257, tono: "positivo" },
] as const satisfies readonly { etichetta: string; valore: number; tono: Tono }[];

/** Flusso di cassa netto per mese: gli ultimi 12 mesi, dal più vecchio. */
export const CASSA_MENSILE: readonly { mese: string; valore: number }[] = [
  { mese: "2025-12-01", valore: 12_400 },
  { mese: "2026-01-01", valore: -31_800 },
  { mese: "2026-02-01", valore: 4_100 },
  { mese: "2026-03-01", valore: 6_900 },
  { mese: "2026-04-01", valore: -12_300 },
  { mese: "2026-05-01", valore: 48_600 },
  { mese: "2026-06-01", valore: 3_200 },
  { mese: "2026-07-01", valore: -8_700 },
  { mese: "2026-08-01", valore: 1_900 },
  { mese: "2026-09-01", valore: 22_300 },
  { mese: "2026-10-01", valore: -4_600 },
  { mese: "2026-11-01", valore: 15_800 },
];

/** Saldo di cassa a fine mese, per la sparkline. */
export const SALDI_CASSA = [41_000, 9_200, 13_300, 20_200, 7_900, 56_500, 59_700, 51_000, 52_900, 75_200, 70_600, 86_400] as const;

// ---------- Documenti ----------

export interface Documento {
  nome: string;
  tipo: string;
  caricato: string;
  peso: string;
  bozza?: boolean;
}

// In ordine di arrivo: la scheda ne mostra quanti ne ha raccolti l'immobile nella sua fase
// (la visura subito, la planimetria al sopralluogo, preventivo e proposta con l'offerta,
// provenienza, APE e bozza del compromesso nella trattativa).
export const DOCUMENTI_ML031: readonly Documento[] = [
  { nome: "Visura catastale", tipo: "PDF", caricato: giorno(-12), peso: "184 kB" },
  { nome: "Planimetria catastale", tipo: "PDF", caricato: giorno(-5), peso: "1,2 MB" },
  { nome: "Preventivo ristrutturazione P-118", tipo: "PDF", caricato: giorno(-4), peso: "312 kB" },
  { nome: "Proposta d'acquisto", tipo: "PDF", caricato: giorno(-3), peso: "96 kB" },
  { nome: "Atto di provenienza", tipo: "PDF", caricato: giorno(-2), peso: "2,4 MB" },
  { nome: "APE", tipo: "PDF", caricato: giorno(-2), peso: "620 kB" },
  { nome: "Compromesso", tipo: "DOCX", caricato: giorno(-1), peso: "48 kB", bozza: true },
];
