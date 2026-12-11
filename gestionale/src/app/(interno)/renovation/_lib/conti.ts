// I conti del modulo Renovation: le voci di un'offerta prese dal listino in vigore, i totali con
// l'IVA, l'incarico che nasce da un'offerta accettata, le sue tranche e il compenso del partner che
// ha segnalato il cliente. Ogni numero viene dal motore (@/conti) e dai parametri del gruppo
// «renovation»: qui si mettono insieme i pezzi, senza formule nuove e senza numeri scritti nel codice.
//
// Il modello delle offerte è quello dei dati veri e di prova: advisory e pacchetto preventivi stanno
// nell'offerta con il loro prezzo e «scalabile»; la voce di project management porta la fee GIÀ
// scalata (feeNetta); l'imponibile è la somma delle voci, cioè quanto il cliente paga in tutto.
//
// L'incarico che nasce da un'offerta accettata fattura TUTTA l'offerta: la fee concordata è
// l'imponibile dell'offerta (advisory, pacchetto e voci scritte a mano comprese), divisa nelle
// tranche del listino per il project management, in una sola tranche per gli altri servizi. Accanto
// restano la fee di listino del servizio (fee_calcolata), lo scomputo (advisory e pacchetto pagati
// in offerte di prima) e le voci «fuori listino» (scritte a mano, non scalabili), così che
// fee di listino − scomputo + fuori listino = fee concordata quando l'offerta segue il listino.
import {
  aggiungiMesi,
  centesimi,
  ciSonoErrori,
  compensoPartner,
  dividi,
  eDataIso,
  feeNetta,
  feeProgrammaInvestitori,
  feeProjectManagement,
  inCentesimi,
  sommaImporti,
  totaliConIva,
  tranche,
  vociListino,
  type Controllo,
  type DataIso,
  type ParametriRenovation,
  type RisultatoFeeNetta,
  type RisultatoFeeProjectManagement,
  type TotaliConIva,
} from "@/conti";
import { formatoEuro, formatoPercentuale } from "@/lib/formato";
import { SERVIZIO_DI_VOCE, VOCI_OFFERTA, type ServizioIncarico, type ServizioRiga, type VoceOfferta } from "../valori";

/** Una riga d'offerta da scrivere (senza id né posizione). */
export type RigaCalcolata = { servizio: ServizioRiga; descrizione: string; importo: number; scalabile: boolean };

/** Una riga d'offerta come la legge il conto: quanto basta per i totali e gli scalati. */
export type RigaPerConti = { servizio: ServizioRiga; importo: number; scalabile: boolean };

/**
 * Advisory e pacchetto già acquistati dal cliente in offerte accettate prima, che non avevano il
 * project management: si scalano dalla fee quando il cliente la firma. Imponibili, IVA esclusa.
 */
export type Acquistati = { advisory: number; pacchetto: number };

export const NESSUN_ACQUISTO: Acquistati = { advisory: 0, pacchetto: 0 };

function errore(messaggio: string): Controllo {
  return { codice: "dati_mancanti", livello: "errore", messaggio };
}

/** Il primo errore dei controlli, da mostrare a chi scrive (gli avvisi non fermano niente). */
export function primoErrore(controlli: readonly Controllo[]): string | null {
  return controlli.find((c) => c.livello === "errore")?.messaggio ?? null;
}

/** Una somma di importi al centesimo (vuota vale zero). */
function somma(valori: readonly number[]): number {
  return centesimi(sommaImporti(valori));
}

/** Il prezzo di listino di advisory o pacchetto, o null se nei parametri manca o non è valido. */
export function prezzoDiListino(renovation: ParametriRenovation, voce: "advisory" | "pacchetto"): number | null {
  return vociListino(renovation).find((v) => v.codice === voce)?.prezzo ?? null;
}

function euro(valore: number): string {
  return formatoEuro(valore, { decimali: Number.isInteger(valore) ? 0 : 2 });
}

