// Prove degli estratti conto (src/server/moduli/estratti.ts). Prima la lettura del CSV, che è fatta
// di funzioni pure: codifiche, separatori, virgolette, date e importi delle banche, intestazioni,
// mappatura, impronte e proposte di abbinamento. Poi il database di prova: le proposte sui dati di
// prova (aiuto.ts), l'importazione con i doppioni, l'abbinamento a mano con le sue regole, le righe
// ignorate, la cancellazione e chi può fare che cosa. Tutti i file sono inventati.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { PGlite } from "@electric-sql/pglite";
import { improntaLettura } from "@/app/(interno)/cassa/tipi";
import { creaMovimento, eliminaMovimento, panoramicaCassa, salvaMovimento, schedaMovimento, type DatiMovimento } from "@/server/moduli/cassa";
import {
  abbinaRiga,
  candidatiPerRiga,
  confermaProposte,
  creaMovimentoDaRiga,
  decodificaCsv,
  eliminaEstratto,
  elencoEstratti,
  erroriPerRiga,
  ignoraRiga,
  importaEstratto,
  improntaRiga,
  improntePresenti,
  indovinaSeparatore,
  interpretaEstratto,
  leggiCsv,
  leggiDataBanca,
  leggiImportoBanca,
  proponiAbbinamenti,
  ripristinaRiga,
  rigaEstratto,
  schedaEstratto,
  togliAbbinamento,
  trovaIntestazione,
} from "@/server/moduli/estratti";
import { CONTATTI, SALVADANAI, come } from "../aiuto";
import { chiudiModuli, preparaModuli, utenteDiProva } from "./aiuto-moduli";

const S = SALVADANAI;
const ESTRATTO = "80000000-0000-4000-8000-000000000001";

// ---------------------------------------------------------------------------------------------
// Lettura del file: funzioni pure

const BANCA_ITALIANA = [
  "Conto corrente;Esempio Srl",
  "Periodo;01/03/2026 - 31/03/2026",
  "",
  "Data contabile;Data valuta;Descrizione;Accrediti;Addebiti;Descrizione estesa;Saldo",
  "02/03/2026;02/03/2026;Bonifico a vostro favore;1.000,00;;Da Prova Finta Srl;11.000,00",
  '05/03/2026;04/03/2026;Pagamento POS;;"25,50";Esercente Esempio;10.974,50',
  "05/03/2026;05/03/2026;Pagamento POS;;25,50;Esercente Esempio;10.949,00",
  '10/03/2026;10/03/2026;"Addebito; utenze";;-120,00;Luce Finta;10.829,00',
  "Saldo finale al 31/03/2026;;;;;;10.829,00",
].join("\r\n");

