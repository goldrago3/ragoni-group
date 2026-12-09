import fs from "node:fs";
import { describe, expect, it } from "vitest";
import { ErroreSdi, STATI_FATTURA, statoFatturaDopoInvio, type StatoFattura, type StatoInvio } from "./index";

const MIGRAZIONE_FATTURE = new URL("../../../../supabase/migrations/0009_gestionale_fatture.sql", import.meta.url);

describe("statoFatturaDopoInvio", () => {
  it.each<[StatoInvio, StatoFattura]>([
    ["inviata", "inviata"],
    ["scartata", "scartata"],
    ["consegnata", "consegnata"],
    ["non_consegnata", "emessa"],
    ["accettata", "consegnata"],
    ["rifiutata", "consegnata"],
    ["decorrenza_termini", "consegnata"],
  ])("invio «%s»: fattura «%s»", (invio, fattura) => {
    expect(statoFatturaDopoInvio(invio)).toBe(fattura);
    expect(statoFatturaDopoInvio(invio, "inviata")).toBe(fattura);
  });

  it("una fattura pagata o annullata resta com'è, anche dopo uno scarto", () => {
    expect(statoFatturaDopoInvio("scartata", "pagata")).toBe("pagata");
    expect(statoFatturaDopoInvio("consegnata", "annullata")).toBe("annullata");
  });

  it("uno stato dell'invio sconosciuto è un errore, anche se è un nome del prototipo", () => {
    for (const sconosciuto of ["pippo", "toString", "__proto__", "constructor"]) {
      expect(() => statoFatturaDopoInvio(sconosciuto as StatoInvio)).toThrow(ErroreSdi);
    }
    expect(() => statoFatturaDopoInvio("pippo" as StatoInvio)).toThrow("Stato dell'invio allo SDI sconosciuto: «pippo».");
  });

  it("gli stati della fattura sono quelli ammessi da fatture.stato nel database", () => {
    const sql = fs.readFileSync(MIGRAZIONE_FATTURE, "utf8");
    const vincolo = /stato text not null default 'bozza' check \(stato in \(([^)]*)\)\)/.exec(sql);
    expect(vincolo).not.toBeNull();
    const ammessi = [...(vincolo?.[1] ?? "").matchAll(/'([a-z_]+)'/g)].map((trovato) => trovato[1]);
    expect(ammessi).toEqual([...STATI_FATTURA]);
    // E sdi_stato (al massimo 40 caratteri) contiene lo stato dell'invio così com'è.
    expect(sql).toContain("sdi_stato text check (char_length(sdi_stato) <= 40)");
    expect("decorrenza_termini".length).toBeLessThanOrEqual(40);
  });
});
