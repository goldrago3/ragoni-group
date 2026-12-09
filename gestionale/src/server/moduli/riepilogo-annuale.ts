// Il riepilogo annuale in PDF di una persona: per ogni sua operazione, una riga con quello che ha
// versato e ricevuto nell'anno (capitale, interessi, utile) e il capitale ancora investito a fine
// anno; sotto, il totale delle sue posizioni. Le cifre vengono dai flussi registrati.
//
// - Lo legge con i permessi di chi chiede (vistaDiGruppo → comeUtente): un investitore ottiene
//   solo il suo, anche se chiede l'id di un altro; le bozze non ci sono.
// - È sempre una bozza da validare col commercialista (specifica dell'area, §1.7): documento
//   informativo, non una certificazione fiscale. Gli importi sono lordi; le imposte non si
//   calcolano, perché interessi da prestito e utili hanno trattamenti diversi che decide il
//   commercialista (§8).
// - pdf-lib con i caratteri standard (Helvetica): il testo si ripulisce dai caratteri che quei
//   caratteri non sanno scrivere (il meno tipografico, gli spazi stretti, lettere rare).
import "server-only";
import { PDFDocument, StandardFonts, rgb, type PDFFont, type PDFPage } from "pdf-lib";
import { formatoData, formatoEuro, type Lingua } from "@/lib/formato";
import { normalizza } from "@/lib/ricerca";
import { comeUtente, type Utente } from "../contesto";
import { sql } from "../db";
import { eUuid, vistaDiGruppo, type Flusso, type Formula, type TipoFlusso } from "./investitori";

// ─── Dati ───────────────────────────────────────────────────────────────────────────────────────

export interface RigaRiepilogo {
  posizioneId: string;
  operazioneCodice: string;
  operazioneNome: string;
  formula: Formula;
  versato: number;
  capitaleRientrato: number;
  interessi: number;
  utile: number;
  compensoTrattenuto: number;
  /** Capitale ancora investito alla fine dell'anno (a oggi, per l'anno in corso). */
  capitaleInCorso: number;
}

export type TotaliRiepilogo = Omit<RigaRiepilogo, "posizioneId" | "operazioneCodice" | "operazioneNome" | "formula">;

export interface DatiRiepilogo {
  anno: number;
  contattoId: string;
  persona: string;
  /** La lingua del profilo della persona, se ne ha uno: di norma è quella del documento. */
  lingua: Lingua | null;
  righe: RigaRiepilogo[];
  /** La somma delle sue posizioni, una per una (non un fondo). */
  totali: TotaliRiepilogo;
  /** L'anno non è finito: il riepilogo è provvisorio. */
  provvisorio: boolean;
  /** Fino a che giorno contano i flussi: 31 dicembre, oppure oggi per l'anno in corso. */
  finoAl: string;
  generatoIl: string;
}

/** Anni che si possono chiedere: dal 2000 all'anno in corso. */
export function annoValido(anno: number, oggi: string): boolean {
  return Number.isInteger(anno) && anno >= 2000 && anno <= Number(oggi.slice(0, 4));
}

/** L'anno dall'indirizzo (?anno=AAAA); senza, l'ultimo anno chiuso, quello della dichiarazione. */
export function annoDa(testo: string | null | undefined, oggi: string): number | null {
  if (testo === null || testo === undefined || testo.trim() === "") return Number(oggi.slice(0, 4)) - 1;
  if (!/^\d{4}$/.test(testo.trim())) return null;
  const anno = Number(testo.trim());
  return annoValido(anno, oggi) ? anno : null;
}

function cent(valore: number): number {
  return Math.round(valore * 100);
}

