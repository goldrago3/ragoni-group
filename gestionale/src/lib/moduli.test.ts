import { describe, expect, it } from "vitest";
import { z } from "zod";
import { campo } from "./moduli";

const messaggio = (schema: z.ZodType, valore: unknown) => schema.safeParse(valore).error?.issues[0]?.message;

describe("campi dei moduli", () => {
  it("un testo vuoto è assente; obbligatorio dà il suo messaggio", () => {
    expect(campo.testo().parse("  ")).toBeUndefined();
    expect(campo.testo().parse(" Via Roma ")).toBe("Via Roma");
    expect(messaggio(campo.testo({ obbligatorio: "Scrivi l'indirizzo." }), "")).toBe("Scrivi l'indirizzo.");
    expect(messaggio(campo.testo({ obbligatorio: "Scrivi l'indirizzo." }), undefined)).toBe("Scrivi l'indirizzo.");
    expect(messaggio(campo.testo({ massimo: 3 }), "abcd")).toBe("Al massimo 3 caratteri.");
  });

  it("gli importi si leggono come li scrive una persona, al centesimo", () => {
    expect(campo.importo().parse("185.000")).toBe(185000);
    expect(campo.importo().parse("1.250,505")).toBe(1250.51);
    expect(campo.importo().parse("€ 3.000")).toBe(3000);
    expect(campo.importo().parse("")).toBeUndefined();
    expect(messaggio(campo.importo(), "-5")).toBe("Il valore minimo è 0.");
    expect(messaggio(campo.importo(), "abc")).toMatch(/Scrivi un importo/);
    expect(messaggio(campo.importo({ obbligatorio: "Scrivi il prezzo." }), "")).toBe("Scrivi il prezzo.");
  });

  it("le percentuali diventano frazioni", () => {
    expect(campo.percentuale().parse("3,66")).toBeCloseTo(0.0366, 10);
    expect(campo.percentuale().parse("25")).toBe(0.25);
    expect(messaggio(campo.percentuale(), "120")).toBe("La percentuale va da 0 a 100.");
  });

  it("interi, date, caselle, scelte, link ed email", () => {
    expect(campo.intero().parse("3")).toBe(3);
    expect(messaggio(campo.intero(), "2,5")).toMatch(/intero/);
    expect(campo.data().parse("2026-03-01")).toBe("2026-03-01");
    expect(messaggio(campo.data(), "01/03/2026")).toBe("Scrivi una data valida.");
    expect(campo.casella().parse("on")).toBe(true);
    expect(campo.casella().parse(undefined)).toBe(false);
    expect(campo.scelta(["acquisto", "cessione"] as const).parse("acquisto")).toBe("acquisto");
    expect(messaggio(campo.scelta(["acquisto"] as const), "altro")).toBe("Scegli uno dei valori dell'elenco.");
    expect(campo.link().parse(" https://esempio.it/annuncio/1 ")).toBe("https://esempio.it/annuncio/1");
    expect(messaggio(campo.link(), "javascript:alert(1)")).toMatch(/https/);
    expect(messaggio(campo.email(), "non-email")).toMatch(/email valida/);
  });
});
