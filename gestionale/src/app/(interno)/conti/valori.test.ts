// Le piccole funzioni delle pagine del modulo conti: il numero della prossima versione, gli
// immobili per le tendine e la zona dell'immobile tra quelle dei parametri del max veloce.
import { describe, expect, it } from "vitest";
import { etichettaBene, opzioniBeni, prossimeVersioni, zonaDeiParametri } from "./valori";

describe("prossimeVersioni", () => {
  it("parte da 1 e segue l'ultima versione di ogni tipo; il max veloce non conta", () => {
    expect(prossimeVersioni([])).toEqual({ preventivo: 1, definitivo: 1 });
    expect(
      prossimeVersioni([
        { tipo: "preventivo", versione: 1 },
        { tipo: "preventivo", versione: 3 },
        { tipo: "definitivo", versione: 1 },
        { tipo: "veloce", versione: 7 },
      ]),
    ).toEqual({ preventivo: 4, definitivo: 2 });
  });
});

describe("opzioniBeni", () => {
  it("raggruppa per canale, nell'ordine di sempre, e per codice", () => {
    const beni = [
      { id: "b3", codice: "AS-002", nome: "Borgo Finto - Via Inventata 3", canale: "asta" },
      { id: "b1", codice: "ML-010", nome: "Comune Prova - Via Finta 10", canale: "mercato" },
      { id: "b2", codice: "ML-002", nome: "Comune Prova - Via Finta 2", canale: "mercato" },
      { id: "b4", codice: "XX-001", nome: "Altro Esempio", canale: "sconosciuto" },
      { id: "b5", codice: "RR-001", nome: "Cliente Esempio - Via di Prova 1", canale: "cliente" },
    ];
    const gruppi = opzioniBeni(beni);
    expect(gruppi.map((gruppo) => gruppo.gruppo)).toEqual(["Mercato libero", "Aste", "Clienti Renovation", "sconosciuto"]);
    expect(gruppi[0]?.opzioni).toEqual([
      { valore: "b2", etichetta: "ML-002 · Comune Prova - Via Finta 2" },
      { valore: "b1", etichetta: "ML-010 · Comune Prova - Via Finta 10" },
    ]);
    expect(opzioniBeni([])).toEqual([]);
    expect(etichettaBene({ codice: "ML-031", nome: "Città Esempio - Via delle Prove 1" })).toBe("ML-031 · Città Esempio - Via delle Prove 1");
  });
});

describe("zonaDeiParametri", () => {
  const USCITE = { Centro: 1, "Zona Nord": 2 };

  it("trova la zona senza badare a maiuscole e spazi", () => {
    expect(zonaDeiParametri("centro", USCITE)).toBe("Centro");
    expect(zonaDeiParametri("  zona   nord ", USCITE)).toBe("Zona Nord");
  });

  it("vuoto se l'immobile non ha zona o se la sua non è nei parametri", () => {
    expect(zonaDeiParametri(null, USCITE)).toBe("");
    expect(zonaDeiParametri("   ", USCITE)).toBe("");
    expect(zonaDeiParametri("Marina Inventata", USCITE)).toBe("");
    expect(zonaDeiParametri("constructor", USCITE)).toBe("");
  });
});
