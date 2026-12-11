// La pagina d'errore dell'area nella lingua della persona: il guscio le passa la lingua
// (FornitoreLinguaArea), perché Next la disegna nel browser senza i dati della pagina. Fuori dal
// guscio parla italiano e inglese insieme. Mai il messaggio tecnico dell'errore, solo il codice.
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { FornitoreLinguaArea } from "@/ui";
import ErroreArea from "./error";

const errore = Object.assign(new Error("dettaglio interno da non mostrare"), { digest: "1234567890" });

function disegna(lingua: "it" | "en" | null): string {
  const pagina = createElement(ErroreArea, { error: errore, retry: () => {} });
  return renderToStaticMarkup(lingua ? createElement(FornitoreLinguaArea, { lingua }, pagina) : pagina);
}

describe("pagina d'errore dell'area", () => {
  it("in inglese per chi ha scelto l'inglese", () => {
    const html = disegna("en");
    expect(html).toContain("The page did not load.");
    expect(html).toContain("Try again");
    expect(html).toContain("Please try again shortly.");
    expect(html).not.toContain("La pagina non si è aperta.");
  });

  it("in italiano per chi ha scelto l'italiano", () => {
    const html = disegna("it");
    expect(html).toContain("La pagina non si è aperta.");
    expect(html).toContain("Riprova");
    expect(html).not.toContain("The page did not load.");
  });

  it("fuori dal guscio, nelle due lingue con il loro lang", () => {
    const html = disegna(null);
    expect(html).toContain('<span lang="it">La pagina non si è aperta.</span>');
    expect(html).toContain('<span lang="en">The page did not load.</span>');
  });

  it("solo il codice dell'errore, mai il suo messaggio", () => {
    for (const lingua of ["it", "en", null] as const) {
      const html = disegna(lingua);
      expect(html).toContain("<code>1234567890</code>");
      expect(html).not.toContain("dettaglio interno");
    }
  });
});
