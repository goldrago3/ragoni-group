// Rileggere un calcolo salvato. Dati, parametri e risultato sono JSON scritti dal gestionale, dallo
// strumento MCP, dal modulo delle aste o a mano: qui si separano e si rifanno i conti con il motore
// (@/conti) e gli stessi parametri salvati. Così la pagina mostra il conto completo senza fidarsi
// della forma del risultato salvato, e dice quando i numeri rifatti non tornano con quelli salvati
// (di solito perché il motore è cambiato dopo il salvataggio).
// Funzioni pure: le usano le pagine, il server (salvataggio) e le prove.
import {
  calcolaCessionePreliminare,
  calcolaMaxVeloce,
  calcolaRoi,
  NOMI_ALTRI_COSTI,
  NOMI_VOCI_SPESA,
  VOCI_ALTRI_COSTI,
  VOCI_SPESA,
  type Esito,
  type InputCalcoloRoi,
  type InputCessionePreliminare,
  type InputMaxVeloce,
  type ParametriCalcoloRoi,
  type ParametriMaxVeloce,
  type PerScenarioRoi,
  type RisultatoCalcoloRoi,
  type RisultatoCessionePreliminare,
  type RisultatoMaxVeloce,
  type RisultatoScenario,
  type ScenarioCessione,
} from "@/conti";

function eOggetto(valore: unknown): valore is Record<string, unknown> {
  return typeof valore === "object" && valore !== null && !Array.isArray(valore);
}

// ── Numeri per le colonne del database ──────────────────────────────────────────────────────────

/** I rendimenti vanno in colonne numeric(9, 6): oltre ±999 non stanno (e non hanno senso). */
export function limita(valore: number | null): number | null {
  return valore !== null && Number.isFinite(valore) && Math.abs(valore) < 999 ? valore : null;
}

/**
 * Un prezzo per le colonne numeric(14, 2) di calcoli e beni: mai negativo, al centesimo per difetto
 * (l'offerta max non promette mai più del dovuto). Null se non è un numero ragionevole.
 */
export function prezzoColonna(valore: number | null): number | null {
  if (valore === null || !Number.isFinite(valore) || valore < 0 || valore >= 1e11) return null;
  return Math.floor(valore * 100 + 1e-6) / 100;
}

// ── Calcolo ROI ─────────────────────────────────────────────────────────────────────────────────

/**
 * I dati salvati di un Calcolo ROI: l'input del motore più, se c'è, la cessione del preliminare.
 * Qui si separa soltanto: il motore poi controlla tutto e non lancia eccezioni.
 */
export function separaDati(dati: unknown): { input: InputCalcoloRoi; cessione: InputCessionePreliminare | null } {
  const sorgente: Record<string, unknown> = eOggetto(dati) ? dati : {};
  const { cessione, ...resto } = sorgente;
  const input = {
    ...resto,
    unitaFinali: Array.isArray(resto.unitaFinali) ? resto.unitaFinali : [],
    prezzoAcquisto: resto.prezzoAcquisto ?? null,
    durataMesi: resto.durataMesi ?? null,
  } as unknown as InputCalcoloRoi;
  return { input, cessione: eOggetto(cessione) ? (cessione as unknown as InputCessionePreliminare) : null };
}

/**
 * I parametri del Calcolo ROI salvati con un calcolo: i tre gruppi che servono (il gestionale salva
 * solo quelli, lo strumento MCP tutti i parametri dei conti). Se un gruppo manca, il motore lo dice.
 */
export function parametriRoiDa(parametri: unknown): ParametriCalcoloRoi {
  const p = eOggetto(parametri) ? parametri : {};
  return { calcolo: p.calcolo, vendite: p.vendite, imposte: p.imposte } as unknown as ParametriCalcoloRoi;
}

export interface RoiRiletto {
  input: InputCalcoloRoi;
  cessioneInput: InputCessionePreliminare | null;
  parametri: ParametriCalcoloRoi;
  risultato: RisultatoCalcoloRoi;
  /** Null se il calcolo non ha la cessione del preliminare. */
  cessione: RisultatoCessionePreliminare | null;
}

/** Rifà un Calcolo ROI salvato con i suoi dati e i suoi parametri (non quelli in vigore oggi). */
export function rileggiRoi(dati: unknown, parametri: unknown): RoiRiletto {
  const { input, cessione: cessioneInput } = separaDati(dati);
  const parametriSalvati = parametriRoiDa(parametri);
  return {
    input,
    cessioneInput,
    parametri: parametriSalvati,
    risultato: calcolaRoi(input, parametriSalvati),
    cessione: cessioneInput ? calcolaCessionePreliminare(input, cessioneInput, parametriSalvati) : null,
  };
}

