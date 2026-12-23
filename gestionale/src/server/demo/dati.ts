// Dati inventati della modalità dimostrativa: le tre operazioni di esempio (un'asta, un
// frazionamento dal mercato libero, un cliente di Ragoni Renovation) e il contorno che fa
// vivere ogni modulo. Tutto è finto: nomi con «Esempio», «Finto», «Prova», «Example»,
// indirizzi email nel dominio riservato esempio.test, telefoni +39 000 000 0xxx, partite IVA
// con un codice d'ufficio che non esiste (890), codici fiscali con un comune che non esiste
// (A000), IBAN pieni di zeri, vie inventate in comuni veri.
//
// Le date sono relative a oggi (current_date del database): la dimostrazione resta attuale.
// I codici (ML-001, AS-001, RR-001) li danno i trigger nell'ordine di inserimento: qui non si
// scrivono mai. I conti (Calcolo ROI, max veloce, triage, fee, tranche, piano del prestito,
// ripartizione) li fa il motore vero con i parametri di esempio, come farebbe il gestionale.
//
// I file dei documenti sono PDF e PNG generati qui, uguali byte per byte a ogni chiamata:
// l'impronta salvata nella scheda è quella del file che fileDemo() restituisce. Per questo
// dentro i file non ci sono date (né numeri di fattura, che contengono l'anno).
import { createHash } from "node:crypto";
import { crc32 } from "node:zlib";
import type { PGlite } from "@electric-sql/pglite";
import { PDFDocument, StandardFonts, rgb, type PDFFont } from "pdf-lib";
import {
  aggiungiMesi,
  calcolaCessionePreliminare,
  calcolaMaxVeloce,
  calcolaRoi,
  compensoPartner,
  PARAMETRI_ESEMPIO,
  pianoPrestito,
  ripartisciOperazione,
  scomponiData,
  type InputCalcoloRoi,
  type InputCessionePreliminare,
  type InputMaxVeloce,
  type RisultatoCalcoloRoi,
  type RisultatoCessionePreliminare,
  type RisultatoMaxVeloce,
} from "@/conti";
import { numeroBozza } from "@/app/(interno)/fatture/_lib/numerazione";
import { imponibileDi, incaricoDaOfferta, NESSUN_ACQUISTO, righeDiListino, type Acquistati } from "@/app/(interno)/renovation/_lib/conti";
import type { VoceOfferta } from "@/app/(interno)/renovation/valori";
import { nomeFileSicuro } from "../archivio/riconosci";
import { CHIAVE_DEMO, contestoContatto, creaCifratore, leggiChiavi } from "../cifratura";
import { carattereControlloCodiceFiscale, cifraControlloPartitaIva } from "../fatturapa/identificativi";
import { UTENTI_DEMO } from "./utenti";

// ─── Identificativi fissi ──────────────────────────────────────────────────────────────────

/** Un UUID fisso e riconoscibile: due cifre esadecimali per tabella, poi il numero. */
function id(prefisso: string, numero: number): string {
  return `${prefisso}000000-0000-4000-8000-${String(numero).padStart(12, "0")}`;
}

/** Gli identificativi delle cose principali, per le prove e per chi scrive la guida. */
export const ID_DEMO = {
  contatti: {
    agenteMarta: id("d5", 1),
    agentePaolo: id("d5", 2),
    agenteGiulia: id("d5", 3),
    venditore: id("d5", 4),
    proprietario: id("d5", 5),
    delegata: id("d5", 6),
    custode: id("d5", 7),
    notaio: id("d5", 8),
    commercialista: id("d5", 9),
    amministratoreCondominio: id("d5", 10),
    impianti: id("d5", 11),
    costruzioni: id("d5", 12),
    ristrutturazioni: id("d5", 13),
    edilInventata: id("d5", 14),
    geometra: id("d5", 15),
    partner: id("d5", 16),
    fornitore: id("d5", 17),
    acquirenteA: id("d5", 18),
    acquirenteB: id("d5", 19),
    acquirenteC: id("d5", 20),
    clienteDiego: id("d5", 21),
    clienteEmma: id("d5", 22),
    clienteFranco: id("d5", 23),
    clienteGreta: id("d5", 24),
    agenziaArchiviata: id("d5", 25),
  },
  beni: {
    asta: id("d2", 1),
    frazionamento: id("d2", 2),
    renovation: id("d2", 3),
    daChiamare: [id("d2", 4), id("d2", 5), id("d2", 6)],
    daVedere: id("d2", 7),
    daOffrire: id("d2", 8),
    offertaFatta: id("d2", 9),
    trattativa: id("d2", 10),
    archiviati: [id("d2", 11), id("d2", 12), id("d2", 13)],
    senzaCalcolo: id("d2", 14),
    censimento: [id("d2", 15), id("d2", 16), id("d2", 17), id("d2", 18)],
    watchlist: id("d2", 19),
    scartato: id("d2", 20),
    lottiVivi: [id("d2", 21), id("d2", 22)],
    archivioAste: [id("d2", 23), id("d2", 24), id("d2", 25), id("d2", 26), id("d2", 27)],
  },
  operazioni: { asta: id("d3", 1), frazionamento: id("d3", 2) },
  cantieri: { asta: id("d4", 1), renovation: id("d4", 2), frazionamento: id("d4", 3) },
  annunci: { frazionamento: id("d7", 1), daOffrire: id("d7", 6) },
  lotti: {
    asta: id("d6", 1),
    censimento: [id("d6", 2), id("d6", 3), id("d6", 4), id("d6", 5)],
    watchlist: id("d6", 6),
    scartato: id("d6", 7),
    vivi: [id("d6", 8), id("d6", 9)],
    archivio: [id("d6", 10), id("d6", 11), id("d6", 12), id("d6", 13), id("d6", 14)],
  },
  posizioni: {
    aldoAsta: id("d8", 1),
    saraAsta: id("d8", 2),
    ingridAsta: id("d8", 3),
    ivoPrestitoAsta: id("d8", 4),
    ivoContoFrazionamento: id("d8", 5),
  },
  sal: { asta1: id("d9", 1), asta2: id("d9", 2), renovation1: id("d9", 3) },
  salvadanai: {
    aldo: id("da", 1),
    sara: id("da", 2),
    ivo: id("da", 3),
    ingrid: id("da", 4),
    asta: id("da", 5),
    frazionamento: id("da", 6),
    generale: id("da", 7),
  },
  fatture: {
    advisoryChloe: id("db", 1),
    pacchettoChloe: id("db", 2),
    advisoryFranco: id("db", 3),
    tranche1Chloe: id("db", 4),
    sal1Impresa: id("db", 5),
    tecnico: id("db", 6),
    impiantiScaduta: id("db", 7),
    delegata: id("db", 8),
    direttrice: id("db", 9),
    materiali: id("db", 10),
    tranche2Chloe: id("db", 11),
    notaioFrazionamento: id("db", 12),
    geometraFrazionamento: id("db", 13),
    provvigioneScaduta: id("db", 14),
    bozzaGestione: id("db", 15),
  },
  clientiRenovation: { chloe: id("e0", 1), diego: id("e0", 2), emma: id("e0", 3), franco: id("e0", 4), greta: id("e0", 5) },
  // Chloe e Franco hanno comprato l'advisory (e Chloe il pacchetto) con un'offerta a parte, prima
  // di quella del project management: è quello che il project management scala (acquistatiPrima).
  offerte: { chloe: id("e1", 1), franco: id("e1", 2), diego: id("e1", 3), chloeAdvisory: id("e1", 4), francoAdvisory: id("e1", 5) },
  incarichi: { chloe: id("e2", 1) },
  preventivi: {
    astaScelto: id("e4", 1),
    astaEdilInventata: id("e4", 2),
    astaRistrutturazioni: id("e4", 3),
    renovationScelto: id("e4", 4),
    renovationRistrutturazioni: id("e4", 5),
    renovationEdilInventata: id("e4", 6),
  },
  varianti: { asta1: id("e5", 1), asta2: id("e5", 2), renovation1: id("e5", 3), renovation2: id("e5", 4) },
  sopralluoghi: { pipeline: id("e9", 1), asta: id("e9", 2) },
  estrattoConto: id("ea", 1),
  ripartizione: id("ef", 1),
  quadrature: [id("ef", 2), id("ef", 3)],
  importazione: id("ef", 4),
  sito: { immobile: id("f0", 1), progetto: id("f0", 2) },
  // I documenti dell'area dell'investitore che le prove cercano per id (anche quelle nel
  // browser, che li scrivono per esteso: e2e/investitore*.spec.ts).
  documenti: {
    contrattoIvo: id("dc", 12),
    accordoIngrid: id("dc", 13),
    mandatoIvo: id("dc", 16),
    ricevutaIvo: id("dc", 46),
    fotoPrima: id("dc", 47),
    fotoDurante: id("dc", 48),
    // L'archivio visto da un collaboratore (e2e/archivio.spec.ts): il progetto del cantiere
    // dell'asta, dove il tecnico dimostrativo lavora, e la planimetria del cantiere di Chloe, dove no.
    progettoAsta: id("dc", 23),
    planimetriaRenovation: id("dc", 24),
    // Documenti di persone che non sono d'identità: li vedono anche i soci.
    visuraImpianti: id("dc", 49),
    richiestaDiego: id("dc", 50),
  },
} as const;

// Le persone che entrano: utenti (UTENTI_DEMO) e le loro schede in rubrica.
const U = {
  aldo: UTENTI_DEMO.amministratore.id,
  sara: UTENTI_DEMO.socia.id,
  tito: UTENTI_DEMO.tecnico.id,
  dora: UTENTI_DEMO.direttore.id,
  ugo: UTENTI_DEMO.impresa.id,
} as const;

const K = {
  aldo: UTENTI_DEMO.amministratore.contattoId,
  sara: UTENTI_DEMO.socia.contattoId,
  nico: UTENTI_DEMO.nuovo.contattoId,
  tito: UTENTI_DEMO.tecnico.contattoId,
  dora: UTENTI_DEMO.direttore.contattoId,
  edilizia: UTENTI_DEMO.impresa.contattoId,
  ivo: UTENTI_DEMO.investitore.contattoId,
  ingrid: UTENTI_DEMO.investitrice.contattoId,
  chloe: UTENTI_DEMO.cliente.contattoId,
  ...ID_DEMO.contatti,
} as const;

const B = ID_DEMO.beni;
const O = ID_DEMO.operazioni;
const C = ID_DEMO.cantieri;
const S = ID_DEMO.salvadanai;
const F = ID_DEMO.fatture;
const P = ID_DEMO.posizioni;

/** Chi riceve il compenso di gestione: la società del gruppo (come nei parametri «societa»). */
const SOCIETA_GESTIONE = "Ragoni Group Esempio Srl";
const AUTORE_ROUTINE = "Routine di prova";

// Identificativi interni (non servono fuori di qui).
const DIARIO = Array.from({ length: 11 }, (_, i) => id("df", i + 1));
const DOC = (n: number) => id("dc", n);
const MOV = (n: number) => id("dd", n);
const COMPUTO = (n: number) => id("e3", n);

// ─── Dati finti nel formato giusto ─────────────────────────────────────────────────────────

/** I mesi da una data all'altra ('AAAA-MM-GG'), contando intero il mese iniziato: la durata delle stime. */
function mesiInteri(da: string, a: string): number {
  const inizio = scomponiData(da);
  const fine = scomponiData(a);
  if (!inizio || !fine) throw new RangeError(`Date non valide: ${da}, ${a}`);
  const mesi = (fine.anno - inizio.anno) * 12 + (fine.mese - inizio.mese) + (fine.giorno > inizio.giorno ? 1 : 0);
  return Math.max(1, mesi);
}

/** Partita IVA finta ma formalmente valida: 890 non è un codice d'ufficio delle Entrate. */
function partitaIva(numero: number): string {
  const primeDieci = `${String(numero).padStart(7, "0")}890`;
  return `${primeDieci}${cifraControlloPartitaIva(primeDieci)}`;
}

/** Codice fiscale finto ma formalmente valido: il comune A000 non esiste. */
function codiceFiscale(lettere: string, nascita: string): string {
  const primiQuindici = `${lettere}${nascita}A000`;
  return `${primiQuindici}${carattereControlloCodiceFiscale(primiQuindici)}`;
}

/** IBAN con le cifre di controllo giuste e banca, filiale e conto fatti di zeri. */
function ibanFinto(paese: string, bban: string): string {
  const numerico = `${bban}${paese}00`.replace(/[A-Z]/g, (lettera) => String(lettera.charCodeAt(0) - 55));
  let resto = 0;
  for (const cifra of numerico) resto = (resto * 10 + Number(cifra)) % 97;
  return `${paese}${String(98 - resto).padStart(2, "0")}${bban}`;
}

const ibanItaliano = (conto: number) => ibanFinto("IT", `X0000000000${String(conto).padStart(12, "0")}`);

// ─── Date relative a oggi ──────────────────────────────────────────────────────────────────

interface Calendario {
  oggi: string;
  /** La data a n giorni da oggi (negativo = nel passato), AAAA-MM-GG. */
  g(n: number): string;
  /** Un momento a n giorni da oggi, all'ora di Roma. */
  t(n: number, ora?: string): string;
  /** L'anno della data a n giorni da oggi. */
  anno(n: number): number;
}

function calendario(oggi: string): Calendario {
  const [anno, mese, giorno] = oggi.split("-").map(Number) as [number, number, number];
  const g = (n: number) => new Date(Date.UTC(anno, mese - 1, giorno + n)).toISOString().slice(0, 10);
  return {
    oggi,
    g,
    t: (n, ora = "10:00") => `${g(n)} ${ora}:00 Europe/Rome`,
    anno: (n) => Number(g(n).slice(0, 4)),
  };
}

// ─── Scrittura ─────────────────────────────────────────────────────────────────────────────

type Riga = Record<string, unknown>;

/** Un insert a più righe con i parametri; una colonna che manca in una riga prende il default. */
async function inserisci(pg: PGlite, tabella: string, righe: readonly Riga[]): Promise<void> {
  if (righe.length === 0) return;
  const colonne = [...new Set(righe.flatMap((r) => Object.keys(r).filter((k) => r[k] !== undefined)))];
  const parametri: unknown[] = [];
  const valori = righe.map(
    (r) =>
      `(${colonne
        .map((colonna) => {
          const valore = r[colonna];
          if (valore === undefined) return "default";
          parametri.push(valore);
          return `$${parametri.length}`;
        })
        .join(", ")})`,
  );
  await pg.query(`insert into public.${tabella} (${colonne.join(", ")}) values ${valori.join(",\n")}`, parametri);
}

/** Aggiorna una riga per id con i campi dati. */
async function aggiorna(pg: PGlite, tabella: string, chiave: string, campi: Riga): Promise<void> {
  const colonne = Object.keys(campi);
  await pg.query(
    `update public.${tabella} set ${colonne.map((c, i) => `${c} = $${i + 2}`).join(", ")} where id = $1`,
    [chiave, ...colonne.map((c) => campi[c])],
  );
}

/**
 * Esegue con l'identità di una persona interna (claims come quelli del gestionale), restando
 * proprietari del database: servono per le Note mie e per chi chiude i gate. Poi si torna
 * senza identità.
 */
async function come(pg: PGlite, utente: string, lavoro: () => Promise<void>): Promise<void> {
  const claims = { sub: utente, role: "authenticated", aal: "aal2", canale: "web" };
  await pg.query("select set_config('request.jwt.claims', $1, true)", [JSON.stringify(claims)]);
  try {
    await lavoro();
  } finally {
    await pg.query("select set_config('request.jwt.claims', '', true)");
  }
}

const sha256 = (dati: Uint8Array | string) => createHash("sha256").update(dati).digest("hex");

// ─── File finti: PDF e PNG ─────────────────────────────────────────────────────────────────

type Ambito = "beni" | "operazioni" | "cantieri" | "contatti" | "fatture" | "sopralluoghi" | "diario";
type Colore = readonly [number, number, number];

interface DocumentoDemo {
  id: string;
  ambito: Ambito;
  idAmbito: string;
  titolo: string;
  tipo: string;
  nomeFile: string;
  /** Data del documento, in giorni da oggi. */
  giorni: number;
  bene?: string;
  operazione?: string;
  cantiere?: string;
  contatto?: string;
  sopralluogo?: string;
  diario?: string;
  cliente?: boolean;
  investitori?: boolean;
  collaboratori?: boolean;
  caricatoDa: string;
  /** Righe del PDF (senza date), oppure il colore della foto. */
  pdf?: readonly string[];
  png?: Colore;
}

const NOTA_DEMO = "Documento dimostrativo – dati inventati";

