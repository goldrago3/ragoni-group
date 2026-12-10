// Il lavoro del sopralluogo che aspetta sul telefono, letto da chi deve saperlo senza dipendere
// dalle pagine del sopralluogo: il guscio prima di «Esci» e la pagina del sopralluogo stessa.
//
// Sul telefono stanno due cose, ciascuna legata a chi l'ha fatta (un altro interno sullo stesso
// telefono non le vede):
// - le foto non ancora caricate (IndexedDB «ragoni-sopralluogo», negozio «foto»): escono appena
//   confermate e comunque dopo due settimane (SCADENZA_FOTO);
// - le bozze del taccuino (localStorage, «ragoni:sopralluogo:<persona>:<sopralluogo>»), solo i
//   campi non ancora salvati: escono appena tutto è salvato e comunque dopo una settimana.
// Alla scadenza della sessione restano (src/proxy.ts non manda «storage» in Clear-Site-Data):
// chi ha lavorato a lungo senza rete le ritrova dopo essere rientrato. L'uscita volontaria
// (/esci) invece le cancella, e per questo prima la pagina le conta e avvisa (ModuloUscita).
//
// Qui sta anche l'elenco delle foto che il motore del sopralluogo carica in sottofondo, per
// l'indicatore del guscio mentre si è su un'altra pagina. Tutto gira solo nel browser; ogni
// lettura, se il browser non ce la fa, si arrende senza rompere niente.
import { eCampoTaccuino, type CampoTaccuino } from "./campi-taccuino";

export const DATABASE_FOTO = "ragoni-sopralluogo";
export const NEGOZIO_FOTO = "foto";
/** Una foto mai confermata dopo due settimane non serve più: si toglie, di chiunque sia. */
export const SCADENZA_FOTO = 14 * 24 * 60 * 60 * 1000;
/** Una bozza del taccuino dopo una settimana non vale più. */
export const DURATA_BOZZA = 7 * 24 * 60 * 60 * 1000;
export const PREFISSO_BOZZA = "ragoni:sopralluogo:";

export function chiaveBozza(utenteId: string, sopralluogoId: string): string {
  return `${PREFISSO_BOZZA}${utenteId}:${sopralluogoId}`;
}

/** Il sopralluogo di una bozza di questa persona; null se la chiave è di un altro o non è una bozza. */
export function sopralluogoDellaBozza(chiave: string, utenteId: string): string | null {
  const inizio = chiaveBozza(utenteId, "");
  if (!chiave.startsWith(inizio)) return null;
  const sopralluogoId = chiave.slice(inizio.length);
  return sopralluogoId && !sopralluogoId.includes(":") ? sopralluogoId : null;
}

/** La busta di una bozza: la forma generale, senza guardare dentro i valori. */
export interface BustaBozza {
  /** Solo i campi che il taccuino conosce (src/lib/campi-taccuino.ts), senza doppioni. */
  campi: CampoTaccuino[];
  valori: object;
  scrittaIl: number;
}

/**
 * La bozza scritta nel telefono, se è ancora buona: JSON intero, scritta nell'ultima settimana
 * (e non dal futuro), con almeno un campo che il taccuino conosce. Il taccuino poi controlla i
 * valori uno per uno (leggiBozza); qui basta per contarla. Gli stessi campi per tutti e due: una
 * bozza con sole voci sconosciute non si recupera, e quindi non si conta all'uscita.
 */
export function bustaBozza(scritta: string | null, adesso: number): BustaBozza | null {
  if (!scritta) return null;
  let dati: unknown;
  try {
    dati = JSON.parse(scritta);
  } catch {
    return null;
  }
  if (!dati || typeof dati !== "object") return null;
  const { campi, valori, scrittaIl } = dati as Record<string, unknown>;
  if (typeof scrittaIl !== "number" || adesso - scrittaIl > DURATA_BOZZA || scrittaIl - adesso > 60_000) return null;
  if (!Array.isArray(campi) || !valori || typeof valori !== "object") return null;
  const validi = [...new Set(campi.filter((campo): campo is CampoTaccuino => typeof campo === "string" && eCampoTaccuino(campo)))];
  return validi.length > 0 ? { campi: validi, valori, scrittaIl } : null;
}

