import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, afterEach, describe, expect, it, vi } from "vitest";
import { OROLOGIO_DI_PROVA, SOCIETA_DI_PROVA, fatturaDiProva } from "./dati-di-prova";
import { generaFatturaPA } from "./genera";
import { validazioneStrutturale } from "./strutturale";
import { DIMENSIONE_MASSIMA, caricaSchema, traduciErrori, validaFatturaPA } from "./valida";

const XML = generaFatturaPA(fatturaDiProva(), SOCIETA_DI_PROVA, { orologio: OROLOGIO_DI_PROVA }).xml;
const CARTELLA_SCHEMA = fileURLToPath(new URL("./schema", import.meta.url));
const SENZA_SCHEMA = fileURLToPath(new URL("./non-esiste", import.meta.url));

const cartelleTemporanee: string[] = [];
afterAll(() => {
  for (const cartella of cartelleTemporanee) fs.rmSync(cartella, { recursive: true, force: true });
});

/** Una cartella temporanea con alcuni file dello schema copiati con il nome indicato. */
function cartellaCon(file: Record<string, string>): string {
  const cartella = fs.mkdtempSync(path.join(os.tmpdir(), "fatturapa-schema-"));
  cartelleTemporanee.push(cartella);
  for (const [nome, originale] of Object.entries(file)) fs.copyFileSync(path.join(CARTELLA_SCHEMA, originale), path.join(cartella, nome));
  return cartella;
}

describe("validaFatturaPA con lo schema ufficiale", () => {
  it("la fattura generata è valida per lo schema 1.2.3", async () => {
    expect(await validaFatturaPA(XML)).toEqual({ valida: true, errori: [], schemaUfficiale: true, versioneSchema: "1.2.3" });
  });

  it("un XML rotto apposta non è valido, con messaggi leggibili", async () => {
    const rotto = XML.replace("<CAP>09100</CAP>", "<CAP>9100</CAP>")
      .replace(/<Numero>[^<]*<\/Numero>/, "")
      .replace("<AliquotaIVA>22.00</AliquotaIVA>", "<AliquotaIVA>150.00</AliquotaIVA>");
    const esito = await validaFatturaPA(rotto);
    expect(esito.valida).toBe(false);
    expect(esito.schemaUfficiale).toBe(true);
    expect(esito.errori).toEqual([
      "Riga 27: il valore «9100» di CAP non ha il formato richiesto (5 cifre).",
      "Riga 68: l'elemento ImportoTotaleDocumento non è previsto in questa posizione: qui va Numero.",
      "Riga 89: il valore «150.00» di AliquotaIVA supera il massimo ammesso (100.00).",
    ]);
  });

  it("spiega i valori nel formato sbagliato", async () => {
    const esito = await validaFatturaPA(
      XML.replace("<Divisa>EUR</Divisa>", "<Divisa>euro</Divisa>").replace(/<ImportoTotaleDocumento>(\d+)\.\d+</, "<ImportoTotaleDocumento>$1<"),
    );
    expect(esito.errori).toEqual([
      "Riga 65: il valore «euro» di Divisa non ha il formato richiesto (3 lettere maiuscole, per esempio EUR).",
      "Riga 68: il valore «3961» di ImportoTotaleDocumento non è valido: serve un importo con il punto e due decimali, per esempio 1250.00.",
    ]);
  });

  it("un XML non ben formato dice riga e motivo", async () => {
    expect((await validaFatturaPA(XML.replace("</Numero>", "</Numer>"))).errori).toEqual([
      "Riga 67: il file non è un XML ben formato (l'elemento Numero aperto alla riga 67 è chiuso come Numer).",
    ]);
    expect((await validaFatturaPA(XML.replace("Sopralluogo tecnico", "Sopralluogo & verifica"))).errori).toEqual([
      "Riga 84: il file non è un XML ben formato (c'è un carattere & che andava scritto &amp;).",
    ]);
  });

  it("un documento che non è una fattura", async () => {
    const esito = await validaFatturaPA('<?xml version="1.0"?>\n<Fattura><Numero>1</Numero></Fattura>');
    expect(esito.errori).toEqual([
      "Riga 2: il documento non è una fattura elettronica: l'elemento principale Fattura non è FatturaElettronica con il namespace previsto.",
    ]);
  });

  it("gli elementi interni con un namespace", async () => {
    const conNamespace = XML.replace(
      '<p:FatturaElettronica versione="FPR12"',
      '<FatturaElettronica xmlns="http://ivaservizi.agenziaentrate.gov.it/docs/xsd/fatture/v1.2" versione="FPR12"',
    ).replace("</p:FatturaElettronica>", "</FatturaElettronica>");
    expect((await validaFatturaPA(conNamespace)).errori).toEqual([
      "Riga 3: l'elemento FatturaElettronicaHeader ha il namespace http://ivaservizi.agenziaentrate.gov.it/docs/xsd/fatture/v1.2: gli elementi interni della fattura vanno scritti senza namespace.",
    ]);
  });

  it("rifiuta prima di validare: file vuoto, troppo grande, con DOCTYPE", async () => {
    expect(await validaFatturaPA("  ")).toMatchObject({ valida: false, errori: ["Il file XML è vuoto."] });
    expect(await validaFatturaPA("x".repeat(DIMENSIONE_MASSIMA + 1))).toMatchObject({
      valida: false,
      errori: ["Il file supera i 5 MB che lo SDI accetta."],
    });
    const conEntitaEsterna = XML.replace(
      '<p:FatturaElettronica versione="FPR12"',
      '<!DOCTYPE p [<!ENTITY x SYSTEM "file:///etc/passwd">]>\n<p:FatturaElettronica versione="FPR12"',
    );
    expect(await validaFatturaPA(conEntitaEsterna)).toMatchObject({
      valida: false,
      errori: ["Il file contiene una dichiarazione DOCTYPE, che una fattura elettronica non può avere."],
    });
  });
});

