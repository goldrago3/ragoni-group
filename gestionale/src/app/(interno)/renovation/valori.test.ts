import { describe, expect, it } from "vitest";
import {
  avanzaStatoCliente,
  comandoIncarico,
  comandoOfferta,
  comandoTranche,
  eUuid,
  FASI_CLIENTE,
  numeroOfferta,
  PASSAGGI_INCARICO,
  PASSAGGI_OFFERTA,
  PASSAGGI_TRANCHE,
  passaggiIncarico,
  progressivoOfferta,
  STATI_CLIENTE,
  STATI_INCARICO,
  STATI_OFFERTA,
  STATI_TRANCHE,
  testoImporto,
  traI,
} from "./valori";

describe("stato del cliente", () => {
  it("va avanti dopo un fatto, mai indietro", () => {
    expect(avanzaStatoCliente("nuovo", "offerta_inviata")).toBe("offerta_inviata");
    expect(avanzaStatoCliente("call_fatta", "offerta_inviata")).toBe("offerta_inviata");
    expect(avanzaStatoCliente("in_cantiere", "offerta_inviata")).toBeNull();
    expect(avanzaStatoCliente("offerta_inviata", "offerta_inviata")).toBeNull();
    expect(avanzaStatoCliente("advisory", "incarico_firmato")).toBe("incarico_firmato");
  });

  it("un cliente perso torna in gioco, uno concluso resta concluso", () => {
    expect(avanzaStatoCliente("perso", "offerta_inviata")).toBe("offerta_inviata");
    expect(avanzaStatoCliente("concluso", "incarico_firmato")).toBeNull();
  });

  it("le fasi coprono ogni stato una volta sola", () => {
    const tutti = Object.values(FASI_CLIENTE).flat();
    expect([...tutti].sort()).toEqual([...STATI_CLIENTE].sort());
  });
});

function controllaPassaggi(passaggi: Readonly<Record<string, readonly string[]>>, stati: readonly string[]) {
  expect(Object.keys(passaggi).sort()).toEqual([...stati].sort());
  for (const [da, verso] of Object.entries(passaggi)) {
    for (const a of verso) {
      expect(stati).toContain(a);
      expect(a).not.toBe(da);
    }
  }
}

describe("passaggi di stato", () => {
  it("portano solo a stati che esistono, mai allo stesso", () => {
    controllaPassaggi(PASSAGGI_OFFERTA, STATI_OFFERTA);
    controllaPassaggi(PASSAGGI_INCARICO, STATI_INCARICO);
    controllaPassaggi(PASSAGGI_TRANCHE, STATI_TRANCHE);
  });

  it("un incarico annullato torna in bozza solo se non è mai stato firmato; firmato si riapre", () => {
    expect(passaggiIncarico("annullato", false)).toEqual(["bozza"]);
    expect(passaggiIncarico("annullato", true)).toEqual(["attivo"]);
    expect(comandoIncarico("annullato", "attivo")).toBe("Riapri l'incarico");
    expect(comandoIncarico("annullato", "bozza")).toBe("Riporta in bozza");
    // Fuori da annullato i passaggi non dipendono dalla firma, e nessuno riporta in bozza.
    for (const stato of STATI_INCARICO.filter((s) => s !== "annullato")) {
      expect(passaggiIncarico(stato, true)).toEqual(PASSAGGI_INCARICO[stato]);
      expect(passaggiIncarico(stato, true)).not.toContain("bozza");
    }
  });

  it("i comandi hanno un nome che dice cosa succede", () => {
    expect(comandoOfferta("bozza", "inviata")).toBe("Segna come inviata");
    expect(comandoOfferta("accettata", "inviata")).toBe("Annulla l'accettazione");
    expect(comandoOfferta("scaduta", "inviata")).toBe("Riapri l'offerta");
    expect(comandoOfferta("inviata", "rifiutata")).toBe("Segna come rifiutata");
    expect(comandoIncarico("bozza", "attivo")).toBe("Segna come firmato");
    expect(comandoTranche("da_fatturare", "incassata")).toBe("Segna incassata");
  });
});

describe("numero dell'offerta", () => {
  it("anno e progressivo a tre cifre almeno, come vuole il vincolo", () => {
    expect(numeroOfferta(2026, 7)).toBe("2026-007");
    expect(numeroOfferta(2026, 1234)).toBe("2026-1234");
    expect(numeroOfferta(2026, 0)).toBe("2026-001");
    expect(progressivoOfferta("2026-007")).toBe(7);
    expect(progressivoOfferta("26-7")).toBeNull();
  });
});

describe("controlli dei valori", () => {
  it("uuid e valori ammessi", () => {
    expect(eUuid("90000000-0000-4000-8000-000000000001")).toBe(true);
    expect(eUuid("non-un-id")).toBe(false);
    expect(eUuid(undefined)).toBe(false);
    expect(traI(STATI_OFFERTA, "bozza")).toBe(true);
    expect(traI(STATI_OFFERTA, "chiusa")).toBe(false);
  });
});

describe("testoImporto", () => {
  it("scrive l'importo come lo scrive una persona; vuoto se manca", () => {
    expect(testoImporto(50000)).toBe("50.000");
    expect(testoImporto(1250.5)).toBe("1.250,50");
    expect(testoImporto(0)).toBe("0");
    expect(testoImporto(null)).toBe("");
  });
});