describe("lettura del file", () => {
  it("codifiche: UTF-8 con il BOM, Windows-1252 dei file passati da Excel, UTF-16", () => {
    expect(decodificaCsv(Buffer.from("﻿Data;Importo", "utf8"))).toBe("Data;Importo");
    expect(decodificaCsv(Uint8Array.from([0x80, 0x20, 0x31, 0x30, 0x3b, 0xe0, 0x93, 0x94]))).toBe("€ 10;à“”");
    expect(decodificaCsv(Buffer.from("﻿Ciao;Prova", "utf16le"))).toBe("Ciao;Prova");
  });

  it("righe del CSV: virgolette, separatore e a capo dentro un campo, fine riga di Windows, righe vuote", () => {
    const righe = leggiCsv('a;"b;c";"d ""e"""\r\nf;"g\nh";i\n\n  ;  \nl;m;n', ";");
    expect(righe).toEqual([
      { numero: 1, campi: ["a", "b;c", 'd "e"'] },
      { numero: 2, campi: ["f", "g\nh", "i"] },
      { numero: 6, campi: ["l", "m", "n"] },
    ]);
  });

  it("il separatore: punto e virgola, virgola (anche con gli importi all'italiana tra virgolette), tabulazione", () => {
    expect(indovinaSeparatore(BANCA_ITALIANA)).toBe(";");
    expect(indovinaSeparatore('Data,Descrizione,Importo\n"02/03/2026","Bonifico","1.000,00"\n"03/03/2026","Spesa, prova","-5,00"')).toBe(",");
    expect(indovinaSeparatore("Data\tDescrizione\tImporto\n02/03/2026\tBonifico\t1000,00")).toBe("\t");
    expect(indovinaSeparatore("")).toBe(";");
  });

  it("date: gg/mm/aaaa, gg/mm/aa, con trattini o punti, aaaa-mm-gg, aaaammgg, con l'ora; solo giorni veri", () => {
    for (const testo of ["05/03/2026", "5/3/2026", "5/3/26", "05-03-2026", "05.03.2026", "2026-03-05", "2026/03/05", "20260305", "2026-03-05 10:22:01", "2026-03-05T10:22:01Z"]) {
      expect(leggiDataBanca(testo), testo).toBe("2026-03-05");
    }
    for (const testo of ["31/02/2026", "29/02/2025", "", "ieri", "05/03", "13/13/2026", "01/01/1850"]) expect(leggiDataBanca(testo), testo).toBeNull();
    expect(leggiDataBanca("29/02/2028")).toBe("2028-02-29");
  });

  it("importi: all'italiana con il segno davanti o dietro, tra parentesi, con l'euro; all'inglese", () => {
    const casi: [string, number | null][] = [
      ["1.234,56", 1234.56],
      ["-1.234,56", -1234.56],
      ["1.234,56-", -1234.56],
      ["(1.234,56)", -1234.56],
      ["€ 1.234,56", 1234.56],
      ["1.234,56 EUR", 1234.56],
      ["+100,00", 100],
      ["−" + "50,00", -50],
      ["1.234.567,89", 1234567.89],
      ["1,234.56", 1234.56],
      ["-1234.56", -1234.56],
      ["1'234.50", 1234.5],
      ["1.234", 1234],
      ["12.5", 12.5],
      ["12,5", 12.5],
      [",50", 0.5],
      ["0,00", 0],
      ["1,234", null],
      ["1.23.4", null],
      ["abc", null],
      ["", null],
      ["12,345,67", null],
    ];
    for (const [testo, atteso] of casi) expect(leggiImportoBanca(testo), testo).toBe(atteso);
    expect(Object.is(leggiImportoBanca("-0,00"), 0)).toBe(true);
  });

  it("un estratto italiano: intestazioni sotto il titolo, accrediti e addebiti, saldo, righe che non sono movimenti", () => {
    const letto = interpretaEstratto(BANCA_ITALIANA);
    expect(letto.separatore).toBe(";");
    expect(letto.intestazione).toBe(2);
    expect(letto.colonne[0]).toBe("Data contabile");
    expect(letto.mappatura).toEqual({ data: 0, valuta: 1, descrizione: 2, avere: 3, dare: 4, dettagli: 5, saldo: 6, importo: null });
    expect(letto.errori).toEqual({});
    expect(letto.righe.map((r) => [r.numero, r.data, r.valuta, r.importo, r.saldo])).toEqual([
      [5, "2026-03-02", "2026-03-02", 1000, 11000],
      [6, "2026-03-05", "2026-03-04", -25.5, 10974.5],
      [7, "2026-03-05", "2026-03-05", -25.5, 10949],
      [8, "2026-03-10", "2026-03-10", -120, 10829],
    ]);
    expect(letto.righe[0]?.descrizione).toBe("Bonifico a vostro favore · Da Prova Finta Srl");
    expect(letto.righe[3]?.descrizione).toBe("Addebito; utenze · Luce Finta");
    expect(letto.scartate).toEqual([{ numero: 9, motivo: expect.stringContaining("Data non leggibile") }]);
    expect(letto.totaleScartate).toBe(1);
    expect(letto).toMatchObject({ dal: "2026-03-02", al: "2026-03-10", saldoFinale: 10829, entrate: 1000, uscite: 171 });
    // Due pagamenti uguali nello stesso giorno restano due righe.
    expect(new Set(letto.righe.map((r) => r.impronta)).size).toBe(4);
    expect(letto.righeIniziali[2]?.testo).toContain("Data contabile");
  });

  it("un estratto con la virgola, all'inglese, con l'importo e il saldo", () => {
    const letto = interpretaEstratto('Date,Description,Amount,Balance\n2026-03-02,"Transfer from Esempio, Prova",1000.00,5000.00\n2026-03-03,Card payment,-12.30,4987.70\n');
    expect(letto.separatore).toBe(",");
    expect(letto.mappatura).toMatchObject({ data: 0, descrizione: 1, importo: 2, saldo: 3, dare: null, avere: null });
    expect(letto.righe.map((r) => [r.data, r.descrizione, r.importo])).toEqual([
      ["2026-03-02", "Transfer from Esempio, Prova", 1000],
      ["2026-03-03", "Card payment", -12.3],
    ]);
    expect(letto.saldoFinale).toBe(4987.7);
  });

  it("un estratto dal più recente, con le date a due cifre: il saldo finale è quello in cima", () => {
    const letto = interpretaEstratto("Data;Descrizione;Importo;Saldo\n10/03/26;Commissioni;-2,00;498,00\n10/03/26;Accredito;+500,00;500,00\n02/03/26;Apertura;+0,00;0,00");
    expect(letto.righe.map((r) => [r.data, r.importo])).toEqual([
      ["2026-03-10", -2],
      ["2026-03-10", 500],
    ]);
    expect(letto.scartate).toEqual([{ numero: 4, motivo: expect.stringContaining("Importo zero") }]);
    expect(letto.saldoFinale).toBe(498);
    // Senza saldi che tornano, il verso lo dicono le date.
    const senzaConti = interpretaEstratto("Data;Descrizione;Importo;Saldo\n10/03/26;Commissioni;-2,00;7,00\n10/03/26;Accredito;+500,00;9,00\n02/03/26;Apertura;+0,00;0,00");
    expect(senzaConti.saldoFinale).toBe(7);
  });

  it("un file senza intestazioni: la mappatura si propone dal contenuto", () => {
    const testo = "02/03/2026;Bonifico Prova;100,00\n03/03/2026;Prelievo Finto;-50,00";
    expect(trovaIntestazione(leggiCsv(testo, ";"))).toBe(-1);
    const letto = interpretaEstratto(testo);
    expect(letto.intestazione).toBe(-1);
    expect(letto.colonne).toEqual(["Colonna 1", "Colonna 2", "Colonna 3"]);
    expect(letto.mappatura).toMatchObject({ data: 0, descrizione: 1, importo: 2 });
    expect(letto.righe.map((r) => r.importo)).toEqual([100, -50]);
  });

  it("la mappatura scelta a mano: senza data, colonne usate due volte, importo insieme a dare e avere", () => {
    expect(interpretaEstratto(BANCA_ITALIANA, { intestazione: 2, mappatura: { descrizione: 2, dare: 4 } }).errori).toEqual({
      colData: expect.any(String),
    });
    const doppia = interpretaEstratto(BANCA_ITALIANA, { intestazione: 2, mappatura: { data: 0, descrizione: 0, avere: 3 } });
    expect(doppia.errori).toEqual({ colDescrizione: expect.stringContaining("già usata") });
    expect(doppia.righe).toEqual([]);
    expect(interpretaEstratto(BANCA_ITALIANA, { intestazione: 2, mappatura: { data: 0, descrizione: 2, importo: 3, dare: 4 } }).errori).toEqual({
      colDare: expect.any(String),
    });
    // Una colonna che non c'è non vale.
    expect(interpretaEstratto(BANCA_ITALIANA, { intestazione: 2, mappatura: { data: 0, descrizione: 2, importo: 99 } }).errori).toHaveProperty("colImporto");
    // La riga delle intestazioni scelta a mano, e una mappatura che legge solo gli accrediti.
    const accrediti = interpretaEstratto(BANCA_ITALIANA, { separatore: ";", intestazione: 2, mappatura: { data: 0, descrizione: 2, avere: 3 } });
    expect(accrediti.righe.map((r) => r.importo)).toEqual([1000]);
    expect(accrediti.totaleScartate).toBe(4);
  });

  it("le impronte: uguali per la stessa riga in due file, diverse per due righe uguali nello stesso file", () => {
    const tutto = interpretaEstratto(BANCA_ITALIANA).righe.map((r) => r.impronta);
    const parte = interpretaEstratto(BANCA_ITALIANA.split("\r\n").slice(0, 6).join("\n")).righe.map((r) => r.impronta);
    expect(parte).toEqual(tutto.slice(0, 2));
    expect(improntaRiga("2026-03-05", -25.5, "Pagamento  POS", 1)).toBe(improntaRiga("2026-03-05", -25.5, "pagamento pos", 1));
    expect(improntaRiga("2026-03-05", -25.5, "Pagamento POS", 1)).not.toBe(improntaRiga("2026-03-05", -25.5, "Pagamento POS", 2));
    expect(improntaRiga("2026-03-05", -25.5, "Pagamento POS", 1)).toMatch(/^[0-9a-f]{64}$/);
  });
});

