// Cassa e salvadanai.
// I soldi in banca sono divisi in salvadanai: uno per persona (i suoi soldi non ancora in
// un'operazione) e uno per operazione. Ogni movimento ha un importo sempre positivo; il segno lo dà
// il tipo. Un movimento «fuori banca» (contanti, spese di tasca) non tocca la banca: una spesa fuori
// banca è un prestito della persona all'operazione, un incasso fuori banca un rientro alla persona.
// Un movimento con errori (importo negativo o non numerico, tipo sconosciuto, spostamento senza
// arrivo…) non entra nei conti: si mette tra gli scartati, così non sposta i saldi in silenzio.
import { avviso, eOggetto, errore } from "./controlli";
import { eDataIso } from "./date";
import { daCentesimi, inCentesimi, numeroValido, statoNumero } from "./numeri";
import type { Controllo, DataIso } from "./tipi";

export const TIPI_MOVIMENTO = ["versamento", "restituzione", "spesa", "incasso", "spostamento"] as const;
export type TipoMovimento = (typeof TIPI_MOVIMENTO)[number];

export interface MovimentoCassa {
  id?: string;
  data: DataIso;
  tipo: TipoMovimento;
  /** Sempre positivo. */
  importo: number;
  /** Il salvadanaio del movimento; per gli spostamenti quello da cui escono i soldi. */
  salvadanaio: string;
  /** Solo spostamenti: il salvadanaio in cui entrano. */
  versoSalvadanaio?: string | null;
  /** La persona: chi versa, a chi si restituisce, chi paga o tiene i soldi fuori banca. */
  persona?: string | null;
  /** Solo spese e incassi: la voce (es. «Opere»). */
  voce?: string | null;
  /** Contanti o spese di tasca: non passano dalla banca. Solo per spese e incassi. */
  fuoriBanca?: boolean;
  descrizione?: string | null;
}

export interface Salvadanaio {
  id: string;
  nome: string;
  tipo: "persona" | "operazione";
  /** Tipo persona: di chi è. */
  persona?: string | null;
  /** Tipo operazione: quale operazione. */
  operazione?: string | null;
  /** Tipo operazione: budget di spesa. */
  budget?: number | null;
  /** Tipo operazione: soldi bloccati (es. caparre, fondi vincolati). */
  bloccato?: number | null;
}

export type CodiceControlloCassa = "dati_mancanti" | "dati_non_validi" | "movimenti_scartati";
type ControlloCassa = Controllo<CodiceControlloCassa>;

// ── Movimenti buoni e scartati ──────────────────────────────────────────────────────────────────

/**
 * I salvadanai scritti bene (oggetti con un id di testo). Null se non è un elenco: allora non si sa
 * quali salvadanai esistono. Un elenco letto male non deve far esplodere i conti.
 */
function salvadanaiLeggibili(salvadanai: unknown): Salvadanaio[] | null {
  if (!Array.isArray(salvadanai)) return null;
  return (salvadanai as unknown[]).filter((voce): voce is Salvadanaio => eOggetto(voce) && typeof voce.id === "string");
}

export interface MovimentoScartato {
  /** La posizione del movimento nell'elenco passato (da 0). */
  indice: number;
  id: string | null;
  /** Gli errori che lo tengono fuori dai conti. */
  controlli: Controllo<CodiceControlloMovimento>[];
}

/**
 * Divide i movimenti in buoni e scartati: è scartato chi ha almeno un errore di validaMovimento
 * (gli avvisi non bastano) o, se si passano gli id dei salvadanai, chi usa un salvadanaio che non c'è.
 */
