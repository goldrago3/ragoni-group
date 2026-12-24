// Il server MCP su un database vero (PGlite con tutte le migrazioni e il seme delle prove dei
// permessi): chi entra con quale token, cosa vede un token di sola lettura, che gli strumenti
// scrivano davvero e solo dove devono, che le Note mie restino fuori portata, e che gli annunci
// passati da Claude trovino doppioni e contatti come quelli scritti nel gestionale.
import type { PGlite } from "@electric-sql/pglite";
import type { CallToolResult } from "@modelcontextprotocol/sdk/types.js";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { BENI, CONTATTI, OPERAZIONI, UTENTI, comeEConferma } from "../test/db/aiuto";
import { chiudiModuli, preparaModuli, utenteDiProva } from "../test/db/moduli/aiuto-moduli";
import { differenzeVeloce, rileggiVeloce } from "@/app/(interno)/conti/risultato";
import { lunediDi, piuGiorni } from "@/app/(interno)/scadenze/_lib/settimane";
import { indirizzoVoce } from "@/app/(interno)/scadenze/tipi";
import { adesso, dataIso } from "@/lib/formato";
import { sql } from "@/server/db/sql";
import type { Database } from "@/server/db/tipi";
import { creaScadenza, scadenzario } from "@/server/moduli/fatture";
import { creaAnnuncio } from "@/server/moduli/mercato";
import { eseguiStrumento, strumentiPer } from "./server";
import { autentica, nuovoToken, type ContestoMcp } from "./token";

let pg: PGlite;
let database: Database;
const token = { admin: "", socio: "", lettura: "", revocato: "", scaduto: "", investitore: "", disattivato: "" };

async function inserisciToken(
  utente: string,
  nome: string,
  opzioni: { permesso?: "lettura" | "scrittura"; revocato?: boolean; scaduto?: boolean } = {},
): Promise<string> {
  const nuovo = nuovoToken();
  await pg.query(
    `insert into public.token_mcp (utente_id, nome, impronta, inizio, permesso, creato_il, scade_il, revocato_il)
     values ($1, $2, $3, $4, $5,
       case when $6 then now() - interval '10 days' else now() end,
       case when $6 then now() - interval '1 day' else now() + interval '90 days' end,
       case when $7 then now() else null end)`,
    [utente, nome, nuovo.impronta, nuovo.inizio, opzioni.permesso ?? "scrittura", opzioni.scaduto ?? false, opzioni.revocato ?? false],
  );
  return nuovo.token;
}

async function contestoDi(valore: string): Promise<ContestoMcp> {
  const esito = await autentica(database, `Bearer ${valore}`);
  if (!esito.ok) throw new Error(`token rifiutato: ${esito.messaggio}`);
  return esito.contesto;
}

async function usa(valore: string, nome: string, argomenti: unknown): Promise<CallToolResult> {
  return eseguiStrumento(nome, argomenti, { db: database, contesto: await contestoDi(valore) });
}

function testo(risultato: CallToolResult): string {
  const primo = risultato.content[0];
  return primo && primo.type === "text" ? primo.text : "";
}

/** Il JSON restituito da uno strumento andato a buon fine. */
function dati<T = Record<string, unknown>>(risultato: CallToolResult): T {
  expect(risultato.isError, testo(risultato)).toBeFalsy();
  return JSON.parse(testo(risultato)) as T;
}

/** Gli eventi «token_rifiutato» scritti dopo l'id `dopoId` (letti dal proprietario del database). */
async function rifiuti(dopoId = 0): Promise<{ id: number; dopo: { inizio: string; motivo: string }; utente_id: string | null; canale: string }[]> {
  const { rows } = await pg.query<{ id: number; dopo: { inizio: string; motivo: string }; utente_id: string | null; canale: string }>(
    "select id::integer as id, dopo, utente_id, canale from public.registro where evento = 'token_rifiutato' and id > $1 order by id",
    [dopoId],
  );
  return rows;
}

/** Il tetto dei token sconosciuti già pieno, come dopo venti token inventati nell'ultima ora. */
async function saturaSconosciuti(): Promise<void> {
  await pg.query(
    `insert into public.contatori_frequenza (chiave, finestra_inizio, conteggio) values ('registro:token_sconosciuto', now(), 20)
     on conflict (chiave) do update set finestra_inizio = now(), conteggio = 20`,
  );
}

async function ultimoId(): Promise<number> {
  return (await pg.query<{ id: number }>("select coalesce(max(id), 0)::integer as id from public.registro")).rows[0]?.id ?? 0;
}

async function riga<T = Record<string, unknown>>(query: string, parametri: unknown[] = []): Promise<T | undefined> {
  return (await pg.query<T>(query, parametri)).rows[0];
}

