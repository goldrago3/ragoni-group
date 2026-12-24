import { describe, expect, it } from "vitest";
import { dividiPerSettimana, lunediDi, nomeGiorno, perGiorno, periodo, piuGiorni } from "./settimane";

describe("settimane dello scadenzario", () => {
  it("il lunedì della settimana, anche a cavallo di mese e d'anno", () => {
    expect(lunediDi("2026-12-11")).toBe("2026-12-07"); // venerdì
    expect(lunediDi("2026-12-07")).toBe("2026-12-07"); // lunedì
    expect(lunediDi("2026-12-13")).toBe("2026-12-07"); // domenica
    expect(lunediDi("2027-01-01")).toBe("2026-12-28");
    expect(piuGiorni("2026-12-28", 6)).toBe("2027-01-03");
  });

  it("il giorno come in un'agenda: oggi e domani per nome, gli altri con il giorno della settimana", () => {
    expect(nomeGiorno("2026-12-23", "2026-12-23")).toEqual({ nome: "Oggi", data: "mercoledì 23 dicembre" });
    expect(nomeGiorno("2026-12-24", "2026-12-23")).toEqual({ nome: "Domani", data: "giovedì 24 dicembre" });
    expect(nomeGiorno("2026-12-25", "2026-12-23")).toEqual({ nome: "Venerdì", data: "25 dicembre" });
    expect(nomeGiorno("2027-01-03", "2026-12-23")).toEqual({ nome: "Domenica", data: "3 gennaio" });
    // A cavallo d'anno, domani resta domani.
    expect(nomeGiorno("2027-01-01", "2026-12-31")).toEqual({ nome: "Domani", data: "venerdì 1 gennaio" });
    // Una data passata (tra le scadute) ha il suo giorno, non «Oggi».
    expect(nomeGiorno("2026-12-13", "2026-12-23")).toEqual({ nome: "Domenica", data: "13 dicembre" });
  });

  it("il periodo in parole", () => {
    expect(periodo("2026-12-14", "2026-12-20")).toBe("dal 14 al 20 dicembre");
    expect(periodo("2026-12-28", "2027-01-03")).toBe("dal 28 dicembre al 3 gennaio");
  });

  it("scadute prima di oggi, poi ogni voce nella sua settimana; le settimane vuote restano", () => {
    const voci = [
      { data: "2026-11-30", titolo: "vecchia" },
      { data: "2026-12-10", titolo: "ieri" },
      { data: "2026-12-11", titolo: "oggi" },
      { data: "2026-12-13", titolo: "domenica" },
      { data: "2026-12-14", titolo: "lunedì prossimo" },
      { data: "2026-12-31", titolo: "tra tre settimane" },
      { data: "2027-03-01", titolo: "oltre l'orizzonte" },
    ];
    const agenda = dividiPerSettimana(voci, "2026-12-11", 4);
    expect(agenda.scadute.map((v) => v.titolo)).toEqual(["vecchia", "ieri"]);
    expect(agenda.settimane.map((s) => [s.inizio, s.titolo, s.voci.map((v) => v.titolo)])).toEqual([
      ["2026-12-07", "Questa settimana", ["oggi", "domenica"]],
      ["2026-12-14", "La prossima settimana", ["lunedì prossimo"]],
      ["2026-12-21", "Tra 2 settimane", []],
      ["2026-12-28", "Tra 3 settimane", ["tra tre settimane"]],
    ]);
  });

  it("dentro la settimana, un gruppo per giorno", () => {
    const voci = [
      { data: "2026-12-14", titolo: "a" },
      { data: "2026-12-14", titolo: "b" },
      { data: "2026-12-16", titolo: "c" },
    ];
    expect(perGiorno(voci).map((g) => [g.data, g.voci.map((v) => v.titolo)])).toEqual([
      ["2026-12-14", ["a", "b"]],
      ["2026-12-16", ["c"]],
    ]);
    expect(perGiorno([])).toEqual([]);
  });
});