function separaMovimenti(
  movimenti: readonly MovimentoCassa[],
  idSalvadanai: ReadonlySet<string> | null,
): { buoni: MovimentoCassa[]; scartati: MovimentoScartato[] } {
  const buoni: MovimentoCassa[] = [];
  const scartati: MovimentoScartato[] = [];
  const elenco: unknown = movimenti;
  if (!Array.isArray(elenco)) return { buoni, scartati };
  (elenco as unknown[]).forEach((movimento, indice) => {
    const errori = validaMovimento(movimento as MovimentoCassa).filter((controllo) => controllo.livello === "errore");
    if (errori.length === 0 && idSalvadanai !== null) {
      const buono = movimento as MovimentoCassa;
      if (!idSalvadanai.has(buono.salvadanaio)) {
        errori.push(errore("salvadanaio_sconosciuto", `Salvadanaio sconosciuto: «${buono.salvadanaio}».`));
      }
      const verso = buono.versoSalvadanaio;
      if (buono.tipo === "spostamento" && typeof verso === "string" && !idSalvadanai.has(verso)) {
        errori.push(errore("salvadanaio_sconosciuto", `Salvadanaio di arrivo sconosciuto: «${verso}».`));
      }
    }
    if (errori.length > 0) {
      const id = eOggetto(movimento) && typeof movimento.id === "string" ? movimento.id : null;
      scartati.push({ indice, id, controlli: errori });
    } else {
      buoni.push(movimento as MovimentoCassa);
    }
  });
  return { buoni, scartati };
}

function avvisoScartati(scartati: readonly MovimentoScartato[]): ControlloCassa[] {
  if (scartati.length === 0) return [];
  const quanti = scartati.length === 1 ? "Un movimento ha errori e non è contato" : `${scartati.length} movimenti hanno errori e non sono contati`;
  return [avviso("movimenti_scartati", `${quanti}: correggili perché i saldi tornino.`)];
}

// ── Effetto in banca e saldi ────────────────────────────────────────────────────────────────────

const SEGNO_IN_BANCA: Record<TipoMovimento, number> = {
  versamento: 1,
  incasso: 1,
  restituzione: -1,
  spesa: -1,
  spostamento: 0,
};

/**
 * Quanto il movimento cambia il saldo della banca: versamento +, restituzione -, spesa -, incasso +,
 * spostamento 0, fuori banca 0. Null se il movimento non si può contare: tipo sconosciuto o importo
 * che non è un numero maggiore di zero (una spesa negativa non deve far salire la banca).
 */
export function effettoBanca(movimento: Pick<MovimentoCassa, "tipo" | "importo" | "fuoriBanca">): number | null {
  if (!eOggetto(movimento)) return null;
  const segno = (SEGNO_IN_BANCA as Partial<Record<string, number>>)[String(movimento.tipo)];
  const importo = numeroValido(movimento.importo);
  if (segno === undefined || importo === null || importo <= 0) return null;
  if (movimento.fuoriBanca === true || segno === 0) return 0;
  return segno * importo;
}

export interface SaldiSalvadanai {
  /** Il saldo di ogni salvadanaio, al centesimo. */
  saldi: Record<string, number>;
  /** Movimenti con errori: non entrano nei saldi finché non si correggono. */
  scartati: MovimentoScartato[];
}

/**
 * Il saldo di ogni salvadanaio (soldi in banca). Gli spostamenti tolgono da un salvadanaio e mettono
 * nell'altro; i movimenti fuori banca non cambiano i saldi. Se si passano i salvadanai, compaiono
 * anche quelli senza movimenti, e un movimento su un salvadanaio che non c'è è scartato.
 */
export function saldiPerSalvadanaio(
  movimenti: readonly MovimentoCassa[],
  salvadanai?: readonly Pick<Salvadanaio, "id">[],
): SaldiSalvadanai {
  const conosciuti = salvadanaiLeggibili(salvadanai);
  const { buoni, scartati } = separaMovimenti(movimenti, conosciuti === null ? null : new Set(conosciuti.map((voce) => voce.id)));
  const centesimi = new Map<string, number>();
  const aggiungi = (id: string, valore: number): void => {
    centesimi.set(id, (centesimi.get(id) ?? 0) + valore);
  };
  for (const salvadanaio of conosciuti ?? []) aggiungi(salvadanaio.id, 0);
  for (const movimento of buoni) {
    const importo = inCentesimi(movimento.importo);
    if (movimento.tipo === "spostamento") {
      aggiungi(movimento.salvadanaio, -importo);
      aggiungi(movimento.versoSalvadanaio as string, importo);
    } else {
      aggiungi(movimento.salvadanaio, inCentesimi(effettoBanca(movimento) ?? 0));
    }
  }
  return { saldi: Object.fromEntries([...centesimi].map(([id, valore]) => [id, daCentesimi(valore)])), scartati };
}

