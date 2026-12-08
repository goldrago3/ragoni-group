// Controllo strutturale di ripiego, usato solo quando nella cartella schema/ manca lo XSD ufficiale
// (per esempio se in produzione i file .xsd non sono stati inclusi). Ricalca lo schema FPR12 1.2.3
// per le parti che il gestionale scrive: XML ben formato, radice e namespace, ordine e numero degli
// elementi, formato dei valori. Le parti che il gestionale non scrive (allegati, veicoli, sconti,
// casse previdenziali, DDT...) si accettano senza guardarne il contenuto: lì conta solo lo schema.

import { NAMESPACE_FATTURAPA } from "./tipi";

const NAMESPACE_FIRMA = "http://www.w3.org/2000/09/xmldsig#";
const NAMESPACE_XSI = "http://www.w3.org/2001/XMLSchema-instance";
const NAMESPACE_XML = "http://www.w3.org/XML/1998/namespace";

// ---------------------------------------------------------------------------------------------
// Lettura dell'XML
// ---------------------------------------------------------------------------------------------

interface Attributo {
  nome: string;
  locale: string;
  namespace?: string;
  valore: string;
}

interface Nodo {
  /** Il nome come è scritto, con l'eventuale prefisso. */
  nome: string;
  locale: string;
  namespace?: string;
  attributi: Attributo[];
  figli: Nodo[];
  /** Il testo diretto, con le entità già risolte (i commenti non contano). */
  testo: string;
  riga: number;
}

class XmlMalformato extends Error {
  readonly riga: number;
  constructor(riga: number, motivo: string) {
    super(motivo);
    this.name = "XmlMalformato";
    this.riga = riga;
  }
}