/** I sopralluoghi con una bozza buona di questa persona, tra le voci della memoria (chiave, testo). */
export function bozzeDellaPersona(voci: Iterable<readonly [string, string | null]>, utenteId: string, adesso: number): string[] {
  const sopralluoghi: string[] = [];
  for (const [chiave, scritta] of voci) {
    const sopralluogoId = sopralluogoDellaBozza(chiave, utenteId);
    if (sopralluogoId && bustaBozza(scritta, adesso)) sopralluoghi.push(sopralluogoId);
  }
  return sopralluoghi;
}

/** Le bozze del taccuino che questa persona ha nel telefono (i sopralluoghi); vuoto se la memoria non c'è. */
export function bozzeSulTelefono(utenteId: string, adesso = Date.now()): string[] {
  try {
    const voci: [string, string | null][] = [];
    for (let i = 0; i < localStorage.length; i++) {
      const chiave = localStorage.key(i);
      if (chiave?.startsWith(PREFISSO_BOZZA)) voci.push([chiave, localStorage.getItem(chiave)]);
    }
    return bozzeDellaPersona(voci, utenteId, adesso);
  } catch {
    return [];
  }
}

// ─── Le foto ─────────────────────────────────────────────────────────────────────────────────

/** Una foto conservata nel telefono, come la scrive il motore del sopralluogo. */
export interface FotoRegistrata {
  chiave: string;
  /** Chi l'ha scattata: solo lui la rivede e la carica. */
  utenteId: string;
  sopralluogoId: string;
  /** Il codice dell'immobile (ML-031), per dire di quale sopralluogo sono le foto rimaste. */
  etichetta: string;
  file: Blob;
  nome: string;
  tipo: string;
  /** La ricevuta dell'invio all'archivio: c'è se manca solo la conferma. */
  ricevuta: string | null;
  creata: number;
}

/** Le foto rimaste nel telefono di una persona, sopralluogo per sopralluogo. */
export interface FotoRimaste {
  sopralluogoId: string;
  /** Il codice dell'immobile; vuoto se non si sa. */
  etichetta: string;
  quante: number;
}

/** Ancora valida: scritta nelle ultime due settimane. Quelle senza data non valgono: non si sa di quando sono. */
export function fotoInVigore(foto: Pick<FotoRegistrata, "creata">, adesso: number): boolean {
  return foto.creata >= adesso - SCADENZA_FOTO;
}

/** Le foto di questa persona contate per sopralluogo, nell'ordine in cui compaiono. */
export function raggruppaFoto(foto: readonly Pick<FotoRegistrata, "utenteId" | "sopralluogoId" | "etichetta">[], utenteId: string): FotoRimaste[] {
  const gruppi = new Map<string, FotoRimaste>();
  for (const una of foto) {
    if (una.utenteId !== utenteId) continue;
    const gruppo = gruppi.get(una.sopralluogoId) ?? { sopralluogoId: una.sopralluogoId, etichetta: una.etichetta || "", quante: 0 };
    gruppo.quante += 1;
    gruppi.set(una.sopralluogoId, gruppo);
  }
  return [...gruppi.values()];
}

let apertura: Promise<IDBDatabase> | null = null;

/**
 * La memoria delle foto, aperta una volta per scheda. null solo se il browser non ha IndexedDB
 * (browser vecchi): lì nessuna foto è mai rimasta. Un'apertura che non riesce (errore, bloccata da
 * un'altra scheda, eccezione) invece rifiuta, perché le foto potrebbero esserci: all'uscita si
 * avvisa lo stesso (fotoIncerte) e il motore va avanti senza memoria. L'apertura fallita non resta:
 * la volta dopo si riprova da capo.
 */
export function apriMemoriaFoto(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === "undefined") return Promise.resolve(null);
  apertura ??= new Promise<IDBDatabase>((risolvi, rifiuta) => {
    let rifiutata = false;
    const richiesta = indexedDB.open(DATABASE_FOTO, 1);
    richiesta.onupgradeneeded = () => {
      const database = richiesta.result;
      if (!database.objectStoreNames.contains(NEGOZIO_FOTO)) database.createObjectStore(NEGOZIO_FOTO, { keyPath: "chiave" });
    };
    richiesta.onsuccess = () => {
      // Arrivata dopo «bloccata», quando l'apertura è già stata data per persa: non serve più.
      if (rifiutata) richiesta.result.close();
      else risolvi(richiesta.result);
    };
    richiesta.onerror = () => {
      rifiutata = true;
      rifiuta(richiesta.error ?? new Error("Memoria delle foto non disponibile."));
    };
    richiesta.onblocked = () => {
      rifiutata = true;
      rifiuta(new Error("Memoria delle foto bloccata da un'altra scheda."));
    };
  }).catch((errore: unknown) => {
    apertura = null;
    throw errore;
  });
  return apertura;
}

