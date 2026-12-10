import "server-only";
// Gli estratti conto della banca: leggere il CSV, salvarne le righe e abbinarle ai movimenti.
//
// La lettura del file è fatta di funzioni pure (niente database, niente rete), con le loro prove:
// ogni banca esporta a modo suo (separatore ; o ,, date gg/mm/aaaa o aaaa-mm-gg, importi
// all'italiana con il segno oppure due colonne dare e avere, righe di intestazione in cima). Il
// passo di mappatura e l'anteprima non scrivono niente: si salva solo con «Importa».
//
// L'abbinamento propone, non decide: stesso importo al centesimo, data entro 3 giorni ed effetto in
// banca coerente (calcolato dal motore: un'entrata con un versamento o un incasso, un'uscita con una
// spesa o una restituzione). Chi guarda conferma o sceglie a mano.
import { createHash } from "node:crypto";
import { daCentesimi, eDataIso, effettoBanca, inCentesimi } from "@/conti";
import { formatoEuro } from "@/lib/formato";
import { comeUtente, type Utente } from "@/server/contesto";
import { ErroreDati, sql, type Frammento, type Transazione } from "@/server/db";
import {
  CAMPI_COLONNA,
  CAMPI_MAPPATURA,
  NOMI_MAPPATURA,
  SEPARATORI_CSV,
  type CampoMappatura,
  type Mappatura,
} from "@/app/(interno)/cassa/tipi";
import { GIORNI_ABBINAMENTO, GIORNI_CANDIDATI, RIGHE_MASSIME_ESTRATTO, type StatoRiga } from "@/app/(interno)/cassa/valori";
import {
  effettoInBanca,
  inserisciMovimento,
  istanteIso,
  leggiMovimenti,
  movimentiMotore,
  type DatiMovimento,
  type EsitoMovimento,
  type RigaMovimento,
} from "./cassa";

// ---------------------------------------------------------------------------------------------
// Il file: testo, separatore, righe

/** Windows-1252 da 0x80 a 0x9F: l'euro e le virgolette «curve» dei file salvati con Excel. */
const WINDOWS_1252 = [
  0x20ac, 0x81, 0x201a, 0x192, 0x201e, 0x2026, 0x2020, 0x2021, 0x2c6, 0x2030, 0x160, 0x2039, 0x152, 0x8d, 0x17d, 0x8f, 0x90, 0x2018,
  0x2019, 0x201c, 0x201d, 0x2022, 0x2013, 0x2014, 0x2dc, 0x2122, 0x161, 0x203a, 0x153, 0x9d, 0x17e, 0x178,
];

/**
 * Il testo del file. Le banche esportano in UTF-8 (a volte con il BOM), i file passati da Excel
 * spesso in Windows-1252: se non è UTF-8 valido si legge così, invece di mostrare caratteri rotti.
 */
export function decodificaCsv(byte: Uint8Array): string {
  if (byte[0] === 0xff && byte[1] === 0xfe) return new TextDecoder("utf-16le").decode(byte);
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(byte);
  } catch {
    let testo = "";
    let codici: number[] = [];
    for (const b of byte) {
      codici.push(b >= 0x80 && b < 0xa0 ? (WINDOWS_1252[b - 0x80] ?? b) : b);
      if (codici.length === 8192) {
        testo += String.fromCharCode(...codici);
        codici = [];
      }
    }
    return testo + String.fromCharCode(...codici);
  }
}

export interface RigaCsv {
  /** La riga del file dove comincia (da 1): serve a dire quale riga è stata scartata. */
  numero: number;
  campi: string[];
}

/**
 * Le righe del CSV: campi tra virgolette (anche con il separatore o un a capo dentro), virgolette
 * raddoppiate, fine riga di Windows, Mac o Linux. Le righe vuote si saltano.
 */
export function leggiCsv(testo: string, separatore: string): RigaCsv[] {
  const righe: RigaCsv[] = [];
  let campi: string[] = [];
  let campo = "";
  let virgolette = false;
  let linea = 1;
  let inizio = 1;
  const chiudiRiga = () => {
    campi.push(campo);
    const puliti = campi.map((c) => c.trim());
    if (puliti.some((c) => c !== "")) righe.push({ numero: inizio, campi: puliti });
    campi = [];
    campo = "";
  };
  for (let i = 0; i < testo.length; i++) {
    const c = testo.charAt(i);
    if (virgolette) {
      if (c === '"') {
        if (testo.charAt(i + 1) === '"') {
          campo += '"';
          i++;
        } else {
          virgolette = false;
        }
      } else {
        if (c === "\n" || (c === "\r" && testo.charAt(i + 1) !== "\n")) linea++;
        campo += c;
      }
    } else if (c === '"' && campo.trim() === "") {
      virgolette = true;
      campo = "";
    } else if (c === separatore) {
      campi.push(campo);
      campo = "";
    } else if (c === "\n" || c === "\r") {
      if (c === "\r" && testo.charAt(i + 1) === "\n") i++;
      chiudiRiga();
      linea++;
      inizio = linea;
    } else {
      campo += c;
    }
  }
  if (campo !== "" || campi.length > 0) chiudiRiga();
  return righe;
}

/**
 * Il separatore più probabile: quello che dà lo stesso numero di colonne (più di una) al maggior
 * numero di righe. A pari merito vince il punto e virgola, il più comune nelle banche italiane
 * (la virgola è già il separatore dei decimali).
 */
export function indovinaSeparatore(testo: string): string {
  const inizio = testo.slice(0, 64 * 1024);
  let migliore: string = SEPARATORI_CSV[0];
  let voti = 0;
  for (const separatore of SEPARATORI_CSV) {
    const conteggi = new Map<number, number>();
    for (const riga of leggiCsv(inizio, separatore).slice(0, 60)) {
      if (riga.campi.length > 1) conteggi.set(riga.campi.length, (conteggi.get(riga.campi.length) ?? 0) + 1);
    }
    const massimo = Math.max(0, ...conteggi.values());
    if (massimo > voti) {
      migliore = separatore;
      voti = massimo;
    }
  }
  return migliore;
}

// ---------------------------------------------------------------------------------------------
// Date e importi della banca

const DATA_ISO = /^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})$/;
const DATA_ITALIANA = /^(\d{1,2})[-/.](\d{1,2})[-/.](\d{2}|\d{4})$/;
const DATA_COMPATTA = /^(\d{4})(\d{2})(\d{2})$/;

/**
 * Una data della banca come 'AAAA-MM-GG', o null. Formati: gg/mm/aaaa (anche con - o .),
 * gg/mm/aa, aaaa-mm-gg (anche con /), aaaammgg; un'ora dopo la data si ignora. Il giorno deve
 * esistere davvero: il 31/02 non passa.
 */
