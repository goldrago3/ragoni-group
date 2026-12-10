// I pezzi del motore delle foto che vivono solo nel browser: la riduzione della foto, l'invio
// con l'avanzamento e la memoria del telefono (IndexedDB) dove le foto aspettano la conferma.
// Ogni pezzo, se il browser non ce la fa, si arrende senza rompere niente: la foto originale
// invece di quella ridotta, nessuna memoria invece di un errore.
import type { MemoriaFoto } from "./motore";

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
/** Una foto mai confermata dopo due settimane non serve più: si toglie. */
const SCADENZA = 14 * 24 * 60 * 60 * 1000;

interface FotoConservata {
  chiave: string;
  sopralluogoId: string;
  file: Blob;
  nome: string;
  tipo: string;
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

/** La memoria delle foto di un sopralluogo. Senza IndexedDB (navigazione privata, browser vecchi) non ricorda niente. */
export function memoriaFoto(sopralluogoId: string): MemoriaFoto {
  return {
    async salva(chiave, file) {
      const database = await apri();
      if (!database) return;
      const transazione = database.transaction(NEGOZIO, "readwrite");
      const conservata: FotoConservata = { chiave, sopralluogoId, file, nome: file.name, tipo: file.type, creata: Date.now() };
      transazione.objectStore(NEGOZIO).put(conservata);
      await finita(transazione);
    },

    async leggi() {
      const database = await apri();
      if (!database) return [];
      const lettura = database.transaction(NEGOZIO, "readonly");
      const tutte = await new Promise<FotoConservata[]>((risolvi, rifiuta) => {
        const richiesta = lettura.objectStore(NEGOZIO).getAll();
        richiesta.onsuccess = () => risolvi(richiesta.result as FotoConservata[]);
        richiesta.onerror = () => rifiuta(richiesta.error);
      });
      const limite = Date.now() - SCADENZA;
      const vecchie = tutte.filter((foto) => foto.creata < limite);
      if (vecchie.length > 0) {
        const pulizia = database.transaction(NEGOZIO, "readwrite");
        for (const foto of vecchie) pulizia.objectStore(NEGOZIO).delete(foto.chiave);
        await finita(pulizia).catch(() => {});
      }
      return tutte
        .filter((foto) => foto.sopralluogoId === sopralluogoId && foto.creata >= limite)
        .sort((a, b) => a.creata - b.creata)
        .map((foto) => ({
          chiave: foto.chiave,
          file: foto.file instanceof File ? foto.file : new File([foto.file], foto.nome || "foto.jpg", { type: foto.tipo }),
        }));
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
