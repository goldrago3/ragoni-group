// Prove dei caricamenti diretti (src/server/documenti.ts) sul database di prova e sull'archivio
// locale della modalità dimostrativa: la ricevuta si legge senza conoscerne il formato, la
// conferma si può ripetere (anche scaduta, anche due insieme, anche da chi nel frattempo ha perso
// il permesso) senza togliere il file di una scheda già scritta, e la pulizia notturna toglie
// soltanto i file mandati e mai confermati (0035).
import { randomUUID } from "node:crypto";
import { existsSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import type { PGlite } from "@electric-sql/pglite";
import { archivio } from "@/server/archivio";
import { confermaCaricamento, leggiRicevuta, preparaCaricamento, togliFileMaiConfermati, type NuovoDocumento } from "@/server/documenti";
import { BENI, CANTIERI, UTENTI, come, comeEConferma } from "../aiuto";
import { chiudiModuli, preparaModuli, utenteDiProva } from "./aiuto-moduli";

// Archivio locale e segreto dimostrativo: prima che il server legga l'ambiente.
vi.hoisted(() => {
  process.env.GESTIONALE_DEMO = "1";
});

let pg: PGlite;
let cartella = "";
const socio = () => utenteDiProva("socio");
/** Un JPEG per il riconoscimento del tipo: bastano i primi byte. */
const JPEG = Uint8Array.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01, 0x01, 0x00, 0x00, 0x01]);
const DATI: NuovoDocumento = { titolo: "Foto finta della cantina", tipo: "foto", beneId: BENI.mercato, visibileCollaboratori: false };

/** Il percorso scritto nella ricevuta: qui serve a fare la parte del browser che manda il file. */
function percorsoDi(ricevuta: string): string {
  return (JSON.parse(Buffer.from(ricevuta.split(".")[0] ?? "", "base64url").toString("utf8")) as { percorso: string }).percorso;
}

const sulDisco = (percorso: string) => existsSync(path.join(cartella, "archivio", percorso));

/** Prepara un caricamento e manda il file, come fa il browser con il link firmato. */
async function mandato(nome = "cantina.jpg", contenuto: Uint8Array = JPEG): Promise<{ ricevuta: string; percorso: string }> {
  const { ricevuta } = await preparaCaricamento(socio(), { nome, dimensione: contenuto.length, mime: "image/jpeg" }, DATI);
  const percorso = percorsoDi(ricevuta);
  await archivio().salva(percorso, contenuto, "image/jpeg");
  return { ricevuta, percorso };
}

async function schede(id: string): Promise<number> {
  const { righe } = await come<{ n: number }>(pg, "admin", "select count(*)::int as n from public.documenti where id = $1", [id]);
  return righe[0]?.n ?? 0;
}

beforeAll(async () => {
  cartella = mkdtempSync(path.join(tmpdir(), "ragoni-documenti-"));
  vi.stubEnv("GESTIONALE_DEMO_CARTELLA", cartella);
  ({ pg } = await preparaModuli());
});
afterAll(async () => {
  vi.unstubAllEnvs();
  await chiudiModuli();
});

describe("ricevuta del caricamento", () => {
  it("si legge senza conoscerne il formato: l'id del documento e fin quando si conferma", async () => {
    const prima = Date.now();
    const { ricevuta } = await preparaCaricamento(socio(), { nome: "cantina.jpg", dimensione: JPEG.length, mime: "image/jpeg" }, DATI);
    const letta = leggiRicevuta(ricevuta);
    expect(letta?.id).toMatch(/^[0-9a-f-]{36}$/);
    // Il link vale cinque minuti, la conferma dieci di più.
    expect(letta?.scadenza).toBeGreaterThanOrEqual(prima + 15 * 60_000);
    expect(letta?.scadenza).toBeLessThanOrEqual(Date.now() + 15 * 60_000);
    expect(leggiRicevuta("non-una-ricevuta")).toBeNull();
    expect(leggiRicevuta(`${Buffer.from(JSON.stringify({ id: "non-un-id", scade: 1 })).toString("base64url")}.firma`)).toBeNull();
    expect(leggiRicevuta(`${Buffer.from(JSON.stringify({ id: randomUUID() })).toString("base64url")}.firma`)).toBeNull();
  });
});

