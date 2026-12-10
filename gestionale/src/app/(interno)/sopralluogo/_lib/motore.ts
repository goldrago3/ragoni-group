// Il motore che carica le foto del sopralluogo. Una foto alla volta, ognuna fino in fondo:
// 1) si riduce nel telefono (lato lungo 2400 px, JPEG, senza i dati di posizione dello scatto);
// 2) il server controlla permessi e dati e dà un link firmato verso l'archivio;
// 3) il browser manda il file al link, e mostra l'avanzamento;
// 4) il server la conferma: solo adesso è un documento del sopralluogo.
// Le foto scelte restano nella memoria del telefono (IndexedDB) finché non sono confermate:
// se la pagina si chiude o si ricarica, ripartono da sole. Con la connessione lenta o assente
// si riprova da soli, con attese sempre più lunghe; un rifiuto vero (foto non valida, permesso)
// si ferma e aspetta chi decide se riprovare o togliere la foto.
//
// Il browser e il server arrivano da fuori (ServiziFoto): così il motore si prova in
// motore.test.ts senza browser, con servizi finti. React lo legge con useSyncExternalStore.
import { MASSIMO_FOTO_PER_VOLTA, type EsitoConferma, type PrenotazioneFoto } from "../tipi";
import { STATI_IN_CORSO, aggiorna, conteggi, dopoErroreDiRete, nuovaFoto, prossimaAttesa, prossimaDaCaricare, rimettiInCoda, riprendiOra, togli, type FotoInCoda } from "./coda";

/** Le foto scelte, conservate nel telefono finché non sono confermate. */
export interface MemoriaFoto {
  salva(chiave: string, file: File): Promise<void>;
  leggi(): Promise<{ chiave: string; file: File }[]>;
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
  /** Le foto nuove sono arrivate: rilegge la pagina (galleria e contatori). */
  aggiornaPagina(): void;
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

/** Dopo quante foto caricate si aggiorna la galleria anche se la coda non è finita. */
const AGGIORNA_OGNI = 5;
/** Quanto resta in elenco una foto caricata, con il segno di fatto. */
const PAUSA_CARICATA = 4_000;
/** Oltre questo tempo una chiamata al server si considera persa e si riprova. */
const TEMPO_MASSIMO = 90_000;

const ESTENSIONI_FOTO = /\.(jpe?g|png|heic|webp)$/i;

/** Una foto (o qualcosa che il browser non sa dire, con il nome di una foto). */
export function eFoto(file: File): boolean {
  return file.type ? file.type.startsWith("image/") : ESTENSIONI_FOTO.test(file.name);
}

class TempoScaduto extends Error {}

export class MotoreFoto {
  private coda: FotoInCoda[] = [];
  private readonly lavori = new Map<string, Lavoro>();
  private readonly ascoltatori = new Set<() => void>();
  private lavorando = false;
  private attivo = false;
  private annullaAttesa: (() => void) | null = null;
  private caricateNonMostrate = 0;

  constructor(private readonly servizi: ServiziFoto) {}

  /** La coda di adesso: lo stesso oggetto finché non cambia (per useSyncExternalStore). */
  readonly istantanea = (): readonly FotoInCoda[] => this.coda;

  readonly iscrivi = (ascoltatore: () => void): (() => void) => {
    this.ascoltatori.add(ascoltatore);
    return () => {
      this.ascoltatori.delete(ascoltatore);
    };
  };

  /** All'apertura della pagina: rifà le anteprime, riprende le foto rimaste nel telefono e parte. */
  async avvia(): Promise<void> {
    this.attivo = true;
    this.cambia(
      this.coda.map((foto) => {
        const lavoro = this.lavori.get(foto.chiave);
        return foto.anteprima || !lavoro || foto.stato === "caricata" ? foto : { ...foto, anteprima: this.servizi.anteprima(lavoro.file) };
      }),
    );
    let salvate: { chiave: string; file: File }[] = [];
    try {
      salvate = await this.servizi.memoria.leggi();
    } catch {
      salvate = [];
    }
    if (!this.attivo) return;
    const riprese = salvate.filter((salvata) => !this.lavori.has(salvata.chiave));
    if (riprese.length > 0) {
      for (const { chiave, file } of riprese) this.lavori.set(chiave, { file });
      this.cambia([
        ...this.coda,
        ...riprese.map(({ chiave, file }) => nuovaFoto(chiave, file.name, file.size, { anteprima: this.servizi.anteprima(file), ripresa: true })),
      ]);
    }
    void this.lavora();
  }

  /** Alla chiusura della pagina: niente più tentativi né anteprime (la foto in viaggio finisce il suo giro). */
  ferma(): void {
    this.attivo = false;
    this.annullaAttesa?.();
    this.annullaAttesa = null;
    for (const foto of this.coda) if (foto.anteprima) this.servizi.liberaAnteprima(foto.anteprima);
    this.coda = this.coda.map((foto) => (foto.anteprima ? { ...foto, anteprima: null } : foto));
  }

  /** Le foto scelte o scattate: in coda e nella memoria del telefono. Restituisce quante non sono entrate. */
  aggiungi(file: readonly File[]): number {
    const prese = file.slice(0, MASSIMO_FOTO_PER_VOLTA);
    const nuove = prese.map((scelto) => {
      const chiave = this.servizi.nuovaChiave();
      this.lavori.set(chiave, { file: scelto });
      const foto = nuovaFoto(chiave, scelto.name, scelto.size, { anteprima: eFoto(scelto) ? this.servizi.anteprima(scelto) : null });
      if (!eFoto(scelto)) return { ...foto, stato: "errore" as const, errore: "Non è una foto: toglila." };
      this.servizi.memoria.salva(chiave, scelto).catch(() => {});
      return foto;
    });
    if (nuove.length > 0) this.cambia([...this.coda, ...nuove]);
    void this.lavora();
    return file.length - prese.length;
  }

