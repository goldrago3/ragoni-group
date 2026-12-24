// «/founder» (src/app/founder/route.ts): l'ingresso riservato porta alla pagina di accesso, sullo
// stesso dominio e senza portarsi dietro i parametri. Chi ha già la sessione viene poi mandato
// alla sua pagina d'inizio da /accesso (src/app/accesso/page.tsx); che l'indirizzo si apra anche
// senza sessione lo prova src/proxy.test.ts.
import { NextRequest } from "next/server";
import { describe, expect, it } from "vitest";
import { GET } from "./route";

describe("ingresso riservato", () => {
  it("porta all'accesso, sullo stesso dominio, senza cache", () => {
    const risposta = GET(new NextRequest("http://localhost:3000/founder"));
    expect(risposta.status).toBe(307);
    expect(risposta.headers.get("location")).toBe("http://localhost:3000/accesso");
    expect(risposta.headers.get("cache-control")).toContain("no-store");
  });

  it("non porta dietro i parametri: né una destinazione né un messaggio scelti da chi ha scritto il link", () => {
    const risposta = GET(new NextRequest("https://app.esempio.test/founder?da=https://altro.esempio.test&esito=uscito"));
    expect(risposta.headers.get("location")).toBe("https://app.esempio.test/accesso");
  });
});
