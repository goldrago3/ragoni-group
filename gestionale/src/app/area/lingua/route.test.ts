// Cambio della lingua dell'area (src/app/area/lingua/route.ts): scrive solo per un investitore o un
// cliente pronto, solo se la richiesta parte dalle nostre pagine, e torna sempre dentro l'area con
// un rimando relativo. Con un indirizzo assoluto costruito dalla richiesta, in sviluppo il ritorno
// finiva su «localhost» invece che su 127.0.0.1, senza i cookie: l'hanno trovato le prove nel
// browser. Chi entra e il database sono simulati.
import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { comeUtente, utenteCorrente, type Utente } from "@/server/contesto";
import { GET } from "./route";

vi.mock("@/server/contesto", () => ({ comeUtente: vi.fn(), utenteCorrente: vi.fn() }));
vi.mock("@/server/db", () => ({ sql: vi.fn() }));

const IVO: Utente = {
  id: "20000000-0000-4000-8000-000000000009",
  email: "investitore@esempio.test",
  nome: "Ivo Investitore Esempio",
  ruolo: "investitore",
  lingua: "it",
  contattoId: "10000000-0000-4000-8000-000000000009",
  aal: "aal1",
  mfaAttiva: false,
  sessioneId: "sessione-prova",
  identita: { tipo: "utente", utenteId: "20000000-0000-4000-8000-000000000009", aal: "aal1", mfaAttiva: false, canale: "web" },
  eAdmin: false,
};

/** Il collegamento della lingua, aperto da `sito` (Sec-Fetch-Site; null se il browser non lo manda). */
function collegamento(cerca: string, sito: string | null = "same-origin", host = "localhost:3000"): NextRequest {
  const intestazioni = new Headers();
  if (sito !== null) intestazioni.set("sec-fetch-site", sito);
  return new NextRequest(`http://${host}/area/lingua?${cerca}`, { headers: intestazioni });
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(utenteCorrente).mockResolvedValue(IVO);
});

describe("cambio della lingua dell'area", () => {
  it("dalle nostre pagine: salva la lingua e torna alla pagina di prima con un percorso, non un indirizzo", async () => {
    for (const host of ["localhost:3000", "127.0.0.1:3107", "app.esempio.test"]) {
      vi.mocked(comeUtente).mockClear();
      const risposta = await GET(collegamento("lingua=en&torna=/area/profilo", "same-origin", host));
      expect(comeUtente, host).toHaveBeenCalledTimes(1);
      expect(risposta.status).toBe(303);
      expect(risposta.headers.get("location"), host).toBe("/area/profilo");
    }
  });

  it("scritto a mano (none) o da un browser che non manda l'intestazione: salva lo stesso", async () => {
    for (const sito of ["none", null]) {
      vi.mocked(comeUtente).mockClear();
      await GET(collegamento("lingua=en&torna=/area", sito));
      expect(comeUtente, String(sito)).toHaveBeenCalledTimes(1);
    }
  });

  it("da un altro sito: non cambia niente, ma rimanda dentro l'area", async () => {
    for (const sito of ["cross-site", "same-site"]) {
      const risposta = await GET(collegamento("lingua=en&torna=/area/documenti", sito));
      expect(risposta.headers.get("location")).toBe("/area/documenti");
    }
    expect(comeUtente).not.toHaveBeenCalled();
  });

  it("il ritorno resta sempre dentro l'area", async () => {
    const casi: [string, string][] = [
      ["torna=/area/movimenti", "/area/movimenti"],
      ["torna=/mercato", "/area"],
      ["torna=//altro.esempio.test/area", "/area"],
      ["torna=https://altro.esempio.test/area", "/area"],
      ["torna=/areale", "/area"],
      ["", "/area"],
    ];
    for (const [cerca, atteso] of casi) {
      const risposta = await GET(collegamento(`lingua=en&${cerca}`));
      expect(risposta.headers.get("location"), cerca).toBe(atteso);
    }
  });

  it("niente scrittura con la stessa lingua, una lingua sconosciuta o nessuna lingua", async () => {
    for (const cerca of ["lingua=it", "lingua=fr", "lingua=", ""]) {
      await GET(collegamento(`${cerca}&torna=/area`));
    }
    expect(comeUtente).not.toHaveBeenCalled();
  });

  it("niente scrittura per chi non è investitore o cliente, per chi non è entrato e per chi deve ancora dare il codice", async () => {
    const persone: (Utente | null)[] = [
      { ...IVO, ruolo: "amministratore", eAdmin: true },
      { ...IVO, ruolo: "socio" },
      { ...IVO, ruolo: "collaboratore" },
      null,
      { ...IVO, mfaAttiva: true, aal: "aal1" },
    ];
    for (const persona of persone) {
      vi.mocked(utenteCorrente).mockResolvedValueOnce(persona);
      const risposta = await GET(collegamento("lingua=en&torna=/area"));
      expect(risposta.headers.get("location")).toBe("/area");
    }
    expect(comeUtente).not.toHaveBeenCalled();

    // Con la seconda verifica fatta, invece, scrive.
    vi.mocked(utenteCorrente).mockResolvedValueOnce({ ...IVO, ruolo: "cliente", mfaAttiva: true, aal: "aal2" });
    await GET(collegamento("lingua=en&torna=/area"));
    expect(comeUtente).toHaveBeenCalledTimes(1);
  });
});
