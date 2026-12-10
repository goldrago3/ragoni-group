// Prove delle regole pure della cassa (valori.ts e tipi.ts): quali campi chiede ogni tipo di
// movimento, le tendine dei salvadanai, i nomi, dove si torna dopo un comando, i filtri
// dall'indirizzo e le piccole regole dell'importazione degli estratti conto.
import { describe, expect, it } from "vitest";
import { leggiNumero } from "@/lib/formato";
import { CAMPI_COLONNA, CAMPI_MAPPATURA, chiaveLettura, codiceSeparatore, NOMI_CAMPI_IMPORTA, NOMI_SEPARATORI, SEPARATORI } from "./tipi";
import {
  campiPerTipo,
  dataDaFiltro,
  eUuid,
  eVoce,
  GRUPPI_VOCI,
  gruppiSalvadanai,
  letteraColonna,
  NOMI_TIPI,
  NOMI_VOCI,
  nomeSalvadanaio,
  ritornoCassa,
  testoImporto,
  TIPI_MOVIMENTO,
  tipoDaImporto,
  valoriDaRiga,
  VOCI,
  type OpzioneSalvadanaio,
} from "./valori";

describe("tipi e voci", () => {
  it("ogni tipo del motore ha il suo nome", () => {
    expect(Object.keys(NOMI_TIPI).sort()).toEqual([...TIPI_MOVIMENTO].sort());
  });

  it("i gruppi della tendina contengono ogni voce una volta sola", () => {
    const nei = GRUPPI_VOCI.flatMap((g) => g.voci);
    expect([...nei].sort()).toEqual([...VOCI].sort());
    expect(new Set(nei).size).toBe(nei.length);
    expect(Object.keys(NOMI_VOCI).sort()).toEqual([...VOCI].sort());
  });

  it("eVoce riconosce solo le voci del vincolo", () => {
    expect(eVoce("notaio")).toBe(true);
    expect(eVoce("Notaio")).toBe(false);
    expect(eVoce(null)).toBe(false);
  });
});

describe("campiPerTipo: il modulo mostra solo i campi del tipo", () => {
  it("spostamento: da quale e verso quale salvadanaio, niente voce né pagamento", () => {
    const c = campiPerTipo("spostamento", "persona", undefined);
    expect(c.verso).toBe(true);
    expect(c.voce).toBe(false);
    expect(c.pagamento).toBeNull();
    expect(c.persona).toBeNull();
    expect(c.etichettaSalvadanaio).toBe("Da quale salvadanaio");
  });

  it("spesa di un'operazione: dal conto, di tasca o non ancora pagata; di tasca chiede chi l'ha pagata", () => {
    const banca = campiPerTipo("spesa", "operazione", undefined);
    expect(banca.voce).toBe(true);
    expect(banca.verso).toBe(false);
    expect(banca.pagamento?.map((o) => o.valore)).toEqual(["banca", "tasca", "previsto"]);
    expect(banca.scelto).toBe("banca");
    expect(banca.persona).toBeNull();

    const tasca = campiPerTipo("spesa", "operazione", "tasca");
    expect(tasca.scelto).toBe("tasca");
    expect(tasca.persona?.etichetta).toBe("Chi l'ha pagata di tasca");
  });

  it("spesa di una persona: niente spesa di tasca (vale solo per le operazioni)", () => {
    const c = campiPerTipo("spesa", "persona", "tasca");
    expect(c.pagamento?.map((o) => o.valore)).toEqual(["banca", "previsto"]);
    expect(c.scelto).toBe("banca");
    expect(c.persona).toBeNull();
  });

  it("incasso: già incassato o da incassare, con la voce", () => {
    const c = campiPerTipo("incasso", "operazione", "previsto");
    expect(c.pagamento?.map((o) => o.valore)).toEqual(["banca", "previsto"]);
    expect(c.scelto).toBe("previsto");
    expect(c.voce).toBe(true);
  });

  it("versamento e restituzione: la persona, tranne sul salvadanaio di una persona", () => {
    expect(campiPerTipo("versamento", "operazione", undefined).persona?.etichetta).toBe("Chi versa");
    expect(campiPerTipo("restituzione", "generale", undefined).persona?.etichetta).toBe("A chi tornano i soldi");
    const suPersona = campiPerTipo("versamento", "persona", undefined);
    expect(suPersona.persona).toBeNull();
    expect(suPersona.personaDelSalvadanaio).toBe(true);
    expect(suPersona.pagamento).toBeNull();
    expect(suPersona.voce).toBe(false);
  });

  it("senza tipo non si chiede niente oltre ai campi comuni", () => {
    const c = campiPerTipo(undefined, undefined, undefined);
    expect([c.verso, c.voce, c.personaDelSalvadanaio]).toEqual([false, false, false]);
    expect(c.pagamento).toBeNull();
    expect(c.persona).toBeNull();
    expect(c.scelto).toBe("banca");
  });
});