// ── Max veloce ──────────────────────────────────────────────────────────────────────────────────

/**
 * I dati salvati di un max veloce: l'input del motore, nella stessa forma dal gestionale, dalle aste
 * e dallo strumento MCP. Le righe salvate dall'MCP prima che salvasse anche «senza provvigione
 * d'acquisto» non ce l'hanno: lì vale «con provvigione», ed è per questo che il loro ricalcolo può
 * non tornare (la pagina lo dice).
 */
export function inputVeloceDa(dati: unknown): InputMaxVeloce {
  const d = eOggetto(dati) ? dati : {};
  return {
    mq: (d.mq ?? null) as number | null,
    zona: typeof d.zona === "string" ? d.zona : null,
    uscitaEuroMq: (d.uscitaEuroMq ?? null) as number | null,
    pratiche: (d.pratiche ?? null) as number | null,
    senzaProvvigioneAcquisto: d.senzaProvvigioneAcquisto === true,
  };
}

export interface VeloceRiletto {
  input: InputMaxVeloce;
  parametri: ParametriMaxVeloce;
  risultato: RisultatoMaxVeloce;
}

/** Rifà un max veloce salvato con i suoi dati e i suoi parametri. */
export function rileggiVeloce(dati: unknown, parametri: unknown): VeloceRiletto {
  const input = inputVeloceDa(dati);
  const parametriSalvati = (eOggetto(parametri) ? parametri : {}) as unknown as ParametriMaxVeloce;
  return { input, parametri: parametriSalvati, risultato: calcolaMaxVeloce(input, parametriSalvati) };
}

// ── Confronto con i numeri salvati ──────────────────────────────────────────────────────────────

/** I numeri chiave nelle colonne del calcolo salvato. */
export interface NumeriSalvati {
  offertaMax: number | null;
  prezzoLimite: number | null;
  /** Null: incompleto (Calcolo ROI) o max veloce. */
  esito: Exclude<Esito, "incompleto"> | null;
  roiTarget: number | null;
  roeTarget: number | null;
}

/** Due prezzi uguali al centesimo (lo strumento MCP arrotonda, il gestionale tronca: un centesimo di scarto). */
function stessoPrezzo(salvato: number | null, rifatto: number | null): boolean {
  if (salvato === null || rifatto === null) return salvato === rifatto;
  return Math.abs(salvato - rifatto) < 0.015;
}

/** Due rendimenti uguali alla sesta cifra decimale, come nella colonna numeric(9, 6). */
function stessoRendimento(salvato: number | null, rifatto: number | null): boolean {
  if (salvato === null || rifatto === null) return salvato === rifatto;
  return Math.abs(salvato - rifatto) < 1.5e-6;
}

/**
 * I numeri chiave che, rifatti con gli stessi dati e parametri, non tornano con quelli salvati.
 * Di solito nessuno; altrimenti il motore dei conti è cambiato dopo il salvataggio, oppure i dati
 * salvati sono incompleti o scritti a mano.
 */
export function differenzeRoi(salvato: NumeriSalvati, risultato: RisultatoCalcoloRoi): string[] {
  const diverse: string[] = [];
  if (!stessoPrezzo(salvato.offertaMax, prezzoColonna(risultato.offertaMax))) diverse.push("offerta max");
  if (!stessoPrezzo(salvato.prezzoLimite, prezzoColonna(risultato.prezzoLimite))) diverse.push("prezzo limite");
  if (salvato.esito !== (risultato.esito === "incompleto" ? null : risultato.esito)) diverse.push("esito");
  if (!stessoRendimento(salvato.roiTarget, limita(risultato.scenari.target.roi))) diverse.push("ROI del target");
  if (!stessoRendimento(salvato.roeTarget, limita(risultato.scenari.target.roeAnnuo))) diverse.push("ROE annuo del target");
  return diverse;
}

/** Come differenzeRoi, per il max veloce: offerta max e prezzo limite sono quelli con i lavori al massimo. */
export function differenzeVeloce(salvato: Pick<NumeriSalvati, "offertaMax" | "prezzoLimite">, risultato: RisultatoMaxVeloce): string[] {
  const prudente = risultato.conLavoriMassimi;
  const diverse: string[] = [];
  if (!stessoPrezzo(salvato.offertaMax, prezzoColonna(prudente?.prezzoMax ?? null))) diverse.push("offerta max");
  if (!stessoPrezzo(salvato.prezzoLimite, prezzoColonna(prudente?.prezzoLimite ?? null))) diverse.push("prezzo limite");
  return diverse;
}

