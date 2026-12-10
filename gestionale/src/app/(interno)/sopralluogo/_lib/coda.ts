// La coda delle foto del sopralluogo, come dati: che cosa c'è da caricare, che cosa sta andando,
// quando riprovare dopo un errore di rete, che cosa scrivere sotto ogni foto. Regole pure, senza
// browser né server: le usa il motore (motore.ts) e le provano coda.test.ts e motore.test.ts.

/**
 * Dove è arrivata una foto. Una alla volta passa da riduzione → preparazione → invio →
 * conferma → caricata; «in_attesa» è il turno (o il prossimo tentativo dopo un errore di rete),
 * «errore» un rifiuto che non si risolve da solo (si riprova o si toglie a mano).
 */
export type StatoFoto = "in_attesa" | "riduzione" | "preparazione" | "invio" | "conferma" | "caricata" | "errore";

export interface FotoInCoda {
  chiave: string;
  nome: string;
  /** Byte del file scelto. */
  dimensione: number;
  stato: StatoFoto;
  /** Da 0 a 1 durante l'invio. */
  avanzamento: number;
  /** Errori di rete di fila: allungano l'attesa prima del tentativo dopo. */
  tentativi: number;
  /** Non prima di quest'istante (ms). */
  prossimoTentativo: number;
  /**
   * Prima di quest'istante non si riprova nemmeno se la rete torna o la pagina torna in primo
   * piano (dopo una conferma rimasta senza risposta: il server potrebbe starla finendo); 0 se non c'è.
   */
  nonPrima: number;
  /** L'ultimo problema, da scrivere sotto la foto. */
  errore: string | null;
  /** L'anteprima locale (blob:), finché la foto è sul telefono. */
  anteprima: string | null;
  /** Ritrovata nella memoria del telefono dopo che la pagina si è chiusa o ricaricata. */
  ripresa: boolean;
}

export const STATI_IN_CORSO: readonly StatoFoto[] = ["riduzione", "preparazione", "invio", "conferma"];

/** Dopo questi errori di rete di fila l'attesa arriva al minuto, e lì resta: la foto non si ferma mai da sola. */
export const TENTATIVI_VELOCI = 4;

export function nuovaFoto(chiave: string, nome: string, dimensione: number, opzioni: { anteprima?: string | null; ripresa?: boolean } = {}): FotoInCoda {
  return {
    chiave,
    nome: nome || "foto",
    dimensione,
    stato: "in_attesa",
    avanzamento: 0,
    tentativi: 0,
    prossimoTentativo: 0,
    nonPrima: 0,
    errore: null,
    anteprima: opzioni.anteprima ?? null,
    ripresa: opzioni.ripresa ?? false,
  };
}

export function aggiorna(coda: readonly FotoInCoda[], chiave: string, modifiche: Partial<Omit<FotoInCoda, "chiave">>): FotoInCoda[] {
  return coda.map((foto) => (foto.chiave === chiave ? { ...foto, ...modifiche } : foto));
}

export function togli(coda: readonly FotoInCoda[], chiave: string): FotoInCoda[] {
  return coda.filter((foto) => foto.chiave !== chiave);
}

/** La prossima da caricare: la prima in attesa il cui turno è arrivato. Una alla volta: se una sta andando, nessuna. */
export function prossimaDaCaricare(coda: readonly FotoInCoda[], adesso: number): FotoInCoda | null {
  if (coda.some((foto) => STATI_IN_CORSO.includes(foto.stato))) return null;
  return coda.find((foto) => foto.stato === "in_attesa" && foto.prossimoTentativo <= adesso) ?? null;
}

/** Fra quanto (ms) tocca alla prossima in attesa, se nessuna è pronta adesso; null se non c'è niente da aspettare. */
export function prossimaAttesa(coda: readonly FotoInCoda[], adesso: number): number | null {
  const attese = coda.filter((foto) => foto.stato === "in_attesa").map((foto) => foto.prossimoTentativo - adesso);
  if (attese.length === 0) return null;
  return Math.max(0, Math.min(...attese));
}

/** Quanto aspettare dopo l'n-esimo errore di rete di fila: 2 s, 5 s, 15 s, 30 s, poi un minuto. */
export function attesaPerTentativo(tentativi: number): number {
  const attese = [2_000, 5_000, 15_000, 30_000];
  return tentativi <= 0 ? 0 : (attese[tentativi - 1] ?? 60_000);
}

/**
 * La foto dopo un errore di rete: resta in coda e si riprova da sola, con attese sempre più
 * lunghe fino a un minuto, senza fermarsi mai. Con una tacca sola (una cantina, un vano scala)
 * la rete prima o poi torna, e le foto devono ripartire senza che nessuno le tocchi: si fermano
 * solo i rifiuti veri. `minimo`: l'attesa più corta ammessa (dopo una conferma rimasta senza
 * risposta, per lasciare al server il tempo di finire la prima).
 */