export interface Quadratura {
  /** Somma dei saldi dei salvadanai (null se un saldo non è un numero valido). */
  sommaSaldi: number | null;
  /** Null se manca o non è un numero valido. */
  saldoBanca: number | null;
  /** Saldo banca - somma dei saldi: se non è zero manca (o avanza) qualche movimento. */
  differenza: number | null;
  quadra: boolean;
  controlli: ControlloCassa[];
}

function eSaldiSalvadanai(valore: unknown): valore is SaldiSalvadanai {
  return eOggetto(valore) && eOggetto(valore.saldi) && Array.isArray(valore.scartati);
}

/**
 * Confronta la somma dei saldi dei salvadanai con il saldo della banca. Si passano i saldi (o il
 * risultato di saldiPerSalvadanaio: allora anche i movimenti scartati diventano un avviso, perché la
 * quadratura non può tornare finché non sono corretti).
 */
export function quadratura(saldi: Record<string, number> | SaldiSalvadanai, saldoBanca: number | null): Quadratura {
  const controlli: ControlloCassa[] = [];
  const perSalvadanaio: unknown = eSaldiSalvadanai(saldi) ? saldi.saldi : saldi;
  if (eSaldiSalvadanai(saldi)) controlli.push(...avvisoScartati(saldi.scartati));

  let somma: number | null = 0;
  if (!eOggetto(perSalvadanaio)) {
    controlli.push(errore("dati_mancanti", "Mancano i saldi dei salvadanai."));
    somma = null;
  } else {
    for (const [id, saldo] of Object.entries(perSalvadanaio)) {
      const valore = numeroValido(saldo);
      if (valore === null) {
        controlli.push(errore("dati_non_validi", `Il saldo del salvadanaio «${id}» non è un numero valido.`));
        somma = null;
      } else if (somma !== null) {
        somma += inCentesimi(valore);
      }
    }
  }

  const stato = statoNumero(saldoBanca);
  if (stato === "mancante") controlli.push(errore("dati_mancanti", "Manca il saldo della banca."));
  else if (stato === "non_valido") controlli.push(errore("dati_non_validi", "Il saldo della banca non è un numero valido."));
  const banca = stato === "valido" ? inCentesimi(saldoBanca as number) : null;
  const differenza = banca === null || somma === null ? null : banca - somma;
  return {
    sommaSaldi: somma === null ? null : daCentesimi(somma),
    saldoBanca: banca === null ? null : daCentesimi(banca),
    differenza: differenza === null ? null : daCentesimi(differenza),
    quadra: differenza === 0,
    controlli,
  };
}

// ── Stato di un salvadanaio di operazione ───────────────────────────────────────────────────────

export interface StatoSalvadanaioOperazione {
  budget: number | null;
  bloccato: number;
  saldo: number;
  /** Spese dell'operazione, anche quelle pagate fuori banca. */
  speso: number;
  incassato: number;
  /** Saldo - bloccato. */
  disponibile: number;
  /** Budget - speso. */
  budgetResiduo: number | null;
  /** Saldo - budget residuo: se è negativo serve altro capitale. */
  margine: number | null;
  serveCapitale: boolean;
  /** Quanto capitale manca per finire il budget (zero se basta). */
  capitaleMancante: number;
  /** Movimenti del salvadanaio scartati perché hanno errori: non sono contati. */
  scartati: MovimentoScartato[];
  controlli: ControlloCassa[];
}

