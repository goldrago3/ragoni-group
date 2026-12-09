// Ripartizione alla chiusura di UNA operazione: prima si restituiscono i capitali versati, poi si
// divide l'utile secondo le quote dell'operazione. Mai un «paniere» tra operazioni: la funzione
// riceve la cassa e i partecipanti di una sola operazione.
//
// Ordine: 1) prestiti a rendimento fisso (capitale + interessi), pro quota tra loro se la cassa non
// basta; 2) capitale degli altri, pro quota del capitale se non basta (perdita, utile zero);
// 3) utile per quota; 4) compenso di gestione dalle quote «per conto dell'investitore».
// Tutto in centesimi interi: i totali tornano esatti.
// Dati fuori misura (un tasso oltre il 100% l'anno, un compenso oltre il 100% dell'utile, una quota
// negativa) sono errori nei controlli: la voce non si applica, invece di spostare soldi in silenzio.
import { TASSO_ANNUO_MASSIMO, avviso, eOggetto, elenco, errore, testoPercentuale } from "./controlli";
import { daCentesimi, inCentesimi, numeroValido, ripartisciCentesimi, statoNumero } from "./numeri";
import type { Controllo } from "./tipi";

export const FORMULE_PARTECIPAZIONE = ["prestito_fisso", "quota_utile", "socio", "conto_investitore"] as const;
export type FormulaPartecipazione = (typeof FORMULE_PARTECIPAZIONE)[number];