describe("anteprima e riga della banca (funzioni pure)", () => {
  it("l'impronta della lettura cambia con separatore, intestazioni o colonne: si importa solo quella vista", () => {
    const letto = interpretaEstratto(BANCA_ITALIANA);
    const impronta = improntaLettura(letto);
    const stesse = { separatore: letto.separatore, intestazione: letto.intestazione };
    expect(improntaLettura(interpretaEstratto(BANCA_ITALIANA, { ...stesse, mappatura: letto.mappatura }))).toBe(impronta);
    // Dare e avere scambiati: i segni sarebbero tutti rovesciati.
    const scambiate = { ...letto.mappatura, dare: letto.mappatura.avere, avere: letto.mappatura.dare };
    expect(improntaLettura(interpretaEstratto(BANCA_ITALIANA, { ...stesse, mappatura: scambiate }))).not.toBe(impronta);
    expect(improntaLettura({ ...letto, separatore: "," })).not.toBe(impronta);
    expect(improntaLettura({ ...letto, intestazione: letto.intestazione + 1 })).not.toBe(impronta);
  });

  it("un movimento nuovo da una riga: passa dal conto, è già pagato e va nello stesso verso", () => {
    const spesa = { tipo: "spesa", importo: 25.5, fuoriBanca: false, previsto: false } as const;
    expect(erroriPerRiga(spesa, -25.5)).toEqual({});
    expect(erroriPerRiga({ ...spesa, tipo: "restituzione" }, -25.5)).toEqual({});
    expect(erroriPerRiga({ ...spesa, tipo: "versamento" }, 25.5)).toEqual({});
    // Un importo diverso passa: l'abbinamento lo dice con un avviso.
    expect(erroriPerRiga({ ...spesa, importo: 30 }, -25.5)).toEqual({});
    expect(erroriPerRiga(spesa, 25.5)).toEqual({ tipo: expect.stringContaining("entrata") });
    expect(erroriPerRiga({ ...spesa, tipo: "incasso" }, -25.5)).toEqual({ tipo: expect.stringContaining("uscita") });
    expect(erroriPerRiga({ ...spesa, tipo: "spostamento" }, -25.5)).toEqual({ tipo: expect.stringContaining("spostamento") });
    expect(erroriPerRiga({ ...spesa, fuoriBanca: true }, -25.5)).toEqual({ pagamento: expect.stringContaining("tasca") });
    expect(erroriPerRiga({ ...spesa, previsto: true }, -25.5)).toEqual({ pagamento: expect.any(String) });
    // Un importo che il motore non conta: l'errore lo dà lui, sul campo dell'importo.
    expect(erroriPerRiga({ ...spesa, importo: -5 }, -25.5)).toEqual({});
  });
});