beforeAll(async () => {
  // preparaModuli: lo stesso database serve anche alle funzioni del gestionale (comeUtente), così
  // una prova confronta lo strumento con il modulo web sugli stessi dati.
  ({ pg, database } = await preparaModuli());
  token.admin = await inserisciToken(UTENTI.admin, "Routine notturna");
  token.socio = await inserisciToken(UTENTI.socio, "Claude del socio");
  token.lettura = await inserisciToken(UTENTI.socio, "Solo lettura", { permesso: "lettura" });
  token.revocato = await inserisciToken(UTENTI.admin, "Revocato", { revocato: true });
  token.scaduto = await inserisciToken(UTENTI.admin, "Scaduto", { scaduto: true });
  token.investitore = await inserisciToken(UTENTI.investitore, "Token di un investitore");
  token.disattivato = await inserisciToken(UTENTI.disattivato, "Socio uscito");
}, 60_000);

afterAll(chiudiModuli);

describe("autenticazione dei token", () => {
  it("rifiuta intestazioni mancanti, malformate e token sconosciuti con lo stesso messaggio", async () => {
    const prima = await ultimoId();
    const esiti = await Promise.all([
      autentica(database, null),
      autentica(database, "Basic abc"),
      autentica(database, `Bearer ${token.admin}x`),
      autentica(database, `Bearer rg_${"A".repeat(43)}`),
    ]);
    for (const esito of esiti) {
      expect(esito).toEqual({ ok: false, stato: 401, messaggio: "Token mancante, scaduto o revocato." });
    }
    // Nel registro solo il token scritto bene, come sistema: le intestazioni malformate sono rumore.
    expect((await rifiuti(prima)).map((r) => ({ ...r.dopo, utente_id: r.utente_id, canale: r.canale }))).toEqual([
      { inizio: "rg_AAAAAAA", motivo: "sconosciuto", utente_id: null, canale: "sistema" },
    ]);
  });

  it("rifiuta token revocati, scaduti, di persone disattivate o che non sono interne", async () => {
    const prima = await ultimoId();
    for (const valore of [token.revocato, token.scaduto, token.disattivato, token.investitore]) {
      const esito = await autentica(database, `Bearer ${valore}`);
      expect(esito.ok).toBe(false);
    }
    // Ognuno nel registro con il suo inizio (quello dell'elenco dei token) e il motivo.
    expect((await rifiuti(prima)).map((r) => r.dopo)).toEqual([
      { inizio: token.revocato.slice(0, 10), motivo: "revocato" },
      { inizio: token.scaduto.slice(0, 10), motivo: "scaduto" },
      { inizio: token.disattivato.slice(0, 10), motivo: "persona non attiva o senza accesso a MCP" },
      { inizio: token.investitore.slice(0, 10), motivo: "persona non attiva o senza accesso a MCP" },
    ]);
  });

  it("token sconosciuti: nel registro al massimo 20 l'ora in tutto; oltre, rifiutati senza scrivere", async () => {
    await saturaSconosciuti();
    const prima = await ultimoId();
    try {
      expect(await autentica(database, `Bearer rg_${"B".repeat(43)}`)).toMatchObject({ ok: false, stato: 401 });
      expect(await rifiuti(prima)).toEqual([]);
    } finally {
      await pg.query("delete from public.contatori_frequenza where chiave = 'registro:token_sconosciuto'");
    }
    expect(await autentica(database, `Bearer rg_${"B".repeat(43)}`)).toMatchObject({ ok: false, stato: 401 });
    expect(await rifiuti(prima)).toHaveLength(1);
  });

  it("un token vero revocato o scaduto si segna anche dopo venti token inventati: conto suo, uno ogni 10 minuti", async () => {
    const revocato = await inserisciToken(UTENTI.admin, "Revocato dopo il furto", { revocato: true });
    const scaduto = await inserisciToken(UTENTI.socio, "Scaduto da poco", { scaduto: true });
    // Chi prova venti token a caso esaurisce il tetto degli sconosciuti, non quello dei token veri.
    await saturaSconosciuti();
    const prima = await ultimoId();
    try {
      for (const valore of [revocato, scaduto, revocato, scaduto]) {
        expect(await autentica(database, `Bearer ${valore}`)).toMatchObject({ ok: false, stato: 401 });
      }
      expect((await rifiuti(prima)).map((r) => r.dopo)).toEqual([
        { inizio: revocato.slice(0, 10), motivo: "revocato" },
        { inizio: scaduto.slice(0, 10), motivo: "scaduto" },
      ]);
      // Passati i dieci minuti, lo stesso token si segna di nuovo.
      await pg.query(
        `update public.contatori_frequenza set finestra_inizio = now() - interval '11 minutes'
         where chiave like 'registro:token_rifiutato:%'`,
      );
      expect(await autentica(database, `Bearer ${revocato}`)).toMatchObject({ ok: false, stato: 401 });
      expect(await rifiuti(prima)).toHaveLength(3);
    } finally {
      await pg.query("delete from public.contatori_frequenza where chiave = 'registro:token_sconosciuto'");
    }
  });

  it("riconosce un token valido: persona, permesso e canale mcp con la seconda verifica", async () => {
    const contesto = await contestoDi(token.lettura);
    expect(contesto).toMatchObject({ utenteId: UTENTI.socio, ruolo: "socio", permesso: "lettura", nomeToken: "Solo lettura" });
    expect(contesto.identita).toEqual({ tipo: "utente", utenteId: UTENTI.socio, aal: "aal2", mfaAttiva: true, canale: "mcp" });
  });

  it("aggiorna l'ultimo uso al massimo una volta l'ora", async () => {
    await contestoDi(token.socio);
    const prima = await riga<{ ultimo_uso_il: Date }>(`select ultimo_uso_il from public.token_mcp where nome = 'Claude del socio' and inizio <> 'rg_efgh'`);
    await contestoDi(token.socio);
    const dopo = await riga<{ ultimo_uso_il: Date }>(`select ultimo_uso_il from public.token_mcp where nome = 'Claude del socio' and inizio <> 'rg_efgh'`);
    expect(prima?.ultimo_uso_il).toBeTruthy();
    expect(dopo?.ultimo_uso_il?.getTime()).toBe(prima?.ultimo_uso_il?.getTime());
  });

  it("oltre 120 richieste al minuto risponde 429", async () => {
    const valore = await inserisciToken(UTENTI.socio, "Frettoloso", { permesso: "lettura" });
    for (let i = 0; i < 120; i++) expect((await autentica(database, `Bearer ${valore}`)).ok).toBe(true);
    expect(await autentica(database, `Bearer ${valore}`)).toMatchObject({ ok: false, stato: 429 });
  });
});