describe("caratteri che in un XML non possono stare", () => {
  /** Il numero di riga, nella fattura di prova, del primo pezzo di testo indicato. */
  const rigaDel = (pezzo: string) => XML.slice(0, XML.indexOf(pezzo)).split("\n").length;

  it("un surrogato spaiato si ferma prima di xmllint, che lo unirebbe al carattere dopo", async () => {
    // Prima della @ dell'email: passato a xmllint diventerebbe un carattere solo con la @ (U+10040).
    const conSurrogato = XML.replace("amministrazione@", "amministrazione\uD800@");
    const atteso = `Riga ${rigaDel("amministrazione@")}: il file non è un XML ben formato (c'è un carattere non valido (U+D800)).`;
    expect(await validaFatturaPA(conSurrogato)).toEqual({ valida: false, errori: [atteso], schemaUfficiale: true, versioneSchema: "1.2.3" });
    // Il controllo di ripiego dice lo stesso.
    expect(validazioneStrutturale(conSurrogato).errori).toEqual([atteso]);
  });

  it("caratteri di controllo e U+FFFE", async () => {
    const riga = rigaDel("Sopralluogo tecnico");
    expect((await validaFatturaPA(XML.replace("Sopralluogo tecnico", "Sopralluogo￾tecnico"))).errori).toEqual([
      `Riga ${riga}: il file non è un XML ben formato (c'è un carattere non valido (U+FFFE)).`,
    ]);
    expect((await validaFatturaPA(XML.replace("Sopralluogo tecnico", "Sopralluogo\u0001tecnico"))).errori).toEqual([
      `Riga ${riga}: il file non è un XML ben formato (c'è un carattere di controllo non ammesso (U+0001)).`,
    ]);
  });
});