describe("proposte di abbinamento (funzioni pure)", () => {
  const righe = [
    { id: "r1", data: "2026-03-10", importo: 1000 },
    { id: "r2", data: "2026-03-10", importo: -250 },
    { id: "r3", data: "2026-03-20", importo: -250 },
  ];

  it("stesso importo con il verso giusto e data entro 3 giorni; ogni movimento una volta sola", () => {
    const proposte = proponiAbbinamenti(righe, [
      { id: "versamento", data: "2026-03-08", effetto: 1000 },
      { id: "spesa-lontana", data: "2026-03-15", effetto: -250 },
      { id: "spesa-vicina", data: "2026-03-11", effetto: -250 },
      { id: "spesa-verso-sbagliato", data: "2026-03-10", effetto: 250 },
      { id: "spostamento", data: "2026-03-10", effetto: 0 },
    ]);
    expect(Object.fromEntries(proposte)).toEqual({ r1: "versamento", r2: "spesa-vicina" });
  });

  it("due righe uguali e due movimenti uguali: prima le coppie più vicine", () => {
    const proposte = proponiAbbinamenti(
      [
        { id: "a", data: "2026-03-10", importo: -40 },
        { id: "b", data: "2026-03-12", importo: -40 },
      ],
      [
        { id: "m1", data: "2026-03-12", effetto: -40 },
        { id: "m2", data: "2026-03-09", effetto: -40 },
      ],
    );
    expect(Object.fromEntries(proposte)).toEqual({ a: "m2", b: "m1" });
    expect(proponiAbbinamenti([{ id: "a", data: "2026-03-10", importo: -40 }], [{ id: "m", data: "2026-03-14", effetto: -40 }]).size).toBe(0);
  });

  it("i candidati a mano: stesso verso, prima l'importo più vicino, poi la data", () => {
    const movimenti = [
      { id: "lontano", data: "2026-03-01", effetto: -250 },
      { id: "vicino", data: "2026-03-09", effetto: -250 },
      { id: "diverso", data: "2026-03-10", effetto: -300 },
      { id: "entrata", data: "2026-03-10", effetto: 250 },
      { id: "fuori", data: "2026-01-01", effetto: -250 },
    ];
    expect(candidatiPerRiga({ id: "r", data: "2026-03-10", importo: -250 }, movimenti, (m) => m.effetto).map((m) => m.id)).toEqual(["vicino", "lontano", "diverso"]);
  });
});

