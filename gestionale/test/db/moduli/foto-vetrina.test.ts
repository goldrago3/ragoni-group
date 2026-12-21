// Prove delle foto della vetrina (src/server/moduli/foto-vetrina.ts) sul database di prova, con un
// deposito finto al posto del bucket: si caricano solo vere immagini, l'ordine si sposta e resta
// senza buchi, una foto tolta sparisce anche dal deposito, e se il deposito non risponde la riga
// non resta. Chi visita il sito vede le foto solo delle schede pubblicate.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { PGlite } from "@electric-sql/pglite";
import type { DepositoFoto } from "@/server/archivio/foto";
import { caricaFotoVetrina, correggiFotoVetrina, elencoFotoVetrina, spostaFotoVetrina, togliFotoVetrina } from "@/server/moduli/foto-vetrina";
import { pubblicaVetrina, scriviImmobileSito, scriviProgettoSito } from "@/server/moduli/vetrina";
import { come } from "../aiuto";
import { chiudiModuli, preparaModuli, utenteDiProva } from "./aiuto-moduli";

let pg: PGlite;
beforeAll(async () => {
  ({ pg } = await preparaModuli());
});
afterAll(chiudiModuli);

function depositoFinto() {
  const file = new Map<string, string>();
  const d: DepositoFoto & { file: Map<string, string>; rotto: boolean } = {
    file,
    rotto: false,
    async salva(percorso, _contenuto, mime) {
      if (d.rotto) throw new Error("deposito fuori uso");
      file.set(percorso, mime);
    },
    async elimina(percorsi) {
      for (const p of percorsi) file.delete(p);
    },
    indirizzo: (percorso) => `https://foto.prova/${percorso}`,
  };
  return d;
}

const JPEG = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 0x10, 0x4a, 0x46, 0x49, 0x46, 0, 1]);
const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]);
const PDF = new TextEncoder().encode("%PDF-1.4 finto");

const immobile = {
  pubblicato: false,
  titolo: "Trilocale con foto",
  contratto: "vendita" as const,
  stato: "disponibile" as const,
  citta: "Fotopoli",
  tipo: "appartamento" as const,
  mq: 80,
  sintesi: "Trilocale da vedere.",
};

describe("foto degli immobili", () => {
  it("carica, ordina, corregge e toglie; il deposito segue la tabella", async () => {
    const socio = utenteDiProva("socio");
    const deposito = depositoFinto();
    const { id } = await scriviImmobileSito(socio, null, immobile);
    const a = await caricaFotoVetrina(socio, "immobili", id, { nome: "cucina.jpg", contenuto: JPEG }, { alt: "Cucina" }, deposito);
    const b = await caricaFotoVetrina(socio, "immobili", id, { nome: "bagno.png", contenuto: PNG }, {}, deposito);
    await expect(caricaFotoVetrina(socio, "immobili", id, { nome: "perizia.jpg", contenuto: PDF }, {}, deposito)).rejects.toMatchObject({ codice: "vincolo" });

    let elenco = await elencoFotoVetrina(socio, "immobili", id, deposito);
    expect(elenco.map((f) => [f.id, f.posizione, f.alt])).toEqual([
      [a.id, 0, "Cucina"],
      [b.id, 1, ""],
    ]);
    expect(elenco[1]?.percorso).toMatch(new RegExp(`^immobili/${id}/${b.id}\\.png$`));
    expect(elenco[0]?.indirizzo).toBe(`https://foto.prova/${elenco[0]?.percorso}`);
    expect([...deposito.file.values()]).toEqual(["image/jpeg", "image/png"]);

    await spostaFotoVetrina(socio, "immobili", b.id, "prima");
    await correggiFotoVetrina(socio, "immobili", b.id, { alt: "Bagno con doccia", altEn: "Bathroom" });
    elenco = await elencoFotoVetrina(socio, "immobili", id, deposito);
    expect(elenco.map((f) => [f.id, f.posizione, f.alt, f.alt_en])).toEqual([
      [b.id, 0, "Bagno con doccia", "Bathroom"],
      [a.id, 1, "Cucina", null],
    ]);
    // Già prima: resta dov'è.
    await spostaFotoVetrina(socio, "immobili", b.id, "prima");
    expect((await elencoFotoVetrina(socio, "immobili", id, deposito))[0]?.id).toBe(b.id);

    // Anon vede le foto solo quando l'immobile è pubblicato.
    const conta = async () => (await come<{ n: number }>(pg, "anon", `select count(*)::int as n from public.immobili_foto where immobile_id = '${id}'`)).righe[0]?.n;
    expect(await conta()).toBe(0);
    await pubblicaVetrina(socio, "immobili", id, true);
    expect(await conta()).toBe(2);

    await togliFotoVetrina(socio, "immobili", b.id, deposito);
    elenco = await elencoFotoVetrina(socio, "immobili", id, deposito);
    expect(elenco.map((f) => f.id)).toEqual([a.id]);
    expect(deposito.file.size).toBe(1);
    await expect(togliFotoVetrina(socio, "immobili", b.id, deposito)).rejects.toMatchObject({ codice: "non_trovato" });
  });

  it("se il deposito non risponde la riga non resta", async () => {
    const socio = utenteDiProva("socio");
    const deposito = depositoFinto();
    const { id } = await scriviImmobileSito(socio, null, { ...immobile, titolo: "Deposito rotto" });
    deposito.rotto = true;
    await expect(caricaFotoVetrina(socio, "immobili", id, { nome: "a.jpg", contenuto: JPEG }, {}, deposito)).rejects.toThrow();
    expect(await elencoFotoVetrina(socio, "immobili", id, deposito)).toEqual([]);
  });
});

describe("foto dei progetti", () => {
  it("il momento: galleria se non detto, prima o dopo se scelto", async () => {
    const socio = utenteDiProva("socio");
    const deposito = depositoFinto();
    const { id } = await scriviProgettoSito(socio, null, {
      pubblicato: false,
      titolo: "Progetto con foto",
      citta: "Fotopoli",
      intervento: "ristrutturazione_completa",
      mq: 70,
      durataMesi: 4,
      anno: 2026,
      sintesi: "Rifatto tutto.",
    });
    const a = await caricaFotoVetrinaFoto(id, deposito, "prima");
    await caricaFotoVetrina(socio, "progetti", id, { nome: "b.jpg", contenuto: JPEG }, {}, deposito);
    await correggiFotoVetrina(socio, "progetti", a, { alt: "Com'era", altEn: "", momento: "dopo" });
    const elenco = await elencoFotoVetrina(socio, "progetti", id, deposito);
    expect(elenco.map((f) => [f.momento, f.alt])).toEqual([
      ["dopo", "Com'era"],
      ["galleria", ""],
    ]);
  });
});

async function caricaFotoVetrinaFoto(id: string, deposito: DepositoFoto, momento: "prima" | "dopo"): Promise<string> {
  return (await caricaFotoVetrina(utenteDiProva("socio"), "progetti", id, { nome: "a.jpg", contenuto: JPEG }, { momento }, deposito)).id;
}