/** Advisory e pacchetto che la fee netta ha scalato davvero, al centesimo. */
function scalatiDiNetta(netta: RisultatoFeeNetta): number {
  return somma([netta.advisoryScalato, netta.pacchettoScalato]);
}

/** La descrizione della voce di project management: budget, fee di listino, minimo e scalati. */
function descrizioneProjectManagement(fee: RisultatoFeeProjectManagement, netta: RisultatoFeeNetta): string {
  const scalati = scalatiDiNetta(netta);
  const parti = [`Project management sul budget lavori di ${euro(fee.budgetLavori ?? 0)}`, `fee ${euro(fee.fee)}${fee.minimoApplicato ? " (la minima)" : ""}`];
  if (scalati > 0) parti.push(`meno advisory e pacchetto già acquistati (${euro(scalati)})`);
  return parti.join(", ");
}

/**
 * La riga di una voce del listino. Il project management vuole il budget lavori e scala ciò che il
 * cliente ha già acquistato (`scalati`); il programma investitori vuole il prezzo di vendita stimato.
 * Con dati o parametri che mancano: nessuna riga e l'errore nei controlli, mai un importo inventato.
 */
export function rigaDiListino(
  voce: VoceOfferta,
  dati: { budgetLavori: number | null; prezzoVendita: number | null; scalati: Acquistati },
  renovation: ParametriRenovation,
): { riga: RigaCalcolata | null; controlli: Controllo[] } {
  const servizio = SERVIZIO_DI_VOCE[voce];
  switch (voce) {
    case "call":
      return { riga: { servizio, descrizione: "Call conoscitiva gratuita", importo: 0, scalabile: false }, controlli: [] };
    case "advisory":
    case "pacchetto": {
      const prezzo = prezzoDiListino(renovation, voce);
      const nome = voce === "advisory" ? "Advisory preliminare" : "Pacchetto preventivi e computo";
      if (prezzo === null) return { riga: null, controlli: [errore(`Il prezzo di «${nome}» non è nei parametri del listino: controllalo nelle impostazioni.`)] };
      return { riga: { servizio, descrizione: `${nome} (si scala dalla fee se il cliente firma l'incarico)`, importo: prezzo, scalabile: true }, controlli: [] };
    }
    case "project_management": {
      if (dati.budgetLavori === null) return { riga: null, controlli: [errore("Per il project management scrivi il budget lavori: la fee si calcola da lì.")] };
      const fee = feeProjectManagement(dati.budgetLavori, renovation);
      if (ciSonoErrori(fee.controlli)) return { riga: null, controlli: fee.controlli };
      const netta = feeNetta(fee.fee, dati.scalati);
      return {
        riga: { servizio, descrizione: descrizioneProjectManagement(fee, netta), importo: netta.feeNetta, scalabile: false },
        controlli: [...fee.controlli, ...netta.controlli],
      };
    }
    case "programma_investitori": {
      if (dati.prezzoVendita === null) return { riga: null, controlli: [errore("Per il programma investitori scrivi il prezzo di vendita stimato: la fee è una sua percentuale.")] };
      const fee = feeProgrammaInvestitori(dati.prezzoVendita, renovation);
      if (fee === null) return { riga: null, controlli: [errore("La percentuale del programma investitori non è nei parametri del listino: controllala nelle impostazioni.")] };
      const percentuale = formatoPercentuale(renovation.programmaInvestitori, { decimali: 2, minimiDecimali: 0 });
      return {
        riga: { servizio, descrizione: `Programma investitori: ${percentuale} del prezzo di vendita finale (stima su ${euro(dati.prezzoVendita)})`, importo: fee, scalabile: false },
        controlli: [],
      };
    }
  }
}

/**
 * Le righe di un'offerta nuova dalle voci scelte, sempre nell'ordine del listino. Il project
 * management scala advisory e pacchetto di questa offerta e quelli acquistati prima.
 */
