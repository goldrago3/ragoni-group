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
import { CONTATTI, UTENTI, come, comeEConferma } from "../aiuto";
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
    expect(obblighiDa({ fattureDaConservare: 0, anniFatture: 10, posizioniAperte: 0 })).toEqual([]);
    expect(obblighiDa({ fattureDaConservare: 1, anniFatture: 10, posizioniAperte: 1 })).toEqual([
      "C'è una fattura degli ultimi 10 anni: le scritture contabili si conservano per legge.",
      "C'è una posizione d'investimento in bozza o attiva: il contratto è in corso.",
    ]);
    expect(obblighiDa({ fattureDaConservare: 3, anniFatture: 11, posizioniAperte: 2 })).toEqual([
      "Ci sono 3 fatture degli ultimi 11 anni: le scritture contabili si conservano per legge.",
      "Ci sono 2 posizioni d'investimento in bozza o attive: i contratti sono in corso.",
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

    const cliente = await personaPrivacy(socio(), CONTATTI.cliente);
    expect(cliente).toMatchObject({ fatture: 1, fattureDaConservare: 1, clienteRenovation: true });
    expect(cliente?.obblighi).toEqual(["C'è una fattura degli ultimi 10 anni: le scritture contabili si conservano per legge."]);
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

  it("nel registro nome e recapiti restano «***», il comune si legge ancora: è quello che dice la pagina", async () => {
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
    // Il comune non è fra le colonne personali del trigger: resta in chiaro nell'inserimento e nel «prima».
    expect(rows.map((r) => [r.prima?.comune ?? null, r.dopo?.comune ?? null])).toEqual([
      [null, "Città Esempio"],
      ["Città Esempio", null],
    ]);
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