export function leggiDataBanca(testo: string): string | null {
  const t = testo.trim().split(/[\sT]/)[0] ?? "";
  let anno: number;
  let mese: number;
  let giorno: number;
  const iso = DATA_ISO.exec(t) ?? DATA_COMPATTA.exec(t);
  const italiana = iso ? null : DATA_ITALIANA.exec(t);
  if (iso) {
    anno = Number(iso[1]);
    mese = Number(iso[2]);
    giorno = Number(iso[3]);
  } else if (italiana) {
    const a = italiana[3] ?? "";
    giorno = Number(italiana[1]);
    mese = Number(italiana[2]);
    anno = a.length === 2 ? 2000 + Number(a) : Number(a);
  } else {
    return null;
  }
  if (anno < 1990 || anno > 2100) return null;
  const data = `${anno}-${String(mese).padStart(2, "0")}-${String(giorno).padStart(2, "0")}`;
  return eDataIso(data) ? data : null;
}

/** Gruppi di migliaia corretti: «1», «12», «1.234», «12.345.678». */
function migliaiaValide(testo: string, separatore: string): boolean {
  const parti = testo.split(separatore);
  return /^\d{1,3}$/.test(parti[0] ?? "") && parti.slice(1).every((p) => /^\d{3}$/.test(p));
}

/**
 * Un importo della banca in euro, con il segno, o null se non si legge. All'italiana
 * («-1.234,56», «1.234,56-», «(1.234,56)», «€ 1.234,56») o all'inglese («-1,234.56», «1234.56»).
 * Con una sola virgola, la virgola è dei decimali; con un solo punto seguito da tre cifre, il punto
 * è delle migliaia (come «185.000»). Più di due decimali non è un importo: meglio scartare la riga
 * che salvare un numero sbagliato.
 */