export function statoSalvadanaioOperazione(
  salvadanaio: Salvadanaio,
  movimenti: readonly MovimentoCassa[],
): StatoSalvadanaioOperazione {
  const controlli: ControlloCassa[] = [];
  // Contano solo i movimenti che toccano questo salvadanaio (anche come arrivo di uno spostamento).
  const elenco: unknown = movimenti;
  const suQuesto = (Array.isArray(elenco) ? (elenco as unknown[]) : []).filter(
    (movimento) => eOggetto(movimento) && (movimento.salvadanaio === salvadanaio.id || movimento.versoSalvadanaio === salvadanaio.id),
  ) as MovimentoCassa[];
  const { buoni, scartati } = separaMovimenti(suQuesto, null);
  controlli.push(...avvisoScartati(scartati));
  // Senza l'elenco dei salvadanai: gli spostamenti arrivano anche da salvadanai che qui non si conoscono.
  const saldo = inCentesimi(saldiPerSalvadanaio(buoni).saldi[salvadanaio.id] ?? 0);
  let speso = 0;
  let incassato = 0;
  for (const movimento of buoni) {
    if (movimento.salvadanaio !== salvadanaio.id) continue;
    if (movimento.tipo === "spesa") speso += inCentesimi(movimento.importo);
    if (movimento.tipo === "incasso") incassato += inCentesimi(movimento.importo);
  }

  const statoBudget = statoNumero(salvadanaio.budget);
  if (statoBudget !== "mancante" && (statoBudget === "non_valido" || (salvadanaio.budget as number) < 0)) {
    controlli.push(errore("dati_non_validi", "Il budget non è valido (deve essere un numero non negativo): non si sa se serve capitale."));
  }
  const budget = statoBudget === "valido" && (salvadanaio.budget as number) >= 0 ? inCentesimi(salvadanaio.budget as number) : null;
  const statoBloccato = statoNumero(salvadanaio.bloccato);
  const bloccatoBuono = statoBloccato === "valido" && (salvadanaio.bloccato as number) >= 0;
  if (statoBloccato !== "mancante" && !bloccatoBuono) {
    controlli.push(errore("dati_non_validi", "I soldi bloccati non sono validi (deve essere un numero non negativo): contati zero."));
  }
  const bloccato = bloccatoBuono ? inCentesimi(salvadanaio.bloccato as number) : 0;
  const budgetResiduo = budget === null ? null : budget - speso;
  const margine = budgetResiduo === null ? null : saldo - budgetResiduo;
  const serveCapitale = margine !== null && margine < 0;
  return {
    budget: budget === null ? null : daCentesimi(budget),
    bloccato: daCentesimi(bloccato),
    saldo: daCentesimi(saldo),
    speso: daCentesimi(speso),
    incassato: daCentesimi(incassato),
    disponibile: daCentesimi(saldo - bloccato),
    budgetResiduo: budgetResiduo === null ? null : daCentesimi(budgetResiduo),
    margine: margine === null ? null : daCentesimi(margine),
    serveCapitale,
    capitaleMancante: serveCapitale && margine !== null ? daCentesimi(-margine) : 0,
    scartati,
    controlli,
  };
}

// ── Chi ha messo cosa ───────────────────────────────────────────────────────────────────────────

export interface ApportoPersona {
  persona: string;
  /** L'operazione (o, se il salvadanaio non la indica, l'id del salvadanaio). */
  operazione: string;
  salvadanaio: string;
  versamenti: number;
  spostamentiDentro: number;
  speseFuoriBanca: number;
  restituzioni: number;
  spostamentiFuori: number;
  incassiFuoriBanca: number;
  /** Versamenti + spostamenti dentro + spese fuori banca - restituzioni - spostamenti fuori - incassi fuori banca. */
  netto: number;
}

/**
 * Per ogni persona e operazione, quanto ha messo: versamenti nell'operazione con la persona indicata,
 * spostamenti dal suo salvadanaio a quello dell'operazione, spese fuori banca pagate da lei; meno
 * restituzioni dall'operazione a lei, spostamenti dall'operazione al suo salvadanaio e incassi fuori
 * banca tenuti da lei. I movimenti con errori non contano (saldiPerSalvadanaio li elenca tra gli
 * scartati, con il motivo).
 */
