import { describe, expect, it } from "vitest";
import {
  CLIENTE_ESTERO,
  CLIENTE_PRIVATO,
  CLIENTE_SOCIETA,
  IBAN_DI_PROVA,
  OROLOGIO_DI_PROVA,
  SOCIETA_DI_PROVA,
  fatturaDiProva,
} from "./dati-di-prova";
import { controllaFattura, generaFatturaPA } from "./genera";
import { validazioneStrutturale } from "./strutturale";
import { escapeXml } from "./testo";
import { FatturaNonValida, type Cedente, type Cliente, type FatturaAttiva, type OpzioniGenerazione, type Pagamento, type Segnalazione } from "./tipi";
import { validaFatturaPA } from "./valida";

// Fatture inventate, con importi d'esempio: nessun dato vero.

/** I valori di tutti gli elementi con quel nome, nell'ordine del file (testo come è scritto). */
function valori(xml: string, nome: string): string[] {
  return [...xml.matchAll(new RegExp(`<${nome}>([^<]*)</${nome}>`, "g"))].map((trovato) => trovato[1] ?? "");
}

/** Il primo elemento con quel nome, con tutto quello che contiene. */
function blocco(xml: string, nome: string): string {
  const inizio = xml.indexOf(`<${nome}>`);
  const fine = xml.indexOf(`</${nome}>`, inizio);
  if (inizio < 0 || fine < 0) throw new Error(`Nel file manca ${nome}.`);
  return xml.slice(inizio, fine + nome.length + 3);
}

/** Le opzioni delle prove: l'orologio fermo al 31/12/2026, così le date di prova non sono mai nel futuro. */
const conOrologio = (opzioni: OpzioniGenerazione = {}): OpzioniGenerazione => ({ orologio: OROLOGIO_DI_PROVA, ...opzioni });

/** Genera la fattura e controlla che il file sia valido per lo schema ufficiale (e per il ripiego). */
async function generaValida(fattura: FatturaAttiva, cedente: Cedente = SOCIETA_DI_PROVA, opzioni: OpzioniGenerazione = {}) {
  const generata = generaFatturaPA(fattura, cedente, conOrologio(opzioni));
  const esito = await validaFatturaPA(generata.xml);
  expect(esito.errori).toEqual([]);
  expect(esito).toMatchObject({ valida: true, schemaUfficiale: true, versioneSchema: "1.2.3" });
  expect(validazioneStrutturale(generata.xml)).toEqual({ valida: true, errori: [] });
  return generata;
}

/** Gli errori di una fattura che non si deve poter generare. */
function erroriDi(fattura: FatturaAttiva, cedente: Cedente = SOCIETA_DI_PROVA, opzioni: OpzioniGenerazione = {}): Segnalazione[] {
  try {
    generaFatturaPA(fattura, cedente, conOrologio(opzioni));
  } catch (errore) {
    if (errore instanceof FatturaNonValida) return errore.errori;
    throw errore;
  }
  throw new Error("La fattura doveva avere errori.");
}

const campiDegliAvvisi = (avvisi: Segnalazione[]) => avvisi.map((avviso) => avviso.campo);

const STUDIO_DI_PROVA: Cedente = { ...SOCIETA_DI_PROVA, denominazione: "Studio Tecnico Esempio", partitaIva: "01234567897", rea: undefined };

const CONDOMINIO_DI_PROVA: Cliente = {
  denominazione: "Condominio Via delle Prove 2",
  codiceFiscale: "91234567898",
  sede: { indirizzo: "Via delle Prove 2", cap: "09100", comune: "Cagliari", provincia: "CA", nazione: "IT" },
};

const RIGA_ESENTE = { descrizione: "Prestazione esente da IVA", aliquotaIva: 0, natura: "N4", riferimentoNormativo: "Esente art. 10 DPR 633/72" } as const;

