// Il motore che carica le foto del sopralluogo. Una foto alla volta, ognuna fino in fondo:
// 1) si riduce nel telefono (lato lungo 2400 px, JPEG, senza i dati di posizione dello scatto);
// 2) il server controlla permessi e dati e dà un link firmato verso l'archivio;
// 3) il browser manda il file al link, e mostra l'avanzamento;
// 4) il server la conferma: solo adesso è un documento del sopralluogo.
// Le foto scelte restano nella memoria del telefono (IndexedDB) finché non sono confermate, e
// dopo l'invio anche con la ricevuta: se la pagina si chiude o si ricarica ripartono da sole dal
// passo giusto, e una foto già inviata riparte dalla conferma, che riconosce quelle già salvate
// (niente doppioni). Con la connessione lenta o assente si riprova da soli, con attese sempre
// più lunghe e senza fermarsi mai; un rifiuto vero (foto non valida, permesso) si ferma e
// aspetta chi decide se riprovare o togliere la foto.
//
// Il motore vive quanto la scheda del browser, non quanto la pagina (registro.ts): cambiando
// pagina nel gestionale le foto continuano a salire, e tornando la pagina si ricollega. La
// galleria si rilegge una volta sola, a coda finita: ogni lettura rifà i link di tutte le foto,
// che il telefono riscaricherebbe proprio mentre la rete serve all'invio. Intanto le foto
// caricate restano in elenco con la loro anteprima.
//
// Il browser e il server arrivano da fuori (ServiziFoto): così il motore si prova in
// motore.test.ts senza browser, con servizi finti. React lo legge con useSyncExternalStore.
import { MASSIMO_FOTO_PER_VOLTA, type EsitoConferma, type PrenotazioneFoto } from "../tipi";
import {
  STATI_IN_CORSO,
  aggiorna,
  conteggi,
  dopoErroreDiRete,
  nuovaFoto,
  prossimaAttesa,
  prossimaDaCaricare,
  rimettiInCoda,
  rimettiTutteInCoda,
  riprendiOra,
  togli,
  type FotoInCoda,
} from "./coda";

/** Una foto conservata nel telefono, con la ricevuta dell'invio se l'archivio l'ha già ricevuta. */
export interface FotoConservata {
  chiave: string;
  file: File;
  ricevuta: string | null;
}

/** Le foto scelte, conservate nel telefono finché non sono confermate. */
export interface MemoriaFoto {
  salva(chiave: string, file: File): Promise<void>;
  leggi(): Promise<FotoConservata[]>;
  /** La ricevuta dell'invio (null: l'invio va rifatto), per ripartire dalla conferma dopo una chiusura. */
  segnaRicevuta(chiave: string, ricevuta: string | null): Promise<void>;
  togli(chiave: string): Promise<void>;
}

export interface ServiziFoto {
  sopralluogoId: string;
  riduci(file: File): Promise<File>;
  prepara(dati: FormData): Promise<PrenotazioneFoto>;
  /** Manda il file al link firmato e risponde con lo stato HTTP (0 = rete assente o tempo scaduto). */
  invia(indirizzo: string, file: File, progresso: (frazione: number) => void): Promise<number>;
  conferma(dati: FormData): Promise<EsitoConferma>;
  memoria: MemoriaFoto;
  anteprima(file: File): string | null;
  liberaAnteprima(indirizzo: string): void;
  adesso(): number;
  inLinea(): boolean;
  /** Chiama fn fra ms millisecondi; restituisce come annullare. */
  dopo(ms: number, fn: () => void): () => void;
  nuovaChiave(): string;
}

/** Il lavoro su una foto: il file scelto, quello ridotto e la ricevuta, per riprendere dal passo giusto. */
interface Lavoro {
  file: File;
  ridotta?: File;
  ricevuta?: string;
}

/** Che cosa è rimasto fuori da una scelta: le foto oltre il massimo per volta e i file che non sono foto. */
export interface EsitoAggiunta {
  oltre: number;
  nonFoto: number;
}

/** Quanto resta in elenco una foto caricata dopo che la galleria è stata riletta. */
const PAUSA_CARICATA = 4_000;
/** Oltre questo tempo una chiamata al server si considera persa e si riprova. */
const TEMPO_MASSIMO = 90_000;
/**
 * Dopo una conferma rimasta senza risposta, quanto aspettare almeno prima di ripeterla: il
 * server potrebbe starla ancora finendo, e due conferme della stessa foto insieme si pestano i
 * piedi. Ripetuta dopo, la conferma trova la foto già salvata e non la rifà.
 */
const ATTESA_DOPO_CONFERMA = 20_000;

