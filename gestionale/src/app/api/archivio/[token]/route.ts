// I link firmati dell'archivio locale: esistono solo in modalità dimostrativa, dove i file
// stanno in .demo/archivio invece che in Supabase Storage. Stesse regole dei link di Supabase:
// firmati dal server, brevi, per un solo file e una sola azione (scaricare o caricare).
import { modalitaDemo } from "@/server/ambiente";
import { archivioLocaleDemo, DIMENSIONE_MASSIMA, leggiTokenLocale, riconosciTipo } from "@/server/archivio";

export const dynamic = "force-dynamic";

function nonTrovato(): Response {
  return new Response("Link non valido o scaduto.", { status: 404, headers: { "content-type": "text/plain; charset=utf-8" } });
}

/** Il nome del file nell'intestazione, anche con lettere accentate (RFC 6266). */
function disposizione(nomeFile: string, allegato: boolean): string {
  const semplice = nomeFile.replace(/[^\x20-\x7e]/g, "_").replace(/["\\]/g, "_");
  return `${allegato ? "attachment" : "inline"}; filename="${semplice}"; filename*=UTF-8''${encodeURIComponent(nomeFile)}`;
}

export async function GET(_richiesta: Request, { params }: { params: Promise<{ token: string }> }): Promise<Response> {
  if (!modalitaDemo()) return nonTrovato();
  const permesso = leggiTokenLocale((await params).token);
  if (!permesso || permesso.azione !== "scarica") return nonTrovato();
  let contenuto: Uint8Array;
  try {
    contenuto = await archivioLocaleDemo.leggi(permesso.percorso);
  } catch {
    return nonTrovato();
  }
  const mime = riconosciTipo(contenuto, permesso.nomeFile) ?? "application/octet-stream";
  return new Response(Buffer.from(contenuto), {
    headers: {
      "content-type": mime,
      "content-length": String(contenuto.byteLength),
      "content-disposition": disposizione(permesso.nomeFile, permesso.allegato),
      "cache-control": "private, no-store",
      "x-content-type-options": "nosniff",
      // Un file aperto nel browser non esegue niente e non vede il gestionale.
      "content-security-policy": "default-src 'none'; img-src 'self'; style-src 'unsafe-inline'; sandbox",
    },
  });
}

export async function PUT(richiesta: Request, { params }: { params: Promise<{ token: string }> }): Promise<Response> {
  if (!modalitaDemo()) return nonTrovato();
  const permesso = leggiTokenLocale((await params).token);
  if (!permesso || permesso.azione !== "carica") return nonTrovato();
  const dichiarata = Number(richiesta.headers.get("content-length") ?? "0");
  if (dichiarata > DIMENSIONE_MASSIMA) return new Response("File troppo grande.", { status: 413 });
  const contenuto = new Uint8Array(await richiesta.arrayBuffer());
  if (contenuto.byteLength === 0 || contenuto.byteLength > DIMENSIONE_MASSIMA) {
    return new Response("File vuoto o troppo grande.", { status: 413 });
  }
  try {
    await archivioLocaleDemo.salva(permesso.percorso, contenuto);
  } catch {
    // Il file esiste già (un link vale una volta sola) o il percorso non è valido.
    return new Response("Caricamento non riuscito.", { status: 409 });
  }
  return new Response(null, { status: 204 });
}
