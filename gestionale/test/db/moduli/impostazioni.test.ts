// Le Impostazioni con i permessi veri del database: versioni dei parametri (solo l'amministratore,
// mai sovrascritte), persone e inviti, token MCP con i loro eventi, registro attività in sola
// aggiunta e verifica della catena delle impronte.
import { createHash, randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import type { PGlite } from "@electric-sql/pglite";
import type { Utente } from "@/server/contesto";
import {
  azzeraSecondaVerificaDi,
  cambiaRuolo,
  cercaRegistro,
  contattiInvitabili,
  creaToken,
  creaVersioneParametri,
  elencoInviti,
  elencoPersone,
  elencoToken,
  invitaPersona,
  personaDa,
  personeDelRegistro,
  revocaInvito,
  revocaToken,
  riattivaPersona,
  sospendiPersona,
  statoMfaDa,
  storicoParametri,
  tabelleDelRegistro,
  verificaRegistro,
  voceRegistro,
  type AccessoInviti,
} from "@/server/moduli/impostazioni";
import { CONTATTI, UTENTI, come, comeEConferma } from "../aiuto";
import { chiudiModuli, preparaModuli, utenteDiProva } from "./aiuto-moduli";

let pg: PGlite;

const admin = () => utenteDiProva("admin");
const socio = () => utenteDiProva("socio");

/** Due persone di prova con un accesso e un token ciascuna: una per i ruoli, una per la sospensione. */
const RUOLI = "b0000000-0000-4000-8000-000000000001";
const SOSPESA = "b0000000-0000-4000-8000-000000000002";
/** La scheda in rubrica che si collega alla prima persona prima che diventi investitore. */
const SCHEDA_RUOLI = randomUUID();

beforeAll(async () => {
  ({ pg } = await preparaModuli());
  const persone = [
    [RUOLI, "Persona Ruoli Prova", "ruoli.prova@esempio.test"],
    [SOSPESA, "Persona Sospesa Prova", "sospesa.prova@esempio.test"],
  ] as const;
  for (const [id, nome, email] of persone) {
    await pg.query("insert into auth.users (id, email) values ($1, $2)", [id, email]);
    await pg.query("insert into public.profili (id, nome, email, ruolo, lingua, attivo) values ($1, $2, $3, 'socio', 'it', true)", [id, nome, email]);
    await pg.query(
      "insert into public.token_mcp (utente_id, nome, impronta, inizio, scade_il) values ($1, 'Token di prova', $2, 'rg_prova', now() + interval '30 days')",
      [id, createHash("sha256").update(id).digest("hex")],
    );
  }
});
afterAll(chiudiModuli);

/** L'ultimo evento di un tipo nel registro (letto dal proprietario del database). */
async function ultimoEvento(evento: string): Promise<{ dopo: unknown; utente_id: string | null } | undefined> {
  const { rows } = await pg.query<{ dopo: unknown; utente_id: string | null }>(
    "select dopo, utente_id from public.registro where evento = $1 order by id desc limit 1",
    [evento],
  );
  return rows[0];
}

/** Il servizio d'accesso finto: crea e toglie gli utenti di auth come farebbe Supabase, senza email. */
function accessoDiProva(): AccessoInviti & { creati: string[]; eliminati: string[] } {
  const creati: string[] = [];
  const eliminati: string[] = [];
  return {
    creati,
    eliminati,
    async invita(email) {
      const id = randomUUID();
      await pg.query("insert into auth.users (id, email) values ($1, $2)", [id, email]);
      creati.push(id);
      return { utenteId: id, link: `http://localhost:3000/accesso/invito?prova=${id.slice(0, 8)}` };
    },
    async eliminaUtente(id) {
      await pg.query("delete from auth.users where id = $1", [id]);
      eliminati.push(id);
    },
  };
}

describe("parametri", () => {
  it("il socio legge le versioni ma non ne crea: né dal gestionale né dal database", async () => {
    const { oggi, versioni } = await storicoParametri(socio(), "conservazione");
    expect(oggi).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(versioni[0]).toMatchObject({ chiave: "conservazione", esempio: true, validoDal: "2026-01-01" });
    const nuova = { chiave: "conservazione", valore: { fattureAnni: 1 }, validoDal: "2026-12-01", nota: "Prova" };
    await expect(creaVersioneParametri(socio(), nuova)).rejects.toMatchObject({ codice: "permesso" });
    const diretto = await come(
      pg,
      "socio",
      "insert into public.parametri (chiave, valore, valido_dal, esempio, nota) values ('conservazione', '{\"fattureAnni\": 1}', current_date, false, 'Prova')",
    );
    expect(diretto.codice).toBe("42501");
    expect((await storicoParametri(socio(), "conservazione")).versioni).toHaveLength(versioni.length);
  });

  it("chi non lavora nel gestionale, o non ha fatto la seconda verifica, non legge i parametri", async () => {
    expect((await storicoParametri(utenteDiProva("investitore"))).versioni).toEqual([]);
    expect((await storicoParametri(utenteDiProva("tecnico"))).versioni).toEqual([]);
    expect((await storicoParametri(utenteDiProva("socio", { aal: "aal1" }))).versioni).toEqual([]);
    expect(await storicoParametri(socio(), "Non valida")).toEqual({ oggi: "", versioni: [] });
  });

  it("l'amministratore aggiunge una versione: quella di prima resta com'era", async () => {
    const prima = await storicoParametri(socio(), "prova");
    expect(prima.versioni).toHaveLength(1);
    const id = await creaVersioneParametri(admin(), { chiave: "prova", valore: { valore: 2 }, validoDal: "2026-06-01", nota: "  Seconda versione di prova  " });
    const dopo = await storicoParametri(socio(), "prova");
    expect(dopo.versioni).toHaveLength(2);
    expect(dopo.versioni[0]).toMatchObject({
      id,
      valore: { valore: 2 },
      validoDal: "2026-06-01",
      esempio: false,
      nota: "Seconda versione di prova",
      autore: "Admin Esempio",
    });
    expect(dopo.versioni[1]).toEqual(prima.versioni[0]);
  });

  it("nessuna versione si cambia o si cancella, e nessuno la scrive come esempio", async () => {
    expect((await come(pg, "admin", "update public.parametri set nota = 'Cambiata' where chiave = 'conservazione'")).codice).toBe("42501");
    expect((await come(pg, "admin", "delete from public.parametri where chiave = 'conservazione'")).codice).toBe("42501");
    expect(
      (await come(pg, "admin", "insert into public.parametri (chiave, valore, valido_dal, esempio) values ('prova', '{}', current_date, true)")).codice,
    ).toBe("42501");
  });

  it("senza seconda verifica nemmeno l'amministratore; gruppo, data e nota si controllano", async () => {
    const base = { chiave: "prova", valore: { valore: 3 }, validoDal: "2026-07-01", nota: "Prova" };
    await expect(creaVersioneParametri(utenteDiProva("admin", { aal: "aal1" }), base)).rejects.toMatchObject({ codice: "permesso" });
    for (const sbagliata of [
      { ...base, chiave: "Non valida" },
      { ...base, validoDal: "01/07/2026" },
      { ...base, nota: "   " },
      { ...base, nota: "x".repeat(501) },
    ]) {
      await expect(creaVersioneParametri(admin(), sbagliata)).rejects.toMatchObject({ codice: "vincolo" });
    }
  });
});

describe("persone e seconda verifica", () => {
  it("lo stato della seconda verifica viene dal registro: l'ultima verifica dopo l'ultimo azzeramento", () => {
    expect(statoMfaDa(null, null)).toBe("non_risulta");
    expect(statoMfaDa("2026-01-02 10:00:00+00", "2026-01-01 10:00:00+00")).toBe("attiva");
    expect(statoMfaDa("2026-01-01 10:00:00+00", "2026-01-02 10:00:00+00")).toBe("azzerata");
    expect(statoMfaDa(null, "2026-01-02 10:00:00+00")).toBe("azzerata");
    expect(statoMfaDa("2026-01-02 10:00:00+00", null)).toBe("attiva");
  });

  it("l'amministratore vede le persone con ruolo, stato e seconda verifica; gli altri no", async () => {
    await comeEConferma(pg, "socio", "select public.registra_evento('mfa_verificata', null)");
    const persone = await elencoPersone(admin());
    expect(persone.find((p) => p.id === UTENTI.socio)).toMatchObject({
      nome: "Socio Esempio",
      ruolo: "socio",
      attivo: true,
      admin: false,
      contattoNome: "Socio Esempio",
      mfa: "attiva",
    });
    expect(persone.find((p) => p.id === UTENTI.admin)?.admin).toBe(true);
    expect(persone.find((p) => p.id === UTENTI.disattivato)?.attivo).toBe(false);
    expect(await personaDa(admin(), UTENTI.socio)).toMatchObject({ id: UTENTI.socio, email: "socio@esempio.test" });
    expect(await elencoPersone(socio())).toEqual([]);
    expect(await personaDa(socio(), UTENTI.admin)).toBeNull();
    expect(await personaDa(admin(), "non-un-id")).toBeNull();
  });

  it("cambiare ruolo: investitore e cliente solo con la scheda; chi diventa esterno perde i token, con l'evento; mai il proprio ruolo", async () => {
    await expect(cambiaRuolo(socio(), RUOLI, "investitore")).rejects.toMatchObject({ codice: "permesso" });
    await expect(cambiaRuolo(admin(), UTENTI.admin, "socio")).rejects.toMatchObject({ codice: "regola" });
    await expect(cambiaRuolo(admin(), randomUUID(), "socio")).rejects.toMatchObject({ codice: "non_trovato" });
    // Investitore e cliente vedono solo i dati della loro scheda: senza scheda il ruolo non cambia.
    await expect(cambiaRuolo(admin(), RUOLI, "investitore")).rejects.toThrow(/serve la scheda in rubrica/);
    await expect(cambiaRuolo(admin(), RUOLI, "cliente")).rejects.toMatchObject({ codice: "regola" });
    expect((await personaDa(admin(), RUOLI))?.ruolo).toBe("socio");
    await pg.query("insert into public.contatti (id, nome, categorie) values ($1, 'Persona Ruoli Prova', '{investitore}')", [SCHEDA_RUOLI]);
    await pg.query("update public.profili set contatto_id = $1 where id = $2", [SCHEDA_RUOLI, RUOLI]);
    expect(await cambiaRuolo(admin(), RUOLI, "investitore")).toEqual({ nome: "Persona Ruoli Prova", prima: "socio", tokenRevocati: 1 });
    expect((await personaDa(admin(), RUOLI))?.ruolo).toBe("investitore");
    expect((await elencoToken(admin(), RUOLI)).map((t) => t.stato)).toEqual(["revocato"]);
    expect(await ultimoEvento("token_revocato")).toMatchObject({ dopo: { utente: RUOLI, motivo: "ruolo cambiato" }, utente_id: UTENTI.admin });
    await expect(cambiaRuolo(admin(), RUOLI, "investitore")).rejects.toMatchObject({ codice: "regola" });
  });

  it("sospendere e riattivare: i token si revocano, mai sé stessi, mai due volte", async () => {
    await expect(sospendiPersona(admin(), UTENTI.admin)).rejects.toMatchObject({ codice: "regola" });
    await expect(sospendiPersona(socio(), SOSPESA)).rejects.toMatchObject({ codice: "permesso" });
    expect(await sospendiPersona(admin(), SOSPESA)).toEqual({ nome: "Persona Sospesa Prova", tokenRevocati: 1 });
    expect((await personaDa(admin(), SOSPESA))?.attivo).toBe(false);
    await expect(sospendiPersona(admin(), SOSPESA)).rejects.toMatchObject({ codice: "regola" });
    await expect(riattivaPersona(socio(), SOSPESA)).rejects.toMatchObject({ codice: "permesso" });
    expect(await riattivaPersona(admin(), SOSPESA)).toEqual({ nome: "Persona Sospesa Prova" });
    expect((await personaDa(admin(), SOSPESA))?.attivo).toBe(true);
    await expect(riattivaPersona(admin(), SOSPESA)).rejects.toMatchObject({ codice: "regola" });
    // Riattivare non ridà i token revocati: se ne crea uno nuovo.
    expect((await elencoToken(admin(), SOSPESA)).map((t) => t.stato)).toEqual(["revocato"]);
  });

  it("azzerare la seconda verifica: l'amministratore per gli altri, mai per sé", async () => {
    const chiamate: string[] = [];
    const azzera = async (amministratore: Utente["identita"], id: string) => {
      chiamate.push(`${amministratore.utenteId}>${id}`);
    };
    expect(await azzeraSecondaVerificaDi(admin(), UTENTI.socio, azzera)).toEqual({ nome: "Socio Esempio" });
    expect(chiamate).toEqual([`${UTENTI.admin}>${UTENTI.socio}`]);
    await expect(azzeraSecondaVerificaDi(admin(), UTENTI.admin, azzera)).rejects.toMatchObject({ codice: "regola" });
    await expect(azzeraSecondaVerificaDi(socio(), UTENTI.investitore, azzera)).rejects.toMatchObject({ codice: "permesso" });
    await expect(azzeraSecondaVerificaDi(admin(), randomUUID(), azzera)).rejects.toMatchObject({ codice: "non_trovato" });
    expect(chiamate).toHaveLength(1);
    const silenzio = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const guasto = async () => {
      throw new Error("Servizio d'accesso non raggiungibile");
    };
    await expect(azzeraSecondaVerificaDi(admin(), UTENTI.socio, guasto)).rejects.toMatchObject({ codice: "regola" });
    silenzio.mockRestore();
  });
});

describe("inviti", () => {
  it("l'amministratore invita: accesso creato, invito con ruolo e scheda, evento senza email né nome", async () => {
    const accesso = accessoDiProva();
    const esito = await invitaPersona(
      admin(),
      { email: " Invitata.Prova@Esempio.test ", nome: "Invitata Prova", ruolo: "collaboratore", lingua: "it", contattoId: CONTATTI.agente },
      accesso,
    );
    expect(esito.email).toBe("invitata.prova@esempio.test");
    expect(esito.link).toMatch(/^http:\/\/localhost:3000\/accesso\/invito/);
    expect(accesso.creati).toHaveLength(1);
    const invito = (await elencoInviti(admin())).find((i) => i.id === esito.invitoId);
    expect(invito).toMatchObject({
      email: "invitata.prova@esempio.test",
      nome: "Invitata Prova",
      ruolo: "collaboratore",
      contattoNome: "Agente Immaginario",
      invitatoDa: "Admin Esempio",
      stato: "in_attesa",
    });
    expect(await ultimoEvento("invito_inviato")).toEqual({ dopo: { invito: esito.invitoId, ruolo: "collaboratore" }, utente_id: UTENTI.admin });
  });

  it("il socio non invita e non vede inviti né schede da invitare", async () => {
    const accesso = accessoDiProva();
    await expect(
      invitaPersona(socio(), { email: "altra.prova@esempio.test", nome: "Altra Prova", ruolo: "investitore", lingua: "it" }, accesso),
    ).rejects.toMatchObject({ codice: "permesso" });
    expect(accesso.creati).toEqual([]);
    const diretto = await come(pg, "socio", "insert into public.inviti (email, nome, ruolo) values ('altra.prova@esempio.test', 'Altra Prova', 'investitore')");
    expect(diretto.codice).toBe("42501");
    expect(await elencoInviti(socio())).toEqual([]);
    expect(await contattiInvitabili(socio())).toEqual([]);
  });

  it("niente doppioni: email con accesso, invito in attesa, scheda già collegata o sparita", async () => {
    const accesso = accessoDiProva();
    const dati = { nome: "Doppione Prova", ruolo: "investitore" as const, lingua: "it" as const };
    await expect(invitaPersona(admin(), { ...dati, email: "socio@esempio.test" }, accesso)).rejects.toMatchObject({ codice: "doppione" });
    await expect(invitaPersona(admin(), { ...dati, email: "nuovo@esempio.test" }, accesso)).rejects.toMatchObject({ codice: "doppione" });
    await expect(
      invitaPersona(admin(), { ...dati, email: "scheda.prova@esempio.test", contattoId: CONTATTI.socio }, accesso),
    ).rejects.toMatchObject({ codice: "doppione" });
    await expect(
      invitaPersona(admin(), { ...dati, email: "scheda.prova@esempio.test", contattoId: randomUUID() }, accesso),
    ).rejects.toMatchObject({ codice: "collegamento" });
    expect(accesso.creati).toEqual([]);
    const invitabili = (await contattiInvitabili(admin())).map((c) => c.id);
    expect(invitabili).toContain(CONTATTI.agente);
    expect(invitabili).not.toContain(CONTATTI.socio);
  });

  it("se l'invito non si scrive, l'accesso appena creato si toglie", async () => {
    const accesso = accessoDiProva();
    await expect(
      invitaPersona(admin(), { email: "nome.lungo@esempio.test", nome: "N".repeat(121), ruolo: "cliente", lingua: "it" }, accesso),
    ).rejects.toMatchObject({ codice: "vincolo" });
    expect(accesso.creati).toHaveLength(1);
    expect(accesso.eliminati).toEqual(accesso.creati);
  });

  it("revocare un invito: solo l'amministratore, una volta; il suo accesso si toglie e l'email si può invitare di nuovo", async () => {
    const accesso = accessoDiProva();
    const dati = { email: "revocata.prova@esempio.test", nome: "Revocata Prova", ruolo: "investitore" as const, lingua: "en" as const };
    const { invitoId } = await invitaPersona(admin(), dati, accesso);
    await expect(revocaInvito(socio(), invitoId, accesso)).rejects.toMatchObject({ codice: "permesso" });
    expect(await revocaInvito(admin(), invitoId, accesso)).toEqual({ email: "revocata.prova@esempio.test" });
    expect(accesso.eliminati).toEqual(accesso.creati);
    expect((await elencoInviti(admin())).find((i) => i.id === invitoId)?.stato).toBe("revocato");
    await expect(revocaInvito(admin(), invitoId, accesso)).rejects.toMatchObject({ codice: "regola" });
    await expect(revocaInvito(admin(), randomUUID(), accesso)).rejects.toMatchObject({ codice: "non_trovato" });
    const nuovo = await invitaPersona(admin(), dati, accesso);
    expect(nuovo.invitoId).not.toBe(invitoId);
  });
});

describe("token MCP", () => {
  it("un socio crea un token: si vede una volta, nel database solo l'impronta, evento token_creato", async () => {
    const creato = await creaToken(socio(), { nome: "  Claude del portatile  ", permesso: "lettura", giorni: 30 });
    expect(creato.token).toMatch(/^rg_[A-Za-z0-9_-]{20,}$/);
    const { rows } = await pg.query<{ impronta: string; inizio: string; nome: string; utente_id: string }>(
      "select impronta, inizio, nome, utente_id from public.token_mcp where id = $1",
      [creato.id],
    );
    expect(rows[0]).toEqual({
      impronta: createHash("sha256").update(creato.token).digest("hex"),
      inizio: creato.token.slice(0, 10),
      nome: "Claude del portatile",
      utente_id: UTENTI.socio,
    });
    const giorni = (Date.parse(creato.scadeIl) - Date.now()) / 86_400_000;
    expect(giorni).toBeGreaterThan(29.9);
    expect(giorni).toBeLessThanOrEqual(30);
    expect(await ultimoEvento("token_creato")).toEqual({ dopo: { token: creato.id, permesso: "lettura", giorni: 30 }, utente_id: UTENTI.socio });
    // Il token intero non resta da nessuna parte: né nel registro né nella tabella.
    const tracce = await pg.query<{ quante: number }>(
      "select count(*)::integer as quante from public.registro where strpos(coalesce(prima::text, '') || coalesce(dopo::text, ''), $1) > 0",
      [creato.token],
    );
    expect(tracce.rows[0]?.quante).toBe(0);
    const mie = await elencoToken(socio());
    expect(mie.find((t) => t.id === creato.id)).toMatchObject({
      nome: "Claude del portatile",
      permesso: "lettura",
      stato: "attivo",
      mio: true,
      proprietario: "Socio Esempio",
    });
    expect(mie.every((t) => t.utenteId === UTENTI.socio)).toBe(true);
    expect((await elencoToken(admin())).find((t) => t.id === creato.id)).toMatchObject({ mio: false, proprietario: "Socio Esempio" });
  });

  it("senza seconda verifica, o da esterno, niente token; nome e durata si controllano", async () => {
    const dati = { nome: "Prova", permesso: "lettura" as const, giorni: 30 };
    await expect(creaToken(utenteDiProva("socio", { aal: "aal1" }), dati)).rejects.toMatchObject({ codice: "permesso" });
    await expect(creaToken(utenteDiProva("investitore"), dati)).rejects.toMatchObject({ codice: "permesso" });
    expect(await elencoToken(utenteDiProva("investitore"))).toEqual([]);
    for (const sbagliato of [{ ...dati, giorni: 0 }, { ...dati, giorni: 367 }, { ...dati, giorni: 1.5 }, { ...dati, nome: "   " }, { ...dati, nome: "x".repeat(81) }]) {
      await expect(creaToken(socio(), sbagliato)).rejects.toMatchObject({ codice: "vincolo" });
    }
  });

  it("revoca: il proprio con l'evento, una volta sola; quello di un altro solo l'amministratore", async () => {
    const creato = await creaToken(socio(), { nome: "Da revocare", permesso: "scrittura", giorni: 90 });
    const { rows } = await pg.query<{ id: string }>("select id from public.token_mcp where utente_id = $1 and revocato_il is null limit 1", [UTENTI.admin]);
    await expect(revocaToken(socio(), rows[0]?.id ?? "")).rejects.toMatchObject({ codice: "non_trovato" });
    expect(await revocaToken(socio(), creato.id)).toEqual({ nome: "Da revocare" });
    expect(await ultimoEvento("token_revocato")).toEqual({ dopo: { token: creato.id }, utente_id: UTENTI.socio });
    await expect(revocaToken(socio(), creato.id)).rejects.toMatchObject({ codice: "regola" });
    expect((await elencoToken(socio())).find((t) => t.id === creato.id)?.stato).toBe("revocato");

    const altro = await creaToken(socio(), { nome: "Revocato dall'amministratore", permesso: "lettura", giorni: 30 });
    await expect(revocaToken(utenteDiProva("investitore"), altro.id)).rejects.toMatchObject({ codice: "permesso" });
    expect(await revocaToken(admin(), altro.id)).toEqual({ nome: "Revocato dall'amministratore" });
    expect(await ultimoEvento("token_revocato")).toEqual({ dopo: { token: altro.id, utente: UTENTI.socio }, utente_id: UTENTI.admin });
  });
});

describe("registro attività", () => {
  it("si legge dal più recente, con i filtri: tabella e riga, persona, canale, evento, periodo", async () => {
    const id = await creaVersioneParametri(admin(), { chiave: "prova_registro", valore: { valore: 1 }, validoDal: "2026-01-01", nota: "Per il registro" });
    await comeEConferma(pg, "socio", "select public.registra_evento('file_scaricato', null)", [], { canale: "mcp" });

    const riga = await cercaRegistro(socio(), { tabella: "parametri", rigaId: id }, 1, 20);
    expect(riga.totale).toBe(1);
    expect(riga.voci[0]).toMatchObject({ tabella: "parametri", rigaId: id, azione: "inserimento", chi: "Admin Esempio", ruolo: "amministratore", canale: "web" });

    const mcp = await cercaRegistro(socio(), { canale: "mcp", evento: "file_scaricato", utenteId: UTENTI.socio }, 1, 20);
    expect(mcp.totale).toBe(1);
    expect(mcp.voci[0]).toMatchObject({ tabella: "eventi", azione: "evento", evento: "file_scaricato", canale: "mcp", chi: "Socio Esempio" });
    expect((await cercaRegistro(socio(), { canale: "web", evento: "file_scaricato", utenteId: UTENTI.socio }, 1, 20)).totale).toBe(0);

    const oggi = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Rome" }).format(new Date());
    expect((await cercaRegistro(socio(), { tabella: "parametri", rigaId: id, da: oggi, a: oggi }, 1, 20)).totale).toBe(1);
    expect((await cercaRegistro(socio(), { tabella: "parametri", rigaId: id, a: "2000-01-01" }, 1, 20)).totale).toBe(0);
    // Una data che non esiste si ignora, come gli altri filtri malformati: niente errore di Postgres.
    expect((await cercaRegistro(socio(), { tabella: "parametri", rigaId: id, da: "2026-02-31", a: "2026-13-01" }, 1, 20)).totale).toBe(1);

    const prima = await cercaRegistro(socio(), {}, 1, 2);
    const seconda = await cercaRegistro(socio(), {}, 2, 2);
    expect(prima.voci).toHaveLength(2);
    expect(Number(prima.voci[0]?.id)).toBeGreaterThan(Number(prima.voci[1]?.id));
    expect(Number(prima.voci[1]?.id)).toBeGreaterThan(Number(seconda.voci[0]?.id));
    expect(seconda.totale).toBe(prima.totale);

    // Filtri scritti male non diventano SQL: si ignorano.
    const sporchi = await cercaRegistro(socio(), { tabella: "parametri; drop table x", rigaId: "' or 1=1 --", evento: "Evento!" }, 1, 2);
    expect(sporchi.totale).toBe(prima.totale);
  });

  it("il dettaglio ha prima, dopo e impronta; chi è esterno o senza seconda verifica non legge niente", async () => {
    const id = await creaVersioneParametri(admin(), { chiave: "prova_dettaglio", valore: { soglia: 5 }, validoDal: "2026-01-01", nota: "Dettaglio" });
    const { voci } = await cercaRegistro(socio(), { tabella: "parametri", rigaId: id }, 1, 5);
    const voce = await voceRegistro(socio(), voci[0]?.id ?? "");
    expect(voce?.prima).toBeNull();
    expect(voce?.dopo).toMatchObject({ chiave: "prova_dettaglio", valore: { soglia: 5 }, esempio: false });
    expect(voce?.impronta).toMatch(/^[0-9a-f]{64}$/);
    expect(await voceRegistro(utenteDiProva("investitore"), voci[0]?.id ?? "")).toBeNull();
    expect(await voceRegistro(socio(), "1; select 1")).toBeNull();
    expect(await cercaRegistro(utenteDiProva("investitore"), {}, 1, 10)).toEqual({ voci: [], totale: 0 });
    expect((await cercaRegistro(utenteDiProva("socio", { aal: "aal1" }), {}, 1, 10)).totale).toBe(0);
    expect(await tabelleDelRegistro(utenteDiProva("cliente"))).toEqual([]);
    expect(await tabelleDelRegistro(socio())).toEqual(expect.arrayContaining(["contatti", "parametri", "profili"]));
    expect(await personeDelRegistro(socio())).toEqual(expect.arrayContaining([{ id: UTENTI.admin, nome: "Admin Esempio" }]));
    expect(await personeDelRegistro(utenteDiProva("cliente"))).toEqual([]);
  });

  it("il registro non si cambia e non si cancella: né l'amministratore, né il servizio, né il proprietario", async () => {
    const ultima = "(select max(id) from public.registro)";
    for (const chi of ["admin", "socio", "servizio"] as const) {
      expect((await come(pg, chi, `update public.registro set evento = 'uscita' where id = ${ultima}`)).codice).toBe("42501");
      expect((await come(pg, chi, `delete from public.registro where id = ${ultima}`)).codice).toBe("42501");
    }
    expect(
      (await come(pg, "admin", "insert into public.registro (tabella, azione, impronta) values ('eventi', 'evento', repeat('0', 64))")).codice,
    ).toBe("42501");
    await expect(pg.query(`update public.registro set evento = 'uscita' where id = ${ultima}`)).rejects.toThrow(/sola aggiunta/);
    await expect(pg.query(`delete from public.registro where id = ${ultima}`)).rejects.toThrow(/sola aggiunta/);
    await expect(pg.query("truncate public.registro")).rejects.toThrow(/sola aggiunta/);
  });

  it("verifica integrità: solo l'amministratore con la seconda verifica; una voce alterata si trova", async () => {
    await expect(verificaRegistro(socio())).rejects.toMatchObject({ codice: "permesso" });
    await expect(verificaRegistro(utenteDiProva("admin", { aal: "aal1" }))).rejects.toMatchObject({ codice: "permesso" });
    const integro = await verificaRegistro(admin());
    expect(integro.primaRotta).toBeNull();
    expect(integro.righe).toBeGreaterThan(0);

    // Un'alterazione fatta scavalcando il database (trigger spento): la verifica la trova, poi si rimette a posto.
    const { rows } = await pg.query<{ id: string }>("select id::text as id from public.registro where dopo is not null order by id desc limit 1");
    const id = rows[0]?.id ?? "";
    await pg.exec("alter table public.registro disable trigger registro_niente_modifiche");
    try {
      await pg.query(`update public.registro set dopo = dopo || '{"alterato": true}'::jsonb where id = $1::bigint`, [id]);
      expect((await verificaRegistro(admin())).primaRotta).toBe(id);
    } finally {
      await pg.query("update public.registro set dopo = dopo - 'alterato' where id = $1::bigint", [id]);
      await pg.exec("alter table public.registro enable trigger registro_niente_modifiche");
    }
    expect((await verificaRegistro(admin())).primaRotta).toBeNull();
  });
});
