// Le regole del database oltre la matrice dei permessi: isolamento fra investitori e fra
// clienti, MFA, Note mie, registro in sola aggiunta, codici e nomi leggibili, SAL e diario
// dei collaboratori, cassa e quadratura, privacy.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { PGlite } from "@electric-sql/pglite";
import {
  BENI, CANTIERI, CONTATTI, OPERAZIONI, POSIZIONI, SAL, SALVADANAI, UTENTI,
  come, comeEConferma, creaDatabaseDiProva,
} from "./aiuto";

let pg: PGlite;

beforeAll(async () => {
  pg = await creaDatabaseDiProva();
});

afterAll(async () => {
  await pg?.close();
});

describe("un investitore non vede mai i dati di un altro", () => {
  it("posizioni: solo le sue, e non le bozze", async () => {
    const uno = await come<{ id: string }>(pg, "investitore", "select id from public.posizioni");
    expect(uno.righe.map((r) => r.id)).toEqual([POSIZIONI.investitoreO1]);
    const due = await come<{ id: string }>(pg, "investitore2", "select id from public.posizioni");
    expect(due.righe.map((r) => r.id)).toEqual([POSIZIONI.investitore2O2]);
  });

  it("flussi: solo quelli delle sue posizioni", async () => {
    const r = await come<{ posizione_id: string }>(pg, "investitore", "select distinct posizione_id from public.flussi");
    expect(r.righe.map((x) => x.posizione_id)).toEqual([POSIZIONI.investitoreO1]);
    const r2 = await come<{ posizione_id: string }>(pg, "investitore2", "select distinct posizione_id from public.flussi");
    expect(r2.righe.map((x) => x.posizione_id)).toEqual([POSIZIONI.investitore2O2]);
  });

  it("documenti: solo quelli condivisi delle sue operazioni", async () => {
    const r = await come<{ titolo: string }>(pg, "investitore", "select titolo from public.documenti");
    expect(r.righe.map((x) => x.titolo)).toEqual(["Rendiconto O1 per investitori"]);
    const r2 = await come<{ titolo: string }>(pg, "investitore2", "select titolo from public.documenti");
    expect(r2.righe.map((x) => x.titolo)).toEqual(["Rendiconto O2 per investitori"]);
  });

  it("area riservata: il riepilogo contiene solo le sue operazioni", async () => {
    const r = await come<{ operazione_id: string }>(pg, "investitore", "select operazione_id from public.area_mie_operazioni()");
    expect(r.righe.map((x) => x.operazione_id)).toEqual([OPERAZIONI.o1]);
    const r2 = await come<{ operazione_id: string }>(pg, "investitore2", "select operazione_id from public.area_mie_operazioni()");
    expect(r2.righe.map((x) => x.operazione_id)).toEqual([OPERAZIONI.o2]);
  });

  it("area riservata: nessuna operazione per chi non è investitore (anche se interno)", async () => {
    for (const chi of ["cliente", "tecnico", "estraneo", "socio"] as const) {
      const r = await come(pg, chi, "select * from public.area_mie_operazioni()");
      expect(r.righe, chi).toEqual([]);
    }
    const anon = await come(pg, "anon", "select * from public.area_mie_operazioni()");
    expect(anon.codice).toBe("42501");
  });

  it("nessun accesso a rubrica, operazioni, cassa e registro", async () => {
    for (const tabella of ["contatti", "contatti_riservati", "operazioni", "movimenti", "salvadanai", "registro", "fatture"]) {
      const r = await come<{ n: number }>(pg, "investitore", `select count(*)::int as n from public.${tabella}`);
      expect(r.righe[0]?.n, tabella).toBe(0);
    }
  });

  it("ricerca globale e scadenzario: niente dell'altro investitore", async () => {
    const r = await come<{ titolo: string }>(pg, "investitore", "select titolo from public.ricerca_globale");
    expect(r.righe.map((x) => x.titolo)).toEqual(["Rendiconto O1 per investitori"]);
    const s = await come(pg, "investitore", "select * from public.scadenzario");
    expect(s.righe).toEqual([]);
  });
});