describe("conferma ripetibile", () => {
  it("ripetuta: stessa risposta, una sola scheda e il file resta", async () => {
    const { ricevuta, percorso } = await mandato();
    const { id } = await confermaCaricamento(socio(), ricevuta);
    expect(await confermaCaricamento(socio(), ricevuta)).toEqual({ id });
    expect(await schede(id)).toBe(1);
    expect(sulDisco(percorso)).toBe(true);
  });

  it("anche dopo la scadenza, se la scheda c'è già (la risposta di prima si era persa)", async () => {
    const { ricevuta, percorso } = await mandato();
    const { id } = await confermaCaricamento(socio(), ricevuta);
    vi.useFakeTimers({ toFake: ["Date"] });
    try {
      vi.setSystemTime(Date.now() + 2 * 60 * 60_000);
      expect(await confermaCaricamento(socio(), ricevuta)).toEqual({ id });
    } finally {
      vi.useRealTimers();
    }
    expect(sulDisco(percorso)).toBe(true);
    expect(await schede(id)).toBe(1);
  });

  it("due conferme insieme: una scrive la scheda, l'altra risponde uguale e non toglie il file", async () => {
    const { ricevuta, percorso } = await mandato();
    const [prima, seconda] = await Promise.all([confermaCaricamento(socio(), ricevuta), confermaCaricamento(socio(), ricevuta)]);
    expect(seconda).toEqual(prima);
    expect(await schede(prima.id)).toBe(1);
    expect(sulDisco(percorso)).toBe(true);
  });

  it("scaduta e mai confermata: rifiutata, senza scheda; di un altro: rifiutata e il file non si tocca", async () => {
    const scaduta = await mandato();
    vi.useFakeTimers({ toFake: ["Date"] });
    try {
      vi.setSystemTime(Date.now() + 2 * 60 * 60_000);
      await expect(confermaCaricamento(socio(), scaduta.ricevuta)).rejects.toThrow("Caricamento scaduto: riprova.");
    } finally {
      vi.useRealTimers();
    }
    expect(await schede(leggiRicevuta(scaduta.ricevuta)?.id ?? "")).toBe(0);

    const altrui = await mandato();
    await expect(confermaCaricamento(utenteDiProva("admin"), altrui.ricevuta)).rejects.toThrow("Caricamento scaduto: riprova.");
    expect(sulDisco(altrui.percorso)).toBe(true);
    await expect(confermaCaricamento(socio(), `${altrui.ricevuta.split(".")[0]}.firma-finta`)).rejects.toThrow("Caricamento non riconosciuto.");
  });

  it("chi perde il permesso tra due conferme è rifiutato, ma il file della scheda già scritta resta", async () => {
    const tecnico = utenteDiProva("tecnico");
    const dati: NuovoDocumento = { titolo: "Foto finta del cantiere", tipo: "foto", cantiereId: CANTIERI.a, visibileCollaboratori: true };
    const { ricevuta } = await preparaCaricamento(tecnico, { nome: "cantiere.jpg", dimensione: JPEG.length, mime: "image/jpeg" }, dati);
    const percorso = percorsoDi(ricevuta);
    await archivio().salva(percorso, JPEG, "image/jpeg");
    const { id } = await confermaCaricamento(tecnico, ricevuta);
    // La risposta della prima conferma si è persa e intanto il tecnico è stato tolto dal cantiere:
    // non rilegge più la scheda e il suo insert fallisce per le policy, non per il doppione.
    const assegnazione = [CANTIERI.a, UTENTI.tecnico];
    await pg.query("delete from public.cantieri_assegnazioni where cantiere_id = $1 and utente_id = $2", assegnazione);
    try {
      await expect(confermaCaricamento(tecnico, ricevuta)).rejects.toThrow("Non hai il permesso");
      expect(await schede(id)).toBe(1);
      // Prima della correzione il file si toglieva e la scheda restava con il link rotto.
      expect(sulDisco(percorso)).toBe(true);
      // Anche se intanto la scheda è stata tolta a mano dal database: il registro la ricorda e il
      // file resta, come per la pulizia notturna (si guarda prima di decidere).
      await pg.query("delete from public.documenti where id = $1", [id]);
      await expect(confermaCaricamento(tecnico, ricevuta)).rejects.toThrow("Non hai il permesso");
      expect(sulDisco(percorso)).toBe(true);
    } finally {
      await pg.query("insert into public.cantieri_assegnazioni (cantiere_id, utente_id, ruolo) values ($1, $2, 'tecnico')", assegnazione);
    }
  });

  it("un file che non passa i controlli si toglie dall'archivio, come prima", async () => {
    const { ricevuta, percorso } = await mandato("finta.jpg", new TextEncoder().encode("non sono una foto"));
    await expect(confermaCaricamento(socio(), ricevuta)).rejects.toThrow();
    expect(sulDisco(percorso)).toBe(false);
    expect(await schede(leggiRicevuta(ricevuta)?.id ?? "")).toBe(0);
  });
});

