// Validazione dell'XML FatturaPA contro lo schema XSD ufficiale (cartella schema/), con xmllint
// compilato in WebAssembly: nessun programma esterno, nessuna rete. Gli errori di libxml2 diventano
// frasi in italiano con il numero di riga. Se lo schema manca, in sviluppo e nelle prove si fa un
// controllo strutturale ridotto (strutturale.ts) e l'esito lo dice con `schemaUfficiale: false`;
// in produzione invece validaFatturaPA lancia un errore: una fattura va allo SDI solo se è stata
// controllata con lo schema ufficiale.

import fs from "node:fs";
import path from "node:path";
import { validazioneStrutturale } from "./strutturale";
import { accorcia, descriviCarattere, motivoCarattereNonXml, primoCarattereNonXml, rigaDi } from "./testo";
import { DIMENSIONE_MASSIMA } from "./tipi";

// Qui per chi lo importava da questo file (l'invio finto allo SDI e le prove).
export { DIMENSIONE_MASSIMA } from "./tipi";

export interface EsitoValidazione {
  valida: boolean;
  /** Messaggi leggibili, con il numero di riga quando c'è. */
  errori: string[];
  /** true se il controllo è stato fatto con lo schema XSD ufficiale. */
  schemaUfficiale: boolean;
  /** La versione dello schema usato, per esempio "1.2.3". */
  versioneSchema?: string;
}

export interface OpzioniValidazione {
  /** Cartella con gli XSD; predefinita: FATTURAPA_CARTELLA_SCHEMA o src/server/fatturapa/schema. */
  cartellaSchema?: string;
  /**
   * Se lo schema ufficiale manca: true fa il controllo strutturale ridotto, false lancia un errore.
   * Predefinito: false in produzione (NODE_ENV=production), true in sviluppo e nelle prove.
   */
  ripiegoSenzaSchema?: boolean;
}

const FILE_XMLDSIG = "xmldsig-core-schema.xsd";
const NOME_FATTURA = "fattura.xml";
// L'import di xmldsig nello schema ufficiale punta al sito del W3C: xmllint non va in rete, quindi
// in memoria lo si fa puntare al file locale. I file su disco restano quelli ufficiali.
const IMPORT_XMLDSIG = /(<xs:import\b[^>]*\bschemaLocation=")([^"]*xmldsig-core-schema\.xsd)(")/;

interface SchemaCaricato {
  file: string;
  versione: string;
  principale: string;
  xmldsig: string;
}

const cache = new Map<string, SchemaCaricato | null>();

/** Le cartelle in cui cercare lo schema: con le prove e con next si parte da gestionale/. */
function cartelleCandidate(): string[] {
  const daAmbiente = process.env.FATTURAPA_CARTELLA_SCHEMA?.trim();
  return [
    ...(daAmbiente ? [daAmbiente] : []),
    path.join(process.cwd(), "src", "server", "fatturapa", "schema"),
    path.join(process.cwd(), "gestionale", "src", "server", "fatturapa", "schema"),
  ];
}

/** Legge lo schema dalla cartella; null se nella cartella non c'è nessuno schema FatturaPA. */
export function caricaSchema(cartella?: string): SchemaCaricato | null {
  const scelta = cartella ?? cartelleCandidate().find((candidata) => fs.existsSync(candidata));
  if (!scelta) return null;
  const inCache = cache.get(scelta);
  if (inCache !== undefined) return inCache;

  const file = fs.existsSync(scelta) ? fs.readdirSync(scelta).filter((nome) => /^Schema_VFPR12.*\.xsd$/i.test(nome)) : [];
  if (file.length === 0) {
    cache.set(scelta, null);
    return null;
  }
  if (file.length > 1) {
    throw new Error(
      `Nella cartella dello schema ci sono più file Schema_VFPR12*.xsd (${file.join(", ")}): lasciane uno solo, vedi schema/LEGGIMI.md.`,
    );
  }
  const nomePrincipale = file[0] ?? "";
  const percorsoXmldsig = path.join(scelta, FILE_XMLDSIG);
  if (!fs.existsSync(percorsoXmldsig)) {
    throw new Error(`Manca ${FILE_XMLDSIG} accanto a ${nomePrincipale}: lo schema FatturaPA lo importa. Vedi schema/LEGGIMI.md.`);
  }
  const testo = fs.readFileSync(path.join(scelta, nomePrincipale), "utf8");
  const caricato: SchemaCaricato = {
    file: nomePrincipale,
    versione: /<xs:schema\b[^>]*\bversion="([^"]+)"/.exec(testo)?.[1] ?? "sconosciuta",
    principale: testo.replace(IMPORT_XMLDSIG, `$1${FILE_XMLDSIG}$3`),
    xmldsig: fs.readFileSync(percorsoXmldsig, "utf8"),
  };
  cache.set(scelta, caricato);
  return caricato;
}