describe("un cliente vede solo il suo cantiere", () => {
  it("cantiere, bene, diario, SAL, pagamenti e fatture sono i suoi", async () => {
    const cantieri = await come<{ id: string }>(pg, "cliente", "select id from public.cantieri");
    expect(cantieri.righe.map((x) => x.id)).toEqual([CANTIERI.a]);
    const beni = await come<{ id: string }>(pg, "cliente", "select id from public.beni");
    expect(beni.righe.map((x) => x.id)).toEqual([BENI.clienteA]);
    const diario = await come<{ testo: string }>(pg, "cliente", "select testo from public.diario");
    expect(diario.righe.map((x) => x.testo)).toEqual(["Iniziate le demolizioni."]);
    const sal = await come<{ id: string }>(pg, "cliente", "select id from public.sal");
    expect(sal.righe.map((x) => x.id)).toEqual([SAL.aImpresa]);
    const fatture = await come<{ controparte_id: string }>(pg, "cliente", "select controparte_id from public.fatture");
    expect(fatture.righe.map((x) => x.controparte_id)).toEqual([CONTATTI.cliente]);
    const pagamenti = await come<{ cantiere_id: string }>(pg, "cliente", "select distinct cantiere_id from public.pagamenti");
    expect(pagamenti.righe.map((x) => x.cantiere_id)).toEqual([CANTIERI.a]);
  });

  it("il secondo cliente non vede l'offerta in bozza né la fattura in bozza", async () => {
    const offerte = await come(pg, "cliente2", "select * from public.offerte_renovation");
    expect(offerte.righe).toEqual([]);
    const fatture = await come(pg, "cliente2", "select * from public.fatture");
    expect(fatture.righe).toEqual([]);
  });

  it("scadenzario: solo le date del suo cantiere", async () => {
    const r = await come<{ riferimento_id: string }>(pg, "cliente", "select distinct riferimento_id from public.scadenzario where riferimento = 'cantiere'");
    expect(r.righe.map((x) => x.riferimento_id)).toEqual([CANTIERI.a]);
  });
});

describe("MFA: amministratore e soci contano solo con la seconda verifica", () => {
  it("senza aal2 non vedono nulla del gestionale", async () => {
    for (const chi of ["admin", "socio"] as const) {
      const r = await come<{ n: number }>(pg, chi, "select count(*)::int as n from public.beni", [], { aal: "aal1" });
      expect(r.righe[0]?.n, chi).toBe(0);
      const s = await come<{ v: boolean }>(pg, chi, "select public.e_interno() as v", [], { aal: "aal1" });
      expect(s.righe[0]?.v, chi).toBe(false);
    }
  });

  it("con aal2 sì", async () => {
    const r = await come<{ v: boolean; a: boolean }>(pg, "admin", "select public.e_interno() as v, public.e_admin() as a");
    expect(r.righe[0]).toEqual({ v: true, a: true });
  });

  it("un profilo disattivato non conta, neanche con aal2", async () => {
    const r = await come<{ v: string | null }>(pg, "disattivato", "select public.ruolo_attivo() as v");
    expect(r.righe[0]?.v).toBeNull();
  });

  it("un amministratore disattivato perde i poteri anche sulle tabelle del sito", async () => {
    await pg.exec(`update public.profili set attivo = false where id = '${UTENTI.admin}'`);
    try {
      const r = await come<{ n: number }>(pg, "admin", "select count(*)::int as n from public.richieste");
      expect(r.righe[0]?.n).toBe(0);
    } finally {
      await pg.exec(`update public.profili set attivo = true where id = '${UTENTI.admin}'`);
    }
  });
});

