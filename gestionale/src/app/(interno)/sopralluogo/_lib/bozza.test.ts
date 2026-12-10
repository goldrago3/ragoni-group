// Prove della bozza del taccuino conservata nel telefono: si rilegge solo se integra e recente,
// e al recupero rimette solo i campi non salvati.
import { describe, expect, it } from "vitest";
import { bustaBozza } from "@/lib/sul-telefono";
import { TUTTI_I_CAMPI, statiVuoti, type ValoriTaccuino } from "../valori";
import { DURATA_BOZZA, applicaBozza, chiaveBozza, leggiBozza, soloCampi, type Bozza } from "./bozza";

const adesso = Date.UTC(2026, 11, 10, 10, 0);

const valori: ValoriTaccuino = {
  note: "Bagno da rifare.",
  presenti: "Socio Esempio",
  voci: { ...statiVuoti(), umidita: { esito: "ko", nota: "Muffa in camera" } },
};

describe("bozza del taccuino", () => {
  it("si rilegge com'era scritta", () => {
    const bozza: Bozza = { campi: ["note", "voce:umidita"], valori, scrittaIl: adesso - 60_000 };
    expect(leggiBozza(JSON.stringify(bozza), adesso)).toEqual(bozza);
    expect(chiaveBozza("u1", "s1")).toBe("ragoni:sopralluogo:u1:s1");
  });

  it("si scarta se manca, è rovinata, vecchia, dal futuro o senza campi validi", () => {
    const bozza = { campi: ["note"], valori, scrittaIl: adesso };
    expect(leggiBozza(null, adesso)).toBeNull();
    expect(leggiBozza("{non json", adesso)).toBeNull();
    expect(leggiBozza(JSON.stringify({ ...bozza, scrittaIl: adesso - DURATA_BOZZA - 1 }), adesso)).toBeNull();
    expect(leggiBozza(JSON.stringify({ ...bozza, scrittaIl: adesso + 3_600_000 }), adesso)).toBeNull();
    expect(leggiBozza(JSON.stringify({ ...bozza, campi: ["voce:giardino", 3] }), adesso)).toBeNull();
    expect(leggiBozza(JSON.stringify("testo"), adesso)).toBeNull();
  });

  it("il recupero qui e il conteggio prima di «Esci» vedono le stesse bozze", () => {
    // Ogni campo del taccuino da solo, voci sconosciute (di un'altra versione dell'app) e miste.
    const elenchi: unknown[][] = [
      ...TUTTI_I_CAMPI.map((campo) => [campo]),
      ["voce:sconosciuta"],
      ["voce:sconosciuta", "voce:luce"],
      ["voce:", "Note", 7],
      [],
    ];
    for (const campi of elenchi) {
      const scritta = JSON.stringify({ campi, valori, scrittaIl: adesso - 1000 });
      expect(leggiBozza(scritta, adesso) !== null, JSON.stringify(campi)).toBe(bustaBozza(scritta, adesso) !== null);
    }
    expect(leggiBozza(JSON.stringify({ campi: ["voce:sconosciuta"], valori, scrittaIl: adesso }), adesso)).toBeNull();
  });

  it("pulisce valori strani e taglia i testi troppo lunghi", () => {
    const sporca = {
      campi: ["voce:luce", "voce:luce", "presenti", "altro"],
      valori: { note: 42, presenti: "x".repeat(900), voci: { luce: { esito: "splendida", nota: "Ovest" }, rumori: "forte" } },
      scrittaIl: adesso,
    };
    const letta = leggiBozza(JSON.stringify(sporca), adesso);
    expect(letta?.campi).toEqual(["voce:luce", "presenti"]);
    expect(letta?.valori.note).toBe("");
    expect(letta?.valori.presenti).toHaveLength(500);
    expect(letta?.valori.voci.luce).toEqual({ esito: null, nota: "Ovest" });
    expect(letta?.valori.voci.rumori).toEqual({ esito: null, nota: "" });
  });

  it("al recupero rimette solo i campi non salvati", () => {
    const attuali: ValoriTaccuino = { note: "Note dal server", presenti: "Admin Esempio", voci: { ...statiVuoti(), luce: { esito: "ok", nota: "" } } };
    const recuperati = applicaBozza(attuali, { campi: ["voce:umidita", "presenti"], valori, scrittaIl: adesso });
    expect(recuperati.note).toBe("Note dal server");
    expect(recuperati.presenti).toBe("Socio Esempio");
    expect(recuperati.voci.umidita).toEqual({ esito: "ko", nota: "Muffa in camera" });
    expect(recuperati.voci.luce).toEqual({ esito: "ok", nota: "" });
  });

  it("nel telefono tiene solo i campi da salvare: gli altri restano vuoti", () => {
    const ridotti = soloCampi(valori, ["voce:umidita"]);
    expect(ridotti).toEqual({ note: "", presenti: "", voci: { ...statiVuoti(), umidita: { esito: "ko", nota: "Muffa in camera" } } });
    expect(soloCampi(valori, ["note", "presenti"])).toEqual({ note: "Bagno da rifare.", presenti: "Socio Esempio", voci: statiVuoti() });
    // Recuperata, la bozza ridotta rimette esattamente i campi che aveva.
    const attuali: ValoriTaccuino = { note: "Note dal server", presenti: "Admin Esempio", voci: statiVuoti() };
    expect(applicaBozza(attuali, { campi: ["voce:umidita"], valori: ridotti, scrittaIl: adesso })).toEqual({ ...attuali, voci: { ...statiVuoti(), umidita: { esito: "ko", nota: "Muffa in camera" } } });
  });
});