/** Controlli che valgono prima di ogni validazione: dimensione, niente DTD, caratteri ammessi. */
function controlliPreliminari(xml: unknown): string[] {
  if (typeof xml !== "string" || xml.trim() === "") return ["Il file XML è vuoto."];
  if (Buffer.byteLength(xml, "utf8") > DIMENSIONE_MASSIMA) return ["Il file supera i 5 MB che lo SDI accetta."];
  // Una fattura elettronica non ha DTD: rifiutarle evita anche le entità esterne o esplosive.
  if (/<!DOCTYPE/i.test(xml)) return ["Il file contiene una dichiarazione DOCTYPE, che una fattura elettronica non può avere."];
  // Un surrogato spaiato non si può scrivere in UTF-8: passando a xmllint diventerebbe U+FFFD e il
  // file risulterebbe valido, mentre quello salvato o spedito sarebbe un altro. Si ferma qui.
  const posizione = primoCarattereNonXml(xml);
  if (posizione >= 0) {
    return [`Riga ${rigaDi(xml, posizione)}: il file non è un XML ben formato (${motivoCarattereNonXml(xml, posizione)}).`];
  }
  return [];
}

/**
 * Valida l'XML di una fattura contro lo schema ufficiale. Se lo schema manca: in sviluppo e nelle
 * prove fa il controllo strutturale ridotto, in produzione lancia un errore (vedi ripiegoSenzaSchema).
 */
export async function validaFatturaPA(xml: string, opzioni: OpzioniValidazione = {}): Promise<EsitoValidazione> {
  const schema = caricaSchema(opzioni.cartellaSchema);
  const ripiego = opzioni.ripiegoSenzaSchema ?? process.env.NODE_ENV !== "production";
  if (!schema && !ripiego) {
    // Meglio fermarsi che dire «valida» a una fattura controllata solo a metà.
    throw new Error(
      "Sul server manca lo schema ufficiale FatturaPA (Schema_VFPR12*.xsd): in produzione le fatture si controllano solo con quello. Vedi src/server/fatturapa/schema/LEGGIMI.md.",
    );
  }
  const preliminari = controlliPreliminari(xml);
  if (preliminari.length > 0) {
    return { valida: false, errori: preliminari, schemaUfficiale: schema !== null, versioneSchema: schema?.versione };
  }
  if (!schema) return { ...validazioneStrutturale(xml), schemaUfficiale: false };

  // Caricato solo quando serve: il modulo avvia un worker con xmllint in WebAssembly.
  const { validateXML } = await import("xmllint-wasm");
  let esito;
  try {
    esito = await validateXML({
      xml: [{ fileName: NOME_FATTURA, contents: xml }],
      schema: [{ fileName: schema.file, contents: schema.principale }],
      preload: [{ fileName: FILE_XMLDSIG, contents: schema.xmldsig }],
    });
  } catch (errore) {
    // Qui arriva solo un problema dello schema o di xmllint, non della fattura.
    const dettaglio = errore instanceof Error ? errore.message : String(errore);
    throw new Error(`La validazione con lo schema ${schema.file} non è riuscita: ${dettaglio.trim()}`);
  }
  const errori = esito.valid ? [] : traduciErrori(esito.rawOutput);
  return {
    valida: esito.valid,
    errori: !esito.valid && errori.length === 0 ? ["Il file non è valido per lo schema FatturaPA."] : errori,
    schemaUfficiale: true,
    versioneSchema: schema.versione,
  };
}

/** Le righe di errore di xmllint su fattura.xml, tradotte. Le righe di contesto si saltano. */
export function traduciErrori(uscita: string): string[] {
  const messaggi: string[] = [];
  for (const linea of uscita.split("\n")) {
    const parti = new RegExp(`^${NOME_FATTURA.replace(".", "\\.")}:(\\d+): (.*)$`).exec(linea);
    if (!parti) continue;
    const messaggio = traduci(Number(parti[1]), parti[2] ?? "");
    if (!messaggi.includes(messaggio)) messaggi.push(messaggio);
  }
  return messaggi;
}

