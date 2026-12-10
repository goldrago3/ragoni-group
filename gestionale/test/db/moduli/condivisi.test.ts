// Le parti condivise delle schede: documenti, storico e note AI, con i permessi di chi guarda.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { PGlite } from "@electric-sql/pglite";
import { documentiDi } from "@/server/moduli/documenti";
import { cambiTra, noteAiDi, storicoDi } from "@/server/moduli/storico";
import { BENI, CANTIERI, comeEConferma } from "../aiuto";
import { chiudiModuli, preparaModuli, utenteDiProva } from "./aiuto-moduli";

let pg: PGlite;

beforeAll(async () => {
  ({ pg } = await preparaModuli());
  await comeEConferma(
    pg,
    "admin",
    `insert into public.documenti (titolo, tipo, percorso, nome_file, mime, dimensione, impronta, cantiere_id)
     values ('Computo di prova', 'computo', 'cantieri/x/computo.pdf', 'computo.pdf', 'application/pdf', 1000, repeat('d', 64), $1)`,
    [CANTIERI.a],
  );
  // Le Note mie stanno nei dati riservati del bene (migrazione 0030), accanto alla sua scheda.
  await comeEConferma(
    pg,
    "admin",
    "insert into public.beni_riservati (id, note_mie) values ($1, 'Da rivedere') on conflict (id) do update set note_mie = excluded.note_mie",
    [BENI.mercato],
  );
  // Due transazioni: le note di una stessa transazione hanno la stessa ora.
  for (const testo of ["Prima nota", "Seconda nota"]) {
    await comeEConferma(pg, "admin", "insert into public.note_ai (bene_id, testo, autore) values ($1, $2, 'Routine di prova')", [BENI.mercato, testo], {
      canale: "mcp",
    });
  }
});
afterAll(chiudiModuli);

describe("documenti di una scheda", () => {
  it("l'amministratore vede il documento del cantiere; il tecnico di un altro cantiere no", async () => {
    const admin = await documentiDi(utenteDiProva("admin"), { cantiereId: CANTIERI.a });
    expect(admin.map((d) => d.titolo)).toContain("Computo di prova");
    const estraneo = await documentiDi(utenteDiProva("tecnico_b"), { cantiereId: CANTIERI.a });
    expect(estraneo.map((d) => d.titolo)).not.toContain("Computo di prova");
  });

  it("un investitore non vede i documenti di un cantiere", async () => {
    expect(await documentiDi(utenteDiProva("investitore"), { cantiereId: CANTIERI.a })).toEqual([]);
  });
});

describe("storico e note AI", () => {
  it("lo storico della scheda comprende i dati riservati accanto: le Note mie con prima e dopo", async () => {
    // Da sola, la tabella dei beni non le ha più.
    const soloBeni = await storicoDi(utenteDiProva("socio"), "beni", BENI.mercato);
    expect(soloBeni.flatMap((v) => v.cambi).some((c) => c.campo === "note_mie")).toBe(false);
    const voci = await storicoDi(utenteDiProva("socio"), ["beni", "beni_riservati"], BENI.mercato);
    // La riga dei dati riservati è nata con la nota: per la scheda è una modifica.
    const modifica = voci.find((v) => v.azione === "modifica");
    expect(modifica?.cambi).toEqual([{ campo: "note_mie", prima: null, dopo: "Da rivedere" }]);
  });

  it("chi non è interno non legge il registro", async () => {
    expect(await storicoDi(utenteDiProva("investitore"), ["beni", "beni_riservati"], BENI.mercato)).toEqual([]);
  });

  it("le note AI sono in coda, dalla più vecchia", async () => {
    const note = await noteAiDi(utenteDiProva("admin"), { beneId: BENI.mercato });
    expect(note.map((n) => n.testo).slice(-2)).toEqual(["Prima nota", "Seconda nota"]);
  });

  it("cambiTra ignora i campi tecnici", () => {
    expect(cambiTra({ prezzo: 1, aggiornato_il: "a" }, { prezzo: 2, aggiornato_il: "b" })).toEqual([{ campo: "prezzo", prima: 1, dopo: 2 }]);
    // Un dato personale cambiato: il registro scrive «***» prima e dopo, ma il cambio c'è.
    expect(cambiTra({ testo: "***", stato: "a" }, { testo: "***", stato: "a" })).toEqual([{ campo: "testo", prima: "***", dopo: "***" }]);
  });
});