// I documenti dell'archivio. Ogni scheda punta alla cosa più specifica a cui appartiene, come
// fa il gestionale (diario, sopralluogo, cantiere, operazione, bene, persona); le fatture
// stanno nella loro cartella.
const DOCUMENTI: readonly DocumentoDemo[] = [
  // Asta: il bene
  {
    id: DOC(1), ambito: "beni", idAmbito: B.asta, titolo: "Avviso di vendita – secondo esperimento", tipo: "avviso_vendita",
    nomeFile: "avviso-di-vendita.pdf", giorni: -200, bene: B.asta, collaboratori: false, caricatoDa: U.sara,
    pdf: [
      "Tribunale Esempio – esecuzioni immobiliari, procedura R.G.E. 901/2025, lotto 1.",
      "Appartamento a Cagliari, Via delle Prove 14, terzo piano: 96 mq commerciali con balcone.",
      "Prezzo base 105.000 €, offerta minima 78.750 €, rilancio minimo 2.000 €, cauzione 10%.",
      "Delegata alla vendita: Avv. Delia Delegata Esempio. Custode: Carlo Custode Finto.",
    ],
  },
  {
    id: DOC(2), ambito: "beni", idAmbito: B.asta, titolo: "Perizia di stima", tipo: "perizia",
    nomeFile: "perizia-di-stima.pdf", giorni: -245, bene: B.asta, collaboratori: false, caricatoDa: U.sara,
    pdf: [
      "Consulenza tecnica d'ufficio nella procedura R.G.E. 901/2025 del Tribunale Esempio.",
      "Appartamento di 96 mq commerciali, categoria A/2, con balcone di 8 mq.",
      "Difformità: cucina spostata rispetto alla planimetria catastale, sanabile con CILA in sanatoria.",
      "Stato di occupazione: libero, chiavi presso il custode. Valore di stima: 140.000 €.",
    ],
  },
  {
    id: DOC(3), ambito: "beni", idAmbito: B.asta, titolo: "Planimetria catastale", tipo: "planimetria",
    nomeFile: "planimetria-catastale.pdf", giorni: -240, bene: B.asta, caricatoDa: U.sara,
    pdf: ["Planimetria catastale dell'appartamento di Via delle Prove 14, Cagliari (foglio 17, particella 512, sub. 9).", "Disegno non disponibile nella versione dimostrativa."],
  },
  {
    id: DOC(4), ambito: "beni", idAmbito: B.asta, titolo: "Visura catastale", tipo: "visura",
    nomeFile: "visura-catastale.pdf", giorni: -240, bene: B.asta, caricatoDa: U.sara,
    pdf: ["Visura per immobile: Cagliari, foglio 17, particella 512, subalterno 9.", "Categoria A/2, classe 3, consistenza 5 vani, rendita 980,00 €."],
  },
  // Frazionamento: il bene
  {
    id: DOC(5), ambito: "beni", idAmbito: B.frazionamento, titolo: "Progetto di frazionamento in quattro unità", tipo: "planimetria",
    nomeFile: "progetto-frazionamento.pdf", giorni: -340, bene: B.frazionamento, caricatoDa: U.sara,
    pdf: ["Quartu Sant'Elena, Viale dei Dati Finti 27: da un appartamento di 152 mq a quattro bilocali.", "Unità A 36 mq, Unità B 38 mq, Unità C 40 mq, Unità D 38 mq.", "Progettista: Gino Geometra Prova."],
  },
  {
    id: DOC(6), ambito: "beni", idAmbito: B.frazionamento, titolo: "APE dell'Unità A", tipo: "ape",
    nomeFile: "ape-unita-a.pdf", giorni: -120, bene: B.frazionamento, caricatoDa: U.sara,
    pdf: ["Attestato di prestazione energetica dell'Unità A di Viale dei Dati Finti 27, Quartu Sant'Elena.", "Classe energetica A2 (valore dimostrativo)."],
  },
  // Lotto vivo e Pipeline
  {
    id: DOC(7), ambito: "beni", idAmbito: B.lottiVivi[0], titolo: "Avviso di vendita", tipo: "avviso_vendita",
    nomeFile: "avviso-di-vendita.pdf", giorni: -20, bene: B.lottiVivi[0], collaboratori: false, caricatoDa: U.sara,
    pdf: ["Tribunale Esempio – procedura R.G.E. 907/2025, lotto 1.", "Appartamento a Cagliari, Viale dei Dati Finti 41: 100 mq commerciali, secondo esperimento."],
  },
  {
    id: DOC(8), ambito: "beni", idAmbito: B.lottiVivi[0], titolo: "Perizia di stima", tipo: "perizia",
    nomeFile: "perizia-di-stima.pdf", giorni: -20, bene: B.lottiVivi[0], collaboratori: false, caricatoDa: U.sara,
    pdf: ["Perizia della procedura R.G.E. 907/2025: appartamento libero, impianti da rifare.", "Nessuna difformità urbanistica rilevata dal perito."],
  },
  {
    id: DOC(9), ambito: "beni", idAmbito: B.daOffrire, titolo: "Planimetria dall'agenzia", tipo: "planimetria",
    nomeFile: "planimetria-agenzia.pdf", giorni: -18, bene: B.daOffrire, collaboratori: false, caricatoDa: U.sara,
    pdf: ["Planimetria inviata da Case Finte Immobiliare: Cagliari, Piazza Inventata 11, secondo piano, 118 mq.", "Due affacci; possibile divisione in due unità con ingressi separati."],
  },
  // Operazione dell'asta
  {
    id: DOC(10), ambito: "operazioni", idAmbito: O.asta, titolo: "Decreto di trasferimento", tipo: "rogito",
    nomeFile: "decreto-di-trasferimento.pdf", giorni: -120, operazione: O.asta, collaboratori: false, caricatoDa: U.aldo,
    pdf: ["Tribunale Esempio, procedura R.G.E. 901/2025: decreto di trasferimento dell'immobile di Via delle Prove 14.", "Aggiudicataria: Ragoni Group Esempio Srl, prezzo 98.500 €.", "Ordine di cancellazione di ipoteca e pignoramento."],
  },
  {
    id: DOC(11), ambito: "operazioni", idAmbito: O.asta, titolo: "Rendiconto per gli investitori – avanzamento lavori", tipo: "rendiconto",
    nomeFile: "rendiconto-investitori.pdf", giorni: -14, operazione: O.asta, investitori: true, collaboratori: false, caricatoDa: U.aldo,
    pdf: ["Operazione di Cagliari, Via delle Prove 14: lavori a circa due terzi.", "SAL 1 pagato, SAL 2 presentato; spese in linea con il budget.", "Vendita prevista a fine lavori, dopo l'agibilità."],
  },
  {
    id: DOC(12), ambito: "operazioni", idAmbito: O.asta, titolo: "Contratto di prestito – Ivo Investitore Esempio", tipo: "contratto",
    // Il contratto è di una persona: col contatto lo vede solo lei tra gli investitori
    // dell'operazione (policy documenti_investitore, 0036), non gli altri.
    nomeFile: "contratto-prestito.pdf", giorni: -176, operazione: O.asta, contatto: K.ivo, investitori: true, collaboratori: false, caricatoDa: U.aldo,
    pdf: ["Prestito di 50.000 € all'operazione di Via delle Prove 14, Cagliari.", "Interesse semplice dell'8% annuo, pagato ogni sei mesi; capitale restituito dopo dodici mesi."],
  },
  {
    id: DOC(13), ambito: "operazioni", idAmbito: O.asta, titolo: "Accordo di partecipazione all'utile – Ingrid Investor Example", tipo: "contratto",
    nomeFile: "accordo-partecipazione.pdf", giorni: -176, operazione: O.asta, contatto: K.ingrid, investitori: true, collaboratori: false, caricatoDa: U.aldo,
    pdf: ["Capitale di 60.000 € nell'operazione di Via delle Prove 14, Cagliari.", "Quota dell'utile: 40%, dopo la restituzione dei capitali. Versione in inglese allegata."],
  },
  {
    id: DOC(46), ambito: "operazioni", idAmbito: O.asta, titolo: "Ricevuta del versamento – Ivo Investitore Esempio", tipo: "ricevuta",
    nomeFile: "ricevuta-versamento.pdf", giorni: -172, operazione: O.asta, contatto: K.ivo, investitori: true, collaboratori: false, caricatoDa: U.aldo,
    pdf: ["Ricevuti da Ivo Investitore Esempio 50.000 € per il prestito all'operazione di Via delle Prove 14, Cagliari.", "Bonifico accreditato sul conto dell'operazione."],
  },
  // Le foto dell'operazione per gli investitori: una prima dei lavori, una durante (l'area le
  // divide così, con le date del cantiere).
  { id: DOC(47), ambito: "operazioni", idAmbito: O.asta, titolo: "Foto: il soggiorno prima dei lavori", tipo: "foto", nomeFile: "soggiorno-prima.png", giorni: -118, operazione: O.asta, investitori: true, collaboratori: false, caricatoDa: U.sara, png: [168, 150, 128] },
  { id: DOC(48), ambito: "operazioni", idAmbito: O.asta, titolo: "Foto: pavimenti e bagno a due terzi dei lavori", tipo: "foto", nomeFile: "lavori-in-corso.png", giorni: -3, operazione: O.asta, investitori: true, collaboratori: false, caricatoDa: U.tito, png: [182, 168, 146] },
  // Operazione del frazionamento
  {
    id: DOC(14), ambito: "operazioni", idAmbito: O.frazionamento, titolo: "Rogito d'acquisto", tipo: "rogito",
    nomeFile: "rogito-acquisto.pdf", giorni: -365, operazione: O.frazionamento, collaboratori: false, caricatoDa: U.aldo,
    pdf: ["Compravendita dell'appartamento di Viale dei Dati Finti 27, Quartu Sant'Elena.", "Venditore: Vittorio Venditore Esempio. Prezzo: 100.000 €.", "Notaio: Nino Notaio Esempio."],
  },
  {
    id: DOC(15), ambito: "operazioni", idAmbito: O.frazionamento, titolo: "Rendiconto delle vendite per l'investitore", tipo: "rendiconto",
    nomeFile: "rendiconto-vendite.pdf", giorni: -7, operazione: O.frazionamento, investitori: true, collaboratori: false, caricatoDa: U.aldo,
    pdf: ["Viale dei Dati Finti 27: Unità A e B vendute, Unità C con preliminare firmato, Unità D in vendita.", "Incassati finora 197.500 € tra caparre e saldi."],
  },
  {
    id: DOC(16), ambito: "operazioni", idAmbito: O.frazionamento, titolo: "Mandato di gestione per conto dell'investitore", tipo: "contratto",
    nomeFile: "mandato-di-gestione.pdf", giorni: -432, operazione: O.frazionamento, contatto: K.ivo, investitori: true, collaboratori: false, caricatoDa: U.aldo,
    pdf: ["Operazione condotta per conto di Ivo Investitore Esempio, che mette tutto il capitale.", "Compenso di gestione: 25% dell'utile, a Ragoni Group Esempio Srl."],
  },
  {
    id: DOC(17), ambito: "operazioni", idAmbito: O.frazionamento, titolo: "Preliminare di vendita dell'Unità C", tipo: "preliminare",
    nomeFile: "preliminare-unita-c.pdf", giorni: -12, operazione: O.frazionamento, collaboratori: false, caricatoDa: U.sara,
    pdf: ["Promissario acquirente: Luca Acquirente Prova. Prezzo: 98.500 €, caparra 10.000 €.", "Rogito entro quaranta giorni dalla firma."],
  },
  // Cantiere dell'asta
  {
    id: DOC(18), ambito: "cantieri", idAmbito: C.asta, titolo: "Computo metrico estimativo", tipo: "computo",
    nomeFile: "computo-metrico.pdf", giorni: -115, cantiere: C.asta, caricatoDa: U.tito,
    pdf: ["Computo dei lavori di Via delle Prove 14: demolizioni, opere murarie, impianti, finiture, serramenti.", "Totale di riferimento: 55.622 € IVA esclusa."],
  },
  {
    id: DOC(19), ambito: "cantieri", idAmbito: C.asta, titolo: "Preventivo Edilizia Esempio Srl", tipo: "preventivo",
    nomeFile: "preventivo-edilizia-esempio.pdf", giorni: -112, cantiere: C.asta, caricatoDa: U.sara,
    pdf: ["Edilizia Esempio Srl: preventivo per la ristrutturazione completa di Via delle Prove 14.", "Totale 62.900 € IVA esclusa, durata quattro mesi."],
  },
  {
    id: DOC(20), ambito: "cantieri", idAmbito: C.asta, titolo: "SAL 1 – Edilizia Esempio Srl", tipo: "sal",
    nomeFile: "sal-1.pdf", giorni: -65, cantiere: C.asta, caricatoDa: U.ugo,
    pdf: ["Stato di avanzamento lavori n. 1: demolizioni, opere murarie, prima parte degli impianti.", "Importo 26.000 € IVA esclusa."],
  },
  {
    id: DOC(21), ambito: "cantieri", idAmbito: C.asta, titolo: "SAL 2 – Edilizia Esempio Srl", tipo: "sal",
    nomeFile: "sal-2.pdf", giorni: -2, cantiere: C.asta, caricatoDa: U.ugo,
    pdf: ["Stato di avanzamento lavori n. 2: impianti, rivestimenti, metà dei pavimenti e degli infissi, variante 1.", "Importo 31.000 € IVA esclusa."],
  },
  {
    id: DOC(22), ambito: "cantieri", idAmbito: C.asta, titolo: "Variante 1 – spostamento della cucina", tipo: "variante",
    nomeFile: "variante-1.pdf", giorni: -30, cantiere: C.asta, caricatoDa: U.dora,
    pdf: ["Spostamento della cucina e secondo punto acqua: 3.100 € in più, sette giorni in più."],
  },
  {
    id: DOC(23), ambito: "cantieri", idAmbito: C.asta, titolo: "Progetto architettonico", tipo: "planimetria",
    nomeFile: "progetto-architettonico.pdf", giorni: -118, cantiere: C.asta, caricatoDa: U.tito,
    pdf: ["Stato di progetto: cucina a vista, bagno rifatto, nuova distribuzione della zona notte."],
  },
  // Cantiere della cliente di Renovation
  {
    id: DOC(24), ambito: "cantieri", idAmbito: C.renovation, titolo: "Planimetria di progetto", tipo: "planimetria",
    nomeFile: "planimetria-di-progetto.pdf", giorni: -100, cantiere: C.renovation, cliente: true, caricatoDa: U.dora,
    pdf: ["Cagliari, Piazza Inventata 5, scala B: progetto con secondo bagno e cucina aperta.", "Project drawing: second bathroom and open kitchen."],
  },
  {
    id: DOC(25), ambito: "cantieri", idAmbito: C.renovation, titolo: "Computo metrico", tipo: "computo",
    nomeFile: "computo-metrico.pdf", giorni: -125, cantiere: C.renovation, caricatoDa: U.sara,
    pdf: ["Computo di riferimento per Piazza Inventata 5: 118.550 € IVA esclusa."],
  },
  {
    id: DOC(26), ambito: "cantieri", idAmbito: C.renovation, titolo: "Preventivo Costruzioni Prova Srl", tipo: "preventivo",
    nomeFile: "preventivo-costruzioni-prova.pdf", giorni: -118, cantiere: C.renovation, cliente: true, caricatoDa: U.sara,
    pdf: ["Costruzioni Prova Srl: 126.400 € IVA esclusa, inizio lavori entro sei settimane."],
  },
  {
    id: DOC(27), ambito: "cantieri", idAmbito: C.renovation, titolo: "Preventivo Ristrutturazioni Example Srl", tipo: "preventivo",
    nomeFile: "preventivo-ristrutturazioni-example.pdf", giorni: -120, cantiere: C.renovation, cliente: true, collaboratori: false, caricatoDa: U.sara,
    pdf: ["Ristrutturazioni Example Srl: 134.900 € IVA esclusa."],
  },
  {
    id: DOC(28), ambito: "cantieri", idAmbito: C.renovation, titolo: "SAL 1 – Costruzioni Prova Srl", tipo: "sal",
    nomeFile: "sal-1.pdf", giorni: -10, cantiere: C.renovation, cliente: true, caricatoDa: U.dora,
    pdf: ["Stato di avanzamento lavori n. 1: 38.500 € IVA esclusa, ritenuta di garanzia del 5%."],
  },
  {
    id: DOC(29), ambito: "cantieri", idAmbito: C.renovation, titolo: "Incarico di project management firmato", tipo: "contratto",
    nomeFile: "incarico-project-management.pdf", giorni: -110, cantiere: C.renovation, cliente: true, collaboratori: false, caricatoDa: U.sara,
    pdf: ["Ragoni Renovation Esempio Srl e Chloe Client Example: incarico di project management.", "Fee 11.050 € più IVA, in tre tranche (30%, 40%, 30%).", "Project management agreement, English version attached."],
  },
  {
    id: DOC(30), ambito: "cantieri", idAmbito: C.renovation, titolo: "Variante 1 – secondo bagno", tipo: "variante",
    nomeFile: "variante-1.pdf", giorni: -24, cantiere: C.renovation, cliente: true, caricatoDa: U.dora,
    pdf: ["Secondo bagno con doccia a filo pavimento: 4.800 € in più, dieci giorni in più."],
  },
  // Foto del diario e del sopralluogo
  { id: DOC(31), ambito: "diario", idAmbito: DIARIO[4] as string, titolo: "Foto: pavimenti in posa", tipo: "foto", nomeFile: "pavimenti-in-posa.png", giorni: -3, cantiere: C.asta, diario: DIARIO[4], caricatoDa: U.tito, png: [176, 160, 138] },
  { id: DOC(32), ambito: "diario", idAmbito: DIARIO[4] as string, titolo: "Foto: rivestimenti del bagno", tipo: "foto", nomeFile: "rivestimenti-bagno.png", giorni: -3, cantiere: C.asta, diario: DIARIO[4], caricatoDa: U.tito, png: [134, 160, 166] },
  { id: DOC(33), ambito: "diario", idAmbito: DIARIO[4] as string, titolo: "Foto: soggiorno", tipo: "foto", nomeFile: "soggiorno.png", giorni: -3, cantiere: C.asta, diario: DIARIO[4], caricatoDa: U.tito, png: [200, 190, 172] },
  { id: DOC(34), ambito: "diario", idAmbito: DIARIO[7] as string, titolo: "Photo: first fix electrics", tipo: "foto", nomeFile: "impianto-elettrico.png", giorni: -18, cantiere: C.renovation, diario: DIARIO[7], cliente: true, caricatoDa: U.dora, png: [150, 132, 120] },
  { id: DOC(35), ambito: "diario", idAmbito: DIARIO[7] as string, titolo: "Photo: bathroom plumbing", tipo: "foto", nomeFile: "impianto-idrico.png", giorni: -18, cantiere: C.renovation, diario: DIARIO[7], cliente: true, caricatoDa: U.dora, png: [118, 140, 150] },
  { id: DOC(36), ambito: "diario", idAmbito: DIARIO[6] as string, titolo: "Foto: trave da rinforzare", tipo: "foto", nomeFile: "trave.png", giorni: -33, cantiere: C.renovation, diario: DIARIO[6], caricatoDa: U.dora, png: [122, 110, 98] },
  { id: DOC(37), ambito: "sopralluoghi", idAmbito: ID_DEMO.sopralluoghi.pipeline, titolo: "Foto: soggiorno", tipo: "foto", nomeFile: "soggiorno.png", giorni: -3, bene: B.daOffrire, sopralluogo: ID_DEMO.sopralluoghi.pipeline, collaboratori: false, caricatoDa: U.sara, png: [214, 204, 184] },
  { id: DOC(38), ambito: "sopralluoghi", idAmbito: ID_DEMO.sopralluoghi.pipeline, titolo: "Foto: bagno da rifare", tipo: "foto", nomeFile: "bagno.png", giorni: -3, bene: B.daOffrire, sopralluogo: ID_DEMO.sopralluoghi.pipeline, collaboratori: false, caricatoDa: U.sara, png: [160, 172, 168] },
  { id: DOC(39), ambito: "sopralluoghi", idAmbito: ID_DEMO.sopralluoghi.pipeline, titolo: "Foto: ingresso e scale", tipo: "foto", nomeFile: "ingresso.png", giorni: -3, bene: B.daOffrire, sopralluogo: ID_DEMO.sopralluoghi.pipeline, collaboratori: false, caricatoDa: U.sara, png: [188, 170, 150] },
  // Documenti d'identità (solo interni)
  {
    id: DOC(40), ambito: "contatti", idAmbito: K.ivo, titolo: "Carta d'identità", tipo: "identita",
    nomeFile: "carta-identita.pdf", giorni: -180, contatto: K.ivo, collaboratori: false, caricatoDa: U.aldo,
    pdf: ["Carta d'identità di Ivo Investitore Esempio: documento inventato per la dimostrazione."],
  },
  {
    id: DOC(41), ambito: "contatti", idAmbito: K.ingrid, titolo: "Passaporto", tipo: "identita",
    nomeFile: "passaporto.pdf", giorni: -180, contatto: K.ingrid, collaboratori: false, caricatoDa: U.aldo,
    pdf: ["Passport of Ingrid Investor Example: fake document for the demo."],
  },
  {
    id: DOC(42), ambito: "contatti", idAmbito: K.chloe, titolo: "Passaporto", tipo: "identita",
    nomeFile: "passaporto.pdf", giorni: -112, contatto: K.chloe, collaboratori: false, caricatoDa: U.sara,
    pdf: ["Passport of Chloe Client Example: fake document for the demo."],
  },
  // Fatture
  {
    id: DOC(43), ambito: "fatture", idAmbito: F.tranche1Chloe, titolo: "Fattura della prima tranche del project management", tipo: "fattura",
    nomeFile: "fattura-tranche-1.pdf", giorni: -15, cantiere: C.renovation, cliente: true, collaboratori: false, caricatoDa: U.sara,
    pdf: ["Ragoni Renovation Esempio Srl a Chloe Client Example.", "Project management, tranche 1 di 3 (30% della fee).", "Imponibile 3.315,00 €, IVA 22% 729,30 €, totale 4.044,30 €."],
  },
  {
    id: DOC(44), ambito: "fatture", idAmbito: F.sal1Impresa, titolo: "Fattura Edilizia Esempio Srl – SAL 1", tipo: "fattura",
    nomeFile: "fattura-sal-1.pdf", giorni: -64, operazione: O.asta, collaboratori: false, caricatoDa: U.aldo,
    pdf: ["Edilizia Esempio Srl a Ragoni Group Esempio Srl: lavori del SAL 1 in Via delle Prove 14.", "Imponibile 26.000,00 €, IVA 10% 2.600,00 €, totale 28.600,00 €."],
  },
  {
    id: DOC(45), ambito: "fatture", idAmbito: F.impiantiScaduta, titolo: "Fattura Impianti Finti Srl – acconto impianti", tipo: "fattura",
    nomeFile: "fattura-acconto-impianti.pdf", giorni: -36, operazione: O.asta, collaboratori: false, caricatoDa: U.aldo,
    pdf: ["Impianti Finti Srl a Ragoni Group Esempio Srl: acconto per impianto elettrico e idrico.", "Imponibile 4.200,00 €, IVA 10% 420,00 €, totale 4.620,00 €."],
  },
  // Documenti di persone che non sono d'identità: quelli d'identità li vede solo l'amministratore
  // (0040), così la scheda di una persona mostra qualcosa anche alla socia.
  {
    id: DOC(49), ambito: "contatti", idAmbito: K.impianti, titolo: "Visura camerale di Impianti Finti Srl", tipo: "visura",
    nomeFile: "visura-impianti-finti.pdf", giorni: -60, contatto: K.impianti, collaboratori: false, caricatoDa: U.sara,
    pdf: ["Visura camerale inventata di Impianti Finti Srl, Selargius.", "Attività: installazione di impianti elettrici e idraulici. Nessuna procedura in corso."],
  },
  {
    id: DOC(50), ambito: "contatti", idAmbito: K.clienteDiego, titolo: "Richiesta di Diego per la ristrutturazione", tipo: "corrispondenza",
    nomeFile: "richiesta-ristrutturazione.pdf", giorni: -20, contatto: K.clienteDiego, collaboratori: false, caricatoDa: U.sara,
    pdf: ["Diego Cliente Prova chiede un preventivo per rifare bagno e cucina a Quartu Sant'Elena.", "Budget indicativo 60.000 €: preferisce essere richiamato la sera."],
  },
];

/** Il percorso nell'archivio: «ambito/id dell'ambito/id del documento/nome del file». */
function percorsoDi(d: DocumentoDemo): string {
  return `${d.ambito}/${d.idAmbito}/${d.id}/${nomeFileSicuro(d.nomeFile)}`;
}

function mimeDi(d: DocumentoDemo): "application/pdf" | "image/png" {
  return d.png ? "image/png" : "application/pdf";
}

/** Spezza una riga di testo per stare nella larghezza data. */
function aCapo(testo: string, font: PDFFont, dimensione: number, larghezza: number): string[] {
  const righe: string[] = [];
  let corrente = "";
  for (const parola of testo.split(" ")) {
    const prova = corrente ? `${corrente} ${parola}` : parola;
    if (corrente && font.widthOfTextAtSize(prova, dimensione) > larghezza) {
      righe.push(corrente);
      corrente = parola;
    } else {
      corrente = prova;
    }
  }
  if (corrente) righe.push(corrente);
  return righe;
}

/** Un PDF di una pagina, senza date nei metadati: a ogni chiamata gli stessi byte. */
async function generaPdf(titolo: string, righe: readonly string[]): Promise<Uint8Array> {
  const pdf = await PDFDocument.create({ updateMetadata: false });
  pdf.setTitle(titolo);
  pdf.setAuthor("Ragoni Group – dati dimostrativi");
  const pagina = pdf.addPage([595.28, 841.89]);
  const normale = await pdf.embedFont(StandardFonts.Helvetica);
  const grassetto = await pdf.embedFont(StandardFonts.HelveticaBold);
  const inchiostro = rgb(0.17, 0.15, 0.13);
  const grigio = rgb(0.45, 0.42, 0.38);
  const larghezza = 480;

  pagina.drawRectangle({ x: 40, y: 700, width: 515.28, height: 100, color: rgb(0.95, 0.93, 0.89) });
  pagina.drawText("Ragoni Group · gestionale", { x: 57, y: 772, size: 10, font: normale, color: grigio });
  let y = 748;
  for (const riga of aCapo(titolo, grassetto, 16, larghezza)) {
    pagina.drawText(riga, { x: 57, y, size: 16, font: grassetto, color: inchiostro });
    y -= 20;
  }
  y = 670;
  pagina.drawText(NOTA_DEMO, { x: 57, y, size: 12, font: grassetto, color: rgb(0.66, 0.16, 0.1) });
  y -= 32;
  for (const testo of righe) {
    for (const riga of aCapo(testo, normale, 11, larghezza)) {
      pagina.drawText(riga, { x: 57, y, size: 11, font: normale, color: inchiostro });
      y -= 16;
    }
    y -= 8;
  }
  pagina.drawText("Nomi, indirizzi, importi e numeri di questo file sono inventati.", { x: 57, y: 56, size: 9, font: normale, color: grigio });
  return pdf.save();
}

/** Blocco di un PNG: lunghezza, tipo, dati, CRC del tipo e dei dati. */
function bloccoPng(tipo: string, dati: Buffer): Buffer {
  const lunghezza = Buffer.alloc(4);
  lunghezza.writeUInt32BE(dati.length);
  const corpo = Buffer.concat([Buffer.from(tipo, "ascii"), dati]);
  const controllo = Buffer.alloc(4);
  controllo.writeUInt32BE(crc32(corpo));
  return Buffer.concat([lunghezza, corpo, controllo]);
}

/**
 * Flusso zlib a blocchi «stored» (senza compressione), scritto a mano: gli stessi byte con
 * qualsiasi versione di zlib, così l'impronta non cambia aggiornando Node.
 */
function zlibSenzaCompressione(dati: Buffer): Buffer {
  const parti: Buffer[] = [Buffer.from([0x78, 0x01])];
  for (let inizio = 0; inizio < dati.length; inizio += 65535) {
    const pezzo = dati.subarray(inizio, inizio + 65535);
    const testa = Buffer.alloc(5);
    testa[0] = inizio + 65535 >= dati.length ? 1 : 0;
    testa.writeUInt16LE(pezzo.length, 1);
    testa.writeUInt16LE(pezzo.length ^ 0xffff, 3);
    parti.push(testa, pezzo);
  }
  let a = 1;
  let b = 0;
  for (const byte of dati) {
    a = (a + byte) % 65521;
    b = (b + a) % 65521;
  }
  const adler = Buffer.alloc(4);
  adler.writeUInt32BE(((b << 16) | a) >>> 0);
  parti.push(adler);
  return Buffer.concat(parti);
}

/** Una «foto» a tinta unita, 64 × 48 pixel. */
function generaPng([rosso, verde, blu]: Colore): Uint8Array {
  const larghezza = 64;
  const altezza = 48;
  // Ogni riga: il byte del filtro (0, nessuno) e i pixel RGB.
  const riga = Buffer.alloc(1 + larghezza * 3);
  for (let x = 0; x < larghezza; x++) {
    riga[1 + x * 3] = rosso;
    riga[2 + x * 3] = verde;
    riga[3 + x * 3] = blu;
  }
  const intestazione = Buffer.alloc(13);
  intestazione.writeUInt32BE(larghezza, 0);
  intestazione.writeUInt32BE(altezza, 4);
  intestazione[8] = 8; // bit per canale
  intestazione[9] = 2; // RGB
  return new Uint8Array(
    Buffer.concat([
      Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
      bloccoPng("IHDR", intestazione),
      bloccoPng("IDAT", zlibSenzaCompressione(Buffer.concat(Array.from({ length: altezza }, () => riga)))),
      bloccoPng("IEND", Buffer.alloc(0)),
    ]),
  );
}

async function contenutoDi(d: DocumentoDemo): Promise<Uint8Array> {
  return d.png ? generaPng(d.png) : generaPdf(d.titolo, d.pdf ?? []);
}

/** I file dei documenti dimostrativi, da mettere nell'archivio locale (.demo/archivio). */
export async function fileDemo(): Promise<Array<{ percorso: string; mime: string; contenuto: Uint8Array }>> {
  return Promise.all(DOCUMENTI.map(async (d) => ({ percorso: percorsoDi(d), mime: mimeDi(d), contenuto: await contenutoDi(d) })));
}

// ─── I conti, con il motore vero ───────────────────────────────────────────────────────────

const PARAMETRI_ROI = {
  calcolo: PARAMETRI_ESEMPIO.calcolo,
  vendite: PARAMETRI_ESEMPIO.vendite,
  imposte: PARAMETRI_ESEMPIO.imposte,
};
const PARAMETRI_VELOCE = PARAMETRI_ESEMPIO.maxVeloce;
const PARAMETRI_RENOVATION = PARAMETRI_ESEMPIO.renovation;

/** Un numero che il motore deve aver calcolato: se manca, i dati d'ingresso sono sbagliati. */
function numero(valore: number | null, cosa: string): number {
  if (valore === null || !Number.isFinite(valore)) throw new Error(`Dati dimostrativi: il motore non ha calcolato ${cosa}.`);
  return valore;
}

/** Come nel server MCP: un rapporto fuori scala non entra nelle colonne numeriche. */
function limita(valore: number | null): number | null {
  return valore !== null && Number.isFinite(valore) && Math.abs(valore) < 999 ? valore : null;
}

/** L'appartamento all'asta: una sola unità, ristrutturata e rivenduta. */
function inputAsta(prezzo: number): InputCalcoloRoi {
  return {
    immobile: "Cagliari - Via delle Prove 14 (Centro)",
    canale: "asta",
    regime: "societa",
    prezzoAcquisto: prezzo,
    unitaIniziali: [{ nome: "Appartamento", mq: 96 }],
    unitaFinali: [{ nome: "Appartamento ristrutturato", mq: 96, prezzo: 279000 }],
    superfici: { commerciali: 96, netti: 82, balconi: 8 },
    durataMesi: { target: 13, migliore: 11 },
    notaioOneriAsta: 1800,
    opere: 66000,
    imprevisti: 6000,
    tecnicoPratiche: 7500,
    altriCosti: {
      condominio: 2300,
      comuneCatasto: 900,
      costiMutuo: 0,
      utenzeVolture: 800,
      assicurazione: 650,
      avvocato: 0,
      stagingRenderPulizie: 1500,
      altroForfait: 1500,
    },
  };
}

/** Il frazionamento: un appartamento grande diventa quattro bilocali. */
function inputFrazionamento(prezzo: number): InputCalcoloRoi {
  return {
    immobile: "Quartu Sant'Elena - Viale dei Dati Finti 27 (Semicentro)",
    link: "https://annunci.esempio.test/quartu-viale-dei-dati-finti-27",
    canale: "mercato_libero",
    regime: "privato_seconda_casa",
    renditaCatastale: 1050,
    prezzoAcquisto: prezzo,
    unitaIniziali: [{ nome: "Appartamento originario", mq: 152 }],
    unitaFinali: [
      { nome: "Unità A", mq: 36, prezzo: 92000 },
      { nome: "Unità B", mq: 38, prezzo: 95000 },
      { nome: "Unità C", mq: 40, prezzo: 98000 },
      { nome: "Unità D", mq: 38, prezzo: 95000 },
    ],
    superfici: { commerciali: 152, netti: 131 },
    durataMesi: { target: 16, migliore: 14 },
    notaioOneriAsta: 3300,
    opere: 106000,
    imprevisti: 8000,
    tecnicoPratiche: 11500,
    altriCosti: {
      condominio: 1200,
      comuneCatasto: 1850,
      costiMutuo: 0,
      utenzeVolture: 600,
      assicurazione: 900,
      avvocato: 0,
      stagingRenderPulizie: 2200,
      altroForfait: 1500,
    },
  };
}

/**
 * Il cambio d'uso in trattativa: un ufficio che diventa tre appartamenti. È il calcolo di esempio
 * con la cessione del preliminare: si firma versando la caparra e si cede il contratto ai compratori.
 */
