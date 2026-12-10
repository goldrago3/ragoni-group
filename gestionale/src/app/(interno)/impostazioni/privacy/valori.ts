// Piccole regole della pagina Privacy, senza dipendere dal server: i tempi di conservazione letti
// dal parametro (con i valori di riserva della funzione del database), la conferma col nome prima
// di una cancellazione, l'indirizzo a cui tornare dopo un'azione, il nome di una richiesta nel
// registro.

type Oggetto = Record<string, unknown>;

function eOggetto(valore: unknown): valore is Oggetto {
  return typeof valore === "object" && valore !== null && !Array.isArray(valore);
}

function interoPositivo(valore: unknown): number | null {
  return typeof valore === "number" && Number.isInteger(valore) && valore > 0 ? valore : null;
}

/**
 * I valori che applica_conservazione e cancella_dati_contatto usano se il parametro
 * «conservazione» manca (migrazione 0010): la pagina li dice, così nessuno crede che non si
 * cancelli niente.
 */
export const TEMPI_DI_RISERVA = { richiesteMesi: 24, iscrittiDisiscrittiMesi: 1, tentativiGiorni: 90, fattureAnni: 10 } as const;

export interface TempiConservazione {
  richiesteMesi: number;
  iscrittiDisiscrittiMesi: number;
  tentativiGiorni: number;
  fattureAnni: number;
  /** Non lo applica nessuna funzione: null = il parametro non lo dice. */
  documentiOperazioneAnni: number | null;
  /** Le voci prese dai valori di riserva perché il parametro non le ha. */
  diRiserva: string[];
}

/** I tempi dal valore del gruppo «conservazione» (o da null, se il gruppo non c'è). */
export function tempiDa(valore: unknown): TempiConservazione {
  const v = eOggetto(valore) ? valore : {};
  const diRiserva: string[] = [];
  const leggi = (chiave: keyof typeof TEMPI_DI_RISERVA): number => {
    const letto = interoPositivo(v[chiave]);
    if (letto !== null) return letto;
    diRiserva.push(chiave);
    return TEMPI_DI_RISERVA[chiave];
  };
  return {
    richiesteMesi: leggi("richiesteMesi"),
    iscrittiDisiscrittiMesi: leggi("iscrittiDisiscrittiMesi"),
    tentativiGiorni: leggi("tentativiGiorni"),
    fattureAnni: leggi("fattureAnni"),
    documentiOperazioneAnni: interoPositivo(v.documentiOperazioneAnni),
    diRiserva,
  };
}

const SINGOLARI = { giorni: "giorno", mesi: "mese", anni: "anno", richieste: "richiesta", iscrizioni: "iscrizione" } as const;

/** «1 mese», «24 mesi», «1 anno», «10 anni», «90 giorni», «2 richieste». */
export function durata(numero: number, unita: keyof typeof SINGOLARI): string {
  return `${numero} ${numero === 1 ? SINGOLARI[unita] : unita}`;
}

/**
 * Il nome scritto per confermare una cancellazione: uguale a quello della scheda, senza badare a
 * maiuscole, accenti dimenticati o spazi doppi. Chi lo scrive ha letto di chi si tratta.
 */
export function confermaNome(scritto: string, nome: string): boolean {
  const pulisci = (testo: string) =>
    testo
      .normalize("NFD")
      .replace(/[̀-ͯ]/g, "")
      .toLowerCase()
      .replace(/\s+/g, " ")
      .trim();
  const atteso = pulisci(nome);
  return atteso.length > 0 && pulisci(scritto) === atteso;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const PAGINA_PRIVACY = "/impostazioni/privacy";

/** La pagina Privacy, con la persona scelta se c'è: l'unico indirizzo a cui tornano le azioni. */
export function paginaPrivacy(contatto?: string | null): string {
  return contatto && UUID.test(contatto) ? `${PAGINA_PRIVACY}?contatto=${contatto.toLowerCase()}` : PAGINA_PRIVACY;
}

/** Il nome di un'esportazione o di una cancellazione nel registro, per l'elenco delle richieste. */
export function nomeRichiesta(richiesta: { evento: string; esito: string | null; fonte: string | null }): string {
  if (richiesta.evento === "esportazione_dati") return "Esportazione dei dati";
  if (richiesta.fonte === "sito") return "Dati del sito cancellati";
  if (richiesta.esito === "completa") return "Cancellazione completa";
  if (richiesta.esito === "parziale") return "Cancellazione parziale";
  return "Cancellazione dei dati";
}
