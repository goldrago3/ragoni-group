import { describe, expect, it } from "vitest";
import { codiceErrore } from "./errore-pagina";

describe("codiceErrore", () => {
  it("dà l'impronta di Next quando ha la forma attesa", () => {
    expect(codiceErrore(Object.assign(new Error("dettaglio interno"), { digest: "2817364519" }))).toBe("2817364519");
  });
  it("non mostra mai altro: niente impronta, impronta strana, valori che non sono errori", () => {
    expect(codiceErrore(new Error("dettaglio interno"))).toBeNull();
    expect(codiceErrore({ digest: "<script>" })).toBeNull();
    expect(codiceErrore({ digest: "x".repeat(65) })).toBeNull();
    expect(codiceErrore({ digest: 42 })).toBeNull();
    expect(codiceErrore("testo")).toBeNull();
    expect(codiceErrore(null)).toBeNull();
  });
});
