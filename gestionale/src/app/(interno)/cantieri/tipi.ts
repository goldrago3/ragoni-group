// Nomi dei campi dei moduli del modulo Cantieri (per il riepilogo degli errori) e i tipi che
// passano tra le azioni e i moduli nel browser. Stanno qui perché un file "use server"
// esporta solo funzioni async.
import type { StatoAzione } from "@/lib/moduli";

export const NOMI_CAMPI_CANTIERE = {
  committente: "Per chi sono i lavori",
  beneId: "Immobile",
  clienteId: "Cliente",
  operazioneId: "Operazione",
  stato: "Stato",
  inizioPrevisto: "Inizio previsto",
  finePrevista: "Fine prevista",
  inizioEffettivo: "Inizio effettivo",
  fineEffettiva: "Fine effettiva",
  budgetLavori: "Budget lavori",
  descrizione: "Descrizione dei lavori",
} as const;

export const NOMI_CAMPI_VOCE_COMPUTO = {
  prezziarioId: "Dal prezziario",
  codice: "Codice del Prezzario regionale",
  categoria: "Categoria",
  descrizione: "Lavorazione",
  unitaMisura: "Unità di misura",
  quantita: "Quantità",
  prezzoRiferimento: "Prezzo unitario di riferimento",
} as const;

export const NOMI_CAMPI_PREVENTIVO = {
  impresaId: "Impresa",
  numero: "Numero del preventivo",
  data: "Data",
  importo: "Totale IVA esclusa",
  stato: "Stato",
  visibileCliente: "Visibile al cliente",
  note: "Note",
} as const;

export const NOMI_CAMPI_VOCI_PREVENTIVO = {
  descrizione: "Descrizione",
  unitaMisura: "Unità",
  quantita: "Quantità",
  prezzoUnitario: "Prezzo unitario",
  importo: "Importo",
} as const;

export const NOMI_CAMPI_SAL = {
  impresaId: "Impresa",
  numero: "Numero del SAL",
  data: "Data",
  periodoDal: "Lavori dal",
  periodoAl: "Lavori al",
  importo: "Importo del SAL",
  ritenuta: "Ritenuta di garanzia",
  note: "Note",
  invio: "Salva o presenta",
  descrizione: "Descrizione",
  percentuale: "Avanzamento",
  importoVoce: "Importo della voce",
} as const;

export const NOMI_CAMPI_DECISIONE_SAL = { esito: "Decisione", nota: "Nota per l'impresa" } as const;
export const NOMI_CAMPI_RITENUTA = { ritenuta: "Ritenuta di garanzia", note: "Note" } as const;

export const NOMI_CAMPI_VARIANTE = {
  numero: "Numero",
  data: "Data",
  descrizione: "Che cosa cambia",
  impresaId: "Impresa",
  importo: "Effetto sul costo",
  giorni: "Giorni in più o in meno",
  note: "Note",
} as const;

export const NOMI_CAMPI_PAGAMENTO = {
  beneficiarioId: "Chi riceve",
  salId: "SAL",
  descrizione: "Descrizione",
  importo: "Importo",
  dataPrevista: "Data prevista",
  stato: "Stato",
  dataPagamento: "Pagato il",
  note: "Note",
} as const;

export const NOMI_CAMPI_DIARIO = {
  data: "Giorno",
  testo: "Che cosa è successo",
  meteo: "Meteo",
  presenze: "Chi c'era",
  visibileCliente: "Visibile al cliente",
  visibileInvestitori: "Visibile agli investitori",
  foto: "Foto",
} as const;

export const NOMI_CAMPI_ATTIVITA = {
  titolo: "Attività",
  fase: "Fase",
  inizio: "Inizio",
  fine: "Fine",
  completamento: "Avanzamento",
  stato: "Stato",
  responsabileId: "Chi la esegue",
  dipendeDa: "Dopo l'attività",
  visibileCliente: "Visibile al cliente",
  note: "Note di cantiere",
} as const;

export const NOMI_CAMPI_AVANZAMENTO = { stato: "Stato", completamento: "Avanzamento", note: "Note di cantiere" } as const;

export const NOMI_CAMPI_PREZZO = {
  lavorazione: "Lavorazione",
  categoria: "Categoria",
  unitaMisura: "Unità di misura",
  prezzoUnitario: "Prezzo unitario",
  fonte: "Da dove viene",
  impresaId: "Impresa",
  codiceRegionale: "Codice del Prezzario regionale",
  data: "Data del prezzo",
  cantiereId: "Cantiere",
  note: "Note",
} as const;

/**
 * I nomi per il riepilogo degli errori, con quelli delle righe ripetute: «prezzoUnitario.3»
 * diventa «Prezzo unitario (riga 4)».
 */
export function nomiConRighe(nomi: Readonly<Record<string, string>>, errori: Readonly<Record<string, string>> | undefined): Record<string, string> {
  const tutti: Record<string, string> = { ...nomi };
  for (const chiave of Object.keys(errori ?? {})) {
    const [campo, indice] = chiave.split(".");
    if (campo === undefined || indice === undefined || !/^\d+$/.test(indice)) continue;
    tutti[chiave] = `${nomi[campo] ?? campo} (riga ${Number(indice) + 1})`;
  }
  return tutti;
}

/** Il primo passo del caricamento diretto di una foto grande: il link firmato e la ricevuta. */
export type PrenotazioneFoto = { ok: true; indirizzo: string; ricevuta: string } | { ok: false; stato: StatoAzione };

/** Dopo il salvataggio di una voce del diario: l'id, per caricarci le foto. */
export type EsitoVoceDiario = StatoAzione & { diarioId?: string };

/** Un prezzo del prezziario da proporre nel computo: i dati per riempire la voce. */
export interface PrezzoProposto {
  id: string;
  etichetta: string;
  categoria: string;
  lavorazione: string;
  unitaMisura: string;
  prezzo: number;
  codiceRegionale: string | null;
}

/** Una voce del computo come la vede il modulo di un preventivo o di un SAL. */
export interface VoceDaPrezzare {
  computoVoceId: string;
  categoria: string;
  descrizione: string;
  unitaMisura: string;
  quantita: number;
}
