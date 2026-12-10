// «Esci» (src/app/esci/route.ts): chiude la sessione, chiede al browser di buttare cache, cookie e
// memoria del sito (Clear-Site-Data, ASVS V14.3.1) e porta all'accesso. Con ovunque=1 (Sicurezza,
// «Esci da tutti i dispositivi») chiude tutte le sessioni, con la stessa pulizia. Con una GET non
// esce nessuno.
import { beforeEach, describe, expect, it, vi } from "vitest";
import { GET, POST } from "./route";

const uscite = vi.hoisted(() => ({ qui: 0, ovunque: 0 }));
vi.mock("@/server/auth/accesso", () => ({
  esci: async () => {
    uscite.qui++;
  },
  esciOvunque: async () => {
    uscite.ovunque++;
  },
}));

beforeEach(() => {
  uscite.qui = 0;
  uscite.ovunque = 0;
});

/** Un modulo HTML mandato con POST, come lo manda il browser. */
function modulo(campi: Record<string, string>): Request {
  return new Request("http://localhost:3000/esci", {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams(campi).toString(),
  });
}

describe("uscita", () => {
  it("POST: sessione chiusa, browser pulito, accesso con l'esito", async () => {
    const risposta = await POST(new Request("http://localhost:3000/esci", { method: "POST" }));
    expect(uscite).toEqual({ qui: 1, ovunque: 0 });
    expect(risposta.status).toBe(303);
    expect(risposta.headers.get("location")).toBe("http://localhost:3000/accesso?esito=uscito");
    expect(risposta.headers.get("clear-site-data")).toBe('"cache", "cookies", "storage"');
  });

  it("POST con ovunque=1 (Sicurezza): tutte le sessioni chiuse, e anche questo browser pulito", async () => {
    const risposta = await POST(modulo({ ovunque: "1" }));
    expect(uscite).toEqual({ qui: 0, ovunque: 1 });
    expect(risposta.status).toBe(303);
    expect(risposta.headers.get("location")).toBe("http://localhost:3000/accesso?esito=uscito-ovunque");
    expect(risposta.headers.get("clear-site-data")).toBe('"cache", "cookies", "storage"');
  });

  it("un modulo senza ovunque, o con un altro valore, esce solo da qui", async () => {
    const moduli: Record<string, string>[] = [{}, { ovunque: "0" }, { ovunque: "si" }];
    for (const campi of moduli) {
      uscite.qui = 0;
      const risposta = await POST(modulo(campi));
      expect(uscite, JSON.stringify(campi)).toEqual({ qui: 1, ovunque: 0 });
      expect(risposta.headers.get("location")).toBe("http://localhost:3000/accesso?esito=uscito");
    }
  });

  it("GET (un collegamento aperto da un'altra pagina): nessuna uscita", () => {
    const risposta = GET(new Request("http://localhost:3000/esci"));
    expect(uscite).toEqual({ qui: 0, ovunque: 0 });
    expect(risposta.headers.get("location")).toBe("http://localhost:3000/");
    expect(risposta.headers.get("clear-site-data")).toBeNull();
  });
});
