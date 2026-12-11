// Le regole pure dell'archivio: chi vede un documento, il legame scelto per il caricamento, i
// filtri dell'indirizzo e il peso dei file. Dati finti.
import { describe, expect, it } from "vitest";
import { daConservare, dataValida, idValido, indirizzoDocumentiDaTogliere, leggiLegameDocumento, pesoFile } from "./tipi";
import { chiLoVede, type DocumentoPerVisibilita } from "./visibilita";

const ID = "00000000-0000-4000-8000-000000000001";

const base: DocumentoPerVisibilita = {
  tipo: "altro",
  visibile_cliente: false,
  visibile_investitori: false,
  visibile_collaboratori: false,
  operazione_id: null,
  operazione_codice: null,
  cantiere_id: null,
  cantiere_codice: null,
  contatto_id: null,
  contatto_nome: null,
};

describe("chi vede un documento", () => {
  it("senza caselle: solo gli interni", () => {
    expect(chiLoVede(base)).toEqual({ vedono: ["L'amministratore e i soci."], avvisi: [], soloInterni: true });
  });

  it("i documenti d'identità solo l'amministratore, qualunque casella", () => {
    const esito = chiLoVede({ ...base, tipo: "identita", visibile_cliente: true, visibile_investitori: true, cantiere_id: ID, operazione_id: ID });
    expect(esito.vedono).toEqual(["Solo l'amministratore: è un documento d'identità."]);
    expect(esito.soloInterni).toBe(true);
  });

  it("collaboratori e cliente passano dal cantiere", () => {
    const esito = chiLoVede({ ...base, visibile_collaboratori: true, visibile_cliente: true, cantiere_id: ID, cantiere_codice: "CA-001" });
    expect(esito.vedono).toEqual([
      "L'amministratore e i soci.",
      "I collaboratori assegnati al cantiere CA-001.",
      "Il cliente del cantiere CA-001, nella sua area.",
    ]);
    expect(esito.soloInterni).toBe(false);
  });

  it("segnato per il cliente senza cantiere: lo dice", () => {
    const esito = chiLoVede({ ...base, visibile_cliente: true, visibile_collaboratori: true });
    expect(esito.vedono).toEqual(["L'amministratore e i soci."]);
    expect(esito.avvisi).toHaveLength(1);
    expect(esito.avvisi[0]).toContain("legalo a un cantiere");
  });

  it("investitori: dell'operazione, di una persona sola, o di nessuno", () => {
    const operazione = { ...base, visibile_investitori: true, operazione_id: ID, operazione_codice: "OP-001" };
    expect(chiLoVede(operazione).vedono[1]).toBe("Gli investitori dell'operazione OP-001, nella loro area.");
    expect(chiLoVede({ ...operazione, contatto_id: ID, contatto_nome: "Investitore Finto" }).vedono[1]).toBe(
      "Solo Investitore Finto tra gli investitori dell'operazione OP-001, nella sua area.",
    );
    expect(chiLoVede({ ...base, visibile_investitori: true, contatto_id: ID, contatto_nome: "Investitore Finto" }).vedono[1]).toBe(
      "Investitore Finto, se è un investitore, nella sua area.",
    );
    expect(chiLoVede({ ...base, visibile_investitori: true }).avvisi[0]).toContain("nessun investitore lo vede");
  });
});

describe("legame del caricamento", () => {
  it("legge i quattro legami e scarta il resto", () => {
    expect(leggiLegameDocumento(`bene:${ID}`)).toEqual({ prefisso: "bene", id: ID, campo: { beneId: ID } });
    expect(leggiLegameDocumento(`persona:${ID}`)?.campo).toEqual({ contattoId: ID });
    expect(leggiLegameDocumento(`cantiere:${ID.toUpperCase()}`)?.campo).toEqual({ cantiereId: ID });
    expect(leggiLegameDocumento(undefined)).toBeNull();
    expect(leggiLegameDocumento(`fattura:${ID}`)).toBeNull();
    expect(leggiLegameDocumento("bene:non-un-id")).toBeNull();
  });
});

describe("filtri dell'indirizzo", () => {
  it("date vere soltanto", () => {
    expect(dataValida("2026-02-28")).toBe("2026-02-28");
    expect(dataValida("2026-02-30")).toBeUndefined();
    expect(dataValida("28/02/2026")).toBeUndefined();
    expect(dataValida(undefined)).toBeUndefined();
  });

  it("dalla cancellazione dei dati si arriva all'archivio della persona, con la scelta dei documenti da togliere", () => {
    const id = "00000000-0000-4000-8000-0000000000aa";
    const indirizzo = new URL(indirizzoDocumentiDaTogliere(id), "https://gestionale.esempio.test");
    // I nomi che la pagina dell'archivio legge: ?persona= (filtro, solo interni) ed elimina=1.
    expect(indirizzo.pathname).toBe("/documenti");
    expect(indirizzo.searchParams.get("persona")).toBe(id);
    expect(indirizzo.searchParams.get("elimina")).toBe("1");
    expect(idValido(indirizzo.searchParams.get("persona") ?? undefined)).toBe(id);
  });

  it("id validi soltanto", () => {
    expect(idValido(ID.toUpperCase())).toBe(ID);
    expect(idValido("1; drop table")).toBeUndefined();
  });
});

describe("peso dei file", () => {
  it("kB, MB e GB all'italiana", () => {
    expect(pesoFile(0)).toBe("0 kB");
    expect(pesoFile(100)).toBe("1 kB");
    expect(pesoFile(850 * 1024)).toBe("850 kB");
    expect(pesoFile(12.4 * 1024 * 1024)).toBe("12,4 MB");
    expect(pesoFile(2 * 1024 * 1024 * 1024)).toBe("2,0 GB");
  });
});

describe("documenti da conservare", () => {
  it("fatture, ricevute e contratti partono non spuntati nella cancellazione insieme", () => {
    expect(daConservare("fattura")).toBe(true);
    expect(daConservare("rogito")).toBe(true);
    expect(daConservare("identita")).toBe(false);
    expect(daConservare("foto")).toBe(false);
  });
});
