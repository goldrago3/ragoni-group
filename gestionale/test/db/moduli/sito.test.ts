// Prove del sito pubblico dentro il gestionale (src/server/moduli/sito.ts) sul database di prova:
// le richieste da lavorare si vedono per prime, stato e note si salvano, una richiesta diventa una
// persona della rubrica una volta sola, gli iscritti si filtrano e si disiscrivono, e chi non è
// interno con la seconda verifica non vede niente. Nomi ed email inventati.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { PGlite } from "@electric-sql/pglite";
import {
  disiscrivi,
  elencoIscritti,
  elencoRichieste,
  lavoraIscritto,
  lavoraRichiesta,
  richiestaInRubrica,
  schedaIscritto,
  schedaRichiesta,
} from "@/server/moduli/sito";
import { come } from "../aiuto";
import { chiudiModuli, preparaModuli, utenteDiProva } from "./aiuto-moduli";

let pg: PGlite;
const id: Record<string, string> = {};
beforeAll(async () => {
  ({ pg } = await preparaModuli());
  const r = await pg.query<{ id: string; nome: string }>(
    `insert into public.richieste (tipo, stato, nome, telefono, email, messaggio) values
       ('vendita', 'nuova', 'Sito Venditore', '333 000 1111', 'venditore@sito-prova.it', 'Vendo un trilocale in centro'),
       ('contatto', 'chiusa', 'Sito Chiusa', null, 'chiusa@sito-prova.it', 'Già sentita'),
       ('richiamata', 'spam', 'Sito Spam', '000', null, null)
     returning id, nome`,
  );
  for (const riga of r.rows) id[riga.nome] = riga.id;
  const i = await pg.query<{ id: string; email: string }>(
    `insert into public.iscritti (email, cerco) values ('uno@sito-prova.it', 'vendita'), ('due@sito-prova.it', 'affitto') returning id, email`,
  );
  for (const riga of i.rows) id[riga.email] = riga.id;
});
afterAll(chiudiModuli);

describe("richieste", () => {
  it("senza filtro si vedono solo quelle da lavorare, con i conteggi per stato", async () => {
    const e = await elencoRichieste(utenteDiProva("socio"), { testo: "sito", pagina: 1, perPagina: 50 });
    expect(e.righe.map((r) => r.nome)).toEqual(["Sito Venditore"]);
    expect(e.perStato).toMatchObject({ nuova: 1, chiusa: 1, spam: 1 });
    const chiuse = await elencoRichieste(utenteDiProva("socio"), { testo: "sito", stato: "chiusa", pagina: 1, perPagina: 50 });
    expect(chiuse.righe.map((r) => r.nome)).toEqual(["Sito Chiusa"]);
    const perTelefono = await elencoRichieste(utenteDiProva("socio"), { testo: "3330001111", pagina: 1, perPagina: 50 });
    expect(perTelefono.righe.map((r) => r.nome)).toEqual(["Sito Venditore"]);
  });
  it("stato e note si salvano", async () => {
    await lavoraRichiesta(utenteDiProva("socio"), id["Sito Venditore"]!, { stato: "in_corso", note: "Richiamare lunedì" });
    const s = await schedaRichiesta(utenteDiProva("socio"), id["Sito Venditore"]!);
    expect(s).toMatchObject({ stato: "in_corso", note: "Richiamare lunedì", contatto: null });
  });
  it("in rubrica una volta sola, come venditore", async () => {
    const primo = await richiestaInRubrica(utenteDiProva("socio"), id["Sito Venditore"]!);
    expect(primo.nuovo).toBe(true);
    const secondo = await richiestaInRubrica(utenteDiProva("socio"), id["Sito Venditore"]!);
    expect(secondo).toEqual({ ...primo, nuovo: false });
    const c = await come<{ categorie: string[]; email: string }>(pg, "admin", "select categorie, email from public.contatti where id = $1", [primo.id]);
    expect(c.righe[0]).toEqual({ categorie: ["venditore"], email: "venditore@sito-prova.it" });
    expect((await schedaRichiesta(utenteDiProva("socio"), id["Sito Venditore"]!))?.contatto?.id).toBe(primo.id);
  });
  it("chi non ha la seconda verifica non vede niente", async () => {
    const e = await elencoRichieste(utenteDiProva("socio", { aal: "aal1" }), { pagina: 1, perPagina: 50 });
    expect(e.totale).toBe(0);
  });
});

describe("iscritti", () => {
  it("filtri, stato e note, disiscrizione", async () => {
    const tutti = await elencoIscritti(utenteDiProva("socio"), { testo: "sito-prova", consenso: "attivi", pagina: 1, perPagina: 50 });
    expect(tutti.totale).toBe(2);
    const affitto = await elencoIscritti(utenteDiProva("socio"), { testo: "sito-prova", consenso: "attivi", cerco: "affitto", pagina: 1, perPagina: 50 });
    expect(affitto.righe.map((r) => r.email)).toEqual(["due@sito-prova.it"]);
    await lavoraIscritto(utenteDiProva("socio"), id["uno@sito-prova.it"]!, { stato: "contattato", note: "Cerca un bilocale" });
    await disiscrivi(utenteDiProva("socio"), id["due@sito-prova.it"]!);
    const attivi = await elencoIscritti(utenteDiProva("socio"), { testo: "sito-prova", consenso: "attivi", pagina: 1, perPagina: 50 });
    expect(attivi.righe.map((r) => [r.email, r.stato, r.note])).toEqual([["uno@sito-prova.it", "contattato", "Cerca un bilocale"]]);
    expect((await schedaIscritto(utenteDiProva("socio"), id["due@sito-prova.it"]!))?.disiscritto_il).not.toBeNull();
  });
});
