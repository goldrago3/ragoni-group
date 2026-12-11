// Privacy con i permessi veri del database: il riepilogo dei dati di una persona, l'esportazione
// (solo l'amministratore, con l'evento e mai il testo cifrato), la cancellazione completa o
// parziale di persone di prova, i dati arrivati dal sito e i tempi di conservazione.
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { PGlite } from "@electric-sql/pglite";
import {
  applicaConservazione,
  cancellaDatiContatto,
  cancellaDatiSito,
  cercaContatti,
  esportaDatiContatto,
  gruppoInVigore,
  nomeFileEsportazione,
  obblighiDa,
  personaPrivacy,
  richiestePrivacy,
  riservatiInChiaro,
} from "@/server/moduli/privacy";
import { cercaOvunque } from "@/server/ricerca";
import { BENI, CONTATTI, OPERAZIONI, POSIZIONI, UTENTI, come, comeEConferma } from "../aiuto";
import { chiudiModuli, preparaModuli, utenteDiProva } from "./aiuto-moduli";

let pg: PGlite;

beforeAll(async () => ({ pg } = await preparaModuli()));
afterAll(chiudiModuli);

const admin = () => utenteDiProva("admin");
const socio = () => utenteDiProva("socio");

/** Una persona di prova in rubrica, scritta dall'amministratore; con una voce di storico se serve. */
async function personaDiProva(nome: string, email: string, storico = false): Promise<string> {
  const id = randomUUID();
  await comeEConferma(
    pg,
    "admin",
    "insert into public.contatti (id, tipo, nome, categorie, email, telefono, comune) values ($1, 'persona', $2, '{venditore}', $3, '+39 000 0000100', 'Città Esempio')",
    [id, nome, email],
  );
  if (storico) {
    await comeEConferma(pg, "admin", "insert into public.contatti_storico (contatto_id, tipo, testo) values ($1, 'chiamata', 'Telefonata di prova.')", [id]);
  }
  return id;
}

/** L'ultimo evento di un tipo nel registro (letto dal proprietario del database). */
async function ultimoEvento(evento: string): Promise<{ dopo: unknown; utente_id: string | null } | undefined> {
  const { rows } = await pg.query<{ dopo: unknown; utente_id: string | null }>(
    "select dopo, utente_id from public.registro where evento = $1 order by id desc limit 1",
    [evento],
  );
  return rows[0];
}

async function quantiEventi(evento: string): Promise<number> {
  const { rows } = await pg.query<{ quanti: number }>("select count(*)::integer as quanti from public.registro where evento = $1", [evento]);
  return rows[0]?.quanti ?? 0;
}

describe("regole senza database", () => {
  it("gli obblighi che fermano la cancellazione completa", () => {
    const nessuno = { fattureDaConservare: 0, anniFatture: 10, posizioniAperte: 0, incarichiAperti: 0, cantieriAperti: 0 };
    expect(obblighiDa(nessuno)).toEqual([]);
    expect(obblighiDa({ ...nessuno, fattureDaConservare: 1, posizioniAperte: 1 })).toEqual([
      "C'è una fattura degli ultimi 10 anni: le scritture contabili si conservano per legge.",
      "C'è una posizione d'investimento in bozza o attiva: il contratto è in corso.",
    ]);
    expect(obblighiDa({ ...nessuno, fattureDaConservare: 3, anniFatture: 11, posizioniAperte: 2 })).toEqual([
      "Ci sono 3 fatture degli ultimi 11 anni: le scritture contabili si conservano per legge.",
      "Ci sono 2 posizioni d'investimento in bozza o attive: i contratti sono in corso.",
    ]);
    // 0041: anche gli incarichi Renovation non chiusi e i cantieri aperti di cui è committente.
    expect(obblighiDa({ ...nessuno, incarichiAperti: 1, cantieriAperti: 1 })).toEqual([
      "C'è un incarico Renovation in corso o con tranche ancora da incassare: il contratto non è chiuso.",
      "C'è un cantiere non chiuso di cui è committente: i lavori sono in corso.",
    ]);
    expect(obblighiDa({ ...nessuno, incarichiAperti: 2, cantieriAperti: 3 })).toEqual([
      "Ci sono 2 incarichi Renovation in corso o con tranche ancora da incassare: i contratti non sono chiusi.",
      "Ci sono 3 cantieri non chiusi di cui è committente: i lavori sono in corso.",
    ]);
  });

  it("i dati riservati si consegnano in chiaro; quelli che non si decifrano diventano una nota, mai testo cifrato", () => {
    const ID = "11111111-2222-4333-8444-555555555555";
    const contesti: string[] = [];
    const decifra = (cifrato: string, contesto: string) => {
      contesti.push(contesto);
      if (cifrato === "v1:buono") return "VALORE-FINTO";
      throw new Error("Chiave sbagliata");
    };
    expect(riservatiInChiaro({ codice_fiscale_cifrato: "v1:buono", iban_cifrato: "v1:rotto", documento_cifrato: null }, ID, decifra)).toEqual({
      codice_fiscale: "VALORE-FINTO",
      iban: null,
      documento: null,
      nota: "Presenti ma non leggibili in questa esportazione: iban. Controlla la chiave di cifratura del gestionale e ripeti l'esportazione.",
    });
    expect(contesti).toEqual([`contatti_riservati.codice_fiscale:${ID}`, `contatti_riservati.iban:${ID}`]);
    expect(riservatiInChiaro(null, ID, decifra)).toBeNull();
    expect(riservatiInChiaro({ iban_finale: "0001" }, ID, decifra)).toEqual({ codice_fiscale: null, iban: null, documento: null });
  });

  it("il nome del file: senza accenti né simboli, con la data", () => {
    expect(nomeFileEsportazione("Nicolò D'Esempio Finto", "2026-12-10")).toBe("dati-personali-nicolo-d-esempio-finto-2026-12-10.json");
    expect(nomeFileEsportazione("???", "2026-12-10")).toBe("dati-personali-persona-2026-12-10.json");
    expect(nomeFileEsportazione("A".repeat(80), "2026-12-10")).toBe(`dati-personali-${"a".repeat(40)}-2026-12-10.json`);
  });
});