describe("strumenti visibili", () => {
  it("un token di sola lettura non vede gli strumenti che scrivono", async () => {
    const lettura = strumentiPer(await contestoDi(token.lettura)).map((s) => s.nome);
    const scrittura = strumentiPer(await contestoDi(token.socio)).map((s) => s.nome);
    expect(lettura).toEqual(["cerca_immobile", "scheda_immobile", "calcola_max_veloce", "calcola_roi", "scadenze_settimana"]);
    expect(scrittura).toHaveLength(10);
    const rifiutato = await usa(token.lettura, "aggiungi_nota_ai", { codice: "ML-001", testo: "Prova" });
    expect(rifiutato.isError).toBe(true);
  });

  it("nessuno strumento accetta campi per le Note mie", async () => {
    for (const s of strumentiPer(await contestoDi(token.admin))) {
      expect(Object.keys(s.input).some((k) => /note_?mie|notemie/i.test(k)), s.nome).toBe(false);
    }
    const tentativo = await usa(token.admin, "aggiorna_immobile", { codice: "ML-001", noteMie: "scritta da una routine" });
    expect(tentativo.isError).toBe(true);
    expect(testo(tentativo)).toContain("Dati non validi");
  });
});

describe("cerca e scheda", () => {
  it("trova per parole in qualsiasi ordine, per codice e per link", async () => {
    const codice = (await riga<{ codice: string }>(`select codice from public.beni where id = $1`, [BENI.mercato]))?.codice as string;
    const perParole = dati<{ risultati: { codice: string }[] }>(await usa(token.lettura, "cerca_immobile", { testo: "prove via citta esempio" }));
    expect(perParole.risultati.map((r) => r.codice)).toContain(codice);
    const perCodice = dati<{ risultati: { codice: string }[] }>(await usa(token.lettura, "cerca_immobile", { testo: codice.toLowerCase().replace("-", "") }));
    expect(perCodice.risultati[0]?.codice).toBe(codice);
    const perLink = dati<{ risultati: { codice: string }[] }>(await usa(token.lettura, "cerca_immobile", { testo: "https://www.annunci.esempio.test/1?utm_source=x" }));
    expect(perLink.risultati.map((r) => r.codice)).toEqual([codice]);
  });

  it("la scheda non contiene le Note mie", async () => {
    // L'amministratore dal gestionale (canale web, seconda verifica) le può scrivere.
    await comeEConferma(
      pg,
      "admin",
      `insert into public.beni_riservati (id, note_mie) values ($1, 'Riservata a Luca') on conflict (id) do update set note_mie = excluded.note_mie`,
      [BENI.mercato],
    );
    expect((await riga<{ note_mie: string }>(`select note_mie from public.beni_riservati where id = $1`, [BENI.mercato]))?.note_mie).toBe(
      "Riservata a Luca",
    );
    const codice = (await riga<{ codice: string }>(`select codice from public.beni where id = $1`, [BENI.mercato]))?.codice as string;
    const scheda = await usa(token.admin, "scheda_immobile", { codice });
    expect(testo(scheda)).not.toMatch(/note_mie|Riservata a Luca/);
    expect(dati<{ noteAi: unknown[] }>(scheda).noteAi.length).toBeGreaterThan(0);
  });
});

