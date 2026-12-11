// Costanti, nomi e tipi delle fatture, senza JSX né codice del server: li usano le pagine, il
// modulo nel browser, le azioni, il server (src/server/moduli/fatture.ts) e le prove. Gli stati
// sono quelli del vincolo su fatture.stato (0009): una prova lo controlla.
import type { Tono } from "@/ui";

export const DIREZIONI = ["attiva", "passiva"] as const;
export type Direzione = (typeof DIREZIONI)[number];

export const NOMI_DIREZIONI: Record<Direzione, string> = { attiva: "Emessa", passiva: "Ricevuta" };
export const NOMI_DIREZIONI_PLURALE: Record<Direzione, string> = { attiva: "Fatture emesse", passiva: "Fatture ricevute" };

/** Le nostre società: i loro dati (denominazione, partita IVA, IBAN, prefisso dei numeri) sono parametri. */
export const SOCIETA = ["group", "renovation"] as const;
export type Societa = (typeof SOCIETA)[number];
export const NOMI_SOCIETA: Record<Societa, string> = { group: "Ragoni Group", renovation: "Ragoni Renovation" };

export const STATI = ["bozza", "emessa", "inviata", "consegnata", "scartata", "ricevuta", "pagata", "annullata"] as const;
export type Stato = (typeof STATI)[number];

/** Gli stati che una fattura ricevuta può avere (vincolo della 0009). */
export const STATI_PASSIVE: readonly Stato[] = ["bozza", "ricevuta", "pagata", "annullata"];

/** Il nome dello stato, che per «pagata» dipende dal verso: incassata o pagata. */
export function nomeStato(stato: Stato, direzione: Direzione): string {
  switch (stato) {
    case "bozza":
      return "Bozza";
    case "emessa":
      return "Emessa";
    case "inviata":
      return "Inviata allo SDI";
    case "consegnata":
      return "Consegnata";
    case "scartata":
      return "Scartata dallo SDI";
    case "ricevuta":
      return "Da pagare";
    case "pagata":
      return direzione === "attiva" ? "Incassata" : "Pagata";
    case "annullata":
      return "Annullata";
  }
}

export const TONI_STATI: Record<Stato, Tono> = {
  bozza: "spento",
  emessa: "neutro",
  inviata: "neutro",
  consegnata: "positivo",
  scartata: "negativo",
  ricevuta: "attenzione",
  pagata: "positivo",
  annullata: "spento",
};

/** Ancora da incassare o da pagare: non bozza, non pagata, non annullata. */
export function eAperta(stato: Stato): boolean {
  return stato !== "bozza" && stato !== "pagata" && stato !== "annullata";
}

/** Filtri sulla scadenza del pagamento (?scadenza=). */
export const FILTRI_SCADENZA = ["aperte", "scadute", "settimana", "mese", "senza"] as const;
export type FiltroScadenza = (typeof FILTRI_SCADENZA)[number];
export const NOMI_FILTRI_SCADENZA: Record<FiltroScadenza, string> = {
  aperte: "Da incassare o da pagare",
  scadute: "Scadute e non pagate",
  settimana: "In scadenza entro 7 giorni",
  mese: "In scadenza entro 30 giorni",
  senza: "Senza scadenza",
};

/** Ordinamenti dell'elenco (?ordina=). */
export const ORDINI = ["data", "numero", "totale", "scadenza", "controparte"] as const;
export type OrdineFatture = (typeof ORDINI)[number];

/** Righe al massimo in una fattura: oltre, meglio dividerla. */
export const MASSIMO_RIGHE = 100;

/** Il nome di ogni campo, per il riepilogo degli errori del modulo. */
export const NOMI_CAMPI_FATTURA: Readonly<Record<string, string>> = {
  societa: "Società",
  tipoDocumento: "Tipo di documento",
  numero: "Numero",
  data: "Data",
  controparte: "Cliente o fornitore",
  operazione: "Operazione",
  cantiere: "Cantiere",
  descrizione: "Causale",
  scadenza: "Scadenza del pagamento",
  ritenuta: "Ritenuta d'acconto",
  righe: "Righe",
};