describe("Note mie: solo l'amministratore, dal gestionale", () => {
  // Stanno nei dati riservati del bene (migrazione 0030): la riga c'è o nasce con la nota.
  const scrivi = `insert into public.beni_riservati (id, note_mie) values ('${BENI.mercato}', 'Nota di prova')
    on conflict (id) do update set note_mie = excluded.note_mie`;

  it("l'amministratore dal web scrive", async () => {
    const r = await come(pg, "admin", scrivi);
    expect(r.errore).toBeNull();
    expect(r.toccate).toBe(1);
  });

  it("il socio no", async () => {
    const r = await come(pg, "socio", scrivi);
    expect(r.codice).toBe("42501");
  });

  it("l'amministratore dal server MCP (Claude) no", async () => {
    const r = await come(pg, "admin", scrivi, [], { canale: "mcp" });
    expect(r.codice).toBe("42501");
  });

  it("il ruolo di servizio (automazioni) no", async () => {
    const r = await come(pg, "servizio", scrivi);
    expect(r.codice).toBe("42501");
  });

  it("nessuno toglie le Note mie cancellando la riga dei dati riservati", async () => {
    for (const chi of ["admin", "socio"] as const) {
      const r = await come(pg, chi, `delete from public.beni_riservati where id = '${BENI.mercato}'`);
      expect(r.codice, chi).toBe("42501");
    }
  });

  it("le altre colonne del bene si aggiornano anche via MCP", async () => {
    const r = await come(pg, "admin", `update public.beni set mq_netti = 80 where id = '${BENI.mercato}'`, [], { canale: "mcp" });
    expect(r.errore).toBeNull();
    expect(r.toccate).toBe(1);
  });

  it("le note AI si aggiungono e basta", async () => {
    const aggiungi = await come(pg, "socio", `insert into public.note_ai (bene_id, testo, autore) values ('${BENI.mercato}', 'Nuova nota', 'Claude') returning creato_il`, [], { canale: "mcp" });
    expect(aggiungi.errore).toBeNull();
    const modifica = await come(pg, "admin", "update public.note_ai set testo = 'riscritta'");
    expect(modifica.codice).toBe("42501");
    const cancella = await come(pg, "admin", "delete from public.note_ai");
    expect(cancella.codice).toBe("42501");
  });

  it("una nota AI a nome di un altro utente è rifiutata", async () => {
    const r = await come(pg, "socio", `insert into public.note_ai (bene_id, testo, autore, utente_id) values ('${BENI.mercato}', 'x', 'Claude', '${UTENTI.admin}')`);
    expect(r.codice).toBe("42501");
  });
});

describe("registro attività in sola aggiunta", () => {
  it("nessuno lo modifica o lo cancella, nemmeno l'amministratore o il servizio", async () => {
    for (const chi of ["admin", "servizio"] as const) {
      expect((await come(pg, chi, "update public.registro set evento = 'x'")).codice, chi).toBe("42501");
      expect((await come(pg, chi, "delete from public.registro")).codice, chi).toBe("42501");
      expect((await come(pg, chi, "insert into public.registro (canale, tabella, azione, impronta) values ('web', 'x', 'evento', repeat('0', 64))")).codice, chi).toBe("42501");
    }
  });

  it("neanche il proprietario del database lo cambia senza un errore", async () => {
    await expect(pg.exec("update public.registro set evento = 'x'")).rejects.toThrow(/sola aggiunta/);
    await expect(pg.exec("delete from public.registro")).rejects.toThrow(/sola aggiunta/);
    await expect(pg.exec("truncate public.registro")).rejects.toThrow(/sola aggiunta/);
  });

  it("la catena delle impronte è integra", async () => {
    const r = await come<{ righe: number; prima_rotta: number | null }>(pg, "admin", "select * from public.verifica_registro()");
    expect(r.righe[0]?.righe).toBeGreaterThan(100);
    expect(r.righe[0]?.prima_rotta).toBeNull();
  });

  it("registra chi, cosa, quando, prima e dopo; i dati personali come ***", async () => {
    await comeEConferma(
      pg,
      "admin",
      `update public.contatti set telefono = '+39 000 1111111', azienda = 'Agenzia Finta', codice_destinatario = 'ABCDEFG' where id = '${CONTATTI.agente}'`,
    );
    const r = await come<{ utente_id: string; canale: string; azione: string; prima: Record<string, unknown>; dopo: Record<string, unknown> }>(
      pg, "admin",
      "select utente_id, canale, azione, prima, dopo from public.registro where tabella = 'contatti' and azione = 'modifica' order by id desc limit 1",
    );
    const riga = r.righe[0];
    expect(riga?.utente_id).toBe(UTENTI.admin);
    expect(riga?.canale).toBe("web");
    // Azienda e ruolo identificano una persona anche senza il nome (0024); il codice SDI no.
    expect(riga?.dopo).toEqual({ telefono: "***", azienda: "***", codice_destinatario: "ABCDEFG" });
    expect(riga?.prima).toEqual({ telefono: "***", azienda: null, codice_destinatario: null });
  });

  it("una manomissione si vede", async () => {
    // Simula chi aggira i trigger dal database: la verifica trova la prima riga rotta.
    await pg.exec("alter table public.registro disable trigger registro_niente_modifiche");
    try {
      await pg.exec("update public.registro set tabella = 'manomessa' where id = 5");
      const r = await come<{ prima_rotta: number | null }>(pg, "admin", "select * from public.verifica_registro()");
      expect(Number(r.righe[0]?.prima_rotta)).toBe(5);
    } finally {
      await pg.exec("alter table public.registro enable trigger registro_niente_modifiche");
    }
  });
});