function inputCambioUso(prezzo: number): InputCalcoloRoi {
  return {
    immobile: "Cagliari - Via Esempio 45 (Centro)",
    canale: "mercato_libero",
    regime: "privato_seconda_casa",
    renditaCatastale: 1150,
    prezzoAcquisto: prezzo,
    unitaIniziali: [{ nome: "Ufficio", mq: 160 }],
    unitaFinali: [
      { nome: "Bilocale A", mq: 48, prezzo: 136000 },
      { nome: "Bilocale B", mq: 50, prezzo: 139000 },
      { nome: "Trilocale", mq: 62, prezzo: 172000, prezzoMigliore: 180000 },
    ],
    superfici: { commerciali: 160, netti: 138 },
    durataMesi: { target: 14, migliore: 12 },
    notaioOneriAsta: 3500,
    opere: 118000,
    imprevisti: 9500,
    tecnicoPratiche: 12000,
    altriCosti: {
      condominio: 1600,
      comuneCatasto: 14500,
      costiMutuo: 0,
      utenzeVolture: 900,
      assicurazione: 850,
      avvocato: 1200,
      stagingRenderPulizie: 2400,
      altroForfait: 1500,
    },
    // In questa trattativa l'agenzia d'acquisto ha concordato una provvigione ridotta: è un parametro del calcolo.
    parametri: { provvigioneAcquisto: 0.02 },
  };
}

/** Le celle della cessione: il prezzo nel preliminare è quello dell'acquisto. */
const CESSIONE_CAMBIO_USO: InputCessionePreliminare = { prezzoAcquisto: null, caparra: 20000, notaioRegistrazione: 2500, utileMinimo: 60000 };
const PREZZO_CAMBIO_USO = 168000;

interface Veloce {
  dati: InputMaxVeloce;
  risultato: RisultatoMaxVeloce;
  max: number | null;
  limite: number | null;
}

function veloce(mq: number, zona: string, pratiche: number, senzaProvvigioneAcquisto = false): Veloce {
  const dati: InputMaxVeloce = { mq, zona, uscitaEuroMq: null, pratiche, senzaProvvigioneAcquisto };
  const risultato = calcolaMaxVeloce(dati, PARAMETRI_VELOCE);
  // Si salva l'estremo prudente, come il gestionale: lavori al massimo di riferimento.
  return { dati, risultato, max: risultato.conLavoriMassimi?.prezzoMax ?? null, limite: risultato.conLavoriMassimi?.prezzoLimite ?? null };
}

type Rispetto = "sotto" | "tra" | "sopra";

/** Un prezzo richiesto sotto l'offerta max, tra offerta max e prezzo limite, o sopra il limite. */
function prezzoRispetto(v: Veloce, dove: Rispetto): number {
  const max = v.max ?? 0;
  const limite = v.limite ?? 0;
  if (dove === "sotto") return Math.floor((max * 0.9) / 1000) * 1000;
  if (dove === "tra") return Math.round((max + limite) / 2 / 100) * 100;
  return Math.ceil((limite * 1.18) / 1000) * 1000;
}

/** Base d'asta e offerta minima (75%) per avere un certo colore di triage col nostro limite. */
function astaPerColore(limite: number, colore: "verde" | "giallo" | "grigio"): { base: number; minima: number } {
  const fattore = colore === "verde" ? 0.9 : colore === "giallo" ? 1.15 : 1.6;
  const base = Math.round((limite * fattore) / 0.75 / 1000) * 1000;
  return { base, minima: base * 0.75 };
}

// ─── Rubrica ───────────────────────────────────────────────────────────────────────────────

const telefono = (n: number) => `+39 000 000 0${String(n).padStart(3, "0")}`;

// Le schede delle persone con accesso esistono già (le crea avvio.ts): qui si completano.
const SCHEDE_UTENTI: Array<[string, Riga]> = [
  [K.aldo, { telefono: telefono(101), indirizzo: "Via delle Prove 1", cap: "09124", comune: "Cagliari", provincia: "CA", nazionalita: "Italiana", note: "Socio amministratore: segue aste, cassa e investitori." }],
  [K.sara, { telefono: telefono(102), indirizzo: "Viale dei Dati Finti 2", cap: "09045", comune: "Quartu Sant'Elena", provincia: "CA", nazionalita: "Italiana", note: "Socia: segue mercato libero, cantieri e Renovation." }],
  [K.nico, { telefono: telefono(103), comune: "Selargius", provincia: "CA", note: "Socio appena entrato: in affiancamento sulle aste." }],
  [K.tito, { telefono: telefono(104), azienda: "Studio Tecnico Finto", ruolo_aziendale: "Geometra", partita_iva: partitaIva(4), pec: "tito.tecnico.pec@esempio.test", indirizzo: "Via Esempio 4", cap: "09047", comune: "Selargius", provincia: "CA" }],
  [K.dora, { telefono: telefono(105), azienda: "Studio di Architettura Finto", ruolo_aziendale: "Architetta, direttrice lavori", partita_iva: partitaIva(5), pec: "dora.direttrice.pec@esempio.test", indirizzo: "Piazza Inventata 1", cap: "09124", comune: "Cagliari", provincia: "CA" }],
  [K.edilizia, { telefono: telefono(106), partita_iva: partitaIva(6), codice_destinatario: "ESEMP06", pec: "edilizia.esempio.pec@esempio.test", sito: "https://edilizia.esempio.test", indirizzo: "Via Esempio 12", cap: "09047", comune: "Selargius", provincia: "CA", note: "Referente: Ugo Impresa Finta." }],
  [K.ivo, { telefono: telefono(107), indirizzo: "Via delle Prove 7", cap: "09127", comune: "Cagliari", provincia: "CA", nazionalita: "Italiana", note: "Investitore: prestito sull'asta, operazione per suo conto sul frazionamento." }],
  [K.ingrid, { telefono: telefono(108), nazione: "DE", nazionalita: "Tedesca", note: "Investitrice: preferisce l'inglese, rendiconti in inglese." }],
  [K.chloe, { telefono: telefono(109), nazione: "GB", nazionalita: "Britannica", note: "Si trasferisce a Cagliari dal Regno Unito; parla inglese." }],
];

const CONTATTI: Riga[] = [
  { id: K.agenteMarta, nome: "Marta Agente Esempio", categorie: ["agente"], telefono: telefono(201), email: "marta.agente@esempio.test", azienda: "Agenzia Immobiliare Esempio", ruolo_aziendale: "Agente", comune: "Cagliari", provincia: "CA" },
  { id: K.agentePaolo, nome: "Paolo Agente Finto", categorie: ["agente"], telefono: telefono(202), email: "paolo.agente@esempio.test", azienda: "Case Finte Immobiliare", ruolo_aziendale: "Titolare", comune: "Quartu Sant'Elena", provincia: "CA" },
  { id: K.agenteGiulia, nome: "Giulia Agente Prova", categorie: ["agente"], telefono: telefono(203), email: "giulia.agente@esempio.test", azienda: "Prova Casa Agenzia", ruolo_aziendale: "Agente", comune: "Selargius", provincia: "CA" },
  { id: K.venditore, nome: "Vittorio Venditore Esempio", categorie: ["venditore"], telefono: telefono(204), comune: "Quartu Sant'Elena", provincia: "CA", note: "Ha venduto l'appartamento di Viale dei Dati Finti 27." },
  { id: K.proprietario, nome: "Ettore Proprietario Prova", categorie: ["venditore"], telefono: telefono(205), email: "ettore.proprietario@esempio.test", comune: "Cagliari", provincia: "CA", note: "Vende da sé, senza agenzia: vuole chiudere entro l'anno." },
  { id: K.delegata, nome: "Avv. Delia Delegata Esempio", categorie: ["delegato", "professionista"], telefono: telefono(206), pec: "delia.delegata.pec@esempio.test", azienda: "Studio Legale Esempio", partita_iva: partitaIva(16), indirizzo: "Via Esempio 60", cap: "09125", comune: "Cagliari", provincia: "CA" },
  { id: K.custode, nome: "Carlo Custode Finto", categorie: ["custode"], telefono: telefono(207), email: "custode@esempio.test", azienda: "Istituto Vendite Giudiziarie Esempio", comune: "Cagliari", provincia: "CA" },
  { id: K.notaio, nome: "Nino Notaio Esempio", categorie: ["notaio", "professionista"], telefono: telefono(208), pec: "nino.notaio.pec@esempio.test", azienda: "Studio Notarile Esempio", partita_iva: partitaIva(18), indirizzo: "Piazza Inventata 8", cap: "09124", comune: "Cagliari", provincia: "CA" },
  { id: K.commercialista, nome: "Carla Commercialista Prova", categorie: ["professionista"], telefono: telefono(209), email: "carla.commercialista@esempio.test", azienda: "Studio Contabile Prova", ruolo_aziendale: "Commercialista", partita_iva: partitaIva(19), comune: "Cagliari", provincia: "CA" },
  { id: K.amministratoreCondominio, nome: "Mario Amministratore Esempio", categorie: ["professionista"], telefono: telefono(210), email: "condominio@esempio.test", ruolo_aziendale: "Amministratore di condominio", comune: "Cagliari", provincia: "CA" },
  { id: K.impianti, tipo: "societa", nome: "Impianti Finti Srl", categorie: ["impiantista"], telefono: telefono(211), email: "impianti.finti@esempio.test", pec: "impianti.finti.pec@esempio.test", partita_iva: partitaIva(21), codice_destinatario: "FINTI11", indirizzo: "Via delle Prove 90", cap: "09042", comune: "Monserrato", provincia: "CA" },
  { id: K.costruzioni, tipo: "societa", nome: "Costruzioni Prova Srl", categorie: ["impresa"], telefono: telefono(212), email: "costruzioni.prova@esempio.test", pec: "costruzioni.prova.pec@esempio.test", partita_iva: partitaIva(22), codice_destinatario: "PROVA12", indirizzo: "Viale dei Dati Finti 30", cap: "09032", comune: "Assemini", provincia: "CA" },
  { id: K.ristrutturazioni, tipo: "societa", nome: "Ristrutturazioni Example Srl", categorie: ["impresa"], telefono: telefono(213), email: "ristrutturazioni.example@esempio.test", partita_iva: partitaIva(23), codice_destinatario: "EXAMP13", comune: "Cagliari", provincia: "CA" },
  { id: K.edilInventata, tipo: "societa", nome: "Edil Inventata Snc", categorie: ["impresa"], telefono: telefono(214), email: "edil.inventata@esempio.test", partita_iva: partitaIva(24), codice_destinatario: "INVEN14", comune: "Quartucciu", provincia: "CA" },
  { id: K.geometra, nome: "Gino Geometra Prova", categorie: ["tecnico"], telefono: telefono(215), email: "gino.geometra@esempio.test", azienda: "Studio Tecnico Prova", ruolo_aziendale: "Geometra", partita_iva: partitaIva(25), comune: "Quartu Sant'Elena", provincia: "CA" },
  { id: K.partner, nome: "Pietro Partner Esempio", categorie: ["partner"], telefono: telefono(216), email: "pietro.partner@esempio.test", azienda: "Relocation Esempio", ruolo_aziendale: "Consulente per chi si trasferisce", comune: "Cagliari", provincia: "CA", note: "Segnala clienti stranieri: una percentuale della nostra fee per dodici mesi (listino di esempio)." },
  { id: K.fornitore, tipo: "societa", nome: "Fornitore Materiali Esempio Srl", categorie: ["fornitore"], telefono: telefono(217), email: "materiali@esempio.test", partita_iva: partitaIva(27), codice_destinatario: "MATER17", comune: "Selargius", provincia: "CA" },
  { id: K.acquirenteA, nome: "Andrea Acquirente Esempio", categorie: ["altro"], telefono: telefono(218), email: "andrea.acquirente@esempio.test", note: "Ha comprato l'Unità A di Viale dei Dati Finti 27." },
  { id: K.acquirenteB, nome: "Beatrice Acquirente Finta", categorie: ["altro"], telefono: telefono(219), note: "Ha comprato l'Unità B di Viale dei Dati Finti 27." },
  { id: K.acquirenteC, nome: "Luca Acquirente Prova", categorie: ["altro"], telefono: telefono(220), email: "luca.acquirente@esempio.test", note: "Preliminare firmato per l'Unità C." },
  { id: K.clienteDiego, nome: "Diego Cliente Prova", categorie: ["cliente"], telefono: telefono(221), email: "diego.cliente@esempio.test", comune: "Quartu Sant'Elena", provincia: "CA" },
  { id: K.clienteEmma, nome: "Emma Example Client", categorie: ["cliente"], telefono: telefono(222), email: "emma.client@esempio.test", nazione: "IE", nazionalita: "Irlandese" },
  { id: K.clienteFranco, nome: "Franco Cliente Finto", categorie: ["cliente"], telefono: telefono(223), email: "franco.cliente@esempio.test", comune: "Monserrato", provincia: "CA" },
  { id: K.clienteGreta, nome: "Greta Cliente Esempio", categorie: ["cliente"], telefono: telefono(224), email: "greta.cliente@esempio.test", comune: "Cagliari", provincia: "CA" },
  { id: K.agenziaArchiviata, tipo: "societa", nome: "Vecchia Agenzia Esempio", categorie: ["agente"], telefono: telefono(225), archiviato: true, note: "Ha chiuso: non lavora più." },
];

async function seminaRubrica(pg: PGlite): Promise<void> {
  for (const [contatto, campi] of SCHEDE_UTENTI) await aggiorna(pg, "contatti", contatto, campi);
  await inserisci(pg, "contatti", CONTATTI.map((c) => ({ tipo: "persona", ...c })));

  // Dati riservati cifrati con la chiave dichiarata della modalità dimostrativa.
  const cifratore = creaCifratore(leggiChiavi(CHIAVE_DEMO));
  const riservati: Array<{ contatto: string; codiceFiscale?: string; iban?: string; documento?: string }> = [
    { contatto: K.aldo, codiceFiscale: codiceFiscale("SMPLDA", "80A01"), iban: ibanItaliano(101) },
    { contatto: K.sara, codiceFiscale: codiceFiscale("SMPSRA", "82B41"), iban: ibanItaliano(102) },
    { contatto: K.tito, codiceFiscale: codiceFiscale("FNTTTI", "78C15"), iban: ibanItaliano(104) },
    { contatto: K.edilizia, iban: ibanItaliano(106) },
    {
      contatto: K.ivo,
      codiceFiscale: codiceFiscale("SMPVIO", "75D10"),
      iban: ibanItaliano(107),
      documento: "Carta d'identità n. CA00000107, rilasciata dal Comune di Esempio, scadenza 31/12/2031 (documento finto)",
    },
    { contatto: K.ingrid, iban: ibanFinto("DE", "000000000000000108"), documento: "Passport n. C00000108, Example Authority, expires 31/12/2030 (fake document)" },
    { contatto: K.chloe, documento: "Passport n. 000000109, Example Office, expires 30/06/2032 (fake document)" },
  ];
  await inserisci(
    pg,
    "contatti_riservati",
    riservati.map((r) => ({
      contatto_id: r.contatto,
      codice_fiscale_cifrato: r.codiceFiscale ? cifratore.cifra(r.codiceFiscale, contestoContatto("codice_fiscale", r.contatto)) : null,
      iban_cifrato: r.iban ? cifratore.cifra(r.iban, contestoContatto("iban", r.contatto)) : null,
      documento_cifrato: r.documento ? cifratore.cifra(r.documento, contestoContatto("documento", r.contatto)) : null,
      iban_finale: r.iban ? r.iban.slice(-4) : null,
      chiave_versione: cifratore.versioneAttuale,
    })),
  );
}

// ─── Scouting: beni, Pipeline, aste, calcoli ───────────────────────────────────────────────

interface SpecAnnuncio {
  bene: string;
  annuncio: string;
  comune: string;
  via: string;
  civico: string;
  zona: string;
  cap: string;
  tipologia: string;
  mq: number;
  piano?: string;
  categoria_catastale?: string;
  occupazione: string;
  contatto: string;
  stato: string;
  /** Per gli archiviati: lo stato da cui si è archiviato e il motivo. */
  archivio?: { prima: string; motivo: string; giorni: number };
  prossima: string | null;
  quando: number | null;
  categoria: string | null;
  struttura?: string;
  fonte: string;
  creato: number;
  /** Max veloce: pratiche stimate e dove sta il prezzo richiesto. Senza: niente calcolo. */
  veloce?: { pratiche: number; prezzo: Rispetto };
  prezzo?: number;
}

const ANNUNCI: readonly SpecAnnuncio[] = [
  { bene: B.daChiamare[0] as string, annuncio: id("d7", 2), comune: "Cagliari", via: "Via Esempio", civico: "3", zona: "Periferia", cap: "09134", tipologia: "appartamento", mq: 105, piano: "4", categoria_catastale: "A/3", occupazione: "libero", contatto: K.agenteMarta, stato: "da_chiamare", prossima: "Chiamare Marta: planimetria e spese condominiali", quando: -2, categoria: "fraz", fonte: "Portale annunci", creato: -9, veloce: { pratiche: 5000, prezzo: "sopra" } },
  { bene: B.daChiamare[1] as string, annuncio: id("d7", 3), comune: "Selargius", via: "Via delle Prove", civico: "40", zona: "Hinterland", cap: "09047", tipologia: "locale_commerciale", mq: 140, piano: "T", categoria_catastale: "C/1", occupazione: "libero_al_rogito", contatto: K.agenteMarta, stato: "da_chiamare", prossima: "Chiedere se il cambio d'uso è già stato sentito in Comune", quando: 2, categoria: "cambio_uso", fonte: "Portale annunci", creato: -6, veloce: { pratiche: 9000, prezzo: "tra" } },
  { bene: B.daChiamare[2] as string, annuncio: id("d7", 4), comune: "Monserrato", via: "Viale dei Dati Finti", civico: "8", zona: "Hinterland", cap: "09042", tipologia: "appartamento", mq: 70, piano: "1", categoria_catastale: "A/3", occupazione: "libero", contatto: K.agenteMarta, stato: "da_chiamare", prossima: "Richiamare al rientro dell'agente", quando: 12, categoria: "occasione", fonte: "Agenzia", creato: -4, veloce: { pratiche: 3500, prezzo: "sotto" } },
  { bene: B.daVedere, annuncio: id("d7", 5), comune: "Quartucciu", via: "Via Esempio", civico: "21", zona: "Hinterland", cap: "09044", tipologia: "casa", mq: 128, categoria_catastale: "A/7", occupazione: "locato", contatto: K.agenteGiulia, stato: "da_vedere", prossima: "Visita con l'inquilino: chiedere la scadenza del contratto", quando: 5, categoria: "fraz", fonte: "Agenzia", creato: -15, veloce: { pratiche: 6000, prezzo: "tra" } },
  { bene: B.daOffrire, annuncio: id("d7", 6), comune: "Cagliari", via: "Piazza Inventata", civico: "11", zona: "Semicentro", cap: "09127", tipologia: "appartamento", mq: 118, piano: "2", categoria_catastale: "A/2", occupazione: "libero", contatto: K.agentePaolo, stato: "da_offrire", prossima: "Preparare l'offerta dopo il sopralluogo", quando: 1, categoria: "fraz", fonte: "Agenzia", creato: -20, veloce: { pratiche: 5500, prezzo: "sotto" } },
  { bene: B.offertaFatta, annuncio: id("d7", 7), comune: "Assemini", via: "Via delle Prove", civico: "2", zona: "Hinterland", cap: "09032", tipologia: "appartamento", mq: 90, piano: "3", categoria_catastale: "A/3", occupazione: "libero_al_rogito", contatto: K.agenteGiulia, stato: "offerta_fatta", prossima: "Aspettare la risposta del venditore", quando: 6, categoria: "occasione", struttura: "acquisto", fonte: "Agenzia", creato: -30, veloce: { pratiche: 4000, prezzo: "tra" } },
  { bene: B.trattativa, annuncio: id("d7", 8), comune: "Cagliari", via: "Via Esempio", civico: "45", zona: "Centro", cap: "09124", tipologia: "ufficio", mq: 160, piano: "1", categoria_catastale: "A/10", occupazione: "libero", contatto: K.proprietario, stato: "trattativa", prossima: "Rilanciare proponendo la cessione del preliminare", quando: -1, categoria: "cambio_uso", struttura: "cessione_preliminare", fonte: "Passaparola", creato: -45, veloce: { pratiche: 9500, prezzo: "sopra" } },
  { bene: B.archiviati[0] as string, annuncio: id("d7", 9), comune: "Quartu Sant'Elena", via: "Via Esempio", civico: "9", zona: "Periferia", cap: "09045", tipologia: "appartamento", mq: 95, piano: "2", occupazione: "libero", contatto: K.agenteMarta, stato: "archiviato", archivio: { prima: "da_offrire", motivo: "prezzo_numeri", giorni: -50 }, prossima: null, quando: null, categoria: "fraz", fonte: "Portale annunci", creato: -70, veloce: { pratiche: 4500, prezzo: "sopra" } },
  { bene: B.archiviati[1] as string, annuncio: id("d7", 10), comune: "Selargius", via: "Piazza Inventata", civico: "4", zona: "Hinterland", cap: "09047", tipologia: "villa", mq: 180, occupazione: "libero", contatto: K.agenteGiulia, stato: "archiviato", archivio: { prima: "da_vedere", motivo: "venduto_ritirato", giorni: -40 }, prossima: null, quando: null, categoria: "fraz", fonte: "Agenzia", creato: -60, prezzo: 289000 },
  { bene: B.archiviati[2] as string, annuncio: id("d7", 11), comune: "Cagliari", via: "Via delle Prove", civico: "77", zona: "Periferia", cap: "09134", tipologia: "appartamento", mq: 85, piano: "5", occupazione: "occupato", contatto: K.agenziaArchiviata, stato: "archiviato", archivio: { prima: "da_chiamare", motivo: "occupato", giorni: -85 }, prossima: null, quando: null, categoria: "occasione", fonte: "Agenzia", creato: -90, veloce: { pratiche: 4000, prezzo: "tra" } },
  { bene: B.senzaCalcolo, annuncio: id("d7", 12), comune: "Cagliari", via: "Via delle Prove", civico: "120", zona: "Periferia", cap: "09134", tipologia: "appartamento", mq: 80, piano: "1", occupazione: "da_chiedere", contatto: K.agentePaolo, stato: "da_vedere", prossima: "Chiedere se l'appartamento è libero", quando: -4, categoria: null, fonte: "Cartello in strada", creato: -12, prezzo: 99000 },
];

type ColoreLotto = "verde" | "giallo" | "grigio" | "nd";

interface SpecLotto {
  lotto: string;
  bene: string;
  comune: string;
  via: string;
  civico: string;
  zona: string | null;
  cap: string;
  tipologia: string;
  mq: number | null;
  rge: string;
  censimento: string;
  stato: string;
  colore: ColoreLotto;
  pratiche?: number;
  esperimento: number;
  /** Per i lotti del Censimento e i vivi: data d'asta, in giorni da oggi. */
  asta?: number;
  creato: number;
  extra?: Riga;
}

// Il Censimento, i Lotti vivi e l'archivio. L'asta che abbiamo vinto è a parte (il primo lotto).
const LOTTI: readonly SpecLotto[] = [
  { lotto: ID_DEMO.lotti.censimento[0], bene: B.censimento[0] as string, comune: "Cagliari", via: "Via delle Prove", civico: "101", zona: "Periferia", cap: "09134", tipologia: "appartamento", mq: 85, rge: "903/2025", censimento: "nuovo", stato: "da_studiare", colore: "verde", pratiche: 4000, esperimento: 1, asta: 30, creato: -3, extra: { visita_entro: 5 } },
  { lotto: ID_DEMO.lotti.censimento[1], bene: B.censimento[1] as string, comune: "Quartu Sant'Elena", via: "Viale dei Dati Finti", civico: "3", zona: "Semicentro", cap: "09045", tipologia: "appartamento", mq: 110, rge: "904/2025", censimento: "nuovo", stato: "da_studiare", colore: "giallo", pratiche: 5000, esperimento: 2, asta: 38, creato: -5 },
  { lotto: ID_DEMO.lotti.censimento[2], bene: B.censimento[2] as string, comune: "Selargius", via: "Via Esempio", civico: "77", zona: "Hinterland", cap: "09047", tipologia: "casa", mq: 140, rge: "905/2025", censimento: "nuovo", stato: "da_studiare", colore: "grigio", pratiche: 6000, esperimento: 1, asta: 45, creato: -2 },
  { lotto: ID_DEMO.lotti.censimento[3], bene: B.censimento[3] as string, comune: "Monserrato", via: "Piazza Inventata", civico: "9", zona: null, cap: "09042", tipologia: "box", mq: null, rge: "906/2025", censimento: "nuovo", stato: "da_studiare", colore: "nd", esperimento: 1, asta: 52, creato: -1 },
  { lotto: ID_DEMO.lotti.watchlist, bene: B.watchlist, comune: "Assemini", via: "Via delle Prove", civico: "15", zona: "Hinterland", cap: "09032", tipologia: "appartamento", mq: 75, rge: "902/2025", censimento: "watchlist", stato: "da_studiare", colore: "giallo", pratiche: 3500, esperimento: 3, asta: 60, creato: -40, extra: { prossima_mossa: "Aspettare il prossimo ribasso", quando: 50 } },
  { lotto: ID_DEMO.lotti.scartato, bene: B.scartato, comune: "Quartucciu", via: "Via Esempio", civico: "30", zona: "Hinterland", cap: "09044", tipologia: "appartamento", mq: 95, rge: "908/2025", censimento: "scartato", stato: "abbandonato", colore: "verde", pratiche: 4500, esperimento: 1, asta: 25, creato: -25, extra: { motivo_scarto: "Veranda e soppalco abusivi non sanabili, secondo la perizia" } },
  { lotto: ID_DEMO.lotti.vivi[0], bene: B.lottiVivi[0] as string, comune: "Cagliari", via: "Viale dei Dati Finti", civico: "41", zona: "Semicentro", cap: "09127", tipologia: "appartamento", mq: 100, rge: "907/2025", censimento: "promosso", stato: "visita_fissata", colore: "verde", pratiche: 5000, esperimento: 2, asta: 4, creato: -60, extra: { modalita: "telematica", visita: 1, prossima_mossa: "Visita con il custode, poi il calcolo preventivo", quando: 1, rilancio_minimo: 1500 } },
  { lotto: ID_DEMO.lotti.vivi[1], bene: B.lottiVivi[1] as string, comune: "Quartu Sant'Elena", via: "Via delle Prove", civico: "66", zona: "Periferia", cap: "09045", tipologia: "appartamento", mq: 120, rge: "909/2025", censimento: "promosso", stato: "visita_fissata", colore: "giallo", pratiche: 5000, esperimento: 1, asta: 7, creato: -21, extra: { modalita: "sincrona_mista", visita: 3, prossima_mossa: "Visita; se regge, preparare l'offerta", quando: 3, rilancio_minimo: 2000 } },
];

