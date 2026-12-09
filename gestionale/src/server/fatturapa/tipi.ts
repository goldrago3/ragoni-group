// Il modello di una fattura attiva da trasformare in XML FatturaPA (formato FPR12, fatture tra privati).
// Gli importi si passano come numeri o come stringhe decimali col punto, come li restituisce Postgres:
// i conti si fanno poi in modo esatto (importi.ts), senza errori di virgola mobile.

/** Il namespace dello schema FatturaPA 1.2 (vale per tutte le versioni 1.2.x). */
export const NAMESPACE_FATTURAPA = "http://ivaservizi.agenziaentrate.gov.it/docs/xsd/fatture/v1.2";

/**
 * Lo SDI non accetta file più grandi di 5 MB. Per prudenza si contano 5.000.000 di byte (non
 * 5 × 1024 × 1024): un file appena sotto il limite binario potrebbe essere scartato.
 */
export const DIMENSIONE_MASSIMA = 5_000_000;

/** Un importo, una quantità o una percentuale: numero (1250.5) o stringa con il punto ("1250.50"). */
export type Importo = number | string;

// I codici e le descrizioni vengono dallo schema XSD 1.2.3 (schema/Schema_VFPR12_v1.2.3.xsd).

/** I tipi di documento previsti dal gestionale. Lo schema ne ha altri (TD02, TD05, TD24...). */
export const TIPI_DOCUMENTO = {
  TD01: "Fattura",
  TD04: "Nota di credito",
  TD06: "Parcella",
} as const;
export type TipoDocumento = keyof typeof TIPI_DOCUMENTO;

/**
 * La natura delle operazioni senza IVA (aliquota 0). Mancano N2, N3 e N6 generici:
 * lo schema li ha ancora, ma lo SDI li scarta per le fatture emesse dal 2021.
 */
export const NATURE = {
  N1: "Escluse ex art. 15 del DPR 633/72",
  "N2.1": "Non soggette ad IVA ai sensi degli artt. da 7 a 7-septies del DPR 633/72",
  "N2.2": "Non soggette - altri casi",
  "N3.1": "Non imponibili - esportazioni",
  "N3.2": "Non imponibili - cessioni intracomunitarie",
  "N3.3": "Non imponibili - cessioni verso San Marino",
  "N3.4": "Non imponibili - operazioni assimilate alle cessioni all'esportazione",
  "N3.5": "Non imponibili - a seguito di dichiarazioni d'intento",
  "N3.6": "Non imponibili - altre operazioni che non concorrono alla formazione del plafond",
  N4: "Esenti",
  N5: "Regime del margine / IVA non esposta in fattura",
  "N6.1": "Inversione contabile - cessione di rottami e altri materiali di recupero",
  "N6.2": "Inversione contabile - cessione di oro e argento e di oreficeria usata ad OPO",
  "N6.3": "Inversione contabile - subappalto nel settore edile",
  "N6.4": "Inversione contabile - cessione di fabbricati",
  "N6.5": "Inversione contabile - cessione di telefoni cellulari",
  "N6.6": "Inversione contabile - cessione di prodotti elettronici",
  "N6.7": "Inversione contabile - prestazioni comparto edile e settori connessi",
  "N6.8": "Inversione contabile - operazioni settore energetico",
  "N6.9": "Inversione contabile - altri casi",
  N7: "IVA assolta in altro stato UE (servizi di telecomunicazione, teleradiodiffusione ed elettronici)",
} as const;
export type Natura = keyof typeof NATURE;