describe("nomi leggibili e codici brevi", () => {
  it("un bene nuovo prende il codice del suo canale e il nome «Comune - Via civico (zona)»", async () => {
    const r = await come<{ codice: string; nome: string }>(pg, "socio",
      "insert into public.beni (canale, comune, via, civico, zona) values ('mercato', 'Quartu Esempio', 'Via Roma', '10', 'Lungomare') returning codice, nome");
    expect(r.righe[0]).toEqual({ codice: "ML-003", nome: "Quartu Esempio - Via Roma 10 (Lungomare)" });
  });

  it("operazione e cantiere portano codice e nome del bene, e lo seguono se cambia indirizzo", async () => {
    const r = await come<{ op: string; cant: string; codice: string }>(pg, "admin", `
      with b as (update public.beni set civico = '3A' where id = '${BENI.operazione}' returning id)
      select (select nome from public.operazioni where id = '${OPERAZIONI.o1}') as op,
             (select nome from public.cantieri where id = '${CANTIERI.c}') as cant,
             (select codice from public.operazioni where id = '${OPERAZIONI.o1}') as codice`);
    expect(r.righe[0]?.codice).toBe("ML-002");
    // Nella stessa istruzione i trigger non sono ancora visibili: si controlla dopo.
    await comeEConferma(pg, "admin", `update public.beni set civico = '3A' where id = '${BENI.operazione}'`);
    const dopo = await come<{ op: string; cant: string }>(pg, "admin", `
      select (select nome from public.operazioni where id = '${OPERAZIONI.o1}') as op,
             (select nome from public.cantieri where id = '${CANTIERI.c}') as cant`);
    expect(dopo.righe[0]).toEqual({ op: "Borgo Finto - Piazza Inventata 3A", cant: "Borgo Finto - Piazza Inventata 3A" });
  });

  it("il codice di un bene non cambia mai", async () => {
    const r = await come(pg, "admin", `update public.beni set codice = 'ML-999' where id = '${BENI.mercato}'`);
    expect(r.codice).toBe("22023");
  });

  it("due beni con lo stesso indirizzo sono un doppione", async () => {
    const r = await come(pg, "admin", "insert into public.beni (canale, comune, via, civico, zona) values ('asta', 'Città Esempio', 'Via delle Prove', '1', 'Centro')");
    expect(r.codice).toBe("23505");
  });

  it("due beni con lo stesso link sono un doppione", async () => {
    const r = await come(pg, "admin", "insert into public.beni (canale, comune, via, link) values ('mercato', 'Altrove', 'Via Nuova', 'https://annunci.esempio.test/1')");
    expect(r.codice).toBe("23505");
  });

  it("la normalizzazione toglie accenti e punteggiatura", async () => {
    const r = await come<{ t: string }>(pg, "admin", "select public.normalizza('Quartu Sant''Elena, Via Sant''Antonio — Città') as t");
    expect(r.righe[0]?.t).toBe("quartu sant elena via sant antonio citta");
  });
});

