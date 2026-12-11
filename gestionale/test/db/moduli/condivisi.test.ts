// Le parti condivise delle schede: documenti, storico e note AI, con i permessi di chi guarda.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { PGlite } from "@electric-sql/pglite";
import { documentiDi, investitoriOperazione } from "@/server/moduli/documenti";
import { cambiTra, noteAiDi, storicoDi } from "@/server/moduli/storico";
import { BENI, CANTIERI, comeEConferma, CONTATTI, OPERAZIONI } from "../aiuto";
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

  it("il documento d'identità di una persona lo vede solo l'amministratore", async () => {
    const persona = { contattoId: CONTATTI.investitore };
    expect((await documentiDi(utenteDiProva("admin"), persona)).map((d) => d.tipo)).toContain("identita");
    expect((await documentiDi(utenteDiProva("socio"), persona)).map((d) => d.tipo)).not.toContain("identita");
  });

  it("il filtro sul tipo «Identità» sta anche nel codice, non solo nella policy del database", async () => {
    // Per il database è ancora l'amministratore (la RLS gli darebbe il documento): lo toglie il
    // controllo di documentiDi, che guarda eAdmin di chi chiede.
    await comeEConferma(
      pg,
      "admin",
      `insert into public.documenti (titolo, tipo, percorso, nome_file, mime, dimensione, impronta, contatto_id)
       values ('Contratto di prova', 'contratto', 'contatti/x/contratto.pdf', 'contratto.pdf', 'application/pdf', 1000, repeat('e', 64), $1)`,
      [CONTATTI.investitore],
    );
    const persona = { contattoId: CONTATTI.investitore };
    expect((await documentiDi(utenteDiProva("admin"), persona)).map((d) => d.tipo).sort()).toEqual(["contratto", "identita"]);
    const senzaPermessoAdmin = { ...utenteDiProva("admin"), eAdmin: false };
    expect((await documentiDi(senzaPermessoAdmin, persona)).map((d) => d.tipo)).toEqual(["contratto"]);
  });
});

describe("investitori di un'operazione, per dire di chi è un documento", () => {
  it("tutte le persone con una posizione, anche in bozza (il contratto si carica prima della firma)", async () => {
    const admin = utenteDiProva("admin");
    expect(await investitoriOperazione(admin, OPERAZIONI.o1)).toEqual([
      { id: CONTATTI.investitore, nome: "Investitore Uno Esempio" },
      { id: CONTATTI.socio, nome: "Socio Esempio" },
    ]);
    // In o2 l'investitore uno ha solo una bozza: c'è lo stesso.
    expect((await investitoriOperazione(admin, OPERAZIONI.o2)).map((k) => k.id)).toEqual([CONTATTI.investitore, CONTATTI.investitore2]);
  });

  it("a un collaboratore o a un investitore non dice chi c'è nell'operazione (codice e RLS insieme)", async () => {
    expect(await investitoriOperazione(utenteDiProva("tecnico"), OPERAZIONI.o1)).toEqual([]);
    expect(await investitoriOperazione(utenteDiProva("investitore"), OPERAZIONI.o1)).toEqual([]);
  });

  it("il controllo del ruolo è nel codice, non solo nella RLS: con un ruolo esterno non chiede niente al database", async () => {
    // Per collaboratore e investitore la RLS non darebbe comunque righe, e la prova sopra non
    // distingue. Qui l'identità nel database è dell'amministratore, che le vedrebbe tutte: se la
    // funzione interrogasse il database tornerebbero le due persone di O1.
    for (const ruolo of ["collaboratore", "investitore", "cliente"] as const) {
      expect(await investitoriOperazione({ ...utenteDiProva("admin"), ruolo, eAdmin: false }, OPERAZIONI.o1), ruolo).toEqual([]);
    }
    // La stessa identità col suo ruolo vero: la lettura c'è.
    expect(await investitoriOperazione(utenteDiProva("admin"), OPERAZIONI.o1)).toHaveLength(2);
  });

  it("un indirizzo storto non arriva al database", async () => {
    expect(await investitoriOperazione(utenteDiProva("admin"), "non-un-id")).toEqual([]);
  });

  it("l'elenco dei documenti porta la persona a cui appartiene ciascuno", async () => {
    await comeEConferma(
      pg,
      "admin",
      `insert into public.documenti (titolo, tipo, percorso, nome_file, mime, dimensione, impronta, operazione_id, contatto_id, visibile_investitori)
       values ('Contratto di prova di Uno', 'contratto', 'operazioni/x/contratto.pdf', 'contratto.pdf', 'application/pdf', 1000, repeat('c', 64), $1, $2, true)`,
      [OPERAZIONI.o1, CONTATTI.investitore],
    );
    const documenti = await documentiDi(utenteDiProva("admin"), { operazioneId: OPERAZIONI.o1 });
    expect(documenti.find((d) => d.titolo === "Contratto di prova di Uno")?.contatto_id).toBe(CONTATTI.investitore);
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
