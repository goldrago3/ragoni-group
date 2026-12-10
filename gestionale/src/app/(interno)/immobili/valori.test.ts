// Prove delle regole pure della scheda immobile: le sezioni della check list e le loro voci
// tipiche, l'avanzamento, gli indirizzi della scheda (anche dal codice breve), lo stato e gli
// orari dei sopralluoghi.
import { describe, expect, it } from "vitest";
import {
  avanzamentoChecklist,
  eCodiceBene,
  eUuid,
  indirizzoScheda,
  maxStimato,
  NOMI_SEZIONI,
  NOMI_STATI_VOCE,
  orarioSopralluogo,
  SEZIONI,
  STATI_VOCE,
  statoSopralluogo,
  TONI_STATI_VOCE,
  VOCI_TIPICHE,
} from "./valori";

describe("check list documentale", () => {
  it("le sei sezioni, nell'ordine della scheda", () => {
    expect(SEZIONI.map((s) => NOMI_SEZIONI[s])).toEqual([
      "Catasto e identificazione",
      "Urbanistica e conformità",
      "Provenienza e vincoli",
      "Impianti ed energia",
      "Condominio",
      "Fiscale e contrattuale",
    ]);
  });

  it("ogni sezione ha le sue voci tipiche, senza doppioni e nei limiti del database", () => {
    for (const sezione of SEZIONI) {
      const voci = VOCI_TIPICHE[sezione];
      expect(voci.length, sezione).toBeGreaterThan(0);
      expect(new Set(voci).size, sezione).toBe(voci.length);
      for (const voce of voci) expect(voce.length).toBeLessThanOrEqual(200);
    }
    expect(VOCI_TIPICHE.catasto).toContain("Visura catastale");
  });

  it("ogni stato ha nome e tono; il giudizio solo dove serve", () => {
    for (const stato of STATI_VOCE) expect(NOMI_STATI_VOCE[stato]).toBeTruthy();
    expect(TONI_STATI_VOCE.verificato).toBe("positivo");
    expect(TONI_STATI_VOCE.problema).toBe("negativo");
    expect(TONI_STATI_VOCE.da_chiedere).toBe("neutro");
  });

  it("chiuse = verificate o non servono; i problemi a parte", () => {
    expect(avanzamentoChecklist([])).toEqual({ totale: 0, chiuse: 0, problemi: 0 });
    expect(
      avanzamentoChecklist([{ stato: "verificato" }, { stato: "non_serve" }, { stato: "problema" }, { stato: "richiesto" }, { stato: "ricevuto" }]),
    ).toEqual({ totale: 5, chiuse: 2, problemi: 1 });
  });
});

describe("indirizzi della scheda", () => {
  it("il codice breve: due lettere maiuscole, trattino, almeno tre cifre", () => {
    expect(eCodiceBene("ML-031")).toBe(true);
    expect(eCodiceBene("AS-1000")).toBe(true);
    expect(eCodiceBene("ML-31")).toBe(false);
    expect(eCodiceBene("ml-031")).toBe(false);
    expect(eCodiceBene("ML-031/2")).toBe(false);
  });

  it("l'id è un uuid; l'ancora porta alla sezione", () => {
    expect(eUuid("20000000-0000-4000-8000-000000000001")).toBe(true);
    expect(eUuid("ML-031")).toBe(false);
    expect(eUuid("20000000-0000-4000-8000-00000000000")).toBe(false);
    expect(indirizzoScheda("abc")).toBe("/immobili/abc");
    expect(indirizzoScheda("abc", "checklist")).toBe("/immobili/abc#checklist");
  });
});

describe("offerta max e prezzo limite", () => {
  it("sono stime quando vengono da un calcolo, completo o veloce; non quando sono scritti a mano", () => {
    expect(maxStimato("calcolo")).toBe(true);
    expect(maxStimato("veloce")).toBe(true);
    expect(maxStimato("manuale")).toBe(false);
    expect(maxStimato(null)).toBe(false);
  });
});

describe("sopralluoghi nella scheda", () => {
  it("in corso si dice «In corso», non «Senza giudizio»; poi il giudizio, se c'è", () => {
    expect(statoSopralluogo({ inCorso: true, giudizio: null })).toEqual({ nome: "In corso", tono: "attenzione" });
    expect(statoSopralluogo({ inCorso: false, giudizio: null })).toEqual({ nome: "Senza giudizio", tono: "spento" });
    expect(statoSopralluogo({ inCorso: false, giudizio: "promosso" })).toEqual({ nome: "Promosso", tono: "positivo" });
    expect(statoSopralluogo({ inCorso: false, giudizio: "inventato" })).toEqual({ nome: "Senza giudizio", tono: "spento" });
  });

  it("gli orari a Roma: inizio di quelli in corso, inizio e fine dei conclusi, niente senza fine", () => {
    // 9:30 e 11:00 a Roma (UTC+1 in dicembre).
    const quando = "2026-12-07T08:30:00Z";
    expect(orarioSopralluogo({ quando, fine: null, inCorso: true })).toBe("Iniziato alle 09:30");
    expect(orarioSopralluogo({ quando, fine: "2026-12-07T10:00:00Z", inCorso: false })).toBe("Dalle 09:30 alle 11:00");
    expect(orarioSopralluogo({ quando, fine: "2026-12-08T09:00:00Z", inCorso: false })).toBe("Fino al 08/12/2026, 10:00");
    expect(orarioSopralluogo({ quando, fine: null, inCorso: false })).toBeNull();
  });
});