describe("Pipeline e aste", () => {
  it("archiviato vuole un motivo", async () => {
    const r = await come(pg, "socio", `update public.annunci set stato = 'archiviato' where bene_id = '${BENI.mercato}'`);
    expect(r.codice).toBe("23514");
  });

  it("archiviare ricorda fin dove eravamo; rimettere in Pipeline riparte da lì", async () => {
    await comeEConferma(pg, "socio", `update public.annunci set stato = 'archiviato', motivo = 'prezzo_numeri' where bene_id = '${BENI.mercato}'`);
    const archiviato = await come<{ stato_prima: string; archiviato: boolean }>(pg, "socio",
      `select stato_prima, archiviato_il is not null as archiviato from public.annunci where bene_id = '${BENI.mercato}'`);
    expect(archiviato.righe[0]).toEqual({ stato_prima: "da_offrire", archiviato: true });
    await comeEConferma(pg, "socio", `update public.annunci set stato = stato_prima where bene_id = '${BENI.mercato}'`);
    const ripreso = await come<{ stato: string; motivo: string | null; archiviato_il: string | null }>(pg, "socio",
      `select stato, motivo, archiviato_il from public.annunci where bene_id = '${BENI.mercato}'`);
    expect(ripreso.righe[0]).toEqual({ stato: "da_offrire", motivo: null, archiviato_il: null });
  });

  it("un esito aggiudicato vuole il prezzo di aggiudicazione", async () => {
    const r = await come(pg, "socio", `insert into public.esiti_asta (lotto_id, esperimento, data_asta, esito)
      select id, 2, current_date, 'aggiudicato_altri' from public.lotti where bene_id = '${BENI.asta}'`);
    expect(r.codice).toBe("23514");
  });

  it("un calcolo salvato non si riscrive", async () => {
    const r = await come(pg, "admin", "update public.calcoli set offerta_max = 1");
    expect(r.codice).toBe("42501");
  });
});

describe("operazioni: gate", () => {
  it("ogni operazione nasce con i suoi cinque gate aperti", async () => {
    const r = await come<{ gate: string; stato: string }>(pg, "admin",
      `select gate, stato from public.operazioni_gate where operazione_id = '${OPERAZIONI.o2}' order by gate`);
    expect(r.righe).toEqual([
      { gate: "condominio", stato: "aperto" },
      { gate: "conformita", stato: "aperto" },
      { gate: "frazionabilita", stato: "aperto" },
      { gate: "occupazione", stato: "aperto" },
      { gate: "titolo_vincoli", stato: "aperto" },
    ]);
  });

  it("chiudere un gate registra chi e quando", async () => {
    const r = await come<{ chiuso_da: string; chiuso: boolean }>(pg, "socio",
      `update public.operazioni_gate set stato = 'condizione_sospensiva' where operazione_id = '${OPERAZIONI.o2}' and gate = 'occupazione'
       returning chiuso_da, chiuso_il is not null as chiuso`);
    expect(r.righe[0]).toEqual({ chiuso_da: UTENTI.socio, chiuso: true });
  });
});

describe("cassa", () => {
  it("la somma dei saldi dei salvadanai coincide con la banca", async () => {
    const r = await come<{ saldi: string; banca: string }>(pg, "admin", `
      select (select sum(saldo) from public.saldi_salvadanai()) as saldi,
             (select sum(effetto_banca) from public.movimenti) as banca`);
    expect(Number(r.righe[0]?.saldi)).toBe(120000);
    expect(Number(r.righe[0]?.banca)).toBe(120000);
  });

  it("saldi per salvadanaio, con la spesa di tasca che non tocca la banca", async () => {
    const r = await come<{ salvadanaio_id: string; saldo: string }>(pg, "admin", "select salvadanaio_id, saldo from public.saldi_salvadanai()");
    const saldi = Object.fromEntries(r.righe.map((x) => [x.salvadanaio_id, Number(x.saldo)]));
    expect(saldi).toEqual({
      [SALVADANAI.socio]: 20000,
      [SALVADANAI.investitore]: 0,
      [SALVADANAI.o1]: 90000,
      [SALVADANAI.o2]: 10000,
    });
  });

  it("la quadratura calcola da sé somma e differenza", async () => {
    const r = await come<{ somma: string; differenza: string }>(pg, "admin",
      "select somma_salvadanai as somma, differenza from public.quadrature order by creato_il desc limit 1");
    expect(Number(r.righe[0]?.somma)).toBe(120000);
    expect(Number(r.righe[0]?.differenza)).toBe(0);
  });

  it("un versamento sul salvadanaio di un'operazione deve dire di chi sono i soldi", async () => {
    const r = await come(pg, "admin", `insert into public.movimenti (data, salvadanaio_id, tipo, descrizione, importo)
      values (current_date, '${SALVADANAI.o1}', 'versamento', 'Senza persona', 100)`);
    expect(r.codice).toBe("22023");
  });

  it("uno spostamento vuole il salvadanaio di arrivo; una spesa vuole la voce", async () => {
    expect((await come(pg, "admin", `insert into public.movimenti (data, salvadanaio_id, tipo, descrizione, importo)
      values (current_date, '${SALVADANAI.socio}', 'spostamento', 'x', 100)`)).codice).toBe("23514");
    expect((await come(pg, "admin", `insert into public.movimenti (data, salvadanaio_id, tipo, descrizione, importo)
      values (current_date, '${SALVADANAI.o1}', 'spesa', 'x', 100)`)).codice).toBe("23514");
  });

  it("gli importi sono sempre positivi", async () => {
    const r = await come(pg, "admin", `insert into public.movimenti (data, salvadanaio_id, tipo, voce, descrizione, importo)
      values (current_date, '${SALVADANAI.o1}', 'spesa', 'altro', 'x', -100)`);
    expect(r.codice).toBe("23514");
  });
});