/** Le cifre dell'anno di una posizione, dai suoi flussi registrati (data effettiva). */
export function cifreDellAnno(flussi: readonly Flusso[], inizio: string, fine: string): TotaliRiepilogo {
  const nellAnno = (tipo: TipoFlusso) =>
    flussi
      .filter((f) => f.tipo === tipo && f.dataEffettiva !== null && f.dataEffettiva >= inizio && f.dataEffettiva <= fine)
      .reduce((totale, f) => totale + cent(f.importoEffettivo ?? 0), 0);
  const finoA = (tipo: TipoFlusso) =>
    flussi
      .filter((f) => f.tipo === tipo && f.dataEffettiva !== null && f.dataEffettiva <= fine)
      .reduce((totale, f) => totale + cent(f.importoEffettivo ?? 0), 0);
  return {
    versato: nellAnno("versamento") / 100,
    capitaleRientrato: nellAnno("rimborso_capitale") / 100,
    interessi: nellAnno("interessi") / 100,
    utile: nellAnno("distribuzione_utile") / 100,
    compensoTrattenuto: nellAnno("compenso_gestione") / 100,
    capitaleInCorso: Math.max(0, finoA("versamento") - finoA("rimborso_capitale")) / 100,
  };
}

const CAMPI_TOTALI = ["versato", "capitaleRientrato", "interessi", "utile", "compensoTrattenuto", "capitaleInCorso"] as const;

/**
 * Le righe del riepilogo di una persona per un anno: una per ogni posizione firmata che nell'anno
 * ha avuto un movimento o aveva capitale investito. Null se chi chiede non vede la persona.
 */
export async function datiRiepilogoAnnuale(utente: Utente, contattoId: string, anno: number, oggi: string): Promise<DatiRiepilogo | null> {
  if (!eUuid(contattoId) || !annoValido(anno, oggi)) return null;
  const vista = await vistaDiGruppo(utente, contattoId);
  if (!vista) return null;
  const inizio = `${anno}-01-01`;
  const provvisorio = anno >= Number(oggi.slice(0, 4));
  const fine = provvisorio ? oggi : `${anno}-12-31`;

  const righe: RigaRiepilogo[] = [];
  for (const { posizione, flussi } of vista.firmate) {
    const cifre = cifreDellAnno(flussi, inizio, fine);
    const movimenti = CAMPI_TOTALI.filter((c) => c !== "capitaleInCorso").some((c) => cifre[c] !== 0);
    if (!movimenti && cifre.capitaleInCorso === 0) continue;
    righe.push({
      posizioneId: posizione.id,
      operazioneCodice: posizione.operazioneCodice,
      operazioneNome: posizione.operazioneNome,
      formula: posizione.formula,
      ...cifre,
    });
  }
  const totali = Object.fromEntries(
    CAMPI_TOTALI.map((campo) => [campo, righe.reduce((totale, riga) => totale + cent(riga[campo]), 0) / 100]),
  ) as TotaliRiepilogo;

  return { anno, contattoId, persona: vista.persona.nome, lingua: vista.persona.lingua, righe, totali, provvisorio, finoAl: fine, generatoIl: oggi };
}

/** Lo scaricamento finisce nel registro attività (chi ha scaricato il riepilogo di chi, e di che anno). */
export async function registraScaricamentoRiepilogo(utente: Utente, contattoId: string, anno: number): Promise<void> {
  await comeUtente(utente, (tx) =>
    tx.esegui(sql`select public.registra_evento('file_scaricato', ${JSON.stringify({ riepilogo_annuale: anno, contatto_id: contattoId })}::jsonb)`),
  );
}

// ─── Testi ──────────────────────────────────────────────────────────────────────────────────────

interface Testi {
  titolo: (anno: number) => string;
  provvisorio: string;
  bozza: string;
  intestatario: string;
  generato: string;
  introduzione: (anno: number, provvisorio: boolean, finoAl: string) => string;
  colonne: (finoAl: string, provvisorio: boolean) => [string, string, string, string, string, string, string, string];
  totale: string;
  vuoto: (anno: number) => string;
  note: (conCompenso: boolean) => string[];
  formule: Record<Formula, string>;
  pagina: (numero: number, di: number) => string;
  piede: (anno: number) => string;
}

