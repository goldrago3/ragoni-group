// Le intestazioni fisse di next.config.ts, che valgono anche per le risposte che il proxy non tocca
// (file statici, prefetch). La CSP qui deve avere solo frame-ancestors: dove c'è anche quella del
// proxy il browser le applica tutte e due, e qualunque altra direttiva toglierebbe il nonce agli script.
import { PHASE_DEVELOPMENT_SERVER } from "next/constants";
import { describe, expect, it } from "vitest";
import configurazione from "../next.config";

describe("intestazioni fisse", () => {
  it("su ogni percorso: frame-ancestors 'none' e nient'altro nella CSP, X-Frame-Options DENY", async () => {
    const regole = (await configurazione(PHASE_DEVELOPMENT_SERVER).headers?.()) ?? [];
    expect(regole.map((r) => r.source)).toEqual(["/:path*"]);
    const intestazioni = new Map(regole[0]?.headers.map((h) => [h.key.toLowerCase(), h.value]));
    expect(intestazioni.get("content-security-policy")).toBe("frame-ancestors 'none'");
    expect(intestazioni.get("x-frame-options")).toBe("DENY");
  });
});