describe("che cosa sappiamo di una persona", () => {
  it("gli interni vedono il riepilogo con gli obblighi; i dati riservati li sa solo l'amministratore", async () => {
    const investitore = await personaPrivacy(socio(), CONTATTI.investitore);
    expect(investitore).toMatchObject({ nome: "Investitore Uno Esempio", posizioni: 2, posizioniAperte: 2, anniFatture: 10, anonimizzatoIl: null, riservati: false });
    expect(investitore?.accessi).toEqual([{ id: UTENTI.investitore, nome: "Investitore Uno Esempio", ruolo: "investitore", attivo: true }]);
    expect(investitore?.obblighi).toEqual(["Ci sono 2 posizioni d'investimento in bozza o attive: i contratti sono in corso."]);
    expect((await personaPrivacy(admin(), CONTATTI.investitore))?.riservati).toBe(true);

    // Il cliente del cantiere A ha anche l'incarico attivo che lo segue (0041).
    const cliente = await personaPrivacy(socio(), CONTATTI.cliente);
    expect(cliente).toMatchObject({ fatture: 1, fattureDaConservare: 1, clienteRenovation: true, incarichiAperti: 1, cantieriAperti: 1 });
    expect(cliente?.obblighi).toEqual([
      "C'è una fattura degli ultimi 10 anni: le scritture contabili si conservano per legge.",
      "C'è un incarico Renovation in corso o con tranche ancora da incassare: il contratto non è chiuso.",
      "C'è un cantiere non chiuso di cui è committente: i lavori sono in corso.",
    ]);
  });

  it("chi è esterno, o non ha fatto la seconda verifica, non vede niente", async () => {
    expect(await personaPrivacy(utenteDiProva("investitore"), CONTATTI.investitore)).toBeNull();
    expect(await personaPrivacy(utenteDiProva("tecnico"), CONTATTI.cliente)).toBeNull();
    expect(await personaPrivacy(utenteDiProva("socio", { aal: "aal1" }), CONTATTI.investitore)).toBeNull();
    expect(await personaPrivacy(socio(), "non-un-id")).toBeNull();
    expect(await personaPrivacy(socio(), randomUUID())).toBeNull();
  });

  it("la ricerca trova le schede per nome; chi non è interno non trova niente", async () => {
    expect((await cercaContatti(socio(), "agente immaginario")).map((c) => c.id)).toEqual([CONTATTI.agente]);
    expect(await cercaContatti(socio(), "   ")).toEqual([]);
    expect(await cercaContatti(utenteDiProva("cliente"), "agente")).toEqual([]);
  });
});