const TESTI: Record<Lingua, Testi> = {
  it: {
    titolo: (anno) => `Riepilogo annuale ${anno}`,
    provvisorio: "provvisorio",
    bozza: "BOZZA - da validare col commercialista",
    intestatario: "Intestatario",
    generato: "Generato il",
    introduzione: (anno, provvisorio, finoAl) =>
      `Le tue operazioni, una per una: importi lordi registrati nel ${anno}${provvisorio ? ` fino al ${formatoData(finoAl)}` : ""}, prima delle imposte.`,
    colonne: (finoAl, provvisorio) => [
      "Operazione",
      "Formula",
      "Versato",
      "Capitale rientrato",
      "Interessi",
      "Utile",
      "Compenso trattenuto",
      provvisorio ? `Capitale in corso al ${formatoData(finoAl)}` : `Capitale in corso al ${formatoData(finoAl)}`,
    ],
    totale: "Totale delle tue posizioni",
    vuoto: (anno) => `Nessun movimento e nessun capitale investito nel ${anno}.`,
    note: (conCompenso) => [
      "Documento informativo, non è una certificazione fiscale.",
      "Stima da validare col commercialista: interessi da prestito e utili hanno trattamenti fiscali diversi, e le righe da portare in dichiarazione le decide il commercialista.",
      ...(conCompenso ? ["Il compenso di gestione è trattenuto dalla tua quota dell'utile: non è un incasso."] : []),
      "Le cifre vengono dai movimenti registrati da Ragoni Group. Per domande scrivi a info@ragonigroup.com.",
    ],
    formule: { prestito: "Prestito", quota_utile: "Quota dell'utile", conto_investitore: "Per tuo conto" },
    pagina: (numero, di) => `Pagina ${numero} di ${di}`,
    piede: (anno) => `Ragoni Group · Riepilogo annuale ${anno} · Bozza`,
  },
  en: {
    titolo: (anno) => `Annual summary ${anno}`,
    provvisorio: "provisional",
    bozza: "DRAFT - to be validated by the accountant",
    intestatario: "Holder",
    generato: "Generated on",
    introduzione: (anno, provvisorio, finoAl) =>
      `Your deals, one by one: gross amounts recorded in ${anno}${provvisorio ? ` up to ${formatoData(finoAl, { lingua: "en" })}` : ""}, before taxes.`,
    colonne: (finoAl) => [
      "Deal",
      "Formula",
      "Paid in",
      "Capital returned",
      "Interest",
      "Profit",
      "Management fee withheld",
      `Capital outstanding at ${formatoData(finoAl, { lingua: "en" })}`,
    ],
    totale: "Total of your positions",
    vuoto: (anno) => `No transactions and no capital invested in ${anno}.`,
    note: (conCompenso) => [
      "Information document, not a tax certificate.",
      "Estimate, to be validated by the accountant: loan interest and profits are taxed differently, and the accountant decides which lines go into the tax return.",
      ...(conCompenso ? ["The management fee is withheld from your share of the profit: it is not a payment to you."] : []),
      "Figures come from the transactions recorded by Ragoni Group. Questions? Write to info@ragonigroup.com.",
    ],
    formule: { prestito: "Loan", quota_utile: "Profit share", conto_investitore: "On your behalf" },
    pagina: (numero, di) => `Page ${numero} of ${di}`,
    piede: (anno) => `Ragoni Group · Annual summary ${anno} · Draft`,
  },
};

// ─── PDF ────────────────────────────────────────────────────────────────────────────────────────

// A4 orizzontale: otto colonne di cifre stanno larghe e leggibili.
const LARGHEZZA = 841.89;
const ALTEZZA = 595.28;
const MARGINE = 40;
const BASSO = 56;
const COLONNE = [205, 86, 78, 80, 70, 70, 80, 92] as const;
const NERO = rgb(0, 0, 0);
const GRIGIO = rgb(0.36, 0.36, 0.36);
const FILO = rgb(0.84, 0.84, 0.84);
const CARTA = rgb(0.953, 0.953, 0.945);

