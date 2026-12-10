// «Esci» (src/app/esci/route.ts): chiude la sessione, chiede al browser di buttare cache, cookie e
// memoria del sito (Clear-Site-Data, ASVS V14.3.1) e porta all'accesso. Con una GET non esce nessuno.
import { beforeEach, describe, expect, it, vi } from "vitest";
import { GET, POST } from "./route";

const uscite = vi.hoisted(() => ({ quante: 0 }));
vi.mock("@/server/auth/accesso", () => ({
  esci: async () => {
    uscite.quante++;
  },
}));

beforeEach(() => {
  uscite.quante = 0;
});

describe("uscita", () => {
  it("POST: sessione chiusa, browser pulito, accesso con l'esito", async () => {
    const risposta = await POST(new Request("http://localhost:3000/esci", { method: "POST" }));
    expect(uscite.quante).toBe(1);
    expect(risposta.status).toBe(303);
    expect(risposta.headers.get("location")).toBe("http://localhost:3000/accesso?esito=uscito");
    expect(risposta.headers.get("clear-site-data")).toBe('"cache", "cookies", "storage"');
  });

  it("GET (un collegamento aperto da un'altra pagina): nessuna uscita", () => {
    const risposta = GET(new Request("http://localhost:3000/esci"));
    expect(uscite.quante).toBe(0);
    expect(risposta.headers.get("location")).toBe("http://localhost:3000/");
    expect(risposta.headers.get("clear-site-data")).toBeNull();
  });
});