export function transazioneFinita(transazione: IDBTransaction): Promise<void> {
  return new Promise((risolvi, rifiuta) => {
    transazione.oncomplete = () => risolvi();
    transazione.onerror = () => rifiuta(transazione.error);
    transazione.onabort = () => rifiuta(transazione.error);
  });
}

/** Le foto conservate ancora valide, dopo aver tolto quelle scadute (di chiunque: oltre la scadenza non servono a nessuno). */
export async function fotoValide(database: IDBDatabase): Promise<FotoRegistrata[]> {
  const lettura = database.transaction(NEGOZIO_FOTO, "readonly");
  const tutte = await new Promise<FotoRegistrata[]>((risolvi, rifiuta) => {
    const richiesta = lettura.objectStore(NEGOZIO_FOTO).getAll();
    richiesta.onsuccess = () => risolvi(richiesta.result as FotoRegistrata[]);
    richiesta.onerror = () => rifiuta(richiesta.error);
  });
  const adesso = Date.now();
  const vecchie = tutte.filter((foto) => !fotoInVigore(foto, adesso));
  if (vecchie.length > 0) {
    const pulizia = database.transaction(NEGOZIO_FOTO, "readwrite");
    for (const foto of vecchie) pulizia.objectStore(NEGOZIO_FOTO).delete(foto.chiave);
    await transazioneFinita(pulizia).catch(() => {});
  }
  return tutte.filter((foto) => fotoInVigore(foto, adesso));
}

/** Le foto di questa persona nel telefono; null se la memoria c'è ma non si è riusciti a leggerla. */
async function leggiFoto(utenteId: string): Promise<FotoRimaste[] | null> {
  try {
    const database = await apriMemoriaFoto();
    if (!database) return [];
    return raggruppaFoto(await fotoValide(database), utenteId);
  } catch {
    return null;
  }
}

/**
 * Le foto non ancora caricate che questa persona ha nel telefono, per mostrarle nella scelta del
 * sopralluogo. Vuoto se non ce ne sono, se il browser non ha memoria o se non si è riusciti a
 * leggerla (all'uscita invece quel caso si dice: lavoroSulTelefono, fotoIncerte).
 */
export async function fotoSulTelefono(utenteId: string): Promise<FotoRimaste[]> {
  return (await leggiFoto(utenteId)) ?? [];
}

// ─── Il lavoro in sospeso, per l'uscita ──────────────────────────────────────────────────────

export interface SopralluogoInSospeso {
  sopralluogoId: string;
  /** Il codice dell'immobile, se lo dicono le foto; le bozze non lo hanno. */
  etichetta: string;
  foto: number;
  bozza: boolean;
}

export interface LavoroSulTelefono {
  foto: number;
  bozze: number;
  sopralluoghi: SopralluogoInSospeso[];
  /** Le foto non si sono potute contare (memoria che non risponde): meglio avvisare lo stesso. */
  fotoIncerte: boolean;
}

/** Foto e bozze messe insieme per sopralluogo: prima quelli con le foto, poi quelli con la sola bozza. */
export function riepilogaLavoro(foto: readonly FotoRimaste[], bozze: readonly string[], fotoIncerte = false): LavoroSulTelefono {
  const sopralluoghi = new Map<string, SopralluogoInSospeso>();
  for (const gruppo of foto) {
    if (gruppo.quante <= 0) continue;
    sopralluoghi.set(gruppo.sopralluogoId, { sopralluogoId: gruppo.sopralluogoId, etichetta: gruppo.etichetta, foto: gruppo.quante, bozza: false });
  }
  const conBozza = new Set(bozze);
  for (const sopralluogoId of conBozza) {
    const voce = sopralluoghi.get(sopralluogoId) ?? { sopralluogoId, etichetta: "", foto: 0, bozza: false };
    sopralluoghi.set(sopralluogoId, { ...voce, bozza: true });
  }
  const elenco = [...sopralluoghi.values()];
  return { foto: elenco.reduce((somma, s) => somma + s.foto, 0), bozze: conBozza.size, sopralluoghi: elenco, fotoIncerte };
}