export function righeDiListino(
  voci: readonly VoceOfferta[],
  dati: { budgetLavori: number | null; prezzoVendita: number | null; acquistati: Acquistati },
  renovation: ParametriRenovation,
): { righe: RigaCalcolata[]; controlli: Controllo[] } {
  const scelte = VOCI_OFFERTA.filter((v) => voci.includes(v));
  const nellOfferta = (voce: "advisory" | "pacchetto") => (scelte.includes(voce) ? (prezzoDiListino(renovation, voce) ?? 0) : 0);
  const scalati: Acquistati = {
    advisory: centesimi(dati.acquistati.advisory + nellOfferta("advisory")),
    pacchetto: centesimi(dati.acquistati.pacchetto + nellOfferta("pacchetto")),
  };
  const righe: RigaCalcolata[] = [];
  const controlli: Controllo[] = [];
  for (const voce of scelte) {
    const esito = rigaDiListino(voce, { budgetLavori: dati.budgetLavori, prezzoVendita: dati.prezzoVendita, scalati }, renovation);
    controlli.push(...esito.controlli);
    if (esito.riga) righe.push(esito.riga);
  }
  return { righe, controlli };
}

/**
 * Le regole sulle voci di un'offerta, perché l'incarico che ne nasce le fatturi tutte: una sola
 * voce di project management (la fee è una sola, sul budget); il programma investitori, che si
 * conosce e si paga solo alla vendita, in un'offerta senza altre voci a pagamento.
 */
export function controllaVoci(righe: readonly RigaPerConti[]): Controllo[] {
  const controlli: Controllo[] = [];
  if (righe.filter((r) => r.servizio === "project_management").length > 1) {
    controlli.push(errore("L'offerta ha già la voce di project management: ce ne va una sola. Se il budget è cambiato, ricalcolala."));
  }
  const programma = righe.filter((r) => r.servizio === "programma_investitori");
  if (programma.length > 1) controlli.push(errore("L'offerta ha già la voce del programma investitori: ce ne va una sola."));
  if (programma.length > 0 && righe.some((r) => r.servizio !== "programma_investitori" && r.importo !== 0)) {
    controlli.push(errore("Il programma investitori si paga alla vendita: va in un'offerta a sé, senza altre voci a pagamento."));
  }
  return controlli;
}

/** Quanto si scala dalla fee: le righe scalabili dell'offerta più ciò che il cliente ha già acquistato. */
export function scalatiDa(righe: readonly RigaPerConti[], acquistati: Acquistati): Acquistati {
  const delServizio = (servizio: ServizioRiga) => sommaImporti(righe.filter((r) => r.scalabile && r.servizio === servizio).map((r) => r.importo));
  return {
    advisory: centesimi(acquistati.advisory + delServizio("advisory")),
    pacchetto: centesimi(acquistati.pacchetto + delServizio("pacchetto_preventivi")),
  };
}

/** L'imponibile di un'offerta: la somma delle sue voci, al centesimo (senza voci vale zero). */
export function imponibileDi(righe: readonly { importo: number }[]): number {
  return somma(righe.map((r) => r.importo));
}

/** Imponibile, IVA e totale dell'offerta con l'aliquota del listino (una stima fiscale). */
export function totaliOfferta(righe: readonly { importo: number }[], aliquotaIva: number | null): TotaliConIva {
  return totaliConIva(imponibileDi(righe), aliquotaIva);
}

export type VerificaProjectManagement = {
  /** La fee scalata che il listino dà oggi per il budget dell'offerta, o null se non si calcola. */
  attesa: number | null;
  /** Quanto dicono le voci di project management dell'offerta. */
  scritta: number;
  coerente: boolean;
  dettaglio: RisultatoFeeProjectManagement | null;
  netta: RisultatoFeeNetta | null;
  /** Advisory e pacchetto scalati dalla fee, al centesimo: zero se non c'è niente da scalare o la fee non si calcola. */
  scalati: number;
  controlli: Controllo[];
};

