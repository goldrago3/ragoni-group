// Margine e scostamenti di un cantiere, in tempo reale, dai dati che ci sono: budget lavori
// approvato dal committente, computo metrico, preventivi scelti, varianti, SAL approvati e
// pagamenti. Funzioni pure (niente database, niente React): provate in margine.test.ts.
//
// Le regole:
// - la spesa prevista è il contratto (i preventivi scelti) più le varianti approvate; finché
//   non c'è un preventivo scelto si stima dal computo, e lo si dice;
// - margine = budget approvato - spesa prevista: positivo vuol dire che i lavori stanno dentro
//   il budget. Le varianti ancora proposte si mostrano a parte, come rischio;
// - avanzamento economico = SAL approvati / spesa prevista; avanzamento temporale = giorni
//   trascorsi / durata (dall'inizio effettivo, o previsto, alla fine prevista);
// - un dato che manca resta null (mancante), mai zero.
//
// Gli importi sono IVA esclusa, come nel computo, nei preventivi e nei SAL. Si calcola in
// double con le funzioni di @/conti e si arrotonda al centesimo solo in uscita.
import { centesimi, confrontaDate, dividi, eDataIso, scomponiData, sommaImporti, type DataIso } from "@/conti";
import { SAL_APPROVATI, type StatoPagamento, type StatoPreventivo, type StatoSal, type StatoVariante } from "./nomi";

export interface VoceComputoConto {
  id: string;
  /** Quantità per prezzo di riferimento (0 se il prezzo manca). */
  importo: number;
  prezzoRiferimento: number | null;
}

export interface PreventivoConto {
  id: string;
  stato: StatoPreventivo;
  importo: number;
}

export interface VocePreventivoConto {
  preventivoId: string;
  computoVoceId: string | null;
  importo: number;
}

export interface VarianteConto {
  stato: StatoVariante;
  importo: number;
}

export interface SalConto {
  id: string;
  stato: StatoSal;
  importo: number;
  ritenuta: number;
}

export interface VoceSalConto {
  salId: string;
  computoVoceId: string | null;
  importo: number;
  /** Avanzamento cumulato della voce a quel SAL, da 0 a 100. */
  percentuale: number | null;
}

export interface PagamentoConto {
  salId: string | null;
  stato: StatoPagamento;
  importo: number;
}

export interface DatiMargine {
  budget: number | null;
  computo: readonly VoceComputoConto[];
  preventivi: readonly PreventivoConto[];
  vociPreventivi: readonly VocePreventivoConto[];
  varianti: readonly VarianteConto[];
  sal: readonly SalConto[];
  vociSal: readonly VoceSalConto[];
  pagamenti: readonly PagamentoConto[];
  /** Inizio effettivo, altrimenti previsto. */
  inizio: DataIso | null;
  /** Fine prevista. */
  fine: DataIso | null;
  oggi: DataIso;
}

export interface ScostamentoVoce {
  computoVoceId: string;
  /** Importo della voce nel computo. */
  computo: number;
  /** Somma delle voci dei preventivi scelti collegate a questa voce; null se nessuna. */
  contratto: number | null;
  /** Contratto - computo: positivo costa più del previsto. Null senza contratto. */
  scostamento: number | null;
  /** Lavori maturati sulla voce nei SAL approvati. */
  maturato: number;
  /** L'avanzamento più alto dichiarato nei SAL approvati, in frazione (0,4 = 40%). */
  avanzamento: number | null;
}