export function chiHaMessoCosa(movimenti: readonly MovimentoCassa[], salvadanai: readonly Salvadanaio[]): ApportoPersona[] {
  // Un salvadanaio scritto male non si riconosce: i suoi movimenti non contano, come quelli senza salvadanaio.
  const perId = new Map((salvadanaiLeggibili(salvadanai) ?? []).map((salvadanaio) => [salvadanaio.id, salvadanaio]));
  const apporti = new Map<string, Omit<ApportoPersona, "netto">>();
  const apporto = (persona: string, operazione: Salvadanaio): Omit<ApportoPersona, "netto"> => {
    const chiave = `${persona}\u0000${operazione.id}`;
    let voce = apporti.get(chiave);
    if (voce === undefined) {
      voce = {
        persona,
        operazione: operazione.operazione ?? operazione.id,
        salvadanaio: operazione.id,
        versamenti: 0,
        spostamentiDentro: 0,
        speseFuoriBanca: 0,
        restituzioni: 0,
        spostamentiFuori: 0,
        incassiFuoriBanca: 0,
      };
      apporti.set(chiave, voce);
    }
    return voce;
  };
  const personaDi = (salvadanaio: Salvadanaio): string => salvadanaio.persona ?? salvadanaio.id;

  for (const movimento of separaMovimenti(movimenti, null).buoni) {
    const importo = inCentesimi(movimento.importo);
    const da = perId.get(movimento.salvadanaio);
    if (da === undefined) continue;
    const persona = movimento.persona ?? null;
    if (movimento.tipo === "spostamento") {
      const verso = movimento.versoSalvadanaio ? perId.get(movimento.versoSalvadanaio) : undefined;
      if (verso === undefined) continue;
      if (da.tipo === "persona" && verso.tipo === "operazione") apporto(personaDi(da), verso).spostamentiDentro += importo;
      if (da.tipo === "operazione" && verso.tipo === "persona") apporto(personaDi(verso), da).spostamentiFuori += importo;
      continue;
    }
    if (da.tipo !== "operazione" || persona === null) continue;
    const fuori = movimento.fuoriBanca === true;
    if (movimento.tipo === "versamento") apporto(persona, da).versamenti += importo;
    else if (movimento.tipo === "restituzione") apporto(persona, da).restituzioni += importo;
    else if (movimento.tipo === "spesa" && fuori) apporto(persona, da).speseFuoriBanca += importo;
    else if (movimento.tipo === "incasso" && fuori) apporto(persona, da).incassiFuoriBanca += importo;
  }

  return [...apporti.values()]
    .map((voce) => ({
      persona: voce.persona,
      operazione: voce.operazione,
      salvadanaio: voce.salvadanaio,
      versamenti: daCentesimi(voce.versamenti),
      spostamentiDentro: daCentesimi(voce.spostamentiDentro),
      speseFuoriBanca: daCentesimi(voce.speseFuoriBanca),
      restituzioni: daCentesimi(voce.restituzioni),
      spostamentiFuori: daCentesimi(voce.spostamentiFuori),
      incassiFuoriBanca: daCentesimi(voce.incassiFuoriBanca),
      netto: daCentesimi(
        voce.versamenti +
          voce.spostamentiDentro +
          voce.speseFuoriBanca -
          voce.restituzioni -
          voce.spostamentiFuori -
          voce.incassiFuoriBanca,
      ),
    }))
    .sort((a, b) => confrontaTesti(a.persona, b.persona) || confrontaTesti(a.operazione, b.operazione));
}

/**
 * Chiave d'ordine dei nomi: senza accenti e in minuscolo, così «Élise» va tra «Elena» e «Franco» e
 * «alfa» accanto ad «Alfa». Non si usa localeCompare: dipende dalla lingua del motore, e l'ordine
 * deve essere identico nel browser e sul server. normalize e toLowerCase non dipendono dalla lingua.
 */
function chiaveOrdine(testo: string): string {
  return testo.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
}

// A parità di chiave decide il codice dei caratteri: l'ordine resta stabile («Alfa» prima di «alfa»).
function confrontaTesti(a: string, b: string): number {
  const chiaveA = chiaveOrdine(a);
  const chiaveB = chiaveOrdine(b);
  if (chiaveA !== chiaveB) return chiaveA < chiaveB ? -1 : 1;
  return a < b ? -1 : a > b ? 1 : 0;
}

// ── Validazione ─────────────────────────────────────────────────────────────────────────────────

export type CodiceControlloMovimento =
  | "movimento_non_valido"
  | "salvadanaio_mancante"
  | "tipo_non_valido"
  | "data_non_valida"
  | "importo_non_valido"
  | "verso_mancante"
  | "verso_non_ammesso"
  | "verso_uguale"
  | "voce_non_ammessa"
  | "fuori_banca_non_ammesso"
  | "persona_mancante"
  | "salvadanaio_sconosciuto";

/**
 * I vincoli di un movimento: un salvadanaio; importo maggiore di zero; «verso quale salvadanaio» solo
 * per gli spostamenti (e obbligatorio per loro); voce solo per spese e incassi; fuori banca solo per
 * spese e incassi, con la persona e su un salvadanaio di operazione. Con l'elenco dei salvadanai
 * controlla anche che esistano. Accetta anche un movimento (o un elenco dei salvadanai) letto male dal
 * database: niente eccezioni.
 */