describe("validaFatturaPA senza lo schema", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("con il ripiego fa il controllo strutturale e lo dice con schemaUfficiale: false", async () => {
    const senzaSchema = { cartellaSchema: SENZA_SCHEMA, ripiegoSenzaSchema: true };
    expect(await validaFatturaPA(XML, senzaSchema)).toEqual({ valida: true, errori: [], schemaUfficiale: false });
    const rotto = await validaFatturaPA(XML.replace("<CAP>09100</CAP>", "<CAP>9100</CAP>"), senzaSchema);
    expect(rotto).toEqual({
      valida: false,
      errori: ["Riga 27: il valore «9100» di CAP non ha il formato richiesto (5 cifre)."],
      schemaUfficiale: false,
    });
  });

  it("senza il ripiego si ferma con un errore, invece di dire «valida» a una fattura controllata a metà", async () => {
    await expect(validaFatturaPA(XML, { cartellaSchema: SENZA_SCHEMA, ripiegoSenzaSchema: false })).rejects.toThrow(
      /^Sul server manca lo schema ufficiale FatturaPA \(Schema_VFPR12\*\.xsd\)/,
    );
  });

  it("il ripiego c'è in sviluppo e nelle prove, non in produzione", async () => {
    vi.stubEnv("NODE_ENV", "development");
    expect((await validaFatturaPA(XML, { cartellaSchema: SENZA_SCHEMA })).schemaUfficiale).toBe(false);
    vi.stubEnv("NODE_ENV", "production");
    await expect(validaFatturaPA(XML, { cartellaSchema: SENZA_SCHEMA })).rejects.toThrow(/^Sul server manca lo schema ufficiale FatturaPA/);
    // Con lo schema al suo posto, in produzione si valida come sempre.
    expect(await validaFatturaPA(XML)).toEqual({ valida: true, errori: [], schemaUfficiale: true, versioneSchema: "1.2.3" });
  });
});

describe("caricaSchema", () => {
  it("riscrive l'import di xmldsig verso il file locale solo in memoria", () => {
    const schema = caricaSchema(CARTELLA_SCHEMA);
    expect(schema?.versione).toBe("1.2.3");
    expect(schema?.principale).toContain('schemaLocation="xmldsig-core-schema.xsd"');
    const suDisco = fs.readFileSync(path.join(CARTELLA_SCHEMA, "Schema_VFPR12_v1.2.3.xsd"), "utf8");
    expect(suDisco).toContain('schemaLocation="http://www.w3.org/TR/2002/REC-xmldsig-core-20020212/xmldsig-core-schema.xsd"');
  });

  it("vuole un solo schema FatturaPA, con xmldsig accanto", () => {
    const due = cartellaCon({
      "Schema_VFPR12_v1.2.2.xsd": "Schema_VFPR12_v1.2.3.xsd",
      "Schema_VFPR12_v1.2.3.xsd": "Schema_VFPR12_v1.2.3.xsd",
      "xmldsig-core-schema.xsd": "xmldsig-core-schema.xsd",
    });
    expect(() => caricaSchema(due)).toThrow(/più file Schema_VFPR12/);
    const senzaFirma = cartellaCon({ "Schema_VFPR12_v1.2.3.xsd": "Schema_VFPR12_v1.2.3.xsd" });
    expect(() => caricaSchema(senzaFirma)).toThrow("Manca xmldsig-core-schema.xsd accanto a Schema_VFPR12_v1.2.3.xsd");
    expect(caricaSchema(cartellaCon({}))).toBeNull();
  });
});

describe("traduciErrori", () => {
  it("traduce le righe di xmllint, toglie i namespace e i doppioni, salta il resto", () => {
    const uscita = [
      "fattura.xml:12: element Sede: Schemas validity error : Element 'Sede': Missing child element(s). Expected is ( Nazione ).",
      "fattura.xml:12: element Sede: Schemas validity error : Element 'Sede': Missing child element(s). Expected is ( Nazione ).",
      "fattura.xml:30: element Numero: Schemas validity error : Element 'Numero': [facet 'pattern'] The value 'è' is not accepted by the pattern '(\\p{IsBasicLatin}{1,20})'.",
      "fattura.xml:40: element Prova: Schemas validity error : Element '{http://esempio.example/ns}Prova': This element is not expected.",
      "fattura.xml fails to validate",
      "Schema_VFPR12_v1.2.3.xsd:1: qualcosa dello schema",
    ].join("\n");
    expect(traduciErrori(uscita)).toEqual([
      "Riga 12: in Sede manca Nazione.",
      "Riga 30: Numero contiene caratteri non ammessi («è»): qui vanno solo lettere senza accenti, cifre e simboli semplici.",
      "Riga 40: l'elemento Prova non è previsto in questa posizione.",
    ]);
  });
});
