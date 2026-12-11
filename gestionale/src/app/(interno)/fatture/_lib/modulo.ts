// La lettura del modulo di una fattura: dai campi scritti (numeri all'italiana: «1.250,50», «22»)
// ai dati per il server, con gli errori per campo e gli stessi nomi del modulo («righe.0.prezzo…»).
// Le righe lasciate del tutto vuote si saltano; gli errori che il server dà sulle righe rimaste si
// riportano alla riga giusta del modulo (rimappaErrori). Puro: lo usano l'azione, il modulo nel
// browser (per i totali mentre si scrive) e le prove.
import { leggiNumero } from "@/lib/formato";
import type { DatiFattura, DatiRiga } from "@/server/moduli/fatture";
import { DIREZIONI, righeDaCampi, rigaVuota, type Direzione, type RigaModulo, type Societa } from "../tipi";
import type { RigaPerTotali } from "./totali";

/** Un numero scritto all'italiana: undefined se il campo è vuoto, NaN se non è un numero. */
export function numeroScritto(testo: string | undefined): number | undefined {
  if (testo === undefined || testo.trim() === "") return undefined;
  const numero = leggiNumero(testo);
  return numero === null ? Number.NaN : numero;
}

/** La riga per i totali mentre si scrive: null finché prezzo, quantità e aliquota non sono numeri. */
export function rigaPerTotali(r: RigaModulo): RigaPerTotali | null {
  const quantita = numeroScritto(r.quantita) ?? 1;
  const prezzo = numeroScritto(r.prezzoUnitario);
  const aliquota = numeroScritto(r.aliquotaIva) ?? 0;
  if (prezzo === undefined || [quantita, prezzo, aliquota].some((n) => !Number.isFinite(n))) return null;
  return {
    quantita,
    prezzoUnitario: prezzo,
    aliquotaIva: aliquota,
    natura: aliquota === 0 ? r.natura || null : null,
    riferimentoNormativo: aliquota === 0 ? r.riferimentoNormativo.trim() || null : null,
  };
}

export interface ModuloLetto {
  dati: DatiFattura;
  /** Errori di scrittura (un numero che non è un numero), già con i nomi del modulo. */
  errori: Record<string, string>;
  /** Per ogni riga mandata al server, l'indice della riga nel modulo. */
  indici: number[];
}

/** Dai campi del modulo ai dati della fattura. Il verso arriva da un campo nascosto. */
export function datiDaModulo(campi: Readonly<Record<string, string>>): ModuloLetto {
  const errori: Record<string, string> = {};
  const testo = (nome: string): string | undefined => campi[nome]?.trim() || undefined;
  const direzione: Direzione = DIREZIONI.find((d) => d === campi.direzione) ?? "attiva";

  const righe: DatiRiga[] = [];
  const indici: number[] = [];
  righeDaCampi(campi).forEach((r, i) => {
    if (rigaVuota(r)) return;
    const campo = (nome: string) => `righe.${i}.${nome}`;
    const quantita = numeroScritto(r.quantita) ?? 1;
    const prezzo = numeroScritto(r.prezzoUnitario);
    const aliquota = numeroScritto(r.aliquotaIva);
    if (Number.isNaN(quantita)) errori[campo("quantita")] = "Scrivi la quantità, per esempio 1 o 2,5.";
    if (prezzo === undefined) errori[campo("prezzoUnitario")] = "Scrivi il prezzo unitario, per esempio 1.250,50.";
    else if (Number.isNaN(prezzo)) errori[campo("prezzoUnitario")] = "Scrivi il prezzo come un importo, per esempio 1.250,50.";
    if (aliquota === undefined && !r.natura) errori[campo("aliquotaIva")] = "Scrivi l'aliquota IVA in percento (22, 10, 4), o 0 con la natura.";
    else if (aliquota !== undefined && Number.isNaN(aliquota)) errori[campo("aliquotaIva")] = "Scrivi l'aliquota in percento, per esempio 22.";
    righe.push({
      descrizione: r.descrizione.trim(),
      quantita,
      unitaMisura: r.unitaMisura.trim() || undefined,
      prezzoUnitario: prezzo ?? Number.NaN,
      aliquotaIva: aliquota ?? 0,
      natura: r.natura || undefined,
      riferimentoNormativo: r.riferimentoNormativo.trim() || undefined,
    });
    indici.push(i);
  });

  let ritenuta: number | undefined;
  if (direzione === "passiva") {
    ritenuta = numeroScritto(campi.ritenuta);
    if (ritenuta !== undefined && Number.isNaN(ritenuta)) errori.ritenuta = "Scrivi la ritenuta come un importo, per esempio 200 o 1.250,50.";
  }

  const dati: DatiFattura = {
    direzione,
    societa: (testo("societa") ?? "") as Societa,
    tipoDocumento: testo("tipoDocumento") ?? "TD01",
    numero: direzione === "passiva" ? testo("numero") : undefined,
    data: testo("data") ?? "",
    controparteId: testo("controparte") ?? "",
    operazioneId: testo("operazione"),
    cantiereId: testo("cantiere"),
    descrizione: testo("descrizione"),
    scadenza: testo("scadenza"),
    ritenuta,
    righe,
  };
  return { dati, errori, indici };
}

/** Gli errori del server sulle righe («righe.1.prezzo…»), riportati alla riga del modulo. */
export function rimappaErrori(errori: Readonly<Record<string, string>>, indici: readonly number[]): Record<string, string> {
  const fuori: Record<string, string> = {};
  for (const [nome, messaggio] of Object.entries(errori)) {
    const trovato = /^righe\.(\d+)\.(\w+)$/.exec(nome);
    const indice = trovato ? indici[Number(trovato[1])] : undefined;
    fuori[trovato && indice !== undefined ? `righe.${indice}.${trovato[2]}` : nome] = messaggio;
  }
  return fuori;
}
