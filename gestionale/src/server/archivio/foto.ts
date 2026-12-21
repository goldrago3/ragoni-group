// Le foto della vetrina del sito: il bucket pubblico «foto» di Supabase Storage (0003) in
// produzione, una cartella locale (.demo/foto) in modalità dimostrativa. A differenza
// dell'archivio, qui non si firma niente: le foto di un immobile pubblicato si leggono dal loro
// indirizzo, senza login, e il sito le prende da lì. Caricare e togliere passa solo dal server
// del gestionale, con la chiave di servizio, dopo i controlli (le policy del bucket sono per
// l'amministratore, vedi 0031).
import "server-only";
import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { modalitaDemo, richiesta } from "../ambiente";

export interface DepositoFoto {
  salva(percorso: string, contenuto: Uint8Array, mime: string): Promise<void>;
  elimina(percorsi: string[]): Promise<void>;
  /** L'indirizzo pubblico della foto (assoluto in produzione, /api/foto/… in modalità dimostrativa). */
  indirizzo(percorso: string): string;
}

const BUCKET = "foto";

/** «immobili|progetti / id / nome.estensione»: niente altro entra nel bucket dal gestionale. */
const PERCORSO = /^(immobili|progetti)\/[0-9a-f-]{36}\/[0-9a-f-]{36}\.(jpg|png|webp)$/;

export function percorsoFotoValido(percorso: string): boolean {
  return PERCORSO.test(percorso);
}

function controlla(percorso: string): string {
  if (!percorsoFotoValido(percorso)) throw new Error("Percorso della foto non valido.");
  return percorso;
}

// ─── Supabase Storage ─────────────────────────────────────────────────────────────────────

let client: SupabaseClient | null = null;

function storage() {
  client ??= createClient(richiesta("NEXT_PUBLIC_SUPABASE_URL"), richiesta("SUPABASE_SECRET_KEY"), {
    auth: { autoRefreshToken: false, persistSession: false },
  });
  return client.storage.from(BUCKET);
}

function depositoSupabase(): DepositoFoto {
  return {
    async salva(percorso, contenuto, mime) {
      const { error } = await storage().upload(controlla(percorso), contenuto, {
        contentType: mime,
        upsert: false,
        // Il nome del file è nuovo a ogni caricamento: la cache può tenerlo a lungo.
        cacheControl: "31536000",
      });
      if (error) throw new Error("La foto non è stata salvata.");
    },
    async elimina(percorsi) {
      if (percorsi.length === 0) return;
      const { error } = await storage().remove(percorsi.map(controlla));
      if (error) throw new Error("Non è stato possibile togliere la foto.");
    },
    indirizzo(percorso) {
      const base = richiesta("NEXT_PUBLIC_SUPABASE_URL").replace(/\/+$/, "");
      return `${base}/storage/v1/object/public/${BUCKET}/${controlla(percorso)}`;
    },
  };
}

// ─── Cartella locale (modalità dimostrativa) ──────────────────────────────────────────────

function cartellaLocale(): string {
  return path.resolve(process.env.GESTIONALE_DEMO_CARTELLA ?? path.resolve(process.cwd(), ".demo"), "foto");
}

function fileLocale(percorso: string): string {
  const pieno = path.resolve(cartellaLocale(), controlla(percorso));
  if (!pieno.startsWith(cartellaLocale() + path.sep)) throw new Error("Percorso della foto non valido.");
  return pieno;
}

function depositoLocale(): DepositoFoto {
  return {
    async salva(percorso, contenuto) {
      const file = fileLocale(percorso);
      await mkdir(path.dirname(file), { recursive: true });
      await writeFile(file, contenuto, { flag: "wx" });
    },
    async elimina(percorsi) {
      for (const percorso of percorsi) await rm(fileLocale(percorso), { force: true });
    },
    indirizzo(percorso) {
      return `/api/foto/${controlla(percorso)}`;
    },
  };
}

export function depositoFoto(): DepositoFoto {
  return modalitaDemo() ? depositoLocale() : depositoSupabase();
}

/** Per la rotta /api/foto: esiste solo in modalità dimostrativa. */
export function leggiFotoLocale(percorso: string): Promise<Uint8Array> {
  return readFile(fileLocale(percorso)).then((dati) => new Uint8Array(dati));
}