/** C'è qualcosa che uscendo si perderebbe (o non si è potuto controllare). */
export function daAvvisare(lavoro: LavoroSulTelefono): boolean {
  return lavoro.foto > 0 || lavoro.bozze > 0 || lavoro.fotoIncerte;
}

/**
 * Il lavoro in sospeso di questa persona su questo telefono. Le foto si aspettano al massimo
 * `attesa` millisecondi: una memoria che non risponde non deve bloccare l'uscita, ma vale come
 * «non si sa» (fotoIncerte) e la pagina avvisa lo stesso.
 */
export async function lavoroSulTelefono(utenteId: string, attesa = 3000): Promise<LavoroSulTelefono> {
  const bozze = bozzeSulTelefono(utenteId);
  let orologio: ReturnType<typeof setTimeout> | undefined;
  const scaduta = new Promise<"scaduta">((risolvi) => {
    orologio = setTimeout(() => risolvi("scaduta"), attesa);
  });
  const foto = await Promise.race([leggiFoto(utenteId), scaduta]);
  clearTimeout(orologio);
  return foto === "scaduta" || foto === null ? riepilogaLavoro([], bozze, true) : riepilogaLavoro(foto, bozze);
}

/**
 * Che cosa dire prima di «Esci»: il lavoro da mostrare nel dialogo, o null se si può uscire subito.
 * Non rifiuta mai: se il conteggio si rompe vale come «non si sa» e si avvisa (meglio un dialogo in
 * più che le foto perse), così «Esci» non resta mai fermo a metà. `conta` si cambia nelle prove.
 */
export async function lavoroDaAvvisare(
  utenteId: string,
  conta: (utenteId: string) => Promise<LavoroSulTelefono> = lavoroSulTelefono,
): Promise<LavoroSulTelefono | null> {
  let lavoro: LavoroSulTelefono;
  try {
    lavoro = await conta(utenteId);
  } catch {
    lavoro = riepilogaLavoro([], [], true);
  }
  return daAvvisare(lavoro) ? lavoro : null;
}

/**
 * Detto sempre nel dialogo di uscita, senza guardare il lavoro degli altri: Clear-Site-Data
 * «storage» butta la memoria del sito per intero, quindi su un telefono usato da più persone
 * uscendo si cancella anche quello che le altre non hanno ancora inviato.
 */
export const AVVISO_TELEFONO_CONDIVISO =
  "Se questo telefono lo usano anche altre persone, uscendo si cancellano anche le loro foto e bozze non inviate.";

function quante(numero: number, una: string, tante: string): string {
  return numero === 1 ? `1 ${una}` : `${numero} ${tante}`;
}

/** Il titolo del dialogo di uscita. */
export function titoloUscita(lavoro: LavoroSulTelefono): string {
  const foto = lavoro.foto === 1 ? "la foto" : "le foto";
  const bozze = lavoro.bozze === 1 ? "la bozza" : "le bozze";
  if (lavoro.foto > 0 && lavoro.bozze > 0) return `Uscire senza caricare ${foto} e salvare ${bozze}?`;
  if (lavoro.foto > 0) return `Uscire senza caricare ${foto}?`;
  if (lavoro.bozze > 0) return `Uscire senza salvare ${bozze}?`;
  return "Uscire lo stesso?";
}

/** La riga sotto il titolo: quante cose, e che uscendo si cancellano. */
export function fraseUscita(lavoro: LavoroSulTelefono): string {
  const parti = [
    lavoro.foto > 0 ? quante(lavoro.foto, "foto non ancora caricata", "foto non ancora caricate") : null,
    lavoro.bozze > 0 ? quante(lavoro.bozze, "bozza del taccuino non salvata", "bozze del taccuino non salvate") : null,
  ].filter((parte): parte is string => parte !== null);
  const incerte = "Non è stato possibile controllare le foto rimaste sul telefono: se ce ne sono di non caricate, uscendo si cancellano.";
  if (parti.length === 0) return lavoro.fotoIncerte ? incerte : "";
  const una = lavoro.foto + lavoro.bozze === 1;
  const frase = `Su questo telefono ${una ? "c'è" : "ci sono"} ${parti.join(" e ")}: uscendo ${una ? "si cancella e non si recupera" : "si cancellano e non si recuperano"}.`;
  return lavoro.fotoIncerte ? `${frase} ${incerte}` : frase;
}