describe("aggiungi annuncio", () => {
  it("crea l'immobile in Pipeline con codice e nome, e trova il contatto per telefono", async () => {
    const esito = dati<{ creato: boolean; codice: string; nome: string }>(
      await usa(token.socio, "aggiungi_annuncio", {
        link: "https://www.portale.esempio.test/annunci/987?utm_campaign=mail",
        comune: "Quartu Sant'Elena",
        via: "Via dei Dati Finti",
        civico: "7",
        zona: "Poetto",
        mq: 95,
        prezzoRichiesto: 189000,
        categoria: "fraz",
        contatto: { nome: "Agente Immaginario", telefono: "+39 000 0000003" },
        notaAi: "Trovato dalla routine: due bagni, frazionabile.",
      }),
    );
    expect(esito.creato).toBe(true);
    expect(esito.codice).toMatch(/^ML-\d{3}$/);
    expect(esito.nome).toBe("Quartu Sant'Elena - Via dei Dati Finti 7 (Poetto)");
    const annuncio = await riga<{ stato: string; contatto_id: string; link: string }>(
      `select a.stato, a.contatto_id, b.link from public.annunci a join public.beni b on b.id = a.bene_id where b.codice = $1`,
      [esito.codice],
    );
    expect(annuncio).toEqual({ stato: "da_chiamare", contatto_id: CONTATTI.agente, link: "https://portale.esempio.test/annunci/987" });
    const nota = await riga<{ autore: string }>(`select n.autore from public.note_ai n join public.beni b on b.id = n.bene_id where b.codice = $1`, [esito.codice]);
    expect(nota?.autore).toBe("Claude del socio");
  });

  it("non crea doppioni: stesso link con altri parametri, o stesso indirizzo", async () => {
    const perLink = dati<{ creato: boolean; doppione: boolean; trovatoPer: string }>(
      await usa(token.socio, "aggiungi_annuncio", { link: "portale.esempio.test/annunci/987/#foto", comune: "Altrove" }),
    );
    expect(perLink).toMatchObject({ creato: false, doppione: true, trovatoPer: "link" });
    const perIndirizzo = dati<{ creato: boolean; trovatoPer: string }>(
      await usa(token.socio, "aggiungi_annuncio", {
        link: "https://altro-portale.esempio.test/x/1",
        comune: "Quartu Sant'Elena",
        via: "Via dei Dati Finti",
        civico: "7",
        zona: "Poetto",
      }),
    );
    expect(perIndirizzo).toMatchObject({ creato: false, trovatoPer: "indirizzo" });
    const quanti = await riga<{ n: number }>(`select count(*)::int as n from public.beni where comune = 'Quartu Sant''Elena'`);
    expect(quanti?.n).toBe(1);
  });

  it("rifiuta un link che non è un indirizzo web", async () => {
    const esito = await usa(token.socio, "aggiungi_annuncio", { link: "javascript:alert(1)", comune: "Cagliari" });
    expect(esito.isError).toBe(true);
  });
});