export function leggiImportoBanca(testo: string): number | null {
  let t = testo.replace(/[\s  ']/g, "").replace(/€|eur(?:o)?/gi, "");
  if (!t) return null;
  let negativo = false;
  if (t.startsWith("(") && t.endsWith(")")) {
    negativo = true;
    t = t.slice(1, -1);
  }
  t = t.replace(/[−–]/g, "-");
  if (t.startsWith("-")) {
    negativo = true;
    t = t.slice(1);
  } else if (t.startsWith("+")) {
    t = t.slice(1);
  } else if (t.endsWith("-")) {
    negativo = true;
    t = t.slice(0, -1);
  } else if (t.endsWith("+")) {
    t = t.slice(0, -1);
  }
  if (!/^[\d.,]+$/.test(t) || !/\d/.test(t)) return null;
  const virgole = t.split(",").length - 1;
  const punti = t.split(".").length - 1;
  let intero: string;
  let decimali = "";
  if (virgole > 0 && punti > 0) {
    const ultimo = Math.max(t.lastIndexOf(","), t.lastIndexOf("."));
    const decimale = t.charAt(ultimo);
    const migliaia = decimale === "," ? "." : ",";
    intero = t.slice(0, ultimo);
    decimali = t.slice(ultimo + 1);
    if (intero.includes(decimale) || !migliaiaValide(intero, migliaia)) return null;
    intero = intero.split(migliaia).join("");
  } else if (virgole === 1) {
    [intero = "", decimali = ""] = t.split(",");
  } else if (virgole > 1) {
    if (!migliaiaValide(t, ",")) return null;
    intero = t.split(",").join("");
  } else if (punti === 1 && !/\.\d{3}$/.test(t)) {
    [intero = "", decimali = ""] = t.split(".");
  } else if (punti > 0) {
    if (!migliaiaValide(t, ".")) return null;
    intero = t.split(".").join("");
  } else {
    intero = t;
  }
  if (intero === "") intero = "0";
  if (!/^\d+$/.test(intero) || !/^\d{0,2}$/.test(decimali)) return null;
  const centesimi = Number(intero) * 100 + Number(decimali.padEnd(2, "0"));
  if (!Number.isSafeInteger(centesimi) || centesimi >= 100_000_000_000_000) return null;
  if (centesimi === 0) return 0;
  return daCentesimi(negativo ? -centesimi : centesimi);
}

// ---------------------------------------------------------------------------------------------
// Intestazioni e mappatura delle colonne

function normalizzaNome(nome: string): string {
  return nome
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

function mappaturaVuota(): Mappatura {
  return { data: null, valuta: null, descrizione: null, dettagli: null, importo: null, dare: null, avere: null, saldo: null };
}

const DESCRIZIONE_PRINCIPALE = /^(descrizione|description|descrizione operazione|descrizione movimento|operazione|causale|dettaglio)$/;
const DESCRIZIONE_ALTRA =
  /descrizion|description|causale|dettagl|riferiment|reference|beneficiar|ordinante|payee|controparte|contropartita|\bnote\b|memo|motivo|esercente/;

/**
 * La mappatura dai nomi delle colonne, con le parole delle banche italiane (data contabile, data
 * valuta, accrediti, addebiti, entrate, uscite, dare, avere…) e qualcuna inglese.
 */
function mappaturaDaNomi(colonne: readonly string[]): Mappatura {
  const m = mappaturaVuota();
  const principali: number[] = [];
  const altre: number[] = [];
  colonne.forEach((nome, i) => {
    const n = normalizzaNome(nome);
    if (!n) return;
    const metti = (campo: CampoMappatura) => {
      if (m[campo] === null) m[campo] = i;
    };
    if (/\bvaluta\b|\bvalue date\b/.test(n)) metti("valuta");
    else if (/\bdata\b|\bdate\b|\bgiorno\b/.test(n)) metti("data");
    else if (/\bsaldo\b|\bbalance\b/.test(n)) metti("saldo");
    else if (/\bdare\b|\baddebit|\buscit|\bdebit/.test(n)) metti("dare");
    else if (/\bavere\b|\baccredit|\bentrat|\bcredit/.test(n)) metti("avere");
    else if (/\bimport|\bamount\b|\bmovimento\b|\bammontare\b/.test(n)) metti("importo");
    else if (DESCRIZIONE_PRINCIPALE.test(n)) principali.push(i);
    else if (DESCRIZIONE_ALTRA.test(n)) altre.push(i);
  });
  const descrittive = [...principali, ...altre];
  m.descrizione = descrittive[0] ?? null;
  m.dettagli = descrittive[1] ?? null;
  return m;
}

/** Un importo scritto come lo scrive una banca: con due decimali in fondo. */
const SEMBRA_IMPORTO = /\d[.,]\d{2}\)?-?$/;

/**
 * La mappatura proposta: dai nomi delle colonne e, per quello che i nomi non dicono, dal contenuto
 * delle prime righe (la colonna con le date, quella con gli importi, il testo più lungo).
 */
export function proponiMappatura(colonne: readonly string[], campione: readonly (readonly string[])[]): Mappatura {
  const m = mappaturaDaNomi(colonne);
  const larghezza = Math.max(colonne.length, ...campione.map((r) => r.length));
  const usata = (i: number) => Object.values(m).includes(i);
  const valoriDi = (i: number) => campione.map((r) => (r[i] ?? "").trim()).filter((t) => t !== "");
  const quasiTutti = (i: number, prova: (t: string) => boolean) => {
    const valori = valoriDi(i);
    return valori.length > 0 && valori.filter(prova).length >= valori.length * 0.8;
  };
  if (m.data === null) {
    for (let i = 0; i < larghezza; i++) {
      if (!usata(i) && quasiTutti(i, (t) => leggiDataBanca(t) !== null)) {
        m.data = i;
        break;
      }
    }
  }
  if (m.importo === null && m.dare === null && m.avere === null) {
    for (let i = 0; i < larghezza; i++) {
      if (!usata(i) && quasiTutti(i, (t) => SEMBRA_IMPORTO.test(t) && leggiImportoBanca(t) !== null)) {
        m.importo = i;
        break;
      }
    }
  }
  if (m.descrizione === null) {
    let migliore: number | null = null;
    let lunghezza = 3;
    for (let i = 0; i < larghezza; i++) {
      if (usata(i)) continue;
      const testi = valoriDi(i).filter((t) => leggiDataBanca(t) === null && leggiImportoBanca(t) === null);
      const media = testi.length > 0 ? testi.reduce((somma, t) => somma + t.length, 0) / testi.length : 0;
      if (media > lunghezza) {
        migliore = i;
        lunghezza = media;
      }
    }
    m.descrizione = migliore;
  }
  return m;
}

/**
 * La riga delle intestazioni: la prima (tra le prime 40) dove i nomi dicono dov'è la data e
 * dov'è l'importo. Molte banche mettono sopra il titolare, il conto e il periodo. Se nessuna
 * riga ha nomi riconoscibili: quella prima della prima riga con una data e un importo, oppure -1
 * se il file comincia subito con i dati.
 */
export function trovaIntestazione(righe: readonly RigaCsv[]): number {
  const limite = Math.min(righe.length, 40);
  for (let i = 0; i < limite; i++) {
    const m = mappaturaDaNomi(righe[i]?.campi ?? []);
    if (m.data !== null && (m.importo !== null || m.dare !== null || m.avere !== null)) return i;
  }
  for (let i = 0; i < limite; i++) {
    const campi = righe[i]?.campi ?? [];
    const conData = campi.some((c) => leggiDataBanca(c) !== null);
    const conImporto = campi.some((c) => SEMBRA_IMPORTO.test(c) && leggiImportoBanca(c) !== null);
    if (conData && conImporto) return i - 1;
  }
  return 0;
}

// ---------------------------------------------------------------------------------------------
// Il file interpretato

export interface RigaEstrattoLetta {
  /** La riga nel file, da 1. */
  numero: number;
  data: string;
  valuta: string | null;
  descrizione: string;
  /** Con il segno della banca: positivo entra, negativo esce. */
  importo: number;
  saldo: number | null;
  impronta: string;
}

export interface EstrattoLetto {
  separatore: string;
  /** La riga delle intestazioni (da 0), -1 se il file comincia con i dati. */
  intestazione: number;
  righeIniziali: { indice: number; testo: string }[];
  colonne: string[];
  mappatura: Mappatura;
  /** Che cosa manca nella mappatura, per campo del modulo: finché c'è, non si legge nessuna riga. */
  errori: Record<string, string>;
  righe: RigaEstrattoLetta[];
  /** Le prime righe scartate, con il motivo. */
  scartate: { numero: number; motivo: string }[];
  totaleScartate: number;
  dal: string | null;
  al: string | null;
  /** Il saldo dopo l'ultima riga, se il file ha la colonna del saldo. */
  saldoFinale: number | null;
  entrate: number;
  uscite: number;
}

export interface OpzioniEstratto {
  separatore?: string | undefined;
  intestazione?: number | undefined;
  /** La mappatura scelta a mano; senza, si propone. */
  mappatura?: Partial<Mappatura> | undefined;
}

function corto(testo: string): string {
  return testo.length > 40 ? `${testo.slice(0, 39)}…` : testo;
}

/** Spazi e caratteri di controllo ridotti a uno spazio: le banche ne mettono in abbondanza. */
function pulisciTesto(testo: string): string {
  return testo.replace(/[\s\p{Cc}]+/gu, " ").trim();
}

export function normalizzaDescrizione(testo: string): string {
  return pulisciTesto(testo).toLowerCase();
}

/** Descrizione e dettagli in un testo solo (500 caratteri al massimo, come nel database). */
function descrizioneDa(descrizione: string, dettagli: string): string {
  const a = pulisciTesto(descrizione);
  const b = pulisciTesto(dettagli);
  let testo: string;
  if (!b || a.toLowerCase().includes(b.toLowerCase())) testo = a;
  else if (!a || b.toLowerCase().includes(a.toLowerCase())) testo = b;
  else testo = `${a} · ${b}`;
  if (!testo) testo = "Senza descrizione";
  return testo.length > 500 ? `${testo.slice(0, 499)}…` : testo;
}

/**
 * L'impronta di una riga: data, importo, descrizione e quante righe uguali la precedono nello
 * stesso file. Lo stesso movimento esportato due volte (estratti che si sovrappongono) ha la
 * stessa impronta e si riconosce come doppione; due pagamenti uguali nello stesso giorno restano
 * due righe. Contare le righe uguali, e non la posizione nel giorno, regge anche gli estratti dal
 * più recente e quelli che tagliano una giornata a metà.
 */
export function improntaRiga(data: string, importo: number, descrizione: string, occorrenza: number): string {
  return createHash("sha256").update(`${data}|${importo.toFixed(2)}|${normalizzaDescrizione(descrizione)}|${occorrenza}`).digest("hex");
}

function pulisciMappatura(scelta: Partial<Mappatura>, colonne: number): Mappatura {
  const m = mappaturaVuota();
  for (const campo of CAMPI_MAPPATURA) {
    const i = scelta[campo];
    m[campo] = typeof i === "number" && Number.isInteger(i) && i >= 0 && i < colonne ? i : null;
  }
  return m;
}

type Importo = { ok: true; valore: number } | { ok: false; motivo: string };

function importoDellaRiga(cella: (campo: CampoMappatura) => string, m: Mappatura): Importo {
  if (m.importo !== null) {
    const testo = cella("importo");
    if (!testo) return { ok: false, motivo: "Senza importo." };
    const valore = leggiImportoBanca(testo);
    return valore === null ? { ok: false, motivo: `Importo non leggibile: «${corto(testo)}».` } : { ok: true, valore };
  }
  if (!cella("dare") && !cella("avere")) return { ok: false, motivo: "Senza importo: dare e avere sono vuoti." };
  let centesimi = 0;
  for (const [campo, segno] of [
    ["dare", -1],
    ["avere", 1],
  ] as const) {
    const testo = cella(campo);
    if (!testo) continue;
    const valore = leggiImportoBanca(testo);
    if (valore === null) return { ok: false, motivo: `${NOMI_MAPPATURA[campo]} non leggibile: «${corto(testo)}».` };
    // Dare e avere a volte hanno già il segno, a volte no: conta solo la colonna.
    centesimi += segno * Math.abs(inCentesimi(valore));
  }
  return { ok: true, valore: daCentesimi(centesimi) };
}

/**
 * Legge l'estratto: separatore, riga delle intestazioni, mappatura (proposta o scelta), poi riga
 * per riga data, importo con il segno, descrizione, saldo e impronta. Le righe che non si leggono
 * sono scartate con il motivo; non si inventa niente. Funzione pura: non salva e non chiede niente.
 */
export function interpretaEstratto(testo: string, opzioni: OpzioniEstratto = {}): EstrattoLetto {
  const separatore =
    opzioni.separatore && (SEPARATORI_CSV as readonly string[]).includes(opzioni.separatore) ? opzioni.separatore : indovinaSeparatore(testo);
  const tutte = leggiCsv(testo, separatore);
  const intestazione =
    opzioni.intestazione !== undefined && Number.isInteger(opzioni.intestazione) && opzioni.intestazione >= -1 && opzioni.intestazione < tutte.length
      ? opzioni.intestazione
      : trovaIntestazione(tutte);
  const dati = tutte.slice(intestazione + 1);
  const nomi = intestazione >= 0 ? (tutte[intestazione]?.campi ?? []) : [];
  const larghezza = Math.max(nomi.length, ...dati.slice(0, 50).map((r) => r.campi.length));
  const colonne = Array.from({ length: larghezza }, (_, i) => nomi[i] || `Colonna ${i + 1}`);
  const mappatura = opzioni.mappatura
    ? pulisciMappatura(opzioni.mappatura, larghezza)
    : proponiMappatura(
        nomi,
        dati.slice(0, 50).map((r) => r.campi),
      );
  const righeIniziali = tutte.slice(0, 15).map((r, indice) => ({ indice, testo: corto(r.campi.filter(Boolean).join(" · ")) }));

  const errori: Record<string, string> = {};
  if (mappatura.data === null) errori[CAMPI_COLONNA.data] = "Scegli la colonna della data.";
  if (mappatura.importo === null && mappatura.dare === null && mappatura.avere === null) {
    errori[CAMPI_COLONNA.importo] = "Scegli la colonna dell'importo, oppure quelle di dare e avere.";
  }
  if (mappatura.importo !== null && (mappatura.dare !== null || mappatura.avere !== null)) {
    errori[CAMPI_COLONNA[mappatura.dare !== null ? "dare" : "avere"]] = "Con la colonna dell'importo, dare e avere non servono: lasciali su «Non c'è».";
  }
  if (mappatura.descrizione === null) errori[CAMPI_COLONNA.descrizione] = "Scegli la colonna della descrizione.";
  const usate = new Map<number, CampoMappatura>();
  for (const campo of CAMPI_MAPPATURA) {
    const i = mappatura[campo];
    if (i === null) continue;
    const altro = usate.get(i);
    if (altro) errori[CAMPI_COLONNA[campo]] ??= `Questa colonna è già usata per «${NOMI_MAPPATURA[altro]}».`;
    else usate.set(i, campo);
  }
  if (dati.length > RIGHE_MASSIME_ESTRATTO) {
    errori.file = `Il file ha ${dati.length.toLocaleString("it-IT")} righe, il massimo è ${RIGHE_MASSIME_ESTRATTO.toLocaleString("it-IT")}: esporta un periodo più corto.`;
  }
  const letto: EstrattoLetto = {
    separatore,
    intestazione,
    righeIniziali,
    colonne,
    mappatura,
    errori,
    righe: [],
    scartate: [],
    totaleScartate: 0,
    dal: null,
    al: null,
    saldoFinale: null,
    entrate: 0,
    uscite: 0,
  };
  if (Object.keys(errori).length > 0) return letto;

  const scarta = (numero: number, motivo: string) => {
    letto.totaleScartate++;
    if (letto.scartate.length < 50) letto.scartate.push({ numero, motivo });
  };
  const occorrenze = new Map<string, number>();
  // La prima e l'ultima data leggibile nel file, anche di righe scartate: dicono se va dal più vecchio.
  let primaData: string | null = null;
  let ultimaData: string | null = null;
  for (const riga of dati) {
    const cella = (campo: CampoMappatura) => {
      const i = mappatura[campo];
      return i === null ? "" : (riga.campi[i] ?? "").trim();
    };
    const testoData = cella("data");
    const data = leggiDataBanca(testoData);
    if (data) {
      primaData ??= data;
      ultimaData = data;
    }
    if (!data) {
      scarta(riga.numero, testoData ? `Data non leggibile: «${corto(testoData)}».` : "Senza data: non è un movimento (titolo, totale o saldo).");
      continue;
    }
    const importo = importoDellaRiga(cella, mappatura);
    if (!importo.ok) {
      scarta(riga.numero, importo.motivo);
      continue;
    }
    if (importo.valore === 0) {
      scarta(riga.numero, "Importo zero: la banca non ha mosso soldi.");
      continue;
    }
    const descrizione = descrizioneDa(cella("descrizione"), cella("dettagli"));
    const testoSaldo = cella("saldo");
    const chiave = `${data}|${inCentesimi(importo.valore)}|${normalizzaDescrizione(descrizione)}`;
    const occorrenza = (occorrenze.get(chiave) ?? 0) + 1;
    occorrenze.set(chiave, occorrenza);
    letto.righe.push({
      numero: riga.numero,
      data,
      valuta: mappatura.valuta === null ? null : leggiDataBanca(cella("valuta")),
      descrizione,
      importo: importo.valore,
      saldo: testoSaldo ? leggiImportoBanca(testoSaldo) : null,
      impronta: improntaRiga(data, importo.valore, descrizione, occorrenza),
    });
  }

  let entrate = 0;
  let uscite = 0;
  for (const r of letto.righe) {
    if (r.importo > 0) entrate += inCentesimi(r.importo);
    else uscite -= inCentesimi(r.importo);
    if (letto.dal === null || r.data < letto.dal) letto.dal = r.data;
    if (letto.al === null || r.data > letto.al) letto.al = r.data;
  }
  letto.entrate = daCentesimi(entrate);
  letto.uscite = daCentesimi(uscite);
  // Il saldo finale è quello dell'ultima riga del giorno più recente: in fondo al file se l'estratto
  // va dal più vecchio, in cima se va dal più recente. Il verso lo dicono i saldi stessi (il saldo
  // di una riga è quello della riga prima più il suo importo), e se non bastano le date.
  let avanti = 0;
  let indietro = 0;
  letto.righe.forEach((b, i) => {
    const a = letto.righe[i - 1];
    if (!a || a.saldo === null || b.saldo === null) return;
    if (inCentesimi(b.saldo) - inCentesimi(a.saldo) === inCentesimi(b.importo)) avanti++;
    if (inCentesimi(a.saldo) - inCentesimi(b.saldo) === inCentesimi(a.importo)) indietro++;
  });
  const crescente = avanti !== indietro ? avanti > indietro : !primaData || !ultimaData || primaData <= ultimaData;
  let finale: RigaEstrattoLetta | null = null;
  for (const r of letto.righe) {
    if (r.saldo === null) continue;
    if (!finale || r.data > finale.data || (r.data === finale.data && crescente)) finale = r;
  }
  letto.saldoFinale = finale?.saldo ?? null;
  return letto;
}

// ---------------------------------------------------------------------------------------------
// Abbinamento: funzioni pure

function giorniFra(a: string, b: string): number {
  return Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86_400_000);
}

export interface RigaPerAbbinare {
  id: string;
  data: string;
  /** Con il segno della banca. */
  importo: number;
}

export interface MovimentoPerAbbinare {
  id: string;
  data: string;
  /** L'effetto in banca calcolato dal motore: 0 o null non si abbina mai. */
  effetto: number | null;
}

/**
 * Le proposte di abbinamento: stesso importo al centesimo (con il verso: un'entrata con un
 * movimento che porta soldi in banca, un'uscita con uno che li toglie) e data entro `giorni`.
 * Prima le coppie più vicine di data; ogni riga e ogni movimento al massimo una volta.
 */
export function proponiAbbinamenti(
  righe: readonly RigaPerAbbinare[],
  movimenti: readonly MovimentoPerAbbinare[],
  giorni = GIORNI_ABBINAMENTO,
): Map<string, string> {
  const perImporto = new Map<number, MovimentoPerAbbinare[]>();
  for (const m of movimenti) {
    if (!m.effetto) continue;
    const chiave = inCentesimi(m.effetto);
    const elenco = perImporto.get(chiave);
    if (elenco) elenco.push(m);
    else perImporto.set(chiave, [m]);
  }
  const coppie: { riga: RigaPerAbbinare; movimento: MovimentoPerAbbinare; distanza: number }[] = [];
  for (const riga of righe) {
    for (const movimento of perImporto.get(inCentesimi(riga.importo)) ?? []) {
      const distanza = Math.abs(giorniFra(riga.data, movimento.data));
      if (distanza <= giorni) coppie.push({ riga, movimento, distanza });
    }
  }
  coppie.sort(
    (a, b) =>
      a.distanza - b.distanza ||
      a.riga.data.localeCompare(b.riga.data) ||
      a.movimento.data.localeCompare(b.movimento.data) ||
      a.riga.id.localeCompare(b.riga.id) ||
      a.movimento.id.localeCompare(b.movimento.id),
  );
  const proposte = new Map<string, string>();
  const presi = new Set<string>();
  for (const { riga, movimento } of coppie) {
    if (proposte.has(riga.id) || presi.has(movimento.id)) continue;
    proposte.set(riga.id, movimento.id);
    presi.add(movimento.id);
  }
  return proposte;
}

/**
 * I movimenti tra cui scegliere a mano: stesso verso della riga, data entro `giorni`, prima quelli
 * con l'importo più vicino e poi la data più vicina. `effetto` dice quanto il movimento muove la
 * banca una volta pagato (un previsto si può abbinare: diventa pagato).
 */
export function candidatiPerRiga<T extends { id: string; data: string }>(
  riga: RigaPerAbbinare,
  movimenti: readonly T[],
  effetto: (movimento: T) => number | null,
  { giorni = GIORNI_CANDIDATI, quanti = 8 }: { giorni?: number; quanti?: number } = {},
): T[] {
  const centesimi = inCentesimi(riga.importo);
  return movimenti
    .map((movimento) => ({ movimento, effetto: effetto(movimento), distanza: Math.abs(giorniFra(riga.data, movimento.data)) }))
    .filter((c) => c.effetto !== null && c.effetto !== 0 && Math.sign(c.effetto) === Math.sign(riga.importo) && c.distanza <= giorni)
    .map((c) => ({ ...c, scarto: Math.abs(inCentesimi(c.effetto ?? 0) - centesimi) }))
    .sort((a, b) => a.scarto - b.scarto || a.distanza - b.distanza || a.movimento.data.localeCompare(b.movimento.data) || a.movimento.id.localeCompare(b.movimento.id))
    .slice(0, quanti)
    .map((c) => c.movimento);
}

/** Quanto un movimento muove la banca una volta pagato: per l'abbinamento un previsto conta come pagato. */
function effettoSePagato(m: Pick<RigaMovimento, "tipo" | "importo" | "fuori_banca">): number | null {
  return effettoBanca({ tipo: m.tipo, importo: m.importo, fuoriBanca: m.fuori_banca });
}

// ---------------------------------------------------------------------------------------------
// Estratti sul database

export type Estratto = {
  id: string;
  nome_file: string;
  banca: string | null;
  dal: string | null;
  al: string | null;
  righe: number;
  saldo_finale: number | null;
  importato_il: string;
  importato_da_nome: string | null;
  da_abbinare: number;
  abbinate: number;
  ignorate: number;
  entrate: number;
  uscite: number;
};

const SELEZIONE_ESTRATTI = sql`select e.id, e.nome_file, e.banca, e.dal::text as dal, e.al::text as al, e.righe,
    e.saldo_finale::float8 as saldo_finale, ${istanteIso("e.importato_il")} as importato_il, p.nome as importato_da_nome,
    count(r.id) filter (where r.stato = 'da_abbinare')::int as da_abbinare,
    count(r.id) filter (where r.stato = 'abbinata')::int as abbinate,
    count(r.id) filter (where r.stato = 'ignorata')::int as ignorate,
    coalesce(sum(r.importo) filter (where r.importo > 0), 0)::float8 as entrate,
    coalesce(sum(-r.importo) filter (where r.importo < 0), 0)::float8 as uscite
  from public.estratti_conto e
  left join public.righe_estratto r on r.estratto_id = e.id
  left join public.profili p on p.id = e.importato_da`;
const RAGGRUPPA_ESTRATTI = sql`group by e.id, p.nome`;

/** Gli estratti importati, dal più recente, con quante righe sono da abbinare. */
export async function elencoEstratti(
  utente: Utente,
  { pagina, perPagina }: { pagina: number; perPagina: number },
): Promise<{ estratti: Estratto[]; totale: number; daAbbinare: number; ultimo: Estratto | null }> {
  const quante = Math.min(Math.max(Math.trunc(perPagina), 1), 100);
  const da = (Math.max(Math.trunc(pagina), 1) - 1) * quante;
  return comeUtente(utente, async (tx) => {
    const conteggi = await tx.una<{ estratti: number; da_abbinare: number }>(sql`select
        (select count(*)::int from public.estratti_conto) as estratti,
        (select count(*)::int from public.righe_estratto where stato = 'da_abbinare') as da_abbinare`);
    const estratti = await tx.righe<Estratto>(sql`${SELEZIONE_ESTRATTI} ${RAGGRUPPA_ESTRATTI}
      order by coalesce(e.al, e.importato_il::date) desc, e.importato_il desc, e.id limit ${quante} offset ${da}`);
    const ultimo = await tx.una<Estratto>(sql`${SELEZIONE_ESTRATTI} where e.saldo_finale is not null and e.al is not null ${RAGGRUPPA_ESTRATTI}
      order by e.al desc, e.importato_il desc limit 1`);
    return { estratti, totale: conteggi?.estratti ?? 0, daAbbinare: conteggi?.da_abbinare ?? 0, ultimo };
  });
}

export type RigaEstratto = {
  id: string;
  estratto_id: string;
  data: string;
  data_valuta: string | null;
  descrizione: string;
  importo: number;
  stato: StatoRiga;
  note: string | null;
  movimento_id: string | null;
};

const COLONNE_RIGA = sql`r.id, r.estratto_id, r.data::text as data, r.data_valuta::text as data_valuta, r.descrizione,
  r.importo::float8 as importo, r.stato, r.note, r.movimento_id`;

export interface VoceEstratto {
  riga: RigaEstratto;
  /** Il movimento abbinato. */
  movimento: RigaMovimento | null;
  /** La proposta automatica, per le righe da abbinare. */
  proposta: RigaMovimento | null;
}

export interface SchedaEstratto {
  estratto: Estratto;
  voci: VoceEstratto[];
  /** Le righe con il filtro scelto (per la paginazione). */
  totale: number;
  /** Quante righe da abbinare hanno una proposta, in tutto l'estratto. */
  proposte: number;
  /** La riga per cui si sceglie il movimento a mano, con i candidati. */
  scelta: { riga: RigaEstratto; candidati: RigaMovimento[] } | null;
}

/** Le proposte di un estratto: le sue righe da abbinare contro i movimenti in banca non ancora abbinati. */
async function proposteEstratto(tx: Transazione, estratto: string): Promise<Map<string, string>> {
  const righe = await tx.righe<{ id: string; data: string; importo: number }>(sql`select id, data::text as data, importo::float8 as importo
    from public.righe_estratto where estratto_id = ${estratto} and stato = 'da_abbinare'`);
  if (righe.length === 0) return new Map();
  const date = righe.map((r) => r.data).sort();
  const movimenti = await movimentiMotore(
    tx,
    sql`where m.data between (${date[0]}::date - ${GIORNI_ABBINAMENTO}::int) and (${date[date.length - 1]}::date + ${GIORNI_ABBINAMENTO}::int)
      and not m.previsto and m.effetto_banca <> 0
      and not exists (select 1 from public.righe_estratto x where x.movimento_id = m.id)`,
  );
  return proponiAbbinamenti(
    righe,
    movimenti.map((m) => ({ id: m.id, data: m.data, effetto: effettoInBanca(m) })),
  );
}

async function candidati(tx: Transazione, riga: RigaEstratto): Promise<RigaMovimento[]> {
  const movimenti = await leggiMovimenti(
    tx,
    sql`where m.data between (${riga.data}::date - ${GIORNI_CANDIDATI}::int) and (${riga.data}::date + ${GIORNI_CANDIDATI}::int)
      and not exists (select 1 from public.righe_estratto x where x.movimento_id = m.id)
      order by m.data, m.id`,
  );
  return candidatiPerRiga(riga, movimenti, effettoSePagato);
}

/**
 * Un estratto con una pagina delle sue righe (filtro per stato), i movimenti abbinati, le
 * proposte e, se si sta scegliendo a mano, i candidati della riga scelta.
 */
export async function schedaEstratto(
  utente: Utente,
  id: string,
  { stato, pagina, perPagina, riga }: { stato?: StatoRiga | undefined; pagina: number; perPagina: number; riga?: string | undefined },
): Promise<SchedaEstratto | null> {
  const quante = Math.min(Math.max(Math.trunc(perPagina), 1), 200);
  const da = (Math.max(Math.trunc(pagina), 1) - 1) * quante;
  return comeUtente(utente, async (tx) => {
    const estratto = await tx.una<Estratto>(sql`${SELEZIONE_ESTRATTI} where e.id = ${id} ${RAGGRUPPA_ESTRATTI}`);
    if (!estratto) return null;
    const filtro = stato ? sql`and r.stato = ${stato}` : sql.vuoto;
    const conteggio = await tx.una<{ n: number }>(sql`select count(*)::int as n from public.righe_estratto r where r.estratto_id = ${id} ${filtro}`);
    const righe = await tx.righe<RigaEstratto>(sql`select ${COLONNE_RIGA} from public.righe_estratto r where r.estratto_id = ${id} ${filtro}
      order by r.data, r.importo, r.id limit ${quante} offset ${da}`);
    const proposte = await proposteEstratto(tx, id);
    const ids = new Set<string>();
    for (const r of righe) {
      if (r.movimento_id) ids.add(r.movimento_id);
      const proposta = r.stato === "da_abbinare" ? proposte.get(r.id) : undefined;
      if (proposta) ids.add(proposta);
    }
    const movimenti = ids.size > 0 ? await leggiMovimenti(tx, sql`where m.id = any(${[...ids]}::uuid[])`) : [];
    const perId = new Map(movimenti.map((m) => [m.id, m]));
    const voci = righe.map((r) => ({
      riga: r,
      movimento: r.movimento_id ? (perId.get(r.movimento_id) ?? null) : null,
      proposta: r.stato === "da_abbinare" ? (perId.get(proposte.get(r.id) ?? "") ?? null) : null,
    }));
    let scelta: SchedaEstratto["scelta"] = null;
    if (riga) {
      const r = await tx.una<RigaEstratto>(sql`select ${COLONNE_RIGA} from public.righe_estratto r where r.id = ${riga} and r.estratto_id = ${id}`);
      if (r && r.stato !== "abbinata") scelta = { riga: r, candidati: await candidati(tx, r) };
    }
    return { estratto, voci, totale: conteggio?.n ?? 0, proposte: proposte.size, scelta };
  });
}

/** Le impronte già nel database: nell'anteprima quelle righe sono doppioni e si saltano. */
export async function improntePresenti(utente: Utente, impronte: readonly string[]): Promise<Set<string>> {
  if (impronte.length === 0) return new Set();
  const righe = await comeUtente(utente, (tx) =>
    tx.righe<{ impronta: string }>(sql`select impronta from public.righe_estratto where impronta = any(${[...impronte]}::text[])`),
  );
  return new Set(righe.map((r) => r.impronta));
}

/**
 * Salva un estratto e le sue righe nuove. Le righe già importate (stessa impronta) si saltano;
 * se non ne resta nessuna non si salva niente.
 */
export async function importaEstratto(
  utente: Utente,
  d: { nomeFile: string; banca?: string | undefined; saldoFinale: number | null; dal: string | null; al: string | null; righe: readonly RigaEstrattoLetta[] },
): Promise<{ id: string; nuove: number; doppioni: number }> {
  if (d.righe.length === 0) throw new ErroreDati("regola", "Nel file non c'è nessuna riga da importare.");
  if (d.righe.length > RIGHE_MASSIME_ESTRATTO) throw new ErroreDati("regola", "Troppe righe: esporta un periodo più corto.");
  const righe = d.righe.map((r) => ({ data: r.data, valuta: r.valuta, descrizione: r.descrizione, importo: r.importo, impronta: r.impronta }));
  return comeUtente(utente, async (tx) => {
    const estratto = await tx.una<{ id: string }>(sql`insert into public.estratti_conto (nome_file, banca, dal, al, saldo_finale)
      values (${d.nomeFile.slice(0, 200)}, ${d.banca ?? null}, ${d.dal}::date, ${d.al}::date, ${d.saldoFinale})
      returning id`);
    if (!estratto) throw new ErroreDati("permesso");
    // Un parametro solo (JSON) per tutte le righe: niente limite al numero di parametri.
    const inserite = await tx.righe<{ id: string }>(sql`insert into public.righe_estratto (estratto_id, data, data_valuta, descrizione, importo, impronta)
      select ${estratto.id}::uuid, r.data, r.valuta, r.descrizione, r.importo, r.impronta
      from jsonb_to_recordset(${JSON.stringify(righe)}::jsonb) as r(data date, valuta date, descrizione text, importo numeric, impronta text)
      on conflict (impronta) do nothing
      returning id`);
    if (inserite.length === 0) throw new ErroreDati("regola", "Tutte le righe di questo file sono già state importate: non c'è niente di nuovo.");
    await tx.esegui(sql`update public.estratti_conto set righe = ${inserite.length} where id = ${estratto.id}`);
    return { id: estratto.id, nuove: inserite.length, doppioni: righe.length - inserite.length };
  });
}

/** Una riga dell'estratto, per preparare «Crea movimento». */
export async function rigaEstratto(utente: Utente, id: string): Promise<(RigaEstratto & { nome_file: string }) | null> {
  return comeUtente(utente, (tx) =>
    tx.una<RigaEstratto & { nome_file: string }>(sql`select ${COLONNE_RIGA}, e.nome_file
      from public.righe_estratto r join public.estratti_conto e on e.id = r.estratto_id where r.id = ${id}`),
  );
}

export interface EsitoAbbinamento {
  estratto: string;
  descrizione: string;
  /** Importi diversi o previsto diventato pagato: da dire a chi ha abbinato. */
  avviso: string | null;
}

/** La riga da abbinare, letta nella transazione: deve esserci e non essere già abbinata. */
async function rigaDaAbbinare(tx: Transazione, rigaId: string): Promise<RigaEstratto> {
  const riga = await tx.una<RigaEstratto>(sql`select ${COLONNE_RIGA} from public.righe_estratto r where r.id = ${rigaId}`);
  if (!riga) throw new ErroreDati("non_trovato", "Riga dell'estratto non trovata.");
  if (riga.stato === "abbinata") throw new ErroreDati("regola", "Questa riga è già abbinata: togli prima l'abbinamento.");
  return riga;
}

/**
 * Abbina una riga a un movimento, dentro una transazione già aperta. Il movimento deve passare dalla
 * banca (non uno spostamento né una spesa di tasca) e andare nello stesso verso della riga. Un
 * movimento previsto diventa pagato, con la data della banca. Un importo diverso passa, con un avviso.
 */
async function abbina(tx: Transazione, riga: RigaEstratto, movimentoId: string): Promise<EsitoAbbinamento> {
  const [movimento] = await leggiMovimenti(tx, sql`where m.id = ${movimentoId}`);
  if (!movimento) throw new ErroreDati("non_trovato", "Movimento non trovato.");
  if (movimento.abbinato) throw new ErroreDati("regola", "Questo movimento è già abbinato a un'altra riga della banca.");
  const effetto = effettoSePagato(movimento);
  if (!effetto) {
    throw new ErroreDati("regola", "Questo movimento non passa dalla banca (uno spostamento o una spesa di tasca): non si abbina a una riga dell'estratto.");
  }
  if (Math.sign(effetto) !== Math.sign(riga.importo)) {
    throw new ErroreDati(
      "regola",
      riga.importo > 0
        ? "La riga è un'entrata: abbinala a un versamento o a un incasso."
        : "La riga è un'uscita: abbinala a una spesa o a una restituzione.",
    );
  }
  const avvisi: string[] = [];
  if (movimento.previsto) {
    await tx.esegui(sql`update public.movimenti set previsto = false, data = ${riga.data}::date where id = ${movimento.id}`);
    avvisi.push("Il movimento era previsto: ora è pagato, con la data della banca.");
  }
  const fatto = await tx.una<{ id: string }>(sql`update public.righe_estratto set movimento_id = ${movimento.id}, stato = 'abbinata'
    where id = ${riga.id} and stato <> 'abbinata' returning id`);
  if (!fatto) throw new ErroreDati("non_trovato", "Riga dell'estratto non trovata.");
  if (inCentesimi(effetto) !== inCentesimi(riga.importo)) {
    avvisi.push(
      `Importi diversi: la banca dice ${formatoEuro(riga.importo, { segno: true })}, il movimento ${formatoEuro(effetto, { segno: true })}. Se non è giusto, correggi il movimento: la quadratura mostrerà la differenza.`,
    );
  }
  return { estratto: riga.estratto_id, descrizione: movimento.descrizione, avviso: avvisi.length > 0 ? avvisi.join(" ") : null };
}

/** Abbina a mano una riga a un movimento: la proposta confermata o quello scelto (le regole sono in abbina). */
export async function abbinaRiga(utente: Utente, rigaId: string, movimentoId: string): Promise<EsitoAbbinamento> {
  return comeUtente(utente, async (tx) => abbina(tx, await rigaDaAbbinare(tx, rigaId), movimentoId));
}

/**
 * Gli errori di un movimento nuovo che nasce da una riga della banca, sul campo del modulo. Deve
 * poter stare con la riga: passa dal conto, è già pagato e va nello stesso verso. Sono le regole di
 * abbina, dette prima di scrivere invece che dopo.
 */
export function erroriPerRiga(d: Pick<DatiMovimento, "tipo" | "importo" | "fuoriBanca" | "previsto">, importoRiga: number): Record<string, string> {
  if (d.fuoriBanca) return { pagamento: "Viene da una riga della banca: è passata dal conto, non è di tasca." };
  if (d.previsto) return { pagamento: "Viene da una riga della banca: i soldi sono già passati dal conto." };
  const effetto = effettoSePagato({ tipo: d.tipo, importo: d.importo, fuori_banca: false });
  // Un tipo o un importo che il motore non conta: l'errore lo dà lui, sul suo campo.
  if (effetto === null) return {};
  if (effetto === 0) return { tipo: "Uno spostamento tra salvadanai non passa dalla banca: scegli il tipo della riga." };
  if (Math.sign(effetto) !== Math.sign(importoRiga)) {
    return {
      tipo:
        importoRiga > 0
          ? "La riga della banca è un'entrata: scegli un versamento o un incasso."
          : "La riga della banca è un'uscita: scegli una spesa o una restituzione.",
    };
  }
  return {};
}

export type EsitoMovimentoDaRiga = (Extract<EsitoMovimento, { ok: true }> & { estratto: string }) | Extract<EsitoMovimento, { ok: false }>;

/**
 * «Crea movimento» da una riga della banca: registra il movimento e lo abbina alla riga nella stessa
 * transazione, o niente. Così non restano movimenti orfani da cercare e cancellare a mano quando
 * l'abbinamento non riesce (la riga abbinata intanto da altri, il tipo nel verso opposto, di tasca).
 */
export async function creaMovimentoDaRiga(utente: Utente, rigaId: string, d: DatiMovimento): Promise<EsitoMovimentoDaRiga> {
  return comeUtente(utente, async (tx) => {
    const riga = await rigaDaAbbinare(tx, rigaId);
    const creato = await inserisciMovimento(tx, d, erroriPerRiga(d, riga.importo));
    if (!creato.ok) return creato;
    const abbinato = await abbina(tx, riga, creato.id);
    return { ...creato, avviso: abbinato.avviso, estratto: abbinato.estratto };
  });
}

/** Conferma tutte le proposte dell'estratto, ricalcolate adesso (non quelle della pagina vista prima). */
export async function confermaProposte(utente: Utente, estratto: string): Promise<number> {
  return comeUtente(utente, async (tx) => {
    const proposte = await proposteEstratto(tx, estratto);
    if (proposte.size === 0) return 0;
    const coppie = [...proposte].map(([riga, movimento]) => ({ riga, movimento }));
    const fatte = await tx.righe<{ id: string }>(sql`update public.righe_estratto r set movimento_id = p.movimento, stato = 'abbinata'
      from jsonb_to_recordset(${JSON.stringify(coppie)}::jsonb) as p(riga uuid, movimento uuid)
      where r.id = p.riga and r.estratto_id = ${estratto} and r.stato = 'da_abbinare'
      returning r.id`);
    return fatte.length;
  });
}

async function cambiaStatoRiga(utente: Utente, id: string, da: StatoRiga, aggiorna: Frammento, sbagliato: string): Promise<{ estratto: string }> {
  return comeUtente(utente, async (tx) => {
    const riga = await tx.una<{ estratto: string }>(sql`update public.righe_estratto set ${aggiorna}
      where id = ${id} and stato = ${da} returning estratto_id as estratto`);
    if (riga) return riga;
    const esiste = await tx.una<{ id: string }>(sql`select id from public.righe_estratto where id = ${id}`);
    throw esiste ? new ErroreDati("regola", sbagliato) : new ErroreDati("non_trovato", "Riga dell'estratto non trovata.");
  });
}

/** Una riga che non è un movimento della cassa (giroconto, commissione già contata…): si mette da parte, con il motivo. */
export function ignoraRiga(utente: Utente, id: string, note?: string): Promise<{ estratto: string }> {
  return cambiaStatoRiga(utente, id, "da_abbinare", sql`stato = 'ignorata', note = ${note ?? null}`, "Si ignora solo una riga da abbinare.");
}

export function ripristinaRiga(utente: Utente, id: string): Promise<{ estratto: string }> {
  return cambiaStatoRiga(utente, id, "ignorata", sql`stato = 'da_abbinare', note = null`, "La riga non è tra le ignorate.");
}

/** Toglie l'abbinamento: la riga torna da abbinare, il movimento resta com'è. */
export function togliAbbinamento(utente: Utente, id: string): Promise<{ estratto: string }> {
  return cambiaStatoRiga(utente, id, "abbinata", sql`stato = 'da_abbinare', movimento_id = null`, "La riga non è abbinata.");
}

/** Cancella un estratto e le sue righe. I movimenti restano: si toglie solo il legame con la banca. */
export async function eliminaEstratto(utente: Utente, id: string): Promise<{ nome: string }> {
  const riga = await comeUtente(utente, (tx) =>
    tx.una<{ nome: string }>(sql`delete from public.estratti_conto where id = ${id} returning nome_file as nome`),
  );
  if (!riga) throw new ErroreDati("non_trovato", "Estratto conto non trovato.");
  return riga;
}