describe("generaFatturaPA: fatture valide per lo schema ufficiale", () => {
  it("cliente privato italiano: codice fiscale, codice destinatario 0000000, due aliquote", async () => {
    const { xml, nomeFile, avvisi, totali } = await generaValida(fatturaDiProva());
    expect(nomeFile).toBe("IT12345678903_00001.xml");
    expect(avvisi).toEqual([]);
    expect(totali).toEqual({ imponibile: "3591.00", iva: "370.02", totale: "3961.02", ritenuta: "0.00", nettoAPagare: "3961.02", bollo: "0.00" });
    expect(xml.startsWith('<?xml version="1.0" encoding="UTF-8"?>\n<p:FatturaElettronica versione="FPR12"')).toBe(true);
    expect(valori(xml, "FormatoTrasmissione")).toEqual(["FPR12"]);
    expect(valori(xml, "ProgressivoInvio")).toEqual(["00001"]);
    expect(valori(xml, "CodiceDestinatario")).toEqual(["0000000"]);
    expect(xml).not.toContain("<PECDestinatario>");

    const cedente = blocco(xml, "CedentePrestatore");
    expect(valori(cedente, "IdCodice")).toEqual(["12345678903"]);
    expect(valori(cedente, "Denominazione")).toEqual(["Società di Prova Srl"]);
    expect(valori(cedente, "RegimeFiscale")).toEqual(["RF01"]);
    const cliente = blocco(xml, "CessionarioCommittente");
    expect(cliente).not.toContain("<IdFiscaleIVA>");
    expect(valori(cliente, "CodiceFiscale")).toEqual(["SMPMRA80A01A000R"]);
    expect(valori(cliente, "Nome")).toEqual(["Mario"]);
    expect(valori(cliente, "Cognome")).toEqual(["Esempio"]);

    expect(valori(xml, "TipoDocumento")).toEqual(["TD01"]);
    expect(valori(xml, "Data")).toEqual(["2026-12-07"]);
    expect(valori(xml, "Numero")).toEqual(["1/2026"]);
    expect(valori(xml, "Quantita")).toEqual(["1.00", "2.00"]);
    expect(valori(xml, "UnitaMisura")).toEqual(["corpo", "h"]);
    expect(valori(xml, "PrezzoUnitario")).toEqual(["3500.00", "45.50"]);
    expect(valori(xml, "PrezzoTotale")).toEqual(["3500.00", "91.00"]);
    expect(valori(xml, "AliquotaIVA")).toEqual(["10.00", "22.00", "10.00", "22.00"]);
    expect(valori(xml, "ImponibileImporto")).toEqual(["3500.00", "91.00"]);
    expect(valori(xml, "Imposta")).toEqual(["350.00", "20.02"]);
    expect(valori(xml, "EsigibilitaIVA")).toEqual(["I", "I"]);
    expect(valori(xml, "ImportoTotaleDocumento")).toEqual(["3961.02"]);
    expect(valori(xml, "Causale")).toEqual(["Lavori nell&apos;appartamento di Via delle Prove 2"]);
    expect(valori(xml, "CondizioniPagamento")).toEqual(["TP02"]);
    expect(valori(xml, "ModalitaPagamento")).toEqual(["MP05"]);
    expect(valori(xml, "DataScadenzaPagamento")).toEqual(["2027-01-06"]);
    expect(valori(xml, "ImportoPagamento")).toEqual(["3961.02"]);
    expect(valori(xml, "IBAN")).toEqual([IBAN_DI_PROVA]);
  });

  it("società con codice destinatario: partita IVA, denominazione, niente PEC", async () => {
    const { xml, nomeFile, avvisi } = await generaValida(fatturaDiProva({ cliente: CLIENTE_SOCIETA, numero: "2/2026", progressivoInvio: "00002" }));
    expect(nomeFile).toBe("IT12345678903_00002.xml");
    expect(avvisi).toEqual([]);
    expect(valori(xml, "CodiceDestinatario")).toEqual(["ESEMPIO"]);
    expect(xml).not.toContain("<PECDestinatario>");
    const cliente = blocco(xml, "CessionarioCommittente");
    expect(valori(blocco(cliente, "IdFiscaleIVA"), "IdPaese")).toEqual(["IT"]);
    expect(valori(blocco(cliente, "IdFiscaleIVA"), "IdCodice")).toEqual(["98765432103"]);
    expect(valori(cliente, "Denominazione")).toEqual(["Cliente Esempio Spa"]);
    expect(cliente).not.toContain("<Nome>");
  });

  it("società senza codice destinatario ma con PEC: 0000000 e PECDestinatario", async () => {
    const pec = "fatture@pec.cliente-esempio.example";
    const { xml } = await generaValida(fatturaDiProva({ cliente: { ...CLIENTE_SOCIETA, codiceDestinatario: undefined, pec } }));
    expect(valori(xml, "CodiceDestinatario")).toEqual(["0000000"]);
    expect(valori(xml, "PECDestinatario")).toEqual([pec]);
  });

  it("con codice destinatario e PEC vince il codice: la PEC non va nel file", async () => {
    const { xml } = await generaValida(fatturaDiProva({ cliente: { ...CLIENTE_SOCIETA, pec: "fatture@pec.cliente-esempio.example" } }));
    expect(valori(xml, "CodiceDestinatario")).toEqual(["ESEMPIO"]);
    expect(xml).not.toContain("<PECDestinatario>");
  });

  it("società senza codice né PEC: 0000000 con un avviso", async () => {
    const { xml, avvisi } = await generaValida(fatturaDiProva({ cliente: { ...CLIENTE_SOCIETA, codiceDestinatario: undefined } }));
    expect(valori(xml, "CodiceDestinatario")).toEqual(["0000000"]);
    expect(campiDegliAvvisi(avvisi)).toEqual(["cliente.codiceDestinatario"]);
  });

  it("cliente estero: XXXXXXX, identificativo IVA del suo paese, servizio non soggetto con bollo", async () => {
    const { xml, avvisi, totali } = await generaValida(
      fatturaDiProva({
        cliente: CLIENTE_ESTERO,
        righe: [{ descrizione: "Consulenza tecnica per un cantiere a Parigi", quantita: 1, prezzoUnitario: 1000, aliquotaIva: 0, natura: "N2.1", riferimentoNormativo: "Non soggetta art. 7-ter DPR 633/72" }],
        causale: "Consulenza",
      }),
    );
    expect(valori(xml, "CodiceDestinatario")).toEqual(["XXXXXXX"]);
    const cliente = blocco(xml, "CessionarioCommittente");
    expect(valori(blocco(cliente, "IdFiscaleIVA"), "IdPaese")).toEqual(["FR"]);
    expect(valori(blocco(cliente, "IdFiscaleIVA"), "IdCodice")).toEqual(["12345678901"]);
    expect(valori(cliente, "CAP")).toEqual(["75001"]);
    expect(valori(cliente, "Comune")).toEqual(["Paris"]);
    expect(valori(cliente, "Nazione")).toEqual(["FR"]);
    expect(cliente).not.toContain("<Provincia>");
    expect(valori(xml, "Natura")).toEqual(["N2.1", "N2.1"]);
    expect(valori(xml, "RiferimentoNormativo")).toEqual(["Non soggetta art. 7-ter DPR 633/72"]);
    expect(valori(xml, "BolloVirtuale")).toEqual(["SI"]);
    expect(totali).toMatchObject({ totale: "1000.00", bollo: "2.00" });
    expect(campiDegliAvvisi(avvisi)).toEqual(["bollo"]);
  });

  it("cliente estero senza identificativo IVA e con codice postale non numerico", async () => {
    const cliente: Cliente = {
      denominazione: "Example Ltd",
      sede: { indirizzo: "1 Example Street", cap: "ZZ1 1ZZ", comune: "London", nazione: "GB" },
    };
    const { xml, avvisi } = await generaValida(
      fatturaDiProva({
        cliente,
        righe: [{ descrizione: "Consulenza a distanza", prezzoUnitario: 50, aliquotaIva: 0, natura: "N2.1", riferimentoNormativo: "Non soggetta art. 7-ter DPR 633/72" }],
      }),
    );
    const bloccoCliente = blocco(xml, "CessionarioCommittente");
    expect(valori(bloccoCliente, "IdPaese")).toEqual(["GB"]);
    expect(valori(bloccoCliente, "IdCodice")).toEqual(["99999999999"]);
    expect(valori(bloccoCliente, "CAP")).toEqual(["00000"]);
    expect(valori(bloccoCliente, "Comune")).toEqual(["ZZ1 1ZZ London"]);
    expect(valori(xml, "CodiceDestinatario")).toEqual(["XXXXXXX"]);
    expect(campiDegliAvvisi(avvisi)).toEqual(["cliente.partitaIva"]);
  });

  it("riga non soggetta N2.2 insieme a una riga al 22%: un riepilogo per ciascuna", async () => {
    const { xml, avvisi, totali } = await generaValida(
      fatturaDiProva({
        righe: [
          { descrizione: "Sopralluogo tecnico", quantita: 1, unitaMisura: "h", prezzoUnitario: 60, aliquotaIva: 22 },
          { descrizione: "Operazione non soggetta a IVA", prezzoUnitario: "16.00", aliquotaIva: 0, natura: "N2.2", riferimentoNormativo: "Non soggetta art. 2 DPR 633/72" },
        ],
      }),
    );
    expect(avvisi).toEqual([]);
    expect(totali).toMatchObject({ imponibile: "76.00", iva: "13.20", totale: "89.20", bollo: "0.00" });
    const [dettaglio1, dettaglio2] = [...xml.matchAll(/<DettaglioLinee>[\s\S]*?<\/DettaglioLinee>/g)].map((trovato) => trovato[0]);
    expect(dettaglio1).not.toContain("<Natura>");
    expect(valori(dettaglio2 ?? "", "Natura")).toEqual(["N2.2"]);
    expect(valori(dettaglio2 ?? "", "AliquotaIVA")).toEqual(["0.00"]);
    expect(dettaglio2).not.toContain("<Quantita>");
    const riepiloghi = [...xml.matchAll(/<DatiRiepilogo>[\s\S]*?<\/DatiRiepilogo>/g)].map((trovato) => trovato[0]);
    expect(riepiloghi).toHaveLength(2);
    expect(valori(riepiloghi[0] ?? "", "Imposta")).toEqual(["13.20"]);
    expect(valori(riepiloghi[0] ?? "", "EsigibilitaIVA")).toEqual(["I"]);
    expect(valori(riepiloghi[1] ?? "", "Natura")).toEqual(["N2.2"]);
    expect(valori(riepiloghi[1] ?? "", "ImponibileImporto")).toEqual(["16.00"]);
    expect(valori(riepiloghi[1] ?? "", "Imposta")).toEqual(["0.00"]);
    expect(valori(riepiloghi[1] ?? "", "RiferimentoNormativo")).toEqual(["Non soggetta art. 2 DPR 633/72"]);
    expect(riepiloghi[1]).not.toContain("<EsigibilitaIVA>");
  });

  it("una natura senza riferimento normativo dà un avviso", async () => {
    const { avvisi } = await generaValida(
      fatturaDiProva({ righe: [{ descrizione: "Operazione non soggetta a IVA", prezzoUnitario: 16, aliquotaIva: 0, natura: "N2.2" }] }),
    );
    expect(campiDegliAvvisi(avvisi)).toEqual(["righe[0].riferimentoNormativo"]);
  });

  it("nota di credito TD04 collegata alla fattura che corregge", async () => {
    const { xml, avvisi, totali } = await generaValida(
      fatturaDiProva({
        tipoDocumento: "TD04",
        numero: "NC1/2026",
        data: "2026-12-15",
        progressivoInvio: "00003",
        fattureCollegate: [{ numero: "1/2026", data: "2026-12-07" }],
        righe: [{ descrizione: "Storno: sopralluogo non effettuato", quantita: 2, unitaMisura: "h", prezzoUnitario: 45.5, aliquotaIva: 22 }],
        causale: "Storno parziale della fattura 1/2026",
        pagamento: undefined,
      }),
    );
    expect(avvisi).toEqual([]);
    expect(totali.totale).toBe("111.02");
    expect(valori(xml, "TipoDocumento")).toEqual(["TD04"]);
    const collegata = blocco(xml, "DatiFattureCollegate");
    expect(valori(collegata, "IdDocumento")).toEqual(["1/2026"]);
    expect(valori(collegata, "Data")).toEqual(["2026-12-07"]);
    expect(xml).not.toContain("<DatiPagamento>");
  });

  it("nota di credito senza la fattura collegata: avviso", async () => {
    const { avvisi } = await generaValida(fatturaDiProva({ tipoDocumento: "TD04", numero: "NC2/2026" }));
    expect(campiDegliAvvisi(avvisi)).toEqual(["fattureCollegate"]);
  });

  it("bollo virtuale automatico oltre 77,47 euro di operazioni senza IVA", async () => {
    const { xml, avvisi, totali } = await generaValida(fatturaDiProva({ righe: [{ ...RIGA_ESENTE, prezzoUnitario: 500 }] }));
    const bollo = blocco(xml, "DatiBollo");
    expect(valori(bollo, "BolloVirtuale")).toEqual(["SI"]);
    expect(valori(bollo, "ImportoBollo")).toEqual(["2.00"]);
    expect(totali).toMatchObject({ totale: "500.00", bollo: "2.00", nettoAPagare: "500.00" });
    expect(avvisi).toHaveLength(1);
    expect(avvisi[0]?.campo).toBe("bollo");
    expect(avvisi[0]?.messaggio).toMatch(/^Applicato il bollo virtuale di 2,00 €/);
  });

  it("il bollo scatta solo sopra 77,47 euro", async () => {
    const sotto = await generaValida(fatturaDiProva({ righe: [{ ...RIGA_ESENTE, prezzoUnitario: "77.47" }] }));
    expect(sotto.xml).not.toContain("<DatiBollo>");
    const sopra = await generaValida(fatturaDiProva({ righe: [{ ...RIGA_ESENTE, prezzoUnitario: "77.48" }] }));
    expect(sopra.xml).toContain("<DatiBollo>");
  });

  it("bollo indicato a mano: «si» lo mette sempre, «no» lo toglie con un avviso", async () => {
    const si = await generaValida(fatturaDiProva({ bollo: "si" }));
    expect(valori(si.xml, "ImportoBollo")).toEqual(["2.00"]);
    expect(si.avvisi).toEqual([]);
    const no = await generaValida(fatturaDiProva({ bollo: "no", righe: [{ ...RIGA_ESENTE, prezzoUnitario: 500 }] }));
    expect(no.xml).not.toContain("<DatiBollo>");
    expect(no.avvisi.map((avviso) => avviso.messaggio)).toEqual([
      "Le operazioni senza IVA superano 77,47 €: di solito la fattura richiede il bollo di 2,00 €.",
    ]);
  });

  it("parcella TD06 con ritenuta d'acconto del 20%", async () => {
    const { xml, nomeFile, totali } = await generaValida(
      fatturaDiProva({
        tipoDocumento: "TD06",
        numero: "3/2026",
        progressivoInvio: "00004",
        cliente: CLIENTE_SOCIETA,
        righe: [{ descrizione: "Progetto e direzione dei lavori", prezzoUnitario: 1000, aliquotaIva: 22 }],
        ritenuta: { tipo: "RT01", aliquota: 20, causalePagamento: "A" },
      }),
      STUDIO_DI_PROVA,
    );
    expect(nomeFile).toBe("IT01234567897_00004.xml");
    expect(valori(xml, "TipoDocumento")).toEqual(["TD06"]);
    const ritenuta = blocco(xml, "DatiRitenuta");
    expect(valori(ritenuta, "TipoRitenuta")).toEqual(["RT01"]);
    expect(valori(ritenuta, "ImportoRitenuta")).toEqual(["200.00"]);
    expect(valori(ritenuta, "AliquotaRitenuta")).toEqual(["20.00"]);
    expect(valori(ritenuta, "CausalePagamento")).toEqual(["A"]);
    expect(valori(xml, "Ritenuta")).toEqual(["SI"]);
    expect(totali).toMatchObject({ totale: "1220.00", ritenuta: "200.00", nettoAPagare: "1020.00" });
    expect(valori(xml, "ImportoTotaleDocumento")).toEqual(["1220.00"]);
    expect(valori(xml, "ImportoPagamento")).toEqual(["1020.00"]);
    expect(xml).not.toContain("<IscrizioneREA>");
  });

  it("ritenuta del 4% del condominio solo sulle righe soggette", async () => {
    const { xml, avvisi, totali } = await generaValida(
      fatturaDiProva({
        cliente: CONDOMINIO_DI_PROVA,
        righe: [
          { descrizione: "Rifacimento della facciata", prezzoUnitario: 10000, aliquotaIva: 10 },
          { descrizione: "Spese di trasporto", prezzoUnitario: 100, aliquotaIva: 10, soggettaARitenuta: false },
        ],
        ritenuta: { tipo: "RT02", aliquota: 4, causalePagamento: "W" },
      }),
    );
    expect(avvisi).toEqual([]);
    expect(totali).toMatchObject({ imponibile: "10100.00", iva: "1010.00", totale: "11110.00", ritenuta: "400.00", nettoAPagare: "10710.00" });
    expect(valori(xml, "Ritenuta")).toEqual(["SI"]);
    const cliente = blocco(xml, "CessionarioCommittente");
    expect(cliente).not.toContain("<IdFiscaleIVA>");
    expect(valori(cliente, "CodiceFiscale")).toEqual(["91234567898"]);
    expect(valori(cliente, "Denominazione")).toEqual(["Condominio Via delle Prove 2"]);
  });

  it("pagamento a rate: TP01 con due scadenze", async () => {
    const { xml } = await generaValida(
      fatturaDiProva({
        pagamento: {
          condizioni: "TP01",
          modalita: "MP05",
          iban: IBAN_DI_PROVA,
          scadenze: [
            { data: "2027-01-06", importo: "1980.51" },
            { data: "2027-02-05", importo: "1980.51" },
          ],
        },
      }),
    );
    expect(valori(xml, "CondizioniPagamento")).toEqual(["TP01"]);
    expect(valori(xml, "DataScadenzaPagamento")).toEqual(["2027-01-06", "2027-02-05"]);
    expect(valori(xml, "ImportoPagamento")).toEqual(["1980.51", "1980.51"]);
  });

  it("i cinque caratteri speciali di XML finiscono nel file come entità", async () => {
    const { xml } = await generaValida(
      fatturaDiProva({
        cliente: { ...CLIENTE_SOCIETA, denominazione: "Esempio & Figli Snc" },
        righe: [{ descrizione: `Fornitura "chiavi in mano" & posa <bagno> d'arredo`, prezzoUnitario: 100, aliquotaIva: 22 }],
      }),
    );
    expect(xml).toContain("<Denominazione>Esempio &amp; Figli Snc</Denominazione>");
    expect(xml).toContain("<Descrizione>Fornitura &quot;chiavi in mano&quot; &amp; posa &lt;bagno&gt; d&apos;arredo</Descrizione>");
  });

  it("i caratteri tipografici diventano semplici, con un avviso per ciascuno", async () => {
    const { xml, avvisi } = await generaValida(
      fatturaDiProva({ righe: [{ descrizione: "Posa “a regola d’arte” – 1° piano…", prezzoUnitario: 100, aliquotaIva: 22 }] }),
    );
    expect(xml).toContain("<Descrizione>Posa &quot;a regola d&apos;arte&quot; - 1° piano...</Descrizione>");
    expect(campiDegliAvvisi(avvisi)).toEqual(Array(5).fill("righe[0].descrizione"));
    expect(avvisi.map((avviso) => avviso.messaggio)).toContain(
      "La descrizione della riga 1: «’» è diventato «'» (il formato FatturaPA non lo ammette).",
    );
  });

  it("la causale lunga va in più elementi Causale da al massimo 200 caratteri", async () => {
    const causale = Array.from({ length: 60 }, (_, i) => `parola${i}`).join(" ");
    const { xml } = await generaValida(fatturaDiProva({ causale }));
    const pezzi = valori(xml, "Causale");
    expect(pezzi.length).toBeGreaterThan(1);
    for (const pezzo of pezzi) expect(pezzo.length).toBeLessThanOrEqual(200);
    expect(pezzi.join(" ")).toBe(causale);
  });

  it("progressivo d'invio lungo con un progressivo a parte per il nome del file", async () => {
    const { xml, nomeFile } = await generaValida(fatturaDiProva({ progressivoInvio: "2026000123" }), SOCIETA_DI_PROVA, { progressivoFile: "A0123" });
    expect(nomeFile).toBe("IT12345678903_A0123.xml");
    expect(valori(xml, "ProgressivoInvio")).toEqual(["2026000123"]);
    expect(erroriDi(fatturaDiProva({ progressivoInvio: "2026000123" })).map((errore) => errore.campo)).toEqual(["progressivoInvio"]);
  });
});