export const REGIMI_FISCALI = {
  RF01: "Regime ordinario",
  RF02: "Regime dei contribuenti minimi (art. 1, c. 96-117, L. 244/2007)",
  RF04: "Agricoltura e attività connesse e pesca (artt. 34 e 34-bis, DPR 633/72)",
  RF05: "Vendita sali e tabacchi (art. 74, c. 1, DPR 633/72)",
  RF06: "Commercio dei fiammiferi (art. 74, c. 1, DPR 633/72)",
  RF07: "Editoria (art. 74, c. 1, DPR 633/72)",
  RF08: "Gestione di servizi di telefonia pubblica (art. 74, c. 1, DPR 633/72)",
  RF09: "Rivendita di documenti di trasporto pubblico e di sosta (art. 74, c. 1, DPR 633/72)",
  RF10: "Intrattenimenti, giochi e altre attività della tariffa allegata al DPR 640/72",
  RF11: "Agenzie di viaggi e turismo (art. 74-ter, DPR 633/72)",
  RF12: "Agriturismo (art. 5, c. 2, L. 413/1991)",
  RF13: "Vendite a domicilio (art. 25-bis, c. 6, DPR 600/73)",
  RF14: "Rivendita di beni usati, oggetti d'arte, d'antiquariato o da collezione (art. 36, DL 41/1995)",
  RF15: "Agenzie di vendite all'asta di oggetti d'arte, antiquariato o da collezione (art. 40-bis, DL 41/1995)",
  RF16: "IVA per cassa P.A. (art. 6, c. 5, DPR 633/72)",
  RF17: "IVA per cassa (art. 32-bis, DL 83/2012)",
  RF18: "Altro",
  RF19: "Regime forfettario",
  RF20: "Regime transfrontaliero di franchigia IVA (Direttiva UE 2020/285)",
} as const;
export type RegimeFiscale = keyof typeof REGIMI_FISCALI;

export const CONDIZIONI_PAGAMENTO = {
  TP01: "Pagamento a rate",
  TP02: "Pagamento completo",
  TP03: "Anticipo",
} as const;
export type CondizioniPagamento = keyof typeof CONDIZIONI_PAGAMENTO;

export const MODALITA_PAGAMENTO = {
  MP01: "Contanti",
  MP02: "Assegno",
  MP03: "Assegno circolare",
  MP04: "Contanti presso Tesoreria",
  MP05: "Bonifico",
  MP06: "Vaglia cambiario",
  MP07: "Bollettino bancario",
  MP08: "Carta di pagamento",
  MP09: "RID",
  MP10: "RID utenze",
  MP11: "RID veloce",
  MP12: "RIBA",
  MP13: "MAV",
  MP14: "Quietanza erario",
  MP15: "Giroconto su conti di contabilità speciale",
  MP16: "Domiciliazione bancaria",
  MP17: "Domiciliazione postale",
  MP18: "Bollettino di c/c postale",
  MP19: "SEPA Direct Debit",
  MP20: "SEPA Direct Debit CORE",
  MP21: "SEPA Direct Debit B2B",
  MP22: "Trattenuta su somme già riscosse",
  MP23: "PagoPA",
} as const;
export type ModalitaPagamento = keyof typeof MODALITA_PAGAMENTO;

/** RT01 e RT02 sono la ritenuta d'acconto; gli altri sono contributi previdenziali trattenuti. */
export const TIPI_RITENUTA = {
  RT01: "Ritenuta di acconto persone fisiche",
  RT02: "Ritenuta di acconto persone giuridiche",
  RT03: "Contributo INPS",
  RT04: "Contributo ENASARCO",
  RT05: "Contributo ENPAM",
  RT06: "Altro contributo previdenziale",
} as const;
export type TipoRitenuta = keyof typeof TIPI_RITENUTA;

/** Le causali del modello CU (A = prestazioni di lavoro autonomo). Z non vale più dal 2021. */
export const CAUSALI_PAGAMENTO = [
  "A", "B", "C", "D", "E", "G", "H", "I", "L", "M", "N", "O", "P", "Q", "R", "S", "T", "U", "V", "W", "X", "Y",
  "L1", "M1", "M2", "O1", "V1", "ZO",
] as const;
export type CausalePagamento = (typeof CAUSALI_PAGAMENTO)[number];

/** I = immediata, D = differita, S = scissione dei pagamenti (split payment). */
export type EsigibilitaIva = "I" | "D" | "S";

