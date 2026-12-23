// L'unico punto del sito che gira sul server: riceve i quattro moduli
// (richiamata, contatto, vendita, lista), li controlla e li salva.
import { createHash } from "node:crypto";
import type { APIRoute } from "astro";
import { percorso, type Lingua } from "../../lib/percorsi";
import { scegliArchivio } from "../../lib/server/archivio";
import { leggi } from "../../lib/server/env";
import { avvisa } from "../../lib/server/notifica";
import { controlla, eTipo } from "../../lib/server/richieste";

export const prerender = false;

/** Più di 5 invii in 10 minuti dalla stessa impronta: il modulo risponde «troppe richieste». */
const LIMITE = 5;
const FINESTRA_MINUTI = 10;
/** Un modulo inviato a meno di un secondo e mezzo dalla comparsa è quasi sempre automatico. */
const TROPPO_VELOCE_MS = 1500;
const CORPO_MASSIMO = 20_000;

function impronta(ip: string | null): string | null {
  if (!ip) return null;
  const sale = leggi("RICHIESTE_SALE") ?? "ragoni-group-locale";
  return createHash("sha256").update(`${sale}:${ip}`).digest("hex").slice(0, 32);
}

export const POST: APIRoute = async (contesto) => {
  // `clientAddress` si legge più sotto, dentro un try: se l'indirizzo manca, leggerlo qui farebbe cadere la richiesta.
  const { request } = contesto;
  const tipoContenuto = request.headers.get("content-type") ?? "";
  const vuoleJson = tipoContenuto.includes("application/json") || (request.headers.get("accept") ?? "").includes("application/json");

  let lingua: Lingua = "it";
  const rispondi = (stato: number, corpo: Record<string, unknown>) => {
    if (vuoleJson) {
      return new Response(JSON.stringify(corpo), { status: stato, headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" } });
    }
    // Modulo inviato senza JavaScript: pagina «Grazie» oppure un messaggio essenziale.
    if (stato === 200) return new Response(null, { status: 303, headers: { location: percorso("grazie", lingua) } });
    const messaggio = lingua === "en" ? "We could not send your request. Go back and check the fields." : "Non siamo riusciti a inviare la richiesta. Torna indietro e controlla i campi.";
    return new Response(`<!doctype html><meta charset="utf-8"><title>Ragoni Group</title><p>${messaggio}</p>`, { status: stato, headers: { "content-type": "text/html; charset=utf-8" } });
  };

  if (Number(request.headers.get("content-length") ?? 0) > CORPO_MASSIMO) return rispondi(413, { ok: false, errore: "troppo_grande" });

  let dati: Record<string, unknown>;
  try {
    if (tipoContenuto.includes("application/json")) {
      const corpo = await request.json();
      if (typeof corpo !== "object" || corpo === null || Array.isArray(corpo)) throw new Error("forma");
      dati = corpo as Record<string, unknown>;
    } else {
      dati = Object.fromEntries(await request.formData());
    }
  } catch {
    return rispondi(400, { ok: false, errore: "non_leggibile" });
  }

  if (dati.lingua === "en") lingua = "en";
  if (!eTipo(dati.tipo)) return rispondi(400, { ok: false, errore: "tipo" });

  // Campo-trappola compilato: è un invio automatico. Si risponde «ok» e non si salva nulla.
  if (typeof dati.sito_web === "string" && dati.sito_web.trim() !== "") return rispondi(200, { ok: true });

  const esito = controlla(dati.tipo, dati);
  if (!esito.ok) return rispondi(422, { ok: false, campi: esito.campi });

  const archivio = scegliArchivio(request);
  if (!archivio) {
    console.error("[richieste] nessun archivio configurato: mancano le variabili di Supabase.");
    return rispondi(503, { ok: false, errore: "non_configurato" });
  }

  // Anteprima senza database: il modulo risponde come quello vero, non salva niente e lo dice.
  if (archivio.nome === "prova") {
    const nota = lingua === "en" ? "Preview: the form works, but this request was not saved." : "Anteprima: il modulo funziona, ma questa richiesta non è stata salvata.";
    if (vuoleJson) return rispondi(200, { ok: true, prova: true, nota });
    return new Response(`<!doctype html><meta charset="utf-8"><title>Ragoni Group</title><p>${nota}</p>`, { status: 200, headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" } });
  }

  let ip: string | null = null;
  try {
    ip = contesto.clientAddress;
  } catch {
    ip = null;
  }
  const ipImpronta = impronta(ip);
  const comparso = Number(dati.ts);
  const sospetta = Number.isFinite(comparso) && comparso > 0 && Date.now() - comparso < TROPPO_VELOCE_MS;

  try {
    if (ipImpronta && (await archivio.contaRecenti(ipImpronta, FINESTRA_MINUTI)) >= LIMITE) {
      return rispondi(429, { ok: false, errore: "troppe" });
    }

    if (esito.tipo === "lista") {
      await archivio.salvaIscritto({ ...esito.iscritto, ip_impronta: ipImpronta });
      if (!sospetta) {
        await avvisa({ tipo: "iscrizione alla lista", righe: [["Email", esito.iscritto.email], ["Cerca", esito.iscritto.cerco], ["Lingua", esito.iscritto.lingua]] });
      }
    } else {
      const r = esito.richiesta;
      await archivio.salvaRichiesta({ ...r, ip_impronta: ipImpronta, user_agent: (request.headers.get("user-agent") ?? "").slice(0, 300) || null, sospetta });
      if (!sospetta) {
        await avvisa({
          tipo: r.tipo,
          righe: [
            ["Nome", r.nome],
            ["Telefono", r.telefono],
            ["Email", r.email],
            ["Interesse", r.interesse],
            ["Immobile", r.immobile_slug],
            ["Indirizzo", r.indirizzo],
            ["Stato dell'immobile", r.stato_immobile],
            ["Metri quadri", r.mq],
            ["Messaggio", r.messaggio],
            ["Pagina", r.pagina],
            ["Lingua", r.lingua],
          ],
        });
      }
    }
  } catch (errore) {
    // Nel registro solo il tipo di errore: mai i dati di chi ha scritto.
    console.error("[richieste] salvataggio non riuscito:", errore instanceof Error ? errore.message : "errore");
    return rispondi(500, { ok: false, errore: "salvataggio" });
  }

  return rispondi(200, { ok: true });
};

export const ALL: APIRoute = () => new Response(null, { status: 405, headers: { allow: "POST" } });