describe("generaFatturaPA: errori chiari prima di generare", () => {
  it("partita IVA del cliente con la cifra di controllo sbagliata", () => {
    expect(erroriDi(fatturaDiProva({ cliente: { ...CLIENTE_SOCIETA, partitaIva: "98765432104" } }))).toEqual([
      {
        campo: "cliente.partitaIva",
        messaggio: "La partita IVA del cliente «98765432104» non è valida: la cifra di controllo non torna. Controlla di averla scritta bene.",
      },
    ]);
  });

  it("partita IVA della società e codice fiscale del cliente sbagliati", () => {
    const errori = erroriDi(fatturaDiProva({ cliente: { ...CLIENTE_PRIVATO, codiceFiscale: "SMPMRA80A01A000X" } }), {
      ...SOCIETA_DI_PROVA,
      partitaIva: "12345678904",
    });
    expect(errori.map((errore) => errore.campo)).toEqual(["cedente.partitaIva", "cliente.codiceFiscale"]);
    expect(errori[1]?.messaggio).toBe(
      "Il codice fiscale del cliente «SMPMRA80A01A000X» non è valido: il carattere di controllo non torna. Controlla di averlo scritto bene.",
    );
  });

  it("totali che non tornano al centesimo con quelli calcolati sulle righe", async () => {
    expect(erroriDi(fatturaDiProva({ totaliAttesi: { imponibile: "3591.00", iva: "370.02", totale: "3961.03" } }))).toEqual([
      {
        campo: "totaliAttesi.totale",
        messaggio: "Il totale indicato (3.961,03 €) non coincide con imponibile più IVA calcolati sulle righe (3.961,02 €).",
      },
    ]);
    // Con i totali giusti la fattura si genera.
    await generaValida(fatturaDiProva({ totaliAttesi: { imponibile: 3591, iva: "370.02", totale: "3961.02" } }));
  });

  it("campi troppo lunghi", () => {
    const denominazione = `Impresa Esempio ${"x".repeat(65)}`;
    expect(denominazione).toHaveLength(81);
    expect(erroriDi(fatturaDiProva({ cliente: { ...CLIENTE_SOCIETA, denominazione } }))).toEqual([
      { campo: "cliente.denominazione", messaggio: "La denominazione del cliente ha 81 caratteri: il massimo è 80." },
    ]);
    expect(erroriDi(fatturaDiProva({ righe: [{ descrizione: "d".repeat(1001), prezzoUnitario: 1, aliquotaIva: 22 }] }))).toEqual([
      { campo: "righe[0].descrizione", messaggio: "La descrizione della riga 1 ha 1001 caratteri: il massimo è 1000." },
    ]);
  });

  it("caratteri che il formato non ammette", () => {
    const righe = [{ descrizione: "Sopralluogo tecnico 🙂", prezzoUnitario: 1, aliquotaIva: 22 }];
    expect(erroriDi(fatturaDiProva({ righe }))).toEqual([
      {
        campo: "righe[0].descrizione",
        messaggio:
          "La descrizione della riga 1 contiene caratteri non ammessi («🙂»): il formato FatturaPA accetta solo lettere latine (anche accentate), cifre e i simboli più comuni.",
      },
    ]);
    // Il numero ammette solo il latino di base: niente accenti.
    expect(erroriDi(fatturaDiProva({ numero: "1/2026-è" }))).toEqual([
      {
        campo: "numero",
        messaggio: "Il numero della fattura contiene caratteri non ammessi («è»): il formato FatturaPA accetta solo lettere senza accenti, cifre e simboli semplici.",
      },
    ]);
  });

  it("aliquota zero senza natura e nature generiche non più ammesse", () => {
    expect(erroriDi(fatturaDiProva({ righe: [{ descrizione: "Prestazione", prezzoUnitario: 1, aliquotaIva: 0 }] }))).toEqual([
      { campo: "righe[0].natura", messaggio: "Nella riga 1 l'aliquota è zero: indica la natura dell'operazione (N1, N2.1, N2.2, N3.1... N7)." },
    ]);
    const generica = { descrizione: "Prestazione", prezzoUnitario: 1, aliquotaIva: 0, natura: "N2" } as unknown as FatturaAttiva["righe"][number];
    expect(erroriDi(fatturaDiProva({ righe: [generica] })).map((errore) => errore.campo)).toEqual(["righe[0].natura"]);
  });

  it("IBAN sbagliato e bonifico senza IBAN", () => {
    const pagamento: Pagamento = { condizioni: "TP02", modalita: "MP05", scadenze: [{ data: "2027-01-06" }] };
    expect(erroriDi(fatturaDiProva({ pagamento: { ...pagamento, iban: "IT60X0542811101000000123457" } })).map((errore) => errore.campo)).toEqual([
      "pagamento.iban",
    ]);
    expect(erroriDi(fatturaDiProva({ pagamento }))).toEqual([
      { campo: "pagamento.iban", messaggio: "Per il bonifico serve l'IBAN." },
    ]);
  });

  it("scadenze che non fanno il netto da pagare", () => {
    const scadenze = [
      { data: "2027-01-06", importo: "1980.51" },
      { data: "2027-02-05", importo: "1980.50" },
    ];
    expect(erroriDi(fatturaDiProva({ pagamento: { condizioni: "TP01", modalita: "MP05", iban: IBAN_DI_PROVA, scadenze } }))).toEqual([
      { campo: "pagamento.scadenze", messaggio: "La somma delle scadenze (3.961,01 €) non è il netto da pagare (3.961,02 €)." },
    ]);
  });

  it("fattura collegata con una data successiva alla nota di credito", () => {
    const errori = erroriDi(fatturaDiProva({ tipoDocumento: "TD04", data: "2026-12-07", fattureCollegate: [{ numero: "1/2026", data: "2026-12-20" }] }));
    expect(errori.map((errore) => errore.campo)).toEqual(["fattureCollegate[0].data"]);
  });

  it("FatturaNonValida elenca tutti gli errori; controllaFattura li restituisce senza lanciare", () => {
    const fattura = fatturaDiProva({ numero: "", cliente: { ...CLIENTE_SOCIETA, partitaIva: "98765432104" } });
    let lanciato: unknown;
    try {
      generaFatturaPA(fattura, SOCIETA_DI_PROVA, conOrologio());
    } catch (errore) {
      lanciato = errore;
    }
    expect(lanciato).toBeInstanceOf(FatturaNonValida);
    const errore = lanciato as FatturaNonValida;
    expect(errore.errori).toHaveLength(2);
    expect(errore.message).toBe(
      "La fattura non si può generare (2 errori):\n" +
        "- La partita IVA del cliente «98765432104» non è valida: la cifra di controllo non torna. Controlla di averla scritta bene.\n" +
        "- Manca il numero della fattura.",
    );
    expect(controllaFattura(fattura, SOCIETA_DI_PROVA, conOrologio()).errori).toEqual(errore.errori);
    expect(controllaFattura(fatturaDiProva(), SOCIETA_DI_PROVA, conOrologio())).toEqual({ errori: [], avvisi: [] });
  });
});

