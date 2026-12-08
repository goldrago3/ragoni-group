// Cassa e salvadanai.
// I soldi in banca sono divisi in salvadanai: uno per persona (i suoi soldi non ancora in
// un'operazione) e uno per operazione. Ogni movimento ha un importo sempre positivo; il segno lo dà
// il tipo. Un movimento «fuori banca» (contanti, spese di tasca) non tocca la banca: una spesa fuori
// banca è un prestito della persona all'operazione, un incasso fuori banca un rientro alla persona.
import { avviso, errore } from "./controlli";
import { eDataIso } from "./date";
import { daCentesimi, inCentesimi } from "./numeri";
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

// ── Effetto in banca e saldi ────────────────────────────────────────────────────────────────────

const SEGNO_IN_BANCA: Record<TipoMovimento, number> = {
  versamento: 1,
  incasso: 1,
  restituzione: -1,
  spesa: -1,
  spostamento: 0,
};

/** Quanto il movimento cambia il saldo della banca: versamento +, restituzione -, spesa -, incasso +, spostamento 0. */
export function effettoBanca(movimento: Pick<MovimentoCassa, "tipo" | "importo" | "fuoriBanca">): number {
  if (movimento.fuoriBanca === true) return 0;
  // Un tipo sconosciuto (dati vecchi o sbagliati) non sposta la banca: lo segnala validaMovimento.
  const segno = (SEGNO_IN_BANCA[movimento.tipo] as number | undefined) ?? 0;
  return segno === 0 ? 0 : segno * movimento.importo;
}

/**
 * Il saldo di ogni salvadanaio (soldi in banca). Gli spostamenti tolgono da un salvadanaio e mettono
 * nell'altro; i movimenti fuori banca non cambiano i saldi. Se si passano i salvadanai, compaiono
 * anche quelli senza movimenti.
 */
export function saldiPerSalvadanaio(
  movimenti: readonly MovimentoCassa[],
  salvadanai: readonly Pick<Salvadanaio, "id">[] = [],
): Record<string, number> {
  const centesimi = new Map<string, number>();
  const aggiungi = (id: string, valore: number): void => {
    centesimi.set(id, (centesimi.get(id) ?? 0) + valore);
  };
  for (const salvadanaio of salvadanai) aggiungi(salvadanaio.id, 0);
  for (const movimento of movimenti) {
    const importo = inCentesimi(movimento.importo);
    if (movimento.tipo === "spostamento") {
      aggiungi(movimento.salvadanaio, -importo);
      if (movimento.versoSalvadanaio) aggiungi(movimento.versoSalvadanaio, importo);
    } else {
      aggiungi(movimento.salvadanaio, inCentesimi(effettoBanca(movimento)));
    }
  }
  return Object.fromEntries([...centesimi].map(([id, valore]) => [id, daCentesimi(valore)]));
}

export interface Quadratura {
  sommaSaldi: number;
  saldoBanca: number;
  /** Saldo banca - somma dei saldi: se non è zero manca (o avanza) qualche movimento. */
  differenza: number;
  quadra: boolean;
}

/** Confronta la somma dei saldi dei salvadanai con il saldo della banca. */
export function quadratura(saldi: Record<string, number>, saldoBanca: number): Quadratura {
  const somma = Object.values(saldi).reduce((totale, saldo) => totale + inCentesimi(saldo), 0);
  const banca = inCentesimi(saldoBanca);
  return {
    sommaSaldi: daCentesimi(somma),
    saldoBanca: daCentesimi(banca),
    differenza: daCentesimi(banca - somma),
    quadra: banca === somma,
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
}

export function statoSalvadanaioOperazione(
  salvadanaio: Salvadanaio,
  movimenti: readonly MovimentoCassa[],
): StatoSalvadanaioOperazione {
  const saldo = inCentesimi(saldiPerSalvadanaio(movimenti, [salvadanaio])[salvadanaio.id] ?? 0);
  let speso = 0;
  let incassato = 0;
  for (const movimento of movimenti) {
    if (movimento.salvadanaio !== salvadanaio.id) continue;
    if (movimento.tipo === "spesa") speso += inCentesimi(movimento.importo);
    if (movimento.tipo === "incasso") incassato += inCentesimi(movimento.importo);
  }
  const budget = salvadanaio.budget === null || salvadanaio.budget === undefined ? null : inCentesimi(salvadanaio.budget);
  const bloccato = inCentesimi(salvadanaio.bloccato ?? 0);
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
 * banca tenuti da lei.
 */
export function chiHaMessoCosa(movimenti: readonly MovimentoCassa[], salvadanai: readonly Salvadanaio[]): ApportoPersona[] {
  const perId = new Map(salvadanai.map((salvadanaio) => [salvadanaio.id, salvadanaio]));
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

  for (const movimento of movimenti) {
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

// Ordine per codice dei caratteri, non localeCompare: localeCompare dipende dalla lingua del motore
// e il risultato deve essere identico nel browser e sul server.
function confrontaTesti(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

// ── Validazione ─────────────────────────────────────────────────────────────────────────────────

export type CodiceControlloMovimento =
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
 * I vincoli di un movimento: importo maggiore di zero; «verso quale salvadanaio» solo per gli
 * spostamenti (e obbligatorio per loro); voce solo per spese e incassi; fuori banca solo per spese e
 * incassi, con la persona e su un salvadanaio di operazione. Con l'elenco dei salvadanai controlla
 * anche che esistano.
 */
export function validaMovimento(
  movimento: MovimentoCassa,
  salvadanai?: readonly Salvadanaio[],
): Controllo<CodiceControlloMovimento>[] {
  const controlli: Controllo<CodiceControlloMovimento>[] = [];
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
  const salvadanaio = salvadanai?.find((voceSalvadanaio) => voceSalvadanaio.id === movimento.salvadanaio);
  if (movimento.fuoriBanca === true) {
    if (!conVoce) controlli.push(errore("fuori_banca_non_ammesso", "Fuori banca valgono solo spese e incassi."));
    if (persona === null || persona === "") {
      controlli.push(errore("persona_mancante", "Un movimento fuori banca deve dire chi ha pagato o chi ha tenuto i soldi."));
    }
    if (salvadanaio !== undefined && salvadanaio.tipo !== "operazione") {
      controlli.push(errore("fuori_banca_non_ammesso", "Spese e incassi fuori banca vanno sul salvadanaio di un'operazione."));
    }
  }

  if (salvadanai !== undefined) {
    if (salvadanaio === undefined) {
      controlli.push(errore("salvadanaio_sconosciuto", `Salvadanaio sconosciuto: «${movimento.salvadanaio}».`));
    }
    if (tipo === "spostamento" && verso !== null && verso !== "" && !salvadanai.some((voceSalvadanaio) => voceSalvadanaio.id === verso)) {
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
