// Ripartizione alla chiusura di UNA operazione: prima si restituiscono i capitali versati, poi si
// divide l'utile secondo le quote dell'operazione. Mai un «paniere» tra operazioni: la funzione
// riceve la cassa e i partecipanti di una sola operazione.
//
// Ordine: 1) prestiti a rendimento fisso (capitale + interessi), pro quota tra loro se la cassa non
// basta; 2) capitale degli altri, pro quota del capitale se non basta (perdita, utile zero);
// 3) utile per quota; 4) compenso di gestione dalle quote «per conto dell'investitore».
// Tutto in centesimi interi: i totali tornano esatti.
import { avviso, elenco, errore, testoPercentuale } from "./controlli";
import { daCentesimi, inCentesimi, numeroValido, ripartisciCentesimi } from "./numeri";
import type { Controllo } from "./tipi";

export const FORMULE_PARTECIPAZIONE = ["prestito_fisso", "quota_utile", "socio", "conto_investitore"] as const;
export type FormulaPartecipazione = (typeof FORMULE_PARTECIPAZIONE)[number];

export interface CompensoGestione {
  tipo: "percentuale" | "importo";
  /** Percentuale sull'utile (frazione) o importo fisso in euro. */
  valore: number;
  /** A chi va: l'id di un partecipante, oppure un nome esterno (es. la società di gestione). */
  beneficiario: string;
}

export interface PartecipanteRipartizione {
  id: string;
  nome: string;
  formula: FormulaPartecipazione;
  /** Capitale versato netto (versamenti meno restituzioni già fatte). */
  capitaleVersato: number;
  /** prestito_fisso: tasso annuo, interesse semplice. */
  tassoAnnuo?: number | null;
  /** prestito_fisso: mesi di interesse. */
  mesi?: number | null;
  /** quota_utile, socio, conto_investitore: quota dell'utile (frazione). Se c'è un solo titolare vale 1. */
  quota?: number | null;
  /** conto_investitore: il compenso di gestione, a favore del beneficiario indicato. */
  compensoGestione?: CompensoGestione | null;
}

export interface InputRipartizione {
  /** La cassa finale disponibile dell'operazione. */
  cassaFinale: number;
  partecipanti: readonly PartecipanteRipartizione[];
}

export interface RigaRipartizione {
  id: string;
  nome: string;
  formula: FormulaPartecipazione;
  capitaleVersato: number;
  capitaleRestituito: number;
  /** Solo prestiti: interessi pagati. */
  interessi: number;
  /** Quota dell'utile, prima del compenso di gestione. */
  quotaUtile: number;
  /** conto_investitore: compenso di gestione trattenuto dalla sua quota. */
  compensoPagato: number;
  /** Compensi di gestione ricevuti come beneficiario. */
  compensoRicevuto: number;
  /** Quanto riceve in tutto. */
  totale: number;
  /** Capitale non restituito. */
  perditaCapitale: number;
  /** Solo prestiti: interessi dovuti e non pagati. */
  interessiNonPagati: number;
}

export type CodiceControlloRipartizione =
  | "dati_mancanti"
  | "dati_non_validi"
  | "cassa_negativa"
  | "cassa_insufficiente"
  | "quota_mancante"
  | "quote_normalizzate"
  | "utile_non_ripartito"
  | "compenso_ridotto"
  | "compenso_ignorato";

export interface RisultatoRipartizione {
  /** La cassa ripartita, al centesimo (zero se era negativa). */
  cassaFinale: number;
  righe: RigaRipartizione[];
  /** Compensi di gestione a beneficiari che non sono partecipanti. */
  beneficiariEsterni: { beneficiario: string; importo: number }[];
  /** L'utile da dividere per quote (zero se la cassa non copre i capitali). */
  utile: number;
  /** Utile senza nessuno a cui darlo (nessuna quota): resta da decidere. */
  utileNonRipartito: number;
  perditaTotale: number;
  controlli: Controllo<CodiceControlloRipartizione>[];
}

interface Conti {
  capitaleRestituito: number;
  interessi: number;
  quotaUtile: number;
  compensoPagato: number;
  compensoRicevuto: number;
  perditaCapitale: number;
  interessiNonPagati: number;
}

