// I campi della password nuova (dopo l'invito o il link di recupero, e in Sicurezza) non lasciano
// scrivere più di quanto il server accetta: il testo d'aiuto dice «da 12 a 72 caratteri», e con
// maxLength 128 si potevano scrivere password che il server poi rifiutava. Il limite vero, in byte,
// resta sul server (MASSIMO_BYTE in src/server/auth/password.ts).
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { MASSIMO_BYTE } from "@/server/auth/password";
import { ModuloCambioPassword } from "../(interno)/sicurezza/ModuloCambioPassword";
import { ModuloPassword } from "./ModuloPassword";

/** Per ogni campo password del modulo disegnato: nome, autocomplete, minlength e maxlength. */
function campiPassword(html: string): { nome: string; completamento: string; minimo: string | null; massimo: string | null }[] {
  return [...html.matchAll(/<input[^>]*type="password"[^>]*>/g)].map(([tag]) => ({
    nome: /name="([^"]+)"/.exec(tag)?.[1] ?? "",
    completamento: /autoComplete="([^"]+)"/i.exec(tag)?.[1] ?? "",
    minimo: /minLength="(\d+)"/i.exec(tag)?.[1] ?? null,
    massimo: /maxLength="(\d+)"/i.exec(tag)?.[1] ?? null,
  }));
}

const azione = async () => ({});

describe("campi della password nuova", () => {
  it("dopo l'invito o il recupero: password e conferma da 12 a 72 caratteri", () => {
    const html = renderToStaticMarkup(createElement(ModuloPassword, { azione, pulsante: "Salva ed entra", email: "persona@esempio.test" }));
    expect(campiPassword(html)).toEqual([
      { nome: "password", completamento: "new-password", minimo: "12", massimo: String(MASSIMO_BYTE) },
      { nome: "conferma", completamento: "new-password", minimo: "12", massimo: String(MASSIMO_BYTE) },
    ]);
  });

  it("in Sicurezza: la nuova e la conferma fino a 72; la password attuale resta più lunga (può essere di prima delle regole)", () => {
    const html = renderToStaticMarkup(createElement(ModuloCambioPassword, { email: "persona@esempio.test" }));
    expect(campiPassword(html)).toEqual([
      { nome: "attuale", completamento: "current-password", minimo: null, massimo: "128" },
      { nome: "password", completamento: "new-password", minimo: "12", massimo: String(MASSIMO_BYTE) },
      { nome: "conferma", completamento: "new-password", minimo: "12", massimo: String(MASSIMO_BYTE) },
    ]);
  });
});