/**
 * Le voci di project management dell'offerta tornano con il budget e con gli scalati? Null se
 * l'offerta non ne ha. Serve a dire «ricalcola» quando il budget o le voci sono cambiati dopo.
 */
export function verificaProjectManagement(
  righe: readonly RigaPerConti[],
  budgetLavori: number | null,
  acquistati: Acquistati,
  renovation: ParametriRenovation,
): VerificaProjectManagement | null {
  const voci = righe.filter((r) => r.servizio === "project_management");
  if (voci.length === 0) return null;
  const scritta = imponibileDi(voci);
  if (budgetLavori === null) {
    return {
      attesa: null,
      scritta,
      coerente: false,
      dettaglio: null,
      netta: null,
      scalati: 0,
      controlli: [errore("Manca il budget lavori dell'offerta: la fee di project management si calcola da lì.")],
    };
  }
  const dettaglio = feeProjectManagement(budgetLavori, renovation);
  if (ciSonoErrori(dettaglio.controlli)) return { attesa: null, scritta, coerente: false, dettaglio, netta: null, scalati: 0, controlli: dettaglio.controlli };
  const netta = feeNetta(dettaglio.fee, scalatiDa(righe, acquistati));
  return {
    attesa: netta.feeNetta,
    scritta,
    coerente: inCentesimi(netta.feeNetta) === inCentesimi(scritta),
    dettaglio,
    netta,
    scalati: scalatiDiNetta(netta),
    controlli: [...dettaglio.controlli, ...netta.controlli],
  };
}

// ─── Incarico e tranche ───────────────────────────────────────────────────────────────────────

export type TrancheCalcolata = { numero: number; descrizione: string; percentuale: number; importo: number };

/** Il servizio dell'incarico che nasce da un'offerta: il più ampio tra quelli delle sue voci. */
export function servizioIncaricoDa(righe: readonly { servizio: ServizioRiga }[]): ServizioIncarico | null {
  const ordine: ServizioIncarico[] = ["project_management", "programma_investitori", "pacchetto_preventivi", "advisory"];
  return ordine.find((s) => righe.some((r) => r.servizio === s)) ?? null;
}

/**
 * Una voce dell'offerta che la fee di listino del servizio non comprende. Project management: le
 * voci che non sono project management e non si scalano (le scalabili stanno già dentro la fee);
 * programma investitori: le voci di altri servizi; advisory e pacchetto: le voci di altri servizi.
 */
function fuoriDalListino(r: RigaPerConti, servizio: ServizioIncarico): boolean {
  if (servizio === "project_management") return r.servizio !== "project_management" && !r.scalabile;
  if (servizio === "programma_investitori") return r.servizio !== "programma_investitori";
  return r.servizio !== "advisory" && r.servizio !== "pacchetto_preventivi";
}

/** Le voci dell'offerta fuori dalla fee di listino del servizio: stanno nella fee concordata in più. */
export function fuoriListinoDi(righe: readonly RigaPerConti[], servizio: ServizioIncarico): number {
  return imponibileDi(righe.filter((r) => fuoriDalListino(r, servizio)));
}

/**
 * Le tranche di una fee: il project management con le frazioni del listino (parametro «tranche»),
 * gli altri servizi in una sola tranche. L'ultima prende i centesimi che avanzano (motore).
 */
export function trancheDiFee(fee: number | null, servizio: ServizioIncarico, renovation: ParametriRenovation): { tranche: TrancheCalcolata[]; controlli: Controllo[] } {
  if (fee === null) return { tranche: [], controlli: [errore("Manca la fee concordata: le tranche si calcolano da lì.")] };
  const percentuali = servizio === "project_management" ? renovation.tranche : [1];
  const esito = tranche(fee, percentuali);
  if (ciSonoErrori(esito.controlli)) return { tranche: [], controlli: esito.controlli };
  const quante = esito.importi.length;
  return {
    tranche: esito.importi.map((importo, indice) => {
      const percentuale = percentuali[indice] ?? 0;
      const descrizione =
        quante === 1 ? "Saldo della fee" : `Tranche ${indice + 1} di ${quante} (${formatoPercentuale(percentuale, { decimali: 2, minimiDecimali: 0 })})`;
      return { numero: indice + 1, descrizione, percentuale, importo };
    }),
    controlli: esito.controlli,
  };
}

