// Il menu del guscio interno per ruolo. Le pagine controllano comunque chi entra
// (richiediUtente): il menu non deve promettere pagine chiuse né nascondere quelle aperte.
import { describe, expect, it } from "vitest";
import { RUOLI_ARCHIVIO } from "@/app/(interno)/documenti/_archivio/tipi";
import { RUOLI, voceAttiva, vociPerRuolo, vociRapide, type Ruolo } from "./navigazione";

const indirizzi = (ruolo: Ruolo) => vociPerRuolo(ruolo).flatMap((sezione) => sezione.voci.map((voce) => voce.href));

describe("il menu per ruolo", () => {
  it("il collaboratore vede i cantieri e l'archivio (solo i documenti dei suoi cantieri), non fatture né scadenze", () => {
    expect(indirizzi("collaboratore")).toEqual(["/cantieri", "/documenti"]);
    const documenti = vociPerRuolo("collaboratore").find((sezione) => sezione.titolo === "Documenti");
    expect(documenti?.voci.map((voce) => voce.etichetta)).toEqual(["Archivio"]);
  });

  it("amministratore e soci vedono archivio, fatture e scadenze", () => {
    for (const ruolo of ["amministratore", "socio"] as const) {
      expect(indirizzi(ruolo)).toEqual(expect.arrayContaining(["/documenti", "/fatture", "/scadenze"]));
    }
  });

  it("l'Archivio è nel menu esattamente di chi la pagina fa entrare", () => {
    for (const ruolo of RUOLI) {
      expect(indirizzi(ruolo).includes("/documenti"), ruolo).toBe((RUOLI_ARCHIVIO as readonly string[]).includes(ruolo));
    }
  });

  it("investitori e clienti non hanno il menu interno", () => {
    expect(vociPerRuolo("investitore")).toEqual([]);
    expect(vociPerRuolo("cliente")).toEqual([]);
  });

  it("la scheda di un documento accende «Archivio»; sul telefono il collaboratore ha i cantieri", () => {
    expect(voceAttiva("/documenti/abc", vociPerRuolo("collaboratore"))).toBe("/documenti");
    expect(vociRapide("collaboratore").map((voce) => voce.href)).toEqual(["/cantieri"]);
  });
});
