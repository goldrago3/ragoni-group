// L'archivio dei file: il bucket privato «archivio» di Supabase Storage in produzione, una
// cartella locale (.demo/archivio) in modalità dimostrativa. Nessuno scarica o carica
// direttamente: il server legge prima la scheda del documento con l'identità di chi chiede
// (le policy decidono), poi firma un link che vale pochi minuti.
import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";
import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { modalitaDemo, richiesta, segreto } from "../ambiente";
import { nomeFileSicuro } from "./riconosci";

export * from "./riconosci";

/** Durata dei link: breve per scaricare, un po' più lunga per le foto mostrate in pagina. */
export const DURATA_LINK = { scarica: 60, mostra: 600, carica: 300 } as const;

export interface Archivio {
  /** Salva un file piccolo che è già passato dal server (e dai suoi controlli). */
  salva(percorso: string, contenuto: Uint8Array, mime: string): Promise<void>;
  /** Legge un file (per i controlli dopo un caricamento diretto, o per elaborarlo). */
  leggi(percorso: string): Promise<Uint8Array>;
  elimina(percorsi: string[]): Promise<void>;
  /** Link firmato per scaricare (allegato) o mostrare (in pagina) un file. */
  link(percorso: string, opzioni: { nomeFile: string; secondi: number; allegato: boolean }): Promise<string>;
  /** Link firmato per caricare direttamente un file grande, senza passare dal server. */
  linkCaricamento(percorso: string): Promise<{ indirizzo: string; token: string }>;
}

export type AmbitoArchivio = "beni" | "operazioni" | "cantieri" | "contatti" | "fatture" | "sopralluoghi" | "diario" | "estratti";

const ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

/** Il percorso di un documento: «ambito/id dell'ambito/id del documento/nome del file». */
export function percorsoDocumento(ambito: AmbitoArchivio, idAmbito: string, idDocumento: string, nomeFile: string): string {
  if (!ID.test(idAmbito) || !ID.test(idDocumento)) throw new Error("Identificativo non valido.");
  return `${ambito}/${idAmbito}/${idDocumento}/${nomeFileSicuro(nomeFile)}`;
}

/** Un percorso nostro: niente «..», niente barre all'inizio, solo caratteri attesi. */
function controllaPercorso(percorso: string): string {
  const parti = percorso.split("/");
  if (parti.length < 2 || parti.some((p) => !p || p === "." || p === "..") || percorso.length > 400) {
    throw new Error("Percorso non valido.");
  }
  return percorso;
}

// ─── Supabase Storage ─────────────────────────────────────────────────────────────────────

const BUCKET = "archivio";
let client: SupabaseClient | null = null;

function storage() {
  client ??= createClient(richiesta("NEXT_PUBLIC_SUPABASE_URL"), richiesta("SUPABASE_SECRET_KEY"), {
    auth: { autoRefreshToken: false, persistSession: false },
  });
  return client.storage.from(BUCKET);
}

function archivioSupabase(): Archivio {
  return {
    async salva(percorso, contenuto, mime) {
      const { error } = await storage().upload(controllaPercorso(percorso), contenuto, { contentType: mime, upsert: false });
      if (error) throw new Error("Il file non è stato salvato nell'archivio.");
    },
    async leggi(percorso) {
      const { data, error } = await storage().download(controllaPercorso(percorso));
      if (error || !data) throw new Error("File non trovato nell'archivio.");
      return new Uint8Array(await data.arrayBuffer());
    },
    async elimina(percorsi) {
      if (percorsi.length === 0) return;
      const { error } = await storage().remove(percorsi.map(controllaPercorso));
      if (error) throw new Error("Non è stato possibile togliere i file dall'archivio.");
    },
    async link(percorso, { nomeFile, secondi, allegato }) {
      const { data, error } = await storage().createSignedUrl(controllaPercorso(percorso), secondi, {
        download: allegato ? nomeFileSicuro(nomeFile) : false,
      });
      if (error || !data) throw new Error("File non disponibile.");
      return data.signedUrl;
    },
    async linkCaricamento(percorso) {
      const { data, error } = await storage().createSignedUploadUrl(controllaPercorso(percorso));
      if (error || !data) throw new Error("Caricamento non disponibile.");
      return { indirizzo: data.signedUrl, token: data.token };
    },
  };
}