describe("esportazione dei dati", () => {
  it("l'amministratore scarica un JSON con tutto, senza testo cifrato, e l'evento resta nel registro", async () => {
    const esportazione = await esportaDatiContatto(admin(), CONTATTI.investitore);
    expect(esportazione.nome).toBe("Investitore Uno Esempio");
    expect(esportazione.nomeFile).toMatch(/^dati-personali-investitore-uno-esempio-\d{4}-\d{2}-\d{2}\.json$/);
    const file = JSON.parse(esportazione.contenuto) as {
      descrizione: string;
      contatto: { nome: string };
      profilo: { email: string };
      posizioni: unknown[];
      storico: unknown[];
      riservati: Record<string, unknown>;
    };
    expect(file.descrizione).toContain("GDPR");
    expect(file.contatto.nome).toBe("Investitore Uno Esempio");
    expect(file.profilo.email).toBe("investitore@esempio.test");
    expect(file.posizioni).toHaveLength(2);
    expect(file.storico).toHaveLength(1);
    // Nelle prove la chiave dei dati finti non c'è: i valori mancano e lo dice la nota.
    expect(file.riservati).toMatchObject({ codice_fiscale: null, iban: null, documento: null });
    expect(String(file.riservati.nota)).toContain("codice_fiscale, iban");
    expect(esportazione.contenuto).not.toContain("v1:finto");
    expect(await ultimoEvento("esportazione_dati")).toEqual({ dopo: { contatto_id: CONTATTI.investitore }, utente_id: UTENTI.admin });
  });

  it("per un cliente di Renovation anche offerte e incarichi con righe e tranche; per un investitore le stime (0041)", async () => {
    const cliente = JSON.parse((await esportaDatiContatto(admin(), CONTATTI.cliente)).contenuto) as {
      offerte_renovation: { numero: string; stato: string; righe: { servizio: string }[] }[];
      incarichi: { servizio: string; tranche: { numero: number; importo: number }[] }[];
    };
    expect(cliente.offerte_renovation.map((o) => [o.numero, o.stato, o.righe.map((r) => r.servizio).sort()])).toEqual([
      ["2026-001", "accettata", ["advisory", "project_management"]],
    ]);
    expect(cliente.incarichi.map((i) => [i.servizio, i.tranche.map((t) => t.numero)])).toEqual([["project_management", [1, 2, 3]]]);
    // Il partner che l'ha segnalato è un'altra persona: il suo nome non esce.
    expect(JSON.stringify(cliente)).not.toContain("Partner Fittizio");
    // Le offerte e gli incarichi dell'altro cliente nemmeno.
    expect(JSON.stringify(cliente)).not.toContain("2026-002");

    await pg.query(
      "insert into public.stime_posizioni (posizione_id, voce, valore_peggiore, valore_target, nota) values ($1, 'utile', '1000', '1500', 'Stima di prova per l''esportazione')",
      [POSIZIONI.investitoreO1],
    );
    const investitore = JSON.parse((await esportaDatiContatto(admin(), CONTATTI.investitore)).contenuto) as {
      posizioni: { id: string; stime: { voce: string; nota: string | null }[] }[];
    };
    expect(investitore.posizioni.find((p) => p.id === POSIZIONI.investitoreO1)?.stime).toEqual([
      expect.objectContaining({ voce: "utile", nota: "Stima di prova per l'esportazione" }),
    ]);
  });

  it("per un partner, i clienti di Renovation che ha segnalato, senza i loro dati personali (0041)", async () => {
    const partner = JSON.parse((await esportaDatiContatto(admin(), CONTATTI.partner)).contenuto) as { contatto: { nome: string }; segnalati: unknown[] };
    expect(partner.contatto.nome).toBe("Partner Fittizio");
    expect(partner.segnalati).toEqual([
      { cliente_renovation_id: "90000000-0000-4000-8000-000000000001", servizio: "project_management", stato: "in_cantiere" },
    ]);
    // Del cliente segnalato né il nome né la trattativa: è un'altra persona.
    for (const dato of ["Cliente Uno Esempio", "cliente@esempio.test", "Passaparola"]) expect(JSON.stringify(partner)).not.toContain(dato);
    // Chi non ha segnalato nessuno ha l'elenco vuoto.
    const cliente = JSON.parse((await esportaDatiContatto(admin(), CONTATTI.cliente)).contenuto) as { segnalati: unknown[] };
    expect(cliente.segnalati).toEqual([]);
  });

  it("il socio non esporta; una persona che non c'è non lascia eventi", async () => {
    const prima = await quantiEventi("esportazione_dati");
    await expect(esportaDatiContatto(socio(), CONTATTI.agente)).rejects.toMatchObject({ codice: "permesso" });
    await expect(esportaDatiContatto(admin(), randomUUID())).rejects.toMatchObject({ codice: "non_trovato" });
    await expect(esportaDatiContatto(admin(), "non-un-id")).rejects.toMatchObject({ codice: "non_trovato" });
    expect((await come(pg, "socio", "select public.esporta_dati_contatto($1)", [CONTATTI.agente])).codice).toBe("42501");
    expect(await quantiEventi("esportazione_dati")).toBe(prima);
  });
});

