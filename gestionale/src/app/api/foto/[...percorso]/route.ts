// Le foto della vetrina in modalità dimostrativa: in produzione stanno nel bucket pubblico «foto»
// di Supabase e si leggono da lì. Qui le stesse regole di un bucket pubblico: si legge senza
// login, solo percorsi del gestionale, solo immagini.
import { modalitaDemo } from "@/server/ambiente";
import { riconosciTipo } from "@/server/archivio";
import { leggiFotoLocale, percorsoFotoValido } from "@/server/archivio/foto";

export const dynamic = "force-dynamic";

function nonTrovata(): Response {
  return new Response("Foto non trovata.", { status: 404, headers: { "content-type": "text/plain; charset=utf-8" } });
}

export async function GET(_richiesta: Request, { params }: { params: Promise<{ percorso: string[] }> }): Promise<Response> {
  if (!modalitaDemo()) return nonTrovata();
  const percorso = (await params).percorso.join("/");
  if (!percorsoFotoValido(percorso)) return nonTrovata();
  let contenuto: Uint8Array;
  try {
    contenuto = await leggiFotoLocale(percorso);
  } catch {
    return nonTrovata();
  }
  const mime = riconosciTipo(contenuto, percorso);
  if (!mime?.startsWith("image/")) return nonTrovata();
  return new Response(Buffer.from(contenuto), {
    headers: {
      "content-type": mime,
      "content-length": String(contenuto.byteLength),
      "cache-control": "public, max-age=3600",
      "x-content-type-options": "nosniff",
      "content-security-policy": "default-src 'none'; sandbox",
    },
  });
}