/** Il tipo delle foto dall'estensione, per i file che il browser non sa dire (type vuoto). */
const TIPI_DA_ESTENSIONE: Readonly<Record<string, string>> = {
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  png: "image/png",
  heic: "image/heic",
  heif: "image/heic",
  webp: "image/webp",
};

/** Il tipo della foto: quello detto dal browser o, se manca, quello dell'estensione; vuoto se non è una foto. */
export function tipoFoto(file: File): string {
  if (file.type) return file.type.startsWith("image/") ? file.type : "";
  const estensione = /\.([^.]+)$/.exec(file.name)?.[1]?.toLowerCase() ?? "";
  return TIPI_DA_ESTENSIONE[estensione] ?? "";
}

/** Una foto (o un file senza tipo con il nome di una foto). */
export function eFoto(file: File): boolean {
  return tipoFoto(file) !== "";
}

/**
 * La foto con il suo tipo anche quando il browser non l'ha detto: senza, il server la
 * rifiuterebbe come «non foto» e l'archivio non saprebbe che cosa riceve.
 */
export function conTipoFoto(file: File): File {
  const tipo = tipoFoto(file);
  return file.type || !tipo ? file : new File([file], file.name, { type: tipo, lastModified: file.lastModified });
}

class TempoScaduto extends Error {}

export class MotoreFoto {
  private coda: FotoInCoda[] = [];
  private readonly lavori = new Map<string, Lavoro>();
  private readonly ascoltatori = new Set<() => void>();
  private lavorando = false;
  private avviato = false;
  private attivo = false;
  private annullaAttesa: (() => void) | null = null;
  /** Le foto confermate che la galleria della pagina non mostra ancora. */
  private caricateNonMostrate = 0;
  /** Rilegge la pagina del sopralluogo, se è aperta (collega). */
  private aggiornaPagina: (() => void) | null = null;

  constructor(private readonly servizi: ServiziFoto) {}

  /** La coda di adesso: lo stesso oggetto finché non cambia (per useSyncExternalStore). */
  readonly istantanea = (): readonly FotoInCoda[] => this.coda;

  readonly iscrivi = (ascoltatore: () => void): (() => void) => {
    this.ascoltatori.add(ascoltatore);
    return () => {
      this.ascoltatori.delete(ascoltatore);
    };
  };

  /** Quante foto sono ancora da caricare (in coda o in viaggio). */
  daCaricare(): number {
    return conteggi(this.coda).daCaricare;
  }

  /** Alla prima apertura della pagina (le volte dopo non fa niente): riprende le foto rimaste nel telefono e parte. */
  async avvia(): Promise<void> {
    if (this.avviato) return;
    this.avviato = true;
    this.attivo = true;
    let salvate: FotoConservata[] = [];
    try {
      salvate = await this.servizi.memoria.leggi();
    } catch {
      salvate = [];
    }
    if (!this.attivo) return;
    const riprese = salvate.filter((salvata) => !this.lavori.has(salvata.chiave));
    if (riprese.length > 0) {
      for (const { chiave, file, ricevuta } of riprese) {
        // Con la ricevuta l'archivio ha già il file: si riparte dalla conferma.
        this.lavori.set(chiave, ricevuta ? { file: conTipoFoto(file), ricevuta } : { file: conTipoFoto(file) });
      }
      this.cambia([
        ...this.coda,
        ...riprese.map(({ chiave, file }) => nuovaFoto(chiave, file.name, file.size, { anteprima: this.servizi.anteprima(file), ripresa: true })),
      ]);
    }
    void this.lavora();
  }

  /**
   * La pagina del sopralluogo è aperta: il motore la rilegge quando ci sono foto nuove da
   * mostrare (subito, se sono arrivate mentre era chiusa). Restituisce come scollegarla: la
   * pagina si chiude, il motore va avanti.
   */
  collega(aggiorna: () => void): () => void {
    this.aggiornaPagina = aggiorna;
    this.forseAggiornaPagina();
    return () => {
      if (this.aggiornaPagina === aggiorna) this.aggiornaPagina = null;
    };
  }

  /** Il motore smette (la scheda si chiude, le prove): niente più tentativi né anteprime; la foto in viaggio finisce il suo giro. */
  ferma(): void {
    this.attivo = false;
    this.aggiornaPagina = null;
    this.annullaAttesa?.();
    this.annullaAttesa = null;
    for (const foto of this.coda) if (foto.anteprima) this.servizi.liberaAnteprima(foto.anteprima);
    this.coda = this.coda.map((foto) => (foto.anteprima ? { ...foto, anteprima: null } : foto));
  }