export interface Margine {
  budget: number | null;
  computo: number;
  /** Voci del computo senza prezzo di riferimento: il totale del computo è incompleto. */
  vociSenzaPrezzo: number;
  contratto: number | null;
  preventiviScelti: number;
  variantiApprovate: number;
  variantiProposte: number;
  /** Contratto (o computo, se non c'è) più varianti approvate. */
  spesaPrevista: number | null;
  baseSpesa: "contratto" | "computo" | null;
  /** Budget - spesa prevista. */
  margine: number | null;
  /** Il margine se anche le varianti proposte venissero approvate. */
  margineConProposte: number | null;
  /** Contratto - computo. */
  scostamentoContratto: number | null;
  /** Lo scostamento rispetto al computo, in frazione. */
  scostamentoPercentuale: number | null;
  salApprovati: number;
  ritenute: number;
  /** Pagamenti fatti (non annullati). */
  pagato: number;
  /** Pagamenti previsti e non ancora fatti. */
  previsto: number;
  /** Netto dei SAL approvati (importo - ritenuta) meno quanto già pagato su quei SAL. */
  residuoSal: number;
  avanzamentoEconomico: number | null;
  avanzamentoTemporale: number | null;
  giorniTotali: number | null;
  giorniTrascorsi: number | null;
  /** Economico - temporale, in punti di frazione: negativo = i lavori maturati sono indietro rispetto al tempo. */
  scarto: number | null;
  voci: ScostamentoVoce[];
  /** Voci dei preventivi scelti che non corrispondono a nessuna voce del computo. */
  fuoriComputo: number;
  /** Somma degli scostamenti delle voci che hanno un contratto. */
  scostamentoVoci: number | null;
}

const GIORNO = 86_400_000;

/** Giorni di calendario da `da` ad `a` (positivo se `a` viene dopo); null se una data non è valida. */
export function giorniFra(da: DataIso, a: DataIso): number | null {
  const inizio = scomponiData(da);
  const fine = scomponiData(a);
  if (!inizio || !fine) return null;
  return Math.round((Date.UTC(fine.anno, fine.mese - 1, fine.giorno) - Date.UTC(inizio.anno, inizio.mese - 1, inizio.giorno)) / GIORNO);
}

/** Quanto tempo è passato tra inizio e fine, in frazione da 0 a 1; null senza date valide. */
export function avanzamentoNelTempo(inizio: DataIso | null, fine: DataIso | null, oggi: DataIso): { frazione: number | null; totali: number | null; trascorsi: number | null } {
  if (!eDataIso(inizio) || !eDataIso(fine) || !eDataIso(oggi)) return { frazione: null, totali: null, trascorsi: null };
  const totali = giorniFra(inizio, fine);
  const trascorsi = giorniFra(inizio, oggi);
  if (totali === null || trascorsi === null || totali < 0) return { frazione: null, totali: null, trascorsi: null };
  const trascorsiNelPeriodo = Math.min(Math.max(trascorsi, 0), totali);
  if (totali === 0) return { frazione: confrontaDate(oggi, fine) >= 0 ? 1 : 0, totali, trascorsi: trascorsiNelPeriodo };
  return { frazione: trascorsiNelPeriodo / totali, totali, trascorsi: trascorsiNelPeriodo };
}

function somma(valori: readonly number[]): number {
  return sommaImporti(valori);
}