describe("aggiungi annuncio: le stesse regole del gestionale", () => {
  // Lo stesso annuncio scritto da Claude (lo strumento) o da una persona («Aggiungi alla Pipeline»,
  // creaAnnuncio) deve trovare lo stesso immobile e lo stesso contatto: la regola sta in un posto
  // solo, src/server/annunci.ts. Dati suoi, in un comune inventato: l'ordine delle prove non conta.
  const COMUNE = "Paese dei Due Canali";
  type Contatto = { nome: string; telefono?: string; email?: string };
  let progressivo = 0;

  async function nuovoContatto(nome: string, telefono: string | null, email: string | null): Promise<string> {
    const esito = await comeEConferma(
      pg,
      "socio",
      "insert into public.contatti (tipo, nome, categorie, telefono, email) values ('persona', $1, array['agente']::text[], $2, $3) returning id",
      [nome, telefono, email],
    );
    return (esito.rows[0] as { id: string }).id;
  }

  /** Un annuncio nuovo da Claude: il contatto scelto (l'id dal database) e come lo racconta lo strumento. */
  async function daClaude(contatto: Contatto) {
    progressivo += 1;
    const esito = dati<{ creato: boolean; codice: string; contatto: { nome: string; trovatoPer: string | null; aggiunti: string[]; nonSalvati: string[] } }>(
      await usa(token.socio, "aggiungi_annuncio", {
        link: `https://annunci.esempio.test/due-canali/${progressivo}`,
        comune: COMUNE,
        via: "Via di Claude",
        civico: String(progressivo),
        contatto,
      }),
    );
    expect(esito.creato).toBe(true);
    const annuncio = await riga<{ contatto_id: string }>(
      `select a.contatto_id from public.annunci a join public.beni b on b.id = a.bene_id where b.codice = $1`,
      [esito.codice],
    );
    return { id: annuncio?.contatto_id, ...esito.contatto };
  }

  /** Lo stesso annuncio dal gestionale, come il socio dal telefono. */
  async function dalGestionale(contatto: Contatto) {
    progressivo += 1;
    const esito = await creaAnnuncio(utenteDiProva("socio"), {
      comune: COMUNE,
      via: "Via del Gestionale",
      civico: String(progressivo),
      struttura: "da_decidere",
      stato: "da_chiamare",
      nuovoContatto: { ...contatto, privato: false },
    });
    if (!esito.creato || !esito.contatto) throw new Error("Annuncio o contatto mancante");
    const { id, nome, trovatoPer, aggiunti, nonSalvati } = esito.contatto;
    return { id, nome, trovatoPer, aggiunti, nonSalvati };
  }

  it("trovano lo stesso contatto: prima l'email, poi il telefono, poi il nome se i recapiti non lo contraddicono", async () => {
    const primaFiliale = await nuovoContatto("Agenzia Gemella Finta", "+39 000 8100001", null);
    const secondaFiliale = await nuovoContatto("Agenzia Gemella Finta", "+39 000 8100002", "gemella.due@esempio.test");
    const proprietaria = await nuovoContatto("Proprietaria Gemella Finta", null, null);
    const casi: [Contatto, string, string, string[]][] = [
      [{ nome: "Nome Qualunque Finto", email: "Gemella.Due@Esempio.test" }, secondaFiliale, "email", []],
      [{ nome: "Agenzia Gemella Finta", telefono: "+390008100001" }, primaFiliale, "telefono", []],
      [{ nome: "proprietaria gemella finta" }, proprietaria, "nome", []],
      // L'email di una filiale e il telefono dell'altra: vince l'email, il telefono non si copia.
      [{ nome: "Agenzia Gemella Finta", telefono: "+39 000 8100001", email: "gemella.due@esempio.test" }, secondaFiliale, "email", ["telefono"]],
    ];
    for (const [contatto, atteso, trovatoPer, nonSalvati] of casi) {
      const claude = await daClaude(contatto);
      expect(claude, JSON.stringify(contatto)).toMatchObject({ id: atteso, trovatoPer, aggiunti: [], nonSalvati });
      expect(await dalGestionale(contatto), JSON.stringify(contatto)).toEqual(claude);
    }
  });

  it("un omonimo con un altro telefono è un'altra persona, e i recapiti che mancano si aggiungono, da tutti e due i canali", async () => {
    const filiale = await nuovoContatto("Agenzia Omonima Due Canali", "+39 000 8200001", null);
    // Claude scrive lo stesso nome con un numero nuovo: non è la filiale che c'è, si crea un contatto.
    const claude = await daClaude({ nome: "Agenzia Omonima Due Canali", telefono: "+39 000 8200002" });
    expect(claude.trovatoPer).toBeNull();
    expect(claude.id).not.toBe(filiale);
    // Dal gestionale gli stessi dati trovano quel contatto nuovo, per telefono.
    expect(await dalGestionale({ nome: "Agenzia Omonima Due Canali", telefono: "+39 000 8200002" })).toMatchObject({ id: claude.id, trovatoPer: "telefono" });

    // Un contatto senza recapiti, trovato per nome, riceve il telefono scritto anche da Claude.
    const senzaNumero = await nuovoContatto("Venditrice Senza Numero Finta", null, null);
    expect(await daClaude({ nome: "Venditrice Senza Numero Finta", telefono: "+39 000 8200003" })).toMatchObject({
      id: senzaNumero,
      trovatoPer: "nome",
      aggiunti: ["telefono"],
      nonSalvati: [],
    });
    expect((await riga<{ telefono: string }>(`select telefono from public.contatti where id = $1`, [senzaNumero]))?.telefono).toBe("+39 000 8200003");
    expect(await dalGestionale({ nome: "Venditrice Senza Numero Finta", telefono: "+39 000 8200003" })).toMatchObject({
      id: senzaNumero,
      trovatoPer: "telefono",
      aggiunti: [],
    });
  });

  it("trovano lo stesso doppione: il link pulito vale più dell'indirizzo", async () => {
    const crea = async (civico: string, link: string) => {
      const esito = await creaAnnuncio(utenteDiProva("socio"), { comune: COMUNE, via: "Via dei Doppioni", civico, link, struttura: "da_decidere", stato: "da_chiamare" });
      if (!esito.creato) throw new Error(`Doppione inatteso: ${esito.doppione.codice}`);
      return esito.codice;
    };
    const primo = await crea("1", "https://annunci.esempio.test/doppioni/1");
    const secondo = await crea("2", "https://annunci.esempio.test/doppioni/2");
    // Sempre l'indirizzo del primo: con il link del secondo (scritto con www e tracciamento) vince il link.
    const casi: [string, string, "link" | "indirizzo"][] = [
      ["www.annunci.esempio.test/doppioni/2?utm_source=prova#foto", secondo, "link"],
      ["https://annunci.esempio.test/doppioni/altro", primo, "indirizzo"],
    ];
    for (const [link, codice, per] of casi) {
      const claude = dati(await usa(token.socio, "aggiungi_annuncio", { link, comune: COMUNE, via: "Via dei Doppioni", civico: "1" }));
      expect(claude, link).toMatchObject({ creato: false, doppione: true, codice, trovatoPer: per, statoPipeline: "da_chiamare" });
      const gestionale = await creaAnnuncio(utenteDiProva("socio"), { link, comune: COMUNE, via: "Via dei Doppioni", civico: "1", struttura: "da_decidere", stato: "da_chiamare" });
      expect(gestionale, link).toMatchObject({ creato: false, doppione: { codice, per, stato: "da_chiamare" } });
    }
    const quanti = await riga<{ n: number }>(`select count(*)::int as n from public.beni where comune = $1 and via = 'Via dei Doppioni'`, [COMUNE]);
    expect(quanti?.n).toBe(2);
  });
});

