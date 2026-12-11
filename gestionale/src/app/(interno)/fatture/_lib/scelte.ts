// Dalle scelte e dalla scheda del server ai valori del modulo della fattura: le tendine (con i nomi
// leggibili) e i numeri scritti all'italiana, come li riscrive una persona («1.250,50», «22»).
// Puro: lo usano le pagine «nuova» e «modifica», e le prove.
import { formatoNumero } from "@/lib/formato";
import type { SchedaFattura, ScelteFattura } from "@/server/moduli/fatture";
import type { ScelteModulo, ValoriFattura } from "../ModuloFattura";
import { NOMI_SOCIETA, type Direzione, type RigaModulo } from "../tipi";

export function scelteModulo(s: ScelteFattura): ScelteModulo {
  return {
    controparti: s.controparti.map((k) => ({
      id: k.id,
      nome: k.nome,
      tipo: k.tipo,
      partitaIva: k.partita_iva,
      codiceDestinatario: k.codice_destinatario,
      pec: k.pec,
    })),
    operazioni: s.operazioni.map((o) => ({ valore: o.id, etichetta: `${o.codice} · ${o.nome}` })),
    cantieri: s.cantieri.map((c) => ({ valore: c.id, etichetta: `${c.codice} · ${c.nome}` })),
    aliquote: s.aliquote,
    nature: s.nature.map((n) => ({ valore: n.codice, etichetta: `${n.codice} · ${n.descrizione}` })),
    tipiDocumento: s.tipiDocumento.map((t) => ({ valore: t.codice, etichetta: `${t.nome} (${t.codice})` })),
    societa: s.societa.map((x) => ({
      valore: x.chiave,
      etichetta: NOMI_SOCIETA[x.chiave],
      descrizione: x.esempio ? `${x.denominazione}: dati di esempio, da sostituire nei parametri` : x.denominazione,
    })),
  };
}

/** Un numero come lo riscrive una persona: «2», «1,5», «1.250,50». */
export function numeroPerModulo(valore: number, decimali: number, minimi = 0): string {
  return formatoNumero(valore, { decimali, minimiDecimali: minimi });
}

/** I valori di una fattura che c'è già, per correggerla. */
export function valoriDaScheda(f: SchedaFattura): ValoriFattura {
  const righe: RigaModulo[] = f.righe.map((r) => ({
    descrizione: r.descrizione,
    quantita: numeroPerModulo(r.quantita, 3),
    unitaMisura: r.unita_misura ?? "",
    prezzoUnitario: numeroPerModulo(r.prezzo_unitario, 2, 2),
    aliquotaIva: numeroPerModulo(r.aliquota_iva, 2),
    natura: r.natura ?? "",
    riferimentoNormativo: r.riferimento_normativo ?? "",
  }));
  return {
    fattura: f.id,
    direzione: f.direzione,
    societa: f.societa,
    tipoDocumento: f.tipo_documento,
    numero: f.direzione === "passiva" ? f.numero : "",
    data: f.data,
    scadenza: f.scadenza ?? "",
    controparte: f.controparte_id,
    operazione: f.operazione_id ?? "",
    cantiere: f.cantiere_id ?? "",
    descrizione: f.descrizione ?? "",
    ritenuta: f.ritenuta > 0 ? numeroPerModulo(f.ritenuta, 2, 2) : "",
    righe,
  };
}

/** I valori di una fattura nuova: oggi, e quello che arriva dall'indirizzo (cliente, operazione…). */
export function valoriNuovi(direzione: Direzione, oggi: string, da: Partial<Pick<ValoriFattura, "societa" | "controparte" | "operazione" | "cantiere">> = {}): ValoriFattura {
  return {
    direzione,
    societa: da.societa ?? "",
    tipoDocumento: "TD01",
    numero: "",
    data: oggi,
    scadenza: "",
    controparte: da.controparte ?? "",
    operazione: da.operazione ?? "",
    cantiere: da.cantiere ?? "",
    descrizione: "",
    ritenuta: "",
    righe: [],
  };
}