const SPAZI = /[\u00a0\u2007\u2009\u202f]/g;

/**
 * Il testo che Helvetica (WinAnsi) sa scrivere: il meno tipografico diventa il trattino, gli
 * spazi speciali spazi normali, le lettere rare perdono l'accento; quello che resta fuori diventa «?».
 */
export function testoPdf(testo: string, font: PDFFont): string {
  const ammessi = new Set(font.getCharacterSet());
  let esito = "";
  for (const carattere of testo.replace(/−/g, "-").replace(SPAZI, " ")) {
    const codice = carattere.codePointAt(0) ?? 63;
    if (ammessi.has(codice)) {
      esito += carattere;
      continue;
    }
    const semplice = carattere.normalize("NFD").replace(/[̀-ͯ]/g, "");
    esito += [...semplice].every((c) => ammessi.has(c.codePointAt(0) ?? 63)) && semplice ? semplice : "?";
  }
  return esito;
}

/** Va a capo sulle parole perché il testo stia nella larghezza data. */
function aCapo(testo: string, font: PDFFont, corpo: number, larghezza: number): string[] {
  const righe: string[] = [];
  let riga = "";
  for (const parola of testo.split(/\s+/).filter(Boolean)) {
    const prova = riga ? `${riga} ${parola}` : parola;
    if (font.widthOfTextAtSize(prova, corpo) <= larghezza || !riga) {
      riga = prova;
    } else {
      righe.push(riga);
      riga = parola;
    }
  }
  if (riga) righe.push(riga);
  return righe.length > 0 ? righe : [""];
}

interface Caratteri {
  normale: PDFFont;
  grassetto: PDFFont;
}

/**
 * Il PDF del riepilogo annuale: intestazione Ragoni Group, etichetta di bozza, una riga per
 * operazione, i totali dell'anno e le note. Restituisce i byte del file.
 */
