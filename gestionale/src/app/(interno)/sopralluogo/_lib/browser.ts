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
// appena confermate e comunque dopo due settimane (SCADENZA_FOTO). Il formato e la lettura
// stanno in src/lib/sul-telefono.ts, che il guscio legge prima di «Esci» senza passare di qui.
import { apriMemoriaFoto, fotoValide, transazioneFinita, NEGOZIO_FOTO, type FotoRegistrata } from "@/lib/sul-telefono";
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

function comeFile(foto: FotoRegistrata): File {
  return foto.file instanceof File ? foto.file : new File([foto.file], foto.nome || "foto.jpg", { type: foto.tipo });
}

/**
 * La memoria delle foto di un sopralluogo, per chi le scatta. Senza IndexedDB (navigazione
 * privata, browser vecchi) non ricorda niente: le foto salgono lo stesso, finché la pagina resta aperta.
 */
export function memoriaFoto(utenteId: string, sopralluogoId: string, etichetta: string): MemoriaFoto {
  return {
    async salva(chiave, file) {
      const database = await apriMemoriaFoto();
      if (!database) return;
      const transazione = database.transaction(NEGOZIO_FOTO, "readwrite");
      const foto: FotoRegistrata = { chiave, utenteId, sopralluogoId, etichetta, file, nome: file.name, tipo: file.type, ricevuta: null, creata: Date.now() };
      transazione.objectStore(NEGOZIO_FOTO).put(foto);
      await transazioneFinita(transazione);
    },

    async leggi(): Promise<FotoConservata[]> {
      const database = await apriMemoriaFoto();
      if (!database) return [];
      return (await fotoValide(database))
        .filter((foto) => foto.utenteId === utenteId && foto.sopralluogoId === sopralluogoId)
        .sort((a, b) => a.creata - b.creata)
        .map((foto) => ({ chiave: foto.chiave, file: comeFile(foto), ricevuta: typeof foto.ricevuta === "string" ? foto.ricevuta : null }));
    },

    async segnaRicevuta(chiave, ricevuta) {
      const database = await apriMemoriaFoto();
      if (!database) return;
      const transazione = database.transaction(NEGOZIO_FOTO, "readwrite");
      const negozio = transazione.objectStore(NEGOZIO_FOTO);
      const richiesta = negozio.get(chiave);
      richiesta.onsuccess = () => {
        const foto = richiesta.result as FotoRegistrata | undefined;
        if (foto && foto.utenteId === utenteId) negozio.put({ ...foto, ricevuta });
      };
      await transazioneFinita(transazione);
    },

    async togli(chiave) {
      const database = await apriMemoriaFoto();
      if (!database) return;
      const transazione = database.transaction(NEGOZIO_FOTO, "readwrite");
      transazione.objectStore(NEGOZIO_FOTO).delete(chiave);
      await transazioneFinita(transazione);
    },
  };
}

/** Toglie dal telefono le foto non caricate di un sopralluogo (chi le ha scattate ha confermato). */
export async function togliFotoDelSopralluogo(utenteId: string, sopralluogoId: string): Promise<void> {
  const database = await apriMemoriaFoto();
  if (!database) return;
  const via = (await fotoValide(database)).filter((foto) => foto.utenteId === utenteId && foto.sopralluogoId === sopralluogoId);
  if (via.length === 0) return;
  const transazione = database.transaction(NEGOZIO_FOTO, "readwrite");
  for (const foto of via) transazione.objectStore(NEGOZIO_FOTO).delete(foto.chiave);
  await transazioneFinita(transazione);
}
