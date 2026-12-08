// Simulazione dello SDI per lo sviluppo e le prove: nessun file esce dal server.
// Controlla quello che si può controllare in casa (nome del file, dimensione, schema) e risponde con
// le ricevute dello SDI: NS se il file è sbagliato; altrimenti «inviata» e, passata l'attesa misurata
// con l'orologio che gli si passa, RC (consegnata) o MC (mancata consegna). Non sa se le partite IVA
// esistono né se la fattura è un doppione: quello lo controlla solo lo SDI vero.

import { DIMENSIONE_MASSIMA, validaFatturaPA } from "../fatturapa/valida";
import { ErroreSdi, type EsitoInvio, type FileFattura, type InvioSdi, type Ricevuta, type StatoInvio, type StatoSdi } from "./tipi";

export interface OpzioniSdiFinto {
  /** L'ora corrente; nelle prove un orologio finto decide quando arriva la consegna. */
  orologio?: () => Date;
  /** Dopo quanto arriva la ricevuta di consegna o di mancata consegna (predefinito: un minuto). */
  attesaConsegnaMs?: number;
  /** Il controllo del file; predefinito: validaFatturaPA, con lo schema ufficiale. */
  valida?: (xml: string) => Promise<{ valida: boolean; errori: string[] }>;
}

interface InvioRegistrato {
  inviataIl: number;
  stato: StatoInvio;
  ricevute: Ricevuta[];
  /** La ricevuta che arriverà passata l'attesa, se il file era buono. */
  inArrivo?: { tipo: "RC" | "MC"; messaggio: string };
}

// Nome del file per lo SDI: paese, identificativo fiscale del trasmittente, «_», progressivo
// alfanumerico fino a 5 caratteri, «.xml» (i file firmati, .xml.p7m, la simulazione non li tratta).
const NOME_FILE = /^[A-Z]{2}[A-Za-z0-9]{2,28}_[A-Za-z0-9]{1,5}\.xml$/;
const PREFISSO = "[Simulazione] ";

/** Che cosa farebbe lo SDI con un file buono: recapitarlo (RC) o non riuscirci (MC). */
function recapito(xml: string): { tipo: "RC" | "MC"; messaggio: string } {
  const codice = /<CodiceDestinatario>\s*([^<\s]*)\s*<\/CodiceDestinatario>/.exec(xml)?.[1] ?? "";
  const pec = /<PECDestinatario>\s*[^<\s]/.test(xml);
  if (codice === "XXXXXXX") {
    return {
      tipo: "MC",
      messaggio: `${PREFISSO}Mancata consegna: il cliente è estero e lo SDI non recapita fuori dall'Italia. La fattura è comunque emessa: mandane una copia al cliente.`,
    };
  }
  if (codice === "0000000" && !pec) {
    return {
      tipo: "MC",
      messaggio: `${PREFISSO}Mancata consegna: il cliente non ha un codice destinatario né una PEC. La fattura è comunque emessa e il cliente la trova nella sua area riservata del sito dell'Agenzia delle Entrate: mandagliene anche una copia.`,
    };
  }
  return {
    tipo: "RC",
    messaggio: codice === "0000000" ? `${PREFISSO}Consegnata alla PEC del cliente.` : `${PREFISSO}Consegnata al cliente (codice destinatario ${codice}).`,
  };
}

/** Un SDI finto, con il suo archivio in memoria. */
export function creaSdiFinto(opzioni: OpzioniSdiFinto = {}): InvioSdi {
  const orologio = opzioni.orologio ?? (() => new Date());
  const attesa = opzioni.attesaConsegnaMs ?? 60_000;
  const valida = opzioni.valida ?? ((xml: string) => validaFatturaPA(xml));
  const invii = new Map<string, InvioRegistrato>();
  const nomiUsati = new Set<string>();
  let contatore = 0;

  function registra(stato: StatoInvio, ricevute: Ricevuta[], inArrivo?: InvioRegistrato["inArrivo"]): EsitoInvio {
    contatore += 1;
    const identificativo = `FINTO-${String(contatore).padStart(6, "0")}`;
    invii.set(identificativo, { inviataIl: orologio().getTime(), stato, ricevute, inArrivo });
    return { identificativo, stato };
  }

  function scarto(codice: string, messaggio: string, errori?: string[]): EsitoInvio {
    const ricevuta: Ricevuta = { tipo: "NS", data: orologio().toISOString(), messaggio: `${PREFISSO}${messaggio}`, codice };
    if (errori) ricevuta.errori = errori;
    return registra("scartata", [ricevuta]);
  }

  return {
    nome: "finto",
    simulato: true,

    async invia(file: FileFattura): Promise<EsitoInvio> {
      const { xml, nomeFile } = file;
      if (typeof nomeFile !== "string" || !NOME_FILE.test(nomeFile)) {
        return scarto(
          "00001",
          `Nome file non valido: «${String(nomeFile)}». Deve essere paese, identificativo fiscale, «_», progressivo e «.xml», per esempio IT12345678903_00001.xml.`,
        );
      }
      // Come per lo SDI, un nome già ricevuto non si riusa, neanche dopo uno scarto.
      if (nomiUsati.has(nomeFile)) {
        return scarto("00002", `Nome file duplicato: «${nomeFile}» è già stato inviato. Ogni invio vuole un progressivo nuovo.`);
      }
      nomiUsati.add(nomeFile);
      if (typeof xml === "string" && Buffer.byteLength(xml, "utf8") > DIMENSIONE_MASSIMA) {
        return scarto("00003", "Il file supera i 5 MB ammessi dallo SDI.");
      }
      const esito = await valida(typeof xml === "string" ? xml : "");
      if (!esito.valida) {
        const quanti = esito.errori.length === 1 ? "1 errore" : `${esito.errori.length} errori`;
        return scarto("00200", `File non conforme al formato FatturaPA (${quanti}): ${esito.errori.join(" ")}`, esito.errori);
      }
      return registra("inviata", [], recapito(xml));
    },

    async stato(identificativo: string): Promise<StatoSdi> {
      const invio = invii.get(identificativo);
      if (!invio) throw new ErroreSdi(`Nessun invio con identificativo «${identificativo}».`);
      const arrivo = invio.inviataIl + attesa;
      if (invio.inArrivo && orologio().getTime() >= arrivo) {
        invio.ricevute.push({ tipo: invio.inArrivo.tipo, data: new Date(arrivo).toISOString(), messaggio: invio.inArrivo.messaggio });
        invio.stato = invio.inArrivo.tipo === "RC" ? "consegnata" : "non_consegnata";
        invio.inArrivo = undefined;
      }
      // Copie: chi legge non deve poter cambiare l'archivio.
      return {
        stato: invio.stato,
        ricevute: invio.ricevute.map((ricevuta) => ({ ...ricevuta, ...(ricevuta.errori ? { errori: [...ricevuta.errori] } : {}) })),
      };
    },
  };
}