// Le correzioni dopo la revisione: ogni blocco prova un caso che prima passava senza errori (e lo
// SDI avrebbe scartato) o faceva cadere il programma.

const RIGA_NON_SOGGETTA = {
  descrizione: "Consulenza a distanza",
  prezzoUnitario: 50,
  aliquotaIva: 0,
  natura: "N2.1",
  riferimentoNormativo: "Non soggetta art. 7-ter DPR 633/72",
} as const;

describe("scissione dei pagamenti (split payment, esigibilità S)", () => {
  const RIGA_1000 = { descrizione: "Manutenzione degli impianti", prezzoUnitario: 1000, aliquotaIva: 22 };

  it("senza ritenuta il cliente paga l'imponibile: l'IVA la versa lui all'Erario", async () => {
    const { xml, totali } = await generaValida(fatturaDiProva({ cliente: CLIENTE_SOCIETA, esigibilitaIva: "S", righe: [RIGA_1000] }));
    expect(totali).toEqual({ imponibile: "1000.00", iva: "220.00", totale: "1220.00", ritenuta: "0.00", nettoAPagare: "1000.00", bollo: "0.00" });
    expect(valori(xml, "EsigibilitaIVA")).toEqual(["S"]);
    expect(valori(xml, "ImportoTotaleDocumento")).toEqual(["1220.00"]);
    expect(valori(xml, "ImportoPagamento")).toEqual(["1000.00"]);
    // La scadenza scritta a mano con il solo imponibile è quella giusta.
    const pagamento: Pagamento = { condizioni: "TP02", modalita: "MP05", iban: IBAN_DI_PROVA, scadenze: [{ data: "2027-01-06", importo: "1000.00" }] };
    const conScadenza = await generaValida(fatturaDiProva({ cliente: CLIENTE_SOCIETA, esigibilitaIva: "S", righe: [RIGA_1000], pagamento }));
    expect(valori(conScadenza.xml, "ImportoPagamento")).toEqual(["1000.00"]);
  });

  it("una scadenza con il totale IVA compresa non torna", () => {
    const pagamento: Pagamento = { condizioni: "TP02", modalita: "MP05", iban: IBAN_DI_PROVA, scadenze: [{ data: "2027-01-06", importo: "1220.00" }] };
    expect(erroriDi(fatturaDiProva({ cliente: CLIENTE_SOCIETA, esigibilitaIva: "S", righe: [RIGA_1000], pagamento }))).toEqual([
      { campo: "pagamento.scadenze", messaggio: "La somma delle scadenze (1.220,00 €) non è il netto da pagare (1.000,00 €)." },
    ]);
  });

  it("con la ritenuta d'acconto il netto è il totale meno ritenuta e IVA", async () => {
    const { xml, totali } = await generaValida(
      fatturaDiProva({
        tipoDocumento: "TD06",
        numero: "4/2026",
        cliente: CLIENTE_SOCIETA,
        esigibilitaIva: "S",
        righe: [{ descrizione: "Progetto e direzione dei lavori", prezzoUnitario: 1000, aliquotaIva: 22 }],
        ritenuta: { tipo: "RT01", aliquota: 20, causalePagamento: "A" },
      }),
      STUDIO_DI_PROVA,
    );
    expect(totali).toMatchObject({ totale: "1220.00", ritenuta: "200.00", nettoAPagare: "800.00" });
    expect(valori(xml, "ImportoPagamento")).toEqual(["800.00"]);
  });
});