describe("pulizia notturna dei file mai confermati", () => {
  const vecchio = "now() - interval '2 days'";

  async function oggetto(nome: string, quando = vecchio, bucket = "archivio"): Promise<void> {
    await pg.query(`insert into storage.objects (bucket_id, name, created_at) values ($1, $2, ${quando})`, [bucket, nome]);
  }

  it("toglie solo i file mandati, mai confermati e vecchi di un giorno; la chiede solo il servizio", async () => {
    await pg.query("insert into storage.buckets (id, name) values ('altro', 'altro') on conflict do nothing");
    // Mandato e mai confermato, due giorni fa: da togliere (c'è anche nella cartella locale).
    const orfano = await mandato("orfana.jpg");
    await oggetto(orfano.percorso);
    // Mandato un'ora fa: la conferma potrebbe ancora arrivare (o il link essere ancora buono).
    await oggetto(`sopralluoghi/${randomUUID()}/${randomUUID()}/recente.jpg`, "now() - interval '1 hour'");
    // Confermato: la scheda c'è.
    const confermato = await mandato("confermata.jpg");
    await confermaCaricamento(socio(), confermato.ricevuta);
    await oggetto(confermato.percorso);
    // La scheda c'era ed è stata tolta a mano dal database: il registro lo ricorda, il file resta.
    const tolto = randomUUID();
    const percorsoTolto = `beni/${BENI.mercato}/${tolto}/tolta.jpg`;
    await comeEConferma(
      pg,
      "admin",
      `insert into public.documenti (id, titolo, tipo, percorso, nome_file, mime, dimensione, impronta, bene_id)
       values ($1, 'Foto tolta a mano', 'foto', $2, 'tolta.jpg', 'image/jpeg', 16, repeat('e', 64), $3)`,
      [tolto, percorsoTolto, BENI.mercato],
    );
    await pg.query("delete from public.documenti where id = $1", [tolto]);
    await oggetto(percorsoTolto);
    // Fuori dai documenti: un altro bucket, un percorso che non è di un documento.
    await oggetto(`beni/${randomUUID()}/${randomUUID()}/altro-bucket.jpg`, vecchio, "altro");
    await oggetto("varie/appunti.txt");

    const elenco = "select percorso from public.file_mai_confermati(100)";
    expect((await come<{ percorso: string }>(pg, "servizio", elenco)).righe).toEqual([{ percorso: orfano.percorso }]);
    expect((await come(pg, "servizio", "select percorso from public.file_mai_confermati(0)")).righe).toEqual([]);
    for (const chi of ["admin", "socio", "anon"] as const) {
      expect((await come(pg, chi, elenco)).codice, chi).toBe("42501");
    }

    // Il server li toglie dall'archivio (qui la cartella locale): l'orfano sì, il confermato no.
    const finto = { elimina: vi.fn(async () => {}) };
    expect(await togliFileMaiConfermati(finto)).toBe(1);
    expect(finto.elimina).toHaveBeenCalledWith([orfano.percorso]);
    expect(sulDisco(orfano.percorso)).toBe(true);
    expect(await togliFileMaiConfermati()).toBe(1);
    expect(sulDisco(orfano.percorso)).toBe(false);
    expect(sulDisco(confermato.percorso)).toBe(true);
  });
});