export interface Indirizzo {
  /** Via o piazza; il numero civico può stare qui o in `numeroCivico`. */
  indirizzo: string;
  numeroCivico?: string;
  /** In Italia 5 cifre. Per l'estero il codice postale del paese, come viene. */
  cap?: string;
  comune: string;
  /** Sigla della provincia (CA, MI...): obbligatoria in Italia, non si usa per l'estero. */
  provincia?: string;
  /** Codice ISO del paese a due lettere: IT per l'Italia. */
  nazione: string;
}

/** L'iscrizione al registro delle imprese (REA), per le società. */
export interface IscrizioneRea {
  /** Sigla della provincia della Camera di commercio. */
  ufficio: string;
  numero: string;
  capitaleSociale?: Importo;
  /** true se c'è un socio unico, false se i soci sono più d'uno. */
  socioUnico?: boolean;
  inLiquidazione: boolean;
}

/** Il cedente/prestatore: la società che emette la fattura. */
export interface Cedente {
  denominazione: string;
  /** Partita IVA italiana: 11 cifre, con o senza il prefisso IT. */
  partitaIva: string;
  /** Solo se diverso dalla partita IVA. */
  codiceFiscale?: string;
  regimeFiscale: RegimeFiscale;
  sede: Indirizzo;
  rea?: IscrizioneRea;
  contatti?: { telefono?: string; email?: string };
}

/**
 * Il cessionario/committente: il cliente. Persona fisica (nome e cognome) oppure società, ente o
 * condominio (denominazione); italiano o estero, secondo la nazione della sede.
 */
export interface Cliente {
  denominazione?: string;
  nome?: string;
  cognome?: string;
  /** Italia: 11 cifre (con o senza IT). Estero: l'identificativo IVA del paese. */
  partitaIva?: string;
  /** Codice fiscale italiano: 16 caratteri per le persone fisiche, 11 cifre per società ed enti. */
  codiceFiscale?: string;
  sede: Indirizzo;
  /** Codice destinatario SDI di 7 caratteri. Per i clienti esteri si usa sempre XXXXXXX. */
  codiceDestinatario?: string;
  /** PEC del cliente: si usa solo se manca il codice destinatario. */
  pec?: string;
}

export interface Riga {
  descrizione: string;
  /** Se manca, il prezzo totale della riga è il prezzo unitario. */
  quantita?: Importo;
  /** Solo lettere e cifre senza accenti: "mq", "h", "pz" (non "m²"). */
  unitaMisura?: string;
  /** Senza IVA, fino a 8 decimali. Negativo per uno sconto. */
  prezzoUnitario: Importo;
  /** In percentuale: 22, 10, 4... Zero solo insieme alla natura. */
  aliquotaIva: Importo;
  /** Obbligatoria con l'aliquota zero, vietata con le altre. */
  natura?: Natura;
  /** Per le righe senza IVA: la norma, per esempio "Esente art. 10 c. 1 n. 8 DPR 633/72". */
  riferimentoNormativo?: string;
  /** Con la ritenuta d'acconto le righe vi sono soggette: false per escluderne una (es. spese anticipate). */
  soggettaARitenuta?: boolean;
  /** Periodo a cui si riferisce la riga, per esempio un canone (AAAA-MM-GG). */
  periodo?: { dal: string; al: string };
}

export interface RitenutaAcconto {
  tipo: TipoRitenuta;
  /** In percentuale, per esempio 20. */
  aliquota: Importo;
  causalePagamento: CausalePagamento;
}

/**
 * La dichiarazione d'intento dell'esportatore abituale, per le righe non imponibili N3.5: dal 2022
 * protocollo e data vanno nel file (AltriDatiGestionali con TipoDato INTENTO).
 */
export interface DichiarazioneIntento {
  /** Il protocollo della ricevuta dell'Agenzia delle Entrate: 17 cifre, un trattino (o /) e 6 cifre. */
  protocollo: string;
  /** La data della ricevuta, AAAA-MM-GG. */
  data: string;
}