interface SpecArchivio {
  lotto: string;
  bene: string;
  comune: string;
  via: string;
  civico: string;
  zona: string;
  cap: string;
  mq: number;
  rge: string;
  esiti: Array<{
    giorni: number;
    base: number;
    esito: "aggiudicato_altri" | "deserta" | "rinviata";
    /** Aggiudicazione in percentuale della base. */
    percentuale?: number;
    offerenti?: number;
    fatto: string;
    nostraOfferta?: number;
    nota?: string;
  }>;
}

const ARCHIVIO_ASTE: readonly SpecArchivio[] = [
  {
    lotto: ID_DEMO.lotti.archivio[0], bene: B.archivioAste[0] as string, comune: "Cagliari", via: "Via Esempio", civico: "50", zona: "Centro", cap: "09124", mq: 90, rge: "880/2024",
    esiti: [
      { giorni: -300, base: 180000, esito: "deserta", fatto: "studiato", offerenti: 0 },
      { giorni: -210, base: 135000, esito: "aggiudicato_altri", percentuale: 1.24, offerenti: 6, fatto: "visitato", nota: "Gara molto partecipata: chiusa ben sopra la base." },
    ],
  },
  {
    lotto: ID_DEMO.lotti.archivio[1], bene: B.archivioAste[1] as string, comune: "Quartu Sant'Elena", via: "Via Esempio", civico: "14", zona: "Semicentro", cap: "09045", mq: 100, rge: "881/2024",
    esiti: [{ giorni: -120, base: 120000, esito: "aggiudicato_altri", percentuale: 1.0667, offerenti: 4, fatto: "offerta", nostraOfferta: 112000, nota: "Abbiamo offerto 112.000 €: superati in gara." }],
  },
  {
    lotto: ID_DEMO.lotti.archivio[2], bene: B.archivioAste[2] as string, comune: "Selargius", via: "Viale dei Dati Finti", civico: "6", zona: "Hinterland", cap: "09047", mq: 120, rge: "882/2024",
    esiti: [
      { giorni: -260, base: 128000, esito: "deserta", fatto: "niente", offerenti: 0 },
      { giorni: -170, base: 96000, esito: "deserta", fatto: "studiato", offerenti: 0 },
      { giorni: -80, base: 72000, esito: "aggiudicato_altri", percentuale: 0.81, offerenti: 1, fatto: "studiato", nota: "Un solo offerente, poco sopra l'offerta minima." },
    ],
  },
  {
    lotto: ID_DEMO.lotti.archivio[3], bene: B.archivioAste[3] as string, comune: "Monserrato", via: "Via delle Prove", civico: "23", zona: "Hinterland", cap: "09042", mq: 80, rge: "883/2024",
    esiti: [{ giorni: -95, base: 85000, esito: "aggiudicato_altri", percentuale: 1, offerenti: 1, fatto: "niente" }],
  },
  {
    lotto: ID_DEMO.lotti.archivio[4], bene: B.archivioAste[4] as string, comune: "Assemini", via: "Piazza Inventata", civico: "2", zona: "Hinterland", cap: "09032", mq: 105, rge: "884/2024",
    esiti: [
      { giorni: -150, base: 99000, esito: "rinviata", fatto: "visitato", nota: "Rinviata su istanza del debitore." },
      { giorni: -60, base: 99000, esito: "aggiudicato_altri", percentuale: 0.95, offerenti: 2, fatto: "visitato" },
    ],
  },
];

interface Conti {
  astaPreventivo: RisultatoCalcoloRoi;
  astaDefinitivo: RisultatoCalcoloRoi;
  frazPreventivo: RisultatoCalcoloRoi;
  frazDefinitivo: RisultatoCalcoloRoi;
  cambioUsoPreventivo: RisultatoCalcoloRoi;
  cambioUsoCessione: RisultatoCessionePreliminare;
  astaVeloce: Veloce;
  frazVeloce: Veloce;
  annunci: Map<string, Veloce>;
  lotti: Map<string, Veloce>;
}

function calcolaConti(): Conti {
  const annunci = new Map<string, Veloce>();
  for (const a of ANNUNCI) if (a.veloce) annunci.set(a.bene, veloce(a.mq, a.zona, a.veloce.pratiche));
  const lotti = new Map<string, Veloce>();
  for (const l of LOTTI) if (l.mq && l.zona && l.pratiche) lotti.set(l.bene, veloce(l.mq, l.zona, l.pratiche, true));
  return {
    astaPreventivo: calcolaRoi(inputAsta(90000), PARAMETRI_ROI),
    astaDefinitivo: calcolaRoi(inputAsta(98500), PARAMETRI_ROI),
    frazPreventivo: calcolaRoi(inputFrazionamento(105000), PARAMETRI_ROI),
    frazDefinitivo: calcolaRoi(inputFrazionamento(100000), PARAMETRI_ROI),
    cambioUsoPreventivo: calcolaRoi(inputCambioUso(PREZZO_CAMBIO_USO), PARAMETRI_ROI),
    cambioUsoCessione: calcolaCessionePreliminare(inputCambioUso(PREZZO_CAMBIO_USO), CESSIONE_CAMBIO_USO, PARAMETRI_ROI),
    astaVeloce: veloce(96, "Centro", 7500, true),
    frazVeloce: veloce(152, "Semicentro", 11500),
    annunci,
    lotti,
  };
}

async function seminaScouting(pg: PGlite, c: Calendario, conti: Conti): Promise<void> {
  // I beni, nell'ordine che decide i codici: prima le tre operazioni di esempio.
  const beni: Riga[] = [
    {
      id: B.frazionamento, canale: "mercato", comune: "Quartu Sant'Elena", via: "Viale dei Dati Finti", civico: "27", zona: "Semicentro",
      provincia: "CA", cap: "09045", tipologia: "appartamento", piano: "1", mq_commerciali: 152, mq_netti: 131, unita_iniziali: 1,
      foglio: "21", particella: "1088", subalterno: "4", categoria_catastale: "A/3", rendita: 1050, occupazione: "libero",
      link: "https://annunci.esempio.test/quartu-viale-dei-dati-finti-27",
      offerta_max: conti.frazDefinitivo.offertaMax, prezzo_limite: conti.frazDefinitivo.prezzoLimite, fonte_max: "calcolo",
      max_aggiornato_il: c.t(-420), creato_da: U.sara, creato_il: c.t(-460),
    },
    ...ANNUNCI.map((a) => {
      const v = conti.annunci.get(a.bene);
      // L'ufficio in trattativa ha già il suo Calcolo ROI: offerta max e prezzo limite vengono da lì.
      const roi = a.bene === B.trattativa && conti.cambioUsoPreventivo.offertaMax !== null ? conti.cambioUsoPreventivo : null;
      return {
        id: a.bene, canale: "mercato", comune: a.comune, via: a.via, civico: a.civico, zona: a.zona, provincia: "CA", cap: a.cap,
        tipologia: a.tipologia, piano: a.piano, mq_commerciali: a.mq, unita_iniziali: 1, categoria_catastale: a.categoria_catastale,
        occupazione: a.occupazione, link: `https://annunci.esempio.test/${a.annuncio.slice(-4)}`,
        offerta_max: roi ? roi.offertaMax : (v?.max ?? null), prezzo_limite: roi ? roi.prezzoLimite : (v?.limite ?? null),
        fonte_max: roi ? "calcolo" : v ? "veloce" : null,
        max_aggiornato_il: roi ? c.t(-2) : v ? c.t(a.creato + 1) : null, creato_da: U.sara, creato_il: c.t(a.creato),
      };
    }),
    {
      id: B.asta, canale: "asta", comune: "Cagliari", via: "Via delle Prove", civico: "14", zona: "Centro", provincia: "CA", cap: "09124",
      tipologia: "appartamento", piano: "3", mq_commerciali: 96, mq_netti: 82, mq_balconi: 8, unita_iniziali: 1, foglio: "17",
      particella: "512", subalterno: "9", categoria_catastale: "A/2", rendita: 980, occupazione: "libero",
      link: "https://aste.esempio.test/901-2025-lotto-1",
      offerta_max: conti.astaDefinitivo.offertaMax, prezzo_limite: conti.astaDefinitivo.prezzoLimite, fonte_max: "calcolo",
      max_aggiornato_il: c.t(-173), creato_da: U.aldo, creato_il: c.t(-260),
    },
    ...[...LOTTI, ...ARCHIVIO_ASTE.map((a) => ({ ...a, tipologia: "appartamento", creato: a.esiti[0]?.giorni ?? -300 }))].map((l) => {
      const v = conti.lotti.get(l.bene);
      return {
        id: l.bene, canale: "asta", comune: l.comune, via: l.via, civico: l.civico, zona: l.zona, provincia: "CA", cap: l.cap,
        tipologia: l.tipologia, mq_commerciali: l.mq, link: `https://aste.esempio.test/${l.rge.replace("/", "-")}-lotto-1`,
        occupazione: l.tipologia === "box" ? "da_chiedere" : "libero",
        offerta_max: v?.max ?? null, prezzo_limite: v?.limite ?? null, fonte_max: v ? "veloce" : null,
        max_aggiornato_il: v ? c.t(l.creato + 1) : null, creato_da: U.aldo, creato_il: c.t(l.creato - 20),
      };
    }),
    {
      id: B.renovation, canale: "cliente", comune: "Cagliari", via: "Piazza Inventata", civico: "5", interno: "scala B, piano 2",
      zona: "Centro", provincia: "CA", cap: "09124", tipologia: "appartamento", piano: "2", mq_commerciali: 110, mq_netti: 94,
      mq_balconi: 6, unita_iniziali: 1, categoria_catastale: "A/2", rendita: 1240, occupazione: "libero",
      creato_da: U.sara, creato_il: c.t(-150),
    },
  ];
  // Offerta max e prezzo limite (con fonte e data) stanno nei dati riservati del bene, che leggono
  // solo gli interni (migrazione 0030): si tolgono dalle righe dei beni e vanno in beni_riservati.
  const riservate = ["offerta_max", "prezzo_limite", "fonte_max", "max_aggiornato_il"];
  await inserisci(pg, "beni", beni.map((b) => Object.fromEntries(Object.entries(b).filter(([k]) => !riservate.includes(k)))));
  await inserisci(
    pg,
    "beni_riservati",
    beni
      .filter((b) => riservate.some((k) => b[k] !== undefined && b[k] !== null))
      .map((b) => ({ id: b.id, ...Object.fromEntries(riservate.map((k) => [k, b[k] ?? null])) })),
  );

  // Le Note mie le scrive solo l'amministratore, dal gestionale: si entra come lui.
  const noteMie = (bene: string, testo: string) =>
    pg.query(
      "insert into public.beni_riservati (id, note_mie) values ($1, $2) on conflict (id) do update set note_mie = excluded.note_mie",
      [bene, testo],
    );
  await come(pg, U.aldo, async () => {
    await noteMie(B.asta, "Vinta al secondo esperimento sopra il max ma sotto il limite: margine buono solo se le opere restano entro 66.000 €.");
    await noteMie(B.frazionamento, "Unità D: se entro fine mese non arriva una proposta, scendere a 92.500 €.");
    await noteMie(B.trattativa, "Il proprietario vuole chiudere entro l'anno: insistere sulla cessione del preliminare.");
  });

  // Pipeline: un annuncio per bene. Gli archiviati nascono vivi e poi si archiviano, così il
  // trigger ricorda lo stato da cui si veniva (per rimetterli in Pipeline).
  const prezzo = (a: SpecAnnuncio) => {
    const v = conti.annunci.get(a.bene);
    return v && a.veloce ? prezzoRispetto(v, a.veloce.prezzo) : (a.prezzo ?? null);
  };
  await inserisci(pg, "annunci", [
    {
      id: ID_DEMO.annunci.frazionamento, bene_id: B.frazionamento, contatto_id: K.agentePaolo, prezzo_richiesto: 115000, struttura: "acquisto",
      stato: "trattativa", prossima_mossa: "Diventato un'operazione: tenere l'agente aggiornato sulle vendite", quando: c.g(3),
      categoria: "fraz", fonte: "Agenzia", creato_da: U.sara, creato_il: c.t(-460),
    },
    ...ANNUNCI.map((a) => ({
      id: a.annuncio, bene_id: a.bene, contatto_id: a.contatto, prezzo_richiesto: prezzo(a), struttura: a.struttura ?? "da_decidere",
      stato: a.archivio ? a.archivio.prima : a.stato, prossima_mossa: a.prossima, quando: a.quando === null ? null : c.g(a.quando),
      categoria: a.categoria, fonte: a.fonte, creato_da: U.sara, creato_il: c.t(a.creato),
    })),
  ]);
  for (const a of ANNUNCI) {
    if (!a.archivio) continue;
    await aggiorna(pg, "annunci", a.annuncio, { stato: "archiviato", motivo: a.archivio.motivo });
    await aggiorna(pg, "annunci", a.annuncio, { archiviato_il: c.t(a.archivio.giorni) });
  }

  // Aste: il lotto vinto, il Censimento, i Lotti vivi e l'archivio degli esiti.
  const astaVinta: Riga = {
    id: ID_DEMO.lotti.asta, bene_id: B.asta, tribunale: "Tribunale Esempio", rge: "901/2025", numero_lotto: "1",
    delegato_id: K.delegata, custode_id: K.custode, esperimento: 2, prezzo_base: 105000, offerta_minima: 78750,
    rilancio_minimo: 2000, cauzione_percentuale: 10, termine_offerte: c.t(-171, "12:00"), data_asta: c.t(-170, "10:00"),
    modalita: "telematica", visita: c.t(-190, "10:00"), censimento: "chiuso", stato: "aggiudicato",
    prossima_mossa: null, creato_da: U.aldo, creato_il: c.t(-260),
  };
  const lotti: Riga[] = [astaVinta];
  for (const l of LOTTI) {
    const v = conti.lotti.get(l.bene);
    const colore = l.colore === "nd" || !v?.limite ? null : l.colore;
    const prezzi = colore ? astaPerColore(v?.limite ?? 0, colore) : { base: 24000, minima: 18000 };
    const extra = l.extra ?? {};
    lotti.push({
      id: l.lotto, bene_id: l.bene, tribunale: "Tribunale Esempio", rge: l.rge, numero_lotto: "1", delegato_id: K.delegata,
      custode_id: K.custode, esperimento: l.esperimento, prezzo_base: prezzi.base, offerta_minima: prezzi.minima,
      rilancio_minimo: extra.rilancio_minimo ?? 1000, cauzione_percentuale: 10,
      termine_offerte: l.asta !== undefined ? c.t(l.asta - 1, "12:00") : null,
      data_asta: l.asta !== undefined ? c.t(l.asta, l.censimento === "promosso" && l.asta === 7 ? "11:00" : "10:00") : null,
      modalita: extra.modalita ?? "telematica",
      visita_entro: typeof extra.visita_entro === "number" ? c.g(extra.visita_entro) : null,
      visita: typeof extra.visita === "number" ? c.t(extra.visita, extra.visita === 1 ? "10:30" : "16:00") : null,
      censimento: l.censimento, stato: l.stato,
      prossima_mossa: extra.prossima_mossa ?? null,
      quando: typeof extra.quando === "number" ? c.g(extra.quando) : null,
      motivo_scarto: extra.motivo_scarto ?? null, creato_da: U.aldo, creato_il: c.t(l.creato),
    });
  }
  for (const a of ARCHIVIO_ASTE) {
    const ultimo = a.esiti[a.esiti.length - 1];
    lotti.push({
      id: a.lotto, bene_id: a.bene, tribunale: "Tribunale Esempio", rge: a.rge, numero_lotto: "1", delegato_id: K.delegata,
      esperimento: a.esiti.length, prezzo_base: ultimo?.base, offerta_minima: (ultimo?.base ?? 0) * 0.75,
      data_asta: ultimo ? c.t(ultimo.giorni, "10:00") : null, termine_offerte: ultimo ? c.t(ultimo.giorni - 1, "12:00") : null,
      modalita: "telematica", censimento: "chiuso", stato: "non_aggiudicato", creato_da: U.aldo, creato_il: c.t((a.esiti[0]?.giorni ?? -300) - 20),
    });
  }
  await inserisci(pg, "lotti", lotti);

  const astaDef = conti.astaDefinitivo;
  const esiti: Riga[] = [
    {
      id: id("e8", 1), lotto_id: ID_DEMO.lotti.asta, esperimento: 1, data_asta: c.g(-240), prezzo_base: 140000, offerta_minima: 105000,
      nostro_max: conti.astaVeloce.max, nostro_limite: conti.astaVeloce.limite, cosa_abbiamo_fatto: "studiato", esito: "deserta",
      offerenti: 0, mq: 96, note: "Base troppo alta per i nostri numeri: aspettato il ribasso.",
    },
    {
      id: id("e8", 2), lotto_id: ID_DEMO.lotti.asta, esperimento: 2, data_asta: c.g(-170), prezzo_base: 105000, offerta_minima: 78750,
      nostro_max: astaDef.offertaMax, nostro_limite: astaDef.prezzoLimite, cosa_abbiamo_fatto: "gara", nostra_offerta: 98500,
      esito: "aggiudicato_noi", prezzo_aggiudicazione: 98500, offerenti: 2, mq: 96,
      note: "Gara partita da 95.000 €: vinta a 98.500 €, sopra l'offerta max ma sotto il prezzo limite.",
    },
    {
      id: id("e8", 3), lotto_id: ID_DEMO.lotti.vivi[0], esperimento: 1, data_asta: c.g(-90), prezzo_base: 0, offerta_minima: 0,
      cosa_abbiamo_fatto: "niente", esito: "deserta", offerenti: 0, mq: 100,
    },
  ];
  // Il primo esperimento del lotto vivo aveva una base più alta di un quarto.
  const vivo = lotti.find((l) => l.id === ID_DEMO.lotti.vivi[0]);
  const esitoVivo = esiti[2] as Riga;
  esitoVivo.prezzo_base = Number(vivo?.prezzo_base) / 0.75;
  esitoVivo.offerta_minima = Number(vivo?.prezzo_base);
  let numeroEsito = 4;
  for (const a of ARCHIVIO_ASTE) {
    a.esiti.forEach((e, i) => {
      esiti.push({
        id: id("e8", numeroEsito++), lotto_id: a.lotto, esperimento: i + 1, data_asta: c.g(e.giorni), prezzo_base: e.base,
        offerta_minima: e.base * 0.75, cosa_abbiamo_fatto: e.fatto, nostra_offerta: e.nostraOfferta ?? null, esito: e.esito,
        prezzo_aggiudicazione: e.percentuale ? Math.round(e.base * e.percentuale) : null, offerenti: e.offerenti ?? null,
        mq: a.mq, note: e.nota ?? null,
        nostro_max: e.nostraOfferta ? e.nostraOfferta : null, nostro_limite: e.nostraOfferta ? e.nostraOfferta + 6000 : null,
      });
    });
  }
  await inserisci(pg, "esiti_asta", esiti);

  // Calcoli salvati: dati, parametri e risultato del motore, con i numeri chiave.
  let numeroCalcolo = 1;
  // Stessa forma del gestionale (src/server/moduli/conti.ts): la cessione del preliminare, se c'è,
  // sta dentro i dati e dentro il risultato.
  const rigaRoi = (
    bene: string, tipo: string, titolo: string, input: InputCalcoloRoi, r: RisultatoCalcoloRoi, giorni: number, autore: string,
    cessione: { input: InputCessionePreliminare; risultato: RisultatoCessionePreliminare } | null = null,
  ): Riga => ({
    id: id("de", numeroCalcolo++), bene_id: bene, tipo, versione: 1, titolo, dati: cessione ? { ...input, cessione: cessione.input } : input,
    parametri: PARAMETRI_ROI, parametri_esempio: true,
    risultato: { ...r, cessione: cessione?.risultato ?? null }, offerta_max: r.offertaMax, prezzo_limite: r.prezzoLimite,
    roi_target: limita(r.scenari.target.roi), roe_target: limita(r.scenari.target.roeAnnuo),
    esito: r.esito === "incompleto" ? null : r.esito, creato_da: autore, creato_il: c.t(giorni),
  });
  const rigaVeloce = (bene: string, v: Veloce, giorni: number, autore: string): Riga => ({
    id: id("de", numeroCalcolo++), bene_id: bene, tipo: "veloce", versione: 1, dati: v.dati, parametri: PARAMETRI_VELOCE,
    parametri_esempio: true, risultato: v.risultato, offerta_max: v.max, prezzo_limite: v.limite, creato_da: autore, creato_il: c.t(giorni),
  });
  const calcoli: Riga[] = [
    rigaVeloce(B.asta, conti.astaVeloce, -258, U.aldo),
    rigaRoi(B.asta, "preventivo", "Prima della visita, a 90.000 €", inputAsta(90000), conti.astaPreventivo, -180, U.aldo),
    rigaRoi(B.asta, "definitivo", "Offerta da depositare: 98.500 €", inputAsta(98500), astaDef, -173, U.aldo),
    rigaVeloce(B.frazionamento, conti.frazVeloce, -458, U.sara),
    rigaRoi(B.frazionamento, "preventivo", "Prezzo trattato con l'agente", inputFrazionamento(105000), conti.frazPreventivo, -440, U.sara),
    rigaRoi(B.frazionamento, "definitivo", "Prezzo concordato: 100.000 €", inputFrazionamento(100000), conti.frazDefinitivo, -420, U.sara),
    rigaRoi(B.trattativa, "preventivo", "In cessione del preliminare, a 168.000 €", inputCambioUso(PREZZO_CAMBIO_USO), conti.cambioUsoPreventivo, -2, U.aldo, {
      input: CESSIONE_CAMBIO_USO,
      risultato: conti.cambioUsoCessione,
    }),
    ...ANNUNCI.flatMap((a) => {
      const v = conti.annunci.get(a.bene);
      return v ? [rigaVeloce(a.bene, v, a.creato + 1, U.sara)] : [];
    }),
    ...LOTTI.flatMap((l) => {
      const v = conti.lotti.get(l.bene);
      return v ? [rigaVeloce(l.bene, v, l.creato + 1, U.aldo)] : [];
    }),
  ];
  await inserisci(pg, "calcoli", calcoli);

  // Sopralluoghi: uno su un bene della Pipeline (con foto), uno sull'asta prima di offrire.
  await inserisci(pg, "sopralluoghi", [
    {
      id: ID_DEMO.sopralluoghi.pipeline, bene_id: B.daOffrire, quando: c.t(-3, "11:00"), giudizio: "promosso", autore_id: U.sara,
      note: "Secondo piano luminoso, due affacci. Bagno e impianti da rifare. Si divide bene in due unità con ingressi separati.",
      verifiche: [
        { voce: "Umidità e infiltrazioni", esito: "ok", nota: "Nessuna traccia" },
        { voce: "Impianto elettrico", esito: "ko", nota: "Da rifare completamente" },
        { voce: "Luce naturale", esito: "ok", nota: "Ottima, doppio affaccio" },
        { voce: "Distribuzione per il frazionamento", esito: "da_verificare", nota: "Due ingressi possibili: sentire il tecnico" },
        { voce: "Parti comuni e facciata", esito: "ok", nota: "Facciata rifatta da poco" },
      ],
      creato_il: c.t(-3, "12:00"),
    },
    {
      id: ID_DEMO.sopralluoghi.asta, bene_id: B.asta, quando: c.t(-190, "10:00"), giudizio: "promosso", autore_id: U.aldo,
      note: "Visita con il custode. Appartamento libero; da rifare impianti, bagno e cucina.",
      verifiche: [
        { voce: "Occupazione", esito: "ok", nota: "Libero, chiavi al custode" },
        { voce: "Infiltrazioni dal tetto", esito: "da_verificare", nota: "Macchia sul soffitto della camera" },
        { voce: "Impianto elettrico", esito: "ko", nota: "Da rifare" },
        { voce: "Conformità alla planimetria", esito: "ko", nota: "Cucina spostata rispetto alla planimetria catastale" },
      ],
      creato_il: c.t(-190, "12:30"),
    },
  ]);
}

// ─── Operazioni, cantieri e lavori ─────────────────────────────────────────────────────────

/** Le voci del computo: [categoria, descrizione, unità, quantità, prezzo di riferimento]. */
type VoceComputo = readonly [string, string, string, number, number];