const NOME = /[A-Za-z_À-￯][\w.\-·À-￯]*(?::[A-Za-z_À-￯][\w.\-·À-￯]*)?/y;
const NOME_INTERO = new RegExp(`^(?:${NOME.source})$`);
const ATTRIBUTO = /\s+([^\s=/>]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/y;
const FINE_TAG = /\s*(\/?)>/y;
const CHIUSURA = /<\/([^\s>]+)\s*>/y;
const ENTITA = /&(?:(#x[0-9A-Fa-f]+|#[0-9]+|[A-Za-z_][\w.-]*);)?/g;
const ENTITA_PREDEFINITE: Record<string, string> = { amp: "&", lt: "<", gt: ">", apos: "'", quot: '"' };

/** Il numero di riga di una posizione; le posizioni chieste di solito crescono, quindi si conta una volta. */
function contatoreRighe(testo: string): (posizione: number) => number {
  let riga = 1;
  let contate = 0;
  return (posizione) => {
    if (posizione < contate) {
      riga = 1;
      contate = 0;
    }
    for (; contate < posizione && contate < testo.length; contate++) {
      if (testo.charCodeAt(contate) === 10) riga++;
    }
    return riga;
  };
}

/** La posizione del primo carattere che in un XML non può stare (controlli, surrogati spaiati), o -1. */
function primoCarattereVietato(testo: string): number {
  for (let i = 0; i < testo.length; i++) {
    const codice = testo.charCodeAt(i);
    if (codice < 0x20) {
      if (codice !== 0x09 && codice !== 0x0a && codice !== 0x0d) return i;
    } else if (codice >= 0xd800 && codice <= 0xdbff) {
      const seguente = testo.charCodeAt(i + 1);
      if (seguente >= 0xdc00 && seguente <= 0xdfff) i++;
      else return i;
    } else if ((codice >= 0xdc00 && codice <= 0xdfff) || codice === 0xfffe || codice === 0xffff) {
      return i;
    }
  }
  return -1;
}

function carattereXmlAmmesso(codice: number): boolean {
  return (
    codice === 0x09 ||
    codice === 0x0a ||
    codice === 0x0d ||
    (codice >= 0x20 && codice <= 0xd7ff) ||
    (codice >= 0xe000 && codice <= 0xfffd) ||
    (codice >= 0x10000 && codice <= 0x10ffff)
  );
}

function dividiNome(nome: string): { prefisso?: string; locale: string } {
  const duePunti = nome.indexOf(":");
  return duePunti < 0 ? { locale: nome } : { prefisso: nome.slice(0, duePunti), locale: nome.slice(duePunti + 1) };
}

/** Legge l'XML in un albero; se non è ben formato lancia XmlMalformato con la riga e il motivo. */
function leggiXml(sorgente: string): Nodo {
  const testo = sorgente.charCodeAt(0) === 0xfeff ? sorgente.slice(1) : sorgente;
  const rigaDi = contatoreRighe(testo);
  const errore = (posizione: number, motivo: string) => new XmlMalformato(rigaDi(posizione), motivo);

  const vietato = primoCarattereVietato(testo);
  if (vietato >= 0) {
    const codice = testo.charCodeAt(vietato).toString(16).toUpperCase().padStart(4, "0");
    throw errore(vietato, `c'è un carattere di controllo non ammesso (U+${codice})`);
  }

  const risolvi = (pezzo: string, inizio: number): string =>
    pezzo.replace(ENTITA, (_tutto, riferimento: string | undefined, indice: number) => {
      if (riferimento === undefined) throw errore(inizio + indice, "c'è un carattere & che andava scritto &amp;");
      if (riferimento.startsWith("#")) {
        const codice = riferimento.startsWith("#x") ? Number.parseInt(riferimento.slice(2), 16) : Number(riferimento.slice(1));
        if (!carattereXmlAmmesso(codice)) throw errore(inizio + indice, `il riferimento &${riferimento}; indica un carattere non ammesso`);
        return String.fromCodePoint(codice);
      }
      const sostituto = ENTITA_PREDEFINITE[riferimento];
      if (sostituto === undefined) {
        throw errore(inizio + indice, `l'entità &${riferimento}; non esiste: sono ammesse solo &amp; &lt; &gt; &apos; &quot;`);
      }
      return sostituto;
    });

  let posizione = 0;
  if (/^<\?xml[\s?]/.test(testo)) {
    const fine = testo.indexOf("?>");
    if (fine < 0) throw errore(0, "la dichiarazione XML iniziale non è chiusa");
    if (!/\sversion\s*=\s*(["'])1\.[0-9]+\1/.test(testo.slice(0, fine))) throw errore(0, "nella dichiarazione XML manca version=\"1.0\"");
    posizione = fine + 2;
  }

  const pila: Nodo[] = [];
  const ambiti: Map<string, string>[] = [new Map([["xml", NAMESPACE_XML]])];
  let radice: Nodo | undefined;

  while (posizione < testo.length) {
    const apertura = testo.indexOf("<", posizione);
    const fineTesto = apertura < 0 ? testo.length : apertura;
    if (fineTesto > posizione) {
      const pezzo = testo.slice(posizione, fineTesto);
      const aperto = pila[pila.length - 1];
      if (aperto) {
        const chiusuraCdata = pezzo.indexOf("]]>");
        if (chiusuraCdata >= 0) throw errore(posizione + chiusuraCdata, "la sequenza ]]> non può stare nel testo");
        aperto.testo += risolvi(pezzo, posizione).replace(/\r\n?/g, "\n");
      } else if (/\S/.test(pezzo)) {
        throw errore(
          posizione + pezzo.search(/\S/),
          radice ? "c'è altro testo dopo la fine del documento" : "non comincia con un elemento XML",
        );
      }
      posizione = fineTesto;
    }
    if (apertura < 0) break;

    if (testo.startsWith("<!--", posizione)) {
      const fine = testo.indexOf("-->", posizione + 4);
      if (fine < 0) throw errore(posizione, "un commento non è chiuso");
      const commento = testo.slice(posizione + 4, fine);
      if (commento.includes("--") || commento.endsWith("-")) throw errore(posizione, "un commento contiene «--»");
      posizione = fine + 3;
      continue;
    }
    if (testo.startsWith("<![CDATA[", posizione)) {
      const aperto = pila[pila.length - 1];
      if (!aperto) throw errore(posizione, "una sezione CDATA può stare solo dentro un elemento");
      const fine = testo.indexOf("]]>", posizione + 9);
      if (fine < 0) throw errore(posizione, "una sezione CDATA non è chiusa");
      aperto.testo += testo.slice(posizione + 9, fine).replace(/\r\n?/g, "\n");
      posizione = fine + 3;
      continue;
    }
    if (testo.startsWith("<!DOCTYPE", posizione)) {
      throw errore(posizione, "c'è una dichiarazione DOCTYPE, che una fattura elettronica non può avere");
    }
    if (testo.startsWith("<!", posizione)) throw errore(posizione, "c'è un costrutto <! non ammesso");
    if (testo.startsWith("<?", posizione)) {
      const fine = testo.indexOf("?>", posizione + 2);
      if (fine < 0) throw errore(posizione, "un'istruzione <? non è chiusa");
      if (/^<\?xml[\s?]/i.test(testo.slice(posizione, posizione + 6))) {
        throw errore(posizione, "la dichiarazione <?xml ...?> può stare solo all'inizio del file");
      }
      posizione = fine + 2;
      continue;
    }
    if (testo.startsWith("</", posizione)) {
      CHIUSURA.lastIndex = posizione;
      const chiusura = CHIUSURA.exec(testo);
      if (!chiusura) throw errore(posizione, "un tag di chiusura è scritto male");
      const nome = chiusura[1] ?? "";
      const aperto = pila.pop();
      if (!aperto) throw errore(posizione, `c'è la chiusura di ${nome} senza la sua apertura`);
      if (aperto.nome !== nome) {
        throw errore(posizione, `l'elemento ${aperto.nome} aperto alla riga ${aperto.riga} è chiuso come ${nome}`);
      }
      ambiti.pop();
      posizione = CHIUSURA.lastIndex;
      continue;
    }

    // Un tag di apertura.
    if (pila.length === 0 && radice) throw errore(posizione, "c'è altro testo dopo la fine del documento");
    const riga = rigaDi(posizione);
    NOME.lastIndex = posizione + 1;
    const nomeTrovato = NOME.exec(testo);
    if (!nomeTrovato) throw errore(posizione, "c'è un carattere < che andava scritto &lt;");
    const nome = nomeTrovato[0];
    let cursore = NOME.lastIndex;
    let autochiuso = false;
    const grezzi: { nome: string; valore: string; posizione: number }[] = [];
    for (;;) {
      FINE_TAG.lastIndex = cursore;
      const fine = FINE_TAG.exec(testo);
      if (fine) {
        autochiuso = fine[1] === "/";
        cursore = FINE_TAG.lastIndex;
        break;
      }
      ATTRIBUTO.lastIndex = cursore;
      const attributo = ATTRIBUTO.exec(testo);
      if (!attributo) throw errore(cursore, `il tag ${nome} è scritto male`);
      const nomeAttributo = attributo[1] ?? "";
      const valore = attributo[2] ?? attributo[3] ?? "";
      if (!NOME_INTERO.test(nomeAttributo)) throw errore(cursore, `il nome di attributo «${nomeAttributo}» non è valido`);
      if (grezzi.some((gia) => gia.nome === nomeAttributo)) throw errore(cursore, `l'attributo ${nomeAttributo} è ripetuto`);
      if (valore.includes("<")) throw errore(cursore, `il valore dell'attributo ${nomeAttributo} contiene <`);
      grezzi.push({ nome: nomeAttributo, valore: risolvi(valore.replace(/\r\n|[\t\n\r]/g, " "), cursore), posizione: cursore });
      cursore = ATTRIBUTO.lastIndex;
    }

    // I namespace: le dichiarazioni valgono per l'elemento e per i suoi discendenti.
    const ambitoPadre = ambiti[ambiti.length - 1] ?? new Map<string, string>();
    let ambito = ambitoPadre;
    for (const grezzo of grezzi) {
      if (grezzo.nome !== "xmlns" && !grezzo.nome.startsWith("xmlns:")) continue;
      if (ambito === ambitoPadre) ambito = new Map(ambitoPadre);
      ambito.set(grezzo.nome === "xmlns" ? "" : grezzo.nome.slice(6), grezzo.valore);
    }
    const risolviPrefisso = (prefisso: string, di: string, dove: number): string => {
      const namespace = ambito.get(prefisso);
      if (namespace === undefined || namespace === "") throw errore(dove, `il prefisso ${prefisso} di ${di} non è dichiarato`);
      return namespace;
    };
    const { prefisso, locale } = dividiNome(nome);
    const namespacePredefinito = ambito.get("");
    const nodo: Nodo = {
      nome,
      locale,
      namespace: prefisso !== undefined ? risolviPrefisso(prefisso, locale, posizione) : namespacePredefinito || undefined,
      attributi: grezzi.map((grezzo) => {
        const diviso = dividiNome(grezzo.nome);
        const dichiarazione = grezzo.nome === "xmlns" || diviso.prefisso === "xmlns";
        return {
          nome: grezzo.nome,
          locale: diviso.locale,
          namespace:
            dichiarazione || diviso.prefisso === undefined ? undefined : risolviPrefisso(diviso.prefisso, grezzo.nome, grezzo.posizione),
          valore: grezzo.valore,
        };
      }),
      figli: [],
      testo: "",
      riga,
    };

    const padre = pila[pila.length - 1];
    if (padre) padre.figli.push(nodo);
    else radice = nodo;
    if (!autochiuso) {
      pila.push(nodo);
      ambiti.push(ambito);
    }
    posizione = cursore;
  }

  const nonChiuso = pila[pila.length - 1];
  if (nonChiuso) {
    throw errore(testo.length, `il file finisce prima della chiusura di ${nonChiuso.nome}, aperto alla riga ${nonChiuso.riga}`);
  }
  if (!radice) throw errore(testo.length, "il documento non contiene nessun elemento");
  return radice;
}

// ---------------------------------------------------------------------------------------------
// I tipi dei valori (dallo schema 1.2.3)
// ---------------------------------------------------------------------------------------------

/** Di chi si parla nel messaggio: «CAP» e «di CAP», o «l'attributo versione» e «dell'attributo versione». */
interface Soggetto {
  nome: string;
  di: string;
}

/** Controlla un valore: null se va bene, altrimenti la frase che spiega il problema. */
type Controllo = (valore: string, soggetto: Soggetto) => string | null;

/** Come lo schema tratta gli spazi prima di controllare: come sono, tab e a capo come spazi, o compressi. */
type Spazi = "preserva" | "sostituisci" | "comprimi";

function applicaSpazi(valore: string, spazi: Spazi): string {
  if (spazi === "preserva") return valore;
  const sostituito = valore.replace(/[\t\n\r]/g, " ");
  return spazi === "sostituisci" ? sostituito : sostituito.replace(/ +/g, " ").trim();
}

function mostra(valore: string): string {
  const caratteri = [...valore];
  return caratteri.length > 60 ? `${caratteri.slice(0, 57).join("")}...` : valore;
}

const ALFABETI = {
  base: { limite: 0x7f, spiegazione: "qui vanno solo lettere senza accenti, cifre e simboli semplici" },
  latino: { limite: 0xff, spiegazione: "qui vanno solo lettere latine (anche accentate), cifre e simboli comuni" },
  libero: { limite: Number.POSITIVE_INFINITY, spiegazione: "" },
} as const;

function stringa(minimo: number, massimo: number, alfabeto: keyof typeof ALFABETI, spazi: Spazi = "sostituisci"): Controllo {
  return (grezzo, soggetto) => {
    const caratteri = [...applicaSpazi(grezzo, spazi)];
    const { limite, spiegazione } = ALFABETI[alfabeto];
    const estranei = [...new Set(caratteri.filter((carattere) => (carattere.codePointAt(0) ?? 0) > limite))];
    if (estranei.length > 0) {
      const elenco = estranei.slice(0, 5).map((carattere) => `«${carattere}»`).join(", ");
      return `${soggetto.nome} contiene caratteri non ammessi (${elenco}): ${spiegazione}.`;
    }
    if (caratteri.length > massimo) return `${soggetto.nome} ha ${caratteri.length} caratteri: il massimo è ${massimo}.`;
    if (caratteri.length === 0) return `il valore ${soggetto.di} è vuoto.`;
    if (caratteri.length < minimo) return `${soggetto.nome} ha ${caratteri.length} caratteri: il minimo è ${minimo}.`;
    return null;
  };
}

function formato(regola: RegExp, descrizione: string, spazi: Spazi = "preserva"): Controllo {
  return (grezzo, soggetto) =>
    regola.test(applicaSpazi(grezzo, spazi))
      ? null
      : `il valore «${mostra(grezzo)}» ${soggetto.di} non ha il formato richiesto (${descrizione}).`;
}

function valori(ammessi: readonly string[]): Controllo {
  return (grezzo, soggetto) =>
    ammessi.includes(grezzo) ? null : `il valore «${mostra(grezzo)}» ${soggetto.di} non è tra quelli ammessi (${ammessi.join(", ")}).`;
}

function decimale(regola: RegExp, atteso: string, massimo?: number): Controllo {
  return (grezzo, soggetto) => {
    const valore = applicaSpazi(grezzo, "comprimi");
    if (!regola.test(valore)) return `il valore «${mostra(grezzo)}» ${soggetto.di} non è valido: serve ${atteso}.`;
    if (massimo !== undefined && Number(valore) > massimo) {
      return `il valore «${valore}» ${soggetto.di} supera il massimo ammesso (${massimo.toFixed(2)}).`;
    }
    return null;
  };
}

function intero(minimo: number, massimo: number): Controllo {
  return (grezzo, soggetto) => {
    const valore = applicaSpazi(grezzo, "comprimi");
    if (!/^[+-]?[0-9]+$/.test(valore)) {
      return `il valore «${mostra(grezzo)}» ${soggetto.di} non è valido: serve un numero intero da ${minimo} a ${massimo}.`;
    }
    const numero = Number(valore);
    if (numero < minimo) return `il valore «${valore}» ${soggetto.di} è sotto il minimo ammesso (${minimo}).`;
    if (numero > massimo) return `il valore «${valore}» ${soggetto.di} supera il massimo ammesso (${massimo}).`;
    return null;
  };
}

function giorniDelMese(anno: number, mese: number): number {
  if (mese === 2) return (anno % 4 === 0 && anno % 100 !== 0) || anno % 400 === 0 ? 29 : 28;
  return [4, 6, 9, 11].includes(mese) ? 30 : 31;
}

/** Una data dello schema (xs:date): AAAA-MM-GG, con un fuso orario facoltativo come lo ammette lo schema. */
function data(minima?: string): Controllo {
  return (grezzo, soggetto) => {
    const valore = applicaSpazi(grezzo, "comprimi");
    const parti = /^([0-9]{4})-([0-9]{2})-([0-9]{2})(?:Z|[+-](?:(?:0[0-9]|1[0-3]):[0-5][0-9]|14:00))?$/.exec(valore);
    const anno = Number(parti?.[1]);
    const mese = Number(parti?.[2]);
    const giorno = Number(parti?.[3]);
    if (!parti || anno < 1 || mese < 1 || mese > 12 || giorno < 1 || giorno > giorniDelMese(anno, mese)) {
      const dal = minima ? ` dal ${minima.slice(0, 4)} in poi` : "";
      return `il valore «${mostra(grezzo)}» ${soggetto.di} non è valido: serve una data AAAA-MM-GG${dal}.`;
    }
    if (minima && valore.slice(0, 10) < minima) return `il valore «${valore}» ${soggetto.di} è sotto il minimo ammesso (${minima}).`;
    return null;
  };
}

/** I codici da prefisso+inizio a prefisso+fine, con due cifre: codici("MP", 1, 3) = MP01, MP02, MP03. */
function codici(prefisso: string, inizio: number, fine: number): string[] {
  return Array.from({ length: fine - inizio + 1 }, (_, i) => `${prefisso}${String(inizio + i).padStart(2, "0")}`);
}

// Gli elenchi dello schema, che comprendono anche codici che il gestionale non usa o che lo SDI
// non accetta più (per esempio le nature generiche N2, N3, N6): qui si ricalca lo schema.
const TIPI_DOCUMENTO = [...codici("TD", 1, 6), ...codici("TD", 16, 29)];
const REGIMI = codici("RF", 1, 20).filter((codice) => codice !== "RF03");
const NATURE = [
  "N1", "N2", "N2.1", "N2.2", "N3", "N3.1", "N3.2", "N3.3", "N3.4", "N3.5", "N3.6",
  "N4", "N5", "N6", "N6.1", "N6.2", "N6.3", "N6.4", "N6.5", "N6.6", "N6.7", "N6.8", "N6.9", "N7",
];
const CAUSALI = "A B C D E G H I L M N O P Q R S T U V W X Y Z L1 M1 M2 O1 V1 ZO".split(" ");

const BASE = (massimo: number) => stringa(1, massimo, "base");
const LATINO = (massimo: number) => stringa(1, massimo, "latino");
const SIGLA = formato(/^[A-Z]{2}$/, "2 lettere maiuscole");
const CINQUE_CIFRE = formato(/^[0-9]{5}$/, "5 cifre");
const IMPORTO = decimale(/^-?[0-9]{1,11}\.[0-9]{2}$/, "un importo con il punto e due decimali, per esempio 1250.00");
const IMPORTO_8 = decimale(/^-?[0-9]{1,11}\.[0-9]{2,8}$/, "un importo con il punto e da 2 a 8 decimali, per esempio 12.50");
const ALIQUOTA = decimale(/^[0-9]{1,3}\.[0-9]{2}$/, "una percentuale con il punto e due decimali, per esempio 22.00", 100);
const QUANTITA = decimale(/^[0-9]{1,12}\.[0-9]{2,8}$/, "una quantità positiva con il punto e da 2 a 8 decimali, per esempio 1.00");
const DATA = data();
const CODICE_FISCALE = formato(/^[A-Z0-9]{11,16}$/, "da 11 a 16 lettere maiuscole e cifre");
const TELEFONO = stringa(5, 12, "base");
const TITOLO = stringa(2, 10, "base", "comprimi");
const PARTE_EMAIL = "[!#-'*+/-9=?A-Z^-~-]+(?:\\.[!#-'*+/-9=?A-Z^-~-]+)*";
const EMAIL_PEC: Controllo = (grezzo, soggetto) => {
  const valore = applicaSpazi(grezzo, "comprimi");
  if ([...valore].length > 256) return `${soggetto.nome} ha ${[...valore].length} caratteri: il massimo è 256.`;
  const regola = new RegExp(`^${PARTE_EMAIL}@(?:${PARTE_EMAIL}|\\[[\\t -Z^-~]*\\])$`);
  return regola.test(valore) ? null : `il valore «${mostra(grezzo)}» ${soggetto.di} non ha il formato richiesto (un indirizzo email).`;
};
const EMAIL_CONTATTI: Controllo = (grezzo, soggetto) => {
  const lunghezza = [...grezzo].length;
  if (lunghezza > 256) return `${soggetto.nome} ha ${lunghezza} caratteri: il massimo è 256.`;
  if (lunghezza < 7) return `${soggetto.nome} ha ${lunghezza} caratteri: il minimo è 7.`;
  return /^.+@.+[.]+.+$/.test(grezzo) ? null : `il valore «${mostra(grezzo)}» ${soggetto.di} non ha il formato richiesto (un indirizzo email).`;
};

// ---------------------------------------------------------------------------------------------
// La struttura (dallo schema 1.2.3)
// ---------------------------------------------------------------------------------------------

/** Un valore semplice, un elemento composto (nome del modello) o null: contenuto non controllato. */
type Tipo = Controllo | string | null;

interface Voce {
  nome: string;
  tipo: Tipo;
  minimo: number;
  massimo: number;
}

const uno = (nome: string, tipo: Tipo): Voce => ({ nome, tipo, minimo: 1, massimo: 1 });
const forse = (nome: string, tipo: Tipo): Voce => ({ nome, tipo, minimo: 0, massimo: 1 });
const molti = (nome: string, tipo: Tipo, minimo = 0): Voce => ({ nome, tipo, minimo, massimo: Number.POSITIVE_INFINITY });

// Ogni modello è la sequenza dello schema, nell'ordine dello schema.
const MODELLI: Record<string, readonly Voce[]> = {
  FatturaElettronica: [uno("FatturaElettronicaHeader", "Header"), molti("FatturaElettronicaBody", "Body", 1), forse("ds:Signature", null)],
  Header: [
    uno("DatiTrasmissione", "DatiTrasmissione"),
    uno("CedentePrestatore", "CedentePrestatore"),
    forse("RappresentanteFiscale", null),
    uno("CessionarioCommittente", "CessionarioCommittente"),
    forse("TerzoIntermediarioOSoggettoEmittente", null),
    forse("SoggettoEmittente", valori(["CC", "TZ"])),
  ],
  DatiTrasmissione: [
    uno("IdTrasmittente", "IdFiscale"),
    uno("ProgressivoInvio", BASE(10)),
    uno("FormatoTrasmissione", valori(["FPA12", "FPR12"])),
    uno("CodiceDestinatario", formato(/^[A-Z0-9]{6,7}$/, "7 caratteri tra lettere maiuscole e cifre")),
    forse("ContattiTrasmittente", "ContattiTrasmittente"),
    forse("PECDestinatario", EMAIL_PEC),
  ],
  IdFiscale: [uno("IdPaese", SIGLA), uno("IdCodice", stringa(1, 28, "libero", "preserva"))],
  ContattiTrasmittente: [forse("Telefono", TELEFONO), forse("Email", EMAIL_CONTATTI)],
  CedentePrestatore: [
    uno("DatiAnagrafici", "DatiAnagraficiCedente"),
    uno("Sede", "Indirizzo"),
    forse("StabileOrganizzazione", "Indirizzo"),
    forse("IscrizioneREA", "IscrizioneREA"),
    forse("Contatti", "Contatti"),
    forse("RiferimentoAmministrazione", BASE(20)),
  ],
  DatiAnagraficiCedente: [
    uno("IdFiscaleIVA", "IdFiscale"),
    forse("CodiceFiscale", CODICE_FISCALE),
    uno("Anagrafica", "Anagrafica"),
    forse("AlboProfessionale", LATINO(60)),
    forse("ProvinciaAlbo", SIGLA),
    forse("NumeroIscrizioneAlbo", BASE(60)),
    forse("DataIscrizioneAlbo", DATA),
    uno("RegimeFiscale", valori(REGIMI)),
  ],
  // Nello schema è una scelta (Denominazione oppure Nome e Cognome): qui la sequenza, più controllaAnagrafica.
  Anagrafica: [
    forse("Denominazione", LATINO(80)),
    forse("Nome", LATINO(60)),
    forse("Cognome", LATINO(60)),
    forse("Titolo", TITOLO),
    forse("CodEORI", stringa(13, 17, "libero", "preserva")),
  ],
  Indirizzo: [
    uno("Indirizzo", LATINO(60)),
    forse("NumeroCivico", BASE(8)),
    uno("CAP", CINQUE_CIFRE),
    uno("Comune", LATINO(60)),
    forse("Provincia", SIGLA),
    uno("Nazione", SIGLA),
  ],
  IscrizioneREA: [
    uno("Ufficio", SIGLA),
    uno("NumeroREA", BASE(20)),
    forse("CapitaleSociale", IMPORTO),
    forse("SocioUnico", valori(["SU", "SM"])),
    uno("StatoLiquidazione", valori(["LS", "LN"])),
  ],
  Contatti: [forse("Telefono", TELEFONO), forse("Fax", TELEFONO), forse("Email", EMAIL_CONTATTI)],
  CessionarioCommittente: [
    uno("DatiAnagrafici", "DatiAnagraficiCessionario"),
    uno("Sede", "Indirizzo"),
    forse("StabileOrganizzazione", "Indirizzo"),
    forse("RappresentanteFiscale", null),
  ],
  DatiAnagraficiCessionario: [forse("IdFiscaleIVA", "IdFiscale"), forse("CodiceFiscale", CODICE_FISCALE), uno("Anagrafica", "Anagrafica")],
  Body: [
    uno("DatiGenerali", "DatiGenerali"),
    uno("DatiBeniServizi", "DatiBeniServizi"),
    forse("DatiVeicoli", null),
    molti("DatiPagamento", "DatiPagamento"),
    molti("Allegati", null),
  ],
  DatiGenerali: [
    uno("DatiGeneraliDocumento", "DatiGeneraliDocumento"),
    molti("DatiOrdineAcquisto", "DocumentoCorrelato"),
    molti("DatiContratto", "DocumentoCorrelato"),
    molti("DatiConvenzione", "DocumentoCorrelato"),
    molti("DatiRicezione", "DocumentoCorrelato"),
    molti("DatiFattureCollegate", "DocumentoCorrelato"),
    molti("DatiSAL", null),
    molti("DatiDDT", null),
    forse("DatiTrasporto", null),
    forse("FatturaPrincipale", null),
  ],
  DatiGeneraliDocumento: [
    uno("TipoDocumento", valori(TIPI_DOCUMENTO)),
    uno("Divisa", formato(/^[A-Z]{3}$/, "3 lettere maiuscole, per esempio EUR")),
    uno("Data", data("1970-01-01")),
    uno("Numero", BASE(20)),
    molti("DatiRitenuta", "DatiRitenuta"),
    forse("DatiBollo", "DatiBollo"),
    molti("DatiCassaPrevidenziale", null),
    molti("ScontoMaggiorazione", null),
    forse("ImportoTotaleDocumento", IMPORTO),
    forse("Arrotondamento", IMPORTO),
    molti("Causale", LATINO(200)),
    forse("Art73", valori(["SI"])),
  ],
  DatiRitenuta: [
    uno("TipoRitenuta", valori(codici("RT", 1, 6))),
    uno("ImportoRitenuta", IMPORTO),
    uno("AliquotaRitenuta", ALIQUOTA),
    uno("CausalePagamento", valori(CAUSALI)),
  ],
  DatiBollo: [uno("BolloVirtuale", valori(["SI"])), forse("ImportoBollo", IMPORTO)],
  DocumentoCorrelato: [
    molti("RiferimentoNumeroLinea", intero(1, 9999)),
    uno("IdDocumento", BASE(20)),
    forse("Data", DATA),
    forse("NumItem", BASE(20)),
    forse("CodiceCommessaConvenzione", LATINO(100)),
    forse("CodiceCUP", BASE(15)),
    forse("CodiceCIG", BASE(15)),
  ],
  DatiBeniServizi: [molti("DettaglioLinee", "DettaglioLinee", 1), molti("DatiRiepilogo", "DatiRiepilogo", 1)],
  DettaglioLinee: [
    uno("NumeroLinea", intero(1, 9999)),
    forse("TipoCessionePrestazione", valori(["SC", "PR", "AB", "AC"])),
    molti("CodiceArticolo", null),
    uno("Descrizione", LATINO(1000)),
    forse("Quantita", QUANTITA),
    forse("UnitaMisura", BASE(10)),
    forse("DataInizioPeriodo", DATA),
    forse("DataFinePeriodo", DATA),
    uno("PrezzoUnitario", IMPORTO_8),
    molti("ScontoMaggiorazione", null),
    uno("PrezzoTotale", IMPORTO_8),
    uno("AliquotaIVA", ALIQUOTA),
    forse("Ritenuta", valori(["SI"])),
    forse("Natura", valori(NATURE)),
    forse("RiferimentoAmministrazione", BASE(20)),
    molti("AltriDatiGestionali", null),
  ],
  DatiRiepilogo: [
    uno("AliquotaIVA", ALIQUOTA),
    forse("Natura", valori(NATURE)),
    forse("SpeseAccessorie", IMPORTO),
    forse("Arrotondamento", IMPORTO_8),
    uno("ImponibileImporto", IMPORTO),
    uno("Imposta", IMPORTO),
    forse("EsigibilitaIVA", valori(["D", "I", "S"])),
    forse("RiferimentoNormativo", LATINO(100)),
  ],
  DatiPagamento: [uno("CondizioniPagamento", valori(codici("TP", 1, 3))), molti("DettaglioPagamento", "DettaglioPagamento", 1)],
  DettaglioPagamento: [
    forse("Beneficiario", LATINO(200)),
    uno("ModalitaPagamento", valori(codici("MP", 1, 23))),
    forse("DataRiferimentoTerminiPagamento", DATA),
    forse("GiorniTerminiPagamento", intero(0, 999)),
    forse("DataScadenzaPagamento", DATA),
    uno("ImportoPagamento", IMPORTO),
    forse("CodUfficioPostale", BASE(20)),
    forse("CognomeQuietanzante", LATINO(60)),
    forse("NomeQuietanzante", LATINO(60)),
    forse("CFQuietanzante", formato(/^[A-Z0-9]{16}$/, "16 lettere maiuscole e cifre")),
    forse("TitoloQuietanzante", TITOLO),
    forse("IstitutoFinanziario", LATINO(80)),
    forse("IBAN", formato(/^[a-zA-Z]{2}[0-9]{2}[a-zA-Z0-9]{11,30}$/, "un IBAN senza spazi")),
    forse("ABI", CINQUE_CIFRE),
    forse("CAB", CINQUE_CIFRE),
    forse("BIC", formato(/^[A-Z]{6}[A-Z2-9][A-NP-Z0-9](?:[A-Z0-9]{3})?$/, "un codice BIC")),
    forse("ScontoPagamentoAnticipato", IMPORTO),
    forse("DataLimitePagamentoAnticipato", DATA),
    forse("PenalitaPagamentiRitardati", IMPORTO),
    forse("DataDecorrenzaPenale", DATA),
    forse("CodicePagamento", BASE(60)),
  ],
};

// ---------------------------------------------------------------------------------------------
// Il controllo
// ---------------------------------------------------------------------------------------------

const elemento = (nome: string): Soggetto => ({ nome, di: `di ${nome}` });

/** Le dichiarazioni di namespace e gli attributi xsi: (schemaLocation...) sono sempre ammessi. */
function attributoDiServizio(attributo: Attributo): boolean {
  return attributo.nome === "xmlns" || attributo.nome.startsWith("xmlns:") || attributo.namespace === NAMESPACE_XSI;
}

function controllaAttributi(nodo: Nodo, errori: string[]): void {
  for (const attributo of nodo.attributi) {
    if (!attributoDiServizio(attributo)) errori.push(`Riga ${nodo.riga}: l'attributo ${attributo.nome} non è ammesso in ${nodo.locale}.`);
  }
}

/** Il nome con cui un figlio compare nei modelli; gli elementi interni della fattura non hanno namespace. */
function nomeNelModello(nodo: Nodo): string {
  if (nodo.namespace === undefined) return nodo.locale;
  if (nodo.namespace === NAMESPACE_FIRMA) return `ds:${nodo.locale}`;
  return `{${nodo.namespace}}${nodo.locale}`;
}

/** Che cosa può venire a questo punto della sequenza, per il messaggio d'errore. */
function attesi(voci: readonly Voce[], conteggi: number[], indice: number): string {
  const nomi: string[] = [];
  for (let k = indice; k < voci.length; k++) {
    const voce = voci[k];
    if (!voce) break;
    const conteggio = conteggi[k] ?? 0;
    if (conteggio < voce.massimo) nomi.push(voce.nome.replace(/^ds:/, ""));
    if (conteggio < voce.minimo) break;
  }
  if (nomi.length === 0) return "";
  return nomi.length === 1 ? `: qui va ${nomi[0]}` : `: qui va uno tra ${nomi.join(", ")}`;
}

function elencoNomi(nomi: string[]): string {
  return nomi.length <= 1 ? (nomi[0] ?? "") : `${nomi.slice(0, -1).join(", ")} e ${nomi[nomi.length - 1]}`;
}

/** Ordine e numero dei figli secondo la sequenza dello schema; come lo schema, si ferma al primo errore. */
function controllaSequenza(nodo: Nodo, voci: readonly Voce[], errori: string[]): void {
  if (/\S/.test(nodo.testo)) {
    errori.push(`Riga ${nodo.riga}: ${nodo.locale} non può contenere testo, solo altri elementi.`);
    return;
  }
  const conteggi = voci.map(() => 0);
  let indice = 0;
  for (const figlio of nodo.figli) {
    if (figlio.namespace !== undefined && figlio.namespace !== NAMESPACE_FIRMA) {
      errori.push(
        `Riga ${figlio.riga}: l'elemento ${figlio.locale} ha il namespace ${figlio.namespace}: gli elementi interni della fattura vanno scritti senza namespace.`,
      );
      return;
    }
    const nome = nomeNelModello(figlio);
    let trovato = -1;
    for (let k = indice; k < voci.length; k++) {
      const voce = voci[k];
      if (!voce) break;
      const conteggio = conteggi[k] ?? 0;
      if (voce.nome === nome && conteggio < voce.massimo) {
        trovato = k;
        break;
      }
      // Un elemento obbligatorio non ancora visto non si può saltare.
      if (conteggio < voce.minimo) break;
    }
    const voce = voci[trovato];
    if (!voce) {
      errori.push(`Riga ${figlio.riga}: l'elemento ${figlio.locale} non è previsto in questa posizione${attesi(voci, conteggi, indice)}.`);
      return;
    }
    conteggi[trovato] = (conteggi[trovato] ?? 0) + 1;
    indice = trovato;
    controllaNodo(figlio, voce.tipo, errori);
  }
  const mancanti = voci.filter((voce, k) => (conteggi[k] ?? 0) < voce.minimo).map((voce) => voce.nome);
  if (mancanti.length > 0) {
    errori.push(`Riga ${nodo.riga}: in ${nodo.locale} ${mancanti.length === 1 ? "manca" : "mancano"} ${elencoNomi(mancanti)}.`);
  }
}

/** La scelta dello schema: Denominazione, oppure Nome e Cognome. */
function controllaAnagrafica(nodo: Nodo, errori: string[]): void {
  const ha = (nome: string) => nodo.figli.some((figlio) => figlio.namespace === undefined && figlio.locale === nome);
  const denominazione = ha("Denominazione");
  const nome = ha("Nome");
  const cognome = ha("Cognome");
  if (denominazione && (nome || cognome)) {
    errori.push(`Riga ${nodo.riga}: in Anagrafica va la Denominazione oppure Nome e Cognome, non entrambi.`);
  } else if (!denominazione && !nome && !cognome) {
    errori.push(`Riga ${nodo.riga}: in Anagrafica manca la Denominazione (oppure Nome e Cognome).`);
  } else if (!denominazione && (!nome || !cognome)) {
    errori.push(`Riga ${nodo.riga}: in Anagrafica manca ${nome ? "Cognome" : "Nome"}.`);
  }
}

function controllaNodo(nodo: Nodo, tipo: Tipo, errori: string[]): void {
  if (tipo === null) return;
  controllaAttributi(nodo, errori);
  if (typeof tipo === "string") {
    const voci = MODELLI[tipo];
    if (!voci) return;
    const prima = errori.length;
    controllaSequenza(nodo, voci, errori);
    if (tipo === "Anagrafica" && errori.length === prima) controllaAnagrafica(nodo, errori);
    return;
  }
  if (nodo.figli.length > 0) {
    errori.push(`Riga ${nodo.riga}: ${nodo.locale} deve contenere solo un valore, non altri elementi.`);
    return;
  }
  const problema = tipo(nodo.testo, elemento(nodo.locale));
  if (problema) errori.push(`Riga ${nodo.riga}: ${problema}`);
}

function controllaRadice(radice: Nodo, errori: string[]): void {
  if (radice.locale !== "FatturaElettronica" || radice.namespace !== NAMESPACE_FATTURAPA) {
    errori.push(
      `Riga ${radice.riga}: il documento non è una fattura elettronica: l'elemento principale ${radice.locale} non è FatturaElettronica con il namespace previsto.`,
    );
    return;
  }
  const attributiRadice: Record<string, Controllo> = { versione: valori(["FPA12", "FPR12"]), SistemaEmittente: BASE(10) };
  for (const attributo of radice.attributi) {
    if (attributoDiServizio(attributo)) continue;
    const controllo = attributo.namespace === undefined ? attributiRadice[attributo.locale] : undefined;
    if (!controllo) {
      errori.push(`Riga ${radice.riga}: l'attributo ${attributo.nome} non è ammesso in FatturaElettronica.`);
      continue;
    }
    const soggetto = {
      nome: `l'attributo ${attributo.locale} di FatturaElettronica`,
      di: `dell'attributo ${attributo.locale} di FatturaElettronica`,
    };
    const problema = controllo(attributo.valore, soggetto);
    if (problema) errori.push(`Riga ${radice.riga}: ${problema}`);
  }
  if (!radice.attributi.some((attributo) => attributo.namespace === undefined && attributo.locale === "versione")) {
    errori.push(`Riga ${radice.riga}: all'elemento FatturaElettronica manca l'attributo versione.`);
  }
  const voci = MODELLI.FatturaElettronica;
  if (voci) controllaSequenza(radice, voci, errori);
}

/**
 * Controllo strutturale di una fattura FPR12, senza lo schema XSD: ben formata, radice, ordine e
 * numero degli elementi, formato dei valori. Gli errori hanno lo stesso stile di validaFatturaPA.
 */
export function validazioneStrutturale(xml: string): { valida: boolean; errori: string[] } {
  let radice: Nodo;
  try {
    radice = leggiXml(xml);
  } catch (errore) {
    if (errore instanceof XmlMalformato) {
      return { valida: false, errori: [`Riga ${errore.riga}: il file non è un XML ben formato (${errore.message}).`] };
    }
    throw errore;
  }
  const errori: string[] = [];
  controllaRadice(radice, errori);
  return { valida: errori.length === 0, errori };
}