/**
 * La fee di listino di un incarico: dal budget per il project management, dal prezzo di vendita
 * per il programma investitori; per advisory e pacchetto resta quella dell'offerta (`attuale`).
 */
export function feeDiListino(
  servizio: ServizioIncarico,
  dati: { budgetLavori: number | null; prezzoVendita: number | null; attuale: number | null },
  renovation: ParametriRenovation,
): { fee: number | null; dettaglio: RisultatoFeeProjectManagement | null; controlli: Controllo[] } {
  if (servizio === "project_management") {
    if (dati.budgetLavori === null) return { fee: null, dettaglio: null, controlli: [errore("Manca il budget lavori approvato: la fee di project management si calcola da lì.")] };
    const dettaglio = feeProjectManagement(dati.budgetLavori, renovation);
    return { fee: ciSonoErrori(dettaglio.controlli) ? null : dettaglio.fee, dettaglio, controlli: dettaglio.controlli };
  }
  if (servizio === "programma_investitori") {
    if (dati.prezzoVendita === null) return { fee: null, dettaglio: null, controlli: [errore("Manca il prezzo di vendita finale: la fee del programma investitori è una sua percentuale.")] };
    const fee = feeProgrammaInvestitori(dati.prezzoVendita, renovation);
    return { fee, dettaglio: null, controlli: fee === null ? [errore("La percentuale del programma investitori non è nei parametri del listino.")] : [] };
  }
  return { fee: dati.attuale, dettaglio: null, controlli: [] };
}

export type IncaricoCalcolato = {
  servizio: ServizioIncarico;
  feeCalcolata: number | null;
  scomputo: number;
  feeConcordata: number | null;
  tranche: TrancheCalcolata[];
  controlli: Controllo[];
};

/**
 * L'incarico che nasce da un'offerta accettata, che fattura tutte le sue voci. Prima le regole
 * delle voci (controllaVoci). Project management: fee di listino sul budget; scomputo = advisory e
 * pacchetto pagati in offerte di prima (quelli di questa offerta stanno nella fee e quindi nelle
 * tranche: non si scalano due volte); fee concordata = imponibile dell'offerta, nelle tranche del
 * listino. Programma investitori: la fee concordata si conosce solo con il prezzo di vendita finale,
 * quindi niente tranche per ora. Advisory e pacchetto: la fee concordata è l'imponibile
 * dell'offerta, in una sola tranche.
 */
export function incaricoDaOfferta(
  righe: readonly RigaPerConti[],
  dati: { budgetLavori: number | null; acquistati: Acquistati },
  renovation: ParametriRenovation,
): IncaricoCalcolato | { servizio: null; controlli: Controllo[] } {
  const servizio = servizioIncaricoDa(righe);
  if (!servizio) {
    return { servizio: null, controlli: [errore("L'offerta non ha servizi da incarico: advisory, pacchetto preventivi, project management o programma investitori.")] };
  }
  const regole = controllaVoci(righe);
  if (ciSonoErrori(regole)) return { servizio: null, controlli: regole };
  const imponibile = imponibileDi(righe);
  if (servizio === "project_management") {
    const listino = feeDiListino(servizio, { budgetLavori: dati.budgetLavori, prezzoVendita: null, attuale: null }, renovation);
    const netta = listino.fee === null ? null : feeNetta(listino.fee, dati.acquistati);
    const rate = trancheDiFee(imponibile, servizio, renovation);
    return {
      servizio,
      feeCalcolata: listino.fee,
      scomputo: netta ? scalatiDiNetta(netta) : 0,
      feeConcordata: imponibile,
      tranche: rate.tranche,
      controlli: [...listino.controlli.filter((c) => c.livello === "avviso"), ...(netta?.controlli ?? []), ...rate.controlli],
    };
  }
  const delListino = imponibileDi(righe.filter((r) => !fuoriDalListino(r, servizio)));
  if (servizio === "programma_investitori") {
    return { servizio, feeCalcolata: delListino, scomputo: 0, feeConcordata: null, tranche: [], controlli: [] };
  }
  const rate = trancheDiFee(imponibile, servizio, renovation);
  return { servizio, feeCalcolata: delListino, scomputo: 0, feeConcordata: imponibile, tranche: rate.tranche, controlli: rate.controlli };
}

