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
  type Esito,
  type InputCalcoloRoi,
  type InputCessionePreliminare,
  type InputMaxVeloce,
  type ParametriCalcoloRoi,
  type ParametriMaxVeloce,
  type RisultatoCalcoloRoi,
  type RisultatoCessionePreliminare,
  type RisultatoMaxVeloce,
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
    cessione: cessioneInput ? calcolaCessionePreliminare(cessioneInput) : null,
  };
}

// ── Max veloce ──────────────────────────────────────────────────────────────────────────────────

/**
 * I dati salvati di un max veloce. Il gestionale e le aste salvano anche «senza provvigione
 * d'acquisto»; lo strumento MCP no: lì vale «con provvigione», ed è per questo che il ricalcolo
 * può non tornare (la pagina lo dice).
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
  roiPeggiore: number | null;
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
  if (!stessoRendimento(salvato.roiPeggiore, limita(risultato.scenari.peggiore.roi))) diverse.push("ROI del peggiore");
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

/** «offerta max, prezzo limite ed esito»: un elenco in italiano. */
export function elencoParole(parole: readonly string[]): string {
  if (parole.length <= 1) return parole[0] ?? "";
  return `${parole.slice(0, -1).join(", ")} e ${parole[parole.length - 1]}`;
}
