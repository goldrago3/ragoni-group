import { describe, expect, it } from "vitest";
import { aggiungiMesi, componiData, confrontaDate, eDataIso, giorniNelMese, scomponiData } from "./date";

describe("date AAAA-MM-GG", () => {
  it("riconoscono solo date vere", () => {
    expect(eDataIso("2026-12-07")).toBe(true);
    expect(eDataIso("2028-02-29")).toBe(true);
    expect(eDataIso("2026-02-29")).toBe(false);
    expect(eDataIso("2100-02-29")).toBe(false);
    expect(eDataIso("2000-02-29")).toBe(true);
    expect(eDataIso("2026-13-01")).toBe(false);
    expect(eDataIso("2026-04-31")).toBe(false);
    expect(eDataIso("2026-4-1")).toBe(false);
    expect(eDataIso("07/12/2026")).toBe(false);
    expect(eDataIso("2026-12-07T10:00:00Z")).toBe(false);
    expect(eDataIso(20261207)).toBe(false);
    expect(eDataIso(null)).toBe(false);
  });

  it("scompongono e ricompongono", () => {
    expect(scomponiData("2026-03-09")).toEqual({ anno: 2026, mese: 3, giorno: 9 });
    expect(scomponiData("2026-02-30")).toBeNull();
    expect(componiData({ anno: 2026, mese: 3, giorno: 9 })).toBe("2026-03-09");
  });

  it("giorni nel mese, bisestili compresi", () => {
    expect(giorniNelMese(2026, 2)).toBe(28);
    expect(giorniNelMese(2028, 2)).toBe(29);
    expect(giorniNelMese(2026, 4)).toBe(30);
    expect(giorniNelMese(2026, 12)).toBe(31);
  });

  it("aggiungiMesi va all'ultimo giorno se il giorno non esiste", () => {
    expect(aggiungiMesi("2026-01-31", 1)).toBe("2026-02-28");
    expect(aggiungiMesi("2028-01-31", 1)).toBe("2028-02-29");
    expect(aggiungiMesi("2026-11-30", 3)).toBe("2027-02-28");
    expect(aggiungiMesi("2026-03-15", 12)).toBe("2027-03-15");
    expect(aggiungiMesi("2026-03-15", 0)).toBe("2026-03-15");
    expect(aggiungiMesi("2026-03-31", -1)).toBe("2026-02-28");
    expect(aggiungiMesi("2026-01-15", -13)).toBe("2024-12-15");
  });

  it("aggiungiMesi rifiuta date e mesi non validi", () => {
    expect(() => aggiungiMesi("2026-02-30", 1)).toThrow(RangeError);
    expect(() => aggiungiMesi("2026-02-01", 1.5)).toThrow(RangeError);
  });

  it("confrontaDate segue il calendario", () => {
    expect(confrontaDate("2026-01-02", "2026-01-10")).toBeLessThan(0);
    expect(confrontaDate("2027-01-01", "2026-12-31")).toBeGreaterThan(0);
    expect(confrontaDate("2026-05-05", "2026-05-05")).toBe(0);
  });
});