const COMPUTO_ASTA: readonly VoceComputo[] = [
  ["Demolizioni", "Demolizione di tramezzi e rimozione pavimenti", "mq", 96, 28],
  ["Demolizioni", "Trasporto e smaltimento macerie", "a corpo", 1, 1800],
  ["Opere murarie", "Nuovi tramezzi in laterizio", "mq", 45, 48],
  ["Opere murarie", "Massetti e sottofondi", "mq", 82, 22],
  ["Impianti", "Impianto elettrico completo", "a corpo", 1, 9500],
  ["Impianti", "Impianto idrico-sanitario", "a corpo", 1, 7200],
  ["Impianti", "Climatizzazione a pompa di calore", "a corpo", 1, 6800],
  ["Finiture", "Pavimenti in gres porcellanato", "mq", 82, 55],
  ["Finiture", "Rivestimenti di bagno e cucina", "mq", 38, 50],
  ["Finiture", "Tinteggiature", "mq", 260, 9],
  ["Serramenti", "Infissi in PVC con vetrocamera", "nr", 7, 1100],
  ["Serramenti", "Porte interne", "nr", 6, 420],
  ["Bagno", "Sanitari e rubinetterie", "a corpo", 1, 3200],
  ["Sicurezza", "Oneri della sicurezza", "a corpo", 1, 1500],
];

const COMPUTO_RENOVATION: readonly VoceComputo[] = [
  ["Demolizioni", "Demolizioni e rimozioni", "mq", 110, 30],
  ["Demolizioni", "Smaltimento macerie", "a corpo", 1, 2200],
  ["Opere murarie", "Nuove partizioni e secondo bagno", "mq", 60, 55],
  ["Opere murarie", "Massetti", "mq", 95, 24],
  ["Impianti", "Impianto elettrico e domotica", "a corpo", 1, 16500],
  ["Impianti", "Impianto idrico con due bagni", "a corpo", 1, 14800],
  ["Impianti", "Riscaldamento a pavimento e pompa di calore", "a corpo", 1, 21500],
  ["Finiture", "Parquet in rovere", "mq", 85, 95],
  ["Finiture", "Gres nei bagni", "mq", 45, 65],
  ["Finiture", "Tinteggiature e stucchi", "mq", 320, 11],
  ["Serramenti", "Infissi in legno e alluminio", "nr", 9, 2300],
  ["Serramenti", "Porte interne filo muro", "nr", 7, 750],
  ["Bagni", "Arredo bagni e sanitari sospesi", "a corpo", 1, 11800],
  ["Sicurezza", "Oneri della sicurezza", "a corpo", 1, 2400],
];

const importoVoce = (v: VoceComputo) => Math.round(v[3] * v[4] * 100) / 100;

/** Le voci di un preventivo: il computo ai prezzi dell'impresa; l'ultima voce chiude il totale. */
function vociPreventivo(preventivo: string, computo: readonly VoceComputo[], primo: number, totale: number): Riga[] {
  const riferimento = computo.reduce((s, v) => s + importoVoce(v), 0);
  let assegnato = 0;
  return computo.map((v, i) => {
    const ultima = i === computo.length - 1;
    const importo = ultima ? Math.round((totale - assegnato) * 100) / 100 : Math.round((importoVoce(v) * totale) / riferimento);
    assegnato += importo;
    return {
      preventivo_id: preventivo, computo_voce_id: COMPUTO(primo + i), descrizione: v[1], unita_misura: v[2], quantita: v[3],
      prezzo_unitario: Math.round((importo / v[3]) * 100) / 100, importo, posizione: i + 1,
    };
  });
}

async function seminaOperazioni(pg: PGlite, c: Calendario): Promise<void> {
  await inserisci(pg, "operazioni", [
    {
      id: O.asta, bene_id: B.asta, stato: "in_lavori", struttura: "acquisto", tipo: "ristrutturazione", data_offerta: c.g(-172),
      importo_offerta: 98500, data_acquisto: c.g(-120), prezzo_acquisto: 98500, durata_prevista_mesi: 13,
      note: "Aggiudicata al secondo esperimento. Ristrutturazione completa e rivendita come unico appartamento.",
      creato_da: U.aldo, creato_il: c.t(-170),
    },
    {
      id: O.frazionamento, bene_id: B.frazionamento, stato: "in_vendita", struttura: "acquisto", tipo: "frazionamento",
      data_offerta: c.g(-425), importo_offerta: 96000, data_preliminare: c.g(-400), data_acquisto: c.g(-365), prezzo_acquisto: 100000,
      durata_prevista_mesi: 16, note: "Per conto di Ivo Investitore Esempio: quattro bilocali da un appartamento di 152 mq.",
      creato_da: U.sara, creato_il: c.t(-426),
    },
  ]);

  // I gate nascono aperti col trigger; li chiude Sara, che risulta in «chiuso da».
  const gate: Array<[string, string, string, string, string, number]> = [
    [O.asta, "conformita", "chiuso", K.tito, "Difformità della cucina sanata con CILA in sanatoria; catasto aggiornato.", -110],
    [O.asta, "frazionabilita", "aperto", K.tito, "Non pertinente: l'appartamento resta unico.", 0],
    [O.asta, "occupazione", "chiuso", K.custode, "Immobile liberato e chiavi consegnate dal custode.", -125],
    [O.asta, "titolo_vincoli", "chiuso", K.notaio, "Decreto trascritto; ipoteca e pignoramento cancellati.", -100],
    [O.asta, "condominio", "condizione_sospensiva", K.amministratoreCondominio, "Spese insolute del precedente proprietario: chiesto il riparto all'amministratore.", -20],
    [O.frazionamento, "conformita", "chiuso", K.geometra, "Stato legittimo verificato con accesso agli atti.", -410],
    [O.frazionamento, "frazionabilita", "chiuso", K.geometra, "Frazionamento in quattro unità con SCIA, senza opposizioni.", -335],
    [O.frazionamento, "occupazione", "chiuso", K.venditore, "Libero al rogito.", -365],
    [O.frazionamento, "titolo_vincoli", "chiuso", K.notaio, "Provenienza ventennale pulita.", -366],
    [O.frazionamento, "condominio", "chiuso", K.amministratoreCondominio, "Il regolamento non vieta il frazionamento; nessuna spesa insoluta.", -395],
  ];
  await come(pg, U.sara, async () => {
    for (const [operazione, nome, stato, responsabile, note, giorni] of gate) {
      await pg.query(
        "update public.operazioni_gate set stato = $3, responsabile_id = $4, note = $5 where operazione_id = $1 and gate = $2",
        [operazione, nome, stato, responsabile, note],
      );
      // Il trigger segna «adesso»: la data vera della chiusura si scrive dopo.
      if (stato !== "aperto") {
        await pg.query("update public.operazioni_gate set chiuso_il = $3 where operazione_id = $1 and gate = $2", [operazione, nome, c.t(giorni)]);
      }
    }
  });

  await inserisci(pg, "cantieri", [
    {
      id: C.asta, bene_id: B.asta, operazione_id: O.asta, stato: "in_corso", inizio_previsto: c.g(-100), fine_prevista: c.g(80),
      inizio_effettivo: c.g(-96), budget_lavori: 66000, descrizione: "Ristrutturazione completa: impianti, bagno, cucina, pavimenti e infissi.",
      creato_da: U.aldo, creato_il: c.t(-118),
    },
    {
      id: C.renovation, bene_id: B.renovation, cliente_id: K.chloe, stato: "in_corso", inizio_previsto: c.g(-45), fine_prevista: c.g(105),
      inizio_effettivo: c.g(-40), budget_lavori: 140000, descrizione: "Ristrutturazione completa con secondo bagno e riscaldamento a pavimento.",
      creato_da: U.sara, creato_il: c.t(-110),
    },
    {
      id: C.frazionamento, bene_id: B.frazionamento, operazione_id: O.frazionamento, stato: "chiuso", inizio_previsto: c.g(-330),
      fine_prevista: c.g(-130), inizio_effettivo: c.g(-330), fine_effettiva: c.g(-125), budget_lavori: 106000,
      descrizione: "Frazionamento in quattro bilocali: opere murarie, impianti separati, finiture.", creato_da: U.sara, creato_il: c.t(-340),
    },
  ]);

  await inserisci(pg, "cantieri_assegnazioni", [
    { cantiere_id: C.asta, utente_id: U.tito, ruolo: "tecnico" },
    { cantiere_id: C.asta, utente_id: U.dora, ruolo: "direttore_lavori" },
    { cantiere_id: C.asta, utente_id: U.ugo, ruolo: "impresa" },
    { cantiere_id: C.renovation, utente_id: U.dora, ruolo: "direttore_lavori" },
  ]);

  // Diario (prima dei documenti: le foto vi si appoggiano).
  const diario: Array<[string, string, number, string, string, boolean, string | null, string | null]> = [
    [C.asta, U.tito, -96, "Consegna del cantiere all'impresa e inizio delle demolizioni.", "Sereno", false, "Edilizia Esempio Srl (3 persone), Tito Tecnico Finto", null],
    [C.asta, U.tito, -82, "Demolizioni finite e macerie smaltite; tracciati i nuovi tramezzi.", "Nuvoloso", false, "Edilizia Esempio Srl (3 persone)", null],
    [C.asta, U.dora, -50, "Sopralluogo della direzione lavori: tracce degli impianti conformi al progetto.", "Sereno", false, "Dora Direttrice Finta, Edilizia Esempio Srl", null],
    [C.asta, U.ugo, -24, "Massetti asciutti: iniziata la posa dei pavimenti in soggiorno.", "Sereno", false, "Edilizia Esempio Srl (4 persone)", null],
    [C.asta, U.tito, -3, "Pavimenti al 60%, rivestimenti del bagno finiti. Infissi in consegna la prossima settimana.", "Pioggia leggera", false, "Edilizia Esempio Srl (4 persone), Tito Tecnico Finto", null],
    [C.renovation, U.dora, -40, "Works handed over to Costruzioni Prova Srl. Demolition starts tomorrow.", "Sereno", true, "Costruzioni Prova Srl, Dora Direttrice Finta", null],
    [C.renovation, U.dora, -33, "Demolizioni finite. Trovata una trave da rinforzare: sentito lo strutturista, intervento dentro il budget.", "Sereno", false, "Costruzioni Prova Srl (4 persone)", null],
    [C.renovation, U.dora, -18, "First fix of plumbing and electrics completed. Photos attached.", "Nuvoloso", true, "Costruzioni Prova Srl (5 persone)", null],
    [C.renovation, U.dora, -9, "Impresa in ritardo di due giorni sui massetti: recupero previsto con una squadra in più.", "Vento", false, "Costruzioni Prova Srl (3 persone)", null],
    [C.renovation, U.dora, -2, "Screed drying. Bathroom tiles delivered; underfloor heating test next week.", "Sereno", true, "Costruzioni Prova Srl (4 persone)", null],
    [C.frazionamento, U.aldo, -125, "Fine lavori: consegnate le quattro unità, agibilità depositata.", "Sereno", false, null, "Chiuso il cantiere."],
  ];
  // Le voci del cantiere dell'asta che Ragoni rende visibili agli investitori dell'operazione:
  // l'inizio, la posa dei pavimenti e l'ultima (la scheda dell'area le mostra in «Dal cantiere»).
  const perInvestitori = new Set([0, 3, 4]);
  await inserisci(
    pg,
    "diario",
    diario.map(([cantiere, autore, giorni, testo, meteo, visibile, presenze], i) => ({
      id: DIARIO[i], cantiere_id: cantiere, data: c.g(giorni), testo, meteo, presenze, visibile_cliente: visibile,
      visibile_investitori: perInvestitori.has(i), autore_id: autore, creato_il: c.t(giorni, "18:00"),
    })),
  );
}

async function seminaDocumenti(pg: PGlite, c: Calendario): Promise<void> {
  const righe: Riga[] = [];
  for (const d of DOCUMENTI) {
    const contenuto = await contenutoDi(d);
    righe.push({
      id: d.id, titolo: d.titolo, tipo: d.tipo, percorso: percorsoDi(d), nome_file: nomeFileSicuro(d.nomeFile), mime: mimeDi(d),
      dimensione: contenuto.length, impronta: sha256(contenuto), data_documento: c.g(d.giorni),
      bene_id: d.bene ?? null, operazione_id: d.operazione ?? null, cantiere_id: d.cantiere ?? null, contatto_id: d.contatto ?? null,
      sopralluogo_id: d.sopralluogo ?? null, diario_id: d.diario ?? null,
      visibile_cliente: d.cliente ?? false, visibile_investitori: d.investitori ?? false, visibile_collaboratori: d.collaboratori ?? true,
      caricato_da: d.caricatoDa, creato_il: c.t(d.giorni, "17:00"),
    });
  }
  await inserisci(pg, "documenti", righe);
}

async function seminaChecklist(pg: PGlite): Promise<void> {
  // [sezione, voce, stato, fornitore, documento, nota]
  const asta: Array<[string, string, string, string | null, string | null, string | null]> = [
    ["catasto", "Visura catastale", "verificato", "Tito Tecnico Finto", DOC(4), null],
    ["catasto", "Planimetria catastale", "verificato", "Tito Tecnico Finto", DOC(3), "Difforme per la cucina: sanata con la CILA."],
    ["catasto", "Elaborato planimetrico", "non_serve", null, null, null],
    ["urbanistica", "Ultimo titolo edilizio", "ricevuto", "Comune", null, null],
    ["urbanistica", "Accesso agli atti", "verificato", "Tito Tecnico Finto", null, null],
    ["urbanistica", "Agibilità", "problema", "Comune", null, "Non c'è: si chiede con la SCA a fine lavori."],
    ["provenienza", "Decreto di trasferimento", "verificato", "Delegata", DOC(10), null],
    ["provenienza", "Relazione notarile ventennale", "ricevuto", "Notaio", null, null],
    ["impianti", "Dichiarazione di conformità dell'impianto elettrico", "da_chiedere", "Impianti Finti Srl", null, "A fine lavori."],
    ["impianti", "Libretto della caldaia", "non_serve", null, null, "Niente gas: pompa di calore."],
    ["impianti", "APE", "richiesto", "Tito Tecnico Finto", null, null],
    ["condominio", "Regolamento di condominio", "ricevuto", "Amministratore", null, null],
    ["condominio", "Spese insolute degli ultimi due anni", "problema", "Amministratore", null, "Circa 2.300 €: da chiarire chi paga."],
    ["condominio", "Verbali delle ultime assemblee", "richiesto", "Amministratore", null, null],
    ["fiscale", "Imposte d'acquisto pagate", "verificato", "Delegata", null, null],
    ["fiscale", "Fatture del tecnico", "ricevuto", "Tito Tecnico Finto", null, null],
  ];
  const fraz: Array<[string, string, string, string | null, string | null, string | null]> = [
    ["catasto", "Visura catastale", "verificato", "Gino Geometra Prova", null, null],
    ["catasto", "Accatastamento delle quattro unità", "verificato", "Gino Geometra Prova", DOC(5), null],
    ["urbanistica", "SCIA di frazionamento", "verificato", "Gino Geometra Prova", null, null],
    ["impianti", "Conformità degli impianti delle quattro unità", "ricevuto", "Edil Inventata Snc", null, null],
    ["condominio", "Assenso al frazionamento", "non_serve", null, null, "Il regolamento non lo chiede."],
  ];
  const pipeline: Array<[string, string, string, string | null, string | null, string | null]> = [
    ["catasto", "Visura catastale", "richiesto", "Case Finte Immobiliare", null, null],
    ["catasto", "Planimetria catastale", "ricevuto", "Case Finte Immobiliare", DOC(9), null],
    ["urbanistica", "Ultimo titolo edilizio", "da_chiedere", null, null, null],
    ["condominio", "Spese condominiali annue", "richiesto", "Case Finte Immobiliare", null, null],
  ];
  const fornitori: Record<string, string> = { "Tito Tecnico Finto": K.tito, "Gino Geometra Prova": K.geometra, "Impianti Finti Srl": K.impianti, "Edil Inventata Snc": K.edilInventata };
  const righe = (bene: string, voci: typeof asta) =>
    voci.map(([sezione, voce, stato, fornitore, documento, note], i) => ({
      bene_id: bene, sezione, voce, stato, fornitore_id: fornitore ? (fornitori[fornitore] ?? null) : null, fornitore, documento_id: documento,
      note, posizione: i + 1,
    }));
  await inserisci(pg, "checklist_voci", [...righe(B.asta, asta), ...righe(B.frazionamento, fraz), ...righe(B.daOffrire, pipeline)]);
}

// ─── Cassa ─────────────────────────────────────────────────────────────────────────────────

interface Movimento {
  n: number;
  giorni: number;
  salvadanaio: string;
  tipo: "versamento" | "restituzione" | "spesa" | "incasso" | "spostamento";
  verso?: string;
  voce?: string;
  descrizione: string;
  importo: number;
  contatto?: string;
  fuoriBanca?: boolean;
  previsto?: boolean;
  documento?: string;
  autore?: string;
}

/** I movimenti del conto comune, in ordine di data. Le imposte le dà il motore dei conti. */
function movimentiDemo(conti: Conti): Movimento[] {
  const imposteFraz = numero(conti.frazDefinitivo.scenari.target.voci.imposte, "imposte del frazionamento");
  const imposteAsta = numero(conti.astaDefinitivo.scenari.target.voci.imposte, "imposte dell'asta");
  return [
    // Frazionamento: tutto il capitale lo mette Ivo, per suo conto.
    { n: 1, giorni: -430, salvadanaio: S.frazionamento, tipo: "versamento", descrizione: "Primo versamento di Ivo per l'operazione per suo conto", importo: 130000, contatto: K.ivo },
    { n: 2, giorni: -400, salvadanaio: S.frazionamento, tipo: "spesa", voce: "caparra", descrizione: "Caparra confirmatoria al preliminare d'acquisto", importo: 10000, contatto: K.venditore },
    { n: 3, giorni: -365, salvadanaio: S.frazionamento, tipo: "spesa", voce: "acquisto", descrizione: "Saldo del prezzo al rogito", importo: 90000, contatto: K.venditore },
    { n: 4, giorni: -365, salvadanaio: S.frazionamento, tipo: "spesa", voce: "imposte", descrizione: "Imposta di registro sul prezzo-valore e ipocatastali", importo: imposteFraz },
    { n: 5, giorni: -365, salvadanaio: S.frazionamento, tipo: "spesa", voce: "provvigione_acquisto", descrizione: "Provvigione di Case Finte Immobiliare (3% più IVA)", importo: 3660, contatto: K.agentePaolo },
    { n: 6, giorni: -365, salvadanaio: S.frazionamento, tipo: "spesa", voce: "notaio", descrizione: "Notaio per il rogito d'acquisto", importo: 3300, contatto: K.notaio },
    { n: 7, giorni: -340, salvadanaio: S.frazionamento, tipo: "spesa", voce: "tecnico", descrizione: "Progetto di frazionamento e SCIA", importo: 6000, contatto: K.geometra },
    { n: 8, giorni: -325, salvadanaio: S.frazionamento, tipo: "versamento", descrizione: "Secondo versamento di Ivo, per i lavori", importo: 120000, contatto: K.ivo },
    { n: 9, giorni: -320, salvadanaio: S.frazionamento, tipo: "spesa", voce: "opere", descrizione: "Edil Inventata Snc: primo SAL", importo: 35200, contatto: K.edilInventata },
    { n: 10, giorni: -250, salvadanaio: S.frazionamento, tipo: "spesa", voce: "opere", descrizione: "Edil Inventata Snc: secondo SAL", importo: 39600, contatto: K.edilInventata },
    { n: 11, giorni: -200, salvadanaio: S.frazionamento, tipo: "spesa", voce: "comune_catasto", descrizione: "Diritti di segreteria e accatastamento delle quattro unità", importo: 1850 },
    { n: 12, giorni: -180, salvadanaio: S.frazionamento, tipo: "spesa", voce: "imprevisti", descrizione: "Rinforzo del solaio non previsto", importo: 6500, contatto: K.edilInventata },
    { n: 13, giorni: -150, salvadanaio: S.frazionamento, tipo: "spesa", voce: "opere", descrizione: "Edil Inventata Snc: saldo dei lavori", importo: 30800, contatto: K.edilInventata },
    { n: 14, giorni: -125, salvadanaio: S.frazionamento, tipo: "spesa", voce: "tecnico", descrizione: "Direzione lavori, agibilità e APE delle quattro unità", importo: 5500, contatto: K.geometra },
    { n: 15, giorni: -90, salvadanaio: S.frazionamento, tipo: "spesa", voce: "staging", descrizione: "Pulizie finali e home staging", importo: 2200 },
    { n: 16, giorni: -70, salvadanaio: S.frazionamento, tipo: "incasso", voce: "caparra", descrizione: "Caparra del preliminare dell'Unità A", importo: 10000, contatto: K.acquirenteA },
    { n: 17, giorni: -60, salvadanaio: S.frazionamento, tipo: "spesa", voce: "condominio", descrizione: "Spese condominiali dell'anno", importo: 1200, contatto: K.amministratoreCondominio },
    { n: 18, giorni: -55, salvadanaio: S.frazionamento, tipo: "incasso", voce: "caparra", descrizione: "Caparra del preliminare dell'Unità B", importo: 10000, contatto: K.acquirenteB },
    { n: 19, giorni: -20, salvadanaio: S.frazionamento, tipo: "incasso", voce: "vendita", descrizione: "Saldo al rogito dell'Unità A", importo: 81500, contatto: K.acquirenteA },
    { n: 20, giorni: -20, salvadanaio: S.frazionamento, tipo: "spesa", voce: "provvigione_vendita", descrizione: "Provvigione di vendita dell'Unità A (2%)", importo: 1830, contatto: K.agentePaolo },
    { n: 21, giorni: -12, salvadanaio: S.frazionamento, tipo: "incasso", voce: "caparra", descrizione: "Caparra del preliminare dell'Unità C", importo: 10000, contatto: K.acquirenteC },
    { n: 22, giorni: -8, salvadanaio: S.frazionamento, tipo: "incasso", voce: "vendita", descrizione: "Saldo al rogito dell'Unità B", importo: 86000, contatto: K.acquirenteB },
    { n: 23, giorni: -8, salvadanaio: S.frazionamento, tipo: "spesa", voce: "provvigione_vendita", descrizione: "Provvigione di vendita dell'Unità B (2%)", importo: 1920, contatto: K.agentePaolo },
    { n: 24, giorni: 40, salvadanaio: S.frazionamento, tipo: "incasso", voce: "vendita", descrizione: "Saldo al rogito dell'Unità C (previsto)", importo: 88500, contatto: K.acquirenteC, previsto: true },
    // Soci e investitori: versano sul conto comune, poi spostano nell'operazione.
    { n: 25, giorni: -200, salvadanaio: S.aldo, tipo: "versamento", descrizione: "Versamento di Aldo sul conto comune", importo: 65000 },
    { n: 26, giorni: -199, salvadanaio: S.sara, tipo: "versamento", descrizione: "Versamento di Sara sul conto comune", importo: 45000 },
    { n: 27, giorni: -195, salvadanaio: S.ingrid, tipo: "versamento", descrizione: "Bonifico di Ingrid dall'estero", importo: 80000 },
    { n: 28, giorni: -190, salvadanaio: S.ivo, tipo: "versamento", descrizione: "Versamento di Ivo per il prestito all'asta", importo: 50000 },
    { n: 29, giorni: -185, salvadanaio: S.aldo, tipo: "spostamento", verso: S.generale, descrizione: "Fondo per le spese generali", importo: 2000 },
    { n: 30, giorni: -185, salvadanaio: S.sara, tipo: "spostamento", verso: S.generale, descrizione: "Fondo per le spese generali", importo: 2000 },
    { n: 31, giorni: -175, salvadanaio: S.aldo, tipo: "spostamento", verso: S.asta, descrizione: "Capitale di Aldo nell'operazione dell'asta", importo: 60000 },
    { n: 32, giorni: -175, salvadanaio: S.sara, tipo: "spostamento", verso: S.asta, descrizione: "Capitale di Sara nell'operazione dell'asta", importo: 40000 },
    { n: 33, giorni: -175, salvadanaio: S.ingrid, tipo: "spostamento", verso: S.asta, descrizione: "Capitale di Ingrid (quota dell'utile)", importo: 60000 },
    { n: 34, giorni: -172, salvadanaio: S.ivo, tipo: "spostamento", verso: S.asta, descrizione: "Prestito di Ivo all'operazione (8% annuo)", importo: 50000 },
    // L'operazione dell'asta.
    { n: 35, giorni: -172, salvadanaio: S.asta, tipo: "spesa", voce: "acquisto", descrizione: "Cauzione del 10% con il deposito dell'offerta", importo: 9850, contatto: K.delegata },
    { n: 36, giorni: -150, salvadanaio: S.ingrid, tipo: "restituzione", descrizione: "Restituzione a Ingrid della liquidità non investita", importo: 5000 },
    { n: 37, giorni: -140, salvadanaio: S.asta, tipo: "spesa", voce: "acquisto", descrizione: "Saldo del prezzo di aggiudicazione", importo: 88650, contatto: K.delegata },
    { n: 38, giorni: -140, salvadanaio: S.asta, tipo: "spesa", voce: "imposte", descrizione: "Imposta di registro del 9% e ipocatastali", importo: imposteAsta },
    { n: 39, giorni: -135, salvadanaio: S.asta, tipo: "spesa", voce: "oneri_asta", descrizione: "Compenso della delegata e cancellazione delle formalità", importo: 1800, contatto: K.delegata },
    { n: 40, giorni: -120, salvadanaio: S.asta, tipo: "spesa", voce: "tecnico", descrizione: "Studio Tecnico Finto: progetto e pratiche (netto della ritenuta)", importo: 3060, contatto: K.tito },
    { n: 41, giorni: -104, salvadanaio: S.asta, tipo: "spesa", voce: "tecnico", descrizione: "F24: ritenuta d'acconto sulla parcella del tecnico", importo: 600 },
    { n: 42, giorni: -90, salvadanaio: S.generale, tipo: "spesa", voce: "altro", descrizione: "Commercialista: contabilità del trimestre", importo: 1220, contatto: K.commercialista },
    { n: 43, giorni: -88, salvadanaio: S.asta, tipo: "spesa", voce: "utenze", descrizione: "Allacci di luce e acqua pagati da Aldo con la sua carta", importo: 380, contatto: K.aldo, fuoriBanca: true },
    { n: 44, giorni: -60, salvadanaio: S.asta, tipo: "spesa", voce: "assicurazione", descrizione: "Polizza del cantiere", importo: 650 },
    { n: 45, giorni: -55, salvadanaio: S.asta, tipo: "spesa", voce: "opere", descrizione: "Edilizia Esempio Srl: SAL 1", importo: 28600, contatto: K.edilizia, documento: DOC(44) },
    { n: 46, giorni: -18, salvadanaio: S.asta, tipo: "spesa", voce: "opere", descrizione: "Fornitore Materiali Esempio Srl: piastrelle e sanitari", importo: 7076, contatto: K.fornitore },
    { n: 47, giorni: -15, salvadanaio: S.generale, tipo: "spesa", voce: "altro", descrizione: "Canone semestrale del conto e home banking", importo: 96 },
    { n: 48, giorni: 3, salvadanaio: S.asta, tipo: "spesa", voce: "opere", descrizione: "Impianti Finti Srl: acconto impianti (fattura scaduta)", importo: 4620, contatto: K.impianti, previsto: true, documento: DOC(45) },
    { n: 49, giorni: 7, salvadanaio: S.asta, tipo: "spesa", voce: "opere", descrizione: "Edilizia Esempio Srl: SAL 2, dopo l'approvazione della direttrice", importo: 34100, contatto: K.edilizia, previsto: true },
    { n: 50, giorni: 10, salvadanaio: S.asta, tipo: "spesa", voce: "condominio", descrizione: "Spese insolute del precedente proprietario", importo: 2300, contatto: K.amministratoreCondominio, previsto: true },
  ];
}

