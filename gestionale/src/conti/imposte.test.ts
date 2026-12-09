import { describe, expect, it } from "vitest";
import { calcolaImposteAcquisto } from "./imposte";
import type { ParametriImposte } from "./parametri";
import { PARAMETRI_ESEMPIO } from "./parametri-esempio";
import { ETICHETTA_STIMA_FISCALE } from "./tipi";

const IMPOSTE = PARAMETRI_ESEMPIO.imposte;

describe("imposte d'acquisto", () => {
  it("seconda casa: 9% sul prezzo-valore (rendita × 126) più 50 + 50", () => {
    const risultato = calcolaImposteAcquisto({ regime: "privato_seconda_casa", prezzo: 120000, renditaCatastale: 1000 }, IMPOSTE);
    // 1.000 × 126 = 126.000; × 9% = 11.340; + 100 = 11.440.
    expect(risultato.tipoBase).toBe("valore_catastale");
    expect(risultato.base).toBe(126000);
    expect(risultato.proporzionale).toBeCloseTo(11340, 9);
    expect(risultato.totale).toBeCloseTo(11440, 9);
    expect(risultato.stimataSulPrezzo).toBe(false);
    expect(risultato.avvisi).toEqual([]);
    expect(risultato.etichetta).toBe(ETICHETTA_STIMA_FISCALE);
  });

  it("col prezzo-valore il prezzo non conta", () => {
    const basso = calcolaImposteAcquisto({ regime: "privato_seconda_casa", prezzo: 50000, renditaCatastale: 1000 }, IMPOSTE);
    const alto = calcolaImposteAcquisto({ regime: "privato_seconda_casa", prezzo: 500000, renditaCatastale: 1000 }, IMPOSTE);
    expect(basso.totale).toBe(alto.totale);
  });

  it("minimo di 1.000 € di registro", () => {
    const risultato = calcolaImposteAcquisto({ regime: "privato_seconda_casa", prezzo: 30000, renditaCatastale: 50 }, IMPOSTE);
    // 50 × 126 × 9% = 567, sotto il minimo: 1.000 + 100.
    expect(risultato.minimoApplicato).toBe(true);
    expect(risultato.totale).toBe(1100);
  });

  it("senza rendita (vuota o zero): 9% sul prezzo come stima, con avviso", () => {
    for (const rendita of [null, 0]) {
      const risultato = calcolaImposteAcquisto(
        { regime: "privato_seconda_casa", prezzo: 200000, renditaCatastale: rendita },
        IMPOSTE,
      );
      expect(risultato.stimataSulPrezzo).toBe(true);
      expect(risultato.tipoBase).toBe("prezzo");
      expect(risultato.totale).toBeCloseTo(18100, 9);
      expect(risultato.avvisi[0]).toContain("Manca la rendita catastale");
    }
  });

  it("rendita negativa o non numerica: non è «mancante», le imposte non si calcolano", () => {
    for (const rendita of [-10, Number.NaN, "mille" as unknown as number]) {
      const risultato = calcolaImposteAcquisto({ regime: "privato_seconda_casa", prezzo: 200000, renditaCatastale: rendita }, IMPOSTE);
      expect(risultato.totale).toBeNull();
      expect(risultato.stimataSulPrezzo).toBe(false);
      expect(risultato.avvisi).toEqual(["La rendita catastale non è valida (deve essere un numero maggiore di zero): imposte non calcolate."]);
    }
    // Dove la base è il prezzo, la rendita non serve: una rendita sbagliata non ferma il calcolo.
    expect(calcolaImposteAcquisto({ regime: "societa", prezzo: 200000, renditaCatastale: -10 }, IMPOSTE).totale).toBeCloseTo(18100, 9);
  });

  it("prima casa: 2% su rendita × 115,5, minimo 1.000, più 50 + 50", () => {
    const risultato = calcolaImposteAcquisto({ regime: "privato_prima_casa", prezzo: 200000, renditaCatastale: 1000 }, IMPOSTE);
    // 1.000 × 115,5 = 115.500; × 2% = 2.310; + 100 = 2.410.
    expect(risultato.base).toBe(115500);
    expect(risultato.totale).toBeCloseTo(2410, 9);
    const minimo = calcolaImposteAcquisto({ regime: "privato_prima_casa", prezzo: 90000, renditaCatastale: 300 }, IMPOSTE);
    // 300 × 115,5 × 2% = 693, sotto il minimo.
    expect(minimo.totale).toBe(1100);
  });

  it("da impresa con IVA: IVA 10% sul prezzo più tre fisse da 200", () => {
    const risultato = calcolaImposteAcquisto({ regime: "impresa_iva", prezzo: 200000, renditaCatastale: 1000 }, IMPOSTE);
    expect(risultato.iva).toBeCloseTo(20000, 9);
    expect(risultato.proporzionale).toBe(0);
    expect(risultato.minimoApplicato).toBe(false);
    expect(risultato.fisse.map((fissa) => fissa.importo)).toEqual([200, 200, 200]);
    expect(risultato.totale).toBeCloseTo(20600, 9);
  });

  it("società: 9% sul prezzo anche con la rendita, minimo 1.000", () => {
    const risultato = calcolaImposteAcquisto({ regime: "societa", prezzo: 200000, renditaCatastale: 1000 }, IMPOSTE);
    expect(risultato.tipoBase).toBe("prezzo");
    expect(risultato.stimataSulPrezzo).toBe(false);
    expect(risultato.totale).toBeCloseTo(18100, 9);
    const piccolo = calcolaImposteAcquisto({ regime: "societa", prezzo: 5000, renditaCatastale: null }, IMPOSTE);
    expect(piccolo.totale).toBe(1100);
  });

  it("i regimi sono parametri: cambiando i numeri cambia il risultato, non il codice", () => {
    const nuova: ParametriImposte = {
      validiDal: "2030-01-01",
      regimi: {
        ...IMPOSTE.regimi,
        privato_seconda_casa: { ...IMPOSTE.regimi.privato_seconda_casa, aliquota: 0.08, minimo: 1500, fisse: [] },
      },
    };
    const risultato = calcolaImposteAcquisto({ regime: "privato_seconda_casa", prezzo: 100000, renditaCatastale: 1000 }, nuova);
    expect(risultato.totale).toBeCloseTo(10080, 9);
  });

  it("prezzo zero: è un prezzo (vale il minimo); prezzo mancante o non valido: imposte non calcolate (null, non zero)", () => {
    expect(calcolaImposteAcquisto({ regime: "societa", prezzo: 0, renditaCatastale: null }, IMPOSTE).totale).toBe(1100);
    const mancante = calcolaImposteAcquisto({ regime: "societa", prezzo: null, renditaCatastale: null }, IMPOSTE);
    expect(mancante.totale).toBeNull();
    expect(mancante.avvisi).toEqual(["Manca il prezzo: imposte non calcolate."]);
    for (const prezzo of [Number.NaN, -1, Number.POSITIVE_INFINITY]) {
      const sbagliato = calcolaImposteAcquisto({ regime: "societa", prezzo, renditaCatastale: null }, IMPOSTE);
      expect(sbagliato.totale).toBeNull();
      expect(sbagliato.avvisi).toEqual(["Il prezzo non è valido (deve essere un numero non negativo): imposte non calcolate."]);
    }
  });

  it("parametri incompleti o di forma sbagliata: imposte non calcolate e il motivo, mai un'eccezione", () => {
    const { regimi } = IMPOSTE;
    const rotti: unknown[] = [
      null,
      { validiDal: "2026-01-01" },
      { validiDal: "2026-01-01", regimi: {} },
      { validiDal: "2026-01-01", regimi: { ...regimi, societa: null } },
      { validiDal: "2026-01-01", regimi: { ...regimi, societa: { base: "prezzo", aliquota: 0.09 } } },
      { validiDal: "2026-01-01", regimi: { ...regimi, societa: { ...regimi.societa, fisse: [null, { nome: "Ipotecaria" }] } } },
      { validiDal: "2026-01-01", regimi: { ...regimi, societa: { ...regimi.societa, fisse: "50 + 50" } } },
      { validiDal: "2026-01-01", regimi: { ...regimi, societa: { ...regimi.societa, aliquota: 9 } } },
      { validiDal: "2026-01-01", regimi: { ...regimi, societa: { ...regimi.societa, base: "valore_catastale", coefficienteCatastale: null } } },
    ];
    for (const parametri of rotti) {
      const risultato = calcolaImposteAcquisto({ regime: "societa", prezzo: 100000, renditaCatastale: 500 }, parametri as ParametriImposte);
      expect(risultato.totale).toBeNull();
      expect(risultato.avvisi.at(-1)).toBe("Imposte non calcolate.");
      expect(risultato.avvisi.length).toBeGreaterThan(1);
    }
    const vuoto = calcolaImposteAcquisto(
      { regime: "societa", prezzo: 100000, renditaCatastale: null },
      { validiDal: "2026-01-01", regimi: {} } as unknown as ParametriImposte,
    );
    expect(vuoto.avvisi[0]).toBe("Mancano le imposte del regime «Acquisto come società».");
  });

  it("un regime sconosciuto (anche col nome di una proprietà di ogni oggetto) non pesca dal prototipo", () => {
    type Regime = Parameters<typeof calcolaImposteAcquisto>[0]["regime"];
    for (const regime of ["toString", "constructor", "__proto__", "hasOwnProperty"]) {
      const strano = calcolaImposteAcquisto({ regime: regime as Regime, prezzo: 100000, renditaCatastale: null }, IMPOSTE);
      expect(strano.totale).toBeNull();
      expect(strano.avvisi).toEqual([`Mancano le imposte del regime «${regime}».`, "Imposte non calcolate."]);
    }
  });
});