describe("aggiorna e archivia", () => {
  it("aggiorna stato, prossima mossa e quando della Pipeline", async () => {
    const codice = (await riga<{ codice: string }>(`select codice from public.beni where id = $1`, [BENI.mercato]))?.codice as string;
    const esito = dati<{ aggiornati: string[] }>(
      await usa(token.admin, "aggiorna_immobile", { codice, stato: "offerta_fatta", prossimaMossa: "Attendere risposta", quando: "2030-01-15" }),
    );
    expect(esito.aggiornati).toContain("pipeline");
    const annuncio = await riga<{ stato: string; prossima_mossa: string; quando: string }>(
      `select stato, prossima_mossa, quando::text as quando from public.annunci where bene_id = $1`,
      [BENI.mercato],
    );
    expect(annuncio).toEqual({ stato: "offerta_fatta", prossima_mossa: "Attendere risposta", quando: "2030-01-15" });
  });

  it("le modifiche dal server MCP finiscono nel registro con canale mcp", async () => {
    const voce = await riga<{ canale: string; utente_id: string }>(
      `select canale, utente_id from public.registro where tabella = 'annunci' and azione = 'modifica' order by id desc limit 1`,
    );
    expect(voce).toEqual({ canale: "mcp", utente_id: UTENTI.admin });
  });

  it("archivia con motivo e annota la spiegazione in coda", async () => {
    const codice = (await riga<{ codice: string }>(`select codice from public.beni where id = $1`, [BENI.mercato]))?.codice as string;
    dati(await usa(token.admin, "archivia_immobile", { codice, motivo: "prezzo_numeri", nota: "Venditore fermo sul prezzo." }));
    const annuncio = await riga<{ stato: string; motivo: string; stato_prima: string }>(
      `select stato, motivo, stato_prima from public.annunci where bene_id = $1`,
      [BENI.mercato],
    );
    expect(annuncio).toEqual({ stato: "archiviato", motivo: "prezzo_numeri", stato_prima: "offerta_fatta" });
    const due = await usa(token.admin, "archivia_immobile", { codice, motivo: "zona" });
    expect(due.isError).toBe(true);
  });

  it("scarta un lotto d'asta dal censimento", async () => {
    const codice = (await riga<{ codice: string }>(`select codice from public.beni where id = $1`, [BENI.asta]))?.codice as string;
    dati(await usa(token.socio, "archivia_immobile", { codice, motivo: "occupato", nota: "Occupato dal debitore." }));
    const lotto = await riga<{ censimento: string; stato: string }>(`select censimento, stato from public.lotti where bene_id = $1`, [BENI.asta]);
    expect(lotto).toEqual({ censimento: "scartato", stato: "abbandonato" });
  });
});

describe("le Note mie restano dell'amministratore", () => {
  it("il database rifiuta le Note mie dal canale mcp, anche all'amministratore", async () => {
    const contesto = await contestoDi(token.admin);
    await expect(
      database.come(contesto.identita, (tx) =>
        tx.esegui(sql`
          insert into public.beni_riservati (id, note_mie) values (${BENI.operazione}, 'da una routine')
          on conflict (id) do update set note_mie = excluded.note_mie
        `),
      ),
    ).rejects.toMatchObject({ codice: "permesso" });
    await expect(
      database.come(contesto.identita, (tx) =>
        tx.esegui(sql`
          with b as (insert into public.beni (canale, comune, via) values ('mercato', 'Città Esempio', 'Via Esempio') returning id)
          insert into public.beni_riservati (id, note_mie) select id, 'nota' from b
        `),
      ),
    ).rejects.toMatchObject({ codice: "permesso" });
    expect((await riga<{ note_mie: string }>(`select note_mie from public.beni_riservati where id = $1`, [BENI.mercato]))?.note_mie).toBe(
      "Riservata a Luca",
    );
  });
});