/**
 * La fee che danno listino e offerta (fee di listino − scalati + voci fuori listino), quando la fee
 * concordata è diversa: va bene se è l'accordo firmato, ma lo si dice. Null se tornano o se manca
 * la fee di listino o quella concordata.
 */
export function scostamentoFee(i: { feeCalcolata: number | null; scomputo: number; feeConcordata: number | null; fuoriListino: number }): number | null {
  if (i.feeCalcolata === null || i.feeConcordata === null) return null;
  const atteso = centesimi(i.feeCalcolata - i.scomputo + i.fuoriListino);
  return inCentesimi(atteso) === inCentesimi(i.feeConcordata) ? null : atteso;
}

/**
 * La frazione della fee che una tranche scritta a mano rappresenta, con sei decimali come la
 * colonna; null se la fee manca, è zero o la tranche la supera.
 */
export function percentualeDi(importo: number, fee: number | null): number | null {
  if (fee === null || fee <= 0 || importo > fee) return null;
  const frazione = dividi(importo, fee);
  return frazione === null ? null : Math.round(frazione * 1e6) / 1e6;
}

export type RiepilogoTranche = {
  totale: number;
  incassato: number;
  fatturato: number;
  daFatturare: number;
  /** Fatturato e da fatturare: quanto resta da incassare, IVA esclusa. */
  daIncassare: number;
  /** Quanto manca (o avanza) perché le tranche sommino alla fee concordata; null se la fee manca. */
  differenza: number | null;
};

/** I numeri delle tranche di un incarico, rispetto alla fee concordata. */
export function riepilogoTranche(righe: readonly { importo: number; stato: string }[], feeConcordata: number | null): RiepilogoTranche {
  const di = (tiene: (stato: string) => boolean) => imponibileDi(righe.filter((r) => tiene(r.stato)));
  const totale = di(() => true);
  return {
    totale,
    incassato: di((s) => s === "incassata"),
    fatturato: di((s) => s === "fatturata"),
    daFatturare: di((s) => s === "da_fatturare"),
    daIncassare: di((s) => s !== "incassata"),
    differenza: feeConcordata === null ? null : centesimi(feeConcordata - totale),
  };
}

// ─── Partner ──────────────────────────────────────────────────────────────────────────────────

export type CompensoTranche = { numero: number; compenso: number | null; rientra: boolean | null };

export type CompensiPartner = {
  righe: CompensoTranche[];
  /** La somma dei compensi delle tranche che rientrano nei mesi. */
  totale: number;
  /** L'ultimo giorno in cui una tranche dà diritto al compenso (null se mancano dati o parametri). */
  scadenza: DataIso | null;
  percentuale: number | null;
  mesi: number | null;
  controlli: Controllo[];
};

/**
 * Il compenso del partner che ha segnalato il cliente, tranche per tranche: la percentuale del
 * listino della nostra fee, se la tranche scade entro i mesi dalla segnalazione (la data del primo
 * contatto). Una tranche senza scadenza non si giudica: compenso mancante, non zero.
 */