// Che cosa si aspetta lo schema, detto in parole, per i tipi e i campi più comuni. Le chiavi
// vengono dai messaggi di xmllint: si cercano con Object.hasOwn, mai nel prototipo.
const TIPI_LEGGIBILI: Record<string, string> = {
  Amount2DecimalType: "un importo con il punto e due decimali, per esempio 1250.00",
  Amount8DecimalType: "un importo con il punto e da 2 a 8 decimali, per esempio 12.50",
  RateType: "una percentuale con il punto e due decimali, per esempio 22.00",
  QuantitaType: "una quantità positiva con il punto e da 2 a 8 decimali, per esempio 1.00",
  DataFatturaType: "una data AAAA-MM-GG dal 1970 in poi",
  date: "una data AAAA-MM-GG",
  integer: "un numero intero",
  NumeroLineaType: "un numero intero da 1 a 9999",
};

// Gli importi hanno il formato in un pattern: libxml2 dice solo che il valore non lo rispetta.
const TIPI_DAL_MODELLO: Record<string, string | undefined> = {
  "[\\-]?[0-9]{1,11}\\.[0-9]{2}": TIPI_LEGGIBILI.Amount2DecimalType,
  "[\\-]?[0-9]{1,11}\\.[0-9]{2,8}": TIPI_LEGGIBILI.Amount8DecimalType,
  "[0-9]{1,3}\\.[0-9]{2}": TIPI_LEGGIBILI.RateType,
  "[0-9]{1,12}\\.[0-9]{2,8}": TIPI_LEGGIBILI.QuantitaType,
};

const FORMATI_CAMPI: Record<string, string> = {
  CAP: "5 cifre",
  ABI: "5 cifre",
  CAB: "5 cifre",
  CodiceDestinatario: "7 caratteri tra lettere maiuscole e cifre",
  IdPaese: "2 lettere maiuscole",
  Nazione: "2 lettere maiuscole",
  Provincia: "2 lettere maiuscole",
  Ufficio: "2 lettere maiuscole",
  Divisa: "3 lettere maiuscole, per esempio EUR",
  CodiceFiscale: "da 11 a 16 lettere maiuscole e cifre",
  IBAN: "un IBAN senza spazi",
  BIC: "un codice BIC",
  PECDestinatario: "un indirizzo email",
  Email: "un indirizzo email",
  Telefono: "da 5 a 12 caratteri",
  Fax: "da 5 a 12 caratteri",
};