describe("cancellazione dei dati", () => {
  it("completa: la scheda diventa «Persona cancellata», lo storico sparisce, l'evento resta; la seconda volta no", async () => {
    const id = await personaDiProva("Prova Cancellabile Esempio", "cancellabile@esempio.test", true);
    expect((await personaPrivacy(admin(), id))?.obblighi).toEqual([]);
    expect(await cancellaDatiContatto(admin(), id)).toEqual({ esito: "completa", nome: "Prova Cancellabile Esempio", accessiSospesi: 0, documenti: 0 });
    const dopo = await personaPrivacy(admin(), id);
    expect(dopo).toMatchObject({ nome: `Persona cancellata ${id.slice(0, 8)}`, email: null, telefono: null, archiviato: true, storico: 0 });
    expect(dopo?.anonimizzatoIl).not.toBeNull();
    expect(await ultimoEvento("cancellazione_dati")).toEqual({ dopo: { contatto_id: id, esito: "completa" }, utente_id: UTENTI.admin });
    await expect(cancellaDatiContatto(admin(), id)).rejects.toMatchObject({ codice: "regola" });
  });

  it("nel registro nome, recapiti e comune restano «***»: il registro non si cancella", async () => {
    const id = await personaDiProva("Prova Registro Esempio", "registro.prova@esempio.test");
    expect((await cancellaDatiContatto(admin(), id)).esito).toBe("completa");
    const { rows } = await pg.query<{ prima: Record<string, unknown> | null; dopo: Record<string, unknown> | null }>(
      "select prima, dopo from public.registro where tabella = 'contatti' and riga_id = $1 order by id",
      [id],
    );
    expect(rows).toHaveLength(2);
    const testo = JSON.stringify(rows);
    for (const dato of ["Prova Registro Esempio", "registro.prova@esempio.test", "+39 000 0000100", "Persona cancellata"]) {
      expect(testo).not.toContain(dato);
    }
    // Anche il comune è fra le colonne personali del trigger (0024): nascosto quando c'è.
    expect(testo).not.toContain("Città Esempio");
    expect(rows.map((r) => [r.prima?.comune ?? null, r.dopo?.comune ?? null])).toEqual([
      [null, "***"],
      ["***", null],
    ]);
  });

  it("completa: via anche zona, budget e prossimo passo del cliente Renovation e le note interne delle sue posizioni chiuse", async () => {
    const id = await personaDiProva("Prova Cliente Investitore Esempio", "cliente.investitore@esempio.test");
    await pg.query(
      "insert into public.clienti_renovation (contatto_id, profilo, zona, budget, prossimo_passo, servizio, stato) values ($1, 'Profilo di prova', 'Zona Esempio', 90000, 'Richiamare dopo le ferie', 'advisory', 'perso')",
      [id],
    );
    const posizione = randomUUID();
    await pg.query(
      "insert into public.posizioni (id, operazione_id, contatto_id, formula, capitale, tasso_annuo, stato) values ($1, $2, $3, 'prestito', 10000, 0.05, 'chiusa')",
      [posizione, OPERAZIONI.o1, id],
    );
    const flusso = randomUUID();
    await pg.query(
      "insert into public.flussi (id, posizione_id, tipo, data_prevista, importo_previsto) values ($1, $2, 'rimborso_capitale', current_date - 400, 10000)",
      [flusso, posizione],
    );
    await pg.query("insert into public.posizioni_note (id, testo) values ($1, 'Nota interna di prova sulla persona')", [posizione]);
    await pg.query("insert into public.flussi_note (id, testo) values ($1, 'Sollecito di prova')", [flusso]);

    expect((await cancellaDatiContatto(admin(), id)).esito).toBe("completa");
    const cliente = await pg.query<Record<string, unknown>>(
      "select profilo, zona, budget, prossimo_passo, servizio, stato from public.clienti_renovation where contatto_id = $1",
      [id],
    );
    expect(cliente.rows[0]).toEqual({ profilo: null, zona: null, budget: null, prossimo_passo: null, servizio: "advisory", stato: "perso" });
    // La posizione e il flusso restano (servono ai conti), le loro note no.
    const note = await pg.query<{ n: number }>(
      "select (select count(*) from public.posizioni_note where id = $1) + (select count(*) from public.flussi_note where id = $2) as n",
      [posizione, flusso],
    );
    expect(Number(note.rows[0]?.n)).toBe(0);
    expect((await pg.query("select 1 from public.posizioni where id = $1", [posizione])).rows).toHaveLength(1);
    // Nel registro il testo libero non c'è mai stato: solo «***».
    const registro = await pg.query<{ testo: string }>(
      "select coalesce(prima::text, '') || coalesce(dopo::text, '') as testo from public.registro where riga_id in ($1, $2, $3)",
      [posizione, flusso, (await pg.query<{ id: string }>("select id from public.clienti_renovation where contatto_id = $1", [id])).rows[0]?.id],
    );
    const tutto = registro.rows.map((r) => r.testo).join(" ");
    for (const dato of ["Nota interna di prova", "Sollecito di prova", "Zona Esempio", "Richiamare dopo le ferie", "Profilo di prova", "90000"]) {
      expect(tutto).not.toContain(dato);
    }
    expect(tutto).toContain("***");
  });

  it("parziale: con una fattura recente restano nome e dati fiscali; l'accesso collegato si sospende", async () => {
    const id = await personaDiProva("Prova Fatturata Esempio", "fatturata@esempio.test");
    await pg.query(
      "insert into public.fatture (direzione, societa, numero, data, controparte_id, imponibile, iva, stato) values ('attiva', 'renovation', 'PROVA-1', current_date - 30, $1, 1000, 220, 'emessa')",
      [id],
    );
    const accesso = randomUUID();
    await pg.query("insert into auth.users (id, email) values ($1, 'fatturata.accesso@esempio.test')", [accesso]);
    await pg.query(
      "insert into public.profili (id, nome, email, ruolo, lingua, attivo, contatto_id) values ($1, 'Prova Fatturata Esempio', 'fatturata.accesso@esempio.test', 'cliente', 'it', true, $2)",
      [accesso, id],
    );
    expect((await personaPrivacy(admin(), id))?.obblighi).toEqual(["C'è una fattura degli ultimi 10 anni: le scritture contabili si conservano per legge."]);
    expect(await cancellaDatiContatto(admin(), id)).toEqual({ esito: "parziale", nome: "Prova Fatturata Esempio", accessiSospesi: 1, documenti: 0 });
    const dopo = await personaPrivacy(admin(), id);
    expect(dopo).toMatchObject({ nome: "Prova Fatturata Esempio", email: null, telefono: null, anonimizzatoIl: null, fatture: 1 });
    expect(dopo?.accessi).toEqual([{ id: accesso, nome: "Prova Fatturata Esempio", ruolo: "cliente", attivo: false }]);
    expect(await ultimoEvento("cancellazione_dati")).toEqual({ dopo: { contatto_id: id, esito: "parziale" }, utente_id: UTENTI.admin });
  });

  it("via la nota interna delle sue fatture, i suoi avvisi, le note AI su di lei e la scelta delle email; le fatture restano (0041)", async () => {
    const id = await personaDiProva("Prova Avvisata Esempio", "avvisata@esempio.test");
    const fattura = randomUUID();
    await pg.query(
      "insert into public.fatture (id, direzione, societa, numero, data, controparte_id, imponibile, iva, stato) values ($1, 'attiva', 'renovation', 'PROVA-2', current_date - 30, $2, 1000, 220, 'emessa')",
      [fattura, id],
    );
    await pg.query(
      "insert into public.fatture_interne (id, note, sdi_messaggio) values ($1, 'Paga sempre in ritardo: nota di prova', 'Consegnata al destinatario.')",
      [fattura],
    );
    const notaAi = (
      await pg.query<{ id: string }>(
        "insert into public.note_ai (contatto_id, testo, autore) values ($1, 'Nota AI di prova sulla persona', 'Routine di prova') returning id",
        [id],
      )
    ).rows[0]?.id;
    await pg.query(
      "insert into public.avvisi (contatto_id, operazione_id, tipo, dettagli) values ($1, $2, 'lavori', '{\"realizzato\": 40, \"previsto\": 50}')",
      [id, OPERAZIONI.o1],
    );
    const accesso = randomUUID();
    await pg.query("insert into auth.users (id, email) values ($1, 'avvisata.accesso@esempio.test')", [accesso]);
    await pg.query(
      "insert into public.profili (id, nome, email, ruolo, lingua, attivo, contatto_id, avvisi_email) values ($1, 'Prova Avvisata Esempio', 'avvisata.accesso@esempio.test', 'investitore', 'it', true, $2, '{lavori,pagamento}')",
      [accesso, id],
    );
    type File = {
      fatture: { numero: string; note: string | null }[];
      avvisi: { tipo: string }[];
      note_ai: { testo: string }[];
      profilo: { avvisi_email: string[] };
    };
    const leggi = async () => JSON.parse((await esportaDatiContatto(admin(), id)).contenuto) as File;

    // Prima della cancellazione l'esportazione ha tutto.
    const prima = await leggi();
    expect(prima.fatture.map((f) => [f.numero, f.note])).toEqual([["PROVA-2", "Paga sempre in ritardo: nota di prova"]]);
    expect(prima.avvisi.map((a) => a.tipo)).toEqual(["lavori"]);
    expect(prima.note_ai.map((n) => n.testo)).toEqual(["Nota AI di prova sulla persona"]);
    expect(prima.profilo.avvisi_email).toEqual(["lavori", "pagamento"]);

    // Con la fattura recente la cancellazione è parziale: la fattura resta, la nota no.
    expect((await cancellaDatiContatto(admin(), id)).esito).toBe("parziale");
    expect((await pg.query("select note, sdi_messaggio from public.fatture_interne where id = $1", [fattura])).rows).toEqual([
      { note: null, sdi_messaggio: "Consegnata al destinatario." },
    ]);
    expect((await pg.query("select 1 from public.fatture where id = $1", [fattura])).rows).toHaveLength(1);
    expect(
      (await pg.query("select (select count(*) from public.avvisi where contatto_id = $1)::int as avvisi, (select count(*) from public.note_ai where contatto_id = $1)::int as note_ai", [id])).rows[0],
    ).toEqual({ avvisi: 0, note_ai: 0 });
    expect((await pg.query("select attivo, avvisi_email from public.profili where id = $1", [accesso])).rows[0]).toEqual({ attivo: false, avvisi_email: [] });

    const dopo = await leggi();
    expect(dopo.fatture.map((f) => [f.numero, f.note])).toEqual([["PROVA-2", null]]);
    expect(dopo.avvisi).toEqual([]);
    expect(dopo.note_ai).toEqual([]);
    // Nel registro la nota della fattura non c'è mai stata: solo «***».
    const registro = await pg.query<{ testo: string }>(
      "select coalesce(prima::text, '') || coalesce(dopo::text, '') as testo from public.registro where tabella = 'fatture_interne' and riga_id = $1",
      [fattura],
    );
    expect(registro.rows.length).toBeGreaterThan(0);
    expect(registro.rows.map((r) => r.testo).join(" ")).not.toContain("Paga sempre in ritardo");
    // Nemmeno il testo della nota AI: il registro ha l'inserimento e la cancellazione, con «***».
    const registroAi = await pg.query<{ testo: string }>(
      "select coalesce(prima::text, '') || coalesce(dopo::text, '') as testo from public.registro where tabella = 'note_ai' and riga_id = $1 order by id",
      [notaAi],
    );
    expect(registroAi.rows).toHaveLength(2);
    expect(registroAi.rows.map((r) => r.testo).join(" ")).not.toContain("Nota AI di prova");
    expect(registroAi.rows.map((r) => r.testo).join(" ")).toContain("***");
  });

  it("completa: via nota delle fatture, avvisi, note AI, email degli avvisi e note di offerte e incarichi; il vecchio nome non trova più niente (0041)", async () => {
    const id = await personaDiProva("Zebedeo Inventatissimo", "zebedeo.inventatissimo@esempio.test");
    // Una fattura di 12 anni fa: fuori dai 10 anni di conservazione, non ferma la cancellazione completa.
    const fattura = randomUUID();
    await pg.query(
      "insert into public.fatture (id, direzione, societa, numero, data, controparte_id, imponibile, iva, stato) values ($1, 'attiva', 'renovation', 'VECCHIA-1', (current_date - interval '12 years')::date, $2, 1000, 220, 'emessa')",
      [fattura, id],
    );
    await pg.query("insert into public.fatture_interne (id, note, sdi_messaggio) values ($1, 'Nota interna di prova su Zebedeo', 'Consegnata al destinatario.')", [fattura]);
    const notaAi = (
      await pg.query<{ id: string }>("insert into public.note_ai (contatto_id, testo, autore) values ($1, 'Nota AI di prova su Zebedeo', 'Routine di prova') returning id", [id])
    ).rows[0]?.id;
    await pg.query(
      "insert into public.avvisi (contatto_id, operazione_id, tipo, dettagli) values ($1, $2, 'lavori', '{\"realizzato\": 40, \"previsto\": 50}')",
      [id, OPERAZIONI.o1],
    );
    const accesso = randomUUID();
    await pg.query("insert into auth.users (id, email) values ($1, 'zebedeo.accesso@esempio.test')", [accesso]);
    await pg.query(
      "insert into public.profili (id, nome, email, ruolo, lingua, attivo, contatto_id, avvisi_email) values ($1, 'Zebedeo Inventatissimo', 'zebedeo.accesso@esempio.test', 'cliente', 'it', true, $2, '{lavori}')",
      [accesso, id],
    );
    // Cliente di Renovation di anni fa: offerta accettata, incarico concluso con la tranche incassata.
    const cliente = (
      await pg.query<{ id: string }>("insert into public.clienti_renovation (contatto_id, servizio, stato) values ($1, 'project_management', 'concluso') returning id", [id])
    ).rows[0]?.id;
    const offerta = (
      await pg.query<{ id: string }>(
        "insert into public.offerte_renovation (cliente_id, numero, data, stato, budget_lavori, imponibile, note) values ($1, '2014-901', (current_date - interval '12 years')::date, 'accettata', 50000, 5000, 'Nota per il cliente di prova: sopralluogo con Zebedeo') returning id",
        [cliente],
      )
    ).rows[0]?.id;
    const incarico = (
      await pg.query<{ id: string }>(
        "insert into public.incarichi (cliente_id, offerta_id, servizio, data_firma, fee_concordata, stato, note) values ($1, $2, 'project_management', (current_date - interval '12 years')::date, 5000, 'concluso', 'Nota per il cliente di prova: chiavi da Zebedeo') returning id",
        [cliente, offerta],
      )
    ).rows[0]?.id;
    await pg.query("insert into public.incarichi_tranche (incarico_id, numero, descrizione, importo, stato) values ($1, 1, 'Alla firma', 5000, 'incassata')", [incarico]);

    // Prima il nome trova la scheda, la fattura, l'offerta e l'incarico.
    const trovati = async () => (await cercaOvunque(socio(), "zebedeo inventatissimo")).map((r) => r.tipo).sort();
    expect(await trovati()).toEqual(["contatto", "fattura", "incarico", "offerta"]);
    expect((await personaPrivacy(admin(), id))?.obblighi).toEqual([]);

    expect((await cancellaDatiContatto(admin(), id)).esito).toBe("completa");

    // Il vecchio nome non trova più niente, nemmeno la fattura che si conserva: il suo testo di
    // ricerca ora ha il nome nuovo.
    expect(await trovati()).toEqual([]);
    const testo = (await pg.query<{ testo_ricerca: string }>("select testo_ricerca from public.fatture where id = $1", [fattura])).rows[0]?.testo_ricerca;
    expect(testo).toContain("persona cancellata");
    expect(testo).not.toContain("zebedeo");
    // La fattura resta, senza la nota interna; il messaggio dello SDI parla del file e resta.
    expect((await pg.query("select note, sdi_messaggio from public.fatture_interne where id = $1", [fattura])).rows).toEqual([
      { note: null, sdi_messaggio: "Consegnata al destinatario." },
    ]);
    // Avvisi e note AI via; l'accesso sospeso, senza avvisi via email.
    expect(
      (await pg.query("select (select count(*) from public.avvisi where contatto_id = $1)::int as avvisi, (select count(*) from public.note_ai where contatto_id = $1)::int as note_ai", [id])).rows[0],
    ).toEqual({ avvisi: 0, note_ai: 0 });
    expect((await pg.query("select attivo, avvisi_email from public.profili where id = $1", [accesso])).rows[0]).toEqual({ attivo: false, avvisi_email: [] });
    // Offerta, incarico e tranche restano per i conti, senza le note per il cliente.
    expect(
      (await pg.query("select (select note from public.offerte_renovation where id = $1) as offerta, (select note from public.incarichi where id = $2) as incarico", [offerta, incarico])).rows[0],
    ).toEqual({ offerta: null, incarico: null });
    expect((await pg.query("select stato from public.incarichi_tranche where incarico_id = $1", [incarico])).rows).toEqual([{ stato: "incassata" }]);

    // Nel registro nessuno di quei testi, solo «***»; il testo di ricerca della fattura non ci entra.
    const registro = await pg.query<{ tabella: string; azione: string; testo: string }>(
      "select tabella, azione, coalesce(prima::text, '') || coalesce(dopo::text, '') as testo from public.registro where riga_id in ($1, $2, $3, $4) order by id",
      [fattura, notaAi, offerta, incarico],
    );
    const tutto = registro.rows.map((r) => r.testo).join(" ");
    for (const dato of ["Nota interna di prova", "Nota AI di prova", "Nota per il cliente di prova", "Zebedeo", "zebedeo"]) expect(tutto).not.toContain(dato);
    expect(registro.rows.filter((r) => r.tabella === "fatture").map((r) => r.azione)).toEqual(["inserimento"]);
    for (const tabella of ["offerte_renovation", "incarichi"]) {
      const righe = registro.rows.filter((r) => r.tabella === tabella);
      expect(righe.map((r) => r.azione), tabella).toEqual(["inserimento", "modifica"]);
      expect(righe.map((r) => r.testo).join(" "), tabella).toContain("***");
    }
  });

  it("parziale con un incarico Renovation non chiuso o con un cantiere aperto di cui è committente (0041)", async () => {
    // Un incarico attivo, firmato, con la tranche ancora da fatturare e nessuna fattura.
    const id = await personaDiProva("Prova Incarico Aperto Esempio", "incarico.aperto@esempio.test");
    const cliente = (
      await pg.query<{ id: string }>("insert into public.clienti_renovation (contatto_id, servizio, stato) values ($1, 'project_management', 'incarico_firmato') returning id", [id])
    ).rows[0]?.id;
    const incarico = (
      await pg.query<{ id: string }>(
        "insert into public.incarichi (cliente_id, servizio, data_firma, fee_concordata, stato) values ($1, 'project_management', current_date - 10, 6000, 'attivo') returning id",
        [cliente],
      )
    ).rows[0]?.id;
    const tranche = (
      await pg.query<{ id: string }>("insert into public.incarichi_tranche (incarico_id, numero, descrizione, importo) values ($1, 1, 'Alla firma', 6000) returning id", [incarico])
    ).rows[0]?.id;
    const incaricoAperto = "C'è un incarico Renovation in corso o con tranche ancora da incassare: il contratto non è chiuso.";
    expect((await personaPrivacy(admin(), id))?.obblighi).toEqual([incaricoAperto]);
    expect((await cancellaDatiContatto(admin(), id)).esito).toBe("parziale");
    expect(await personaPrivacy(admin(), id)).toMatchObject({ nome: "Prova Incarico Aperto Esempio", anonimizzatoIl: null, incarichiAperti: 1 });

    // Concluso, ma con la tranche ancora da incassare: il contratto non è chiuso.
    await pg.query("update public.incarichi set stato = 'concluso' where id = $1", [incarico]);
    expect((await personaPrivacy(admin(), id))?.obblighi).toEqual([incaricoAperto]);
    expect((await cancellaDatiContatto(admin(), id)).esito).toBe("parziale");
    // Incassata anche quella, la cancellazione si completa.
    await pg.query("update public.incarichi_tranche set stato = 'incassata' where id = $1", [tranche]);
    expect((await personaPrivacy(admin(), id))?.obblighi).toEqual([]);
    expect((await cancellaDatiContatto(admin(), id)).esito).toBe("completa");

    // Un cantiere non chiuso (anche sospeso) di cui è committente, anche senza incarico.
    const committente = await personaDiProva("Prova Committente Esempio", "committente@esempio.test");
    const cantiere = (
      await pg.query<{ id: string }>("insert into public.cantieri (bene_id, cliente_id, stato) values ($1, $2, 'sospeso') returning id", [BENI.mercato, committente])
    ).rows[0]?.id;
    expect((await personaPrivacy(admin(), committente))?.obblighi).toEqual(["C'è un cantiere non chiuso di cui è committente: i lavori sono in corso."]);
    expect((await cancellaDatiContatto(admin(), committente)).esito).toBe("parziale");
    await pg.query("update public.cantieri set stato = 'chiuso' where id = $1", [cantiere]);
    expect((await personaPrivacy(admin(), committente))?.obblighi).toEqual([]);
    expect((await cancellaDatiContatto(admin(), committente)).esito).toBe("completa");
  });

  it("solo l'amministratore con la seconda verifica, e mai la scheda del proprio accesso", async () => {
    const id = await personaDiProva("Prova Protetta Esempio", "protetta@esempio.test", true);
    await expect(cancellaDatiContatto(socio(), id)).rejects.toMatchObject({ codice: "permesso" });
    expect((await come(pg, "socio", "select public.cancella_dati_contatto($1)", [id])).codice).toBe("42501");
    // Senza seconda verifica la scheda non si vede nemmeno.
    await expect(cancellaDatiContatto(utenteDiProva("admin", { aal: "aal1" }), id)).rejects.toMatchObject({ codice: "non_trovato" });
    await expect(cancellaDatiContatto(admin(), randomUUID())).rejects.toMatchObject({ codice: "non_trovato" });
    await pg.query("update public.profili set contatto_id = $1 where id = $2", [id, UTENTI.admin]);
    try {
      await expect(cancellaDatiContatto(admin(), id)).rejects.toMatchObject({ codice: "regola" });
    } finally {
      await pg.query("update public.profili set contatto_id = null where id = $1", [UTENTI.admin]);
    }
    expect(await personaPrivacy(admin(), id)).toMatchObject({ nome: "Prova Protetta Esempio", email: "protetta@esempio.test", storico: 1, anonimizzatoIl: null });
  });
});