export interface Scadenza {
  /** AAAA-MM-GG. */
  data?: string;
  /** Con una sola scadenza si può omettere: vale tutto il netto da pagare. */
  importo?: Importo;
}

export interface Pagamento {
  condizioni: CondizioniPagamento;
  modalita: ModalitaPagamento;
  /** Obbligatorio per il bonifico (MP05). */
  iban?: string;
  istitutoFinanziario?: string;
  beneficiario?: string;
  /** Una sola per il pagamento completo (TP02), una per rata con TP01. */
  scadenze: Scadenza[];
}

/** La fattura attiva come la tiene il gestionale. */
export interface FatturaAttiva {
  tipoDocumento: TipoDocumento;
  /** Numero della fattura: lettere senza accenti, cifre e simboli semplici, almeno una cifra. */
  numero: string;
  /** AAAA-MM-GG. */
  data: string;
  /** Progressivo univoco dell'invio allo SDI: da 1 a 10 lettere o cifre. */
  progressivoInvio: string;
  cliente: Cliente;
  righe: Riga[];
  causale?: string;
  pagamento?: Pagamento;
  ritenuta?: RitenutaAcconto;
  /**
   * Bollo virtuale di 2 €. "automatico" (predefinito): solo se le operazioni senza IVA soggette a
   * bollo superano 77,47 €.
   */
  bollo?: "automatico" | "si" | "no";
  /**
   * Predefinita: I (immediata). Con S (scissione dei pagamenti) l'IVA la versa il cliente
   * all'Erario: il netto da pagare è senza IVA.
   */
  esigibilitaIva?: EsigibilitaIva;
  /** Obbligatoria se ci sono righe con natura N3.5. */
  dichiarazioneIntento?: DichiarazioneIntento;
  /** Le fatture a cui si riferisce il documento: per una nota di credito, quella che si corregge. */
  fattureCollegate?: { numero: string; data?: string }[];
  /** I totali come li mostra il gestionale: se ci sono, devono coincidere al centesimo con quelli calcolati. */
  totaliAttesi?: { imponibile?: Importo; iva?: Importo; totale?: Importo };
}

export interface OpzioniGenerazione {
  /** Chi trasmette il file allo SDI. Predefinito: la società stessa (IT e codice fiscale o partita IVA). */
  trasmittente?: { paese: string; codice: string };
  /** Progressivo del nome del file, fino a 5 lettere o cifre. Predefinito: il progressivo d'invio. */
  progressivoFile?: string;
  /**
   * L'ora corrente, per controllare che la data della fattura non sia nel futuro (lo SDI la
   * scarterebbe). Predefinito: l'ora vera; nelle prove un orologio fisso.
   */
  orologio?: () => Date;
}

/** Un errore o un avviso legato a un campo del modello (es. "righe[0].descrizione"). */
export interface Segnalazione {
  campo: string;
  messaggio: string;
}

/** I totali calcolati, in euro con due decimali e il punto. */
export interface TotaliFattura {
  imponibile: string;
  iva: string;
  /** Imponibile più IVA: l'ImportoTotaleDocumento del file. */
  totale: string;
  ritenuta: string;
  /**
   * Quello che il cliente paga a chi emette la fattura: il totale meno la ritenuta e, con la
   * scissione dei pagamenti (S), meno l'IVA, che il cliente versa direttamente all'Erario.
   */
  nettoAPagare: string;
  bollo: string;
}

export interface FatturaGenerata {
  xml: string;
  nomeFile: string;
  avvisi: Segnalazione[];
  totali: TotaliFattura;
}

/** Lanciato da generaFatturaPA quando la fattura ha errori: li elenca tutti. */
export class FatturaNonValida extends Error {
  readonly errori: Segnalazione[];

  constructor(errori: Segnalazione[]) {
    const elenco = errori.map((errore) => `- ${errore.messaggio}`).join("\n");
    super(`La fattura non si può generare (${errori.length === 1 ? "1 errore" : `${errori.length} errori`}):\n${elenco}`);
    this.name = "FatturaNonValida";
    this.errori = errori;
  }
}