describe("collaboratori: diario, documenti, attività, SAL", () => {
  it("il tecnico scrive nel diario del suo cantiere, non in quello di un altro", async () => {
    const ok = await come(pg, "tecnico", `insert into public.diario (cantiere_id, testo) values ('${CANTIERI.a}', 'Getto del massetto')`);
    expect(ok.errore).toBeNull();
    const altro = await come(pg, "tecnico", `insert into public.diario (cantiere_id, testo) values ('${CANTIERI.b}', 'Non mio')`);
    expect(altro.codice).toBe("42501");
  });

  it("cosa vede il cliente lo decidiamo noi", async () => {
    const r = await come(pg, "tecnico", `insert into public.diario (cantiere_id, testo, visibile_cliente) values ('${CANTIERI.a}', 'x', true)`);
    expect(r.codice).toBe("42501");
  });

  it("il cliente e l'investitore non scrivono nel diario", async () => {
    for (const chi of ["cliente", "investitore"] as const) {
      const r = await come(pg, chi, `insert into public.diario (cantiere_id, testo) values ('${CANTIERI.a}', 'x')`);
      expect(r.codice, chi).toBe("42501");
    }
  });

  it("il tecnico carica foto e documenti del suo cantiere, senza mostrarli al cliente", async () => {
    const base = `insert into public.documenti (titolo, tipo, percorso, nome_file, mime, dimensione, impronta, cantiere_id, caricato_da, visibile_cliente)
      values ('Foto', 'foto', $1, 'foto.jpg', 'image/jpeg', 10, repeat('f', 64), $2, $3, $4)`;
    const ok = await come(pg, "tecnico", base, ["cantieri/a/nuova.jpg", CANTIERI.a, UTENTI.tecnico, false]);
    expect(ok.errore).toBeNull();
    const visibile = await come(pg, "tecnico", base, ["cantieri/a/nuova2.jpg", CANTIERI.a, UTENTI.tecnico, true]);
    expect(visibile.codice).toBe("42501");
    const altro = await come(pg, "tecnico", base, ["cantieri/b/nuova.jpg", CANTIERI.b, UTENTI.tecnico, false]);
    expect(altro.codice).toBe("42501");
    const finto = await come(pg, "tecnico", base, ["cantieri/a/nuova3.jpg", CANTIERI.a, UTENTI.direttore, false]);
    expect(finto.codice).toBe("42501");
    const cliente = await come(pg, "cliente", base, ["cantieri/a/nuova4.jpg", CANTIERI.a, UTENTI.cliente, false]);
    expect(cliente.codice).toBe("42501");
  });

  it("il collaboratore aggiorna l'avanzamento delle attività del suo cantiere, solo da funzione", async () => {
    const attivita = await pg.query<{ id: string }>(`select id from public.attivita where cantiere_id = '${CANTIERI.a}' and titolo = 'Demolizioni'`);
    const id = attivita.rows[0]?.id;
    const ok = await come(pg, "tecnico", "select public.aggiorna_attivita_cantiere($1, 'in_corso', 40::smallint, 'Metà fatta')", [id]);
    expect(ok.errore).toBeNull();
    const altro = await come(pg, "tecnico_b", "select public.aggiorna_attivita_cantiere($1, 'fatta', 100::smallint, null)", [id]);
    expect(altro.codice).toBe("42501");
    const diretto = await come(pg, "tecnico", "update public.attivita set completamento = 100");
    expect(diretto.toccate).toBe(0);
  });

  it("l'impresa presenta un SAL sul suo cantiere; il direttore lavori lo approva", async () => {
    const presenta = `select public.presenta_sal($1, 2::smallint, current_date, null, null, 15000, $2::jsonb, true) as id`;
    const voci = JSON.stringify([{ descrizione: "Impianto elettrico", percentuale: 50, importo: 15000 }]);
    const r = await comeEConferma(pg, "impresa", presenta, [CANTIERI.a, voci]);
    const id = (r.rows[0] as { id: string }).id;

    // Chi non è il direttore lavori non approva.
    for (const chi of ["tecnico", "impresa", "cliente", "tecnico_b"] as const) {
      const no = await come(pg, chi, "select public.approva_sal($1, true, null)", [id]);
      expect(no.codice, chi).toBe("42501");
    }
    const si = await come(pg, "direttore", "select public.approva_sal($1, true, 'Lavori conformi')", [id]);
    expect(si.errore).toBeNull();
  });

  it("l'impresa non presenta SAL su un cantiere non suo, e il tecnico non ne presenta", async () => {
    const voci = JSON.stringify([{ descrizione: "x", importo: 1 }]);
    const presenta = `select public.presenta_sal($1, 9::smallint, current_date, null, null, 1, $2::jsonb, true)`;
    expect((await come(pg, "impresa", presenta, [CANTIERI.b, voci])).codice).toBe("42501");
    expect((await come(pg, "tecnico", presenta, [CANTIERI.a, voci])).codice).toBe("42501");
  });

  it("si approva solo un SAL presentato", async () => {
    const r = await come(pg, "admin", "select public.approva_sal($1, true, null)", [SAL.aImpresa2]);
    expect(r.codice).toBe("22023");
  });

  it("l'impresa non vede i SAL e i preventivi di un'altra impresa", async () => {
    const sal = await come<{ impresa_id: string }>(pg, "impresa", "select distinct impresa_id from public.sal");
    expect(sal.righe.map((x) => x.impresa_id)).toEqual([CONTATTI.impresa]);
    const prev = await come<{ impresa_id: string }>(pg, "impresa", "select distinct impresa_id from public.preventivi");
    expect(prev.righe.map((x) => x.impresa_id)).toEqual([CONTATTI.impresa]);
  });

  it("sul cantiere di un cliente paga il cliente (Ragoni Renovation è consulente)", async () => {
    const r = await come(pg, "admin", `insert into public.pagamenti (cantiere_id, beneficiario_id, pagatore, descrizione, importo)
      values ('${CANTIERI.a}', '${CONTATTI.impresa}', 'ragoni', 'Errato', 100)`);
    expect(r.codice).toBe("22023");
  });
});