/** L'effetto sul conto in banca, come la colonna calcolata della tabella movimenti. */
function effettoBanca(m: Movimento): number {
  if (m.previsto) return 0;
  if (m.tipo === "versamento" || m.tipo === "incasso") return m.importo;
  if (m.tipo === "restituzione") return -m.importo;
  if (m.tipo === "spesa" && !m.fuoriBanca) return -m.importo;
  return 0;
}

async function seminaCassa(pg: PGlite, c: Calendario, conti: Conti): Promise<Movimento[]> {
  const codici = new Map(
    (await pg.query<{ id: string; codice: string }>("select id, codice from public.operazioni")).rows.map((r) => [r.id, r.codice]),
  );
  await inserisci(pg, "salvadanai", [
    { id: S.aldo, tipo: "persona", nome: "Aldo Esempio", contatto_id: K.aldo },
    { id: S.sara, tipo: "persona", nome: "Sara Esempio", contatto_id: K.sara },
    { id: S.ivo, tipo: "persona", nome: "Ivo Investitore Esempio", contatto_id: K.ivo },
    { id: S.ingrid, tipo: "persona", nome: "Ingrid Investor Example", contatto_id: K.ingrid },
    {
      id: S.asta, tipo: "operazione", nome: `Operazione ${codici.get(O.asta)}`, operazione_id: O.asta,
      budget: Math.round(numero(conti.astaDefinitivo.scenari.target.speseTotali, "spese dell'asta")), note: "Budget: spese totali del Calcolo ROI definitivo, scenario target.",
    },
    {
      id: S.frazionamento, tipo: "operazione", nome: `Operazione ${codici.get(O.frazionamento)}`, operazione_id: O.frazionamento,
      budget: Math.round(numero(conti.frazDefinitivo.scenari.target.speseTotali, "spese del frazionamento")), note: "Operazione per conto di Ivo: il capitale è tutto suo.",
    },
    { id: S.generale, tipo: "generale", nome: "Spese generali", note: "Commercialista, banca e spese non di un'operazione." },
  ]);

  const movimenti = movimentiDemo(conti);
  await inserisci(
    pg,
    "movimenti",
    movimenti.map((m) => ({
      id: MOV(m.n), data: c.g(m.giorni), salvadanaio_id: m.salvadanaio, tipo: m.tipo, verso_salvadanaio_id: m.verso ?? null,
      voce: m.voce ?? null, descrizione: m.descrizione, importo: m.importo, contatto_id: m.contatto ?? null,
      fuori_banca: m.fuoriBanca ?? false, previsto: m.previsto ?? false, documento_id: m.documento ?? null,
      creato_da: m.autore ?? U.aldo, creato_il: c.t(Math.min(m.giorni, 0), "19:00"),
    })),
  );

  // Quadrature: il saldo della banca a quella data è la somma degli effetti dei movimenti.
  const quadratura = async (chiave: string, giorni: number, note: string) => {
    await pg.query(
      `insert into public.quadrature (id, data, saldo_banca, note, creato_da, creato_il)
       select $1, $2::date, coalesce(sum(m.effetto_banca), 0), $3, $4, $5::timestamptz
       from public.movimenti m where m.data <= $2::date`,
      [chiave, c.g(giorni), note, U.aldo, c.t(giorni, "19:30")],
    );
  };
  await quadratura(ID_DEMO.quadrature[0], -31, "Quadratura di fine mese: torna al centesimo.");
  await quadratura(ID_DEMO.quadrature[1], -1, "Quadratura con l'estratto conto di ieri.");

  // Estratto conto degli ultimi due mesi: righe dalla banca, quasi tutte già abbinate.
  const dal = -60;
  const al = -1;
  const inBanca = movimenti
    .filter((m) => m.giorni >= dal && m.giorni <= al && effettoBanca(m) !== 0)
    .sort((a, b) => a.giorni - b.giorni || a.n - b.n);
  const daAbbinare = new Set(inBanca.slice(-3).map((m) => m.n));
  const righe: Riga[] = [];
  const conteggio = new Map<string, number>();
  const riga = (giorni: number, descrizione: string, importo: number, movimento: number | null, stato: string, note: string | null) => {
    const data = c.g(giorni);
    const ordine = (conteggio.get(data) ?? 0) + 1;
    conteggio.set(data, ordine);
    righe.push({
      id: id("eb", righe.length + 1), estratto_id: ID_DEMO.estrattoConto, data, data_valuta: data, descrizione, importo,
      impronta: sha256(`${data}|${importo.toFixed(2)}|${descrizione}|${ordine}`), movimento_id: movimento ? MOV(movimento) : null, stato, note,
    });
  };
  for (const m of inBanca) {
    const verso = effettoBanca(m) > 0 ? "BONIFICO A VOSTRO FAVORE" : "BONIFICO DISPOSTO";
    const descrizione = `${verso} - ${m.descrizione.toUpperCase()}`.slice(0, 140);
    if (m.giorni === -30) riga(-30, "COMMISSIONE BONIFICO", -2.5, null, "ignorata", null);
    riga(m.giorni, descrizione, effettoBanca(m), daAbbinare.has(m.n) ? null : m.n, daAbbinare.has(m.n) ? "da_abbinare" : "abbinata", null);
  }
  // Una commissione addebitata e poi stornata: si ignorano tutte e due.
  riga(-30, "COMMISSIONE BONIFICO", -2.5, null, "ignorata", "Stornata dalla banca il giorno stesso.");
  riga(-30, "STORNO COMMISSIONE BONIFICO", 2.5, null, "ignorata", "Storno della commissione.");
  await pg.query(
    `insert into public.estratti_conto (id, nome_file, banca, dal, al, righe, saldo_finale, importato_da, importato_il)
     select $1, $2, $3, $4::date, $5::date, $6, coalesce(sum(m.effetto_banca), 0), $7, $8::timestamptz
     from public.movimenti m where m.data <= $5::date`,
    [ID_DEMO.estrattoConto, "estratto-conto-esempio.csv", "Banca Esempio", c.g(dal), c.g(al), righe.length, U.aldo, c.t(0, "09:00")],
  );
  await inserisci(pg, "righe_estratto", righe);
  return movimenti;
}

// ─── Investitori, unità e ripartizione ─────────────────────────────────────────────────────

async function seminaInvestitori(pg: PGlite, c: Calendario, conti: Conti, movimenti: Movimento[]): Promise<void> {
  const fineAsta = aggiungiMesi(c.g(-120), 13);
  const utileAsta = conti.astaDefinitivo.scenari.target.utile ?? 0;
  const prestito = pianoPrestito({ capitale: 50000, tassoAnnuo: 0.08, dataInizio: c.g(-172), mesi: 12, interessi: "semestrale" });

  // Il frazionamento: ricavi delle quattro unità (C al prezzo del preliminare, D a quello
  // atteso), costi sostenuti più quelli che restano; il prospetto lo fa ripartisciOperazione.
  const spesoFraz = movimenti
    .filter((m) => m.salvadanaio === S.frazionamento && m.tipo === "spesa" && !m.previsto)
    .reduce((s, m) => s + m.importo, 0);
  const costiResidui = [
    { voce: "Provvigione di vendita dell'Unità C (2%)", importo: 1970 },
    { voce: "Provvigione di vendita dell'Unità D (2%)", importo: 1900 },
    { voce: "Condominio e utenze fino all'ultima vendita", importo: 800 },
  ];
  const unita = [
    { nome: "Unità A", prezzo: 91500, stato: "venduta" },
    { nome: "Unità B", prezzo: 96000, stato: "venduta" },
    { nome: "Unità C", prezzo: 98500, stato: "preliminare" },
    { nome: "Unità D", prezzo: 95000, stato: "in vendita, prezzo atteso" },
  ];
  const ricavi = unita.reduce((s, u) => s + u.prezzo, 0);
  const costi = Math.round((spesoFraz + costiResidui.reduce((s, r) => s + r.importo, 0)) * 100) / 100;
  const capitaleIvo = 250000;
  const inputRipartizione = {
    cassaFinale: Math.round((capitaleIvo + ricavi - costi) * 100) / 100,
    partecipanti: [
      {
        id: P.ivoContoFrazionamento,
        nome: "Ivo Investitore Esempio",
        formula: "conto_investitore" as const,
        capitaleVersato: capitaleIvo,
        quota: 1,
        compensoGestione: { tipo: "percentuale" as const, valore: 0.25, beneficiario: SOCIETA_GESTIONE },
      },
    ],
  };
  const ripartizione = ripartisciOperazione(inputRipartizione);
  const rigaIvo = ripartizione.righe[0];
  const fineFraz = c.g(60);

  await inserisci(pg, "posizioni", [
    { id: P.aldoAsta, operazione_id: O.asta, contatto_id: K.aldo, formula: "quota_utile", capitale: 60000, quota_utile: 0.35, data_inizio: c.g(-175), scadenza: fineAsta, stato: "attiva" },
    { id: P.saraAsta, operazione_id: O.asta, contatto_id: K.sara, formula: "quota_utile", capitale: 40000, quota_utile: 0.25, data_inizio: c.g(-175), scadenza: fineAsta, stato: "attiva" },
    { id: P.ingridAsta, operazione_id: O.asta, contatto_id: K.ingrid, formula: "quota_utile", capitale: 60000, quota_utile: 0.4, data_inizio: c.g(-175), scadenza: fineAsta, stato: "attiva", contratto_id: DOC(13) },
    { id: P.ivoPrestitoAsta, operazione_id: O.asta, contatto_id: K.ivo, formula: "prestito", capitale: 50000, tasso_annuo: 0.08, data_inizio: c.g(-172), scadenza: prestito.dataScadenza, stato: "attiva", contratto_id: DOC(12) },
    { id: P.ivoContoFrazionamento, operazione_id: O.frazionamento, contatto_id: K.ivo, formula: "conto_investitore", capitale: capitaleIvo, compenso_percentuale: 0.25, data_inizio: c.g(-430), scadenza: fineFraz, stato: "attiva", contratto_id: DOC(16) },
  ]);
  // Le note interne delle posizioni stanno in posizioni_note, che leggono solo gli interni (0019).
  await inserisci(pg, "posizioni_note", [
    { id: P.ingridAsta, testo: "Rendiconti in inglese." },
    { id: P.ivoPrestitoAsta, testo: "Interessi semestrali, capitale alla scadenza." },
    { id: P.ivoContoFrazionamento, testo: `Compenso di gestione del 25% dell'utile a ${SOCIETA_GESTIONE}.` },
  ]);

  let numero = 1;
  const flusso = (posizione: string, tipo: string, data: string, importo: number, fatto?: { movimento: number }): Riga => ({
    id: id("ec", numero++), posizione_id: posizione, tipo, data_prevista: data, importo_previsto: importo,
    data_effettiva: fatto ? data : null, importo_effettivo: fatto ? importo : null, movimento_id: fatto ? MOV(fatto.movimento) : null,
  });
  const quote: Array<[string, number, number, number]> = [
    [P.aldoAsta, 60000, 0.35, 31],
    [P.saraAsta, 40000, 0.25, 32],
    [P.ingridAsta, 60000, 0.4, 33],
  ];
  const flussi: Riga[] = [];
  for (const [posizione, capitale, quota, movimento] of quote) {
    flussi.push(
      flusso(posizione, "versamento", c.g(-175), capitale, { movimento }),
      flusso(posizione, "rimborso_capitale", fineAsta, capitale),
      flusso(posizione, "distribuzione_utile", fineAsta, Math.round(utileAsta * quota)),
    );
  }
  flussi.push(flusso(P.ivoPrestitoAsta, "versamento", c.g(-172), 50000, { movimento: 34 }));
  // Le rate del prestito con la nota che scrive anche «Genera dal piano» (flussi_note, solo interni).
  const noteFlussi: Riga[] = [];
  for (const r of prestito.righe) {
    const interessi = flusso(P.ivoPrestitoAsta, "interessi", r.data, r.quotaInteressi);
    flussi.push(interessi);
    noteFlussi.push({ id: interessi.id, testo: `Rata ${r.numero} del piano` });
    if (r.quotaCapitale > 0) flussi.push(flusso(P.ivoPrestitoAsta, "rimborso_capitale", r.data, r.quotaCapitale));
  }
  flussi.push(
    flusso(P.ivoContoFrazionamento, "versamento", c.g(-430), 130000, { movimento: 1 }),
    flusso(P.ivoContoFrazionamento, "versamento", c.g(-325), 120000, { movimento: 8 }),
    flusso(P.ivoContoFrazionamento, "rimborso_capitale", fineFraz, rigaIvo?.capitaleRestituito ?? capitaleIvo),
    flusso(P.ivoContoFrazionamento, "distribuzione_utile", fineFraz, Math.round(((rigaIvo?.quotaUtile ?? 0) - (rigaIvo?.compensoPagato ?? 0)) * 100) / 100),
    flusso(P.ivoContoFrazionamento, "compenso_gestione", fineFraz, rigaIvo?.compensoPagato ?? 0),
  );
  await inserisci(pg, "flussi", flussi);
  await inserisci(pg, "flussi_note", noteFlussi);

  // Le stime aggiornate all'ultimo rendiconto di ogni operazione (11 e 15): l'area dell'investitore
  // mostra il risultato previsto e il prossimo incasso solo da qui, sempre con peggiore e target.
  // Le posizioni sono già firmate, quindi niente stime «all'avvio» (si scrivono in bozza).
  // Le note le legge l'investitore così come sono: niente prezzi attesi interni delle unità, che
  // l'area non mostra mai (lo controlla src/server/demo/area.test.ts).
  const mese = (data: string, piu = 0) => aggiungiMesi(data, piu).slice(0, 7);
  const euro = (valore: number) => valore.toFixed(2);
  const utileIvo = Math.round(((rigaIvo?.quotaUtile ?? 0) - (rigaIvo?.compensoPagato ?? 0)) * 100) / 100;
  const utileIngrid = Math.round(utileAsta * 0.4);
  // Il Calcolo ROI ha solo target e best: il peggiore dell'investitore è una stima prudente, il 15% sotto il target.
  const utileIngridPeggiore = Math.round(utileIngrid * 0.85);
  // Il prestito di prova ha sempre una scadenza: rientro e durata delle stime si contano da lì.
  const scadenzaPrestito = prestito.dataScadenza;
  if (!scadenzaPrestito) throw new Error("Il prestito di prova deve avere una scadenza.");
  let numeroStima = 1;
  const stima = (posizione: string, giorni: number, voce: string, peggiore: string, target: string, nota: string | null = null): Riga => ({
    id: id("f1", numeroStima++), posizione_id: posizione, voce, valore_peggiore: peggiore, valore_target: target,
    avvio: false, valida_dal: c.g(giorni), nota, scritta_da: U.aldo,
  });
  await inserisci(pg, "stime_posizioni", [
    stima(P.ivoPrestitoAsta, -14, "interessi_da_ricevere", euro(4000), euro(4000), "Interessi come da contratto: l'8% annuo per dodici mesi."),
    stima(P.ivoPrestitoAsta, -14, "rimborso", euro(50000), euro(50000)),
    stima(P.ivoPrestitoAsta, -14, "rientro", mese(scadenzaPrestito, 2), mese(scadenzaPrestito), "Nello scenario peggiore il capitale rientra due mesi dopo la scadenza."),
    stima(P.ivoPrestitoAsta, -14, "durata", String(mesiInteri(c.g(-172), scadenzaPrestito) + 2), String(mesiInteri(c.g(-172), scadenzaPrestito))),
    stima(P.ivoContoFrazionamento, -7, "utile", euro(Math.round((utileIvo - 5625) * 100) / 100), euro(utileIvo), "Peggiore: l'Unità D venduta a 87.500 €, sotto il listino."),
    stima(P.ivoContoFrazionamento, -7, "rimborso", euro(rigaIvo?.capitaleRestituito ?? capitaleIvo), euro(rigaIvo?.capitaleRestituito ?? capitaleIvo)),
    stima(P.ivoContoFrazionamento, -7, "rientro", mese(fineFraz, 3), mese(fineFraz)),
    stima(P.ivoContoFrazionamento, -7, "chiusura", mese(fineFraz, 3), mese(fineFraz)),
    stima(P.ivoContoFrazionamento, -7, "durata", String(mesiInteri(c.g(-430), fineFraz) + 3), String(mesiInteri(c.g(-430), fineFraz))),
    stima(P.ingridAsta, -14, "utile", euro(utileIngridPeggiore), euro(utileIngrid), "Target dal Calcolo ROI definitivo dell'operazione; peggiore con il 15% in meno."),
    stima(P.ingridAsta, -14, "rimborso", euro(60000), euro(60000)),
    stima(P.ingridAsta, -14, "rientro", mese(fineAsta, 3), mese(fineAsta)),
    stima(P.ingridAsta, -14, "chiusura", mese(fineAsta, 3), mese(fineAsta)),
    stima(P.ingridAsta, -14, "durata", String(mesiInteri(c.g(-175), fineAsta) + 3), String(mesiInteri(c.g(-175), fineAsta))),
  ]);

  await inserisci(pg, "ripartizioni", [
    {
      id: ID_DEMO.ripartizione, operazione_id: O.frazionamento, versione: 1, stato: "bozza", ricavi, costi,
      utile: Math.round((ricavi - costi) * 100) / 100, creato_da: U.aldo, creato_il: c.t(-6),
      prospetto: {
        ipotesi: ["Unità C venduta al prezzo del preliminare", "Unità D venduta al prezzo atteso"],
        unita,
        costi: { sostenuti: spesoFraz, residui: costiResidui },
        input: inputRipartizione,
        risultato: ripartizione,
      },
    },
  ]);

  // Le unità del frazionamento: due vendute, una con il preliminare, una libera.
  // Il listino è il BEST del calcolo: il prezzo atteso con il suo margine, arrotondato.
  const listino = new Map(conti.frazDefinitivo.vendite.unita.map((u) => [u.nome, u.migliore]));
  await inserisci(pg, "unita", [
    { id: id("ee", 1), operazione_id: O.frazionamento, nome: "Unità A", mq: 36, prezzo_atteso: 92000, prezzo_listino: listino.get("Unità A"), stato: "venduta", prezzo_vendita: 91500, acquirente_id: K.acquirenteA, data_proposta: c.g(-75), data_preliminare: c.g(-70), data_rogito: c.g(-20), posizione: 1 },
    { id: id("ee", 2), operazione_id: O.frazionamento, nome: "Unità B", mq: 38, prezzo_atteso: 95000, prezzo_listino: listino.get("Unità B"), stato: "venduta", prezzo_vendita: 96000, acquirente_id: K.acquirenteB, data_proposta: c.g(-58), data_preliminare: c.g(-55), data_rogito: c.g(-8), posizione: 2 },
    { id: id("ee", 3), operazione_id: O.frazionamento, nome: "Unità C", mq: 40, prezzo_atteso: 98000, prezzo_listino: listino.get("Unità C"), stato: "preliminare", prezzo_vendita: 98500, acquirente_id: K.acquirenteC, data_proposta: c.g(-15), data_preliminare: c.g(-12), data_rogito: c.g(40), posizione: 3, note: "Rogito fissato dal notaio Nino Notaio Esempio." },
    { id: id("ee", 4), operazione_id: O.frazionamento, nome: "Unità D", mq: 38, prezzo_atteso: 95000, prezzo_listino: listino.get("Unità D"), stato: "in_vendita", immobile_sito_id: ID_DEMO.sito.immobile, posizione: 4, note: "Annuncio sul sito pronto, da pubblicare." },
  ]);
}

// ─── Lavori: computo, preventivi, SAL, varianti, pagamenti, cronoprogramma ────────────────