export interface CompensoGestione {
  tipo: "percentuale" | "importo";
  /** Percentuale sull'utile (frazione tra 0 e 1: 0.2 = 20%) o importo fisso in euro, non negativo. */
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
  /** prestito_fisso: tasso annuo, interesse semplice (frazione, al massimo 1 = 100%). */
  tassoAnnuo?: number | null;
  /**
   * prestito_fisso: mesi di interesse (zero o più). Possono essere frazionari e anche molti: chi chiama
   * può passare i mesi che corrispondono agli interessi ancora da pagare sul capitale rimasto. Il tetto
   * dei 600 mesi vale per il piano del prestito, che fa una riga per periodo; qui non serve.
   */
  mesi?: number | null;
  /**
   * quota_utile, socio, conto_investitore: quota dell'utile (frazione, non negativa). Se c'è un solo
   * titolare e manca vale 1; se le quote non sommano a 1 si riportano in proporzione.
   */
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

/**
 * Il valore di un compenso di gestione se è scritto bene: percentuale tra 0 e 1, importo non negativo,
 * con un beneficiario. Altrimenti null (il compenso non si applica e lo si dice nei controlli).
 */
function valoreCompenso(compenso: unknown): number | null {
  if (!eOggetto(compenso) || typeof compenso.beneficiario !== "string" || compenso.beneficiario.trim() === "") return null;
  const valore = numeroValido(compenso.valore);
  if (valore === null || valore < 0) return null;
  if (compenso.tipo === "percentuale") return valore <= 1 ? valore : null;
  return compenso.tipo === "importo" ? valore : null;
}

export function ripartisciOperazione(input: InputRipartizione): RisultatoRipartizione {
  const controlli: Controllo<CodiceControlloRipartizione>[] = [];
  // L'elenco arriva anche da dati salvati: una voce che non è un partecipante si salta e lo si dice.
  const elencoLetto: unknown = input.partecipanti;
  if (!Array.isArray(elencoLetto)) controlli.push(errore("dati_mancanti", "Mancano i partecipanti dell'operazione."));
  const voci: unknown[] = Array.isArray(elencoLetto) ? elencoLetto : [];
  const malScritti = voci.flatMap((voce, indice) => (eOggetto(voce) ? [] : [`n. ${indice + 1}`]));
  if (malScritti.length > 0) {
    controlli.push(errore("dati_non_validi", `Partecipanti scritti male (${elenco(malScritti)}): non contano nella ripartizione.`));
  }
  const partecipanti = voci.filter(eOggetto) as unknown as PartecipanteRipartizione[];

  const cassaInserita = numeroValido(input.cassaFinale);
  if (statoNumero(input.cassaFinale) === "mancante") controlli.push(errore("dati_mancanti", "Manca la cassa finale dell'operazione."));
  else if (cassaInserita === null) controlli.push(errore("dati_non_validi", "La cassa finale dell'operazione non è un numero valido."));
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
    if (statoNumero(p.capitaleVersato) === "mancante") {
      controlli.push(errore("dati_mancanti", `Manca il capitale versato di ${p.nome}: contato zero.`));
      return 0;
    }
    if (capitale === null || capitale < 0) {
      controlli.push(errore("dati_non_validi", `Il capitale versato di ${p.nome} non è valido (deve essere un numero non negativo): contato zero.`));
      return 0;
    }
    return inCentesimi(capitale);
  });

  // 1) Prestiti a rendimento fisso: capitale + interesse semplice, pagati per primi.
  const prestiti = partecipanti.map((_, i) => i).filter((i) => partecipanti[i]?.formula === "prestito_fisso");
  const interessiDovuti = prestiti.map((i) => {
    const p = partecipanti[i];
    if (p === undefined) return 0;
    const tasso = numeroValido(p.tassoAnnuo);
    const mesi = numeroValido(p.mesi);
    if (statoNumero(p.tassoAnnuo) === "mancante" || statoNumero(p.mesi) === "mancante") {
      controlli.push(errore("dati_mancanti", `Prestito di ${p.nome}: mancano tasso o mesi. Interessi contati zero.`));
      return 0;
    }
    if (tasso === null || tasso < 0 || tasso > TASSO_ANNUO_MASSIMO) {
      controlli.push(
        errore(
          "dati_non_validi",
          `Prestito di ${p.nome}: il tasso deve essere tra 0% e 100% l'anno, scritto come frazione (0.08 = 8%). Interessi contati zero.`,
        ),
      );
      return 0;
    }
    if (mesi === null || mesi < 0) {
      controlli.push(
        errore("dati_non_validi", `Prestito di ${p.nome}: i mesi devono essere un numero non negativo. Interessi contati zero.`),
      );
      return 0;
    }
    const capitale = daCentesimi(capitali[i] ?? 0);
    const interessi = inCentesimi((capitale * tasso * mesi) / 12);
    // Un importo che i centesimi interi non rappresentano esatti (mesi assurdi) non è un conto.
    if (!Number.isSafeInteger(interessi)) {
      controlli.push(
        errore("dati_non_validi", `Prestito di ${p.nome}: gli interessi vengono fuori misura (controlla mesi e tasso). Interessi contati zero.`),
      );
      return 0;
    }
    return interessi;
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
    if (p === undefined) return 0;
    const quota = numeroValido(p.quota);
    if (quota !== null && quota >= 0) return quota;
    if (statoNumero(p.quota) !== "mancante") {
      // Una quota negativa o che non è un numero è un dato sbagliato, non una quota che manca.
      controlli.push(errore("dati_non_validi", `La quota dell'utile di ${p.nome} non è valida (deve essere un numero non negativo): contata zero.`));
      return 0;
    }
    if (titolari.length === 1) return 1;
    controlli.push(avviso("quota_mancante", `Manca la quota dell'utile di ${p.nome}: contata zero.`));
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
    const valore = valoreCompenso(compenso);
    if (valore === null) {
      controlli.push(
        errore(
          "dati_non_validi",
          `Il compenso di gestione di ${p.nome} non è valido: va una percentuale tra 0% e 100% dell'utile (frazione: 0.2 = 20%) o un importo non negativo, con il beneficiario. Non applicato.`,
        ),
      );
      return;
    }
    const richiesto = compenso.tipo === "percentuale" ? inCentesimi(daCentesimi(conto.quotaUtile) * valore) : inCentesimi(valore);
    const pagato = Math.max(0, Math.min(richiesto, conto.quotaUtile));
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