describe("PEC del cliente: solo indirizzi che lo schema accetta (EmailType)", () => {
  const PEC_SBAGLIATE = [
    "mario..rossi@pec.example.it",
    "mario.@pec.example.it",
    ".mario@pec.example.it",
    "a,b@pec.example.it",
    "a(b)@pec.example.it",
    "mario@pec..example.it",
    'a"b@pec.example.it',
    "a:b@pec.example.it",
    "a[b]@pec.example.it",
    "a<b>@pec.example.it",
  ];
  const senzaCodice: Cliente = { ...CLIENTE_SOCIETA, codiceDestinatario: undefined };
  const XML_SENZA_PEC = generaFatturaPA(fatturaDiProva({ cliente: senzaCodice }), SOCIETA_DI_PROVA, conOrologio()).xml;

  it.each(PEC_SBAGLIATE)("«%s»: errore sul campo, e lo schema ufficiale la scarterebbe", async (pec) => {
    expect(erroriDi(fatturaDiProva({ cliente: { ...senzaCodice, pec } }))).toEqual([
      {
        campo: "cliente.pec",
        messaggio: `La PEC del cliente «${pec}» non è un indirizzo valido: controlla di averla scritta bene (al massimo 256 caratteri, senza spazi né accenti, senza punti all'inizio, alla fine o di fila).`,
      },
    ]);
    // La controprova: con quella PEC nel file, lo schema ufficiale lo dà per non valido.
    const conPec = XML_SENZA_PEC.replace("</CodiceDestinatario>", `</CodiceDestinatario>\n      <PECDestinatario>${escapeXml(pec)}</PECDestinatario>`);
    expect((await validaFatturaPA(conPec)).valida).toBe(false);
  });

  it("un indirizzo lunghissimo si scarta subito", () => {
    const pec = `${"a".repeat(50_000)}@pec.example.it`;
    const [errore] = erroriDi(fatturaDiProva({ cliente: { ...senzaCodice, pec } }));
    expect(errore?.campo).toBe("cliente.pec");
    expect(errore?.messaggio).toContain(`«${"a".repeat(57)}...»`);
  });

  it("un carattere invisibile copiato insieme alla PEC si nomina col suo codice", () => {
    expect(erroriDi(fatturaDiProva({ cliente: { ...senzaCodice, pec: "fatture\u0001@pec.cliente-esempio.example" } }))).toEqual([
      {
        campo: "cliente.pec",
        messaggio: "La PEC del cliente contiene caratteri invisibili o non ammessi («U+0001»): riscrivila a mano invece di copiarla.",
      },
    ]);
  });
});

