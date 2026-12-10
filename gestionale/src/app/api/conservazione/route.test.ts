// La pulizia notturna (src/app/api/conservazione/route.ts) con un database e un archivio finti:
// senza il segreto del cron non fa niente; con il segreto applica la conservazione e toglie i file
// mandati e mai confermati (togliFileMaiConfermati, quella vera), e dice quanti; se l'archivio non
// risponde l'esito dice «non_riuscito» senza far fallire il resto, con una riga nei log che non
// porta i percorsi (cioè i nomi dei file).
import { afterEach, beforeEach, describe, expect, it, vi, type MockInstance } from "vitest";
import { GET } from "./route";

const finto = vi.hoisted(() => ({
  /** I file che il database dice mai confermati. */
  percorsi: [] as string[],
  /** Se c'è, applica_conservazione() fallisce con questo errore. */
  guastoDatabase: null as Error | null,
  identita: [] as unknown[],
  elimina: null as unknown as ReturnType<typeof vi.fn<(percorsi: string[]) => Promise<void>>>,
}));

vi.mock("@/server/db", async (originale) => {
  const vero = await originale<typeof import("@/server/db")>();
  return {
    ...vero,
    db: async () => ({
      come: async (identita: unknown, lavoro: (tx: unknown) => Promise<unknown>) => {
        finto.identita.push(identita);
        return lavoro({
          una: async () => {
            if (finto.guastoDatabase) throw finto.guastoDatabase;
            return { esito: { richieste_tolte: 2 } };
          },
          righe: async () => finto.percorsi.map((percorso) => ({ percorso })),
        });
      },
    }),
  };
});

vi.mock("@/server/archivio", async (originale) => {
  const vero = await originale<typeof import("@/server/archivio")>();
  return { ...vero, archivio: () => ({ elimina: finto.elimina }) };
});

const SEGRETO = "segreto-finto-del-cron-lungo-almeno-32-caratteri";
const ORFANO = "sopralluoghi/50000000-0000-4000-8000-000000000001/60000000-0000-4000-8000-000000000001/carta-identita-mario-finto.jpg";
const ALTRO = "beni/50000000-0000-4000-8000-000000000002/60000000-0000-4000-8000-000000000002/cantina.jpg";

const chiamata = (autorizzazione = `Bearer ${SEGRETO}`) =>
  GET(new Request("http://localhost:3000/api/conservazione", { headers: { authorization: autorizzazione } }));

let errori: MockInstance<typeof console.error>;

beforeEach(() => {
  vi.stubEnv("CRON_SECRET", SEGRETO);
  finto.percorsi = [];
  finto.guastoDatabase = null;
  finto.identita = [];
  finto.elimina = vi.fn(async (_percorsi: string[]) => {});
  errori = vi.spyOn(console, "error").mockImplementation(() => {});
});

afterEach(() => {
  vi.unstubAllEnvs();
  errori.mockRestore();
});

describe("pulizia di conservazione", () => {
  it("senza il segreto giusto risponde come un indirizzo che non esiste e non tocca niente", async () => {
    const risposta = await chiamata("Bearer segreto-sbagliato-ma-lungo-almeno-32-caratteri");
    expect(risposta.status).toBe(404);
    expect(finto.identita).toEqual([]);
    expect(finto.elimina).not.toHaveBeenCalled();
  });

  it("toglie i file mandati e mai confermati e dice quanti, accanto all'esito della conservazione", async () => {
    finto.percorsi = [ORFANO, ALTRO];
    const risposta = await chiamata();
    expect(risposta.status).toBe(200);
    expect(risposta.headers.get("cache-control")).toBe("no-store");
    expect(await risposta.json()).toEqual({ stato: "fatto", esito: { richieste_tolte: 2, fileMaiConfermati: 2 } });
    expect(finto.elimina).toHaveBeenCalledWith([ORFANO, ALTRO]);
    // Tutto col ruolo di servizio: la conservazione e l'elenco dei file.
    expect(finto.identita).toHaveLength(2);
    for (const identita of finto.identita) expect(identita).toMatchObject({ tipo: "servizio" });
    expect(errori).not.toHaveBeenCalled();
  });

  it("nessun file da togliere: zero, e l'archivio non si chiama", async () => {
    const risposta = await chiamata();
    expect((await risposta.json()).esito.fileMaiConfermati).toBe(0);
    expect(finto.elimina).not.toHaveBeenCalled();
  });

  it("l'archivio che non risponde: «non_riuscito» senza 500, e una riga nei log senza i percorsi", async () => {
    finto.percorsi = [ORFANO];
    finto.elimina = vi.fn(async (percorsi: string[]) => {
      throw new TypeError(`archivio finto che non risponde: ${percorsi.join(", ")}`);
    });
    const risposta = await chiamata();
    expect(risposta.status).toBe(200);
    expect(await risposta.json()).toEqual({ stato: "fatto", esito: { richieste_tolte: 2, fileMaiConfermati: "non_riuscito" } });
    expect(errori).toHaveBeenCalledTimes(1);
    const riga = errori.mock.calls[0]?.map(String).join(" ") ?? "";
    expect(riga).toContain("[conservazione]");
    expect(riga).toContain("TypeError");
    expect(riga).not.toContain("mario");
    expect(riga).not.toContain("sopralluoghi/");
  });

  it("se la conservazione del database fallisce: 500, e i file non si toccano", async () => {
    finto.percorsi = [ORFANO];
    finto.guastoDatabase = new Error("database finto che non risponde");
    const risposta = await chiamata();
    expect(risposta.status).toBe(500);
    expect(await risposta.json()).toEqual({ stato: "non_riuscito" });
    expect(finto.elimina).not.toHaveBeenCalled();
  });
});
