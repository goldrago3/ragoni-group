// Di chi è un documento caricato nella scheda di un'operazione (policy documenti_investitore,
// 0036): la regola senza database. Che l'azione la applichi davvero lo prova azioni.test.ts.
import { describe, expect, it } from "vitest";
import { TIPI_DOCUMENTO } from "@/server/documenti";
import { ERRORI_PERSONA, erroreInvestitore, tipiCaricabili, TIPI_PERSONALI, type DatiPersona } from "./valori";

const OPERAZIONE = "30000000-0000-4000-8000-000000000001";
const UNO = "10000000-0000-4000-8000-000000000007";
const DUE = "10000000-0000-4000-8000-000000000008";
const ESTRANEO = "10000000-0000-4000-8000-000000000099";
const BASE: DatiPersona = { tipo: "contratto", operazioneId: OPERAZIONE, visibileInvestitori: true };

describe("di quale investitore è un documento dell'operazione", () => {
  it("un contratto, una ricevuta o un estratto conto per gli investitori chiede la persona", () => {
    expect([...TIPI_PERSONALI].sort()).toEqual(["contratto", "estratto_conto", "ricevuta"]);
    for (const tipo of TIPI_PERSONALI) expect(erroreInvestitore({ ...BASE, tipo }, [UNO, DUE]), tipo).toBe(ERRORI_PERSONA.scegli);
  });

  it("con la sua persona va bene; con una persona senza posizione nell'operazione no", () => {
    expect(erroreInvestitore({ ...BASE, contattoId: DUE }, [UNO, DUE])).toBeNull();
    expect(erroreInvestitore({ ...BASE, contattoId: ESTRANEO }, [UNO, DUE])).toBe(ERRORI_PERSONA.estranea);
    // Anche per un documento non visibile agli investitori, o in un'operazione che non ne ha.
    expect(erroreInvestitore({ ...BASE, tipo: "foto", visibileInvestitori: false, contattoId: ESTRANEO }, [UNO])).toBe(ERRORI_PERSONA.estranea);
    expect(erroreInvestitore({ ...BASE, contattoId: ESTRANEO }, [])).toBe(ERRORI_PERSONA.estranea);
  });

  it("senza persona va bene un documento di tutta l'operazione, uno non per gli investitori e un'operazione ancora senza investitori", () => {
    expect(erroreInvestitore({ ...BASE, tipo: "rendiconto" }, [UNO, DUE])).toBeNull();
    expect(erroreInvestitore({ ...BASE, tipo: "foto" }, [UNO, DUE])).toBeNull();
    expect(erroreInvestitore({ ...BASE, visibileInvestitori: false }, [UNO, DUE])).toBeNull();
    // Il modulo lo dice: lo vedranno tutti gli investitori che entreranno.
    expect(erroreInvestitore(BASE, [])).toBeNull();
  });

  it("fuori dalla scheda di un'operazione il contatto è il legame (un documento in rubrica): niente controllo", () => {
    expect(erroreInvestitore({ tipo: "contratto", contattoId: ESTRANEO, visibileInvestitori: true }, [])).toBeNull();
  });
});

describe("i tipi che si possono scegliere", () => {
  it("«Documento d'identità» solo all'amministratore; gli altri tipi a tutti, nello stesso ordine", () => {
    expect(tipiCaricabili(TIPI_DOCUMENTO, true)).toEqual([...TIPI_DOCUMENTO]);
    const altri = tipiCaricabili(TIPI_DOCUMENTO, false);
    expect(altri).not.toContain("identita");
    expect(altri).toEqual(TIPI_DOCUMENTO.filter((tipo) => tipo !== "identita"));
  });
});