describe("parametri e token", () => {
  it("solo l'amministratore aggiunge una versione dei parametri, e mai «di esempio»", async () => {
    const ok = await come(pg, "admin", "insert into public.parametri (chiave, valore, valido_dal) values ('prova', '{\"valore\": 2}', current_date)");
    expect(ok.errore).toBeNull();
    const esempio = await come(pg, "admin", "insert into public.parametri (chiave, valore, valido_dal, esempio) values ('prova', '{}', current_date, true)");
    expect(esempio.codice).toBe("42501");
    const socio = await come(pg, "socio", "insert into public.parametri (chiave, valore, valido_dal) values ('prova', '{}', current_date)");
    expect(socio.codice).toBe("42501");
  });

  it("vale la versione più recente in vigore alla data", async () => {
    await comeEConferma(pg, "admin", "insert into public.parametri (chiave, valore, valido_dal) values ('prova', '{\"valore\": 3}', current_date + 10)");
    const oggi = await come<{ v: { valore: number } }>(pg, "socio", "select public.parametro('prova') as v");
    expect(oggi.righe[0]?.v.valore).toBe(1);
    const dopo = await come<{ v: { valore: number } }>(pg, "socio", "select public.parametro('prova', current_date + 11) as v");
    expect(dopo.righe[0]?.v.valore).toBe(3);
  });

  it("un socio crea e revoca i suoi token MCP, non quelli degli altri", async () => {
    const crea = await come(pg, "socio", "insert into public.token_mcp (nome, impronta, inizio, scade_il) values ('Nuovo', repeat('9', 64), 'rg_zzzz', now() + interval '10 days')");
    expect(crea.errore).toBeNull();
    const perAltri = await come(pg, "socio", `insert into public.token_mcp (utente_id, nome, impronta, inizio, scade_il) values ('${UTENTI.admin}', 'Altrui', repeat('8', 64), 'rg_yyyy', now() + interval '10 days')`);
    expect(perAltri.codice).toBe("42501");
    const revocaAltrui = await come(pg, "socio", `update public.token_mcp set revocato_il = now() where utente_id = '${UTENTI.admin}'`);
    expect(revocaAltrui.toccate).toBe(0);
    const investitore = await come(pg, "investitore", "insert into public.token_mcp (nome, impronta, inizio, scade_il) values ('x', repeat('7', 64), 'rg_xxxx', now() + interval '10 days')");
    expect(investitore.codice).toBe("42501");
  });

  it("un token scade al massimo dopo un anno", async () => {
    const r = await come(pg, "socio", "insert into public.token_mcp (nome, impronta, inizio, scade_il) values ('Lungo', repeat('6', 64), 'rg_wwww', now() + interval '400 days')");
    expect(r.codice).toBe("23514");
  });

  it("ognuno sceglie la sua lingua, ma non cambia il suo ruolo", async () => {
    const lingua = await come(pg, "investitore", "select public.imposta_mia_lingua('it')");
    expect(lingua.errore).toBeNull();
    const ruolo = await come(pg, "investitore", "update public.profili set ruolo = 'amministratore'");
    expect(ruolo.toccate).toBe(0);
    const socio = await come(pg, "socio", `update public.profili set ruolo = 'amministratore' where id = '${UTENTI.socio}'`);
    expect(socio.toccate).toBe(0);
    const estraneo = await come(pg, "estraneo", "select public.imposta_mia_lingua('it')");
    expect(estraneo.codice).toBe("42501");
  });
});