  /** Riprova a mano una foto ferma per errore. */
  riprova(chiave: string): void {
    this.cambia(rimettiInCoda(this.coda, chiave));
    void this.lavora();
  }

  /** Toglie una foto non ancora partita (o ferma per errore): esce anche dalla memoria del telefono. */
  togli(chiave: string): void {
    const foto = this.coda.find((f) => f.chiave === chiave);
    if (!foto || STATI_IN_CORSO.includes(foto.stato)) return;
    if (foto.anteprima) this.servizi.liberaAnteprima(foto.anteprima);
    this.lavori.delete(chiave);
    this.servizi.memoria.togli(chiave).catch(() => {});
    this.cambia(togli(this.coda, chiave));
  }

  /** La rete è tornata: chi aspettava riparte subito. */
  riprendi(): void {
    this.cambia(riprendiOra(this.coda));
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
        this.forseAggiornaPagina();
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
    try {
      if (!lavoro.ricevuta) {
        if (!lavoro.ridotta) {
          this.imposta(chiave, { stato: "riduzione", avanzamento: 0 });
          lavoro.ridotta = await this.servizi.riduci(lavoro.file);
        }
        const foto = lavoro.ridotta;
        this.imposta(chiave, { stato: "preparazione", avanzamento: 0 });
        const richiesta = new FormData();
        richiesta.set("sopralluogo", this.servizi.sopralluogoId);
        richiesta.set("nomeFile", foto.name || "foto.jpg");
        richiesta.set("dimensione", String(foto.size));
        richiesta.set("mime", foto.type || "application/octet-stream");
        const prenotazione = await this.conTempo(this.servizi.prepara(richiesta));
        if (!prenotazione.ok) {
          this.fermaFoto(chiave, prenotazione.messaggio);
          return;
        }
        this.imposta(chiave, { stato: "invio", avanzamento: 0, errore: null });
        let ultimo = -1;
        const stato = await this.servizi.invia(prenotazione.indirizzo, foto, (frazione) => {
          // Un aggiornamento ogni 2%: abbastanza per vedere che va, non troppi per il telefono.
          const passo = Math.floor(Math.min(1, Math.max(0, frazione)) * 50);
          if (passo === ultimo) return;
          ultimo = passo;
          this.imposta(chiave, { avanzamento: passo / 50 });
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
      }
      this.imposta(chiave, { stato: "conferma", avanzamento: 1, errore: null });
      const conferma = new FormData();
      conferma.set("ricevuta", lavoro.ricevuta);
      const esito = await this.conTempo(this.servizi.conferma(conferma));
      if (!esito.ok) {
        // La ricevuta non vale più: al prossimo tentativo si rifà tutto il giro, con un link
        // nuovo. Da soli se non è un rifiuto (link scaduto, file non arrivato), a mano se lo è.
        lavoro.ricevuta = undefined;
        if (esito.riparti) this.daRiprovare(chiave);
        else this.fermaFoto(chiave, esito.messaggio ?? "Foto non salvata: riprova.");
        return;
      }
      await this.servizi.memoria.togli(chiave).catch(() => {});
      this.lavori.delete(chiave);
      this.imposta(chiave, { stato: "caricata", avanzamento: 1, errore: null, tentativi: 0 });
      this.caricateNonMostrate += 1;
      this.servizi.dopo(PAUSA_CARICATA, () => this.togliCaricata(chiave));
    } catch {
      // Rete assente, risposta persa o tempo scaduto: si riprova da soli, dal passo raggiunto.
      this.daRiprovare(chiave);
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

  private forseAggiornaPagina(): void {
    if (this.caricateNonMostrate === 0) return;
    if (conteggi(this.coda).daCaricare > 0 && this.caricateNonMostrate < AGGIORNA_OGNI) return;
    this.caricateNonMostrate = 0;
    this.servizi.aggiornaPagina();
  }

  private togliCaricata(chiave: string): void {
    const foto = this.coda.find((f) => f.chiave === chiave);
    if (!foto || foto.stato !== "caricata") return;
    if (foto.anteprima) this.servizi.liberaAnteprima(foto.anteprima);
    this.cambia(togli(this.coda, chiave));
  }

  /** Un rifiuto vero: la foto si ferma (resta nel telefono) finché non la si riprova o toglie. */
  private fermaFoto(chiave: string, messaggio: string): void {
    this.imposta(chiave, { stato: "errore", avanzamento: 0, errore: messaggio });
  }

  private daRiprovare(chiave: string): void {
    const adesso = this.servizi.adesso();
    const inLinea = this.servizi.inLinea();
    this.cambia(this.coda.map((foto) => (foto.chiave === chiave ? dopoErroreDiRete(foto, adesso, inLinea) : foto)));
  }

  private imposta(chiave: string, modifiche: Partial<Omit<FotoInCoda, "chiave">>): void {
    this.cambia(aggiorna(this.coda, chiave, modifiche));
  }

  private cambia(coda: FotoInCoda[]): void {
    this.coda = coda;
    for (const ascoltatore of this.ascoltatori) ascoltatore();
  }
}
