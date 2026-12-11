import { describe, expect, it } from "vitest";
import { legameAttuale, legameDi, opzioniLegami, opzioniTipi, valoriDaScheda, valoriNuovi, type ScadenzaDaModificare } from "./opzioni";

const O1 = "00000000-0000-4000-8000-000000000001";
const C1 = "00000000-0000-4000-8000-000000000002";
const B1 = "00000000-0000-4000-8000-000000000003";

const scelte = {
  operazioni: [{ id: O1, codice: "OP-001", nome: "Operazione Esempio" }],
  cantieri: [{ id: C1, codice: "CA-001", nome: "Cantiere Prova" }],
  beni: [],
};

const scheda: ScadenzaDaModificare = {
  id: "00000000-0000-4000-8000-000000000009",
  titolo: "Rata finta",
  data: "2027-01-15",
  tipo: "pagamento",
  importo: 1250.5,
  note: null,
  operazione_id: null,
  operazione_codice: null,
  operazione_nome: null,
  cantiere_id: null,
  cantiere_codice: null,
  cantiere_nome: null,
  bene_id: B1,
  bene_codice: "IMM-009",
  bene_nome: "Casa Finta",
};

describe("scelte del modulo delle scadenze", () => {
  it("i tipi con il loro nome", () => {
    expect(opzioniTipi().map((o) => o.etichetta)).toEqual(["Pagamento", "Incasso", "Fisco", "Documento", "Appuntamento", "Altro"]);
  });

  it("«Riguarda» in gruppi, senza i gruppi vuoti; il legame attuale non si perde", () => {
    const gruppi = opzioniLegami(scelte);
    expect(gruppi.map((g) => g.gruppo)).toEqual(["Operazioni", "Cantieri"]);
    expect(gruppi[0]?.opzioni[0]).toEqual({ valore: `operazione:${O1}`, etichetta: "OP-001 · Operazione Esempio" });
    const attuale = legameAttuale(scheda);
    expect(attuale).toEqual({ valore: `bene:${B1}`, etichetta: "IMM-009 · Casa Finta" });
    expect(opzioniLegami(scelte, attuale)[0]).toEqual({ gruppo: "Attuale", opzioni: [attuale] });
    // Già tra le scelte: niente doppione.
    expect(opzioniLegami(scelte, { valore: `cantiere:${C1}`, etichetta: "x" }).map((g) => g.gruppo)).toEqual(["Operazioni", "Cantieri"]);
  });

  it("il legame di una scheda: prima l'operazione, poi il cantiere, poi l'immobile", () => {
    expect(legameDi({ operazione_id: O1, cantiere_id: C1, bene_id: B1 })).toBe(`operazione:${O1}`);
    expect(legameDi({ operazione_id: null, cantiere_id: C1, bene_id: B1 })).toBe(`cantiere:${C1}`);
    expect(legameDi({ operazione_id: null, cantiere_id: null, bene_id: null })).toBe("");
  });

  it("i valori da correggere: importo all'italiana, note vuote", () => {
    expect(valoriDaScheda(scheda)).toEqual({
      id: scheda.id,
      titolo: "Rata finta",
      data: "2027-01-15",
      tipo: "pagamento",
      importo: "1.250,5",
      legame: `bene:${B1}`,
      note: "",
    });
  });

  it("una scadenza nuova dall'indirizzo: solo valori validi", () => {
    const gruppi = opzioniLegami(scelte);
    expect(valoriNuovi({ data: "2027-02-01", tipo: "fiscale", legame: `OPERAZIONE:${O1.toUpperCase()}` }, gruppi)).toMatchObject({
      data: "2027-02-01",
      tipo: "fiscale",
      legame: `operazione:${O1}`,
    });
    expect(valoriNuovi({ data: "2027-13-45", tipo: "asta_gara", legame: `bene:${B1}` }, gruppi)).toMatchObject({ data: "", tipo: "altro", legame: "" });
    expect(valoriNuovi({}, gruppi)).toEqual({ titolo: "", data: "", tipo: "altro", importo: "", legame: "", note: "" });
  });
});