function traduci(riga: number, originale: string): string {
  const prefisso = `Riga ${riga}: `;
  // Un elemento interno con un namespace (di solito un xmlns="..." sulla radice): senza questo caso
  // il messaggio direbbe «Header non è previsto: qui va Header», che non si capisce.
  const conNamespace = /Element '\{([^}]+)\}([^']+)': This element is not expected\. Expected is(?: one of)? \( ([^)]*) \)/.exec(originale);
  if (conNamespace && (conNamespace[3] ?? "").split(",").some((atteso) => atteso.trim() === conNamespace[2])) {
    return `${prefisso}l'elemento ${conNamespace[2]} ha il namespace ${conNamespace[1]}: gli elementi interni della fattura vanno scritti senza namespace.`;
  }
  // Via i namespace tra graffe ({http://...}Nome), che rendono i messaggi illeggibili.
  const messaggio = originale.replace(/\{[a-z]+:[^}]*\}/gi, "").trim();

  const parser = /(?:parser|namespace) error : (.*)$/.exec(messaggio);
  if (parser) return `${prefisso}il file non è un XML ben formato (${traduciErroreParser(parser[1] ?? "")}).`;

  const validita = /^(?:element \S+: )?Schemas validity error : Element '([^']+)'(?:, attribute '([^']+)')?: (.*)$/.exec(messaggio);
  if (!validita) return `${prefisso}${messaggio}`;
  const elemento = validita[1] ?? "";
  const attributo = validita[2];
  const resto = validita[3] ?? "";
  const soggetto = attributo ? `l'attributo ${attributo} di ${elemento}` : elemento;
  const di = attributo ? `dell'attributo ${attributo} di ${elemento}` : `di ${elemento}`;
  let parti: RegExpExecArray | null;

  if ((parti = /^This element is not expected\. Expected is(?: one of)? \( (.*) \)\.$/.exec(resto))) {
    return `${prefisso}l'elemento ${elemento} non è previsto in questa posizione: qui va ${elencoElementi(parti[1] ?? "")}.`;
  }
  if (/^This element is not expected\.$/.test(resto)) {
    return `${prefisso}l'elemento ${elemento} non è previsto in questa posizione.`;
  }
  if ((parti = /^Missing child element\(s\)\. Expected is(?: one of)? \( (.*) \)\.$/.exec(resto))) {
    return `${prefisso}in ${elemento} manca ${elencoElementi(parti[1] ?? "")}.`;
  }
  if ((parti = /^\[facet 'pattern'\] The value '(.*)' is not accepted by the pattern '(.*)'\.$/.exec(resto))) {
    const valore = parti[1] ?? "";
    const modello = parti[2] ?? "";
    const caratteri = [...valore];
    if (/IsBasicLatin/.test(modello)) {
      // I testi dello schema: solo latino di base, o anche il supplemento Latin-1 (lettere accentate).
      const latino = /IsLatin-1Supplement/.test(modello);
      const estranei = [...new Set(caratteri.filter((carattere) => (carattere.codePointAt(0) ?? 0) > (latino ? 0xff : 0x7f)))];
      if (estranei.length > 0) {
        const elenco = estranei.slice(0, 5).map((carattere) => `«${descriviCarattere(carattere)}»`).join(", ");
        const spiegazione = latino
          ? "qui vanno solo lettere latine (anche accentate), cifre e simboli comuni"
          : "qui vanno solo lettere senza accenti, cifre e simboli semplici";
        return `${prefisso}${soggetto} contiene caratteri non ammessi (${elenco}): ${spiegazione}.`;
      }
    }
    const limiti = /\{(\d+),(\d+)\}\)?$/.exec(modello);
    if (limiti && caratteri.length > Number(limiti[2])) {
      return `${prefisso}${soggetto} ha ${caratteri.length} caratteri: il massimo è ${limiti[2]}.`;
    }
    if (caratteri.length === 0) return `${prefisso}il valore ${di} è vuoto.`;
    if (limiti && caratteri.length < Number(limiti[1])) {
      return `${prefisso}${soggetto} ha ${caratteri.length} caratteri: il minimo è ${limiti[1]}.`;
    }
    const tipo = Object.hasOwn(TIPI_DAL_MODELLO, modello) ? TIPI_DAL_MODELLO[modello] : undefined;
    if (tipo) return `${prefisso}il valore «${accorcia(valore)}» ${di} non è valido: serve ${tipo}.`;
    const formato = Object.hasOwn(FORMATI_CAMPI, elemento) ? FORMATI_CAMPI[elemento] : undefined;
    return `${prefisso}il valore «${accorcia(valore)}» ${di} non ha il formato richiesto${formato ? ` (${formato})` : ""}.`;
  }
  if ((parti = /^\[facet 'enumeration'\] The value '(.*)' is not an element of the set \{(.*)\}\.$/.exec(resto))) {
    const ammessi = (parti[2] ?? "").replace(/'/g, "");
    return `${prefisso}il valore «${accorcia(parti[1] ?? "")}» ${di} non è tra quelli ammessi (${ammessi}).`;
  }
  if ((parti = /^'(.*)' is not a valid value of the (?:atomic|union|list) type '(.*)'\.$/.exec(resto))) {
    const tipo = (parti[2] ?? "").replace(/^xs:/, "");
    const atteso = Object.hasOwn(TIPI_LEGGIBILI, tipo) ? TIPI_LEGGIBILI[tipo] : undefined;
    return `${prefisso}il valore «${accorcia(parti[1] ?? "")}» ${di} non è valido${atteso ? `: serve ${atteso}` : ""}.`;
  }
  if ((parti = /^\[facet '(?:maxLength|minLength|length)'\] The value (?:'.*' )?has a length of '(\d+)'; this (exceeds|underruns|differs from) the allowed (?:maximum |minimum )?length of '(\d+)'\.$/.exec(resto))) {
    const [, lunghezza, verso, limite] = parti;
    if (verso === "exceeds") return `${prefisso}${soggetto} ha ${lunghezza} caratteri: il massimo è ${limite}.`;
    if (verso === "underruns") return `${prefisso}${soggetto} ha ${lunghezza} caratteri: il minimo è ${limite}.`;
    return `${prefisso}${soggetto} ha ${lunghezza} caratteri: devono essere esattamente ${limite}.`;
  }
  if ((parti = /^\[facet 'maxInclusive'\] The value '(.*)' is greater than the maximum value allowed \('(.*)'\)\.$/.exec(resto))) {
    return `${prefisso}il valore «${parti[1]}» ${di} supera il massimo ammesso (${parti[2]}).`;
  }
  if ((parti = /^\[facet 'minInclusive'\] The value '(.*)' is less than the minimum value allowed \('(.*)'\)\.$/.exec(resto))) {
    return `${prefisso}il valore «${parti[1]}» ${di} è sotto il minimo ammesso (${parti[2]}).`;
  }
  if (/^No matching global declaration available for the validation root\.$/.test(resto)) {
    return `${prefisso}il documento non è una fattura elettronica: l'elemento principale ${elemento} non è FatturaElettronica con il namespace previsto.`;
  }
  if ((parti = /^The attribute '(.*)' is required but missing\.$/.exec(resto))) {
    return `${prefisso}all'elemento ${elemento} manca l'attributo ${parti[1]}.`;
  }
  if ((parti = /^The attribute '(.*)' is not allowed\.$/.exec(resto))) {
    return `${prefisso}l'attributo ${parti[1]} non è ammesso in ${elemento}.`;
  }
  if (/^Character content other than whitespace is not allowed/.test(resto)) {
    return `${prefisso}${elemento} non può contenere testo, solo altri elementi.`;
  }
  if (/^Element content is not allowed, because the (?:content type is a simple type definition|type definition is simple)\.$/.test(resto)) {
    return `${prefisso}${elemento} deve contenere solo un valore, non altri elementi.`;
  }
  return `${prefisso}${elemento}: ${resto}`;
}