/** «offerta max, prezzo limite ed esito»: un elenco in italiano, con la d eufonica davanti a una e. */
export function elencoParole(parole: readonly string[]): string {
  const ultima = parole[parole.length - 1];
  if (parole.length <= 1 || ultima === undefined) return ultima ?? "";
  return `${parole.slice(0, -1).join(", ")} ${/^[eèé]/i.test(ultima) ? "ed" : "e"} ${ultima}`;
}

// ── Le tabelle voci × scenari ───────────────────────────────────────────────────────────────────
// Le righe del conto come nel foglio: ricavo, spese voce per voce (con il dettaglio degli altri
// costi), totale, risultato, tempi e valori al mq; e le righe del foglio della cessione. Solo dati:
// la tabella la disegna MatriceScenari, uguale nella pagina del risultato e dove serve altrove.

/** «quota» è una percentuale senza decimali (l'acconto sulle opere); «percentuale» ne ha due, come ROI e ROE. */
export type FormatoCella = "euro" | "percentuale" | "quota" | "mesi" | "euroMq";

/** Voce normale; dettaglio (rientrato, «di cui»); totale (filetto sopra); risultato (in neretto). */
export type TipoRigaConto = "voce" | "dettaglio" | "totale" | "risultato";

export interface RigaConto {
  chiave: string;
  etichetta: string;
  formato: FormatoCella;
  tipo: TipoRigaConto;
  /** Null = il valore manca o non si calcola: si mostra «—», mai zero. */
  valori: PerScenarioRoi<number | null>;
  /** Stima fiscale: porta l'etichetta «stima, da validare col commercialista». */
  stima: boolean;
  /** È il ROI: si giudica con le soglie dell'offerta max e del prezzo limite. */
  roi: boolean;
}

export interface GruppoConto {
  chiave: string;
  titolo: string;
  righe: RigaConto[];
}

type ExtraRiga = Partial<Pick<RigaConto, "tipo" | "stima" | "roi">>;

function rigaConto(chiave: string, etichetta: string, formato: FormatoCella, valori: PerScenarioRoi<number | null>, extra: ExtraRiga = {}): RigaConto {
  return { chiave, etichetta, formato, tipo: "voce", valori, stima: false, roi: false, ...extra };
}

/** Le righe della tabella voci × scenari di un Calcolo ROI, nell'ordine del foglio. */
export function contoPerScenari(risultato: RisultatoCalcoloRoi): GruppoConto[] {
  const riga = (chiave: string, etichetta: string, formato: FormatoCella, leggi: (scenario: RisultatoScenario) => number | null, extra: ExtraRiga = {}) =>
    rigaConto(chiave, etichetta, formato, { target: leggi(risultato.scenari.target), migliore: leggi(risultato.scenari.migliore) }, extra);

  const spese: RigaConto[] = [];
  for (const voce of VOCI_SPESA) {
    spese.push(riga(voce, NOMI_VOCI_SPESA[voce], "euro", (scenario) => scenario.voci[voce], { stima: voce === "imposte" }));
    if (voce === "altriCosti") {
      // Il dettaglio è uguale nei due scenari e pesa sempre al 100%.
      for (const altro of VOCI_ALTRI_COSTI) {
        const valore = risultato.altriCosti.dettaglio[altro];
        spese.push(rigaConto(`altriCosti.${altro}`, NOMI_ALTRI_COSTI[altro], "euro", { target: valore, migliore: valore }, { tipo: "dettaglio" }));
      }
    }
  }
  spese.push(riga("speseTotali", "Spese totali", "euro", (scenario) => scenario.speseTotali, { tipo: "totale" }));

  return [
    { chiave: "ricavo", titolo: "Ricavo", righe: [riga("vendita", "Vendita", "euro", (scenario) => scenario.vendita, { tipo: "risultato" })] },
    { chiave: "spese", titolo: "Spese", righe: spese },
    {
      chiave: "risultato",
      titolo: "Risultato",
      righe: [
        riga("utile", "Utile", "euro", (scenario) => scenario.utile, { tipo: "risultato" }),
        riga("roi", "ROI", "percentuale", (scenario) => scenario.roi, { tipo: "risultato", roi: true }),
        riga("cashOut", "Servono (cash out)", "euro", (scenario) => scenario.cashOut),
        riga("roePeriodo", "ROE sul periodo", "percentuale", (scenario) => scenario.roePeriodo),
        riga("roeAnnuo", "ROE annuo", "percentuale", (scenario) => scenario.roeAnnuo),
        riga("impostaUtile", "Imposta sull'utile", "euro", (scenario) => scenario.impostaUtile, { stima: true }),
        riga("utileNetto", "Utile netto", "euro", (scenario) => scenario.utileNetto, { stima: true }),
        riga("roeNettoAnnuo", "ROE annuo netto", "percentuale", (scenario) => scenario.roeNettoAnnuo, { stima: true }),
      ],
    },
    {
      chiave: "tempi",
      titolo: "Tempi e valori al mq",
      righe: [
        riga("durataMesi", "Durata", "mesi", (scenario) => scenario.durataMesi),
        riga("accontoApplicato", "Acconto opere applicato", "quota", (scenario) => scenario.accontoApplicato),
        riga("venditaEuroMq", "Vendita al mq", "euroMq", (scenario) => risultato.vendite.euroMq[scenario.scenario]),
        riga("prezzoEuroMq", "Prezzo d'acquisto al mq", "euroMq", (scenario) => risultato.indicatori.prezzoAcquistoEuroMq[scenario.scenario]),
      ],
    },
  ];
}

