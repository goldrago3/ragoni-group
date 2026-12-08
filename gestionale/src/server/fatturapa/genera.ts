// Generazione dell'XML FatturaPA (formato FPR12, schema 1.2.3) di una fattura attiva.
// I controlli e i conti sono in prepara.ts; qui si scrivono gli elementi nell'ordine dello schema.

import { formatta } from "./importi";
import { preparaFattura, type FatturaPronta, type IndirizzoPronto } from "./prepara";
import { escapeXml } from "./testo";
import {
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
interface Elemento {
  nome: string;
  testo?: string;
  figli?: Elemento[];
  attributi?: [string, string][];
}

type Figlio = Elemento | undefined | Figlio[];

/** Una foglia; senza valore non c'è (gli elementi facoltativi si omettono). */
function f(nome: string, valore: string | undefined): Elemento | undefined {
  return valore === undefined ? undefined : { nome, testo: valore };
}

function appiattisci(figli: Figlio[], presenti: Elemento[] = []): Elemento[] {
  for (const figlio of figli) {
    if (Array.isArray(figlio)) appiattisci(figlio, presenti);
    else if (figlio !== undefined) presenti.push(figlio);
  }
  return presenti;
}

/** Un elemento con figli; senza figli non c'è. */
function e(nome: string, ...figli: Figlio[]): Elemento | undefined {
  const presenti = appiattisci(figli);
  return presenti.length > 0 ? { nome, figli: presenti } : undefined;
}

function serializza(elemento: Elemento, livello = 0): string {
  const rientro = "  ".repeat(livello);
  const attributi = (elemento.attributi ?? []).map(([nome, valore]) => ` ${nome}="${escapeXml(valore)}"`).join("");
  if (elemento.testo !== undefined) {
    return `${rientro}<${elemento.nome}${attributi}>${escapeXml(elemento.testo)}</${elemento.nome}>\n`;
  }
  const figli = (elemento.figli ?? []).map((figlio) => serializza(figlio, livello + 1)).join("");
  return `${rientro}<${elemento.nome}${attributi}>\n${figli}${rientro}</${elemento.nome}>\n`;
}

// Formati degli importi: 2 decimali per gli importi, da 2 a 8 per prezzi unitari e quantità.
const importo = (valore: bigint | undefined) => (valore === undefined ? undefined : formatta(valore, 2, 2));
const prezzo = (valore: bigint | undefined) => (valore === undefined ? undefined : formatta(valore, 2, 8));

function sede(nome: string, indirizzo: IndirizzoPronto): Elemento | undefined {
  return e(
    nome,
    f("Indirizzo", indirizzo.indirizzo),
    f("NumeroCivico", indirizzo.numeroCivico),
    f("CAP", indirizzo.cap),
    f("Comune", indirizzo.comune),
    f("Provincia", indirizzo.provincia),
    f("Nazione", indirizzo.nazione),
  );
}

function intestazione(pronta: FatturaPronta): Elemento | undefined {
  const { trasmissione, cedente, cliente } = pronta;
  return e(
    "FatturaElettronicaHeader",
    e(
      "DatiTrasmissione",
      e("IdTrasmittente", f("IdPaese", trasmissione.paese), f("IdCodice", trasmissione.codice)),
      f("ProgressivoInvio", trasmissione.progressivo),
      f("FormatoTrasmissione", "FPR12"),
      f("CodiceDestinatario", trasmissione.codiceDestinatario),
      f("PECDestinatario", trasmissione.pec),
    ),
    e(
      "CedentePrestatore",
      e(
        "DatiAnagrafici",
        e("IdFiscaleIVA", f("IdPaese", "IT"), f("IdCodice", cedente.partitaIva)),
        f("CodiceFiscale", cedente.codiceFiscale),
        e("Anagrafica", f("Denominazione", cedente.denominazione)),
        f("RegimeFiscale", cedente.regimeFiscale),
      ),
      sede("Sede", cedente.sede),
      cedente.rea &&
        e(
          "IscrizioneREA",
          f("Ufficio", cedente.rea.ufficio),
          f("NumeroREA", cedente.rea.numero),
          f("CapitaleSociale", importo(cedente.rea.capitaleSociale)),
          f("SocioUnico", cedente.rea.socioUnico),
          f("StatoLiquidazione", cedente.rea.statoLiquidazione),
        ),
      cedente.contatti && e("Contatti", f("Telefono", cedente.contatti.telefono), f("Email", cedente.contatti.email)),
    ),
    e(
      "CessionarioCommittente",
      e(
        "DatiAnagrafici",
        cliente.idFiscaleIva && e("IdFiscaleIVA", f("IdPaese", cliente.idFiscaleIva.paese), f("IdCodice", cliente.idFiscaleIva.codice)),
        f("CodiceFiscale", cliente.codiceFiscale),
        e("Anagrafica", f("Denominazione", cliente.denominazione), f("Nome", cliente.nome), f("Cognome", cliente.cognome)),
      ),
      sede("Sede", cliente.sede),
    ),
  );
}

function corpo(pronta: FatturaPronta): Elemento | undefined {
  const { documento, righe, riepiloghi, pagamento, totali } = pronta;
  return e(
    "FatturaElettronicaBody",
    e(
      "DatiGenerali",
      e(
        "DatiGeneraliDocumento",
        f("TipoDocumento", documento.tipo),
        f("Divisa", "EUR"),
        f("Data", documento.data),
        f("Numero", documento.numero),
        documento.ritenuta &&
          e(
            "DatiRitenuta",
            f("TipoRitenuta", documento.ritenuta.tipo),
            f("ImportoRitenuta", importo(documento.ritenuta.importo)),
            f("AliquotaRitenuta", importo(documento.ritenuta.aliquota)),
            f("CausalePagamento", documento.ritenuta.causalePagamento),
          ),
        documento.bollo === undefined ? undefined : e("DatiBollo", f("BolloVirtuale", "SI"), f("ImportoBollo", importo(documento.bollo))),
        f("ImportoTotaleDocumento", importo(totali.totale)),
        documento.causale.map((pezzo) => f("Causale", pezzo)),
      ),
      documento.fattureCollegate.map((collegata) =>
        e("DatiFattureCollegate", f("IdDocumento", collegata.numero), f("Data", collegata.data)),
      ),
    ),
    e(
      "DatiBeniServizi",
      righe.map((riga) =>
        e(
          "DettaglioLinee",
          f("NumeroLinea", String(riga.numero)),
          f("Descrizione", riga.descrizione),
          f("Quantita", prezzo(riga.quantita)),
          f("UnitaMisura", riga.unitaMisura),
          f("DataInizioPeriodo", riga.periodo?.dal),
          f("DataFinePeriodo", riga.periodo?.al),
          f("PrezzoUnitario", prezzo(riga.prezzoUnitario)),
          f("PrezzoTotale", importo(riga.prezzoTotale)),
          f("AliquotaIVA", importo(riga.aliquota)),
          f("Ritenuta", riga.ritenuta ? "SI" : undefined),
          f("Natura", riga.natura),
        ),
      ),
      riepiloghi.map((riepilogo) =>
        e(
          "DatiRiepilogo",
          f("AliquotaIVA", importo(riepilogo.aliquota)),
          f("Natura", riepilogo.natura),
          f("ImponibileImporto", importo(riepilogo.imponibile)),
          f("Imposta", importo(riepilogo.imposta)),
          f("EsigibilitaIVA", riepilogo.esigibilita),
          f("RiferimentoNormativo", riepilogo.riferimentoNormativo),
        ),
      ),
    ),
    pagamento &&
      e(
        "DatiPagamento",
        f("CondizioniPagamento", pagamento.condizioni),
        pagamento.dettagli.map((dettaglio) =>
          e(
            "DettaglioPagamento",
            f("Beneficiario", dettaglio.beneficiario),
            f("ModalitaPagamento", dettaglio.modalita),
            f("DataScadenzaPagamento", dettaglio.scadenza),
            f("ImportoPagamento", importo(dettaglio.importo)),
            f("IstitutoFinanziario", dettaglio.istitutoFinanziario),
            f("IBAN", dettaglio.iban),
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
  const radice: Elemento = {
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

/** Controlla la fattura senza generarla: per mostrare errori e avvisi nel modulo. */
export function controllaFattura(
  fattura: FatturaAttiva,
  cedente: Cedente,
  opzioni: OpzioniGenerazione = {},
): { errori: Segnalazione[]; avvisi: Segnalazione[] } {
  const { errori, avvisi } = preparaFattura(fattura, cedente, opzioni);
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
  const { pronta, errori, avvisi } = preparaFattura(fattura, cedente, opzioni);
  if (!pronta) throw new FatturaNonValida(errori);
  const { totali } = pronta;
  return {
    xml: scriviXml(pronta),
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
  };
}
