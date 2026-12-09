// Generazione dell'XML FatturaPA (formato FPR12, schema 1.2.3) di una fattura attiva.
// I controlli e i conti sono in prepara.ts; qui si scrivono gli elementi nell'ordine dello schema.

import { formatta } from "./importi";
import { preparaFattura, type FatturaPronta, type IndirizzoPronto } from "./prepara";
import { escapeXml } from "./testo";
import {
  DIMENSIONE_MASSIMA,
  FatturaNonValida,
  NAMESPACE_FATTURAPA,
  type Cedente,
  type FatturaAttiva,
  type FatturaGenerata,
  type OpzioniGenerazione,
  type Segnalazione,
} from "./tipi";

const NAMESPACE_FIRMA = "http://www.w3.org/2000/09/xmldsig#";

/** Un elemento XML: con testo (foglia) o con figli. */
interface ElementoXml {
  nome: string;
  testo?: string;
  figli?: ElementoXml[];
  attributi?: [string, string][];
}

type Figlio = ElementoXml | undefined | Figlio[];

/** Una foglia; senza valore non c'è (gli elementi facoltativi si omettono). */
function foglia(nome: string, valore: string | undefined): ElementoXml | undefined {
  return valore === undefined ? undefined : { nome, testo: valore };
}

function appiattisci(figli: Figlio[], presenti: ElementoXml[] = []): ElementoXml[] {
  for (const figlio of figli) {
    if (Array.isArray(figlio)) appiattisci(figlio, presenti);
    else if (figlio !== undefined) presenti.push(figlio);
  }
  return presenti;
}

/** Un elemento con figli; senza figli non c'è. */
function elemento(nome: string, ...figli: Figlio[]): ElementoXml | undefined {
  const presenti = appiattisci(figli);
  return presenti.length > 0 ? { nome, figli: presenti } : undefined;
}

function serializza(nodo: ElementoXml, livello = 0): string {
  const rientro = "  ".repeat(livello);
  const attributi = (nodo.attributi ?? []).map(([nome, valore]) => ` ${nome}="${escapeXml(valore)}"`).join("");
  if (nodo.testo !== undefined) {
    return `${rientro}<${nodo.nome}${attributi}>${escapeXml(nodo.testo)}</${nodo.nome}>\n`;
  }
  const figli = (nodo.figli ?? []).map((figlio) => serializza(figlio, livello + 1)).join("");
  return `${rientro}<${nodo.nome}${attributi}>\n${figli}${rientro}</${nodo.nome}>\n`;
}

// Formati degli importi: 2 decimali per gli importi, da 2 a 8 per prezzi unitari e quantità.
const importo = (valore: bigint | undefined) => (valore === undefined ? undefined : formatta(valore, 2, 2));
const prezzo = (valore: bigint | undefined) => (valore === undefined ? undefined : formatta(valore, 2, 8));

function sede(nome: string, indirizzo: IndirizzoPronto): ElementoXml | undefined {
  return elemento(
    nome,
    foglia("Indirizzo", indirizzo.indirizzo),
    foglia("NumeroCivico", indirizzo.numeroCivico),
    foglia("CAP", indirizzo.cap),
    foglia("Comune", indirizzo.comune),
    foglia("Provincia", indirizzo.provincia),
    foglia("Nazione", indirizzo.nazione),
  );
}