/** Il nome di un campo di una riga: «Riga 2, prezzo». */
export function nomeCampoRiga(campo: string): string | null {
  const trovato = /^righe\.(\d+)\.(\w+)$/.exec(campo);
  if (!trovato) return null;
  const nomi: Record<string, string> = {
    descrizione: "descrizione",
    quantita: "quantità",
    unitaMisura: "unità di misura",
    prezzoUnitario: "prezzo",
    aliquotaIva: "aliquota IVA",
    natura: "natura",
    riferimentoNormativo: "riferimento normativo",
  };
  return `Riga ${Number(trovato[1]) + 1}, ${nomi[trovato[2] ?? ""] ?? trovato[2]}`;
}

/** Una riga del modulo, come testo scritto (i numeri all'italiana: li legge il server). */
export interface RigaModulo {
  descrizione: string;
  quantita: string;
  unitaMisura: string;
  prezzoUnitario: string;
  aliquotaIva: string;
  natura: string;
  riferimentoNormativo: string;
}

export const RIGA_VUOTA: RigaModulo = {
  descrizione: "",
  quantita: "1",
  unitaMisura: "",
  prezzoUnitario: "",
  aliquotaIva: "",
  natura: "",
  riferimentoNormativo: "",
};

/** Le righe scritte nel modulo (campi «righe.0.descrizione», «righe.0.quantita»…), nell'ordine. */
export function righeDaCampi(campi: Readonly<Record<string, string>>): RigaModulo[] {
  const righe = new Map<number, RigaModulo>();
  for (const [nome, valore] of Object.entries(campi)) {
    const trovato = /^righe\.(\d{1,3})\.(\w+)$/.exec(nome);
    if (!trovato) continue;
    const indice = Number(trovato[1]);
    const campo = trovato[2] as keyof RigaModulo;
    if (!(campo in RIGA_VUOTA)) continue;
    const riga = righe.get(indice) ?? { ...RIGA_VUOTA, quantita: "" };
    riga[campo] = valore;
    righe.set(indice, riga);
  }
  return [...righe.entries()].sort((a, b) => a[0] - b[0]).map(([, riga]) => riga);
}

/** Una riga del modulo lasciata del tutto vuota (si salta, non è un errore). */
export function rigaVuota(riga: RigaModulo): boolean {
  return [riga.descrizione, riga.prezzoUnitario, riga.aliquotaIva, riga.natura, riga.riferimentoNormativo, riga.unitaMisura].every((v) => v.trim() === "");
}

/** Le opzioni dei moduli, preparate dal server. */
export interface OpzioneConDettaglio {
  valore: string;
  etichetta: string;
}

/** Gli stati nel filtro dell'elenco, dove emesse e ricevute stanno insieme. */
export const NOMI_STATI_FILTRO: Record<Stato, string> = {
  bozza: "Bozza",
  emessa: "Emessa, da inviare",
  inviata: "Inviata allo SDI",
  consegnata: "Consegnata",
  scartata: "Scartata dallo SDI",
  ricevuta: "Ricevuta, da pagare",
  pagata: "Pagata o incassata",
  annullata: "Annullata",
};

/** Percorsi delle pagine delle fatture. */
export const PERCORSO_FATTURE = "/fatture";
export const PER_PAGINA_FATTURE = 50;

/** Lo stato dell'invio allo SDI (fatture.sdi_stato), in parole. */
export const NOMI_STATI_SDI: Readonly<Record<string, string>> = {
  inviata: "Inviata, in attesa dell'esito",
  scartata: "Scartata dallo SDI",
  consegnata: "Consegnata al cliente",
  non_consegnata: "Non recapitata: il cliente la trova nel suo cassetto fiscale",
  accettata: "Accettata dalla pubblica amministrazione",
  rifiutata: "Rifiutata dalla pubblica amministrazione",
  decorrenza_termini: "Decorrenza termini (pubblica amministrazione)",
};

/** I campi della fattura nello storico delle modifiche. */
export const NOMI_STORICO_FATTURA: Readonly<Record<string, string>> = {
  numero: "Numero",
  data: "Data",
  stato: "Stato",
  societa: "Società",
  tipo_documento: "Tipo di documento",
  controparte_id: "Cliente o fornitore",
  operazione_id: "Operazione",
  cantiere_id: "Cantiere",
  descrizione: "Causale",
  imponibile: "Imponibile",
  iva: "IVA",
  ritenuta: "Ritenuta",
  scadenza: "Scadenza",
  pagata_il: "Pagata il",
  sdi_stato: "Stato dell'invio",
  sdi_identificativo: "Identificativo SDI",
  sdi_progressivo: "Progressivo d'invio",
  note: "Nota interna",
  sdi_messaggio: "Messaggio dello SDI",
};