describe("telefono della società", () => {
  it("spazi, punti e trattini si tolgono; un carattere invisibile si nomina col suo codice", async () => {
    const { xml } = await generaValida(fatturaDiProva(), { ...SOCIETA_DI_PROVA, contatti: { telefono: "+39 070-123.456" } });
    expect(valori(xml, "Telefono")).toEqual(["+39070123456"]);
    expect(erroriDi(fatturaDiProva(), { ...SOCIETA_DI_PROVA, contatti: { telefono: "070\u0001123456" } })).toEqual([
      {
        campo: "cedente.contatti.telefono",
        messaggio: "Il telefono della società contiene caratteri invisibili o non ammessi («U+0001»): riscrivilo a mano invece di copiarlo.",
      },
    ]);
  });
});

describe("email della società (EmailContattiType)", () => {
  it.each([
    ["\u0001", "U+0001"],
    ["￾", "U+FFFE"],
    ["\uD800", "U+D800"],
  ])("un carattere invisibile o non valido (%#) si nomina col suo codice", (carattere, codice) => {
    const cedente: Cedente = { ...SOCIETA_DI_PROVA, contatti: { email: `amministrazione${carattere}@societa-di-prova.example` } };
    expect(erroriDi(fatturaDiProva(), cedente)).toEqual([
      {
        campo: "cedente.contatti.email",
        messaggio: `L'email della società contiene caratteri invisibili o non ammessi («${codice}»): riscrivila a mano invece di copiarla.`,
      },
    ]);
  });

  it("le lettere accentate invece sono ammesse dallo schema", async () => {
    const email = "contabilità@società-di-prova.example";
    const { xml } = await generaValida(fatturaDiProva(), { ...SOCIETA_DI_PROVA, contatti: { email } });
    expect(valori(xml, "Email")).toEqual([email]);
    // Scritte come lettera più accento (da Mac o da PDF), nel file tornano un carattere solo.
    const scomposta = generaFatturaPA(fatturaDiProva(), { ...SOCIETA_DI_PROVA, contatti: { email: email.normalize("NFD") } }, conOrologio());
    expect(valori(scomposta.xml, "Email")).toEqual([email]);
  });
});

