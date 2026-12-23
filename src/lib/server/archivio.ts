// Dove finiscono le richieste dei moduli.
// - Con le variabili di Supabase: tabelle `richieste` e `iscritti` (vedi supabase/migrations).
// - Senza, e solo in locale: file .dati/richieste.jsonl e .dati/iscritti.jsonl.
// - Senza, su un'anteprima di Vercel (indirizzo *.vercel.app): archivio «di prova». Non salva
//   niente e il modulo lo dice: serve a vedere come risponde prima di collegare il database.
// - Senza, in produzione: nessun archivio. Il modulo risponde con un errore: una richiesta
//   non viene mai «persa in silenzio».
import { appendFile, mkdir, readFile } from "node:fs/promises";
import path from "node:path";
import { createClient } from "@supabase/supabase-js";
import { configurazioneSupabase, leggi, type ConfigurazioneSupabase } from "./env";
import type { NuovaRichiesta, NuovoIscritto } from "./richieste";

export interface Archivio {
  nome: "supabase" | "file" | "prova";
  salvaRichiesta(richiesta: NuovaRichiesta): Promise<void>;
  salvaIscritto(iscritto: NuovoIscritto): Promise<void>;
  /** Quante richieste e iscrizioni sono arrivate dalla stessa impronta negli ultimi minuti. */
  contaRecenti(ipImpronta: string, minuti: number): Promise<number>;
}

function archivioSupabase(configurazione: ConfigurazioneSupabase): Archivio {
  const client = createClient(configurazione.url, configurazione.chiaveSegreta, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  return {
    nome: "supabase",
    async salvaRichiesta(richiesta) {
      const { error } = await client.from("richieste").insert(richiesta);
      if (error) throw new Error(`richieste: ${error.code ?? "errore"}`);
    },
    async salvaIscritto(iscritto) {
      // Chi si riscrive dopo essersi tolto torna in lista: il consenso è di adesso.
      const { error } = await client.from("iscritti").upsert(
        { ...iscritto, consenso_il: new Date().toISOString(), disiscritto_il: null },
        { onConflict: "email" },
      );
      if (error) throw new Error(`iscritti: ${error.code ?? "errore"}`);
    },
    async contaRecenti(ipImpronta, minuti) {
      const da = new Date(Date.now() - minuti * 60_000).toISOString();
      const [richieste, iscritti] = await Promise.all([
        client.from("richieste").select("id", { count: "exact", head: true }).eq("ip_impronta", ipImpronta).gte("creato_il", da),
        client.from("iscritti").select("id", { count: "exact", head: true }).eq("ip_impronta", ipImpronta).gte("aggiornato_il", da),
      ]);
      if (richieste.error || iscritti.error) throw new Error("conteggio: errore");
      return (richieste.count ?? 0) + (iscritti.count ?? 0);
    },
  };
}

function archivioFile(): Archivio {
  const cartella = path.join(process.cwd(), ".dati");
  const aggiungi = async (nome: string, riga: object) => {
    await mkdir(cartella, { recursive: true });
    await appendFile(path.join(cartella, nome), JSON.stringify({ ...riga, creato_il: new Date().toISOString() }) + "\n", "utf8");
  };
  const righe = async (nome: string): Promise<{ ip_impronta?: string; creato_il?: string }[]> => {
    try {
      const testo = await readFile(path.join(cartella, nome), "utf8");
      return testo.split("\n").filter(Boolean).map((riga) => JSON.parse(riga));
    } catch {
      return [];
    }
  };

  return {
    nome: "file",
    salvaRichiesta: (richiesta) => aggiungi("richieste.jsonl", richiesta),
    salvaIscritto: (iscritto) => aggiungi("iscritti.jsonl", iscritto),
    async contaRecenti(ipImpronta, minuti) {
      const da = Date.now() - minuti * 60_000;
      const tutte = [...(await righe("richieste.jsonl")), ...(await righe("iscritti.jsonl"))];
      return tutte.filter((riga) => riga.ip_impronta === ipImpronta && Date.parse(riga.creato_il ?? "") >= da).length;
    },
  };
}

function archivioProva(): Archivio {
  return {
    nome: "prova",
    async salvaRichiesta() {},
    async salvaIscritto() {},
    async contaRecenti() {
      return 0;
    },
  };
}

/**
 * Vero solo su un'anteprima di Vercel aperta dal suo indirizzo *.vercel.app.
 * Un dominio vero non passa mai di qui, nemmeno se punta a un'anteprima:
 * lì una richiesta non salvata deve restare un errore.
 */
export function eAnteprimaDiProva(richiesta: Request): boolean {
  if (leggi("VERCEL_ENV") !== "preview") return false;
  let indirizzi: (string | null)[];
  try {
    indirizzi = [new URL(richiesta.url).hostname, richiesta.headers.get("x-forwarded-host"), richiesta.headers.get("host")];
  } catch {
    return false;
  }
  const presenti = indirizzi.filter((voce): voce is string => typeof voce === "string" && voce.trim() !== "");
  return presenti.length > 0 && presenti.every((voce) => /\.vercel\.app(:\d+)?$/i.test(voce.split(",")[0].trim()));
}

/** L'archivio da usare adesso, oppure `null` se il sito non è configurato per salvare. */
export function scegliArchivio(richiesta?: Request): Archivio | null {
  const supabase = configurazioneSupabase();
  if (supabase) return archivioSupabase(supabase);
  if (richiesta && eAnteprimaDiProva(richiesta)) return archivioProva();
  if (import.meta.env.DEV || leggi("ARCHIVIO_LOCALE") === "1") return archivioFile();
  return null;
}
