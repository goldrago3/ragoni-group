// Dal modello della fattura ai dati pronti per l'XML: controlli, normalizzazione e conti.
// Gli errori si raccolgono tutti insieme, così il gestionale li mostra in una volta sola; dopo questi
// controlli l'XML generato rispetta lo schema e le regole dello SDI più comuni (Allegato A).

import {
  codiceFiscaleValido,
  emailContattiValida,
  ibanValido,
  identificativoIvaEstero,
  normalizzaIban,
  normalizzaPartitaIva,
  partitaIvaValida,
  pecValida,
  strutturaCodiceFiscaleValida,
} from "./identificativi";
import {
  arrotonda,
  decimaliUsati,
  euro,
  formatta,
  formattaEuro,
  leggiImporto,
  MASSIMO_IMPORTO,
  percentualeAlCentesimo,
  prodottoAlCentesimo,
} from "./importi";
import { accorcia, descriviCarattere, dividiTesto, maiuscola, pulisciTesto, Segnalazioni } from "./testo";
import {
  CAUSALI_PAGAMENTO,
  CONDIZIONI_PAGAMENTO,
  MODALITA_PAGAMENTO,
  NATURE,
  REGIMI_FISCALI,
  TIPI_DOCUMENTO,
  TIPI_RITENUTA,
  type Cedente,
  type CausalePagamento,
  type Cliente,
  type CondizioniPagamento,
  type EsigibilitaIva,
  type FatturaAttiva,
  type Importo,
  type Indirizzo,
  type ModalitaPagamento,
  type Natura,
  type OpzioniGenerazione,
  type RegimeFiscale,
  type Segnalazione,
  type TipoDocumento,
  type TipoRitenuta,
} from "./tipi";

export interface IndirizzoPronto {
  indirizzo: string;
  numeroCivico?: string;
  cap: string;
  comune: string;
  provincia?: string;
  nazione: string;
}

export interface CedentePronto {
  denominazione: string;
  partitaIva: string;
  codiceFiscale?: string;
  regimeFiscale: RegimeFiscale;
  sede: IndirizzoPronto;
  rea?: {
    ufficio: string;
    numero: string;
    capitaleSociale?: bigint;
    socioUnico?: "SU" | "SM";
    statoLiquidazione: "LS" | "LN";
  };
  contatti?: { telefono?: string; email?: string };
}

export interface ClientePronto {
  idFiscaleIva?: { paese: string; codice: string };
  codiceFiscale?: string;
  denominazione?: string;
  nome?: string;
  cognome?: string;
  sede: IndirizzoPronto;
}

/** Un blocco AltriDatiGestionali della riga (per esempio la dichiarazione d'intento). */
export interface AltroDatoGestionale {
  tipoDato: string;
  riferimentoTesto?: string;
  riferimentoData?: string;
}

export interface RigaPronta {
  numero: number;
  descrizione: string;
  quantita?: bigint;
  unitaMisura?: string;
  periodo?: { dal: string; al: string };
  prezzoUnitario: bigint;
  prezzoTotale: bigint;
  aliquota: bigint;
  natura?: Natura;
  ritenuta: boolean;
  altriDati: AltroDatoGestionale[];
}

export interface RiepilogoPronto {
  aliquota: bigint;
  natura?: Natura;
  riferimentoNormativo?: string;
  imponibile: bigint;
  imposta: bigint;
  esigibilita?: EsigibilitaIva;
}

export interface DettaglioPagamentoPronto {
  modalita: ModalitaPagamento;
  scadenza?: string;
  importo: bigint;
  iban?: string;
  istitutoFinanziario?: string;
  beneficiario?: string;
}

export interface FatturaPronta {
  nomeFile: string;
  trasmissione: {
    paese: string;
    codice: string;
    progressivo: string;
    codiceDestinatario: string;
    pec?: string;
  };
  cedente: CedentePronto;
  cliente: ClientePronto;
  documento: {
    tipo: TipoDocumento;
    data: string;
    numero: string;
    causale: string[];
    ritenuta?: { tipo: TipoRitenuta; importo: bigint; aliquota: bigint; causalePagamento: CausalePagamento };
    bollo?: bigint;
    fattureCollegate: { numero: string; data?: string }[];
  };
  righe: RigaPronta[];
  riepiloghi: RiepilogoPronto[];
  pagamento?: { condizioni: CondizioniPagamento; dettagli: DettaglioPagamentoPronto[] };
  totali: {
    imponibile: bigint;
    iva: bigint;
    totale: bigint;
    ritenuta: bigint;
    /** Totale meno ritenuta e meno l'IVA in scissione dei pagamenti (la versa il cliente). */
    nettoAPagare: bigint;
    bollo: bigint;
  };
}

export interface EsitoPreparazione {
  pronta?: FatturaPronta;
  errori: Segnalazione[];
  avvisi: Segnalazione[];
}

// Bollo virtuale: 2 € sulle fatture con più di 77,47 € di operazioni senza IVA (DPR 642/72).
// Non lo pagano esportazioni, cessioni intracomunitarie e assimilate (N3.1-N3.4), il regime del
// margine (N5), l'inversione contabile (N6.x) e l'IVA assolta in altro stato UE (N7): sono
// operazioni comunque soggette a IVA o esenti da bollo per legge. Nei casi dubbi si forza con
// `bollo: "si"` o `"no"`.
const NATURE_CON_BOLLO: ReadonlySet<Natura> = new Set<Natura>(["N1", "N2.1", "N2.2", "N3.5", "N3.6", "N4"]);
export const SOGLIA_BOLLO = euro(7747, 2);
export const IMPORTO_BOLLO = euro(2);

const ALIQUOTE_ITALIANE = [euro(4), euro(5), euro(10), euro(22)];

const DATA_ISO = /^(\d{4})-(\d{2})-(\d{2})$/;

// Codici di nazione che si scrivono spesso ma non sono ISO 3166: EL è il prefisso IVA della Grecia.
const NAZIONI_SBAGLIATE = new Map([
  ["EL", "per la Grecia si usa GR (EL è solo il prefisso della partita IVA)"],
  ["UK", "per il Regno Unito si usa GB"],
]);

// Il protocollo della ricevuta di una dichiarazione d'intento: 17 cifre, «-» o «/», 6 cifre.
const PROTOCOLLO_INTENTO = /^\d{17}[-/]\d{6}$/;

/** Il valore è una chiave dell'elenco di codici (senza passare dal prototipo). */
function inElenco<T extends string>(valore: unknown, elenco: Readonly<Record<T, string>>): valore is T {
  return typeof valore === "string" && Object.hasOwn(elenco, valore);
}

/**
 * Un testo facoltativo che arriva dal database o da un modulo: undefined se manca; se c'è ma non è
 * un testo (un numero, un oggetto) è un errore sul campo, invece di un'eccezione più avanti.
 */
function testoFacoltativo(valore: unknown, campo: string, etichetta: string, s: Segnalazioni): string | undefined {
  if (valore === undefined || valore === null) return undefined;
  if (typeof valore === "string") return valore;
  s.errore(campo, `${maiuscola(etichetta)} deve essere un testo.`);
  return undefined;
}

/** Il valore c'è ma non è un testo: l'errore l'ha già segnalato testoFacoltativo. */
function nonTesto(valore: unknown): boolean {
  return valore !== undefined && valore !== null && typeof valore !== "string";
}