export async function pdfRiepilogoAnnuale(dati: DatiRiepilogo, lingua: Lingua): Promise<Uint8Array> {
  const testi = TESTI[lingua];
  const pdf = await PDFDocument.create();
  const caratteri: Caratteri = {
    normale: await pdf.embedFont(StandardFonts.Helvetica),
    grassetto: await pdf.embedFont(StandardFonts.HelveticaBold),
  };
  const titolo = `${testi.titolo(dati.anno)}${dati.provvisorio ? ` (${testi.provvisorio})` : ""}`;
  pdf.setTitle(testoPdf(`Ragoni Group · ${titolo}`, caratteri.normale));
  pdf.setAuthor("Ragoni Group");
  pdf.setCreator("Gestionale Ragoni Group");
  pdf.setProducer("Gestionale Ragoni Group");
  pdf.setLanguage(lingua === "en" ? "en-GB" : "it-IT");

  const euro = (valore: number) => testoPdf(formatoEuro(valore, { lingua }), caratteri.normale);
  const scrivi = (pagina: PDFPage, testo: string, x: number, y: number, corpo: number, font: PDFFont, colore = NERO) =>
    pagina.drawText(testoPdf(testo, font), { x, y, size: corpo, font, color: colore });

  let pagina = pdf.addPage([LARGHEZZA, ALTEZZA]);
  let y = ALTEZZA - MARGINE;

  // Intestazione
  scrivi(pagina, "Ragoni Group", MARGINE, y - 20, 22, caratteri.grassetto);
  scrivi(pagina, titolo, MARGINE, y - 44, 14, caratteri.grassetto);
  // L'etichetta di bozza, in un riquadro a destra: si vede anche stampata in bianco e nero.
  const bozza = testoPdf(testi.bozza, caratteri.grassetto);
  const larghezzaBozza = caratteri.grassetto.widthOfTextAtSize(bozza, 10) + 16;
  pagina.drawRectangle({ x: LARGHEZZA - MARGINE - larghezzaBozza, y: y - 46, width: larghezzaBozza, height: 22, borderColor: NERO, borderWidth: 1.2 });
  pagina.drawText(bozza, { x: LARGHEZZA - MARGINE - larghezzaBozza + 8, y: y - 39, size: 10, font: caratteri.grassetto, color: NERO });
  y -= 70;
  scrivi(pagina, `${testi.intestatario}: ${dati.persona}`, MARGINE, y, 10, caratteri.normale);
  scrivi(pagina, `${testi.generato} ${formatoData(dati.generatoIl, { lingua })}`, LARGHEZZA - MARGINE - 160, y, 10, caratteri.normale, GRIGIO);
  y -= 18;
  for (const riga of aCapo(testoPdf(testi.introduzione(dati.anno, dati.provvisorio, dati.finoAl), caratteri.normale), caratteri.normale, 10, LARGHEZZA - 2 * MARGINE)) {
    pagina.drawText(riga, { x: MARGINE, y, size: 10, font: caratteri.normale, color: NERO });
    y -= 13;
  }
  y -= 8;

  // Tabella
  const intestazioni = testi.colonne(dati.finoAl, dati.provvisorio).map((t) => testoPdf(t, caratteri.grassetto));
  const xColonne = COLONNE.reduce<number[]>((xs, larghezza, i) => [...xs, (xs[i] ?? MARGINE) + larghezza], [MARGINE]);
  const disegnaTesta = () => {
    const righeTesta = intestazioni.map((t, i) => aCapo(t, caratteri.grassetto, 8, (COLONNE[i] ?? 60) - 8));
    const altezza = Math.max(...righeTesta.map((r) => r.length)) * 10 + 8;
    pagina.drawRectangle({ x: MARGINE, y: y - altezza, width: LARGHEZZA - 2 * MARGINE, height: altezza, color: CARTA });
    righeTesta.forEach((righe, i) => {
      righe.forEach((testo, n) => {
        const larghezza = caratteri.grassetto.widthOfTextAtSize(testo, 8);
        const x = i < 2 ? (xColonne[i] ?? MARGINE) + 4 : (xColonne[i + 1] ?? MARGINE) - 4 - larghezza;
        pagina.drawText(testo, { x, y: y - 11 - n * 10, size: 8, font: caratteri.grassetto, color: NERO });
      });
    });
    y -= altezza;
  };
  const nuovaPagina = () => {
    pagina = pdf.addPage([LARGHEZZA, ALTEZZA]);
    y = ALTEZZA - MARGINE;
    disegnaTesta();
  };
  disegnaTesta();

  const riga = (celle: { testo: string[]; grassetto?: boolean }[], totale = false) => {
    const altezza = Math.max(...celle.map((c) => c.testo.length)) * 11 + 8;
    if (y - altezza < BASSO + 20) nuovaPagina();
    if (totale) pagina.drawLine({ start: { x: MARGINE, y }, end: { x: LARGHEZZA - MARGINE, y }, thickness: 1.2, color: NERO });
    celle.forEach((cella, i) => {
      const font = cella.grassetto || totale ? caratteri.grassetto : caratteri.normale;
      cella.testo.forEach((testo, n) => {
        const larghezza = font.widthOfTextAtSize(testo, 9);
        const x = i < 2 ? (xColonne[i] ?? MARGINE) + 4 : (xColonne[i + 1] ?? MARGINE) - 4 - larghezza;
        pagina.drawText(testo, { x, y: y - 12 - n * 11, size: 9, font, color: n > 0 && i === 0 ? GRIGIO : NERO });
      });
    });
    y -= altezza;
    if (!totale) pagina.drawLine({ start: { x: MARGINE, y }, end: { x: LARGHEZZA - MARGINE, y }, thickness: 0.5, color: FILO });
  };

  if (dati.righe.length === 0) {
    y -= 14;
    scrivi(pagina, testi.vuoto(dati.anno), MARGINE + 4, y, 10, caratteri.normale);
    y -= 12;
  }
  for (const r of dati.righe) {
    const nome = aCapo(testoPdf(r.operazioneNome, caratteri.normale), caratteri.normale, 9, (COLONNE[0] ?? 200) - 8);
    riga([
      { testo: [testoPdf(r.operazioneCodice, caratteri.grassetto), ...nome], grassetto: false },
      { testo: aCapo(testoPdf(testi.formule[r.formula], caratteri.normale), caratteri.normale, 9, (COLONNE[1] ?? 80) - 8) },
      { testo: [euro(r.versato)] },
      { testo: [euro(r.capitaleRientrato)] },
      { testo: [euro(r.interessi)] },
      { testo: [euro(r.utile)] },
      { testo: [euro(r.compensoTrattenuto)] },
      { testo: [euro(r.capitaleInCorso)] },
    ]);
  }
  if (dati.righe.length > 0) {
    const t = dati.totali;
    riga(
      [
        { testo: aCapo(testoPdf(testi.totale, caratteri.grassetto), caratteri.grassetto, 9, (COLONNE[0] ?? 200) - 8) },
        { testo: [""] },
        { testo: [euro(t.versato)] },
        { testo: [euro(t.capitaleRientrato)] },
        { testo: [euro(t.interessi)] },
        { testo: [euro(t.utile)] },
        { testo: [euro(t.compensoTrattenuto)] },
        { testo: [euro(t.capitaleInCorso)] },
      ],
      true,
    );
  }

  // Note
  y -= 16;
  for (const nota of testi.note(dati.totali.compensoTrattenuto > 0)) {
    const righe = aCapo(testoPdf(nota, caratteri.normale), caratteri.normale, 9, LARGHEZZA - 2 * MARGINE);
    if (y - righe.length * 12 < BASSO) {
      pagina = pdf.addPage([LARGHEZZA, ALTEZZA]);
      y = ALTEZZA - MARGINE;
    }
    for (const testo of righe) {
      pagina.drawText(testo, { x: MARGINE, y, size: 9, font: caratteri.normale, color: GRIGIO });
      y -= 12;
    }
    y -= 4;
  }

  // Piede su ogni pagina, con il numero: si scrive alla fine, quando si sa quante sono.
  const pagine = pdf.getPages();
  pagine.forEach((p, i) => {
    p.drawLine({ start: { x: MARGINE, y: BASSO - 16 }, end: { x: LARGHEZZA - MARGINE, y: BASSO - 16 }, thickness: 0.5, color: FILO });
    p.drawText(testoPdf(testi.piede(dati.anno), caratteri.normale), { x: MARGINE, y: BASSO - 30, size: 8, font: caratteri.normale, color: GRIGIO });
    const numero = testoPdf(testi.pagina(i + 1, pagine.length), caratteri.normale);
    p.drawText(numero, {
      x: LARGHEZZA - MARGINE - caratteri.normale.widthOfTextAtSize(numero, 8),
      y: BASSO - 30,
      size: 8,
      font: caratteri.normale,
      color: GRIGIO,
    });
  });

  return pdf.save();
}

/** Il nome del file: solo lettere semplici, cifre e trattini. */
export function nomeFileRiepilogo(anno: number, nome: string): string {
  const pezzo =
    normalizza(nome)
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 60) || "persona";
  return `riepilogo-${anno}-${pezzo}.pdf`;
}

/** La risposta HTTP con il PDF: si scarica (attachment) e non resta in nessuna cache. */
export function rispostaPdf(byte: Uint8Array, nomeFile: string): Response {
  return new Response(new Blob([byte as BlobPart], { type: "application/pdf" }), {
    status: 200,
    headers: {
      "content-type": "application/pdf",
      "content-disposition": `attachment; filename="${nomeFile.replace(/[^a-z0-9.-]/gi, "-")}"`,
      "cache-control": "no-store",
      "x-content-type-options": "nosniff",
    },
  });
}

/** Una risposta di testo per gli errori delle due rotte del PDF. */
export function rispostaTesto(testo: string, stato: number): Response {
  return new Response(testo, {
    status: stato,
    headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "no-store" },
  });
}
