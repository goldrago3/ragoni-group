// SQL con i valori sempre separati dal testo: `sql` costruisce la query con $1, $2, … e
// l'elenco dei valori. Un valore non diventa mai testo della query, quindi niente iniezioni.
//
//   const q = sql`select * from beni where comune = ${comune} and mq > ${mq}`;
//   // q.testo  = "select * from beni where comune = $1 and mq > $2"
//   // q.valori = [comune, mq]
//
// I frammenti si compongono: `sql\`... where ${condizione}\`` con `condizione` fatta con `sql`.
// Per i nomi di colonna scelti dall'utente (ordinamento) c'è `sql.colonna`, che accetta solo
// nomi presenti in un elenco permesso.

// Il marchio dei frammenti è un simbolo del registro globale, uguale in ogni copia di questo
// modulo. Next carica una copia dei moduli per rotta (e una nuova a ogni ricarica in sviluppo),
// mentre il database è uno per processo (index.ts) e compila con la copia che l'ha creato: con un
// Symbol() locale i frammenti di un'altra rotta finivano tra i valori come parametri.
const FRAMMENTO: unique symbol = Symbol.for("ragoni.gestionale.frammento-sql");

export interface Frammento {
  readonly [FRAMMENTO]: true;
  /** Pezzi di testo e valori alternati: il testo finale si costruisce solo in `compila`. */
  readonly pezzi: readonly string[];
  readonly valori: readonly unknown[];
}

export interface QueryCompilata {
  readonly testo: string;
  readonly valori: unknown[];
}

function eFrammento(valore: unknown): valore is Frammento {
  return typeof valore === "object" && valore !== null && FRAMMENTO in valore;
}

function crea(pezzi: readonly string[], valori: readonly unknown[]): Frammento {
  return { [FRAMMENTO]: true, pezzi, valori };
}

/** Il tag: `sql\`select ... ${valore}\``. */
export function sql(parti: TemplateStringsArray, ...valori: unknown[]): Frammento {
  return crea([...parti], valori);
}

/** Trasforma un frammento (anche composto) nel testo con $n e nell'elenco dei valori. */
export function compila(frammento: Frammento): QueryCompilata {
  const valori: unknown[] = [];
  const visita = (f: Frammento): string => {
    let testo = "";
    f.pezzi.forEach((pezzo, i) => {
      testo += pezzo;
      if (i >= f.valori.length) return;
      const valore = f.valori[i];
      if (eFrammento(valore)) {
        testo += visita(valore);
      } else {
        valori.push(valore === undefined ? null : valore);
        testo += `$${valori.length}`;
      }
    });
    return testo;
  };
  return { testo: visita(frammento), valori };
}

/** Testo SQL fisso scritto nel codice (mai valori dell'utente): parole chiave, nomi di tabella. */
sql.grezzo = (testo: string): Frammento => crea([testo], []);

/** Un frammento vuoto: utile nelle condizioni facoltative. */
sql.vuoto = crea([""], []);

/** Unisce più frammenti con un separatore fisso (per esempio " and " o ", "). */
sql.unisci = (frammenti: readonly Frammento[], separatore: string): Frammento => {
  if (frammenti.length === 0) return sql.vuoto;
  const pezzi: string[] = [""];
  const valori: unknown[] = [];
  frammenti.forEach((f, i) => {
    if (i > 0) pezzi[pezzi.length - 1] += separatore;
    valori.push(f);
    pezzi.push("");
  });
  return crea(pezzi, valori);
};

/**
 * Un nome di colonna scelto tra quelli permessi (per esempio per ordinare una tabella).
 * Se il nome non è nell'elenco si usa il primo: mai testo libero dentro la query.
 */
sql.colonna = (nome: string, permesse: readonly string[]): Frammento => {
  const scelta = permesse.includes(nome) ? nome : permesse[0];
  if (!scelta || !/^[a-z_][a-z0-9_.]*$/.test(scelta)) throw new Error("Colonna non valida");
  return sql.grezzo(scelta);
};

/** Direzione di ordinamento: solo asc o desc. */
sql.direzione = (direzione: string | undefined): Frammento =>
  sql.grezzo(direzione === "desc" ? "desc" : "asc");