async function seminaLavori(pg: PGlite, c: Calendario): Promise<void> {
  const computo = (cantiere: string, voci: readonly VoceComputo[], primo: number, giorni: number): Riga[] =>
    voci.map((v, i) => ({
      id: COMPUTO(primo + i), cantiere_id: cantiere, categoria: v[0], descrizione: v[1], unita_misura: v[2], quantita: v[3],
      prezzo_riferimento: v[4], posizione: i + 1, creato_il: c.t(giorni),
    }));
  await inserisci(pg, "computo_voci", [...computo(C.asta, COMPUTO_ASTA, 1, -115), ...computo(C.renovation, COMPUTO_RENOVATION, 15, -125)]);

  const PV = ID_DEMO.preventivi;
  await inserisci(pg, "preventivi", [
    { id: PV.astaScelto, cantiere_id: C.asta, impresa_id: K.edilizia, numero: "31", data: c.g(-112), importo: 62900, stato: "scelto", documento_id: DOC(19), note: "Il migliore su impianti e tempi." },
    { id: PV.astaEdilInventata, cantiere_id: C.asta, impresa_id: K.edilInventata, numero: "88", data: c.g(-110), importo: 68400, stato: "scartato", note: "Inizio lavori troppo lontano." },
    { id: PV.astaRistrutturazioni, cantiere_id: C.asta, impresa_id: K.ristrutturazioni, numero: "R-204", data: c.g(-108), importo: 71200, stato: "scartato", note: "Opere murarie care." },
    { id: PV.renovationScelto, cantiere_id: C.renovation, impresa_id: K.costruzioni, numero: "CP-58", data: c.g(-118), importo: 126400, stato: "scelto", visibile_cliente: true, documento_id: DOC(26), note: "Scelto dalla cliente dopo la call di confronto." },
    { id: PV.renovationRistrutturazioni, cantiere_id: C.renovation, impresa_id: K.ristrutturazioni, numero: "R-219", data: c.g(-120), importo: 134900, stato: "scartato", visibile_cliente: true, documento_id: DOC(27) },
    { id: PV.renovationEdilInventata, cantiere_id: C.renovation, impresa_id: K.edilInventata, numero: "95", data: c.g(-122), importo: 119800, stato: "scartato", note: "Il più basso, ma inizio lavori fra cinque mesi." },
  ]);
  await inserisci(pg, "preventivi_voci", [
    ...vociPreventivo(PV.astaScelto, COMPUTO_ASTA, 1, 62900),
    ...vociPreventivo(PV.astaEdilInventata, COMPUTO_ASTA, 1, 68400),
    ...vociPreventivo(PV.astaRistrutturazioni, COMPUTO_ASTA, 1, 71200),
    ...vociPreventivo(PV.renovationScelto, COMPUTO_RENOVATION, 15, 126400),
    ...vociPreventivo(PV.renovationRistrutturazioni, COMPUTO_RENOVATION, 15, 134900),
    ...vociPreventivo(PV.renovationEdilInventata, COMPUTO_RENOVATION, 15, 119800),
  ]);

  // Prezziario: i prezzi praticati dalle imprese (con lo storico) e qualche voce di riferimento.
  await inserisci(pg, "prezziario", [
    { lavorazione: "Demolizione di tramezzi e rimozione pavimenti", categoria: "Demolizioni", unita_misura: "mq", prezzo_unitario: 26, impresa_id: K.edilizia, fonte: "fattura", data: c.g(-420), note: "Da un cantiere precedente." },
    { lavorazione: "Demolizione di tramezzi e rimozione pavimenti", categoria: "Demolizioni", unita_misura: "mq", prezzo_unitario: 31.7, impresa_id: K.edilizia, fonte: "preventivo", data: c.g(-112), preventivo_id: PV.astaScelto, cantiere_id: C.asta },
    { lavorazione: "Pavimenti in gres porcellanato", categoria: "Finiture", unita_misura: "mq", prezzo_unitario: 62.2, impresa_id: K.edilizia, fonte: "preventivo", data: c.g(-112), preventivo_id: PV.astaScelto, cantiere_id: C.asta },
    { lavorazione: "Pavimenti in gres porcellanato", categoria: "Finiture", unita_misura: "mq", prezzo_unitario: 67.6, impresa_id: K.edilInventata, fonte: "preventivo", data: c.g(-110), preventivo_id: PV.astaEdilInventata, cantiere_id: C.asta },
    { lavorazione: "Tinteggiature", categoria: "Finiture", unita_misura: "mq", prezzo_unitario: 8.5, impresa_id: K.edilizia, fonte: "fattura", data: c.g(-420) },
    { lavorazione: "Tinteggiature", categoria: "Finiture", unita_misura: "mq", prezzo_unitario: 10.2, impresa_id: K.edilizia, fonte: "preventivo", data: c.g(-112), preventivo_id: PV.astaScelto, cantiere_id: C.asta },
    { lavorazione: "Infissi in PVC con vetrocamera", categoria: "Serramenti", unita_misura: "nr", prezzo_unitario: 1244, impresa_id: K.edilizia, fonte: "preventivo", data: c.g(-112), preventivo_id: PV.astaScelto, cantiere_id: C.asta },
    { lavorazione: "Parquet in rovere", categoria: "Finiture", unita_misura: "mq", prezzo_unitario: 101.3, impresa_id: K.costruzioni, fonte: "preventivo", data: c.g(-118), preventivo_id: PV.renovationScelto, cantiere_id: C.renovation },
    { lavorazione: "Infissi in legno e alluminio", categoria: "Serramenti", unita_misura: "nr", prezzo_unitario: 2452, impresa_id: K.costruzioni, fonte: "preventivo", data: c.g(-118), preventivo_id: PV.renovationScelto, cantiere_id: C.renovation },
    { lavorazione: "Massetto in sabbia e cemento, spessore 5 cm", categoria: "Opere murarie", unita_misura: "mq", prezzo_unitario: 21.4, fonte: "prezzario_regionale", codice_regionale: "PR-DEMO.E.07.010", data: c.g(-300) },
    { lavorazione: "Tramezzo in laterizio forato, spessore 8 cm", categoria: "Opere murarie", unita_misura: "mq", prezzo_unitario: 46.1, fonte: "prezzario_regionale", codice_regionale: "PR-DEMO.E.05.020", data: c.g(-300) },
    { lavorazione: "Tinteggiatura con idropittura lavabile", categoria: "Finiture", unita_misura: "mq", prezzo_unitario: 8.2, fonte: "prezzario_regionale", codice_regionale: "PR-DEMO.E.21.030", data: c.g(-300) },
  ]);

  // SAL: sull'asta il primo è pagato e il secondo aspetta la direttrice lavori (per le prove
  // nel browser); dalla cliente il primo è approvato e lo paga lei.
  await inserisci(pg, "sal", [
    {
      id: ID_DEMO.sal.asta1, cantiere_id: C.asta, impresa_id: K.edilizia, numero: 1, data: c.g(-65), periodo_dal: c.g(-96), periodo_al: c.g(-66),
      importo: 26000, stato: "pagato", presentato_il: c.t(-65, "09:00"), approvato_da: U.dora, approvato_il: c.t(-63, "15:00"),
      nota_direttore: "Lavorazioni conformi al computo.", documento_id: DOC(20), creato_da: U.ugo, creato_il: c.t(-65, "08:30"),
    },
    {
      id: ID_DEMO.sal.asta2, cantiere_id: C.asta, impresa_id: K.edilizia, numero: 2, data: c.g(-2), periodo_dal: c.g(-65), periodo_al: c.g(-3),
      importo: 31000, stato: "presentato", presentato_il: c.t(-2, "18:00"), documento_id: DOC(21), creato_da: U.ugo, creato_il: c.t(-2, "17:30"),
    },
    {
      id: ID_DEMO.sal.renovation1, cantiere_id: C.renovation, impresa_id: K.costruzioni, numero: 1, data: c.g(-10), periodo_dal: c.g(-40), periodo_al: c.g(-11),
      importo: 38500, ritenuta: 1925, stato: "approvato", presentato_il: c.t(-10, "09:00"), approvato_da: U.dora, approvato_il: c.t(-8, "16:00"),
      nota_direttore: "Approvato: avanzamento conforme.", documento_id: DOC(28), creato_da: U.sara, creato_il: c.t(-10, "08:45"),
    },
  ]);
  const salVoce = (sal: string, computo: number | null, descrizione: string, percentuale: number, importo: number, posizione: number): Riga => ({
    sal_id: sal, computo_voce_id: computo ? COMPUTO(computo) : null, descrizione, percentuale, importo, posizione,
  });
  const descr = (n: number) => (n <= 14 ? COMPUTO_ASTA[n - 1]?.[1] : COMPUTO_RENOVATION[n - 15]?.[1]) ?? "Lavori";
  const a1 = ID_DEMO.sal.asta1;
  const a2 = ID_DEMO.sal.asta2;
  const r1 = ID_DEMO.sal.renovation1;
  await inserisci(pg, "sal_voci", [
    salVoce(a1, 1, descr(1), 100, 3050, 1), salVoce(a1, 2, descr(2), 100, 2030, 2), salVoce(a1, 3, descr(3), 100, 2440, 3),
    salVoce(a1, 4, descr(4), 100, 2040, 4), salVoce(a1, 5, descr(5), 60, 6440, 5), salVoce(a1, 6, descr(6), 70, 5700, 6),
    salVoce(a1, 7, descr(7), 40, 3075, 7), salVoce(a1, 14, descr(14), 40, 1225, 8),
    salVoce(a2, 5, descr(5), 100, 4295, 1), salVoce(a2, 6, descr(6), 100, 2445, 2), salVoce(a2, 7, descr(7), 100, 4615, 3),
    salVoce(a2, 8, descr(8), 60, 3060, 4), salVoce(a2, 9, descr(9), 100, 2150, 5), salVoce(a2, 13, descr(13), 100, 3620, 6),
    salVoce(a2, null, "Variante 1: spostamento della cucina", 100, 3100, 7), salVoce(a2, 11, descr(11), 50, 4355, 8),
    salVoce(a2, 12, descr(12), 100, 2850, 9), salVoce(a2, 14, descr(14), 80, 510, 10),
    salVoce(r1, 15, descr(15), 100, 3520, 1), salVoce(r1, 16, descr(16), 100, 2350, 2), salVoce(r1, 17, descr(17), 80, 2810, 3),
    salVoce(r1, 18, descr(18), 50, 1215, 4), salVoce(r1, 19, descr(19), 50, 8790, 5), salVoce(r1, 20, descr(20), 50, 7890, 6),
    salVoce(r1, 21, descr(21), 40, 9165, 7), salVoce(r1, 28, descr(28), 40, 1025, 8),
    salVoce(r1, null, "Variante 1: secondo bagno con doccia a filo pavimento", 40, 1735, 9),
  ]);

  const VA = ID_DEMO.varianti;
  await inserisci(pg, "varianti", [
    { id: VA.asta1, cantiere_id: C.asta, impresa_id: K.edilizia, numero: 1, data: c.g(-30), descrizione: "Spostamento della cucina e secondo punto acqua", importo: 3100, giorni: 7, stato: "approvata", approvata_il: c.g(-28), documento_id: DOC(22) },
    { id: VA.asta2, cantiere_id: C.asta, impresa_id: K.edilizia, numero: 2, data: c.g(-1), descrizione: "Controsoffitto in cartongesso nel corridoio", importo: 1450, giorni: 3, stato: "proposta" },
    { id: VA.renovation1, cantiere_id: C.renovation, impresa_id: K.costruzioni, numero: 1, data: c.g(-24), descrizione: "Secondo bagno con doccia a filo pavimento", importo: 4800, giorni: 10, stato: "approvata", approvata_il: c.g(-20), documento_id: DOC(30) },
    { id: VA.renovation2, cantiere_id: C.renovation, impresa_id: K.costruzioni, numero: 2, data: c.g(-2), descrizione: "Recupero della graniglia originale in soggiorno al posto del parquet", importo: -1900, giorni: 0, stato: "proposta", note: "Risparmio sul budget: decide la cliente." },
  ]);

  // Pagamenti: sui nostri cantieri paghiamo noi (con il movimento di cassa), da Chloe paga lei.
  let numero = 1;
  const pagamento = (r: Riga): Riga => ({ id: id("e6", numero++), ...r });
  await inserisci(pg, "pagamenti", [
    pagamento({ cantiere_id: C.asta, sal_id: ID_DEMO.sal.asta1, beneficiario_id: K.edilizia, pagatore: "ragoni", descrizione: "SAL 1 (IVA 10% inclusa)", importo: 28600, data_prevista: c.g(-55), data_pagamento: c.g(-55), stato: "pagato", movimento_id: MOV(45), documento_id: DOC(44) }),
    pagamento({ cantiere_id: C.asta, sal_id: ID_DEMO.sal.asta2, beneficiario_id: K.edilizia, pagatore: "ragoni", descrizione: "SAL 2 (IVA 10% inclusa), dopo l'approvazione", importo: 34100, data_prevista: c.g(7), stato: "previsto", movimento_id: MOV(49) }),
    pagamento({ cantiere_id: C.asta, beneficiario_id: K.tito, pagatore: "ragoni", descrizione: "Progetto e pratiche (netto della ritenuta)", importo: 3060, data_prevista: c.g(-120), data_pagamento: c.g(-120), stato: "pagato", movimento_id: MOV(40) }),
    pagamento({ cantiere_id: C.asta, beneficiario_id: K.impianti, pagatore: "ragoni", descrizione: "Acconto impianti: fattura scaduta", importo: 4620, data_prevista: c.g(3), stato: "previsto", movimento_id: MOV(48) }),
    pagamento({ cantiere_id: C.asta, beneficiario_id: K.dora, pagatore: "ragoni", descrizione: "Direzione lavori: acconto", importo: 2440, data_prevista: c.g(20), stato: "previsto" }),
    pagamento({ cantiere_id: C.frazionamento, beneficiario_id: K.edilInventata, pagatore: "ragoni", descrizione: "Primo SAL", importo: 35200, data_prevista: c.g(-320), data_pagamento: c.g(-320), stato: "pagato", movimento_id: MOV(9) }),
    pagamento({ cantiere_id: C.frazionamento, beneficiario_id: K.edilInventata, pagatore: "ragoni", descrizione: "Secondo SAL", importo: 39600, data_prevista: c.g(-250), data_pagamento: c.g(-250), stato: "pagato", movimento_id: MOV(10) }),
    pagamento({ cantiere_id: C.frazionamento, beneficiario_id: K.edilInventata, pagatore: "ragoni", descrizione: "Saldo dei lavori", importo: 30800, data_prevista: c.g(-150), data_pagamento: c.g(-150), stato: "pagato", movimento_id: MOV(13) }),
    pagamento({ cantiere_id: C.renovation, beneficiario_id: K.costruzioni, pagatore: "cliente", descrizione: "Anticipo contrattuale del 10% (IVA 10% inclusa)", importo: 13904, data_prevista: c.g(-38), data_pagamento: c.g(-37), stato: "pagato" }),
    pagamento({ cantiere_id: C.renovation, sal_id: ID_DEMO.sal.renovation1, beneficiario_id: K.costruzioni, pagatore: "cliente", descrizione: "SAL 1 al netto della ritenuta del 5% (IVA 10% inclusa)", importo: 40232.5, data_prevista: c.g(5), stato: "previsto" }),
    pagamento({ cantiere_id: C.renovation, beneficiario_id: K.dora, pagatore: "cliente", descrizione: "Direzione lavori: primo acconto", importo: 2440, data_prevista: c.g(-30), data_pagamento: c.g(-28), stato: "pagato" }),
    pagamento({ cantiere_id: C.renovation, beneficiario_id: K.dora, pagatore: "cliente", descrizione: "Direzione lavori: secondo acconto", importo: 2440, data_prevista: c.g(35), stato: "previsto" }),
    pagamento({ cantiere_id: C.renovation, beneficiario_id: K.fornitore, pagatore: "cliente", descrizione: "Fornitura della cucina", importo: 6500, data_prevista: c.g(30), stato: "annullato", note: "Annullato: la cucina la compra direttamente la cliente." }),
  ]);

  // Cronoprogramma: attività con dipendenze e avanzamento; dalla cliente quasi tutte visibili.
  const att = (n: number) => id("e7", n);
  const attivita = (n: number, r: Riga): Riga => ({ id: att(n), posizione: n, ...r });
  await inserisci(pg, "attivita", [
    attivita(1, { cantiere_id: C.asta, titolo: "Demolizioni e smaltimento", fase: "Demolizioni", inizio: c.g(-96), fine: c.g(-82), completamento: 100, stato: "fatta", responsabile_id: K.edilizia }),
    attivita(2, { cantiere_id: C.asta, titolo: "Tramezzi e massetti", fase: "Opere murarie", inizio: c.g(-81), fine: c.g(-55), completamento: 100, stato: "fatta", responsabile_id: K.edilizia, dipende_da: att(1) }),
    attivita(3, { cantiere_id: C.asta, titolo: "Impianti elettrico, idrico e clima", fase: "Impianti", inizio: c.g(-70), fine: c.g(-25), completamento: 100, stato: "fatta", responsabile_id: K.impianti, dipende_da: att(1) }),
    attivita(4, { cantiere_id: C.asta, titolo: "Pavimenti e rivestimenti", fase: "Finiture", inizio: c.g(-24), fine: c.g(5), completamento: 60, stato: "in_corso", responsabile_id: K.edilizia, dipende_da: att(2) }),
    attivita(5, { cantiere_id: C.asta, titolo: "Allaccio del contatore", fase: "Impianti", inizio: c.g(-10), fine: c.g(10), completamento: 0, stato: "bloccata", responsabile_id: K.impianti, note: "In attesa del distributore." }),
    attivita(6, { cantiere_id: C.asta, titolo: "Infissi e porte interne", fase: "Serramenti", inizio: c.g(3), fine: c.g(15), stato: "da_fare", responsabile_id: K.edilizia, dipende_da: att(4) }),
    attivita(7, { cantiere_id: C.asta, titolo: "Tinteggiature e finiture", fase: "Finiture", inizio: c.g(16), fine: c.g(35), stato: "da_fare", responsabile_id: K.edilizia, dipende_da: att(6) }),
    attivita(8, { cantiere_id: C.asta, titolo: "Pulizia finale e collaudo degli impianti", fase: "Consegna", inizio: c.g(36), fine: c.g(45), stato: "da_fare", responsabile_id: K.tito, dipende_da: att(7) }),
    attivita(9, { operazione_id: O.asta, titolo: "Agibilità (SCA) a fine lavori", inizio: c.g(46), fine: c.g(70), stato: "da_fare", responsabile_id: K.tito, dipende_da: att(8) }),
    attivita(10, { operazione_id: O.asta, titolo: "Messa in vendita", inizio: c.g(60), fine: c.g(150), stato: "da_fare" }),
    attivita(11, { operazione_id: O.frazionamento, titolo: "Rogito dell'Unità C", inizio: c.g(-12), fine: c.g(40), completamento: 30, stato: "in_corso", responsabile_id: K.notaio }),
    attivita(12, { operazione_id: O.frazionamento, titolo: "Vendita dell'Unità D", inizio: c.g(-90), fine: c.g(60), completamento: 20, stato: "in_corso", responsabile_id: K.agentePaolo }),
    attivita(13, { cantiere_id: C.renovation, titolo: "Demolizioni", fase: "Demolizioni", inizio: c.g(-40), fine: c.g(-30), completamento: 100, stato: "fatta", responsabile_id: K.costruzioni }),
    attivita(14, { cantiere_id: C.renovation, titolo: "Rinforzo della trave", fase: "Strutture", inizio: c.g(-30), fine: c.g(-26), completamento: 100, stato: "fatta", responsabile_id: K.costruzioni, visibile_cliente: false, note: "Intervento interno, dentro il budget." }),
    attivita(15, { cantiere_id: C.renovation, titolo: "Impianti, prima fase", fase: "Impianti", inizio: c.g(-28), fine: c.g(-12), completamento: 100, stato: "fatta", responsabile_id: K.costruzioni, dipende_da: att(13) }),
    attivita(16, { cantiere_id: C.renovation, titolo: "Massetti e riscaldamento a pavimento", fase: "Impianti", inizio: c.g(-12), fine: c.g(5), completamento: 70, stato: "in_corso", responsabile_id: K.costruzioni, dipende_da: att(15) }),
    attivita(17, { cantiere_id: C.renovation, titolo: "Pavimenti e rivestimenti", fase: "Finiture", inizio: c.g(6), fine: c.g(30), stato: "da_fare", responsabile_id: K.costruzioni, dipende_da: att(16) }),
    attivita(18, { cantiere_id: C.renovation, titolo: "Infissi", fase: "Serramenti", inizio: c.g(20), fine: c.g(35), stato: "da_fare", responsabile_id: K.costruzioni }),
    attivita(19, { cantiere_id: C.renovation, titolo: "Porte, finiture e arredo dei bagni", fase: "Finiture", inizio: c.g(36), fine: c.g(80), stato: "da_fare", responsabile_id: K.costruzioni, dipende_da: att(17) }),
    attivita(20, { cantiere_id: C.renovation, titolo: "Pulizia e consegna delle chiavi", fase: "Consegna", inizio: c.g(90), fine: c.g(105), stato: "da_fare", responsabile_id: K.dora, dipende_da: att(19) }),
  ]);
}

// ─── Ragoni Renovation e fatture ───────────────────────────────────────────────────────────