describe("note AI", () => {
  it("si aggiungono in coda su un'operazione, con l'autore del token", async () => {
    const codice = (await riga<{ codice: string }>(`select codice from public.operazioni where id = $1`, [OPERAZIONI.o1]))?.codice as string;
    const esito = dati<{ aggiunta: boolean }>(await usa(token.socio, "aggiungi_nota_ai", { codice, su: "operazione", testo: "Rogito spostato di una settimana." }));
    expect(esito.aggiunta).toBe(true);
    const nota = await riga<{ autore: string; testo: string }>(`select autore, testo from public.note_ai where operazione_id = $1`, [OPERAZIONI.o1]);
    expect(nota).toEqual({ autore: "Claude del socio", testo: "Rogito spostato di una settimana." });
  });

  it("un codice inesistente dà un errore leggibile", async () => {
    const esito = await usa(token.socio, "aggiungi_nota_ai", { codice: "ML-999", testo: "?" });
    expect(esito.isError).toBe(true);
    expect(testo(esito)).toBe("Nessun immobile con codice ML-999.");
  });
});

describe("calcoli", () => {
  it("max veloce con i parametri in vigore, dichiarati di esempio", async () => {
    const esito = dati<{ conLavoriMassimi: { prezzoMax: number | null }; parametriDiEsempio: boolean; etichettaFiscale: string }>(
      await usa(token.lettura, "calcola_max_veloce", { mq: 100, uscitaEuroMq: 2500, pratiche: 8000 }),
    );
    expect(esito.parametriDiEsempio).toBe(true);
    expect(esito.etichettaFiscale).toBe("Stima, da validare col commercialista");
    expect(esito.conLavoriMassimi.prezzoMax).toBeGreaterThan(0);
  });

  it("salvare un calcolo richiede un token di scrittura", async () => {
    const esito = await usa(token.lettura, "calcola_max_veloce", { mq: 100, uscitaEuroMq: 2500, salvaSu: "ML-001" });
    expect(esito.isError).toBe(true);
    expect(testo(esito)).toBe("Questo token è di sola lettura.");
  });

  it("max veloce salvato su un immobile: i dati come dalla pagina, provvigione d'acquisto compresa, e si rileggono uguali", async () => {
    const creato = await comeEConferma(
      pg,
      "socio",
      "insert into public.beni (canale, comune, via, civico, mq_commerciali) values ('mercato', 'Paese del Veloce', 'Via Svelta', '1', 100) returning id, codice",
    );
    const bene = creato.rows[0] as { id: string; codice: string };
    const esito = dati<{ salvatoSu: string | null }>(
      await usa(token.socio, "calcola_max_veloce", { uscitaEuroMq: 2500, pratiche: 8000, senzaProvvigioneAcquisto: true, salvaSu: bene.codice }),
    );
    expect(esito.salvatoSu).toBe(bene.codice);
    const calcolo = await riga<{ dati: unknown; parametri: unknown; offerta_max: number; prezzo_limite: number }>(
      `select dati, parametri, offerta_max::float8 as offerta_max, prezzo_limite::float8 as prezzo_limite
       from public.calcoli where bene_id = $1 and tipo = 'veloce'`,
      [bene.id],
    );
    // La forma di /conti/max-veloce: l'input intero del motore (i mq letti dall'immobile).
    expect(calcolo?.dati).toEqual({ mq: 100, zona: null, uscitaEuroMq: 2500, pratiche: 8000, senzaProvvigioneAcquisto: true });
    // /conti/[id] rifà il conto con i dati e i parametri salvati: i numeri tornano con quelli salvati.
    const riletto = rileggiVeloce(calcolo?.dati, calcolo?.parametri);
    expect(riletto.input.senzaProvvigioneAcquisto).toBe(true);
    expect(differenzeVeloce({ offertaMax: calcolo?.offerta_max ?? null, prezzoLimite: calcolo?.prezzo_limite ?? null }, riletto.risultato)).toEqual([]);
  });

  it("calcolo ROI salvato come preventivo, con offerta max sull'immobile", async () => {
    const codice = (await riga<{ codice: string }>(`select codice from public.beni where id = $1`, [BENI.operazione]))?.codice as string;
    const esito = dati<{ esito: string; offertaMax: number; salvatoSu: string; nota: string }>(
      await usa(token.admin, "calcola_roi", {
        prezzoAcquisto: 150000,
        unitaFinali: [{ nome: "Unità A", prezzo: 170000 }, { nome: "Unità B", prezzo: 180000 }],
        durataMesi: { peggiore: 18, target: 14, migliore: 12 },
        renditaCatastale: 700,
        mqCommerciali: 150,
        notaioOneriAsta: 3000,
        opere: 90000,
        imprevisti: 9000,
        tecnicoPratiche: 12000,
        altriCosti: { condominio: 1500, comuneCatasto: 500, costiMutuo: 0, utenzeVolture: 800, assicurazione: 600, avvocato: 0, stagingRenderPulizie: 1500, altroForfait: 1000 },
        salvaSu: codice,
      }),
    );
    expect(esito.salvatoSu).toBe(codice);
    expect(esito.nota).toBe("Stima, da validare col commercialista");
    const calcolo = await riga<{ tipo: string; versione: number; offerta_max: string; esito: string | null; parametri_esempio: boolean }>(
      `select tipo, versione, offerta_max, esito, parametri_esempio from public.calcoli where bene_id = $1 order by creato_il desc limit 1`,
      [BENI.operazione],
    );
    expect(calcolo).toMatchObject({ tipo: "preventivo", versione: 1, parametri_esempio: true });
    expect(Number(calcolo?.offerta_max)).toBeCloseTo(esito.offertaMax, 2);
    const bene = await riga<{ fonte_max: string; offerta_max: string }>(`select fonte_max, offerta_max from public.beni_riservati where id = $1`, [
      BENI.operazione,
    ]);
    expect(bene?.fonte_max).toBe("calcolo");
  });

  it("rifiuta voci di costo sconosciute invece di ignorarle", async () => {
    const esito = await usa(token.admin, "calcola_roi", {
      prezzoAcquisto: 100000,
      unitaFinali: [{ nome: "Unica", prezzo: 200000 }],
      durataMesi: 12,
      altriCosti: { mutuo: 100 },
    });
    expect(esito.isError).toBe(true);
  });
});