export function compensiPartner(
  righe: readonly { numero: number; importo: number; scadenza: string | null }[],
  dataSegnalazione: string | null,
  renovation: ParametriRenovation,
): CompensiPartner {
  const controlli: Controllo[] = [];
  const conti = righe.map((t): CompensoTranche => {
    if (!t.scadenza || !dataSegnalazione) return { numero: t.numero, compenso: null, rientra: null };
    const esito = compensoPartner({ feeNostra: t.importo, dataSegnalazione, dataFee: t.scadenza }, renovation);
    if (ciSonoErrori(esito.controlli)) {
      for (const c of esito.controlli) if (!controlli.some((x) => x.messaggio === c.messaggio)) controlli.push(c);
      return { numero: t.numero, compenso: null, rientra: null };
    }
    return { numero: t.numero, compenso: esito.compenso, rientra: esito.rientra };
  });
  const partner = renovation.partner as Partial<ParametriRenovation["partner"]> | undefined;
  const mesi = typeof partner?.mesi === "number" && Number.isInteger(partner.mesi) && partner.mesi >= 0 ? partner.mesi : null;
  const percentuale = typeof partner?.percentuale === "number" && partner.percentuale >= 0 && partner.percentuale <= 1 ? partner.percentuale : null;
  return {
    righe: conti,
    totale: somma(conti.map((c) => c.compenso ?? 0)),
    scadenza: dataSegnalazione && eDataIso(dataSegnalazione) && mesi !== null ? aggiungiMesi(dataSegnalazione, mesi) : null,
    percentuale,
    mesi,
    controlli,
  };
}

// ─── Calcolatore del listino ──────────────────────────────────────────────────────────────────

export type RataCalcolatore = { numero: number; percentuale: number; importo: number; totali: TotaliConIva };

export type CalcoloFee = {
  fee: RisultatoFeeProjectManagement;
  netta: RisultatoFeeNetta | null;
  /** Advisory e pacchetto scalati, al centesimo; null se la fee non si calcola. */
  scalati: number | null;
  rate: RataCalcolatore[];
  /**
   * Imponibile, IVA e totale della fee netta. Con le tranche sono la somma delle tranche: ogni
   * tranche è una fattura con la sua IVA, quindi il totale è quello che il cliente paga davvero.
   */
  totali: TotaliConIva | null;
  controlli: Controllo[];
};

/** I totali della fee netta: quelli delle tranche sommati, se ci sono tutti; se no quelli della fee intera. */
function totaliDelleRate(feeNetta: number, rate: readonly RataCalcolatore[], aliquotaIva: number | null): TotaliConIva {
  const intera = totaliConIva(feeNetta, aliquotaIva);
  const iva = rate.map((t) => t.totali.iva);
  const totali = rate.map((t) => t.totali.totale);
  if (rate.length === 0 || intera.iva === null || iva.some((x) => x === null) || totali.some((x) => x === null)) return intera;
  return { ...intera, iva: somma(iva.map((x) => x ?? 0)), totale: somma(totali.map((x) => x ?? 0)) };
}

/**
 * Il calcolatore della pagina Listino: budget lavori → fee a scaglioni, minimo, advisory e
 * pacchetto scalati (al prezzo di listino, se il cliente li ha presi), tranche e IVA.
 */
export function calcolaFee(budgetLavori: number | null, presi: { advisory: boolean; pacchetto: boolean }, renovation: ParametriRenovation): CalcoloFee {
  const fee = feeProjectManagement(budgetLavori, renovation);
  if (ciSonoErrori(fee.controlli)) return { fee, netta: null, scalati: null, rate: [], totali: null, controlli: fee.controlli };
  const pagati: Acquistati = {
    advisory: presi.advisory ? (prezzoDiListino(renovation, "advisory") ?? 0) : 0,
    pacchetto: presi.pacchetto ? (prezzoDiListino(renovation, "pacchetto") ?? 0) : 0,
  };
  const netta = feeNetta(fee.fee, pagati);
  const esito = trancheDiFee(netta.feeNetta, "project_management", renovation);
  const rate = esito.tranche.map((t) => ({ numero: t.numero, percentuale: t.percentuale, importo: t.importo, totali: totaliConIva(t.importo, renovation.iva) }));
  return {
    fee,
    netta,
    scalati: scalatiDiNetta(netta),
    rate,
    totali: totaliDelleRate(netta.feeNetta, rate, renovation.iva),
    controlli: [...fee.controlli, ...netta.controlli, ...esito.controlli],
  };
}