describe("dati che non sono testi (dal database o da un modulo): errori sul campo, non eccezioni", () => {
  const campi = (fattura: FatturaAttiva, cedente: Cedente = SOCIETA_DI_PROVA, opzioni: OpzioniGenerazione = {}) =>
    erroriDi(fattura, cedente, opzioni).map((errore) => errore.campo);
  const numero = (valore: number) => valore as unknown as string;

  it("cliente", () => {
    expect(campi(fatturaDiProva({ cliente: { ...CLIENTE_PRIVATO, nome: numero(42) } }))).toEqual(["cliente.nome"]);
    expect(erroriDi(fatturaDiProva({ cliente: { ...CLIENTE_PRIVATO, nome: numero(42) } }))[0]?.messaggio).toBe("Il nome del cliente deve essere un testo.");
    expect(campi(fatturaDiProva({ cliente: { ...CLIENTE_SOCIETA, denominazione: numero(12345) } }))).toEqual(["cliente.denominazione"]);
    expect(campi(fatturaDiProva({ cliente: { ...CLIENTE_SOCIETA, codiceDestinatario: undefined, pec: numero(1) } }))).toEqual(["cliente.pec"]);
  });

  it("società che emette", () => {
    expect(campi(fatturaDiProva(), { ...SOCIETA_DI_PROVA, partitaIva: numero(12345678903) })).toEqual(["cedente.partitaIva"]);
    expect(campi(fatturaDiProva(), { ...SOCIETA_DI_PROVA, contatti: { telefono: numero(70123456) } })).toEqual(["cedente.contatti.telefono"]);
    expect(campi(fatturaDiProva(), { ...SOCIETA_DI_PROVA, contatti: { email: {} as unknown as string } })).toEqual(["cedente.contatti.email"]);
  });

  it("documento, pagamento e opzioni", () => {
    const pagamento: Pagamento = { condizioni: "TP02", modalita: "MP05", iban: numero(60), scadenze: [{}] };
    expect(campi(fatturaDiProva({ pagamento }))).toEqual(["pagamento.iban"]);
    const collegateSbagliate = ["1/2026", { numero: "1/2026" }] as unknown as FatturaAttiva["fattureCollegate"][];
    for (const fattureCollegate of collegateSbagliate) expect(campi(fatturaDiProva({ fattureCollegate }))).toEqual(["fattureCollegate"]);
    expect(campi(fatturaDiProva({ progressivoInvio: numero(1) }))).toEqual(["progressivoInvio"]);
    expect(campi(fatturaDiProva(), SOCIETA_DI_PROVA, { progressivoFile: numero(12) })).toEqual(["progressivoFile"]);
    expect(campi(fatturaDiProva(), SOCIETA_DI_PROVA, { trasmittente: { paese: "IT", codice: numero(12345678903) } })).toEqual(["trasmittente.codice"]);
    const trasmittente = "IT12345678903" as unknown as OpzioniGenerazione["trasmittente"];
    expect(campi(fatturaDiProva(), SOCIETA_DI_PROVA, { trasmittente })).toEqual(["trasmittente"]);
  });
});

describe("clienti esteri: nazione e identificativo IVA", () => {
  it("Grecia: nazione GR e partita IVA con il prefisso EL", async () => {
    const cliente: Cliente = {
      denominazione: "Paradeigma EPE",
      partitaIva: "EL123456789",
      sede: { indirizzo: "Odos Paradeigmatos 1", cap: "10558", comune: "Athina", nazione: "GR" },
    };
    const { xml } = await generaValida(fatturaDiProva({ cliente, righe: [RIGA_NON_SOGGETTA] }));
    const identificativo = blocco(blocco(xml, "CessionarioCommittente"), "IdFiscaleIVA");
    expect(valori(identificativo, "IdPaese")).toEqual(["GR"]);
    expect(valori(identificativo, "IdCodice")).toEqual(["123456789"]);
  });

  it("Regno Unito: il prefisso GB si toglie; Irlanda del Nord: con il prefisso XI il paese nel file è XI", async () => {
    // Le partite IVA XI valgono per gli scambi di beni con l'UE: qui una cessione non imponibile.
    const rigaBeni = { descrizione: "Fornitura di piastrelle", prezzoUnitario: 500, aliquotaIva: 0, natura: "N3.2", riferimentoNormativo: "Non imponibile art. 41 DL 331/93" } as const;
    const identificativo = async (partitaIva: string, comune: string) => {
      const cliente: Cliente = { denominazione: "Example Ltd", partitaIva, sede: { indirizzo: "1 Example Road", cap: "BT1 1AA", comune, nazione: "GB" } };
      const { xml } = await generaValida(fatturaDiProva({ cliente, righe: [rigaBeni] }));
      const id = blocco(blocco(xml, "CessionarioCommittente"), "IdFiscaleIVA");
      return [...valori(id, "IdPaese"), ...valori(id, "IdCodice")];
    };
    expect(await identificativo("GB 123 4567 89", "London")).toEqual(["GB", "123456789"]);
    expect(await identificativo("XI123456789", "Belfast")).toEqual(["XI", "123456789"]);
  });

  it("nazione EL o UK: sono prefissi, non codici di paese", () => {
    const sede = { indirizzo: "Odos Paradeigmatos 1", cap: "10558", comune: "Athina", nazione: "EL" };
    expect(erroriDi(fatturaDiProva({ cliente: { denominazione: "Paradeigma EPE", partitaIva: "EL123456789", sede } }))).toEqual([
      {
        campo: "cliente.sede.nazione",
        messaggio: "La nazione del cliente «EL» non è un codice di paese valido: per la Grecia si usa GR (EL è solo il prefisso della partita IVA).",
      },
    ]);
    const londra = { indirizzo: "1 Example Street", cap: "ZZ1 1ZZ", comune: "London", nazione: "UK" };
    expect(erroriDi(fatturaDiProva({ cliente: { denominazione: "Example Ltd", sede: londra } }))).toEqual([
      { campo: "cliente.sede.nazione", messaggio: "La nazione del cliente «UK» non è un codice di paese valido: per il Regno Unito si usa GB." },
    ]);
  });

  it("codice postale che non sta insieme al comune: nel file solo il comune, con un avviso", async () => {
    const comune = "Llanfairpwllgwyngyllgogerychwyrndrobwllllantysiliogogogoch";
    expect(comune).toHaveLength(58);
    const cliente: Cliente = { denominazione: "Example Ltd", sede: { indirizzo: "1 Example Street", cap: "ZZ1 1ZZ", comune, nazione: "GB" } };
    const { xml, avvisi } = await generaValida(fatturaDiProva({ cliente, righe: [RIGA_NON_SOGGETTA] }));
    const bloccoCliente = blocco(xml, "CessionarioCommittente");
    expect(valori(bloccoCliente, "CAP")).toEqual(["00000"]);
    expect(valori(bloccoCliente, "Comune")).toEqual([comune]);
    expect(avvisi.find((avviso) => avviso.campo === "cliente.sede.cap")?.messaggio).toBe(
      "Il codice postale del cliente («ZZ1 1ZZ») non sta nel file insieme al comune (al massimo 60 caratteri in tutto): nel file c'è solo il comune.",
    );
  });
});

