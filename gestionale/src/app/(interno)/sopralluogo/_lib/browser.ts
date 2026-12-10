// I pezzi del motore delle foto che vivono solo nel browser: la riduzione della foto, l'invio
// con l'avanzamento e la memoria del telefono (IndexedDB) dove le foto aspettano la conferma.
// Ogni pezzo, se il browser non ce la fa, si arrende senza rompere niente: la foto originale
// invece di quella ridotta, nessuna memoria invece di un errore.
//
// La memoria del telefono è un'eccezione voluta alla regola «niente dati nella memoria del
// browser»: una foto scattata in una cantina senza rete non si deve perdere se la pagina si
// chiude. Tiene il minimo e per poco: le foto non ancora confermate, ognuna legata a chi l'ha
// scattata (un altro interno sullo stesso telefono non le vede e non le carica a suo nome), con
// il codice dell'immobile per dire di quale sopralluogo sono e la ricevuta dell'invio; escono
// appena confermate e comunque dopo due settimane (SCADENZA_FOTO).
import type { FotoConservata, MemoriaFoto } from "./motore";

/** Il lato lungo delle foto ridotte: basta per i dettagli di un appartamento e si carica in fretta. */
const LATO = 2400;

/** La foto ridotta e ricodificata in JPEG (senza i dati dello scatto, posizione compresa); l'originale se il browser non la legge. */
export async function riduci(file: File): Promise<File> {
  if (!file.type.startsWith("image/") || file.type === "image/gif") return file;
  try {
    const immagine = await createImageBitmap(file);
    const scala = Math.min(1, LATO / Math.max(immagine.width, immagine.height));
    const tela = document.createElement("canvas");
    tela.width = Math.max(1, Math.round(immagine.width * scala));
    tela.height = Math.max(1, Math.round(immagine.height * scala));
    const contesto = tela.getContext("2d");
    if (!contesto) return file;
    contesto.drawImage(immagine, 0, 0, tela.width, tela.height);
    immagine.close();
    const ridotta = await new Promise<Blob | null>((risolvi) => tela.toBlob(risolvi, "image/jpeg", 0.85));
    if (!ridotta) return file;
    const nome = `${file.name.replace(/\.[^.]*$/, "") || "foto"}.jpg`;
    return new File([ridotta], nome, { type: "image/jpeg", lastModified: file.lastModified });
  } catch {
    return file;
  }
}

/** Manda il file al link firmato con un PUT e segue l'avanzamento; risponde con lo stato HTTP (0 = rete). */
export function inviaConAvanzamento(indirizzo: string, file: File, progresso: (frazione: number) => void): Promise<number> {
  return new Promise((risolvi) => {
    const richiesta = new XMLHttpRequest();
    richiesta.open("PUT", indirizzo);
    richiesta.setRequestHeader("content-type", file.type || "application/octet-stream");
    // Tre minuti per una foto ridotta bastano anche con una sola tacca: oltre, si riprova.
    richiesta.timeout = 180_000;
    richiesta.upload.onprogress = (evento) => {
      if (evento.lengthComputable && evento.total > 0) progresso(evento.loaded / evento.total);
    };
    richiesta.onload = () => risolvi(richiesta.status);
    richiesta.onerror = () => risolvi(0);
    richiesta.ontimeout = () => risolvi(0);
    richiesta.onabort = () => risolvi(0);
    richiesta.send(file);
  });
}

// ─── Memoria del telefono ────────────────────────────────────────────────────────────────────

const DATABASE = "ragoni-sopralluogo";
const NEGOZIO = "foto";
/** Una foto mai confermata dopo due settimane non serve più: si toglie, di chiunque sia. */
export const SCADENZA_FOTO = 14 * 24 * 60 * 60 * 1000;