/** La data di oggi in Italia (AAAA-MM-GG): è quella con cui lo SDI confronta la data della fattura. */
export function oggiInItalia(adesso: Date): string {
  const parti = new Intl.DateTimeFormat("it-IT", { timeZone: "Europe/Rome", year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(adesso);
  const parte = (tipo: Intl.DateTimeFormatPartTypes) => parti.find((voce) => voce.type === tipo)?.value ?? "";
  return `${parte("year")}-${parte("month")}-${parte("day")}`;
}

/**
 * I caratteri invisibili o di controllo di un valore (al massimo cinque), nominati col loro codice
 * («U+0001»), o undefined se non ce ne sono. Arrivano copiando da altri programmi: nei messaggi non
 * si vedrebbero, e alcuni in un XML non possono stare.
 */
function caratteriInvisibili(valore: string): string | undefined {
  // Solo l'inizio: un valore così lungo è comunque sbagliato, e il problema si trova lì.
  const trovati = [...new Set([...valore.slice(0, 600)].filter((carattere) => /^\p{C}$/u.test(carattere)))];
  if (trovati.length === 0) return undefined;
  return trovati
    .slice(0, 5)
    .map((carattere) => `«${descriviCarattere(carattere)}»`)
    .join(", ");
}

/**
 * Controlla un indirizzo email (PEC del cliente, email della società). I caratteri invisibili o di
 * controllo si nominano uno per uno. Restituisce l'indirizzo senza spazi ai lati, o undefined se
 * manca o è sbagliato.
 */
function controllaEmail(
  valore: string | undefined,
  regola: { campo: string; etichetta: string; valida: (indirizzo: string) => boolean; suggerimento: string },
  s: Segnalazioni,
): string | undefined {
  // NFC come per gli altri testi: una lettera accentata copiata come lettera più accento torna una.
  const indirizzo = valore?.normalize("NFC").trim();
  if (!indirizzo) return undefined;
  const { campo, etichetta, valida, suggerimento } = regola;
  const invisibili = caratteriInvisibili(indirizzo);
  if (invisibili) {
    s.errore(campo, `${maiuscola(etichetta)} contiene caratteri invisibili o non ammessi (${invisibili}): riscrivila a mano invece di copiarla.`);
    return undefined;
  }
  if (!valida(indirizzo)) {
    s.errore(campo, `${maiuscola(etichetta)} «${accorcia(indirizzo)}» non è un indirizzo valido: ${suggerimento}.`);
    return undefined;
  }
  return indirizzo;
}

/** Una data AAAA-MM-GG che esiste davvero, dal 1970 in poi (limite dello schema). */
export function dataValida(valore: unknown): valore is string {
  if (typeof valore !== "string") return false;
  const parti = DATA_ISO.exec(valore);
  if (!parti) return false;
  const anno = Number(parti[1]);
  const mese = Number(parti[2]);
  const giorno = Number(parti[3]);
  const data = new Date(Date.UTC(anno, mese - 1, giorno));
  return (
    anno >= 1970 &&
    data.getUTCFullYear() === anno &&
    data.getUTCMonth() === mese - 1 &&
    data.getUTCDate() === giorno
  );
}

function leggiData(
  valore: unknown,
  campo: string,
  etichetta: string,
  s: Segnalazioni,
  obbligatoria = false,
): string | undefined {
  if (valore === undefined || valore === null || valore === "") {
    if (obbligatoria) s.errore(campo, `Manca ${etichetta}.`);
    return undefined;
  }
  if (!dataValida(valore)) {
    s.errore(campo, `${maiuscola(etichetta)} non è una data valida: «${String(valore)}». Serve AAAA-MM-GG, per esempio 2026-12-07.`);
    return undefined;
  }
  return valore;
}

interface RegolaNumero {
  campo: string;
  etichetta: string;
  /** Decimali ammessi al massimo. */
  decimali: number;
  obbligatorio?: boolean;
  /** "positivo": maggiore di zero; "nonNegativo": zero o più. */
  segno?: "positivo" | "nonNegativo";
  /** Limite (escluso) del valore assoluto. */
  limite?: bigint;
}

function leggiNumero(valore: Importo | undefined, regola: RegolaNumero, s: Segnalazioni): bigint | undefined {
  const { campo, etichetta, decimali, obbligatorio = false, segno, limite = MASSIMO_IMPORTO } = regola;
  if (valore === undefined || valore === null || valore === "") {
    if (obbligatorio) s.errore(campo, `Manca ${etichetta}.`);
    return undefined;
  }
  const unita = leggiImporto(valore);
  if (unita === null) {
    s.errore(campo, `${maiuscola(etichetta)} non è un numero valido: «${String(valore)}». Usa il punto per i decimali, per esempio 1250.50.`);
    return undefined;
  }
  if (decimaliUsati(unita) > decimali) {
    s.errore(campo, `${maiuscola(etichetta)} ha troppi decimali: «${String(valore)}», al massimo ${decimali}.`);
    return undefined;
  }
  if (segno === "positivo" && unita <= 0n) {
    s.errore(campo, `${maiuscola(etichetta)} deve essere maggiore di zero.`);
    return undefined;
  }
  if (segno === "nonNegativo" && unita < 0n) {
    s.errore(campo, `${maiuscola(etichetta)} non può essere negativo.`);
    return undefined;
  }
  if ((unita < 0n ? -unita : unita) >= limite) {
    s.errore(campo, `${maiuscola(etichetta)} è troppo grande: «${String(valore)}».`);
    return undefined;
  }
  return unita;
}

/** Lettere maiuscole e cifre senza spazi: per sigle, codici e identificativi. */
function compatta(valore: unknown): string | undefined {
  if (typeof valore !== "string") return undefined;
  const pulito = valore.replace(/\s+/g, "").toUpperCase();
  return pulito === "" ? undefined : pulito;
}

function preparaIndirizzo(
  indirizzo: Indirizzo | undefined,
  campo: string,
  di: string,
  s: Segnalazioni,
): IndirizzoPronto | undefined {
  if (!indirizzo || typeof indirizzo !== "object") {
    s.errore(campo, `Manca la sede ${di}.`);
    return undefined;
  }
  const errori = s.errori.length;
  const nazioneScritta = testoFacoltativo(indirizzo.nazione, `${campo}.nazione`, `la nazione ${di}`, s);
  const nazione = compatta(nazioneScritta);
  const nazioneSbagliata = nazione === undefined ? undefined : NAZIONI_SBAGLIATE.get(nazione);
  if (!nazione) {
    if (!nonTesto(indirizzo.nazione)) s.errore(`${campo}.nazione`, `Manca la nazione ${di} (IT per l'Italia).`);
  } else if (!/^[A-Z]{2}$/.test(nazione)) {
    s.errore(`${campo}.nazione`, `La nazione ${di} va indicata con il codice di due lettere (IT, FR, DE...): «${accorcia(nazioneScritta ?? "")}».`);
  } else if (nazioneSbagliata) {
    s.errore(`${campo}.nazione`, `La nazione ${di} «${nazione}» non è un codice di paese valido: ${nazioneSbagliata}.`);
  }
  const via = pulisciTesto(indirizzo.indirizzo, { campo: `${campo}.indirizzo`, etichetta: `l'indirizzo ${di}`, massimo: 60, obbligatorio: true }, s);
  const numeroCivico = pulisciTesto(
    indirizzo.numeroCivico,
    { campo: `${campo}.numeroCivico`, etichetta: `il numero civico ${di}`, massimo: 8, alfabeto: "base" },
    s,
  );
  let comune = pulisciTesto(indirizzo.comune, { campo: `${campo}.comune`, etichetta: `il comune ${di}`, massimo: 60, obbligatorio: true }, s);
  // Un CAP scritto come numero perderebbe lo zero iniziale (09100 → 9100): va scritto come testo.
  const capScritto = testoFacoltativo(indirizzo.cap, `${campo}.cap`, `il CAP ${di}`, s)?.trim();
  let cap = "00000";
  let provincia: string | undefined;

  if (nazione === "IT") {
    if (!capScritto) {
      if (!nonTesto(indirizzo.cap)) s.errore(`${campo}.cap`, `Manca il CAP ${di}.`);
    } else if (!/^\d{5}$/.test(capScritto)) s.errore(`${campo}.cap`, `Il CAP ${di} deve avere 5 cifre: «${accorcia(capScritto)}».`);
    else cap = capScritto;
    const provinciaScritta = testoFacoltativo(indirizzo.provincia, `${campo}.provincia`, `la provincia ${di}`, s);
    provincia = compatta(provinciaScritta);
    if (!provincia) {
      if (!nonTesto(indirizzo.provincia)) s.errore(`${campo}.provincia`, `Manca la sigla della provincia ${di} (per esempio CA).`);
    } else if (!/^[A-Z]{2}$/.test(provincia)) {
      s.errore(`${campo}.provincia`, `La provincia ${di} va indicata con la sigla di due lettere: «${accorcia(provinciaScritta ?? "")}».`);
    }
  } else if (capScritto) {
    // Per l'estero il CAP ha sempre 5 cifre: se il codice del paese è diverso si usa 00000 e il
    // codice va davanti al comune, come si fa di solito. Se insieme non stanno nei 60 caratteri
    // del comune, nel file va solo il comune: il comune è il dato che conta.
    if (/^\d{5}$/.test(capScritto)) cap = capScritto;
    else {
      const codicePostale = pulisciTesto(capScritto, { campo: `${campo}.cap`, etichetta: `il codice postale ${di}`, massimo: 60 }, s);
      if (codicePostale && comune) {
        const insieme = `${codicePostale} ${comune}`;
        if (insieme.length <= 60) comune = insieme;
        else {
          s.avviso(
            `${campo}.cap`,
            `Il codice postale ${di} («${codicePostale}») non sta nel file insieme al comune (al massimo 60 caratteri in tutto): nel file c'è solo il comune.`,
          );
        }
      }
    }
  }

  if (s.errori.length > errori || !nazione || !via || !comune) return undefined;
  return { indirizzo: via, numeroCivico, cap, comune, provincia, nazione };
}

function preparaCedente(cedente: Cedente | undefined, s: Segnalazioni): CedentePronto | undefined {
  if (!cedente || typeof cedente !== "object") {
    s.errore("cedente", "Mancano i dati della società che emette la fattura.");
    return undefined;
  }
  const errori = s.errori.length;
  const denominazione = pulisciTesto(
    cedente.denominazione,
    { campo: "cedente.denominazione", etichetta: "la denominazione della società", massimo: 80, obbligatorio: true },
    s,
  );

  const partitaIvaScritta = testoFacoltativo(cedente.partitaIva, "cedente.partitaIva", "la partita IVA della società", s);
  const partitaIva = partitaIvaScritta === undefined ? "" : normalizzaPartitaIva(partitaIvaScritta);
  if (!partitaIva) {
    if (!nonTesto(cedente.partitaIva)) s.errore("cedente.partitaIva", "Manca la partita IVA della società.");
  } else if (!/^\d{11}$/.test(partitaIva)) {
    s.errore("cedente.partitaIva", `La partita IVA della società deve avere 11 cifre: «${accorcia(partitaIvaScritta ?? "")}».`);
  } else if (!partitaIvaValida(partitaIva)) {
    s.errore("cedente.partitaIva", `La partita IVA della società «${partitaIva}» non è valida: la cifra di controllo non torna. Controlla di averla scritta bene.`);
  }

  const codiceFiscale = compatta(testoFacoltativo(cedente.codiceFiscale, "cedente.codiceFiscale", "il codice fiscale della società", s));
  if (codiceFiscale) controllaCodiceFiscale(codiceFiscale, "cedente.codiceFiscale", "della società", s);

  if (!inElenco(cedente.regimeFiscale, REGIMI_FISCALI)) {
    s.errore("cedente.regimeFiscale", `Il regime fiscale della società «${String(cedente.regimeFiscale)}» non esiste: per il regime ordinario è RF01.`);
  }

  const sede = preparaIndirizzo(cedente.sede, "cedente.sede", "della società", s);
  if (sede && sede.nazione !== "IT") s.errore("cedente.sede.nazione", "La sede della società deve essere in Italia (nazione IT).");

  let rea: CedentePronto["rea"];
  if (cedente.rea) {
    const ufficio = compatta(cedente.rea.ufficio);
    if (!ufficio || !/^[A-Z]{2}$/.test(ufficio)) {
      s.errore("cedente.rea.ufficio", "L'ufficio del REA va indicato con la sigla della provincia della Camera di commercio (per esempio CA).");
    }
    const numero = pulisciTesto(
      cedente.rea.numero,
      { campo: "cedente.rea.numero", etichetta: "il numero REA della società", massimo: 20, alfabeto: "base", obbligatorio: true },
      s,
    );
    const capitaleSociale = leggiNumero(
      cedente.rea.capitaleSociale,
      { campo: "cedente.rea.capitaleSociale", etichetta: "il capitale sociale", decimali: 2, segno: "nonNegativo" },
      s,
    );
    if (cedente.rea.socioUnico !== undefined && typeof cedente.rea.socioUnico !== "boolean") {
      s.errore("cedente.rea.socioUnico", "Socio unico va indicato con sì o no (true o false).");
    }
    if (typeof cedente.rea.inLiquidazione !== "boolean") {
      s.errore("cedente.rea.inLiquidazione", "Indica se la società è in liquidazione (true o false).");
    }
    if (ufficio && numero) {
      rea = {
        ufficio,
        numero,
        capitaleSociale,
        socioUnico: cedente.rea.socioUnico === undefined ? undefined : cedente.rea.socioUnico ? "SU" : "SM",
        statoLiquidazione: cedente.rea.inLiquidazione ? "LS" : "LN",
      };
    }
  }

  let contatti: CedentePronto["contatti"];
  if (cedente.contatti) {
    let telefono: string | undefined;
    const telefonoScritto = testoFacoltativo(cedente.contatti.telefono, "cedente.contatti.telefono", "il telefono della società", s);
    if (telefonoScritto?.trim()) {
      // Il campo ha al massimo 12 caratteri: via spazi e separatori, e il prefisso italiano se serve.
      // Restano solo cifre e +: niente caratteri che in un XML non possono stare.
      telefono = telefonoScritto.replace(/[\s./()-]/g, "");
      // Un carattere invisibile rimasto si nomina: nel messaggio il numero sembrerebbe giusto.
      const invisibili = caratteriInvisibili(telefono);
      if (invisibili) {
        s.errore("cedente.contatti.telefono", `Il telefono della società contiene caratteri invisibili o non ammessi (${invisibili}): riscrivilo a mano invece di copiarlo.`);
        telefono = undefined;
      } else {
        if (telefono.length > 12) telefono = telefono.replace(/^(\+39|0039)/, "");
        if (!/^\+?\d{5,12}$/.test(telefono) || telefono.length > 12) {
          s.errore("cedente.contatti.telefono", `Il telefono della società deve avere da 5 a 12 caratteri tra cifre e +: «${accorcia(telefonoScritto)}».`);
          telefono = undefined;
        }
      }
    }
    const email = controllaEmail(
      testoFacoltativo(cedente.contatti.email, "cedente.contatti.email", "l'email della società", s),
      {
        campo: "cedente.contatti.email",
        etichetta: "l'email della società",
        valida: emailContattiValida,
        suggerimento: "serve un indirizzo da 7 a 256 caratteri, con una sola @, un punto dopo la @ e senza spazi",
      },
      s,
    );
    if (telefono || email) contatti = { telefono, email };
  }

  if (s.errori.length > errori || !denominazione || !sede) return undefined;
  return {
    denominazione,
    partitaIva,
    codiceFiscale,
    regimeFiscale: cedente.regimeFiscale,
    sede,
    rea,
    contatti,
  };
}

function controllaCodiceFiscale(codice: string, campo: string, di: string, s: Segnalazioni): boolean {
  if (!/^[A-Z0-9]{16}$/.test(codice) && !/^\d{11}$/.test(codice)) {
    s.errore(campo, `Il codice fiscale ${di} deve avere 16 caratteri (persona) o 11 cifre (società o ente): «${accorcia(codice)}».`);
    return false;
  }
  // Due errori diversi: lettere e cifre fuori posto, o un carattere di controllo che non torna.
  if (codice.length === 16 && !strutturaCodiceFiscaleValida(codice)) {
    s.errore(
      campo,
      `Il codice fiscale ${di} «${codice}» non ha la forma di un codice fiscale: servono 6 lettere, 2 cifre, la lettera del mese, 2 cifre, una lettera e 3 cifre del comune, e il carattere di controllo. Controlla di averlo scritto bene.`,
    );
    return false;
  }
  if (!codiceFiscaleValido(codice)) {
    const controllo = codice.length === 11 ? "la cifra di controllo" : "il carattere di controllo";
    s.errore(campo, `Il codice fiscale ${di} «${codice}» non è valido: ${controllo} non torna. Controlla di averlo scritto bene.`);
    return false;
  }
  return true;
}

interface ClienteConRecapito {
  dati: ClientePronto;
  codiceDestinatario: string;
  pec?: string;
}

function preparaCliente(cliente: Cliente | undefined, s: Segnalazioni): ClienteConRecapito | undefined {
  if (!cliente || typeof cliente !== "object") {
    s.errore("cliente", "Mancano i dati del cliente.");
    return undefined;
  }
  const errori = s.errori.length;
  const denominazioneScritta = testoFacoltativo(cliente.denominazione, "cliente.denominazione", "la denominazione del cliente", s);
  const nomeScritto = testoFacoltativo(cliente.nome, "cliente.nome", "il nome del cliente", s);
  const cognomeScritto = testoFacoltativo(cliente.cognome, "cliente.cognome", "il cognome del cliente", s);
  const tipiSbagliati = s.errori.length > errori;
  const persona = Boolean(nomeScritto?.trim() || cognomeScritto?.trim());
  const societa = Boolean(denominazioneScritta?.trim());
  let denominazione: string | undefined;
  let nome: string | undefined;
  let cognome: string | undefined;
  if (persona && societa) {
    s.errore("cliente.denominazione", "Per il cliente indica la denominazione (società, ente, condominio) oppure nome e cognome (persona), non entrambi.");
  } else if (societa) {
    denominazione = pulisciTesto(denominazioneScritta, { campo: "cliente.denominazione", etichetta: "la denominazione del cliente", massimo: 80, obbligatorio: true }, s);
  } else if (persona) {
    // Un nome che non è un testo è già segnalato: niente «Manca il nome» in più.
    if (!nonTesto(cliente.nome)) {
      nome = pulisciTesto(nomeScritto, { campo: "cliente.nome", etichetta: "il nome del cliente", massimo: 60, obbligatorio: true }, s);
    }
    if (!nonTesto(cliente.cognome)) {
      cognome = pulisciTesto(cognomeScritto, { campo: "cliente.cognome", etichetta: "il cognome del cliente", massimo: 60, obbligatorio: true }, s);
    }
  } else if (!tipiSbagliati) {
    s.errore("cliente.denominazione", "Manca il nome del cliente: la denominazione per una società, nome e cognome per una persona.");
  }

  const sede = preparaIndirizzo(cliente.sede, "cliente.sede", "del cliente", s);
  const nazione = sede?.nazione ?? (typeof cliente.sede?.nazione === "string" ? compatta(cliente.sede.nazione) : undefined);
  const paeseEstero = nazione !== undefined && nazione !== "IT" ? nazione : undefined;
  const codiceFiscale = compatta(testoFacoltativo(cliente.codiceFiscale, "cliente.codiceFiscale", "il codice fiscale del cliente", s));
  if (codiceFiscale) controllaCodiceFiscale(codiceFiscale, "cliente.codiceFiscale", "del cliente", s);
  const partitaIvaScritta = testoFacoltativo(cliente.partitaIva, "cliente.partitaIva", "la partita IVA del cliente", s);
  const codiceIndicato = compatta(testoFacoltativo(cliente.codiceDestinatario, "cliente.codiceDestinatario", "il codice destinatario del cliente", s));
  const pecScritta = testoFacoltativo(cliente.pec, "cliente.pec", "la PEC del cliente", s);

  let idFiscaleIva: ClientePronto["idFiscaleIva"];
  let codiceDestinatario = "0000000";
  let pec: string | undefined;

  if (paeseEstero) {
    // Identificativo IVA del paese, senza il prefisso del paese se c'è (anche EL per la Grecia).
    const identificativo = identificativoIvaEstero(partitaIvaScritta?.replace(/[\s.\-/]/g, "").toUpperCase() ?? "", paeseEstero);
    if (!identificativo.codice) {
      identificativo.codice = "99999999999";
      s.avviso("cliente.partitaIva", "Il cliente estero non ha un identificativo IVA: nel file va il valore convenzionale 99999999999.");
    } else if (!/^[A-Z0-9]{2,28}$/.test(identificativo.codice)) {
      s.errore("cliente.partitaIva", `L'identificativo IVA del cliente estero può contenere solo lettere e cifre (al massimo 28): «${accorcia(partitaIvaScritta ?? "")}».`);
    }
    idFiscaleIva = identificativo;
    codiceDestinatario = "XXXXXXX";
    if (codiceIndicato && codiceIndicato !== "XXXXXXX") {
      s.avviso("cliente.codiceDestinatario", `Per un cliente estero il codice destinatario è sempre XXXXXXX: «${accorcia(codiceIndicato)}» non si usa.`);
    }
  } else {
    const partitaIva = partitaIvaScritta === undefined ? "" : normalizzaPartitaIva(partitaIvaScritta);
    if (partitaIva) {
      if (!/^\d{11}$/.test(partitaIva)) {
        s.errore("cliente.partitaIva", `La partita IVA del cliente deve avere 11 cifre: «${accorcia(partitaIvaScritta ?? "")}».`);
      } else if (!partitaIvaValida(partitaIva)) {
        s.errore("cliente.partitaIva", `La partita IVA del cliente «${partitaIva}» non è valida: la cifra di controllo non torna. Controlla di averla scritta bene.`);
      } else {
        idFiscaleIva = { paese: "IT", codice: partitaIva };
      }
    } else if (!codiceFiscale && !nonTesto(cliente.partitaIva) && !nonTesto(cliente.codiceFiscale)) {
      s.errore("cliente.codiceFiscale", "Per un cliente italiano serve la partita IVA o il codice fiscale.");
    }

    const codice = codiceIndicato;
    if (codice) {
      if (codice === "XXXXXXX") {
        s.errore("cliente.codiceDestinatario", "Il codice destinatario XXXXXXX si usa solo per i clienti esteri.");
      } else if (/^[A-Z0-9]{6}$/.test(codice)) {
        s.errore(
          "cliente.codiceDestinatario",
          `Il codice destinatario «${codice}» ha 6 caratteri: è il codice di un ufficio della Pubblica Amministrazione. Le fatture alla PA (formato FPA12) non sono ancora previste.`,
        );
      } else if (!/^[A-Z0-9]{7}$/.test(codice)) {
        s.errore("cliente.codiceDestinatario", `Il codice destinatario del cliente deve avere 7 caratteri tra lettere e cifre: «${accorcia(codice)}».`);
      }
    }
    // La PEC va nel file così com'è: deve rispettare il tipo EmailType dello schema.
    const pecValidata = controllaEmail(
      pecScritta,
      {
        campo: "cliente.pec",
        etichetta: "la PEC del cliente",
        valida: pecValida,
        suggerimento: "controlla di averla scritta bene (al massimo 256 caratteri, senza spazi né accenti, senza punti all'inizio, alla fine o di fila)",
      },
      s,
    );
    if (codice && codice !== "0000000") {
      // Con il codice destinatario la PEC non va nel file (lo SDI scarterebbe la fattura).
      codiceDestinatario = codice;
    } else if (pecValidata) {
      pec = pecValidata;
    } else if (partitaIva) {
      s.avviso(
        "cliente.codiceDestinatario",
        "Il cliente non ha codice destinatario né PEC: la fattura arriverà nella sua area riservata del sito dell'Agenzia delle Entrate. Chiedigli il codice destinatario o mandagli una copia.",
      );
    }
  }

  if (s.errori.length > errori || !sede) return undefined;
  return {
    dati: { idFiscaleIva, codiceFiscale, denominazione, nome, cognome, sede },
    codiceDestinatario,
    pec,
  };
}

interface RighePronte {
  righe: RigaPronta[];
  riepiloghi: RiepilogoPronto[];
}

function preparaRighe(fattura: FatturaAttiva, conRitenuta: boolean, s: Segnalazioni): RighePronte | undefined {
  if (!Array.isArray(fattura.righe) || fattura.righe.length === 0) {
    s.errore("righe", "La fattura non ha righe.");
    return undefined;
  }
  if (fattura.righe.length > 9999) {
    s.errore("righe", `La fattura ha ${fattura.righe.length} righe: il massimo è 9999.`);
    return undefined;
  }
  const errori = s.errori.length;
  const righe: RigaPronta[] = [];
  const riferimenti: (string | undefined)[] = [];

  fattura.righe.forEach((riga, indice) => {
    const campo = `righe[${indice}]`;
    const della = `della riga ${indice + 1}`;
    if (!riga || typeof riga !== "object") {
      s.errore(campo, `La riga ${indice + 1} è vuota.`);
      return;
    }
    const descrizione = pulisciTesto(riga.descrizione, { campo: `${campo}.descrizione`, etichetta: `la descrizione ${della}`, massimo: 1000, obbligatorio: true }, s);
    const quantita = leggiNumero(
      riga.quantita,
      { campo: `${campo}.quantita`, etichetta: `la quantità ${della}`, decimali: 8, segno: "positivo", limite: euro(10 ** 12) },
      s,
    );
    const unitaMisura = pulisciTesto(
      riga.unitaMisura,
      { campo: `${campo}.unitaMisura`, etichetta: `l'unità di misura ${della}`, massimo: 10, alfabeto: "base" },
      s,
    );
    const prezzoUnitario = leggiNumero(
      riga.prezzoUnitario,
      { campo: `${campo}.prezzoUnitario`, etichetta: `il prezzo unitario ${della}`, decimali: 8, obbligatorio: true },
      s,
    );
    const aliquota = leggiNumero(
      riga.aliquotaIva,
      { campo: `${campo}.aliquotaIva`, etichetta: `l'aliquota IVA ${della}`, decimali: 2, obbligatorio: true, segno: "nonNegativo", limite: euro(101) },
      s,
    );
    if (aliquota !== undefined && aliquota > euro(100)) {
      s.errore(`${campo}.aliquotaIva`, `L'aliquota IVA ${della} deve essere tra 0 e 100: «${String(riga.aliquotaIva)}».`);
    }

    let natura: Natura | undefined;
    if (aliquota === 0n) {
      if (riga.natura === undefined) {
        s.errore(`${campo}.natura`, `Nella riga ${indice + 1} l'aliquota è zero: indica la natura dell'operazione (N1, N2.1, N2.2, N3.1... N7).`);
      } else if (!inElenco(riga.natura, NATURE)) {
        const generico = ["N2", "N3", "N6"].includes(String(riga.natura));
        s.errore(
          `${campo}.natura`,
          generico
            ? `La natura «${String(riga.natura)}» ${della} non è più ammessa: usa il codice di dettaglio (per esempio ${String(riga.natura)}.1 o ${String(riga.natura)}.2).`
            : `La natura «${String(riga.natura)}» ${della} non esiste.`,
        );
      } else {
        natura = riga.natura;
      }
    } else if (aliquota !== undefined && riga.natura !== undefined) {
      s.errore(
        `${campo}.natura`,
        `Nella riga ${indice + 1} c'è la natura ${String(riga.natura)} ma l'aliquota è ${formatta(aliquota, 0, 2)}%: la natura si indica solo con l'aliquota zero.`,
      );
    }
    if (aliquota !== undefined && aliquota > 0n && aliquota < euro(1)) {
      // 0.22 invece di 22: scritta come decimale, nel file sarebbe lo 0,22% (lo SDI la scarta).
      const percentuale = formatta(aliquota * 100n, 0, 2);
      s.errore(
        `${campo}.aliquotaIva`,
        `L'aliquota IVA ${della} è ${formatta(aliquota, 0, 2)}: va scritta in percentuale, per esempio ${percentuale} per il ${percentuale}%.`,
      );
    } else if (aliquota !== undefined && aliquota > 0n && !ALIQUOTE_ITALIANE.includes(aliquota)) {
      s.avviso(
        `${campo}.aliquotaIva`,
        `L'aliquota IVA ${della} è ${formatta(aliquota, 0, 2)}%: in Italia le aliquote sono 4%, 5%, 10% e 22%. Controlla che sia giusta.`,
      );
    }

    const riferimentoNormativo = pulisciTesto(
      riga.riferimentoNormativo,
      { campo: `${campo}.riferimentoNormativo`, etichetta: `il riferimento normativo ${della}`, massimo: 100 },
      s,
    );

    if (riga.soggettaARitenuta !== undefined && typeof riga.soggettaARitenuta !== "boolean") {
      s.errore(`${campo}.soggettaARitenuta`, `Per la riga ${indice + 1} indica se è soggetta a ritenuta con true o false.`);
    }
    if (riga.soggettaARitenuta === true && !conRitenuta) {
      s.errore(`${campo}.soggettaARitenuta`, `La riga ${indice + 1} è soggetta a ritenuta, ma la fattura non ha la ritenuta d'acconto.`);
    }

    let periodo: RigaPronta["periodo"];
    if (riga.periodo) {
      const dal = leggiData(riga.periodo.dal, `${campo}.periodo.dal`, `l'inizio del periodo ${della}`, s, true);
      const al = leggiData(riga.periodo.al, `${campo}.periodo.al`, `la fine del periodo ${della}`, s, true);
      if (dal && al && dal > al) s.errore(`${campo}.periodo`, `Nel periodo ${della} l'inizio viene dopo la fine.`);
      else if (dal && al) periodo = { dal, al };
    }

    if (descrizione === undefined || prezzoUnitario === undefined || aliquota === undefined) return;
    // Senza quantità il prezzo totale è il prezzo unitario (lo ammette lo SDI).
    const prezzoTotale = quantita === undefined ? arrotonda(prezzoUnitario, 2) : prodottoAlCentesimo(quantita, prezzoUnitario);
    if ((prezzoTotale < 0n ? -prezzoTotale : prezzoTotale) >= MASSIMO_IMPORTO) {
      s.errore(`${campo}.prezzoUnitario`, `Il totale ${della} supera il massimo che il formato ammette.`);
      return;
    }
    righe.push({
      numero: indice + 1,
      descrizione,
      quantita,
      unitaMisura,
      periodo,
      prezzoUnitario,
      prezzoTotale,
      aliquota,
      natura,
      ritenuta: conRitenuta && riga.soggettaARitenuta !== false,
      altriDati: [],
    });
    riferimenti.push(riferimentoNormativo);
  });

  if (s.errori.length > errori) return undefined;

  // Un riepilogo per ogni aliquota o natura (e riferimento normativo), nell'ordine delle righe.
  // L'imposta si calcola sul totale imponibile del riepilogo, come la ricalcola lo SDI.
  const esigibilita = fattura.esigibilitaIva ?? "I";
  if (!["I", "D", "S"].includes(esigibilita)) {
    s.errore("esigibilitaIva", `L'esigibilità IVA «${String(esigibilita)}» non esiste: I (immediata), D (differita) o S (scissione dei pagamenti).`);
    return undefined;
  }
  const gruppi = new Map<string, RiepilogoPronto & { primaRiga: number }>();
  righe.forEach((riga, posizione) => {
    const riferimentoNormativo = riferimenti[posizione];
    const chiave = `${riga.aliquota}|${riga.natura ?? ""}|${riferimentoNormativo ?? ""}`;
    const gruppo = gruppi.get(chiave);
    if (gruppo) gruppo.imponibile += riga.prezzoTotale;
    else {
      gruppi.set(chiave, {
        aliquota: riga.aliquota,
        natura: riga.natura,
        riferimentoNormativo,
        imponibile: riga.prezzoTotale,
        imposta: 0n,
        primaRiga: riga.numero - 1,
      });
    }
  });
  const riepiloghi: RiepilogoPronto[] = [];
  for (const { primaRiga, ...gruppo } of gruppi.values()) {
    gruppo.imposta = percentualeAlCentesimo(gruppo.imponibile, gruppo.aliquota);
    if (gruppo.aliquota > 0n) gruppo.esigibilita = esigibilita;
    if (gruppo.natura?.startsWith("N6") && esigibilita === "S") {
      s.errore("esigibilitaIva", "Con la scissione dei pagamenti (S) non ci possono essere righe in inversione contabile (N6).");
    }
    if (gruppo.natura && !gruppo.riferimentoNormativo) {
      s.avviso(
        `righe[${primaRiga}].riferimentoNormativo`,
        `Per le righe con natura ${gruppo.natura} (${NATURE[gruppo.natura]}) indica il riferimento normativo, che va scritto in fattura (per esempio «Esente art. 10 DPR 633/72»).`,
      );
    }
    riepiloghi.push(gruppo);
  }
  if (s.errori.length > errori) return undefined;
  return { righe, riepiloghi };
}

interface DocumentoPronto {
  tipo: TipoDocumento;
  data: string;
  numero: string;
  causale: string[];
  fattureCollegate: { numero: string; data?: string }[];
}

function preparaDocumento(fattura: FatturaAttiva, oggi: string, s: Segnalazioni): DocumentoPronto | undefined {
  const errori = s.errori.length;
  if (!inElenco(fattura.tipoDocumento, TIPI_DOCUMENTO)) {
    s.errore("tipoDocumento", `Il tipo di documento «${accorcia(String(fattura.tipoDocumento))}» non è previsto: TD01 (fattura), TD04 (nota di credito) o TD06 (parcella).`);
  }
  const numero = pulisciTesto(
    fattura.numero,
    { campo: "numero", etichetta: "il numero della fattura", massimo: 20, alfabeto: "base", obbligatorio: true },
    s,
  );
  if (numero && !/\d/.test(numero)) s.errore("numero", `Il numero della fattura deve contenere almeno una cifra: «${numero}».`);
  const data = leggiData(fattura.data, "data", "la data della fattura", s, true);
  // Lo SDI scarta le fatture con una data successiva a quella in cui le riceve (codice 00403).
  if (data && data > oggi) {
    s.errore("data", `La data della fattura (${data}) è nel futuro: oggi è il ${oggi}. Lo SDI scarta le fatture con una data successiva a quella in cui le riceve.`);
  }

  const testoCausale = pulisciTesto(fattura.causale, { campo: "causale", etichetta: "la causale", massimo: 2000 }, s);
  // Ogni elemento Causale ha al massimo 200 caratteri: un testo più lungo va in più elementi.
  const causale = testoCausale ? dividiTesto(testoCausale, 200) : [];

  const fattureCollegate: DocumentoPronto["fattureCollegate"] = [];
  // Dal database può arrivare di tutto: un testo o un oggetto al posto dell'elenco è un errore sul campo.
  const collegate: unknown = fattura.fattureCollegate;
  if (collegate !== undefined && collegate !== null && !Array.isArray(collegate)) {
    s.errore("fattureCollegate", "Le fatture collegate vanno indicate come elenco, ognuna con il numero e, se c'è, la data.");
  }
  const elenco: unknown[] = Array.isArray(collegate) ? collegate : [];
  elenco.forEach((voce, indice) => {
    const campo = `fattureCollegate[${indice}]`;
    const collegata = voce !== null && typeof voce === "object" ? (voce as { numero?: unknown; data?: unknown }) : undefined;
    const numeroCollegato = pulisciTesto(
      collegata?.numero,
      { campo: `${campo}.numero`, etichetta: `il numero della fattura collegata ${indice + 1}`, massimo: 20, alfabeto: "base", obbligatorio: true },
      s,
    );
    const dataCollegata = leggiData(collegata?.data, `${campo}.data`, `la data della fattura collegata ${indice + 1}`, s);
    // Lo SDI scarta un documento con data precedente a quella della fattura che richiama.
    if (dataCollegata && data && dataCollegata > data) {
      s.errore(`${campo}.data`, `La fattura collegata ${indice + 1} è del ${dataCollegata}, dopo la data del documento (${data}).`);
    }
    if (numeroCollegato) fattureCollegate.push({ numero: numeroCollegato, data: dataCollegata });
  });
  if (fattura.tipoDocumento === "TD04" && fattureCollegate.length === 0) {
    s.avviso("fattureCollegate", "Nella nota di credito conviene indicare la fattura che si corregge (fattureCollegate).");
  }

  if (s.errori.length > errori || !numero || !data || !inElenco(fattura.tipoDocumento, TIPI_DOCUMENTO)) return undefined;
  return { tipo: fattura.tipoDocumento, data, numero, causale, fattureCollegate };
}

function preparaRitenuta(fattura: FatturaAttiva, s: Segnalazioni) {
  const ritenuta = fattura.ritenuta;
  if (!ritenuta) return undefined;
  const errori = s.errori.length;
  if (!inElenco(ritenuta.tipo, TIPI_RITENUTA)) {
    s.errore("ritenuta.tipo", `Il tipo di ritenuta «${String(ritenuta.tipo)}» non esiste: RT01 (persone fisiche) o RT02 (persone giuridiche).`);
  }
  const aliquota = leggiNumero(
    ritenuta.aliquota,
    { campo: "ritenuta.aliquota", etichetta: "l'aliquota della ritenuta", decimali: 2, obbligatorio: true, segno: "positivo", limite: euro(101) },
    s,
  );
  if (aliquota !== undefined && aliquota > euro(100)) s.errore("ritenuta.aliquota", "L'aliquota della ritenuta deve essere tra 0 e 100.");
  if (!(CAUSALI_PAGAMENTO as readonly string[]).includes(ritenuta.causalePagamento)) {
    s.errore("ritenuta.causalePagamento", `La causale di pagamento «${String(ritenuta.causalePagamento)}» non esiste: per le prestazioni di lavoro autonomo è A.`);
  }
  if (s.errori.length > errori || aliquota === undefined) return undefined;
  return { tipo: ritenuta.tipo, aliquota, causalePagamento: ritenuta.causalePagamento };
}

function preparaPagamento(
  fattura: FatturaAttiva,
  dataFattura: string | undefined,
  nettoAPagare: bigint | undefined,
  s: Segnalazioni,
): FatturaPronta["pagamento"] {
  const pagamento = fattura.pagamento;
  if (!pagamento) return undefined;
  const errori = s.errori.length;
  if (!inElenco(pagamento.condizioni, CONDIZIONI_PAGAMENTO)) {
    s.errore("pagamento.condizioni", `Le condizioni di pagamento «${String(pagamento.condizioni)}» non esistono: TP01 (a rate), TP02 (pagamento completo) o TP03 (anticipo).`);
  }
  if (!inElenco(pagamento.modalita, MODALITA_PAGAMENTO)) {
    s.errore("pagamento.modalita", `La modalità di pagamento «${String(pagamento.modalita)}» non esiste: per il bonifico è MP05.`);
  }
  const ibanScritto = testoFacoltativo(pagamento.iban, "pagamento.iban", "l'IBAN", s);
  let iban: string | undefined;
  if (ibanScritto?.trim()) {
    iban = normalizzaIban(ibanScritto);
    if (!ibanValido(iban)) {
      s.errore("pagamento.iban", `L'IBAN «${accorcia(ibanScritto.trim())}» non è valido: controlla di averlo copiato bene.`);
      iban = undefined;
    }
  } else if (pagamento.modalita === "MP05" && !nonTesto(pagamento.iban)) {
    s.errore("pagamento.iban", "Per il bonifico serve l'IBAN.");
  }
  const istitutoFinanziario = pulisciTesto(
    pagamento.istitutoFinanziario,
    { campo: "pagamento.istitutoFinanziario", etichetta: "la banca", massimo: 80 },
    s,
  );
  const beneficiario = pulisciTesto(pagamento.beneficiario, { campo: "pagamento.beneficiario", etichetta: "il beneficiario", massimo: 200 }, s);

  const scadenze = Array.isArray(pagamento.scadenze) ? pagamento.scadenze : [];
  if (scadenze.length === 0) s.errore("pagamento.scadenze", "Indica almeno una scadenza del pagamento.");
  if (pagamento.condizioni === "TP02" && scadenze.length > 1) {
    s.errore("pagamento.scadenze", "Con il pagamento completo (TP02) c'è una sola scadenza: per pagare a rate usa TP01.");
  }
  const lette = scadenze.map((scadenza, indice) => {
    const campo = `pagamento.scadenze[${indice}]`;
    const data = leggiData(scadenza?.data, `${campo}.data`, `la data della scadenza ${indice + 1}`, s);
    if (data && dataFattura && data < dataFattura) {
      s.avviso(`${campo}.data`, `La scadenza ${indice + 1} (${data}) è prima della data della fattura (${dataFattura}).`);
    }
    const importo = leggiNumero(scadenza?.importo, { campo: `${campo}.importo`, etichetta: `l'importo della scadenza ${indice + 1}`, decimali: 2 }, s);
    return { data, importo };
  });
  if (s.errori.length > errori || nettoAPagare === undefined) return undefined;

  const unicaSenzaImporto = lette.length === 1 && lette[0]?.importo === undefined;
  if (!unicaSenzaImporto && lette.some((scadenza) => scadenza.importo === undefined)) {
    s.errore("pagamento.scadenze", "Con più scadenze indica l'importo di ognuna.");
    return undefined;
  }
  const dettagli = lette.map(({ data, importo }) => ({
    modalita: pagamento.modalita,
    scadenza: data,
    importo: importo ?? nettoAPagare,
    iban,
    istitutoFinanziario,
    beneficiario,
  }));
  const somma = dettagli.reduce((totale, dettaglio) => totale + dettaglio.importo, 0n);
  if (somma !== nettoAPagare) {
    s.errore("pagamento.scadenze", `La somma delle scadenze (${formattaEuro(somma)}) non è il netto da pagare (${formattaEuro(nettoAPagare)}).`);
    return undefined;
  }
  return { condizioni: pagamento.condizioni, dettagli };
}

function preparaTrasmissione(
  fattura: FatturaAttiva,
  cedente: Cedente | undefined,
  opzioni: OpzioniGenerazione,
  s: Segnalazioni,
): { paese: string; codice: string; progressivo: string; nomeFile: string } | undefined {
  const errori = s.errori.length;
  const progressivoScritto = testoFacoltativo(fattura.progressivoInvio, "progressivoInvio", "il progressivo d'invio", s);
  const progressivo = progressivoScritto?.trim() ?? "";
  if (!nonTesto(fattura.progressivoInvio) && !/^[A-Za-z0-9]{1,10}$/.test(progressivo)) {
    s.errore("progressivoInvio", `Il progressivo d'invio deve avere da 1 a 10 caratteri tra lettere e cifre: «${accorcia(progressivo)}».`);
  }
  let progressivoFile = testoFacoltativo(opzioni.progressivoFile, "progressivoFile", "il progressivo del nome del file", s)?.trim();
  if (nonTesto(opzioni.progressivoFile)) {
    progressivoFile = undefined;
  } else if (progressivoFile === undefined || progressivoFile === "") {
    if (progressivo.length > 5) {
      s.errore(
        "progressivoInvio",
        `Il progressivo d'invio «${progressivo}» ha più di 5 caratteri: per il nome del file serve un progressivo di al massimo 5 (opzione progressivoFile).`,
      );
    }
    progressivoFile = progressivo;
  } else if (!/^[A-Za-z0-9]{1,5}$/.test(progressivoFile)) {
    s.errore("progressivoFile", `Il progressivo del nome del file deve avere da 1 a 5 caratteri tra lettere e cifre: «${accorcia(progressivoFile)}».`);
  }

  // Trasmette la società stessa, salvo un intermediario: per i residenti conta il codice fiscale.
  const trasmittente: unknown = opzioni.trasmittente;
  const datiTrasmittente =
    trasmittente !== null && typeof trasmittente === "object" ? (trasmittente as { paese?: unknown; codice?: unknown }) : undefined;
  if (trasmittente !== undefined && trasmittente !== null && !datiTrasmittente) {
    s.errore("trasmittente", "Il trasmittente va indicato con il paese e il codice.");
  }
  const paeseScritto = testoFacoltativo(datiTrasmittente?.paese, "trasmittente.paese", "il paese del trasmittente", s);
  const codiceScritto = testoFacoltativo(datiTrasmittente?.codice, "trasmittente.codice", "il codice del trasmittente", s);
  const paese = compatta(paeseScritto) ?? "IT";
  const partitaIvaCedente = typeof cedente?.partitaIva === "string" ? normalizzaPartitaIva(cedente.partitaIva) : "";
  const predefinito = compatta(cedente?.codiceFiscale) ?? (partitaIvaCedente || undefined);
  const codice = compatta(codiceScritto) ?? predefinito ?? "";
  if (!/^[A-Z]{2}$/.test(paese)) s.errore("trasmittente.paese", `Il paese del trasmittente va indicato con due lettere: «${accorcia(paese)}».`);
  if (datiTrasmittente && !nonTesto(datiTrasmittente.codice)) {
    if (!/^[A-Z0-9]{2,28}$/.test(codice)) {
      s.errore("trasmittente.codice", `Il codice del trasmittente può contenere solo lettere e cifre (al massimo 28): «${accorcia(codice)}».`);
    } else if (paese === "IT" && !codiceFiscaleValido(codice)) {
      s.errore("trasmittente.codice", `Il codice fiscale del trasmittente «${codice}» non è valido.`);
    }
  }

  if (s.errori.length > errori || !codice || !progressivoFile) return undefined;
  return {
    paese,
    codice,
    progressivo,
    nomeFile: `${paese}${codice}_${progressivoFile.padStart(5, "0")}.xml`,
  };
}

/**
 * La dichiarazione d'intento dell'esportatore abituale: dal 2022 le righe non imponibili N3.5
 * riportano protocollo e data della ricevuta in AltriDatiGestionali (TipoDato INTENTO).
 */
function preparaIntento(fattura: FatturaAttiva, righe: RigaPronta[], dataFattura: string | undefined, s: Segnalazioni): void {
  const conIntento = righe.filter((riga) => riga.natura === "N3.5");
  const numeri = conIntento.map((riga) => riga.numero).join(", ");
  const dichiarazione: unknown = fattura.dichiarazioneIntento;
  if (dichiarazione === undefined || dichiarazione === null) {
    if (conIntento.length > 0) {
      s.errore(
        "dichiarazioneIntento",
        `${conIntento.length === 1 ? `La riga ${numeri} ha` : `Le righe ${numeri} hanno`} la natura N3.5 (dichiarazione d'intento): indica il protocollo e la data della ricevuta della dichiarazione del cliente, che vanno nel file.`,
      );
    }
    return;
  }
  if (typeof dichiarazione !== "object") {
    s.errore("dichiarazioneIntento", "La dichiarazione d'intento va indicata con il protocollo e la data della ricevuta.");
    return;
  }
  const dati = dichiarazione as { protocollo?: unknown; data?: unknown };
  const protocollo = pulisciTesto(
    dati.protocollo,
    { campo: "dichiarazioneIntento.protocollo", etichetta: "il protocollo della dichiarazione d'intento", massimo: 60, alfabeto: "base", obbligatorio: true },
    s,
  );
  const data = leggiData(dati.data, "dichiarazioneIntento.data", "la data della dichiarazione d'intento", s, true);
  if (conIntento.length === 0) {
    s.avviso("dichiarazioneIntento", "C'è la dichiarazione d'intento, ma nessuna riga ha la natura N3.5: nel file non va.");
    return;
  }
  if (protocollo && !PROTOCOLLO_INTENTO.test(protocollo)) {
    s.avviso(
      "dichiarazioneIntento.protocollo",
      `Il protocollo della dichiarazione d'intento «${protocollo}» non ha la forma solita (17 cifre, un trattino e 6 cifre): controlla di averlo copiato bene dalla ricevuta.`,
    );
  }
  if (data && dataFattura && data > dataFattura) {
    s.avviso(
      "dichiarazioneIntento.data",
      `La dichiarazione d'intento è del ${data}, dopo la data della fattura (${dataFattura}): vale solo per le operazioni successive alla ricevuta. Controlla le date.`,
    );
  }
  if (!protocollo || !data) return;
  for (const riga of conIntento) riga.altriDati.push({ tipoDato: "INTENTO", riferimentoTesto: protocollo, riferimentoData: data });
}

/** Controlla la fattura e prepara i dati per l'XML. Senza errori restituisce anche `pronta`. */
export function preparaFattura(
  fattura: FatturaAttiva,
  cedente: Cedente,
  opzioniDate: OpzioniGenerazione = {},
): EsitoPreparazione {
  const s = new Segnalazioni();
  if (!fattura || typeof fattura !== "object") {
    s.errore("fattura", "Mancano i dati della fattura.");
    return { errori: s.errori, avvisi: s.avvisi };
  }
  // Chi chiama da JavaScript può passare null.
  const opzioni: OpzioniGenerazione = opzioniDate ?? {};
  const orologio = typeof opzioni.orologio === "function" ? opzioni.orologio : () => new Date();

  const trasmissione = preparaTrasmissione(fattura, cedente, opzioni, s);
  const cedentePronto = preparaCedente(cedente, s);
  const cliente = preparaCliente(fattura.cliente, s);
  const documento = preparaDocumento(fattura, oggiInItalia(orologio()), s);
  const ritenuta = preparaRitenuta(fattura, s);
  const conRitenuta = fattura.ritenuta !== undefined;
  const righe = preparaRighe(fattura, conRitenuta, s);
  if (righe) preparaIntento(fattura, righe.righe, documento?.data, s);

  // I conti: si fanno solo se le righe sono buone, per non accumulare errori a cascata.
  let totali: FatturaPronta["totali"] | undefined;
  let ritenutaPronta: FatturaPronta["documento"]["ritenuta"];
  let bollo: bigint | undefined;
  if (righe) {
    const imponibile = righe.riepiloghi.reduce((somma, riepilogo) => somma + riepilogo.imponibile, 0n);
    const iva = righe.riepiloghi.reduce((somma, riepilogo) => somma + riepilogo.imposta, 0n);
    const totale = imponibile + iva;
    if ((totale < 0n ? -totale : totale) >= MASSIMO_IMPORTO) {
      s.errore("righe", "Il totale della fattura supera il massimo che il formato ammette.");
    }

    let importoRitenuta = 0n;
    if (ritenuta) {
      const base = righe.righe.filter((riga) => riga.ritenuta).reduce((somma, riga) => somma + riga.prezzoTotale, 0n);
      if (!righe.righe.some((riga) => riga.ritenuta)) {
        s.errore("ritenuta", "La ritenuta d'acconto non si applica a nessuna riga.");
      }
      importoRitenuta = percentualeAlCentesimo(base, ritenuta.aliquota);
      ritenutaPronta = { ...ritenuta, importo: importoRitenuta };
    }

    const modoBollo = fattura.bollo ?? "automatico";
    if (!["automatico", "si", "no"].includes(modoBollo)) {
      s.errore("bollo", `Il bollo si indica con "automatico", "si" o "no": «${String(modoBollo)}».`);
    }
    const senzaIva = righe.riepiloghi
      .filter((riepilogo) => riepilogo.natura !== undefined && NATURE_CON_BOLLO.has(riepilogo.natura))
      .reduce((somma, riepilogo) => somma + riepilogo.imponibile, 0n);
    const serveBollo = senzaIva > SOGLIA_BOLLO;
    if (modoBollo === "si" || (modoBollo === "automatico" && serveBollo)) {
      bollo = IMPORTO_BOLLO;
      if (modoBollo === "automatico") {
        s.avviso(
          "bollo",
          `Applicato il bollo virtuale di ${formattaEuro(IMPORTO_BOLLO)}: le operazioni senza IVA (${formattaEuro(senzaIva)}) superano ${formattaEuro(SOGLIA_BOLLO)}. Il bollo si versa all'Agenzia delle Entrate ogni trimestre.`,
        );
      }
    } else if (modoBollo === "no" && serveBollo) {
      s.avviso("bollo", `Le operazioni senza IVA superano ${formattaEuro(SOGLIA_BOLLO)}: di solito la fattura richiede il bollo di ${formattaEuro(IMPORTO_BOLLO)}.`);
    }

    // Con la scissione dei pagamenti il cliente versa l'IVA direttamente all'Erario: a chi emette
    // la fattura paga solo l'imponibile (meno l'eventuale ritenuta).
    const ivaInScissione = righe.riepiloghi
      .filter((riepilogo) => riepilogo.esigibilita === "S")
      .reduce((somma, riepilogo) => somma + riepilogo.imposta, 0n);
    totali = {
      imponibile,
      iva,
      totale,
      ritenuta: importoRitenuta,
      nettoAPagare: totale - importoRitenuta - ivaInScissione,
      bollo: bollo ?? 0n,
    };

    if (fattura.tipoDocumento === "TD04" && totale < 0n) {
      s.avviso("righe", "Nella nota di credito gli importi si indicano positivi: è il tipo TD04 a dire che sono a favore del cliente.");
    } else if (fattura.tipoDocumento !== "TD04" && totale < 0n) {
      s.avviso("righe", "Il totale della fattura è negativo: per uno storno si usa la nota di credito (TD04).");
    }

    // I totali che mostra il gestionale devono essere quelli del file, al centesimo.
    const attesi = fattura.totaliAttesi;
    if (attesi) {
      const confronti = [
        { chiave: "imponibile", etichetta: "l'imponibile atteso", calcolato: imponibile, frase: "L'imponibile indicato (%a) non coincide con quello calcolato sulle righe (%c)." },
        { chiave: "iva", etichetta: "l'IVA attesa", calcolato: iva, frase: "L'IVA indicata (%a) non coincide con quella calcolata sulle righe (%c)." },
        { chiave: "totale", etichetta: "il totale atteso", calcolato: totale, frase: "Il totale indicato (%a) non coincide con imponibile più IVA calcolati sulle righe (%c)." },
      ] as const;
      for (const { chiave, etichetta, calcolato, frase } of confronti) {
        const atteso = leggiNumero(attesi[chiave], { campo: `totaliAttesi.${chiave}`, etichetta, decimali: 2 }, s);
        if (atteso !== undefined && atteso !== calcolato) {
          s.errore(`totaliAttesi.${chiave}`, frase.replace("%a", formattaEuro(atteso)).replace("%c", formattaEuro(calcolato)));
        }
      }
    }
  }

  const pagamento = preparaPagamento(fattura, documento?.data, totali?.nettoAPagare, s);

  if (s.errori.length > 0 || !trasmissione || !cedentePronto || !cliente || !documento || !righe || !totali) {
    if (s.errori.length === 0) s.errore("fattura", "La fattura non è completa.");
    return { errori: s.errori, avvisi: s.avvisi };
  }

  // Controllo finale dei conti: riepiloghi e scadenze devono tornare al centesimo.
  const sommaRiepiloghi = righe.riepiloghi.reduce((somma, riepilogo) => somma + riepilogo.imponibile + riepilogo.imposta, 0n);
  const sommaScadenze = pagamento?.dettagli.reduce((somma, dettaglio) => somma + dettaglio.importo, 0n);
  if (sommaRiepiloghi !== totali.totale || (sommaScadenze !== undefined && sommaScadenze !== totali.nettoAPagare)) {
    s.errore("fattura", "I conti della fattura non tornano: imponibile più IVA è diverso dal totale del documento.");
    return { errori: s.errori, avvisi: s.avvisi };
  }

  return {
    pronta: {
      nomeFile: trasmissione.nomeFile,
      trasmissione: {
        paese: trasmissione.paese,
        codice: trasmissione.codice,
        progressivo: trasmissione.progressivo,
        codiceDestinatario: cliente.codiceDestinatario,
        pec: cliente.pec,
      },
      cedente: cedentePronto,
      cliente: cliente.dati,
      documento: { ...documento, ritenuta: ritenutaPronta, bollo },
      righe: righe.righe,
      riepiloghi: righe.riepiloghi,
      pagamento,
      totali,
    },
    errori: s.errori,
    avvisi: s.avvisi,
  };
}