describe("salvadanai: tendine e nomi", () => {
  const salvadanai: OpzioneSalvadanaio[] = [
    { id: "p1", tipo: "persona", nome: "Socio Esempio", attivo: true },
    { id: "o1", tipo: "operazione", nome: "ML-001 · Borgo Finto - Via Prova 1", attivo: true },
    { id: "o2", tipo: "operazione", nome: "ML-002 · Borgo Finto - Via Prova 2", attivo: false },
    { id: "g1", tipo: "generale", nome: "Spese della banca", attivo: true },
  ];

  it("a gruppi: operazioni, persone, generali; i chiusi solo se già usati", () => {
    const gruppi = gruppiSalvadanai(salvadanai);
    expect(gruppi.map((g) => g.gruppo)).toEqual(["Operazioni", "Persone", "Generali"]);
    expect(gruppi[0]?.opzioni.map((o) => o.valore)).toEqual(["o1"]);
    const conChiuso = gruppiSalvadanai(salvadanai, { includi: ["o2"] });
    expect(conChiuso[0]?.opzioni.map((o) => o.etichetta)).toEqual(["ML-001 · Borgo Finto - Via Prova 1", "ML-002 · Borgo Finto - Via Prova 2 (chiuso)"]);
  });

  it("l'arrivo di uno spostamento non offre il salvadanaio di partenza; i gruppi vuoti spariscono", () => {
    const gruppi = gruppiSalvadanai(salvadanai, { escludi: "p1" });
    expect(gruppi.map((g) => g.gruppo)).toEqual(["Operazioni", "Generali"]);
  });

  it("il nome: codice e nome dell'operazione, il nome in rubrica della persona, il nome scritto per gli altri", () => {
    expect(nomeSalvadanaio({ tipo: "operazione", nome: "Cantiere", operazione_codice: "ML-001", operazione_nome: "Borgo Finto - Via Prova 1" })).toBe(
      "ML-001 · Borgo Finto - Via Prova 1",
    );
    expect(nomeSalvadanaio({ tipo: "persona", nome: "Salvadanaio", contatto_nome: "Socio Esempio" })).toBe("Socio Esempio");
    expect(nomeSalvadanaio({ tipo: "generale", nome: "Spese della banca" })).toBe("Spese della banca");
    expect(nomeSalvadanaio({ tipo: "operazione", nome: "Senza codice" })).toBe("Senza codice");
  });
});

describe("dalla riga della banca al movimento", () => {
  it("entra un versamento, esce una spesa; l'importo senza segno, come lo vuole il campo", () => {
    expect(tipoDaImporto(1000)).toBe("versamento");
    expect(tipoDaImporto(-50)).toBe("spesa");
    const valori = valoriDaRiga({ data: "2026-03-02", importo: -12500.5, descrizione: "PAGAMENTO NOTAIO PROVA" });
    expect(valori).toMatchObject({ data: "2026-03-02", tipo: "spesa", descrizione: "PAGAMENTO NOTAIO PROVA" });
    expect(leggiNumero(valori.importo)).toBe(12500.5);
    expect(valoriDaRiga({ data: "2026-03-02", importo: 1, descrizione: "x".repeat(400) }).descrizione).toHaveLength(300);
  });

  it("testoImporto rimette un importo nel campo, vuoto se manca", () => {
    expect(leggiNumero(testoImporto(290000))).toBe(290000);
    expect(leggiNumero(testoImporto(0.5))).toBe(0.5);
    expect(testoImporto(null)).toBe("");
    expect(testoImporto(undefined)).toBe("");
  });
});

