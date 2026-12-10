// Gli errori del database diventano messaggi in italiano, uguali per tutti: chi usa il
// gestionale non vede mai nomi di tabelle, query o dettagli interni.

export type CodiceErrore =
  | "permesso"
  | "doppione"
  | "vincolo"
  | "collegamento"
  | "regola"
  | "non_trovato"
  | "non_disponibile"
  | "sconosciuto";

const MESSAGGI: Record<CodiceErrore, string> = {
  permesso: "Non hai il permesso per questa operazione.",
  doppione: "Esiste già un elemento con questi dati.",
  vincolo: "Uno dei valori non è ammesso. Controlla i campi.",
  collegamento: "L'elemento collegato non esiste o è ancora in uso.",
  regola: "Operazione non consentita.",
  non_trovato: "Elemento non trovato.",
  non_disponibile: "Il database non risponde. Riprova tra poco.",
  sconosciuto: "Qualcosa non ha funzionato. Riprova.",
};

// Il marchio degli ErroreDati, per lo stesso motivo del marchio dei frammenti in sql.ts: un errore
// creato dalla copia dei moduli del database (una per processo) deve risultare un ErroreDati anche
// per la copia della rotta che lo riceve, altrimenti doppioni e messaggi delle regole diventano
// «Qualcosa non ha funzionato».
const MARCA: unique symbol = Symbol.for("ragoni.gestionale.errore-dati");

export class ErroreDati extends Error {
  readonly [MARCA] = true;
  readonly codice: CodiceErrore;
  /** Nome del vincolo violato (per esempio un doppione per link): mai mostrato così com'è. */
  readonly vincolo: string | undefined;

  constructor(codice: CodiceErrore, messaggio?: string, vincolo?: string) {
    super(messaggio ?? MESSAGGI[codice]);
    this.name = "ErroreDati";
    this.codice = codice;
    this.vincolo = vincolo;
  }

  /**
   * `x instanceof ErroreDati` guarda il marchio e non la copia della classe. Le sottoclassi (per
   * esempio ImmobileSenzaLotto) restano al controllo normale: lì l'errore nasce e si legge nella
   * stessa rotta.
   */
  static override [Symbol.hasInstance](valore: unknown): boolean {
    if (this !== ErroreDati) return Function.prototype[Symbol.hasInstance].call(this, valore);
    return typeof valore === "object" && valore !== null && (valore as { [MARCA]?: unknown })[MARCA] === true;
  }
}

interface ErrorePostgres {
  code?: string;
  message?: string;
  constraint?: string;
}

/** Un errore che arriva da Postgres ha un codice SQLSTATE di cinque caratteri. */
export function ePostgres(errore: unknown): errore is ErrorePostgres {
  return (
    typeof errore === "object" &&
    errore !== null &&
    "code" in errore &&
    typeof (errore as { code: unknown }).code === "string" &&
    /^[0-9A-Z]{5}$/.test((errore as { code: string }).code)
  );
}

/** I messaggi delle nostre regole (trigger e funzioni) sono già in italiano e pensati per chi legge. */
function messaggioNostro(messaggio: string | undefined): string | undefined {
  if (!messaggio) return undefined;
  if (/row-level security|permission denied|violates|syntax|relation|column|function/i.test(messaggio)) {
    return undefined;
  }
  return messaggio.length <= 300 ? messaggio : undefined;
}

export function traduciErrore(errore: unknown): ErroreDati {
  if (errore instanceof ErroreDati) return errore;
  if (!ePostgres(errore)) return new ErroreDati("sconosciuto");
  const codice = errore.code ?? "";
  switch (codice) {
    case "42501":
      return new ErroreDati("permesso", messaggioNostro(errore.message));
    case "23505":
      return new ErroreDati("doppione", undefined, errore.constraint);
    case "23503":
      return new ErroreDati("collegamento", undefined, errore.constraint);
    case "23502":
    case "23514":
    case "22001":
    case "22003":
    case "22007":
    case "22008":
    case "22P02":
      return new ErroreDati("vincolo", undefined, errore.constraint);
    case "22023":
    case "P0001":
      return new ErroreDati("regola", messaggioNostro(errore.message));
    case "57P01":
    case "57P03":
    case "08000":
    case "08001":
    case "08003":
    case "08006":
    case "53300":
      return new ErroreDati("non_disponibile");
    default:
      // Nel registro del server solo codice e vincolo: mai i valori della query.
      console.error("[db] errore non previsto:", codice, errore.constraint ?? "");
      return new ErroreDati("sconosciuto");
  }
}

/** Gli errori di Postgres diventano ErroreDati; gli altri (per esempio di validazione) passano così come sono. */
export function rilancia(errore: unknown): never {
  throw ePostgres(errore) ? traduciErrore(errore) : errore;
}