  /** Le foto scelte o scattate: in coda e nella memoria del telefono. I file che non sono foto e quelli oltre il massimo restano fuori. */
  aggiungi(file: readonly File[]): EsitoAggiunta {
    const foto = file.filter(eFoto);
    const prese = foto.slice(0, MASSIMO_FOTO_PER_VOLTA).map(conTipoFoto);
    const nuove = prese.map((scelta) => {
      const chiave = this.servizi.nuovaChiave();
      this.lavori.set(chiave, { file: scelta });
      this.servizi.memoria.salva(chiave, scelta).catch(() => {});
      return nuovaFoto(chiave, scelta.name, scelta.size, { anteprima: this.servizi.anteprima(scelta) });
    });
    if (nuove.length > 0) this.cambia([...this.coda, ...nuove]);
    void this.lavora();
    return { oltre: foto.length - prese.length, nonFoto: file.length - foto.length };
  }

  /** Riprova a mano una foto ferma per un rifiuto. */
  riprova(chiave: string): void {
    this.cambia(rimettiInCoda(this.coda, chiave));
    void this.lavora();
  }

  /** Riprova a mano tutte le foto ferme. */
  riprovaTutte(): void {
    this.cambia(rimettiTutteInCoda(this.coda));
    void this.lavora();
  }

  /** Toglie una foto non ancora partita (o ferma per un rifiuto): esce anche dalla memoria del telefono. */
  togli(chiave: string): void {
    const foto = this.coda.find((f) => f.chiave === chiave);
    if (!foto || STATI_IN_CORSO.includes(foto.stato)) return;
    if (foto.anteprima) this.servizi.liberaAnteprima(foto.anteprima);
    this.lavori.delete(chiave);
    this.servizi.memoria.togli(chiave).catch(() => {});
    this.cambia(togli(this.coda, chiave));
    this.forseAggiornaPagina();
  }

  /** Toglie tutte le foto ferme per un rifiuto (le foto rimaste tolte dalla scelta del sopralluogo). */
  togliFerme(): void {
    for (const foto of this.coda) if (foto.stato === "errore") this.togli(foto.chiave);
  }

  /** La rete è tornata, o la pagina è di nuovo in primo piano: chi aspettava riparte subito. */
  riprendi(): void {
    const coda = riprendiOra(this.coda);
    if (coda.some((foto, i) => foto !== this.coda[i])) this.cambia(coda);
    void this.lavora();
  }

  // ─── Il giro delle foto ────────────────────────────────────────────────────────────────────

  private async lavora(): Promise<void> {
    if (this.lavorando || !this.attivo) return;
    this.lavorando = true;
    try {
      while (this.attivo && this.servizi.inLinea()) {
        const foto = prossimaDaCaricare(this.coda, this.servizi.adesso());
        if (!foto) break;
        await this.carica(foto.chiave);
      }
    } finally {
      this.lavorando = false;
    }
    this.forseAggiornaPagina();
    this.programma();
  }

  /** Il prossimo tentativo, se qualcuna aspetta: senza rete si aspetta che torni (riprendi). */
  private programma(): void {
    this.annullaAttesa?.();
    this.annullaAttesa = null;
    if (!this.attivo || !this.servizi.inLinea()) return;
    const attesa = prossimaAttesa(this.coda, this.servizi.adesso());
    if (attesa === null) return;
    this.annullaAttesa = this.servizi.dopo(attesa, () => {
      this.annullaAttesa = null;
      void this.lavora();
    });
  }