/** "( Numero )" o "( Nome, Cognome )": nomi di elementi, senza namespace. */
function elencoElementi(elenco: string): string {
  const nomi = elenco.split(",").map((nome) => nome.trim()).filter(Boolean);
  if (nomi.length <= 1) return nomi[0] ?? elenco;
  return `uno tra ${nomi.join(", ")}`;
}

function traduciErroreParser(messaggio: string): string {
  let parti: RegExpExecArray | null;
  if ((parti = /^Opening and ending tag mismatch: (\S+) line (\d+) and (\S+)$/.exec(messaggio))) {
    return `l'elemento ${parti[1]} aperto alla riga ${parti[2]} è chiuso come ${parti[3]}`;
  }
  if ((parti = /^Premature end of data in tag (\S+) line (\d+)$/.exec(messaggio))) {
    return `il file finisce prima della chiusura di ${parti[1]}, aperto alla riga ${parti[2]}`;
  }
  if (/^Document is empty$/.test(messaggio)) return "il documento è vuoto";
  if (/^Start tag expected, '<' not found$/.test(messaggio)) return "non comincia con un elemento XML";
  if (/^xmlParseEntityRef: no name$/.test(messaggio)) return "c'è un carattere & che andava scritto &amp;";
  if (/^Input is not proper UTF-8/.test(messaggio)) return "il testo non è in UTF-8";
  if (/^Extra content at the end of the document$/.test(messaggio)) return "c'è altro testo dopo la fine del documento";
  if ((parti = /^Entity '([^']+)' not defined$/.exec(messaggio))) {
    return `l'entità &${parti[1]}; non esiste: sono ammesse solo &amp; &lt; &gt; &apos; &quot;`;
  }
  if ((parti = /^Namespace prefix (\S+) on (\S+) is not defined$/.exec(messaggio))) {
    return `il prefisso ${parti[1]} di ${parti[2]} non è dichiarato`;
  }
  if ((parti = /^(?:PCDATA invalid|invalid character in attribute value|CData section invalid)? ?Char value (\d+)$/.exec(messaggio))) {
    const codice = Number(parti[1]).toString(16).toUpperCase().padStart(4, "0");
    return `c'è un carattere di controllo non ammesso (U+${codice})`;
  }
  if (/^XML declaration allowed only at the start of the document$/.test(messaggio)) {
    return "la dichiarazione <?xml ...?> può stare solo all'inizio del file";
  }
  if ((parti = /^Attribute (\S+) redefined$/.exec(messaggio))) return `l'attributo ${parti[1]} è ripetuto`;
  if (/^Comment not terminated/.test(messaggio)) return "un commento non è chiuso";
  if (/^StartTag: invalid element name$/.test(messaggio)) return "c'è un < che non apre un elemento valido: nel testo va scritto &lt;";
  return messaggio;
}