/** Che cosa fare per non perdere niente; vuoto se non si sa di quale sopralluogo (foto non contate). */
export function consiglioUscita(lavoro: LavoroSulTelefono): string {
  if (lavoro.sopralluoghi.length === 0) return "";
  const pronome = lavoro.foto + lavoro.bozze === 1 ? "perderla" : "perderle";
  const dove = lavoro.sopralluoghi.length === 1 ? "il sopralluogo" : "ogni sopralluogo";
  return `Per non ${pronome} apri ${dove} con la rete e aspetta che sia tutto caricato e salvato, poi esci.`;
}

/** Una riga dell'elenco: di quale sopralluogo e che cosa aspetta. */
export function descriviSopralluogo(sopralluogo: SopralluogoInSospeso): { titolo: string; dettaglio: string } {
  const dettaglio = [sopralluogo.foto > 0 ? `${sopralluogo.foto} foto` : null, sopralluogo.bozza ? "bozza del taccuino" : null]
    .filter((parte): parte is string => parte !== null)
    .join(" e ");
  return { titolo: sopralluogo.etichetta ? `Sopralluogo ${sopralluogo.etichetta}` : "Sopralluogo", dettaglio };
}

// ─── Le foto in caricamento, per il guscio ───────────────────────────────────────────────────

/** Quante foto il motore di un sopralluogo ha ancora da caricare, e per chi. */
export interface Caricamento {
  utenteId: string;
  sopralluogoId: string;
  quante: number;
}

const NESSUN_CARICAMENTO: readonly Caricamento[] = [];
let caricamenti: readonly Caricamento[] = NESSUN_CARICAMENTO;
const ascoltatori = new Set<() => void>();

/** Il registro dei motori annuncia i caricamenti a ogni cambio; chi ascolta sente solo i cambi veri. */
export function annunciaCaricamenti(nuovi: readonly Caricamento[]): void {
  const uguali =
    nuovi.length === caricamenti.length &&
    nuovi.every((c, i) => {
      const prima = caricamenti[i];
      return prima !== undefined && c.utenteId === prima.utenteId && c.sopralluogoId === prima.sopralluogoId && c.quante === prima.quante;
    });
  if (uguali) return;
  caricamenti = nuovi.length === 0 ? NESSUN_CARICAMENTO : nuovi;
  for (const ascoltatore of ascoltatori) ascoltatore();
}

export function caricamentiInCorso(): readonly Caricamento[] {
  return caricamenti;
}

/** Sul server (e alla prima idratazione) nessun caricamento: i motori vivono solo nel browser. */
export function caricamentiSulServer(): readonly Caricamento[] {
  return NESSUN_CARICAMENTO;
}

export function iscriviCaricamenti(ascoltatore: () => void): () => void {
  ascoltatori.add(ascoltatore);
  return () => {
    ascoltatori.delete(ascoltatore);
  };
}

/**
 * Che cosa dice l'indicatore del guscio: le foto ancora da caricare di chi guarda, fuori dalla
 * pagina del loro sopralluogo (lì l'avanzamento c'è già). Il link porta al sopralluogo, o alla
 * scelta dei sopralluoghi se sono più d'uno; null se non c'è niente da dire.
 */
export function caricamentiDaMostrare(elenco: readonly Caricamento[], percorso: string, utenteId: string): { testo: string; href: string } | null {
  const altrove = elenco.filter(
    (c) => c.utenteId === utenteId && c.quante > 0 && percorso !== `/sopralluogo/${c.sopralluogoId}` && !percorso.startsWith(`/sopralluogo/${c.sopralluogoId}/`),
  );
  const totale = altrove.reduce((somma, c) => somma + c.quante, 0);
  if (totale === 0) return null;
  const sopralluoghi = [...new Set(altrove.map((c) => c.sopralluogoId))];
  return {
    testo: `${totale} foto in caricamento`,
    href: sopralluoghi.length === 1 ? `/sopralluogo/${sopralluoghi[0]}` : "/sopralluogo",
  };
}