/**
 * Le righe del foglio «CESSIONE DEL PRELIMINARE»: il blocco della cessione e, sotto, «Se la
 * cessione salta e compriamo noi». Senza caparra il motore lascia tutto vuoto, come il foglio.
 */
export function contoCessione(cessione: RisultatoCessionePreliminare): GruppoConto[] {
  const riga = (chiave: string, etichetta: string, formato: FormatoCella, leggi: (scenario: ScenarioCessione) => number | null, extra: ExtraRiga = {}) =>
    rigaConto(chiave, etichetta, formato, { target: leggi(cessione.scenari.target), migliore: leggi(cessione.scenari.migliore) }, extra);
  return [
    {
      chiave: "cessione",
      titolo: "Cessione del preliminare",
      righe: [
        riga("prezzoAcquisto", "Prezzo d'acquisto nel preliminare", "euro", (scenario) => scenario.prezzoAcquisto),
        riga("prezzoVendita", "Prezzo di vendita ai compratori", "euro", (scenario) => scenario.prezzoVendita),
        riga("prezzoCessione", "Prezzo della cessione", "euro", (scenario) => scenario.prezzoCessione, { tipo: "totale" }),
        riga("lavoriCantiere", "Lavori e cantiere", "euro", (scenario) => scenario.lavoriCantiere),
        riga("agenzieNotaioDenaro", "Agenzie, notaio e costo del denaro", "euro", (scenario) => scenario.agenzieNotaioDenaro),
        riga("utile", "Utile della cessione", "euro", (scenario) => scenario.utile, { tipo: "risultato" }),
        riga("cassaAllaFirma", "Cassa alla firma", "euro", (scenario) => scenario.cassaAllaFirma),
        riga("cassaTotale", "Cassa totale con i lavori", "euro", (scenario) => scenario.cassaTotale),
        riga("prezzoMaxPreliminare", "Prezzo max del preliminare", "euro", (scenario) => scenario.prezzoMaxPreliminare),
      ],
    },
    {
      chiave: "seSalta",
      titolo: "Se la cessione salta e compriamo noi",
      righe: [
        riga("seSalta.utile", "Utile se compriamo", "euro", (scenario) => scenario.seSalta.utile, { tipo: "risultato" }),
        riga("seSalta.roi", "ROI se compriamo", "percentuale", (scenario) => scenario.seSalta.roi, { tipo: "risultato", roi: true }),
        riga("seSalta.cassaInPiu", "Cassa in più per il rogito", "euro", (scenario) => scenario.seSalta.cassaInPiu),
        riga("seSalta.cassaTotale", "Cassa totale se compriamo", "euro", (scenario) => scenario.seSalta.cassaTotale),
      ],
    },
  ];
}

/** Quanti errori e quanti avvisi ci sono tra i controlli. */
export function contaControlli(controlli: readonly { livello: "errore" | "avviso" }[]): { errori: number; avvisi: number } {
  let errori = 0;
  for (const controllo of controlli) if (controllo.livello === "errore") errori += 1;
  return { errori, avvisi: controlli.length - errori };
}

/** «1 errore e 3 avvisi», «nessun controllo da segnalare». */
export function testoControlli(controlli: readonly { livello: "errore" | "avviso" }[]): string {
  const { errori, avvisi } = contaControlli(controlli);
  const parti: string[] = [];
  if (errori > 0) parti.push(errori === 1 ? "1 errore" : `${errori} errori`);
  if (avvisi > 0) parti.push(avvisi === 1 ? "1 avviso" : `${avvisi} avvisi`);
  return parti.length > 0 ? elencoParole(parti) : "nessun controllo da segnalare";
}