export function dopoErroreDiRete(foto: FotoInCoda, adesso: number, inLinea: boolean, minimo = 0): FotoInCoda {
  // Senza rete non si conta il tentativo: si aspetta che torni.
  const tentativi = inLinea ? foto.tentativi + 1 : foto.tentativi;
  const attesa = Math.max(minimo, attesaPerTentativo(inLinea ? tentativi : 1));
  return {
    ...foto,
    stato: "in_attesa",
    avanzamento: 0,
    tentativi,
    prossimoTentativo: adesso + attesa,
    nonPrima: minimo > 0 ? adesso + minimo : 0,
    errore: !inLinea
      ? "Senza rete: parte appena torna."
      : tentativi > TENTATIVI_VELOCI
        ? "Connessione debole: riprovo ogni minuto."
        : "Connessione lenta: riprovo da sola.",
  };
}

/** Riprova a mano: di nuovo in attesa, da subito. */
export function rimettiInCoda(coda: readonly FotoInCoda[], chiave: string): FotoInCoda[] {
  return aggiorna(coda, chiave, { stato: "in_attesa", avanzamento: 0, tentativi: 0, prossimoTentativo: 0, nonPrima: 0, errore: null });
}

/** Riprova a mano tutte le foto ferme per un rifiuto. */
export function rimettiTutteInCoda(coda: readonly FotoInCoda[]): FotoInCoda[] {
  return coda.map((foto) => (foto.stato === "errore" ? { ...foto, stato: "in_attesa", avanzamento: 0, tentativi: 0, prossimoTentativo: 0, nonPrima: 0, errore: null } : foto));
}

/** La rete è tornata (o la pagina è di nuovo in primo piano): chi aspettava il prossimo tentativo parte subito. */
export function riprendiOra(coda: readonly FotoInCoda[]): FotoInCoda[] {
  return coda.map((foto) => (foto.stato === "in_attesa" && foto.prossimoTentativo > foto.nonPrima ? { ...foto, prossimoTentativo: foto.nonPrima } : foto));
}

export interface Conteggi {
  /** In attesa o in corso: ancora da caricare. */
  daCaricare: number;
  inErrore: number;
  caricate: number;
  totale: number;
}

export function conteggi(coda: readonly FotoInCoda[]): Conteggi {
  let daCaricare = 0;
  let inErrore = 0;
  let caricate = 0;
  for (const foto of coda) {
    if (foto.stato === "errore") inErrore += 1;
    else if (foto.stato === "caricata") caricate += 1;
    else daCaricare += 1;
  }
  return { daCaricare, inErrore, caricate, totale: coda.length };
}

/** L'avanzamento di tutta la coda (0-1): le foto caricate contano intere, quella in invio per la sua parte. */
export function avanzamentoTotale(coda: readonly FotoInCoda[]): number {
  const valide = coda.filter((foto) => foto.stato !== "errore");
  if (valide.length === 0) return 0;
  const fatto = valide.reduce((somma, foto) => somma + (foto.stato === "caricata" ? 1 : foto.stato === "conferma" ? 0.99 : foto.stato === "invio" ? foto.avanzamento * 0.98 : 0), 0);
  return Math.min(1, fatto / valide.length);
}

/** Che cosa scrivere sotto la foto, in due parole. */
export function testoStato(foto: FotoInCoda): string {
  switch (foto.stato) {
    case "in_attesa":
      return foto.errore ?? (foto.ripresa ? "Ripresa dal telefono: in coda" : "In coda");
    case "riduzione":
      return "Preparo la foto…";
    case "preparazione":
      return "Mi collego…";
    case "invio":
      return `Invio ${Math.round(foto.avanzamento * 100)}%`;
    case "conferma":
      return "Salvo…";
    case "caricata":
      return "Caricata";
    case "errore":
      return foto.errore ?? "Non caricata";
  }
}

/** Una riga per tutta la coda: «3 foto in caricamento, 1 non caricata». Vuota se non c'è niente. */
export function riepilogoCoda(coda: readonly FotoInCoda[]): string {
  const { daCaricare, inErrore } = conteggi(coda);
  const parti = [
    daCaricare > 0 ? `${daCaricare === 1 ? "1 foto" : `${daCaricare} foto`} in caricamento` : null,
    inErrore > 0 ? `${inErrore === 1 ? "1 non caricata" : `${inErrore} non caricate`}` : null,
  ].filter((parte): parte is string => parte !== null);
  return parti.join(", ");
}

/** Che cosa dire dopo una scelta di foto, se qualcosa è rimasto fuori; null se sono entrate tutte. */
export function avvisoScelta(oltre: number, nonFoto: number, massimo: number): string | null {
  const parti = [
    nonFoto > 0 ? (nonFoto === 1 ? "1 file non è una foto: non aggiunto." : `${nonFoto} file non sono foto: non aggiunti.`) : null,
    oltre > 0 ? `${oltre === 1 ? "1 foto non aggiunta" : `${oltre} foto non aggiunte`}: al massimo ${massimo} per volta. Sceglile di nuovo.` : null,
  ].filter((parte): parte is string => parte !== null);
  return parti.length > 0 ? parti.join(" ") : null;
}