describe("dati arrivati dal sito", () => {
  it("l'amministratore cancella richieste e iscrizioni di un'email, con l'evento", async () => {
    await pg.query("insert into public.richieste (tipo, nome, email) values ('contatto', 'Prova Sito Esempio', 'Sito.Prova@Esempio.test')");
    await pg.query("insert into public.iscritti (email) values ('sito.prova@esempio.test')");
    await expect(cancellaDatiSito(socio(), "sito.prova@esempio.test")).rejects.toMatchObject({ codice: "permesso" });
    await expect(cancellaDatiSito(admin(), "non-un-indirizzo")).rejects.toMatchObject({ codice: "vincolo" });
    expect(await cancellaDatiSito(admin(), "  SITO.prova@esempio.test ")).toEqual({ richieste: 1, iscritti: 1 });
    const resto = await pg.query<{ richieste: number; iscritti: number }>(
      "select (select count(*)::integer from public.richieste where lower(email) = 'sito.prova@esempio.test') as richieste, (select count(*)::integer from public.iscritti where email = 'sito.prova@esempio.test') as iscritti",
    );
    expect(resto.rows[0]).toEqual({ richieste: 0, iscritti: 0 });
    expect(await ultimoEvento("cancellazione_dati")).toEqual({ dopo: { fonte: "sito", richieste: 1, iscritti: 1 }, utente_id: UTENTI.admin });
  });

  it("i tempi di conservazione, applicati a mano: via le richieste chiuse scadute e le iscrizioni disdette", async () => {
    await pg.query(`
      insert into public.richieste (tipo, nome, telefono, stato, creato_il, aggiornato_il) values
        ('richiamata', 'Conservazione Prova Chiusa Vecchia', '+39 000 0000201', 'chiusa', now() - interval '3 years', now() - interval '3 years'),
        ('richiamata', 'Conservazione Prova Chiusa Recente', '+39 000 0000202', 'chiusa', now() - interval '2 months', now() - interval '2 months'),
        ('richiamata', 'Conservazione Prova Aperta Vecchia', '+39 000 0000203', 'nuova', now() - interval '3 years', now() - interval '3 years')
    `);
    await pg.query("insert into public.iscritti (email, disiscritto_il) values ('disiscritto.prova@esempio.test', now() - interval '2 months')");
    await expect(applicaConservazione(socio())).rejects.toMatchObject({ codice: "permesso" });
    expect(await applicaConservazione(admin())).toEqual({ richieste: 1, iscritti: 1, tentativi: 0, contatori: 0 });
    const { rows } = await pg.query<{ nome: string }>("select nome from public.richieste where nome like 'Conservazione Prova%' order by nome");
    expect(rows.map((r) => r.nome)).toEqual(["Conservazione Prova Aperta Vecchia", "Conservazione Prova Chiusa Recente"]);
  });
});

describe("regole in vigore e richieste", () => {
  it("il gruppo in vigore per gli interni; le ultime richieste dicono chi e per chi", async () => {
    expect(await gruppoInVigore(socio(), "conservazione")).toMatchObject({
      validoDal: "2026-01-01",
      esempio: true,
      valore: { fattureAnni: 10, richiesteMesi: 24 },
    });
    expect(await gruppoInVigore(utenteDiProva("investitore"), "societa")).toBeNull();
    await esportaDatiContatto(admin(), CONTATTI.agente);
    const [ultima] = await richiestePrivacy(socio(), 5);
    expect(ultima).toMatchObject({
      evento: "esportazione_dati",
      chi: "Admin Esempio",
      contattoId: CONTATTI.agente,
      contattoNome: "Agente Immaginario",
      esito: null,
      fonte: null,
    });
    expect(await richiestePrivacy(utenteDiProva("investitore"))).toEqual([]);
  });
});