// ─── Le voci da offrire ───────────────────────────────────────────────────────────────────────

export type VoceDaOffrire = {
  voce: VoceOfferta;
  nome: string;
  /** Il prezzo o la regola del listino, già scritti: «300 € più IVA», «9% fino a 120.000 €, …». */
  prezzo: string;
  /** Come si applica, dal motore: «Si scala dalla fee se il cliente firma», … */
  nota: string;
  /** Falso se nei parametri manca ciò che serve per calcolarla: allora non si offre. */
  disponibile: boolean;
};

function percento(frazione: number): string {
  return formatoPercentuale(frazione, { decimali: 2, minimiDecimali: 0 });
}

/**
 * Gli scaglioni del project management in parole, marginali come li calcola il motore: «9% fino a
 * 120.000 €, 6% da 120.000 a 350.000 €, 4% oltre 350.000 €; minimo 8.000 €». Null se i parametri
 * non bastano (il motore lo dice nei suoi controlli).
 */
export function regolaProjectManagement(renovation: ParametriRenovation): string | null {
  const prova = feeProjectManagement(0, renovation);
  if (ciSonoErrori(prova.controlli) || prova.minimo === null) return null;
  const scaglioni = renovation.projectManagement.scaglioni;
  const unico = scaglioni.length === 1 ? scaglioni[0] : undefined;
  if (unico && unico.fino === null) return `${percento(unico.aliquota)} di tutto il budget; minimo ${euro(prova.minimo)}`;
  let da = 0;
  const parti = scaglioni.map((s) => {
    const parte =
      s.fino === null ? `${percento(s.aliquota)} oltre ${euro(da)}` : da === 0 ? `${percento(s.aliquota)} fino a ${euro(s.fino)}` : `${percento(s.aliquota)} da ${euro(da)} a ${euro(s.fino)}`;
    da = s.fino ?? da;
    return parte;
  });
  return `${parti.join(", ")}; minimo ${euro(prova.minimo)}`;
}

/** Le voci che un'offerta può prendere dal listino in vigore, con il prezzo scritto e se si possono offrire. */
export function vociDaOffrire(renovation: ParametriRenovation): VoceDaOffrire[] {
  const listino = vociListino(renovation);
  return VOCI_OFFERTA.map((voce): VoceDaOffrire => {
    const delListino = listino.find((v) => v.codice === voce);
    const nome = delListino?.nome ?? voce;
    const nota = delListino?.nota ?? "";
    switch (voce) {
      case "call":
        return { voce, nome, prezzo: "Gratuita", nota, disponibile: true };
      case "advisory":
      case "pacchetto": {
        const prezzo = prezzoDiListino(renovation, voce);
        return { voce, nome, prezzo: prezzo === null ? "Prezzo mancante" : `${euro(prezzo)} più IVA`, nota, disponibile: prezzo !== null };
      }
      case "project_management": {
        const regola = regolaProjectManagement(renovation);
        return { voce, nome, prezzo: regola ?? "Scaglioni mancanti", nota, disponibile: regola !== null };
      }
      case "programma_investitori": {
        const disponibile = feeProgrammaInvestitori(0, renovation) !== null;
        return { voce, nome, prezzo: disponibile ? `${percento(renovation.programmaInvestitori)} del prezzo di vendita` : "Percentuale mancante", nota, disponibile };
      }
    }
  });
}