describe("testi, aliquote, codici e date", () => {
  it("lettere accentate scritte come lettera più accento (da Mac o da PDF) tornano normali, senza avvisi", async () => {
    const { xml, avvisi } = await generaValida(
      fatturaDiProva({ righe: [{ descrizione: "Caffè e tè per il cantiere", prezzoUnitario: 10, aliquotaIva: 22 }] }),
    );
    expect(valori(xml, "Descrizione")).toEqual(["Caffè e tè per il cantiere"]);
    expect(avvisi).toEqual([]);
  });

  it("un accento che non si unisce a nessuna lettera si nomina a parole", () => {
    expect(erroriDi(fatturaDiProva({ righe: [{ descrizione: "Voce x́", prezzoUnitario: 10, aliquotaIva: 22 }] }))).toEqual([
      {
        campo: "righe[0].descrizione",
        messaggio:
          "La descrizione della riga 1 contiene caratteri non ammessi («U+0301, un accento staccato dalla lettera»): il formato FatturaPA accetta solo lettere latine (anche accentate), cifre e i simboli più comuni.",
      },
    ]);
  });

  it("aliquota scritta come decimale (0.22 invece di 22)", () => {
    expect(erroriDi(fatturaDiProva({ righe: [{ descrizione: "Sopralluogo tecnico", prezzoUnitario: 100, aliquotaIva: 0.22 }] }))).toEqual([
      { campo: "righe[0].aliquotaIva", messaggio: "L'aliquota IVA della riga 1 è 0.22: va scritta in percentuale, per esempio 22 per il 22%." },
    ]);
  });

  it("codice fiscale con lettere e cifre fuori posto: un messaggio diverso dal carattere di controllo", () => {
    expect(erroriDi(fatturaDiProva({ cliente: { ...CLIENTE_PRIVATO, codiceFiscale: "SMPMRA8OA01A000R" } }))).toEqual([
      {
        campo: "cliente.codiceFiscale",
        messaggio:
          "Il codice fiscale del cliente «SMPMRA8OA01A000R» non ha la forma di un codice fiscale: servono 6 lettere, 2 cifre, la lettera del mese, 2 cifre, una lettera e 3 cifre del comune, e il carattere di controllo. Controlla di averlo scritto bene.",
      },
    ]);
  });

  it("data della fattura nel futuro: errore, perché lo SDI la scarterebbe", () => {
    expect(erroriDi(fatturaDiProva({ data: "2027-01-01" }))).toEqual([
      {
        campo: "data",
        messaggio: "La data della fattura (2027-01-01) è nel futuro: oggi è il 2026-12-31. Lo SDI scarta le fatture con una data successiva a quella in cui le riceve.",
      },
    ]);
  });

  it("conta il giorno in Italia: alle 00:30 del 1° gennaio è già il 2027, anche se a Greenwich no", async () => {
    const dopoMezzanotte = () => new Date("2026-12-31T23:30:00.000Z");
    const { xml } = await generaValida(fatturaDiProva({ data: "2027-01-01" }), SOCIETA_DI_PROVA, { orologio: dopoMezzanotte });
    expect(valori(xml, "Data")).toEqual(["2027-01-01"]);
  });
});

describe("dichiarazione d'intento (natura N3.5)", () => {
  const RIGA_INTENTO = {
    descrizione: "Fornitura di materiale edile",
    prezzoUnitario: 1000,
    aliquotaIva: 0,
    natura: "N3.5",
    riferimentoNormativo: "Non imponibile art. 8 c. 1 lett. c DPR 633/72",
  } as const;
  const INTENTO = { protocollo: "12345678901234567-000001", data: "2026-11-30" };

  it("protocollo e data vanno in AltriDatiGestionali delle righe N3.5, e il file è valido", async () => {
    const { xml, avvisi } = await generaValida(
      fatturaDiProva({
        cliente: CLIENTE_SOCIETA,
        righe: [RIGA_INTENTO, { descrizione: "Trasporto", prezzoUnitario: 50, aliquotaIva: 22 }],
        dichiarazioneIntento: INTENTO,
      }),
    );
    const [riga1, riga2] = [...xml.matchAll(/<DettaglioLinee>[\s\S]*?<\/DettaglioLinee>/g)].map((trovato) => trovato[0]);
    const altriDati = blocco(riga1 ?? "", "AltriDatiGestionali");
    expect(valori(altriDati, "TipoDato")).toEqual(["INTENTO"]);
    expect(valori(altriDati, "RiferimentoTesto")).toEqual(["12345678901234567-000001"]);
    expect(valori(altriDati, "RiferimentoData")).toEqual(["2026-11-30"]);
    expect(riga2).not.toContain("<AltriDatiGestionali>");
    expect(campiDegliAvvisi(avvisi)).toEqual(["bollo"]);
  });

  it("righe N3.5 senza la dichiarazione: errore", () => {
    expect(erroriDi(fatturaDiProva({ cliente: CLIENTE_SOCIETA, righe: [RIGA_INTENTO] }))).toEqual([
      {
        campo: "dichiarazioneIntento",
        messaggio:
          "La riga 1 ha la natura N3.5 (dichiarazione d'intento): indica il protocollo e la data della ricevuta della dichiarazione del cliente, che vanno nel file.",
      },
    ]);
  });

  it("protocollo dalla forma strana o data dopo la fattura: avvisi; dichiarazione senza righe N3.5: avviso e niente nel file", async () => {
    const strana = await generaValida(
      fatturaDiProva({ cliente: CLIENTE_SOCIETA, righe: [RIGA_INTENTO], dichiarazioneIntento: { protocollo: "123/2026", data: "2026-12-10" } }),
    );
    expect(campiDegliAvvisi(strana.avvisi)).toEqual(["dichiarazioneIntento.protocollo", "dichiarazioneIntento.data", "bollo"]);
    const senzaRighe = await generaValida(fatturaDiProva({ dichiarazioneIntento: INTENTO }));
    expect(campiDegliAvvisi(senzaRighe.avvisi)).toEqual(["dichiarazioneIntento"]);
    expect(senzaRighe.xml).not.toContain("<AltriDatiGestionali>");
  });
});

describe("dimensione del file", () => {
  it("oltre i 5 MB la fattura non si genera (lo SDI la scarterebbe); controllaFattura dice lo stesso", () => {
    const righe = Array.from({ length: 4500 }, (_, indice) => ({
      descrizione: `Voce ${indice + 1} ${"x".repeat(990)}`,
      prezzoUnitario: 1,
      aliquotaIva: 22,
    }));
    const fattura = fatturaDiProva({ righe });
    const errori = erroriDi(fattura);
    expect(errori).toHaveLength(1);
    expect(errori[0]?.campo).toBe("righe");
    expect(errori[0]?.messaggio).toMatch(
      /^Il file della fattura pesa \d+,\d\d MB: lo SDI accetta file fino a 5 MB\. Dividi le righe su più fatture o accorcia le descrizioni\.$/,
    );
    expect(controllaFattura(fattura, SOCIETA_DI_PROVA, conOrologio()).errori).toEqual(errori);
  });
});