// ---------------------------------------------------------------------------------------------
// Sul database di prova

let pg: PGlite;
let oggi = "";
const socio = () => utenteDiProva("socio");

function traGiorni(giorni: number): string {
  const data = new Date(`${oggi}T12:00:00Z`);
  data.setUTCDate(data.getUTCDate() + giorni);
  return data.toISOString().slice(0, 10);
}

/** 'AAAA-MM-GG' → 'gg/mm/aaaa', come la scrive una banca. */
function allItaliana(data: string): string {
  const [anno, mese, giorno] = data.split("-");
  return `${giorno}/${mese}/${anno}`;
}

async function idMovimento(descrizione: string): Promise<string> {
  const { righe } = await come<{ id: string }>(pg, "admin", "select id from public.movimenti where descrizione = $1", [descrizione]);
  const id = righe[0]?.id;
  if (!id) throw new Error(`Movimento di prova mancante: ${descrizione}`);
  return id;
}

async function idRiga(descrizione: string): Promise<string> {
  const { righe } = await come<{ id: string }>(pg, "admin", "select id from public.righe_estratto where descrizione = $1", [descrizione]);
  const id = righe[0]?.id;
  if (!id) throw new Error(`Riga di prova mancante: ${descrizione}`);
  return id;
}

async function statoRiga(id: string): Promise<{ stato: string; movimento_id: string | null; note: string | null } | undefined> {
  const { righe } = await come<{ stato: string; movimento_id: string | null; note: string | null }>(
    pg,
    "admin",
    "select stato, movimento_id, note from public.righe_estratto where id = $1",
    [id],
  );
  return righe[0];
}

beforeAll(async () => {
  ({ pg } = await preparaModuli());
  const { righe } = await come<{ oggi: string }>(pg, "admin", "select current_date::text as oggi");
  oggi = righe[0]?.oggi ?? "";
});

afterAll(chiudiModuli);