describe("privacy", () => {
  it("solo l'amministratore esporta i dati di una persona", async () => {
    const ok = await come<{ d: { contatto: { nome: string }; posizioni: unknown[] } }>(pg, "admin",
      "select public.esporta_dati_contatto($1) as d", [CONTATTI.investitore]);
    expect(ok.righe[0]?.d.contatto.nome).toBe("Investitore Uno Esempio");
    expect(ok.righe[0]?.d.posizioni).toHaveLength(2);
    // Le note interne (tabelle a parte dalla 0019) escono accanto alle loro posizioni.
    const posizioni = ok.righe[0]?.d.posizioni as { id: string; note: string | null }[] | undefined;
    expect(posizioni?.find((p) => p.id === POSIZIONI.investitoreO1)?.note).toBe("Nota interna finta sulla posizione");
    expect(posizioni?.find((p) => p.id === POSIZIONI.investitoreBozzaO2)?.note).toBeNull();
    const socio = await come(pg, "socio", "select public.esporta_dati_contatto($1)", [CONTATTI.investitore]);
    expect(socio.codice).toBe("42501");
  });

  it("cancellazione completa per chi non ha obblighi di conservazione", async () => {
    const r = await come<{ esito: string; nome: string; telefono: string | null }>(pg, "admin", `
      select public.cancella_dati_contatto($1) as esito`, [CONTATTI.partner]);
    expect(r.righe[0]?.esito).toBe("completa");
  });

  it("cancellazione parziale se ci sono fatture da conservare", async () => {
    const r = await come<{ esito: string }>(pg, "admin", "select public.cancella_dati_contatto($1) as esito", [CONTATTI.cliente]);
    expect(r.righe[0]?.esito).toBe("parziale");
  });

  it("la conservazione la lancia solo l'amministratore o il servizio", async () => {
    expect((await come(pg, "admin", "select public.applica_conservazione()")).errore).toBeNull();
    expect((await come(pg, "servizio", "select public.applica_conservazione()")).errore).toBeNull();
    expect((await come(pg, "socio", "select public.applica_conservazione()")).codice).toBe("42501");
  });
});
