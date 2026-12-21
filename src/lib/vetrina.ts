// Immobili e progetti dal gestionale: al build il sito legge dal database quelli pubblicati e li
// mette nelle stesse collezioni dei file Markdown di src/content, con gli stessi campi. Le pagine
// non sanno da dove arriva una scheda.
//
// Si legge con la chiave pubblica (anon/publishable), mai con quella segreta: la policy del
// database (0002) dà a chi non è entrato solo le schede pubblicate e le loro foto, quindi una bozza
// non può finire nel sito nemmeno per sbaglio. Le foto stanno nel bucket pubblico «foto».
//
// Senza SUPABASE_URL e chiave pubblica il sito usa solo i file, come prima. Se il database è
// configurato ma non risponde il build si ferma: meglio restare al sito di ieri che pubblicarne uno
// senza immobili.
import { createClient } from "@supabase/supabase-js";
import type { Loader, LoaderContext } from "astro/loaders";

type Tabella = "immobili" | "progetti";

function leggi(nome: string): string | undefined {
  const valore = process.env[nome] ?? (import.meta.env as Record<string, string | undefined>)[nome];
  return typeof valore === "string" && valore.trim() !== "" ? valore.trim() : undefined;
}

/** URL e chiave pubblica del progetto Supabase, oppure null (il sito resta sui file). */
export function configurazioneVetrina(): { url: string; chiave: string } | null {
  const url = leggi("SUPABASE_URL") ?? leggi("PUBLIC_SUPABASE_URL") ?? leggi("NEXT_PUBLIC_SUPABASE_URL");
  const chiave =
    leggi("SUPABASE_PUBLISHABLE_KEY") ??
    leggi("SUPABASE_ANON_KEY") ??
    leggi("PUBLIC_SUPABASE_ANON_KEY") ??
    leggi("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY") ??
    leggi("NEXT_PUBLIC_SUPABASE_ANON_KEY");
  if (!url || !chiave) return null;
  try {
    if (new URL(url).protocol !== "https:") return null;
  } catch {
    return null;
  }
  return { url: url.replace(/\/+$/, ""), chiave };
}

interface RigaFoto {
  percorso: string;
  alt: string;
  alt_en: string | null;
  posizione: number;
  momento?: "prima" | "dopo" | "galleria";
}

type Riga = Record<string, unknown> & { slug: string; testo: string | null; foto: RigaFoto[] | null };

/** null → assente: lo schema delle collezioni vuole i campi facoltativi mancanti, non null. */
function senzaNull(dati: Record<string, unknown>): Record<string, unknown> {
  return Object.fromEntries(Object.entries(dati).filter(([, v]) => v !== null && v !== undefined));
}

export function indirizzoFoto(base: string, percorso: string): string {
  return `${base}/storage/v1/object/public/foto/${percorso.split("/").map(encodeURIComponent).join("/")}`;
}

function inOrdine(foto: RigaFoto[] | null): RigaFoto[] {
  return [...(foto ?? [])].sort((a, b) => a.posizione - b.posizione);
}

function voceFoto(base: string, f: RigaFoto) {
  return senzaNull({ src: indirizzoFoto(base, f.percorso), alt: f.alt, alt_en: f.alt_en });
}

/** Una riga del database come i dati di un file Markdown della collezione. */
export function datiDaRiga(tabella: Tabella, riga: Riga, base: string): Record<string, unknown> {
  const { id: _id, slug: _slug, pubblicato: _p, testo: _t, foto, creato_il: _c, aggiornato_il: _a, ...campi } = riga;
  const elenco = inOrdine(foto);
  if (tabella === "immobili") {
    return senzaNull({ ...campi, foto: elenco.map((f) => voceFoto(base, f)) });
  }
  const prima = elenco.find((f) => f.momento === "prima");
  const dopo = elenco.find((f) => f.momento === "dopo");
  return senzaNull({
    ...campi,
    foto_prima: prima ? indirizzoFoto(base, prima.percorso) : undefined,
    foto_dopo: dopo ? indirizzoFoto(base, dopo.percorso) : undefined,
    foto: elenco.filter((f) => f !== prima && f !== dopo).map((f) => voceFoto(base, f)),
  });
}

async function righeDalDatabase(tabella: Tabella, configurazione: { url: string; chiave: string }): Promise<Riga[]> {
  const client = createClient(configurazione.url, configurazione.chiave, { auth: { persistSession: false, autoRefreshToken: false } });
  const foto = tabella === "immobili" ? "foto:immobili_foto(percorso, alt, alt_en, posizione)" : "foto:progetti_foto(percorso, alt, alt_en, posizione, momento)";
  const { data, error } = await client.from(tabella).select(`*, ${foto}`).eq("pubblicato", true);
  if (error) throw new Error(`Vetrina: lettura di ${tabella} dal database non riuscita (${error.message}).`);
  return (data ?? []) as Riga[];
}

/**
 * Il caricatore di una collezione: prima i file (quello che c'era), poi le schede pubblicate dal
 * gestionale. Una scheda del database con lo stesso indirizzo di un file vince sul file.
 */
export function vetrina(tabella: Tabella, file: Loader): Loader {
  return {
    name: `vetrina-${tabella}`,
    async load(contesto: LoaderContext) {
      await file.load(contesto);
      const configurazione = configurazioneVetrina();
      if (!configurazione) {
        contesto.logger.info("Database non configurato: solo i file di src/content.");
        return;
      }
      const righe = await righeDalDatabase(tabella, configurazione);
      for (const riga of righe) {
        if (contesto.store.has(riga.slug)) contesto.logger.warn(`«${riga.slug}» c'è sia nei file sia nel gestionale: vale il gestionale.`);
        const data = await contesto.parseData({ id: riga.slug, data: datiDaRiga(tabella, riga, configurazione.url) });
        const testo = riga.testo ?? "";
        contesto.store.set({
          id: riga.slug,
          data,
          body: testo,
          rendered: await contesto.renderMarkdown(testo),
          digest: contesto.generateDigest({ riga }),
        });
      }
      contesto.logger.info(`${righe.length} ${tabella} pubblicati dal gestionale.`);
    },
  };
}
