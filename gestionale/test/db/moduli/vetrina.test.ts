// Prove della vetrina del sito (src/server/moduli/vetrina.ts) sul database di prova: un immobile e
// un progetto si scrivono, lo slug nasce dal titolo e non si ripete, resta lo stesso quando il
// titolo cambia, e chi visita il sito (anon) vede solo quello che è pubblicato.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { PGlite } from "@electric-sql/pglite";
import { pubblicaVetrina, schedaImmobileSito, scriviImmobileSito, scriviProgettoSito, elencoProgettiSito } from "@/server/moduli/vetrina";
import { come } from "../aiuto";
import { chiudiModuli, preparaModuli, utenteDiProva } from "./aiuto-moduli";

let pg: PGlite;
beforeAll(async () => {
  ({ pg } = await preparaModuli());
});
afterAll(chiudiModuli);

const immobile = {
  pubblicato: false,
  titolo: "Bilocale di prova in Via Vetrina",
  contratto: "vendita" as const,
  stato: "disponibile" as const,
  citta: "Vetrinopoli",
  tipo: "appartamento" as const,
  mq: 55,
  prezzo: 150000,
  sintesi: "Bilocale ristrutturato, luminoso.",
};

describe("immobili", () => {
  it("slug dal titolo, mai doppio, stabile quando il titolo cambia; anon vede solo i pubblicati", async () => {
    const a = await scriviImmobileSito(utenteDiProva("socio"), null, immobile);
    expect(a.slug).toBe("bilocale-di-prova-in-via-vetrina");
    const b = await scriviImmobileSito(utenteDiProva("socio"), null, immobile);
    expect(b.slug).toBe("bilocale-di-prova-in-via-vetrina-2");
    await scriviImmobileSito(utenteDiProva("socio"), a.id, { ...immobile, titolo: "Bilocale rinnovato", locali: 2 });
    const s = await schedaImmobileSito(utenteDiProva("socio"), a.id);
    expect(s).toMatchObject({ slug: "bilocale-di-prova-in-via-vetrina", titolo: "Bilocale rinnovato", locali: 2, mq: 55, prezzo: 150000 });

    const prima = await come<{ n: number }>(pg, "anon", "select count(*)::int as n from public.immobili where citta = 'Vetrinopoli'");
    expect(prima.righe[0]?.n).toBe(0);
    await pubblicaVetrina(utenteDiProva("socio"), "immobili", a.id, true);
    const dopo = await come<{ slug: string }>(pg, "anon", "select slug from public.immobili where citta = 'Vetrinopoli'");
    expect(dopo.righe).toEqual([{ slug: "bilocale-di-prova-in-via-vetrina" }]);
  });
});

describe("progetti", () => {
  it("le unità prima e dopo solo per i frazionamenti", async () => {
    const base = { pubblicato: true, titolo: "Frazionamento di prova", citta: "Vetrinopoli", mq: 120, durataMesi: 6, anno: 2026, sintesi: "Da uno a due." };
    const p = await scriviProgettoSito(utenteDiProva("socio"), null, { ...base, intervento: "frazionamento", unitaPrima: 1, unitaDopo: 2 });
    expect(p.slug).toBe("frazionamento-di-prova");
    await expect(scriviProgettoSito(utenteDiProva("socio"), null, { ...base, intervento: "ristrutturazione_completa", unitaPrima: 1 })).rejects.toMatchObject({ codice: "regola" });
    const elenco = await elencoProgettiSito(utenteDiProva("socio"));
    expect(elenco.find((r) => r.id === p.id)).toMatchObject({ intervento: "frazionamento", durata_mesi: 6, foto: 0 });
  });
});