function intestazione(pronta: FatturaPronta): ElementoXml | undefined {
  const { trasmissione, cedente, cliente } = pronta;
  return elemento(
    "FatturaElettronicaHeader",
    elemento(
      "DatiTrasmissione",
      elemento("IdTrasmittente", foglia("IdPaese", trasmissione.paese), foglia("IdCodice", trasmissione.codice)),
      foglia("ProgressivoInvio", trasmissione.progressivo),
      foglia("FormatoTrasmissione", "FPR12"),
      foglia("CodiceDestinatario", trasmissione.codiceDestinatario),
      foglia("PECDestinatario", trasmissione.pec),
    ),
    elemento(
      "CedentePrestatore",
      elemento(
        "DatiAnagrafici",
        elemento("IdFiscaleIVA", foglia("IdPaese", "IT"), foglia("IdCodice", cedente.partitaIva)),
        foglia("CodiceFiscale", cedente.codiceFiscale),
        elemento("Anagrafica", foglia("Denominazione", cedente.denominazione)),
        foglia("RegimeFiscale", cedente.regimeFiscale),
      ),
      sede("Sede", cedente.sede),
      cedente.rea &&
        elemento(
          "IscrizioneREA",
          foglia("Ufficio", cedente.rea.ufficio),
          foglia("NumeroREA", cedente.rea.numero),
          foglia("CapitaleSociale", importo(cedente.rea.capitaleSociale)),
          foglia("SocioUnico", cedente.rea.socioUnico),
          foglia("StatoLiquidazione", cedente.rea.statoLiquidazione),
        ),
      cedente.contatti && elemento("Contatti", foglia("Telefono", cedente.contatti.telefono), foglia("Email", cedente.contatti.email)),
    ),
    elemento(
      "CessionarioCommittente",
      elemento(
        "DatiAnagrafici",
        cliente.idFiscaleIva && elemento("IdFiscaleIVA", foglia("IdPaese", cliente.idFiscaleIva.paese), foglia("IdCodice", cliente.idFiscaleIva.codice)),
        foglia("CodiceFiscale", cliente.codiceFiscale),
        elemento("Anagrafica", foglia("Denominazione", cliente.denominazione), foglia("Nome", cliente.nome), foglia("Cognome", cliente.cognome)),
      ),
      sede("Sede", cliente.sede),
    ),
  );
}

function corpo(pronta: FatturaPronta): ElementoXml | undefined {
  const { documento, righe, riepiloghi, pagamento, totali } = pronta;
  return elemento(
    "FatturaElettronicaBody",
    elemento(
      "DatiGenerali",
      elemento(
        "DatiGeneraliDocumento",
        foglia("TipoDocumento", documento.tipo),
        foglia("Divisa", "EUR"),
        foglia("Data", documento.data),
        foglia("Numero", documento.numero),
        documento.ritenuta &&
          elemento(
            "DatiRitenuta",
            foglia("TipoRitenuta", documento.ritenuta.tipo),
            foglia("ImportoRitenuta", importo(documento.ritenuta.importo)),
            foglia("AliquotaRitenuta", importo(documento.ritenuta.aliquota)),
            foglia("CausalePagamento", documento.ritenuta.causalePagamento),
          ),
        documento.bollo === undefined ? undefined : elemento("DatiBollo", foglia("BolloVirtuale", "SI"), foglia("ImportoBollo", importo(documento.bollo))),
        foglia("ImportoTotaleDocumento", importo(totali.totale)),
        documento.causale.map((pezzo) => foglia("Causale", pezzo)),
      ),
      documento.fattureCollegate.map((collegata) =>
        elemento("DatiFattureCollegate", foglia("IdDocumento", collegata.numero), foglia("Data", collegata.data)),
      ),
    ),
    elemento(
      "DatiBeniServizi",
      righe.map((riga) =>
        elemento(
          "DettaglioLinee",
          foglia("NumeroLinea", String(riga.numero)),
          foglia("Descrizione", riga.descrizione),
          foglia("Quantita", prezzo(riga.quantita)),
          foglia("UnitaMisura", riga.unitaMisura),
          foglia("DataInizioPeriodo", riga.periodo?.dal),
          foglia("DataFinePeriodo", riga.periodo?.al),
          foglia("PrezzoUnitario", prezzo(riga.prezzoUnitario)),
          foglia("PrezzoTotale", importo(riga.prezzoTotale)),
          foglia("AliquotaIVA", importo(riga.aliquota)),
          foglia("Ritenuta", riga.ritenuta ? "SI" : undefined),
          foglia("Natura", riga.natura),
          // Per ultimo, come vuole lo schema: per esempio la dichiarazione d'intento (TipoDato INTENTO).
          riga.altriDati.map((dato) =>
            elemento(
              "AltriDatiGestionali",
              foglia("TipoDato", dato.tipoDato),
              foglia("RiferimentoTesto", dato.riferimentoTesto),
              foglia("RiferimentoData", dato.riferimentoData),
            ),
          ),
        ),
      ),
      riepiloghi.map((riepilogo) =>
        elemento(
          "DatiRiepilogo",
          foglia("AliquotaIVA", importo(riepilogo.aliquota)),
          foglia("Natura", riepilogo.natura),
          foglia("ImponibileImporto", importo(riepilogo.imponibile)),
          foglia("Imposta", importo(riepilogo.imposta)),
          foglia("EsigibilitaIVA", riepilogo.esigibilita),
          foglia("RiferimentoNormativo", riepilogo.riferimentoNormativo),
        ),
      ),
    ),
    pagamento &&
      elemento(
        "DatiPagamento",
        foglia("CondizioniPagamento", pagamento.condizioni),
        pagamento.dettagli.map((dettaglio) =>
          elemento(
            "DettaglioPagamento",
            foglia("Beneficiario", dettaglio.beneficiario),
            foglia("ModalitaPagamento", dettaglio.modalita),
            foglia("DataScadenzaPagamento", dettaglio.scadenza),
            foglia("ImportoPagamento", importo(dettaglio.importo)),
            foglia("IstitutoFinanziario", dettaglio.istitutoFinanziario),
            foglia("IBAN", dettaglio.iban),
          ),
        ),
      ),
  );
}