/** Il quadro economico del cantiere. */
export function calcolaMargine(dati: DatiMargine): Margine {
  const scelti = new Set(dati.preventivi.filter((p) => p.stato === "scelto").map((p) => p.id));
  const approvati = new Set(dati.sal.filter((s) => SAL_APPROVATI.includes(s.stato)).map((s) => s.id));

  const computo = somma(dati.computo.map((v) => v.importo));
  const vociSenzaPrezzo = dati.computo.filter((v) => v.prezzoRiferimento === null).length;
  const contratto = scelti.size > 0 ? somma(dati.preventivi.filter((p) => scelti.has(p.id)).map((p) => p.importo)) : null;
  const variantiApprovate = somma(dati.varianti.filter((v) => v.stato === "approvata").map((v) => v.importo));
  const variantiProposte = somma(dati.varianti.filter((v) => v.stato === "proposta").map((v) => v.importo));

  // Senza contratto si stima dal computo, ma solo se il computo c'è davvero.
  const baseSpesa = contratto !== null ? "contratto" : dati.computo.length > 0 ? "computo" : null;
  const spesaPrevista = baseSpesa === "contratto" && contratto !== null ? contratto + variantiApprovate : baseSpesa === "computo" ? computo + variantiApprovate : null;
  const margine = dati.budget !== null && spesaPrevista !== null ? dati.budget - spesaPrevista : null;
  const scostamentoContratto = contratto !== null && dati.computo.length > 0 ? contratto - computo : null;

  const salApprovati = dati.sal.filter((s) => approvati.has(s.id));
  const totaleSal = somma(salApprovati.map((s) => s.importo));
  const ritenute = somma(salApprovati.map((s) => s.ritenuta));
  const validi = dati.pagamenti.filter((p) => p.stato !== "annullato");
  const pagato = somma(validi.filter((p) => p.stato === "pagato").map((p) => p.importo));
  const previsto = somma(validi.filter((p) => p.stato === "previsto").map((p) => p.importo));
  const pagatoSuSal = somma(validi.filter((p) => p.stato === "pagato" && p.salId !== null && approvati.has(p.salId)).map((p) => p.importo));
  const residuoSal = Math.max(totaleSal - ritenute - pagatoSuSal, 0);

  const tempo = avanzamentoNelTempo(dati.inizio, dati.fine, dati.oggi);
  const avanzamentoEconomico = spesaPrevista !== null && spesaPrevista > 0 ? dividi(totaleSal, spesaPrevista) : null;

  // Scostamenti per voce: contratto (voci dei preventivi scelti) contro computo.
  const vociContratto = dati.vociPreventivi.filter((v) => scelti.has(v.preventivoId));
  const vociMaturate = dati.vociSal.filter((v) => approvati.has(v.salId));
  const voci: ScostamentoVoce[] = dati.computo.map((voce) => {
    const collegate = vociContratto.filter((v) => v.computoVoceId === voce.id);
    const contrattoVoce = collegate.length > 0 ? somma(collegate.map((v) => v.importo)) : null;
    const maturate = vociMaturate.filter((v) => v.computoVoceId === voce.id);
    const percentuali = maturate.map((v) => v.percentuale).filter((p): p is number => p !== null);
    return {
      computoVoceId: voce.id,
      computo: centesimi(voce.importo),
      contratto: contrattoVoce === null ? null : centesimi(contrattoVoce),
      scostamento: contrattoVoce === null ? null : centesimi(contrattoVoce - voce.importo),
      maturato: centesimi(somma(maturate.map((v) => v.importo))),
      avanzamento: percentuali.length > 0 ? Math.max(...percentuali) / 100 : null,
    };
  });
  const confrontabili = voci.filter((v) => v.scostamento !== null).map((v) => v.scostamento as number);
  const fuoriComputo = somma(vociContratto.filter((v) => v.computoVoceId === null).map((v) => v.importo));

  const arrotondato = (valore: number | null) => (valore === null ? null : centesimi(valore));
  return {
    budget: arrotondato(dati.budget),
    computo: centesimi(computo),
    vociSenzaPrezzo,
    contratto: arrotondato(contratto),
    preventiviScelti: scelti.size,
    variantiApprovate: centesimi(variantiApprovate),
    variantiProposte: centesimi(variantiProposte),
    spesaPrevista: arrotondato(spesaPrevista),
    baseSpesa,
    margine: arrotondato(margine),
    margineConProposte: margine === null ? null : centesimi(margine - variantiProposte),
    scostamentoContratto: arrotondato(scostamentoContratto),
    scostamentoPercentuale: scostamentoContratto === null || computo <= 0 ? null : dividi(scostamentoContratto, computo),
    salApprovati: centesimi(totaleSal),
    ritenute: centesimi(ritenute),
    pagato: centesimi(pagato),
    previsto: centesimi(previsto),
    residuoSal: centesimi(residuoSal),
    avanzamentoEconomico,
    avanzamentoTemporale: tempo.frazione,
    giorniTotali: tempo.totali,
    giorniTrascorsi: tempo.trascorsi,
    scarto: avanzamentoEconomico !== null && tempo.frazione !== null ? avanzamentoEconomico - tempo.frazione : null,
    voci,
    fuoriComputo: centesimi(fuoriComputo),
    scostamentoVoci: confrontabili.length > 0 ? centesimi(somma(confrontabili)) : null,
  };
}