describe("cassa e scadenze", () => {
  it("registra uno spostamento dal salvadanaio di una persona a quello di un'operazione", async () => {
    const codice = (await riga<{ codice: string }>(`select codice from public.operazioni where id = $1`, [OPERAZIONI.o1]))?.codice as string;
    const esito = dati<{ salvadanaio: string; verso: string; effettoBanca: number }>(
      await usa(token.admin, "registra_movimento", {
        salvadanaio: "Socio Esempio",
        tipo: "spostamento",
        verso: codice,
        importo: 5000,
        descrizione: "Capitale per le opere",
      }),
    );
    expect(esito).toMatchObject({ salvadanaio: "Socio Esempio", verso: "Operazione O1", effettoBanca: 0 });
  });

  it("una spesa vuole la voce: il database lo impone", async () => {
    const esito = await usa(token.admin, "registra_movimento", { salvadanaio: "Operazione O1", tipo: "spesa", importo: 100, descrizione: "Senza voce" });
    expect(esito.isError).toBe(true);
  });

  it("le scadenze della settimana sono quelle della pagina Scadenze: stessa fonte, stesse regole", async () => {
    type Voce = { data: string; ora: string | null; tipo: string; titolo: string; scaduta: boolean; pagina: string | null };
    type Esito = { oggi: string; fino: string; scaduteAperte: number; daPagare: { importo: number }; scadenze: Voce[] };
    const oggi = dataIso(adesso());
    // Una scadenza scritta a mano di 45 giorni fa, ancora aperta: la pagina la mostra tra le
    // scadute (prima lo strumento guardava solo gli ultimi 30 giorni).
    const vecchia = await creaScadenza(utenteDiProva("socio"), { titolo: "Visura dimenticata di prova", data: piuGiorni(oggi, -45), tipo: "documento" });
    const socio = utenteDiProva("socio");
    for (const settimane of [1, 4]) {
      const esito = dati<Esito>(await usa(token.lettura, "scadenze_settimana", { settimane }));
      const pagina = await scadenzario(socio, { settimane, oggi });
      expect(esito.fino).toBe(pagina.fine);
      expect(esito.scaduteAperte).toBe(pagina.scadute);
      expect(esito.daPagare.importo).toBe(pagina.somme.daPagare.importo);
      expect(esito.scadenze.map((v) => [v.data, v.ora, v.tipo, v.titolo, v.pagina])).toEqual(
        pagina.voci.map((v) => [v.data, v.ora, v.tipo, v.titolo, indirizzoVoce(v)]),
      );
    }
    // Di norma questa settimana: fino a domenica, con la vecchia scaduta in testa.
    const settimana = dati<Esito>(await usa(token.lettura, "scadenze_settimana", {}));
    expect(settimana.fino).toBe(piuGiorni(lunediDi(oggi), 6));
    expect(settimana.scadenze.every((v) => v.data <= settimana.fino)).toBe(true);
    expect(settimana.scadenze[0]).toMatchObject({ titolo: "Visura dimenticata di prova", scaduta: true, pagina: `/scadenze/${vecchia.id}` });
    // Senza le scadute restano solo quelle da oggi; con un gruppo solo i suoi tipi.
    const senza = dati<Esito>(await usa(token.lettura, "scadenze_settimana", { settimane: 4, conScadute: false }));
    expect(senza.scadenze.length).toBeGreaterThan(0);
    expect(senza.scadenze.every((v) => !v.scaduta && v.data >= oggi)).toBe(true);
    const soldi = dati<Esito>(await usa(token.lettura, "scadenze_settimana", { settimane: 4, gruppo: "soldi" }));
    expect(soldi.scadenze.length).toBeGreaterThan(0);
    expect(soldi.scadenze.every((v) => ["pagamento", "incasso", "fiscale"].includes(v.tipo))).toBe(true);
    // Il vecchio parametro dei giorni non c'è più: l'errore lo dice, non si inventa una settimana.
    expect((await usa(token.lettura, "scadenze_settimana", { giorni: 30 })).isError).toBe(true);
  });
});