describe("estratti sul database", () => {
  it("proposte sui dati di prova: il bonifico del socio e il pagamento dell'acquisto", async () => {
    const scheda = await schedaEstratto(socio(), ESTRATTO, { pagina: 1, perPagina: 50 });
    expect(scheda?.estratto).toMatchObject({ nome_file: "estratto.csv", banca: "Banca Esempio", da_abbinare: 2, abbinate: 0, entrate: 100000, uscite: 50000 });
    expect(scheda?.proposte).toBe(2);
    expect(scheda?.voci.map((v) => [v.riga.descrizione, v.proposta?.descrizione, v.movimento])).toEqual([
      ["BONIFICO SOCIO", "Versamento del socio", null],
      ["PAGAMENTO", "Prezzo d'acquisto", null],
    ]);
  });

  it("confermate le proposte, il movimento abbinato non si cancella e non cambia verso", async () => {
    expect(await confermaProposte(socio(), ESTRATTO)).toBe(2);
    expect(await confermaProposte(socio(), ESTRATTO)).toBe(0);
    const scheda = await schedaEstratto(socio(), ESTRATTO, { pagina: 1, perPagina: 50, stato: "abbinata" });
    expect(scheda?.estratto).toMatchObject({ da_abbinare: 0, abbinate: 2 });
    expect(scheda?.voci.map((v) => v.movimento?.descrizione)).toEqual(["Versamento del socio", "Prezzo d'acquisto"]);
    expect((await panoramicaCassa(socio())).righeDaAbbinare).toBe(0);

    const acquisto = await idMovimento("Prezzo d'acquisto");
    expect(await schedaMovimento(socio(), acquisto)).toMatchObject({ abbinato: true, riga: { estratto_id: ESTRATTO, importo: -50000, nome_file: "estratto.csv" } });
    await expect(eliminaMovimento(socio(), acquisto)).rejects.toMatchObject({ codice: "regola" });

    const base: DatiMovimento = { data: traGiorni(-47), tipo: "spesa", salvadanaio: S.o1, voce: "acquisto", descrizione: "Prezzo d'acquisto", importo: 50000, fuoriBanca: false, previsto: false };
    expect(await salvaMovimento(socio(), acquisto, { ...base, tipo: "incasso", voce: "vendita" })).toEqual({ ok: false, errori: { tipo: expect.any(String) } });
    expect(await salvaMovimento(socio(), acquisto, { ...base, fuoriBanca: true, persona: CONTATTI.socio })).toEqual({ ok: false, errori: { tipo: expect.any(String) } });
    const diverso = await salvaMovimento(socio(), acquisto, { ...base, importo: 50001 });
    expect(diverso).toMatchObject({ ok: true, avviso: expect.stringContaining("non coincide") });
    expect(await salvaMovimento(socio(), acquisto, base)).toMatchObject({ ok: true, avviso: null });
  });

  it("abbinamento a mano: togliere, scegliere un altro movimento, regole del verso", async () => {
    const pagamento = await idRiga("PAGAMENTO");
    const bonifico = await idRiga("BONIFICO SOCIO");
    await expect(abbinaRiga(socio(), pagamento, await idMovimento("Saldo prezzo"))).rejects.toMatchObject({ codice: "regola" });
    expect(await togliAbbinamento(socio(), pagamento)).toEqual({ estratto: ESTRATTO });
    await expect(togliAbbinamento(socio(), pagamento)).rejects.toMatchObject({ codice: "regola" });

    // I candidati della riga: le uscite vicine non ancora abbinate, prima l'importo più vicino.
    const scelta = await schedaEstratto(socio(), ESTRATTO, { pagina: 1, perPagina: 50, riga: pagamento });
    expect(scelta?.scelta?.candidati.map((m) => m.descrizione)).toEqual(["Prezzo d'acquisto", "Saldo prezzo"]);

    // Un importo diverso passa, con l'avviso.
    const saldo = await abbinaRiga(socio(), pagamento, await idMovimento("Saldo prezzo"));
    expect(saldo).toMatchObject({ estratto: ESTRATTO, descrizione: "Saldo prezzo", avviso: expect.stringContaining("Importi diversi") });
    expect(await statoRiga(pagamento)).toMatchObject({ stato: "abbinata" });
    await togliAbbinamento(socio(), pagamento);

    // Movimenti che non passano dalla banca, o con il verso sbagliato, o già abbinati: no.
    await expect(abbinaRiga(socio(), pagamento, await idMovimento("Capitale in O1"))).rejects.toMatchObject({ codice: "regola" });
    await expect(abbinaRiga(socio(), pagamento, await idMovimento("Allaccio luce pagato di tasca"))).rejects.toMatchObject({ codice: "regola" });
    await expect(abbinaRiga(socio(), pagamento, await idMovimento("Capitale dell'investitore"))).rejects.toMatchObject({
      codice: "regola",
      message: expect.stringContaining("uscita"),
    });
    await expect(abbinaRiga(socio(), pagamento, await idMovimento("Versamento del socio"))).rejects.toMatchObject({ codice: "regola" });
    await expect(abbinaRiga(socio(), bonifico, await idMovimento("Capitale dell'investitore"))).rejects.toMatchObject({ codice: "regola" });
    expect(await abbinaRiga(socio(), pagamento, await idMovimento("Prezzo d'acquisto"))).toMatchObject({ avviso: null });
  });

  it("importazione: righe nuove salvate, doppioni saltati, proposte e «Crea movimento»", async () => {
    const csv = [
      "Data;Descrizione;Importo;Saldo",
      `${allItaliana(traGiorni(-44))};Prestito investitrice;40.000,00;40.000,00`,
      `${allItaliana(traGiorni(-20))};Parcella geometra Finto;-777,00;39.223,00`,
      `${allItaliana(traGiorni(-5))};Commissioni Banca Esempio;-2,50;39.220,50`,
    ].join("\n");
    const letto = interpretaEstratto(csv);
    expect(letto.errori).toEqual({});
    expect([...(await improntePresenti(socio(), letto.righe.map((r) => r.impronta)))]).toEqual([]);

    const esito = await importaEstratto(socio(), { nomeFile: "marzo-esempio.csv", banca: "Banca Esempio", saldoFinale: letto.saldoFinale, dal: letto.dal, al: letto.al, righe: letto.righe });
    expect(esito).toMatchObject({ nuove: 3, doppioni: 0 });
    expect((await improntePresenti(socio(), letto.righe.map((r) => r.impronta))).size).toBe(3);
    await expect(
      importaEstratto(socio(), { nomeFile: "marzo-esempio.csv", saldoFinale: null, dal: letto.dal, al: letto.al, righe: letto.righe }),
    ).rejects.toMatchObject({ codice: "regola" });

    const elenco = await elencoEstratti(socio(), { pagina: 1, perPagina: 10 });
    expect(elenco.totale).toBe(2);
    expect(elenco.daAbbinare).toBe(3);
    expect(elenco.estratti.find((e) => e.id === esito.id)).toMatchObject({ righe: 3, saldo_finale: 39220.5, dal: traGiorni(-44), al: traGiorni(-5), da_abbinare: 3 });
    expect(elenco.ultimo?.id).toBe(esito.id);

    // Il prestito dell'investitrice è entrato 44 giorni fa, il movimento è segnato a 45: si propone.
    const scheda = await schedaEstratto(socio(), esito.id, { pagina: 1, perPagina: 50, stato: "da_abbinare" });
    expect(scheda?.proposte).toBe(1);
    expect(scheda?.voci.find((v) => v.riga.importo === 40000)?.proposta?.descrizione).toBe("Prestito dell'investitrice");

    // La parcella era prevista: abbinata, diventa pagata con la data della banca.
    const prevista = await creaMovimento(socio(), {
      data: traGiorni(-25),
      tipo: "spesa",
      salvadanaio: S.o2,
      voce: "tecnico",
      descrizione: "Parcella prevista",
      importo: 777,
      fuoriBanca: false,
      previsto: true,
    });
    if (!prevista.ok) throw new Error("Movimento previsto respinto");
    const parcella = await idRiga("Parcella geometra Finto");
    const conPrevista = await schedaEstratto(socio(), esito.id, { pagina: 1, perPagina: 50, riga: parcella });
    expect(conPrevista?.scelta?.candidati.map((m) => m.descrizione)).toContain("Parcella prevista");
    expect((await abbinaRiga(socio(), parcella, prevista.id)).avviso).toContain("ora è pagato");
    expect(await schedaMovimento(socio(), prevista.id)).toMatchObject({ previsto: false, data: traGiorni(-20), effetto: -777 });

    // Le commissioni: «Crea movimento» parte dalla riga, registra e abbina insieme, o niente.
    const commissioni = await idRiga("Commissioni Banca Esempio");
    expect(await rigaEstratto(socio(), commissioni)).toMatchObject({ data: traGiorni(-5), importo: -2.5, stato: "da_abbinare", nome_file: "marzo-esempio.csv" });
    const daRiga: DatiMovimento = {
      data: traGiorni(-5),
      tipo: "spesa",
      salvadanaio: S.o2,
      voce: "altro",
      descrizione: "Commissioni Banca Esempio",
      importo: 2.5,
      fuoriBanca: false,
      previsto: false,
    };
    const quanti = async () =>
      (await come<{ n: number }>(pg, "admin", "select count(*)::int as n from public.movimenti where descrizione = $1", [daRiga.descrizione])).righe[0]?.n;
    // Un incasso su un'uscita, o una spesa di tasca: errore sul campo e nessun movimento scritto.
    expect(await creaMovimentoDaRiga(socio(), commissioni, { ...daRiga, tipo: "incasso" })).toEqual({ ok: false, errori: { tipo: expect.stringContaining("uscita") } });
    expect(await creaMovimentoDaRiga(socio(), commissioni, { ...daRiga, fuoriBanca: true, persona: CONTATTI.socio })).toEqual({
      ok: false,
      errori: { pagamento: expect.stringContaining("tasca") },
    });
    expect(await quanti()).toBe(0);
    const nuovo = await creaMovimentoDaRiga(socio(), commissioni, daRiga);
    expect(nuovo).toMatchObject({ ok: true, estratto: esito.id, avviso: null });
    if (!nuovo.ok) throw new Error("Movimento respinto");
    expect(await statoRiga(commissioni)).toMatchObject({ stato: "abbinata", movimento_id: nuovo.id });
    expect(await schedaMovimento(socio(), nuovo.id)).toMatchObject({ abbinato: true, effetto: -2.5 });
    // La riga ormai è abbinata: il secondo tentativo non scrive un altro movimento.
    await expect(creaMovimentoDaRiga(socio(), commissioni, daRiga)).rejects.toMatchObject({ codice: "regola" });
    expect(await quanti()).toBe(1);
    await expect(abbinaRiga(socio(), commissioni, nuovo.id)).rejects.toMatchObject({ codice: "regola" });

    expect(await confermaProposte(socio(), esito.id)).toBe(1);
    expect((await elencoEstratti(socio(), { pagina: 1, perPagina: 10 })).daAbbinare).toBe(0);

    // Cancellato l'estratto, i movimenti restano e si possono di nuovo cancellare.
    expect(await eliminaEstratto(socio(), esito.id)).toEqual({ nome: "marzo-esempio.csv" });
    expect(await schedaEstratto(socio(), esito.id, { pagina: 1, perPagina: 50 })).toBeNull();
    expect(await schedaMovimento(socio(), nuovo.id)).toMatchObject({ abbinato: false });
    await eliminaMovimento(socio(), nuovo.id);
    await eliminaMovimento(socio(), prevista.id);
    await expect(eliminaEstratto(socio(), esito.id)).rejects.toMatchObject({ codice: "non_trovato" });
  });

  it("righe ignorate, con il motivo, e rimesse da abbinare", async () => {
    const pagamento = await idRiga("PAGAMENTO");
    await togliAbbinamento(socio(), pagamento);
    expect(await ignoraRiga(socio(), pagamento, "Giroconto di prova")).toEqual({ estratto: ESTRATTO });
    expect(await statoRiga(pagamento)).toEqual({ stato: "ignorata", movimento_id: null, note: "Giroconto di prova" });
    await expect(ignoraRiga(socio(), pagamento)).rejects.toMatchObject({ codice: "regola" });
    // Ignorata, si può ancora abbinare a mano.
    const ignorate = await schedaEstratto(socio(), ESTRATTO, { pagina: 1, perPagina: 50, stato: "ignorata", riga: pagamento });
    expect(ignorate?.voci.map((v) => v.riga.id)).toEqual([pagamento]);
    expect(ignorate?.scelta?.riga.id).toBe(pagamento);
    expect(await ripristinaRiga(socio(), pagamento)).toEqual({ estratto: ESTRATTO });
    expect(await statoRiga(pagamento)).toEqual({ stato: "da_abbinare", movimento_id: null, note: null });
    await expect(ripristinaRiga(socio(), pagamento)).rejects.toMatchObject({ codice: "regola" });
    await expect(ignoraRiga(socio(), "80000000-0000-4000-8000-0000000000ff")).rejects.toMatchObject({ codice: "non_trovato" });
  });

  it.each([
    ["socio senza seconda verifica", () => utenteDiProva("socio", { aal: "aal1" })],
    ["collaboratore", () => utenteDiProva("tecnico")],
    ["investitore", () => utenteDiProva("investitore")],
    ["cliente", () => utenteDiProva("cliente")],
  ])("%s: non vede gli estratti e non importa né abbina", async (_chi, utente) => {
    const u = utente();
    expect(await elencoEstratti(u, { pagina: 1, perPagina: 10 })).toMatchObject({ estratti: [], totale: 0, daAbbinare: 0, ultimo: null });
    expect(await schedaEstratto(u, ESTRATTO, { pagina: 1, perPagina: 10 })).toBeNull();
    expect(await rigaEstratto(u, await idRiga("PAGAMENTO"))).toBeNull();
    expect((await improntePresenti(u, ["d".repeat(64)])).size).toBe(0);
    expect(await confermaProposte(u, ESTRATTO)).toBe(0);
    await expect(abbinaRiga(u, await idRiga("PAGAMENTO"), await idMovimento("Prezzo d'acquisto"))).rejects.toMatchObject({ codice: "non_trovato" });
    const estraneo: DatiMovimento = { data: oggi, tipo: "spesa", salvadanaio: S.o1, voce: "altro", descrizione: "Prova di un estraneo", importo: 1, fuoriBanca: false, previsto: false };
    await expect(creaMovimentoDaRiga(u, await idRiga("PAGAMENTO"), estraneo)).rejects.toMatchObject({ codice: "non_trovato" });
    await expect(ignoraRiga(u, await idRiga("PAGAMENTO"))).rejects.toMatchObject({ codice: "non_trovato" });
    await expect(eliminaEstratto(u, ESTRATTO)).rejects.toMatchObject({ codice: "non_trovato" });
    const letto = interpretaEstratto(`Data;Descrizione;Importo\n${allItaliana(oggi)};Prova di un estraneo;-1,00`);
    await expect(
      importaEstratto(u, { nomeFile: "estraneo.csv", saldoFinale: null, dal: letto.dal, al: letto.al, righe: letto.righe }),
    ).rejects.toMatchObject({ codice: "permesso" });
  });
});