interface Registrata {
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

let apertura: Promise<IDBDatabase | null> | null = null;

function apri(): Promise<IDBDatabase | null> {
  apertura ??= new Promise((risolvi) => {
    try {
      if (typeof indexedDB === "undefined") {
        risolvi(null);
        return;
      }
      const richiesta = indexedDB.open(DATABASE, 1);
      richiesta.onupgradeneeded = () => {
        const database = richiesta.result;
        if (!database.objectStoreNames.contains(NEGOZIO)) database.createObjectStore(NEGOZIO, { keyPath: "chiave" });
      };
      richiesta.onsuccess = () => risolvi(richiesta.result);
      richiesta.onerror = () => risolvi(null);
      richiesta.onblocked = () => risolvi(null);
    } catch {
      risolvi(null);
    }
  });
  return apertura;
}

function finita(transazione: IDBTransaction): Promise<void> {
  return new Promise((risolvi, rifiuta) => {
    transazione.oncomplete = () => risolvi();
    transazione.onerror = () => rifiuta(transazione.error);
    transazione.onabort = () => rifiuta(transazione.error);
  });
}

/** Le foto conservate ancora valide, dopo aver tolto quelle scadute (di chiunque: oltre la scadenza non servono a nessuno). */
async function valide(database: IDBDatabase): Promise<Registrata[]> {
  const lettura = database.transaction(NEGOZIO, "readonly");
  const tutte = await new Promise<Registrata[]>((risolvi, rifiuta) => {
    const richiesta = lettura.objectStore(NEGOZIO).getAll();
    richiesta.onsuccess = () => risolvi(richiesta.result as Registrata[]);
    richiesta.onerror = () => rifiuta(richiesta.error);
  });
  const limite = Date.now() - SCADENZA_FOTO;
  // Anche quelle scritte male (senza data): non si sa di quando sono, quindi non valgono.
  const vecchie = tutte.filter((foto) => !(foto.creata >= limite));
  if (vecchie.length > 0) {
    const pulizia = database.transaction(NEGOZIO, "readwrite");
    for (const foto of vecchie) pulizia.objectStore(NEGOZIO).delete(foto.chiave);
    await finita(pulizia).catch(() => {});
  }
  return tutte.filter((foto) => foto.creata >= limite);
}

function comeFile(foto: Registrata): File {
  return foto.file instanceof File ? foto.file : new File([foto.file], foto.nome || "foto.jpg", { type: foto.tipo });
}

/**
 * La memoria delle foto di un sopralluogo, per chi le scatta. Senza IndexedDB (navigazione
 * privata, browser vecchi) non ricorda niente: le foto salgono lo stesso, finché la pagina resta aperta.
 */
export function memoriaFoto(utenteId: string, sopralluogoId: string, etichetta: string): MemoriaFoto {
  return {
    async salva(chiave, file) {
      const database = await apri();
      if (!database) return;
      const transazione = database.transaction(NEGOZIO, "readwrite");
      const foto: Registrata = { chiave, utenteId, sopralluogoId, etichetta, file, nome: file.name, tipo: file.type, ricevuta: null, creata: Date.now() };
      transazione.objectStore(NEGOZIO).put(foto);
      await finita(transazione);
    },

    async leggi(): Promise<FotoConservata[]> {
      const database = await apri();
      if (!database) return [];
      return (await valide(database))
        .filter((foto) => foto.utenteId === utenteId && foto.sopralluogoId === sopralluogoId)
        .sort((a, b) => a.creata - b.creata)
        .map((foto) => ({ chiave: foto.chiave, file: comeFile(foto), ricevuta: typeof foto.ricevuta === "string" ? foto.ricevuta : null }));
    },

    async segnaRicevuta(chiave, ricevuta) {
      const database = await apri();
      if (!database) return;
      const transazione = database.transaction(NEGOZIO, "readwrite");
      const negozio = transazione.objectStore(NEGOZIO);
      const richiesta = negozio.get(chiave);
      richiesta.onsuccess = () => {
        const foto = richiesta.result as Registrata | undefined;
        if (foto && foto.utenteId === utenteId) negozio.put({ ...foto, ricevuta });
      };
      await finita(transazione);
    },

    async togli(chiave) {
      const database = await apri();
      if (!database) return;
      const transazione = database.transaction(NEGOZIO, "readwrite");
      transazione.objectStore(NEGOZIO).delete(chiave);
      await finita(transazione);
    },
  };
}

/** Le foto rimaste nel telefono di una persona, sopralluogo per sopralluogo. */
export interface FotoRimaste {
  sopralluogoId: string;
  /** Il codice dell'immobile; vuoto se non si sa. */
  etichetta: string;
  quante: number;
}

/**
 * Le foto non ancora caricate che questa persona ha nel telefono, per avvisarla: nella scelta
 * del sopralluogo e, volendo, all'uscita dal gestionale (prima di cancellare la memoria del
 * browser). Vuoto se non ce ne sono o se il browser non ha memoria.
 */
export async function fotoSulTelefono(utenteId: string): Promise<FotoRimaste[]> {
  try {
    const database = await apri();
    if (!database) return [];
    const gruppi = new Map<string, FotoRimaste>();
    for (const foto of await valide(database)) {
      if (foto.utenteId !== utenteId) continue;
      const gruppo = gruppi.get(foto.sopralluogoId) ?? { sopralluogoId: foto.sopralluogoId, etichetta: foto.etichetta || "", quante: 0 };
      gruppo.quante += 1;
      gruppi.set(foto.sopralluogoId, gruppo);
    }
    return [...gruppi.values()];
  } catch {
    return [];
  }
}

/** Toglie dal telefono le foto non caricate di un sopralluogo (chi le ha scattate ha confermato). */
export async function togliFotoDelSopralluogo(utenteId: string, sopralluogoId: string): Promise<void> {
  const database = await apri();
  if (!database) return;
  const via = (await valide(database)).filter((foto) => foto.utenteId === utenteId && foto.sopralluogoId === sopralluogoId);
  if (via.length === 0) return;
  const transazione = database.transaction(NEGOZIO, "readwrite");
  for (const foto of via) transazione.objectStore(NEGOZIO).delete(foto.chiave);
  await finita(transazione);
}