describe("ritornoCassa: dopo un comando si torna solo dentro la cassa", () => {
  it("accetta le pagine della cassa, con parametri e ancora", () => {
    expect(ritornoCassa("/cassa")).toBe("/cassa");
    expect(ritornoCassa("/cassa?salvadanaio=abc&pagina=2")).toBe("/cassa?salvadanaio=abc&pagina=2");
    expect(ritornoCassa("/cassa/estratti/abc?stato=da_abbinare#riga-1")).toBe("/cassa/estratti/abc?stato=da_abbinare#riga-1");
  });

  it("tutto il resto porta al ripiego: altri siti, altre pagine, trucchi", () => {
    for (const cattivo of [
      "https://esempio.invalid/cassa",
      "//esempio.invalid",
      "/cassa//esempio.invalid",
      "/cassaX",
      "/operazioni/1",
      "/cassa\\..\\x",
      "/cassa/\u0000",
      "cassa",
      `/cassa?${"a".repeat(300)}`,
      "",
      null,
      undefined,
    ]) {
      expect(ritornoCassa(cattivo, "/cassa/estratti")).toBe("/cassa/estratti");
    }
  });
});

describe("parametri dell'indirizzo", () => {
  it("eUuid", () => {
    expect(eUuid("6f1c2a52-8f1d-4c1a-9a51-1b2c3d4e5f60")).toBe(true);
    expect(eUuid("6f1c2a52-8f1d-4c1a-9a51-1b2c3d4e5f6")).toBe(false);
    expect(eUuid("'; drop table movimenti; --")).toBe(false);
    expect(eUuid(undefined)).toBe(false);
  });

  it("dataDaFiltro: solo date vere scritte AAAA-MM-GG", () => {
    expect(dataDaFiltro("2026-02-28")).toBe("2026-02-28");
    expect(dataDaFiltro("2026-02-30")).toBeUndefined();
    expect(dataDaFiltro("28/02/2026")).toBeUndefined();
    expect(dataDaFiltro(undefined)).toBeUndefined();
  });
});

describe("importazione: separatori, chiave di lettura, colonne", () => {
  it("i separatori come scelte del modulo", () => {
    expect(codiceSeparatore(";")).toBe("punto_virgola");
    expect(codiceSeparatore(",")).toBe("virgola");
    expect(codiceSeparatore("\t")).toBe("tabulazione");
    expect(codiceSeparatore("|")).toBe("punto_virgola");
    expect(Object.keys(NOMI_SEPARATORI).sort()).toEqual([...SEPARATORI].sort());
  });

  it("la chiave di lettura cambia con separatore e riga delle intestazioni", () => {
    expect(chiaveLettura(",", 2)).toBe("virgola|2");
    expect(chiaveLettura(";", -1)).toBe("punto_virgola|-1");
    expect(chiaveLettura("\t", 0)).not.toBe(chiaveLettura(";", 0));
  });

  it("ogni colonna della mappatura ha il suo campo e il suo nome nel riepilogo degli errori", () => {
    for (const c of CAMPI_MAPPATURA) expect(NOMI_CAMPI_IMPORTA[CAMPI_COLONNA[c]]).toMatch(/^Colonna /);
  });

  it("le lettere delle colonne, come nei fogli di calcolo", () => {
    expect([0, 1, 25, 26, 27, 51, 52, 701, 702].map(letteraColonna)).toEqual(["A", "B", "Z", "AA", "AB", "AZ", "BA", "ZZ", "AAA"]);
  });
});