  private async carica(chiave: string): Promise<void> {
    const lavoro = this.lavori.get(chiave);
    if (!lavoro) {
      this.cambia(togli(this.coda, chiave));
      return;
    }
    let passo: "invio" | "conferma" = "invio";
    try {
      if (!lavoro.ricevuta) {
        if (!lavoro.ridotta) {
          this.imposta(chiave, { stato: "riduzione", avanzamento: 0 });
          lavoro.ridotta = conTipoFoto(await this.servizi.riduci(lavoro.file));
        }
        const foto = lavoro.ridotta;
        this.imposta(chiave, { stato: "preparazione", avanzamento: 0 });
        const richiesta = new FormData();
        richiesta.set("sopralluogo", this.servizi.sopralluogoId);
        richiesta.set("nomeFile", foto.name || "foto.jpg");
        richiesta.set("dimensione", String(foto.size));
        richiesta.set("mime", tipoFoto(foto) || "application/octet-stream");
        const prenotazione = await this.conTempo(this.servizi.prepara(richiesta));
        if (!prenotazione.ok) {
          this.fermaFoto(chiave, prenotazione.messaggio);
          return;
        }
        this.imposta(chiave, { stato: "invio", avanzamento: 0, errore: null });
        let ultimo = -1;
        const stato = await this.servizi.invia(prenotazione.indirizzo, foto, (frazione) => {
          // Un aggiornamento ogni 2%: abbastanza per vedere che va, non troppi per il telefono.
          const passoInvio = Math.floor(Math.min(1, Math.max(0, frazione)) * 50);
          if (passoInvio === ultimo) return;
          ultimo = passoInvio;
          this.imposta(chiave, { avanzamento: passoInvio / 50 });
        });
        if (stato === 0 || stato === 408 || stato === 429 || stato >= 500) {
          this.daRiprovare(chiave);
          return;
        }
        if (stato < 200 || stato >= 300) {
          this.fermaFoto(chiave, `La foto non è arrivata all'archivio (errore ${stato}): riprova.`);
          return;
        }
        lavoro.ricevuta = prenotazione.ricevuta;
        // L'archivio ha il file: se adesso la pagina si chiude, alla riapertura si riparte dalla conferma.
        await this.servizi.memoria.segnaRicevuta(chiave, prenotazione.ricevuta).catch(() => {});
      }
      const ricevuta = lavoro.ricevuta;
      passo = "conferma";
      this.imposta(chiave, { stato: "conferma", avanzamento: 1, errore: null });
      const conferma = new FormData();
      conferma.set("ricevuta", ricevuta);
      const esito = await this.conTempo(this.servizi.conferma(conferma));
      if (!esito.ok) {
        // La ricevuta non vale più: al prossimo tentativo si rifà tutto il giro, con un link
        // nuovo. Da soli se non è un rifiuto (link scaduto, file non arrivato), a mano se lo è.
        lavoro.ricevuta = undefined;
        await this.servizi.memoria.segnaRicevuta(chiave, null).catch(() => {});
        if (esito.riparti) this.daRiprovare(chiave);
        else this.fermaFoto(chiave, esito.messaggio ?? "Foto non salvata: riprova.");
        return;
      }
      await this.servizi.memoria.togli(chiave).catch(() => {});
      this.lavori.delete(chiave);
      this.imposta(chiave, { stato: "caricata", avanzamento: 1, errore: null, tentativi: 0 });
      this.caricateNonMostrate += 1;
    } catch {
      // Rete assente, risposta persa o tempo scaduto: si riprova da soli, dal passo raggiunto.
      this.daRiprovare(chiave, passo === "conferma" ? ATTESA_DOPO_CONFERMA : 0);
    }
  }

  private async conTempo<T>(promessa: Promise<T>): Promise<T> {
    const orologio: { annulla?: () => void } = {};
    const scadenza = new Promise<never>((_, rifiuta) => {
      orologio.annulla = this.servizi.dopo(TEMPO_MASSIMO, () => rifiuta(new TempoScaduto()));
    });
    try {
      return await Promise.race([promessa, scadenza]);
    } finally {
      orologio.annulla?.();
    }
  }

  /**
   * A coda finita la galleria si rilegge, una volta per giro; le foto caricate escono
   * dall'elenco poco dopo, quando la galleria le mostra. Senza pagina aperta escono subito
   * (nessuno le guarda) e la galleria si rilegge al ritorno (collega).
   */
  private forseAggiornaPagina(): void {
    if (this.caricateNonMostrate === 0 || conteggi(this.coda).daCaricare > 0) return;
    const mostrate = new Set(this.coda.filter((foto) => foto.stato === "caricata").map((foto) => foto.chiave));
    if (!this.aggiornaPagina) {
      this.togliCaricate(mostrate);
      return;
    }
    this.caricateNonMostrate = 0;
    this.aggiornaPagina();
    this.servizi.dopo(PAUSA_CARICATA, () => this.togliCaricate(mostrate));
  }

  private togliCaricate(chiavi: ReadonlySet<string>): void {
    const via = this.coda.filter((foto) => chiavi.has(foto.chiave) && foto.stato === "caricata");
    if (via.length === 0) return;
    for (const foto of via) if (foto.anteprima) this.servizi.liberaAnteprima(foto.anteprima);
    this.cambia(this.coda.filter((foto) => !via.includes(foto)));
  }

  /** Un rifiuto vero: la foto si ferma (resta nel telefono) finché non la si riprova o toglie. */
  private fermaFoto(chiave: string, messaggio: string): void {
    this.imposta(chiave, { stato: "errore", avanzamento: 0, errore: messaggio });
  }

  private daRiprovare(chiave: string, minimo = 0): void {
    const adesso = this.servizi.adesso();
    const inLinea = this.servizi.inLinea();
    this.cambia(this.coda.map((foto) => (foto.chiave === chiave ? dopoErroreDiRete(foto, adesso, inLinea, minimo) : foto)));
  }

  private imposta(chiave: string, modifiche: Partial<Omit<FotoInCoda, "chiave">>): void {
    this.cambia(aggiorna(this.coda, chiave, modifiche));
  }

  private cambia(coda: FotoInCoda[]): void {
    this.coda = coda;
    for (const ascoltatore of this.ascoltatori) ascoltatore();
  }
}
