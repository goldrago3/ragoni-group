// I campi dei moduli: nomi che toccano il prototipo degli oggetti non passano (ASVS V15.3.6).
import { describe, expect, it } from "vitest";
import { z } from "zod";
import { campiDa, leggiModulo } from "./azioni";

function modulo(campi: [string, string][]): FormData {
  const dati = new FormData();
  for (const [nome, valore] of campi) dati.append(nome, valore);
  return dati;
}

describe("campiDa", () => {
  it("scarta __proto__, constructor e prototype e restituisce un oggetto senza prototipo", () => {
    const campi = campiDa(
      modulo([
        ["__proto__", "a"],
        ["__proto__", "b"],
        ["constructor", "c"],
        ["prototype", "d"],
        ["nome", "Persona Finta"],
        ["toString", "e"],
      ]),
    );
    expect(Object.getPrototypeOf(campi)).toBeNull();
    expect(Object.keys(campi)).toEqual(["nome", "toString"]);
    expect(campi.nome).toBe("Persona Finta");
    // «toString» è un campo come gli altri, non il metodo degli oggetti.
    expect(campi.toString).toBe("e");
    expect(Object.hasOwn(campi, "__proto__")).toBe(false);
    // Nessun oggetto del processo ha preso proprietà nuove.
    expect(({} as Record<string, unknown>).nome).toBeUndefined();
    expect(Object.prototype).not.toHaveProperty("nome");
  });

  it("tiene più valori con lo stesso nome come elenco e salta i campi nascosti di Next", () => {
    const campi = campiDa(
      modulo([
        ["categorie", "tecnico"],
        ["categorie", "impresa"],
        ["$ACTION_ID_abc", "x"],
      ]),
    );
    expect(campi).toEqual(Object.assign(Object.create(null), { categorie: ["tecnico", "impresa"] }));
  });
});

describe("leggiModulo", () => {
  it("funziona come prima con i campi senza prototipo, e i valori restano un oggetto normale", () => {
    const letto = leggiModulo(
      modulo([
        ["__proto__", "x"],
        ["nome", "Persona Finta"],
        ["password", "non torna indietro"],
      ]),
      z.object({ nome: z.string().min(1) }),
    );
    expect(letto).toEqual({ ok: true, dati: { nome: "Persona Finta" }, valori: { nome: "Persona Finta" } });
    if (!letto.ok) throw new Error("atteso un modulo valido");
    // I valori tornano al browser (React li serializza): oggetto normale, non senza prototipo.
    expect(Object.getPrototypeOf(letto.valori)).toBe(Object.prototype);
  });

  it("un campo «constructor» non arriva allo schema", () => {
    const letto = leggiModulo(modulo([["constructor", "x"]]), z.object({ constructor: z.string() }).strict());
    expect(letto.ok).toBe(false);
  });
});