// ─── Cartella locale (modalità dimostrativa) ──────────────────────────────────────────────

function cartellaLocale(): string {
  return path.resolve(process.env.GESTIONALE_DEMO_CARTELLA ?? path.resolve(process.cwd(), ".demo"), "archivio");
}

function fileLocale(percorso: string): string {
  const pieno = path.resolve(cartellaLocale(), controllaPercorso(percorso));
  if (!pieno.startsWith(cartellaLocale() + path.sep)) throw new Error("Percorso non valido.");
  return pieno;
}

function firmaLocale(dati: string): string {
  return createHmac("sha256", segreto()).update(`archivio:${dati}`).digest("base64url");
}

export interface PermessoLocale {
  percorso: string;
  nomeFile: string;
  allegato: boolean;
  /** «scarica» o «carica». */
  azione: "scarica" | "carica";
}

/** Il token dei link locali: il permesso e la scadenza, firmati col segreto del server. */
export function tokenLocale(permesso: PermessoLocale, secondi: number): string {
  const corpo = Buffer.from(JSON.stringify({ ...permesso, scade: Date.now() + secondi * 1000 })).toString("base64url");
  return `${corpo}.${firmaLocale(corpo)}`;
}

/** Legge e verifica un token dei link locali. null = falso, alterato o scaduto. */
export function leggiTokenLocale(token: string): PermessoLocale | null {
  const [corpo, firma] = token.split(".");
  if (!corpo || !firma) return null;
  const attesa = Buffer.from(firmaLocale(corpo));
  const ricevuta = Buffer.from(firma);
  if (attesa.length !== ricevuta.length || !timingSafeEqual(attesa, ricevuta)) return null;
  try {
    const dati = JSON.parse(Buffer.from(corpo, "base64url").toString("utf8")) as PermessoLocale & { scade: number };
    if (typeof dati.scade !== "number" || dati.scade < Date.now()) return null;
    return { percorso: controllaPercorso(dati.percorso), nomeFile: dati.nomeFile, allegato: dati.allegato, azione: dati.azione };
  } catch {
    return null;
  }
}

function archivioLocale(): Archivio {
  return {
    async salva(percorso, contenuto) {
      const file = fileLocale(percorso);
      await mkdir(path.dirname(file), { recursive: true });
      await writeFile(file, contenuto, { flag: "wx" });
    },
    async leggi(percorso) {
      return new Uint8Array(await readFile(fileLocale(percorso)));
    },
    async elimina(percorsi) {
      for (const percorso of percorsi) await rm(fileLocale(percorso), { force: true });
    },
    async link(percorso, { nomeFile, secondi, allegato }) {
      return `/api/archivio/${tokenLocale({ percorso, nomeFile, allegato, azione: "scarica" }, secondi)}`;
    },
    async linkCaricamento(percorso) {
      const token = tokenLocale({ percorso, nomeFile: path.basename(percorso), allegato: true, azione: "carica" }, DURATA_LINK.carica);
      return { indirizzo: `/api/archivio/${token}`, token };
    },
  };
}

export function archivio(): Archivio {
  return modalitaDemo() ? archivioLocale() : archivioSupabase();
}

/** Per il gestore dei link locali (/api/archivio): esiste solo in modalità dimostrativa. */
export const archivioLocaleDemo = { leggi: (percorso: string) => archivioLocale().leggi(percorso), salva: (percorso: string, contenuto: Uint8Array) => archivioLocale().salva(percorso, contenuto, "") };