export function ripartisciOperazione(input: InputRipartizione): RisultatoRipartizione {
  const controlli: Controllo<CodiceControlloRipartizione>[] = [];
  const partecipanti = input.partecipanti;

  const cassaInserita = numeroValido(input.cassaFinale);
  if (cassaInserita === null) controlli.push(errore("dati_mancanti", "Manca la cassa finale dell'operazione."));
  else if (cassaInserita < 0) {
    controlli.push(avviso("cassa_negativa", "La cassa finale è negativa: non c'è nulla da restituire, la perdita è di tutti."));
  }
  const cassa = Math.max(0, inCentesimi(cassaInserita ?? 0));

  const ids = partecipanti.map((p) => p.id);
  const doppi = ids.filter((id, indice) => ids.indexOf(id) !== indice);
  if (doppi.length > 0) controlli.push(errore("dati_non_validi", `Partecipanti ripetuti: ${elenco([...new Set(doppi)])}.`));
  for (const p of partecipanti) {
    if (!FORMULE_PARTECIPAZIONE.includes(p.formula)) {
      controlli.push(errore("dati_non_validi", `Formula sconosciuta per ${p.nome}: «${String(p.formula)}». Trattata come quota dell'utile.`));
    }
  }

  const conti: Conti[] = partecipanti.map(() => ({
    capitaleRestituito: 0,
    interessi: 0,
    quotaUtile: 0,
    compensoPagato: 0,
    compensoRicevuto: 0,
    perditaCapitale: 0,
    interessiNonPagati: 0,
  }));
  const capitali = partecipanti.map((p) => {
    const capitale = numeroValido(p.capitaleVersato);
    if (capitale === null || capitale < 0) {
      controlli.push(errore("dati_non_validi", `Capitale versato di ${p.nome} mancante o negativo: contato zero.`));
      return 0;
    }
    return inCentesimi(capitale);
  });

  // 1) Prestiti a rendimento fisso: capitale + interesse semplice, pagati per primi.
  const prestiti = partecipanti.map((_, i) => i).filter((i) => partecipanti[i]?.formula === "prestito_fisso");
  const interessiDovuti = prestiti.map((i) => {
    const p = partecipanti[i];
    const tasso = numeroValido(p?.tassoAnnuo);
    const mesi = numeroValido(p?.mesi);
    if (p !== undefined && (tasso === null || mesi === null || tasso < 0 || mesi < 0)) {
      controlli.push(errore("dati_mancanti", `Prestito di ${p.nome}: mancano tasso o mesi validi. Interessi contati zero.`));
    }
    const capitale = daCentesimi(capitali[i] ?? 0);
    return tasso === null || mesi === null || tasso < 0 || mesi < 0 ? 0 : inCentesimi((capitale * tasso * mesi) / 12);
  });
  const dovuti = prestiti.map((i, k) => (capitali[i] ?? 0) + (interessiDovuti[k] ?? 0));
  const totaleDovuto = dovuti.reduce((somma, valore) => somma + valore, 0);
  const pagatiPrestiti = cassa >= totaleDovuto ? dovuti : ripartisciCentesimi(cassa, dovuti);
  if (cassa < totaleDovuto) {
    controlli.push(
      avviso("cassa_insufficiente", "La cassa non basta a rimborsare i prestiti: si pagano pro quota tra loro, gli altri non ricevono nulla."),
    );
  }
  prestiti.forEach((i, k) => {
    const conto = conti[i];
    if (conto === undefined) return;
    const pagato = pagatiPrestiti[k] ?? 0;
    const interessi = interessiDovuti[k] ?? 0;
    // Un pagamento parziale va prima agli interessi, poi al capitale (art. 1194 c.c.).
    conto.interessi = Math.min(pagato, interessi);
    conto.capitaleRestituito = pagato - conto.interessi;
    conto.interessiNonPagati = interessi - conto.interessi;
    conto.perditaCapitale = (capitali[i] ?? 0) - conto.capitaleRestituito;
  });
  let resto = cassa - pagatiPrestiti.reduce((somma, valore) => somma + valore, 0);

  // 2) Capitale degli altri, pro quota del capitale se la cassa non basta.
  const altri = partecipanti.map((_, i) => i).filter((i) => partecipanti[i]?.formula !== "prestito_fisso");
  const capitaliAltri = altri.map((i) => capitali[i] ?? 0);
  const totaleCapitaliAltri = capitaliAltri.reduce((somma, valore) => somma + valore, 0);
  const restituiti = resto >= totaleCapitaliAltri ? capitaliAltri : ripartisciCentesimi(resto, capitaliAltri);
  if (resto < totaleCapitaliAltri && cassa >= totaleDovuto) {
    controlli.push(
      avviso("cassa_insufficiente", "La cassa non copre tutto il capitale versato: c'è una perdita, divisa pro quota del capitale."),
    );
  }
  altri.forEach((i, k) => {
    const conto = conti[i];
    if (conto === undefined) return;
    conto.capitaleRestituito = restituiti[k] ?? 0;
    conto.perditaCapitale = (capitali[i] ?? 0) - conto.capitaleRestituito;
  });
  resto -= restituiti.reduce((somma, valore) => somma + valore, 0);
  const utile = resto;

  // 3) Utile per quota. Chi ha una quota: quota_utile, socio, conto_investitore.
  const titolari = altri;
  const quoteGrezze = titolari.map((i) => {
    const p = partecipanti[i];
    const quota = numeroValido(p?.quota);
    if (quota !== null && quota >= 0) return quota;
    if (titolari.length === 1) return 1;
    if (p !== undefined) controlli.push(avviso("quota_mancante", `Manca la quota dell'utile di ${p.nome}: contata zero.`));
    return 0;
  });
  const sommaQuote = quoteGrezze.reduce((somma, quota) => somma + quota, 0);
  let utileNonRipartito = 0;
  if (utile > 0 && (titolari.length === 0 || sommaQuote <= 0)) {
    utileNonRipartito = utile;
    controlli.push(errore("utile_non_ripartito", "C'è un utile ma nessuno ha una quota: l'utile resta da ripartire."));
  } else if (utile > 0) {
    if (Math.abs(sommaQuote - 1) > 1e-9) {
      controlli.push(
        avviso("quote_normalizzate", `Le quote sommano a ${testoPercentuale(sommaQuote)}: riportate a 100% in proporzione.`),
      );
    }
    const quote = ripartisciCentesimi(utile, quoteGrezze);
    titolari.forEach((i, k) => {
      const conto = conti[i];
      if (conto !== undefined) conto.quotaUtile = quote[k] ?? 0;
    });
  }

  // 4) Compenso di gestione: dalla quota di chi investe «per conto», al beneficiario indicato.
  const esterni = new Map<string, number>();
  partecipanti.forEach((p, i) => {
    const compenso = p.compensoGestione;
    const conto = conti[i];
    if (compenso === null || compenso === undefined || conto === undefined) return;
    if (p.formula !== "conto_investitore") {
      controlli.push(avviso("compenso_ignorato", `Il compenso di gestione vale solo per chi investe per conto: ignorato per ${p.nome}.`));
      return;
    }
    const valore = Math.max(0, numeroValido(compenso.valore) ?? 0);
    const richiesto = compenso.tipo === "percentuale" ? inCentesimi(daCentesimi(conto.quotaUtile) * valore) : inCentesimi(valore);
    const pagato = Math.min(richiesto, conto.quotaUtile);
    if (pagato < richiesto) {
      controlli.push(
        avviso("compenso_ridotto", `L'utile di ${p.nome} non basta al compenso di gestione: pagato fin dove arriva.`),
      );
    }
    conto.compensoPagato = pagato;
    const indiceBeneficiario = partecipanti.findIndex((altro) => altro.id === compenso.beneficiario);
    const contoBeneficiario = conti[indiceBeneficiario];
    if (indiceBeneficiario >= 0 && contoBeneficiario !== undefined) contoBeneficiario.compensoRicevuto += pagato;
    else esterni.set(compenso.beneficiario, (esterni.get(compenso.beneficiario) ?? 0) + pagato);
  });

  const righe: RigaRipartizione[] = partecipanti.map((p, i) => {
    const conto = conti[i] ?? {
      capitaleRestituito: 0,
      interessi: 0,
      quotaUtile: 0,
      compensoPagato: 0,
      compensoRicevuto: 0,
      perditaCapitale: 0,
      interessiNonPagati: 0,
    };
    const totale = conto.capitaleRestituito + conto.interessi + conto.quotaUtile - conto.compensoPagato + conto.compensoRicevuto;
    return {
      id: p.id,
      nome: p.nome,
      formula: p.formula,
      capitaleVersato: daCentesimi(capitali[i] ?? 0),
      capitaleRestituito: daCentesimi(conto.capitaleRestituito),
      interessi: daCentesimi(conto.interessi),
      quotaUtile: daCentesimi(conto.quotaUtile),
      compensoPagato: daCentesimi(conto.compensoPagato),
      compensoRicevuto: daCentesimi(conto.compensoRicevuto),
      totale: daCentesimi(totale),
      perditaCapitale: daCentesimi(conto.perditaCapitale),
      interessiNonPagati: daCentesimi(conto.interessiNonPagati),
    };
  });

  return {
    cassaFinale: daCentesimi(cassa),
    righe,
    beneficiariEsterni: [...esterni].map(([beneficiario, importo]) => ({ beneficiario, importo: daCentesimi(importo) })),
    utile: daCentesimi(utile),
    utileNonRipartito: daCentesimi(utileNonRipartito),
    perditaTotale: daCentesimi(conti.reduce((somma, conto) => somma + conto.perditaCapitale, 0)),
    controlli,
  };
}