/** L'XML di una fattura già controllata. */
export function scriviXml(pronta: FatturaPronta): string {
  const header = intestazione(pronta);
  const body = corpo(pronta);
  if (!header || !body) throw new Error("Fattura incompleta: mancano intestazione o corpo.");
  const radice: ElementoXml = {
    nome: "p:FatturaElettronica",
    attributi: [
      ["versione", "FPR12"],
      ["xmlns:ds", NAMESPACE_FIRMA],
      ["xmlns:p", NAMESPACE_FATTURAPA],
    ],
    figli: [header, body],
  };
  return `<?xml version="1.0" encoding="UTF-8"?>\n${serializza(radice)}`;
}

interface EsitoGenerazione {
  generata?: FatturaGenerata;
  errori: Segnalazione[];
  avvisi: Segnalazione[];
}

/**
 * Controlli, conti e XML; per ultimo il peso del file, che si conosce solo dopo averlo scritto.
 * La usano sia controllaFattura sia generaFatturaPA, così danno sempre gli stessi errori.
 */
function generaOSegnala(fattura: FatturaAttiva, cedente: Cedente, opzioni: OpzioniGenerazione): EsitoGenerazione {
  const { pronta, errori, avvisi } = preparaFattura(fattura, cedente, opzioni);
  if (!pronta) return { errori, avvisi };
  const xml = scriviXml(pronta);
  const byte = new TextEncoder().encode(xml).byteLength;
  if (byte > DIMENSIONE_MASSIMA) {
    // Arrotondato per eccesso: un file appena sopra il limite non deve sembrare di «5,00 MB».
    const megabyte = (Math.ceil(byte / 10_000) / 100).toFixed(2).replace(".", ",");
    const messaggio = `Il file della fattura pesa ${megabyte} MB: lo SDI accetta file fino a 5 MB. Dividi le righe su più fatture o accorcia le descrizioni.`;
    return { errori: [{ campo: "righe", messaggio }], avvisi };
  }
  const { totali } = pronta;
  return {
    generata: {
      xml,
      nomeFile: pronta.nomeFile,
      avvisi,
      totali: {
        imponibile: formatta(totali.imponibile, 2, 2),
        iva: formatta(totali.iva, 2, 2),
        totale: formatta(totali.totale, 2, 2),
        ritenuta: formatta(totali.ritenuta, 2, 2),
        nettoAPagare: formatta(totali.nettoAPagare, 2, 2),
        bollo: formatta(totali.bollo, 2, 2),
      },
    },
    errori,
    avvisi,
  };
}

/** Controlla la fattura senza restituire il file: per mostrare errori e avvisi nel modulo. */
export function controllaFattura(
  fattura: FatturaAttiva,
  cedente: Cedente,
  opzioni: OpzioniGenerazione = {},
): { errori: Segnalazione[]; avvisi: Segnalazione[] } {
  const { errori, avvisi } = generaOSegnala(fattura, cedente, opzioni);
  return { errori, avvisi };
}

/**
 * Genera l'XML FatturaPA di una fattura attiva. `cedente` sono i dati della società che emette.
 * Se la fattura ha errori lancia FatturaNonValida con l'elenco completo.
 */
export function generaFatturaPA(
  fattura: FatturaAttiva,
  cedente: Cedente,
  opzioni: OpzioniGenerazione = {},
): FatturaGenerata {
  const { generata, errori } = generaOSegnala(fattura, cedente, opzioni);
  if (!generata) throw new FatturaNonValida(errori);
  return generata;
}