async function seminaRenovation(pg: PGlite, c: Calendario): Promise<void> {
  const CR = ID_DEMO.clientiRenovation;
  await inserisci(pg, "clienti_renovation", [
    {
      id: CR.chloe, contatto_id: K.chloe, primo_contatto: c.g(-150), come_ci_ha_conosciuti: "Segnalata da Pietro Partner Esempio", partner_id: K.partner,
      profilo: "Si trasferisce a Cagliari dal Regno Unito e lavora da remoto.", cosa_cerca: "Ristrutturazione completa in centro, con un secondo bagno.",
      zona: "Cagliari, Centro", budget: 150000, servizio: "project_management", stato: "in_cantiere",
      prossimo_passo: "Aggiornarla su SAL 1 e cronoprogramma", quando: c.g(2), creato_il: c.t(-150),
    },
    {
      id: CR.diego, contatto_id: K.clienteDiego, primo_contatto: c.g(-20), come_ci_ha_conosciuti: "Sito web", zona: "Quartu Sant'Elena", budget: 60000,
      servizio: "pacchetto_preventivi", stato: "offerta_inviata", prossimo_passo: "Richiamare per la risposta all'offerta", quando: c.g(3), creato_il: c.t(-20),
    },
    {
      id: CR.emma, contatto_id: K.clienteEmma, primo_contatto: c.g(-5), come_ci_ha_conosciuti: "Instagram", zona: "Cagliari", budget: 90000, servizio: "call",
      stato: "call_fissata", prossimo_passo: "Call conoscitiva in inglese", quando: c.g(1), creato_il: c.t(-5),
    },
    {
      id: CR.franco, contatto_id: K.clienteFranco, primo_contatto: c.g(-90), come_ci_ha_conosciuti: "Passaparola", zona: "Monserrato", budget: 70000,
      servizio: "advisory", stato: "perso", note: "Dopo l'advisory ha deciso di seguire i lavori da sé.", creato_il: c.t(-90),
    },
    {
      id: CR.greta, contatto_id: K.clienteGreta, primo_contatto: c.g(-1), come_ci_ha_conosciuti: "Richiesta dal sito", zona: "Cagliari", stato: "nuovo",
      prossimo_passo: "Prima chiamata", quando: c.g(0), creato_il: c.t(-1),
    },
  ]);

  // Offerte fatte con le voci del listino dei parametri (valori di esempio), con le stesse funzioni
  // del modulo (righeDiListino, incaricoDaOfferta): i numeri sono quelli che il gestionale
  // calcolerebbe. Chloe e Franco comprano prima l'advisory (Chloe anche il pacchetto) con
  // un'offerta a parte; l'offerta del project management poi li scala.
  const P = PARAMETRI_RENOVATION;
  const acquistiChloe = { advisory: P.advisoryPreliminare, pacchetto: P.pacchettoPreventiviComputo };
  const acquistiFranco = { advisory: P.advisoryPreliminare, pacchetto: 0 };
  const dalListino = (voci: VoceOfferta[], budgetLavori: number | null, acquistati: Acquistati) =>
    righeDiListino(voci, { budgetLavori, prezzoVendita: null, acquistati }, P).righe;
  const vociChloePrima = dalListino(["advisory", "pacchetto"], null, NESSUN_ACQUISTO);
  const vociChloe = dalListino(["project_management"], 140000, acquistiChloe);
  const vociFrancoPrima = dalListino(["advisory"], null, NESSUN_ACQUISTO);
  const vociFranco = dalListino(["project_management"], 70000, acquistiFranco);
  const vociDiego = dalListino(["advisory", "pacchetto"], null, NESSUN_ACQUISTO);
  const incarico = incaricoDaOfferta(vociChloe, { budgetLavori: 140000, acquistati: acquistiChloe }, P);
  if (incarico.servizio === null) throw new Error("Dati dimostrativi: l'incarico di Chloe non torna con il listino di esempio.");
  const numeroOfferta = (giorni: number, progressivo: number) => `${c.anno(giorni)}-${String(progressivo).padStart(3, "0")}`;
  // Il progressivo riparte ogni anno: si conta nell'ordine delle date.
  const offerte = [
    { id: ID_DEMO.offerte.chloeAdvisory, cliente_id: CR.chloe, giorni: -146, valida: 30, stato: "accettata", budget_lavori: null, voci: vociChloePrima, note: "Advisory e pacchetto prima di decidere sul project management." },
    { id: ID_DEMO.offerte.chloe, cliente_id: CR.chloe, giorni: -120, valida: 30, stato: "accettata", budget_lavori: 140000, voci: vociChloe, note: "Accettata dopo la call del confronto preventivi." },
    { id: ID_DEMO.offerte.francoAdvisory, cliente_id: CR.franco, giorni: -95, valida: 30, stato: "accettata", budget_lavori: null, voci: vociFrancoPrima, note: null },
    { id: ID_DEMO.offerte.franco, cliente_id: CR.franco, giorni: -80, valida: 30, stato: "rifiutata", budget_lavori: 70000, voci: vociFranco, note: "Sotto il budget minimo: si applica la fee minima." },
    { id: ID_DEMO.offerte.diego, cliente_id: CR.diego, giorni: -10, valida: 30, stato: "inviata", budget_lavori: 60000, voci: vociDiego, note: null },
  ];
  const progressivi = new Map<string, string>();
  const perAnno = new Map<number, number>();
  for (const o of offerte) {
    const anno = c.anno(o.giorni);
    const n = (perAnno.get(anno) ?? 0) + 1;
    perAnno.set(anno, n);
    progressivi.set(o.id, numeroOfferta(o.giorni, n));
  }
  await inserisci(
    pg,
    "offerte_renovation",
    offerte.map((o) => ({
      id: o.id, cliente_id: o.cliente_id, numero: progressivi.get(o.id), data: c.g(o.giorni), valida_fino: c.g(o.giorni + o.valida), stato: o.stato,
      budget_lavori: o.budget_lavori, imponibile: imponibileDi(o.voci), note: o.note,
    })),
  );
  await inserisci(
    pg,
    "offerte_righe",
    offerte.flatMap((o) =>
      o.voci.map((r, i) => ({ offerta_id: o.id, servizio: r.servizio, descrizione: r.descrizione, importo: r.importo, scalabile: r.scalabile, posizione: i + 1 })),
    ),
  );
  await inserisci(pg, "incarichi", [
    {
      id: ID_DEMO.incarichi.chloe, cliente_id: CR.chloe, offerta_id: ID_DEMO.offerte.chloe, cantiere_id: C.renovation, servizio: incarico.servizio,
      data_firma: c.g(-110), budget_lavori: 140000, fee_calcolata: incarico.feeCalcolata, scomputo: incarico.scomputo,
      fee_concordata: incarico.feeConcordata, stato: "attivo", contratto_id: DOC(29), note: "Fee a scaglioni sul budget approvato; tranche 30/40/30.",
    },
  ]);

  // Fatture: le attive di Renovation (advisory, pacchetto e le tranche della fee), le passive dei
  // cantieri e delle due operazioni; una scaduta per operazione, una bozza ancora da emettere.
  const R = (n: number, giorni: number) => `R${n}/${c.anno(giorni)}`;
  const parti = incarico.tranche.map((t) => t.importo);
  const primaTranche = parti[0] ?? 0;
  const iva = (imponibile: number, aliquota: number) => Math.round(imponibile * aliquota) / 100;
  // descrizione, quantità, prezzo, aliquota, natura, unità di misura, riferimento normativo
  type RigaFattura = [string, number, number, number, string | null, string | null, string?];
  const fatture: Array<{ fattura: Riga; righe: RigaFattura[]; nota?: string }> = [
    {
      fattura: { id: F.advisoryChloe, direzione: "attiva", societa: "renovation", numero: R(1, -140), data: c.g(-140), controparte_id: K.chloe, descrizione: "Advisory preliminare", scadenza: c.g(-140), stato: "pagata", pagata_il: c.g(-138), sdi_identificativo: "SDI-DEMO-0001", sdi_stato: "consegnata", sdi_aggiornato_il: c.t(-140, "12:00") },
      righe: [["Advisory preliminare", 1, P.advisoryPreliminare, 22, null, null]],
    },
    {
      fattura: { id: F.pacchettoChloe, direzione: "attiva", societa: "renovation", numero: R(2, -126), data: c.g(-126), controparte_id: K.chloe, descrizione: "Pacchetto preventivi e computo", scadenza: c.g(-116), stato: "pagata", pagata_il: c.g(-121), sdi_identificativo: "SDI-DEMO-0002", sdi_stato: "consegnata", sdi_aggiornato_il: c.t(-126, "12:00") },
      righe: [["Pacchetto preventivi e computo metrico", 1, P.pacchettoPreventiviComputo, 22, null, null]],
    },
    {
      fattura: { id: F.advisoryFranco, direzione: "attiva", societa: "renovation", numero: R(3, -85), data: c.g(-85), controparte_id: K.clienteFranco, descrizione: "Advisory preliminare", scadenza: c.g(-85), stato: "pagata", pagata_il: c.g(-84), sdi_identificativo: "SDI-DEMO-0003", sdi_stato: "consegnata", sdi_aggiornato_il: c.t(-85, "12:00") },
      righe: [["Advisory preliminare", 1, P.advisoryPreliminare, 22, null, null]],
    },
    {
      fattura: { id: F.tranche1Chloe, direzione: "attiva", societa: "renovation", numero: R(4, -15), data: c.g(-15), controparte_id: K.chloe, cantiere_id: C.renovation, incarico_id: ID_DEMO.incarichi.chloe, descrizione: "Project management: prima tranche", scadenza: c.g(15), stato: "pagata", pagata_il: c.g(-5), sdi_identificativo: "SDI-DEMO-0004", sdi_stato: "consegnata", sdi_aggiornato_il: c.t(-15, "12:00"), pdf_documento_id: DOC(43) },
      righe: [["Project management: tranche 1 di 3 (30% della fee)", 1, primaTranche, 22, null, null]],
    },
    {
      fattura: { id: F.tranche2Chloe, direzione: "attiva", societa: "renovation", numero: R(5, -3), data: c.g(-3), controparte_id: K.chloe, cantiere_id: C.renovation, incarico_id: ID_DEMO.incarichi.chloe, descrizione: "Project management: seconda tranche", scadenza: c.g(27), stato: "consegnata", sdi_identificativo: "SDI-DEMO-0005", sdi_stato: "consegnata", sdi_aggiornato_il: c.t(-3, "12:00") },
      righe: [["Project management: tranche 2 di 3 (40% della fee)", 1, parti[1] ?? 0, 22, null, null]],
    },
    {
      fattura: { id: F.sal1Impresa, direzione: "passiva", numero: `18/${c.anno(-64)}`, data: c.g(-64), controparte_id: K.edilizia, operazione_id: O.asta, cantiere_id: C.asta, descrizione: "Lavori del SAL 1", scadenza: c.g(-34), stato: "pagata", pagata_il: c.g(-55), movimento_id: MOV(45), pdf_documento_id: DOC(44) },
      righe: [
        ["Demolizioni e smaltimento (SAL 1)", 1, 5080, 10, null, null],
        ["Opere murarie (SAL 1)", 1, 4480, 10, null, null],
        ["Impianti, prima parte (SAL 1)", 1, 15215, 10, null, null],
        ["Oneri della sicurezza (SAL 1)", 1, 1225, 10, null, null],
      ],
    },
    {
      fattura: { id: F.tecnico, direzione: "passiva", tipo_documento: "TD06", numero: `7/${c.anno(-122)}`, data: c.g(-122), controparte_id: K.tito, operazione_id: O.asta, cantiere_id: C.asta, descrizione: "Progetto, pratiche e sicurezza", ritenuta: 600, scadenza: c.g(-92), stato: "pagata", pagata_il: c.g(-120), movimento_id: MOV(40) },
      righe: [
        ["Progetto architettonico e pratiche edilizie", 1, 2200, 22, null, null],
        ["Coordinamento della sicurezza in progettazione", 1, 800, 22, null, null],
      ],
    },
    {
      // La nota interna sta in fatture_interne (0040): chi non è interno non la legge mai.
      fattura: { id: F.impiantiScaduta, direzione: "passiva", numero: `45/${c.anno(-36)}`, data: c.g(-36), controparte_id: K.impianti, operazione_id: O.asta, cantiere_id: C.asta, descrizione: "Acconto impianti", scadenza: c.g(-6), stato: "ricevuta", pdf_documento_id: DOC(45) },
      righe: [
        ["Acconto impianto elettrico", 1, 2600, 10, null, null],
        ["Acconto impianto idrico", 1, 1600, 10, null, null],
      ],
      nota: "Scaduta: si paga appena arriva il SAL 2.",
    },
    {
      fattura: { id: F.delegata, direzione: "passiva", tipo_documento: "TD06", numero: `3/${c.anno(-136)}`, data: c.g(-136), controparte_id: K.delegata, operazione_id: O.asta, descrizione: "Compenso della delegata e spese anticipate", scadenza: c.g(-106), stato: "pagata", pagata_il: c.g(-135), movimento_id: MOV(39) },
      righe: [
        ["Compenso per le operazioni di vendita delegate", 1, 1200, 22, null, null],
        ["Spese anticipate per la cancellazione delle formalità", 1, 336, 0, "N1", null],
      ],
    },
    {
      fattura: { id: F.direttrice, direzione: "passiva", tipo_documento: "TD06", numero: `12/${c.anno(-10)}`, data: c.g(-10), controparte_id: K.dora, operazione_id: O.asta, cantiere_id: C.asta, descrizione: "Direzione lavori: acconto", ritenuta: 400, scadenza: c.g(20), stato: "ricevuta" },
      righe: [["Direzione lavori: acconto", 1, 2000, 22, null, null]],
    },
    {
      fattura: { id: F.materiali, direzione: "passiva", numero: `A-${String(311).padStart(4, "0")}`, data: c.g(-20), controparte_id: K.fornitore, operazione_id: O.asta, cantiere_id: C.asta, descrizione: "Piastrelle e sanitari", scadenza: c.g(-18), stato: "pagata", pagata_il: c.g(-18), movimento_id: MOV(46) },
      righe: [
        ["Piastrelle in gres porcellanato", 90, 38, 22, null, "mq"],
        ["Sanitari e rubinetterie", 1, 2380, 22, null, null],
      ],
    },
    // L'operazione del frazionamento: notaio e geometra pagati, la provvigione dell'agenzia scaduta,
    // il compenso di gestione per Ivo ancora in bozza (il numero lo prende quando si emette).
    {
      fattura: { id: F.notaioFrazionamento, direzione: "passiva", numero: `102/${c.anno(-365)}`, data: c.g(-365), controparte_id: K.notaio, operazione_id: O.frazionamento, descrizione: "Rogito d'acquisto: onorario e imposte anticipate", scadenza: c.g(-365), stato: "pagata", pagata_il: c.g(-365) },
      righe: [
        ["Onorario per il rogito d'acquisto", 1, 2100, 22, null, null],
        ["Imposte di registro, ipotecaria e catastale anticipate", 1, 9200, 0, "N1", null, "Escluse art. 15 DPR 633/72"],
      ],
    },
    {
      fattura: { id: F.geometraFrazionamento, direzione: "passiva", tipo_documento: "TD06", numero: `21/${c.anno(-320)}`, data: c.g(-320), controparte_id: K.geometra, operazione_id: O.frazionamento, cantiere_id: C.frazionamento, descrizione: "SCIA di frazionamento e accatastamento", ritenuta: 760, scadenza: c.g(-290), stato: "pagata", pagata_il: c.g(-300) },
      righe: [
        ["Pratica SCIA per il frazionamento in quattro unità", 1, 2400, 22, null, null],
        ["Accatastamento delle quattro unità", 1, 1400, 22, null, null],
      ],
    },
    {
      fattura: { id: F.provvigioneScaduta, direzione: "passiva", numero: `88/${c.anno(-40)}`, data: c.g(-40), controparte_id: K.agenteMarta, operazione_id: O.frazionamento, descrizione: "Provvigione sulla vendita dell'Unità A", scadenza: c.g(-10), stato: "ricevuta" },
      righe: [["Provvigione sulla vendita dell'Unità A", 1, 2400, 22, null, null]],
      nota: "D'accordo con l'agenzia: si paga dopo il rogito dell'Unità C.",
    },
    {
      fattura: { id: F.bozzaGestione, direzione: "attiva", societa: "group", numero: numeroBozza(F.bozzaGestione), data: c.g(0), controparte_id: K.ivo, operazione_id: O.frazionamento, descrizione: "Compenso di gestione: acconto sulle vendite delle unità A e B", scadenza: c.g(30), stato: "bozza" },
      righe: [["Compenso di gestione dell'operazione per conto dell'investitore: acconto", 1, 3000, 22, null, null]],
      nota: "Da emettere quando Ivo ha visto il rendiconto delle vendite.",
    },
  ];
  await inserisci(
    pg,
    "fatture",
    fatture.map(({ fattura, righe }) => {
      const imponibile = righe.reduce((s, [, quantita, prezzo]) => s + quantita * prezzo, 0);
      const imposta = righe.reduce((s, [, quantita, prezzo, aliquota]) => s + iva(quantita * prezzo, aliquota), 0);
      return {
        societa: fattura.direzione === "attiva" ? "renovation" : "group", ...fattura, imponibile, iva: Math.round(imposta * 100) / 100,
        creato_da: U.aldo, creato_il: `${String(fattura.data)} 18:00:00 Europe/Rome`,
      };
    }),
  );
  await inserisci(
    pg,
    "fatture_righe",
    fatture.flatMap(({ fattura, righe }) =>
      righe.map(([descrizione, quantita, prezzo, aliquota, natura, unita, riferimento], i) => ({
        fattura_id: fattura.id, numero_linea: i + 1, descrizione, quantita, unita_misura: unita, prezzo_unitario: prezzo, aliquota_iva: aliquota, natura,
        riferimento_normativo: riferimento ?? null,
      })),
    ),
  );
  await inserisci(
    pg,
    "fatture_interne",
    fatture.flatMap(({ fattura, nota }) => (nota ? [{ id: fattura.id, note: nota }] : [])),
  );

  // Tranche della fee, come le calcola il modulo dall'offerta: la prima incassata, la seconda
  // fatturata e non ancora pagata, l'ultima da fatturare a fine lavori.
  const descrizioni = ["All'avvio dei lavori", "Dopo il primo SAL", "A fine lavori"];
  const scadenze = [-15, -3, 105];
  const stati = ["incassata", "fatturata", "da_fatturare"];
  const fattureTranche = [F.tranche1Chloe, F.tranche2Chloe, null];
  await inserisci(
    pg,
    "incarichi_tranche",
    incarico.tranche.map((t, i) => ({
      incarico_id: ID_DEMO.incarichi.chloe, numero: t.numero, descrizione: descrizioni[i] ?? t.descrizione,
      percentuale: t.percentuale, importo: t.importo, scadenza: c.g(scadenze[i] ?? 0),
      stato: stati[i] ?? "da_fatturare", fattura_id: fattureTranche[i] ?? null,
    })),
  );

  // Scadenze scritte a mano (le altre arrivano dallo scadenzario).
  const partner = compensoPartner({ feeNostra: primaTranche, dataSegnalazione: c.g(-150), dataFee: c.g(-15) }, PARAMETRI_RENOVATION);
  let numero = 1;
  const scadenza = (r: Riga): Riga => ({ id: id("ed", numero++), creato_da: U.sara, ...r });
  await inserisci(pg, "scadenze", [
    scadenza({ titolo: "IMU: saldo dell'anno", data: c.g(8), tipo: "fiscale", importo: 420, operazione_id: O.asta }),
    scadenza({ titolo: "Rinnovo della polizza del cantiere", data: c.g(25), tipo: "pagamento", importo: 650, cantiere_id: C.asta }),
    scadenza({ titolo: "Consegnare al notaio l'APE dell'Unità C", data: c.g(5), tipo: "documento", operazione_id: O.frazionamento }),
    scadenza({ titolo: "Assemblea di condominio sulle spese insolute", data: c.g(14), tipo: "appuntamento", bene_id: B.asta }),
    scadenza({ titolo: "F24: ritenuta sulla parcella della direttrice lavori", data: c.g(36), tipo: "fiscale", importo: 400, operazione_id: O.asta }),
    scadenza({ titolo: "Compenso a Pietro Partner Esempio sulla prima tranche", data: c.g(30), tipo: "pagamento", importo: partner.compenso, cantiere_id: C.renovation, note: "Percentuale del partner sulla nostra fee (listino di esempio)." }),
    scadenza({ titolo: "Versare l'imposta di registro dell'asta", data: c.g(-141), tipo: "fiscale", importo: 8965, operazione_id: O.asta, stato: "fatta" }),
    scadenza({ titolo: "Chiedere all'amministratore il riparto delle spese insolute", data: c.g(-3), tipo: "documento", bene_id: B.asta }),
  ]);
}

// ─── Rubrica viva: storico, collegamenti, note AI ──────────────────────────────────────────

async function seminaRelazioni(pg: PGlite, c: Calendario): Promise<void> {
  await inserisci(pg, "contatti_storico", [
    { contatto_id: K.agenteMarta, quando: c.t(-6, "10:15"), tipo: "chiamata", testo: "Tre annunci nuovi in zona: manda le planimetrie entro venerdì.", bene_id: B.daChiamare[0], autore_id: U.sara },
    { contatto_id: K.agenteMarta, quando: c.t(-2, "17:40"), tipo: "messaggio", testo: "Disponibile per le visite giovedì pomeriggio.", autore_id: U.sara },
    { contatto_id: K.agentePaolo, quando: c.t(-3, "11:00"), tipo: "sopralluogo", testo: "Visita con l'agente: bagno da rifare, luce ottima.", bene_id: B.daOffrire, autore_id: U.sara },
    { contatto_id: K.agentePaolo, quando: c.t(-1, "18:20"), tipo: "chiamata", testo: "Il venditore potrebbe scendere: aspetta la nostra offerta.", bene_id: B.daOffrire, autore_id: U.sara },
    { contatto_id: K.delegata, quando: c.t(-172, "16:00"), tipo: "email", testo: "Conferma del deposito dell'offerta e della cauzione.", bene_id: B.asta, autore_id: U.aldo },
    { contatto_id: K.custode, quando: c.t(-190, "10:00"), tipo: "sopralluogo", testo: "Visita all'immobile con il custode.", bene_id: B.asta, autore_id: U.aldo },
    { contatto_id: K.ivo, quando: c.t(-30, "09:30"), tipo: "incontro", testo: "Caffè per il rendiconto: contento delle vendite del frazionamento.", operazione_id: O.frazionamento, autore_id: U.aldo },
    { contatto_id: K.ingrid, quando: c.t(-14, "15:00"), tipo: "email", testo: "Inviato il rendiconto trimestrale in inglese.", operazione_id: O.asta, autore_id: U.aldo },
    { contatto_id: K.chloe, quando: c.t(-5, "12:00"), tipo: "chiamata", testo: "Call settimanale: contenta dell'avanzamento, vuole vedere le piastrelle.", cantiere_id: C.renovation, autore_id: U.sara },
    { contatto_id: K.edilizia, quando: c.t(-2, "18:30"), tipo: "chiamata", testo: "SAL 2 presentato: chiede il pagamento entro dieci giorni.", cantiere_id: C.asta, autore_id: U.aldo },
    { contatto_id: K.partner, quando: c.t(-150, "11:00"), tipo: "nota", testo: "Ha segnalato Chloe: compenso sulla nostra fee per dodici mesi.", autore_id: U.sara },
    { contatto_id: K.clienteDiego, quando: c.t(-10, "16:00"), tipo: "email", testo: "Inviata l'offerta per il pacchetto preventivi.", autore_id: U.sara },
    { contatto_id: K.clienteEmma, quando: c.t(-4, "09:00"), tipo: "messaggio", testo: "Call fissata: preferisce parlare in inglese.", autore_id: U.sara },
    { contatto_id: K.impianti, quando: c.t(-4, "10:00"), tipo: "chiamata", testo: "Sollecitano la fattura scaduta: promesso il pagamento in settimana.", cantiere_id: C.asta, autore_id: U.aldo },
  ]);

  const collega = (contatto: string, ruolo: string, dove: { bene?: string; operazione?: string; cantiere?: string }, note?: string): Riga => ({
    contatto_id: contatto, bene_id: dove.bene ?? null, operazione_id: dove.operazione ?? null, cantiere_id: dove.cantiere ?? null, ruolo, note: note ?? null,
  });
  await inserisci(pg, "collegamenti", [
    collega(K.edilizia, "impresa", { cantiere: C.asta }),
    collega(K.tito, "tecnico", { cantiere: C.asta }),
    collega(K.dora, "direttore_lavori", { cantiere: C.asta }),
    collega(K.impianti, "impiantista", { cantiere: C.asta }),
    collega(K.fornitore, "altro", { cantiere: C.asta }, "Fornitura di piastrelle e sanitari"),
    collega(K.costruzioni, "impresa", { cantiere: C.renovation }),
    collega(K.dora, "direttore_lavori", { cantiere: C.renovation }),
    collega(K.chloe, "cliente", { cantiere: C.renovation }),
    collega(K.partner, "partner", { cantiere: C.renovation }),
    collega(K.edilInventata, "impresa", { cantiere: C.frazionamento }),
    collega(K.geometra, "tecnico", { cantiere: C.frazionamento }),
    collega(K.delegata, "delegato", { bene: B.asta }),
    collega(K.custode, "custode", { bene: B.asta }),
    collega(K.agentePaolo, "agente", { bene: B.frazionamento }),
    collega(K.venditore, "venditore", { bene: B.frazionamento }),
    collega(K.notaio, "notaio", { bene: B.frazionamento }),
    collega(K.proprietario, "proprietario", { bene: B.trattativa }),
    collega(K.agentePaolo, "agente", { bene: B.daOffrire }),
    collega(K.ivo, "investitore", { operazione: O.asta }),
    collega(K.ingrid, "investitore", { operazione: O.asta }),
    collega(K.amministratoreCondominio, "altro", { operazione: O.asta }, "Amministratore del condominio"),
    collega(K.ivo, "investitore", { operazione: O.frazionamento }),
    collega(K.acquirenteA, "acquirente", { operazione: O.frazionamento }, "Unità A"),
    collega(K.acquirenteB, "acquirente", { operazione: O.frazionamento }, "Unità B"),
    collega(K.acquirenteC, "acquirente", { operazione: O.frazionamento }, "Unità C, preliminare"),
  ]);

  // Note AI: in coda, con data e autore (il nome della routine), mai le Note mie.
  await inserisci(pg, "note_ai", [
    { bene_id: B.daOffrire, testo: "Prezzo richiesto sotto l'offerta max veloce: vale la pena preparare l'offerta dopo il sopralluogo.", autore: AUTORE_ROUTINE, utente_id: U.aldo, creato_il: c.t(-7, "07:00") },
    { bene_id: B.lottiVivi[0], testo: "Termine per le offerte tra tre giorni e manca ancora il calcolo preventivo.", autore: AUTORE_ROUTINE, utente_id: U.aldo, creato_il: c.t(0, "07:00") },
    { operazione_id: O.asta, testo: "SAL 2 presentato: pagamento previsto di 34.100 € entro una settimana; in cassa l'operazione ha i fondi.", autore: AUTORE_ROUTINE, utente_id: U.aldo, creato_il: c.t(-1, "07:00") },
    { cantiere_id: C.renovation, testo: "Variante 2 proposta: risparmio di 1.900 € sul budget lavori, da far decidere alla cliente.", autore: AUTORE_ROUTINE, utente_id: U.aldo, creato_il: c.t(-1, "07:05") },
    { contatto_id: K.agenteMarta, testo: "Tre annunci da chiamare con la stessa agente: conviene una sola telefonata.", autore: AUTORE_ROUTINE, utente_id: U.aldo, creato_il: c.t(-2, "07:00") },
  ]);
}

// ─── Sito e importazioni ───────────────────────────────────────────────────────────────────

async function seminaSito(pg: PGlite, c: Calendario): Promise<void> {
  // Un immobile e un progetto non ancora pubblicati: il sito non li mostra.
  await inserisci(pg, "immobili", [
    {
      id: ID_DEMO.sito.immobile, slug: "demo-quartu-bilocale-unita-d", pubblicato: false, titolo: "Bilocale nuovo a Quartu Sant'Elena",
      titolo_en: "New one-bedroom flat in Quartu Sant'Elena", contratto: "vendita", stato: "disponibile", citta: "Quartu Sant'Elena",
      zona: "Semicentro", indirizzo: "Viale dei Dati Finti", tipo: "appartamento", mq: 38, locali: 2, bagni: 1, piano: "1", classe_energetica: "A2",
      prezzo: 97500, sintesi: "Bilocale nato da un frazionamento, finiture nuove. Scheda dimostrativa con dati inventati.",
      sintesi_en: "One-bedroom flat from a split, brand new finishes. Demo listing with made-up data.", pubblicato_il: c.g(-5),
    },
  ]);
  await inserisci(pg, "progetti", [
    {
      id: ID_DEMO.sito.progetto, slug: "demo-frazionamento-quartu", pubblicato: false, titolo: "Da un appartamento a quattro bilocali",
      titolo_en: "From one flat to four", citta: "Quartu Sant'Elena", intervento: "frazionamento", mq: 152, durata_mesi: 7.5, anno: c.anno(-125),
      unita_prima: 1, unita_dopo: 4, sintesi: "Frazionamento con impianti separati e finiture nuove. Progetto dimostrativo con dati inventati.",
      sintesi_en: "A split with separate systems and new finishes. Demo project with made-up data.",
    },
  ]);
  await inserisci(pg, "richieste", [
    { id: id("f0", 3), tipo: "richiamata", stato: "nuova", nome: "Rita Richiesta Esempio", telefono: telefono(301), interesse: "ristrutturazioni", lingua: "it", pagina: "/ristrutturazioni", creato_il: c.t(-1, "21:10") },
    {
      id: id("f0", 4), tipo: "vendita", stato: "contattata", nome: "Sergio Venditore Prova", telefono: telefono(302), email: "sergio.venditore@esempio.test",
      indirizzo: "Via Esempio 88, Selargius", stato_immobile: "da_ristrutturare", mq: 95, messaggio: "Vorrei vendere l'appartamento dei miei genitori.",
      lingua: "it", pagina: "/vendi", note: "Richiamato: visita da fissare.", creato_il: c.t(-6, "08:45"),
    },
    {
      id: id("f0", 5), tipo: "contatto", stato: "chiusa", nome: "Olivia Example", email: "olivia.example@esempio.test", interesse: "renovation",
      messaggio: "I'm moving to Sardinia and need help renovating a flat.", lingua: "en", pagina: "/en/renovation",
      note: "Ha scelto di rimandare il trasferimento.", creato_il: c.t(-12, "14:30"),
    },
  ]);
  await inserisci(pg, "iscritti", [
    { id: id("f0", 6), email: "lettore.uno@esempio.test", cerco: "vendita", lingua: "it", stato: "nuovo", consenso_il: c.t(-3), creato_il: c.t(-3) },
    { id: id("f0", 7), email: "reader.two@esempio.test", cerco: "affitto", lingua: "en", stato: "contattato", note: "Cerca un affitto lungo a Cagliari.", consenso_il: c.t(-20), creato_il: c.t(-20) },
    { id: id("f0", 8), email: "lettrice.tre@esempio.test", cerco: "entrambi", lingua: "it", stato: "archiviato", disiscritto_il: c.t(-2), consenso_il: c.t(-60), creato_il: c.t(-60) },
  ]);
  await inserisci(pg, "importazioni", [
    {
      id: ID_DEMO.importazione, preset: "pipeline", nome_file: "pipeline-esempio.xlsx", prova: true, righe_lette: 24, righe_importate: 19, doppioni: 3, scartate: 2,
      mappatura: { Link: "link", Comune: "comune", Indirizzo: "via", Prezzo: "prezzo_richiesto", Agente: "contatto", Stato: "stato" },
      errori: [
        { riga: 7, errore: "Prezzo non leggibile: «trattabile»" },
        { riga: 19, errore: "Manca il comune" },
      ],
      creato_da: U.sara, creato_il: c.t(-1, "16:20"),
    },
  ]);
}

// ─── Semina ────────────────────────────────────────────────────────────────────────────────

/**
 * Scrive i dati dimostrativi. La chiama avvio.ts dentro la transazione della preparazione,
 * come proprietario del database, dopo le migrazioni e dopo le persone finte.
 */
export async function seminaDati(pg: PGlite): Promise<void> {
  const oggi = (await pg.query<{ oggi: string }>("select current_date::text as oggi")).rows[0]?.oggi;
  if (!oggi) throw new Error("Il database non ha detto che giorno è.");
  const c = calendario(oggi);
  const conti = calcolaConti();

  await seminaRubrica(pg);
  await seminaSito(pg, c);
  await seminaScouting(pg, c, conti);
  await seminaOperazioni(pg, c);
  await seminaDocumenti(pg, c);
  await seminaChecklist(pg);
  const movimenti = await seminaCassa(pg, c, conti);
  await seminaInvestitori(pg, c, conti, movimenti);
  await seminaLavori(pg, c);
  await seminaRenovation(pg, c);
  await seminaRelazioni(pg, c);
}