export function validaMovimento(
  movimento: MovimentoCassa,
  salvadanai?: readonly Salvadanaio[],
): Controllo<CodiceControlloMovimento>[] {
  const letto: unknown = movimento;
  if (!eOggetto(letto)) return [errore("movimento_non_valido", "Il movimento non è scritto bene: mancano tutti i dati.")];
  // Un elenco dei salvadanai che non è un elenco vale come non passato: non si controlla che esistano.
  const conosciuti = salvadanai === undefined ? null : salvadanaiLeggibili(salvadanai);
  const controlli: Controllo<CodiceControlloMovimento>[] = [];
  if (typeof movimento.salvadanaio !== "string" || movimento.salvadanaio === "") {
    controlli.push(errore("salvadanaio_mancante", "Manca il salvadanaio del movimento."));
  }
  const tipo = movimento.tipo;
  const tipoValido = TIPI_MOVIMENTO.includes(tipo);
  if (!tipoValido) controlli.push(errore("tipo_non_valido", `Tipo di movimento sconosciuto: «${String(tipo)}».`));
  if (!eDataIso(movimento.data)) controlli.push(errore("data_non_valida", "La data deve essere una data vera, AAAA-MM-GG."));
  if (typeof movimento.importo !== "number" || !Number.isFinite(movimento.importo) || movimento.importo <= 0) {
    controlli.push(errore("importo_non_valido", "L'importo deve essere maggiore di zero (il segno lo dà il tipo)."));
  }

  const verso = movimento.versoSalvadanaio ?? null;
  if (tipo === "spostamento") {
    if (verso === null || verso === "") controlli.push(errore("verso_mancante", "Uno spostamento deve dire verso quale salvadanaio."));
    else if (verso === movimento.salvadanaio) {
      controlli.push(errore("verso_uguale", "Uno spostamento deve andare verso un altro salvadanaio."));
    }
  } else if (verso !== null && verso !== "") {
    controlli.push(errore("verso_non_ammesso", "«Verso quale salvadanaio» vale solo per gli spostamenti."));
  }

  const conVoce = tipo === "spesa" || tipo === "incasso";
  const voce = movimento.voce ?? null;
  if (!conVoce && voce !== null && voce !== "") {
    controlli.push(errore("voce_non_ammessa", "La voce vale solo per spese e incassi."));
  }

  const persona = movimento.persona ?? null;
  const salvadanaio = conosciuti?.find((voceSalvadanaio) => voceSalvadanaio.id === movimento.salvadanaio);
  if (movimento.fuoriBanca === true) {
    if (!conVoce) controlli.push(errore("fuori_banca_non_ammesso", "Fuori banca valgono solo spese e incassi."));
    if (persona === null || persona === "") {
      controlli.push(errore("persona_mancante", "Un movimento fuori banca deve dire chi ha pagato o chi ha tenuto i soldi."));
    }
    if (salvadanaio !== undefined && salvadanaio.tipo !== "operazione") {
      controlli.push(errore("fuori_banca_non_ammesso", "Spese e incassi fuori banca vanno sul salvadanaio di un'operazione."));
    }
  }

  if (conosciuti !== null) {
    if (salvadanaio === undefined && typeof movimento.salvadanaio === "string" && movimento.salvadanaio !== "") {
      controlli.push(errore("salvadanaio_sconosciuto", `Salvadanaio sconosciuto: «${movimento.salvadanaio}».`));
    }
    if (tipo === "spostamento" && verso !== null && verso !== "" && !conosciuti.some((voceSalvadanaio) => voceSalvadanaio.id === verso)) {
      controlli.push(errore("salvadanaio_sconosciuto", `Salvadanaio di arrivo sconosciuto: «${verso}».`));
    }
    if (
      (tipo === "versamento" || tipo === "restituzione") &&
      salvadanaio?.tipo === "operazione" &&
      (persona === null || persona === "")
    ) {
      controlli.push(
        avviso("persona_mancante", "Senza la persona questo movimento non conta in «chi ha messo cosa»."),
      );
    }
  }
  return controlli;
}
