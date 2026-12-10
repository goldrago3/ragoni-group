// Prove della Rubrica (src/server/moduli/rubrica.ts e la migrazione 0033) sul database di prova:
// chi legge e scrive la rubrica (solo amministratore e soci con la seconda verifica; né
// collaboratori, né investitori, né clienti), elenco con filtri e ricerca per codice, scheda,
// doppioni con la regola degli annunci (senza lasciare tracce), modifica e archivio, storico dei
// contatti, collegamenti scritti a mano e quelli che vengono dai dati, dati riservati (mai al
// socio né in chiaro né cifrati: soltanto se ci sono, dalla 0038; ogni lettura nel registro), note dei
// collegamenti nascoste nel registro e tolte dalla cancellazione dei dati. Ogni prova che scrive
// usa persone sue, con nomi palesemente finti: l'ordine delle prove non conta.
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import type { PGlite } from "@electric-sql/pglite";
import { CATEGORIE, RUOLI_COLLEGAMENTO, TIPI_CONTATTO, TIPI_STORICO } from "@/app/(interno)/rubrica/valori";
import {
  aggiungiCollegamento,
  aggiungiVoceStorico,
  archiviaContatto,
  cercaDoppioneContatto,
  collegamentiContatto,
  creaContatto,
  elencoRubrica,
  modificaContatto,
  nomeContatto,
  opzioniRiferimento,
  schedaContatto,
  statoContatto,
  storicoContatto,
  togliCollegamento,
  togliVoceStorico,
  type DatiContatto,
  type FiltriRubrica,
} from "@/server/moduli/rubrica";
import { leggiRiservati, salvaRiservati } from "@/server/riservati";
import { BENI, CANTIERI, CONTATTI, come, comeEConferma, OPERAZIONI, POSIZIONI, SAL, SALVADANAI } from "../aiuto";
import { chiudiModuli, preparaModuli, utenteDiProva, valoriAmmessi } from "./aiuto-moduli";

// La chiave dei dati riservati, prima che il server legga l'ambiente: 32 byte inventati.
vi.hoisted(() => {
  process.env.GESTIONALE_CHIAVI_CIFRATURA = `1:${Buffer.alloc(32, 7).toString("base64")}`;
});

let pg: PGlite;
const codici: Record<string, string> = {};

const admin = () => utenteDiProva("admin");
const socio = () => utenteDiProva("socio");

/** Chi non deve vedere niente della rubrica. */
const SENZA_RUBRICA = [
  ["socio senza seconda verifica", () => utenteDiProva("socio", { aal: "aal1" })],
  ["amministratore senza seconda verifica", () => utenteDiProva("admin", { aal: "aal1" })],
  ["tecnico", () => utenteDiProva("tecnico")],
  ["direttore dei lavori", () => utenteDiProva("direttore")],
  ["impresa", () => utenteDiProva("impresa")],
  ["investitore", () => utenteDiProva("investitore")],
  ["cliente", () => utenteDiProva("cliente")],
  ["socio disattivato", () => utenteDiProva("disattivato")],
  ["estraneo", () => utenteDiProva("estraneo")],
] as const;

function filtri(f: Partial<FiltriRubrica> = {}): FiltriRubrica {
  return { stato: "attivi", ordina: "nome", verso: "asc", pagina: 1, perPagina: 200, ...f };
}

/** Una persona nuova della prova (scritta dal socio), senza il controllo dei doppioni. */
async function nuova(nome: string, altro: Partial<DatiContatto> = {}): Promise<string> {
  const esito = await creaContatto(socio(), { tipo: "persona", nome, categorie: [], ...altro }, { ancheSeDoppione: true });
  if (esito.esito !== "creato") throw new Error("Doppione inatteso");
  return esito.id;
}

async function quantiContatti(): Promise<number> {
  const { righe } = await come<{ n: number }>(pg, "admin", "select count(*)::int as n from public.contatti");
  return righe[0]?.n ?? -1;
}

async function righeRegistro(tabella: string, rigaId: string) {
  const { righe, errore } = await come<{ azione: string; prima: Record<string, unknown> | null; dopo: Record<string, unknown> | null }>(
    pg,
    "servizio",
    "select azione, prima, dopo from public.registro where tabella = $1 and riga_id = $2 order by id",
    [tabella, rigaId],
  );
  if (errore) throw new Error(errore);
  return righe;
}

/** Un IBAN inventato ma con il controllo giusto (modulo 97): tutti zeri dopo la lettera. */
function ibanFinto(bban = "X0000000000000000000000"): string {
  let resto = 0;
  for (const carattere of `${bban}IT00`) {
    const numero = /[A-Z]/.test(carattere) ? String(carattere.charCodeAt(0) - 55) : carattere;
    for (const cifra of numero) resto = (resto * 10 + Number(cifra)) % 97;
  }
  return `IT${String(98 - resto).padStart(2, "0")}${bban}`;
}

beforeAll(async () => {
  ({ pg } = await preparaModuli());
  const { righe } = await come<{ id: string; codice: string }>(
    pg,
    "admin",
    "select id, codice from public.beni union all select id, codice from public.operazioni union all select id, codice from public.cantieri",
  );
  for (const r of righe) codici[r.id] = r.codice;
});

afterAll(async () => {
  await chiudiModuli();
});

describe("i valori del codice sono quelli dei vincoli del database", () => {
  it("tipi, categorie, tipi dello storico e ruoli dei collegamenti", async () => {
    expect(await valoriAmmessi(pg, "contatti", "tipo")).toEqual([...TIPI_CONTATTO].sort());
    expect(await valoriAmmessi(pg, "contatti_storico", "tipo")).toEqual([...TIPI_STORICO].sort());
    expect(await valoriAmmessi(pg, "collegamenti", "ruolo")).toEqual([...RUOLI_COLLEGAMENTO].sort());
    // Le categorie sono un elenco (categorie <@ array[...]): si legge il vincolo intero.
    const { righe } = await come<{ definizione: string }>(
      pg,
      "admin",
      "select pg_get_constraintdef(c.oid) as definizione from pg_constraint c where c.conrelid = 'public.contatti'::regclass and c.contype = 'c'",
    );
    const vincolo = righe.map((r) => r.definizione).find((d) => d.includes("categorie <@"));
    expect(vincolo).toBeDefined();
    const ammesse = [...(vincolo ?? "").matchAll(/'([^']+)'::text/g)].map((m) => m[1] ?? "").sort();
    expect(ammesse).toEqual([...CATEGORIE].sort());
  });
});

describe("chi vede la rubrica", () => {
  it("amministratore e socio con la seconda verifica vedono tutte le persone", async () => {
    for (const u of [admin(), socio()]) {
      const elenco = await elencoRubrica(u, filtri({ stato: "tutti" }));
      const ids = elenco.righe.map((r) => r.id);
      for (const id of Object.values(CONTATTI)) expect(ids).toContain(id);
      expect(elenco.totale).toBeGreaterThanOrEqual(Object.keys(CONTATTI).length);
      expect(await nomeContatto(u, CONTATTI.agente)).toBe("Agente Immaginario");
    }
  });

  it.each(SENZA_RUBRICA)("%s: niente elenco, scheda, storico né collegamenti, nemmeno di sé", async (_chi, utente) => {
    const u = utente();
    const elenco = await elencoRubrica(u, filtri({ stato: "tutti" }));
    expect(elenco).toEqual({ righe: [], totale: 0, perCategoria: {}, totaleSenzaCategoria: 0 });
    for (const id of [CONTATTI.agente, CONTATTI.investitore, CONTATTI.impresa, CONTATTI.cliente]) {
      expect(await schedaContatto(u, id)).toBeNull();
      expect(await nomeContatto(u, id)).toBeNull();
      expect(await storicoContatto(u, id)).toEqual({ voci: [], totale: 0 });
      expect(await collegamentiContatto(u, id)).toEqual({ espliciti: [], derivati: [], fatture: [], fattureTotali: 0 });
    }
    // E non scrive: la persona non c'è (per lui), o il database dice di no.
    await expect(aggiungiVoceStorico(u, { contattoId: CONTATTI.agente, tipo: "nota", testo: "Prova che non deve passare" })).rejects.toMatchObject({
      codice: "non_trovato",
    });
    await expect(
      aggiungiCollegamento(u, { contattoId: CONTATTI.agente, riferimento: { tipo: "bene", id: BENI.mercato }, ruolo: "altro" }),
    ).rejects.toMatchObject({ codice: "non_trovato" });
    await expect(modificaContatto(u, CONTATTI.agente, { tipo: "persona", nome: "Nome Cambiato Finto", categorie: [] })).rejects.toMatchObject({
      codice: "non_trovato",
    });
    await expect(archiviaContatto(u, CONTATTI.agente, true)).rejects.toMatchObject({ codice: "non_trovato" });
    await expect(creaContatto(u, { tipo: "persona", nome: "Persona Che Non Entra Esempio", categorie: [] })).rejects.toMatchObject({
      codice: "permesso",
    });
  });

  it("l'investitore non vede i dati di un altro investitore, nemmeno attraverso le funzioni", async () => {
    const investitore = utenteDiProva("investitore");
    expect(await schedaContatto(investitore, CONTATTI.investitore2)).toBeNull();
    expect(await collegamentiContatto(investitore, CONTATTI.investitore2)).toEqual({ espliciti: [], derivati: [], fatture: [], fattureTotali: 0 });
    for (const id of [CONTATTI.investitore, CONTATTI.investitore2]) {
      expect((await come(pg, "investitore", "select * from public.contatti_riservati where contatto_id = $1", [id])).righe).toEqual([]);
      expect((await come(pg, "investitore", "select * from public.contatti_storico where contatto_id = $1", [id])).righe).toEqual([]);
      expect((await come(pg, "investitore", "select * from public.collegamenti where contatto_id = $1", [id])).righe).toEqual([]);
    }
  });
});

describe("elenco", () => {
  it("filtra per categoria e per tipo, e conta per categoria", async () => {
    const agenti = await elencoRubrica(socio(), filtri({ categoria: "agente" }));
    expect(agenti.righe.map((r) => r.id)).toContain(CONTATTI.agente);
    expect(agenti.righe.every((r) => r.categorie.includes("agente"))).toBe(true);
    expect(agenti.perCategoria.agente).toBe(agenti.totale);
    expect(agenti.totaleSenzaCategoria).toBeGreaterThan(agenti.totale);
    expect(agenti.perCategoria.investitore).toBeGreaterThanOrEqual(2);

    const societa = await elencoRubrica(socio(), filtri({ tipo: "societa" }));
    expect(societa.righe.length).toBeGreaterThan(0);
    expect(societa.righe.every((r) => r.tipo === "societa")).toBe(true);
    expect(societa.righe.map((r) => r.id)).toContain(CONTATTI.impresa);
  });

  it("cerca per parole in qualsiasi ordine, per cifre del telefono e per codice di un immobile", async () => {
    const id = await nuova("Prova Cercabile Esempio", { telefono: "+39 300 000 0101", azienda: "Studio Finto Esempio", comune: "Paese delle Prove" });
    for (const testo of ["cercabile prova", "studio finto", "0000101", "paese prove"]) {
      const elenco = await elencoRubrica(socio(), filtri({ testo }));
      expect(elenco.righe.map((r) => r.id), testo).toContain(id);
    }
    expect((await elencoRubrica(socio(), filtri({ testo: "cercabile introvabile" }))).righe.map((r) => r.id)).not.toContain(id);

    // Il codice di un immobile trova le persone legate: collegamenti, annunci, lotti.
    const mercato = await elencoRubrica(socio(), filtri({ testo: codici[BENI.mercato] }));
    expect(mercato.righe.map((r) => r.id)).toContain(CONTATTI.agente);
    const asta = await elencoRubrica(socio(), filtri({ testo: codici[BENI.asta]?.toLowerCase() }));
    expect(asta.righe.map((r) => r.id)).toContain(CONTATTI.delegato);
    const cantiere = await elencoRubrica(socio(), filtri({ testo: codici[CANTIERI.a] }));
    expect(cantiere.righe.map((r) => r.id)).toEqual(expect.arrayContaining([CONTATTI.impresa, CONTATTI.direttore]));
  });

  it("archiviati a parte; ordine per ultimo contatto; pagine", async () => {
    const id = await nuova("Prova Archiviabile Esempio");
    await archiviaContatto(socio(), id, true);
    expect((await elencoRubrica(socio(), filtri())).righe.map((r) => r.id)).not.toContain(id);
    expect((await elencoRubrica(socio(), filtri({ stato: "archiviati" }))).righe.map((r) => r.id)).toContain(id);
    expect((await elencoRubrica(socio(), filtri({ stato: "tutti" }))).righe.map((r) => r.id)).toContain(id);
    await archiviaContatto(socio(), id, false);
    expect((await elencoRubrica(socio(), filtri())).righe.map((r) => r.id)).toContain(id);

    const sentiti = await elencoRubrica(socio(), filtri({ ordina: "sentito", verso: "desc" }));
    const conStorico = sentiti.righe.filter((r) => r.ultimo_quando !== null);
    expect(conStorico.length).toBeGreaterThan(0);
    // Prima chi è stato sentito, dal più recente; chi non è mai stato sentito in fondo.
    const primi = sentiti.righe.slice(0, conStorico.length);
    expect(primi.every((r) => r.ultimo_quando !== null)).toBe(true);
    const date = primi.map((r) => r.ultimo_quando ?? "");
    expect([...date].sort().reverse()).toEqual(date);
    const agente = sentiti.righe.find((r) => r.id === CONTATTI.agente);
    expect(agente?.ultimo_tipo).toBe("chiamata");

    const pagina = await elencoRubrica(socio(), filtri({ perPagina: 2, pagina: 2 }));
    expect(pagina.righe).toHaveLength(2);
    expect(pagina.totale).toBe((await elencoRubrica(socio(), filtri())).totale);
  });
});

describe("scheda", () => {
  it("tutti i campi, l'ultimo contatto e l'accesso al gestionale", async () => {
    const scheda = await schedaContatto(socio(), CONTATTI.socio);
    expect(scheda).toMatchObject({ id: CONTATTI.socio, nome: "Socio Esempio", utente_ruolo: "socio", utente_attivo: true, nazione: "IT" });
    const agente = await schedaContatto(socio(), CONTATTI.agente);
    expect(agente?.voci_storico).toBe(1);
    expect(agente?.ultimo_contatto).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/);
    expect(agente?.utente_ruolo).toBeNull();
    expect(await schedaContatto(socio(), randomUUID())).toBeNull();
  });

  it("quali dati riservati ci sono lo sa solo l'amministratore, con le ultime cifre dell'IBAN; al socio nemmeno questo", async () => {
    const dellAdmin = await schedaContatto(admin(), CONTATTI.investitore);
    expect(dellAdmin?.riservati).toMatchObject({ codiceFiscale: true, iban: true, documento: false, ibanFinale: "0001" });
    expect(dellAdmin?.riservati?.aggiornatoIl).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/);
    // Mai il dato, nemmeno cifrato.
    expect(JSON.stringify(dellAdmin)).not.toMatch(/v1:/);
    const senza = await schedaContatto(admin(), CONTATTI.agente);
    expect(senza?.riservati).toEqual({ codiceFiscale: false, iban: false, documento: false, ibanFinale: null, aggiornatoIl: null });
    // Al socio: né quali ci sono, né che mancano.
    expect((await schedaContatto(socio(), CONTATTI.investitore))?.riservati).toBeNull();
    expect((await schedaContatto(socio(), CONTATTI.agente))?.riservati).toBeNull();
  });
});

describe("doppioni: la regola degli annunci, senza lasciare tracce", () => {
  it("stessa email (maiuscole o no): non crea, e la persona che c'è non cambia", async () => {
    const id = await nuova("Prova Doppione Email", { email: "doppione.email@esempio.test" });
    const prima = await quantiContatti();
    const registroPrima = (await righeRegistro("contatti", id)).length;
    const esito = await creaContatto(socio(), {
      tipo: "persona",
      nome: "Altro Nome Finto",
      categorie: ["agente"],
      email: "DOPPIONE.EMAIL@esempio.test",
      telefono: "+39 300 000 0202",
    });
    expect(esito).toMatchObject({ esito: "doppione", doppione: { id, nome: "Prova Doppione Email", per: "email", archiviato: false } });
    expect(await quantiContatti()).toBe(prima);
    // Solo una lettura: trovaOCreaContatto le avrebbe aggiunto il telefono, qui la scheda resta com'era.
    expect((await schedaContatto(socio(), id))?.telefono).toBeNull();
    expect(await righeRegistro("contatti", id)).toHaveLength(registroPrima);
  });

  it("stesso telefono (contano le cifre) e stesso nome senza recapiti che lo smentiscano", async () => {
    const perTelefono = await nuova("Prova Doppione Telefono", { telefono: "+39 300-000-0303" });
    expect(await cercaDoppioneContatto(socio(), { nome: "Nome Diverso Finto", telefono: "+39 3000000303", categorie: [] })).toMatchObject({
      id: perTelefono,
      per: "telefono",
    });
    const perNome = await nuova("Prova Omonimo Esempio");
    expect(await cercaDoppioneContatto(socio(), { nome: "prova  omonimo ESEMPIO", categorie: [] })).toMatchObject({ id: perNome, per: "nome" });
  });

  it("lo stesso nome con un'altra email è un'altra persona; «crea comunque» crea", async () => {
    await nuova("Prova Omonima Due", { email: "omonima.uno@esempio.test" });
    const altra = await creaContatto(socio(), { tipo: "persona", nome: "Prova Omonima Due", email: "omonima.due@esempio.test", categorie: [] });
    expect(altra.esito).toBe("creato");
    const prima = await quantiContatti();
    const anche = await creaContatto(socio(), { tipo: "persona", nome: "Prova Omonima Due", email: "omonima.uno@esempio.test", categorie: [] }, { ancheSeDoppione: true });
    expect(anche.esito).toBe("creato");
    expect(await quantiContatti()).toBe(prima + 1);
  });

  it("un doppione archiviato si riconosce come tale", async () => {
    const id = await nuova("Prova Doppione Archiviato", { email: "doppione.archiviato@esempio.test" });
    await archiviaContatto(socio(), id, true);
    expect(await cercaDoppioneContatto(socio(), { nome: "Chiunque", email: "doppione.archiviato@esempio.test", categorie: [] })).toMatchObject({
      id,
      archiviato: true,
    });
  });
});

describe("nuova scheda e modifica", () => {
  it("pulisce i valori: email in minuscolo, categorie in ordine, codici in maiuscolo, Italia di norma", async () => {
    const esito = await creaContatto(
      socio(),
      {
        tipo: "societa",
        nome: "  Prova Società Esempio Srl ",
        categorie: ["fornitore", "impresa"],
        email: "Ufficio@Esempio.TEST",
        pec: "Pec@Esempio.TEST",
        partitaIva: "12345678903",
        codiceDestinatario: "abc1234",
        cap: "09100",
        comune: "Paese delle Prove",
        note: "  ",
      },
      { ancheSeDoppione: true },
    );
    expect(esito.esito).toBe("creato");
    if (esito.esito !== "creato") return;
    const scheda = await schedaContatto(socio(), esito.id);
    expect(scheda).toMatchObject({
      tipo: "societa",
      nome: "Prova Società Esempio Srl",
      categorie: ["impresa", "fornitore"],
      email: "ufficio@esempio.test",
      pec: "pec@esempio.test",
      partita_iva: "12345678903",
      codice_destinatario: "ABC1234",
      nazione: "IT",
      note: null,
      telefono: null,
    });

    // La modifica salva la scheda intera: un campo vuoto toglie il dato.
    await modificaContatto(socio(), esito.id, {
      tipo: "societa",
      nome: "Prova Società Esempio Srl",
      categorie: ["impresa"],
      telefono: "+39 300 000 0404",
      nazione: "fr",
    });
    const dopo = await schedaContatto(socio(), esito.id);
    expect(dopo).toMatchObject({ categorie: ["impresa"], telefono: "+39 300 000 0404", email: null, partita_iva: null, nazione: "FR", comune: null });
  });

  it("una categoria che non c'è la ferma il database", async () => {
    const id = await nuova("Prova Categoria Strana");
    await expect(modificaContatto(socio(), id, { tipo: "persona", nome: "Prova Categoria Strana", categorie: ["inventata"] })).rejects.toMatchObject({
      codice: "vincolo",
    });
    expect((await schedaContatto(socio(), id))?.categorie).toEqual([]);
  });

  it("archivia e rimette in rubrica; una persona che non c'è non si archivia", async () => {
    const id = await nuova("Prova Archivio Esempio");
    expect(await archiviaContatto(socio(), id, true)).toEqual({ nome: "Prova Archivio Esempio" });
    expect((await schedaContatto(socio(), id))?.archiviato).toBe(true);
    await archiviaContatto(admin(), id, false);
    expect((await schedaContatto(socio(), id))?.archiviato).toBe(false);
    await expect(archiviaContatto(socio(), randomUUID(), true)).rejects.toMatchObject({ codice: "non_trovato" });
  });
});

describe("storico dei contatti", () => {
  it("aggiunge, con l'ora di Roma e il riferimento, la più recente in alto; toglie", async () => {
    const id = await nuova("Prova Storico Esempio");
    await aggiungiVoceStorico(socio(), { contattoId: id, tipo: "incontro", testo: "Prova: caffè per conoscersi.", quando: "2026-01-15T10:30", riferimento: { tipo: "bene", id: BENI.mercato } });
    const { id: voce } = await aggiungiVoceStorico(socio(), { contattoId: id, tipo: "chiamata", testo: "  Prova: richiamare lunedì.  " });

    const { voci, totale } = await storicoContatto(admin(), id);
    expect(totale).toBe(2);
    expect(voci.map((v) => v.tipo)).toEqual(["chiamata", "incontro"]);
    expect(voci[0]).toMatchObject({ id: voce, testo: "Prova: richiamare lunedì.", autore: "Socio Esempio", rif_tipo: null });
    expect(voci[1]).toMatchObject({ quando: "2026-01-15T09:30:00Z", rif_tipo: "bene", rif_id: BENI.mercato, rif_codice: codici[BENI.mercato] });
    expect((await storicoContatto(admin(), id, 1)).voci).toHaveLength(1);

    const elenco = await elencoRubrica(socio(), filtri({ testo: "prova storico esempio" }));
    expect(elenco.righe.find((r) => r.id === id)?.ultimo_tipo).toBe("chiamata");

    expect(await togliVoceStorico(socio(), voce)).toEqual({ contattoId: id });
    expect((await storicoContatto(socio(), id)).totale).toBe(1);
    await expect(togliVoceStorico(socio(), voce)).rejects.toMatchObject({ codice: "non_trovato" });
  });

  it("niente date nel futuro né troppo vecchie, niente testo vuoto; il testo non va nel registro", async () => {
    const id = await nuova("Prova Storico Date");
    await expect(aggiungiVoceStorico(socio(), { contattoId: id, tipo: "nota", testo: "Prova", quando: "2099-01-01T10:00" })).rejects.toMatchObject({ codice: "regola" });
    await expect(aggiungiVoceStorico(socio(), { contattoId: id, tipo: "nota", testo: "Prova", quando: "1999-12-31T10:00" })).rejects.toMatchObject({ codice: "regola" });
    await expect(aggiungiVoceStorico(socio(), { contattoId: id, tipo: "nota", testo: "   " })).rejects.toMatchObject({ codice: "regola" });
    await expect(aggiungiVoceStorico(socio(), { contattoId: id, tipo: "nota", testo: "Prova", quando: "ieri" })).rejects.toMatchObject({ codice: "regola" });
    await expect(aggiungiVoceStorico(socio(), { contattoId: randomUUID(), tipo: "nota", testo: "Prova" })).rejects.toMatchObject({ codice: "non_trovato" });
    expect((await storicoContatto(socio(), id)).totale).toBe(0);

    const { id: voce } = await aggiungiVoceStorico(admin(), { contattoId: id, tipo: "messaggio", testo: "Testo personale di prova" });
    const registro = await righeRegistro("contatti_storico", voce);
    expect(registro[0]?.dopo?.testo).toBe("***");
  });
});

describe("collegamenti", () => {
  it("scritti a mano: aggiunge, rifiuta lo stesso legame due volte, toglie", async () => {
    const id = await nuova("Prova Collegamenti Esempio", { categorie: ["notaio"] });
    const primo = await aggiungiCollegamento(socio(), { contattoId: id, riferimento: { tipo: "operazione", id: OPERAZIONI.o1 }, ruolo: "notaio", note: "Prova: rogito" });
    expect(primo.codice).toBe(codici[OPERAZIONI.o1]);
    await expect(
      aggiungiCollegamento(socio(), { contattoId: id, riferimento: { tipo: "operazione", id: OPERAZIONI.o1 }, ruolo: "notaio" }),
    ).rejects.toMatchObject({ codice: "regola" });
    // Lo stesso posto con un altro ruolo è un altro legame.
    await aggiungiCollegamento(admin(), { contattoId: id, riferimento: { tipo: "cantiere", id: CANTIERI.c }, ruolo: "altro" });
    await expect(aggiungiCollegamento(socio(), { contattoId: id, riferimento: { tipo: "bene", id: randomUUID() }, ruolo: "altro" })).rejects.toMatchObject({
      codice: "non_trovato",
    });

    const { espliciti } = await collegamentiContatto(socio(), id);
    expect(espliciti).toHaveLength(2);
    expect(espliciti).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ id: primo.id, rif_tipo: "operazione", rif_id: OPERAZIONI.o1, ruolo: "notaio", note: "Prova: rogito", codice: codici[OPERAZIONI.o1] }),
        expect.objectContaining({ rif_tipo: "cantiere", rif_id: CANTIERI.c, ruolo: "altro", note: null }),
      ]),
    );

    // La nota parla della persona: nel registro è nascosta (0033).
    const registro = await righeRegistro("collegamenti", primo.id);
    expect(registro[0]).toMatchObject({ azione: "inserimento" });
    expect(registro[0]?.dopo?.note).toBe("***");
    expect(registro[0]?.dopo?.ruolo).toBe("notaio");

    expect(await togliCollegamento(socio(), primo.id)).toEqual({ contattoId: id, codice: codici[OPERAZIONI.o1] });
    expect((await collegamentiContatto(socio(), id)).espliciti).toHaveLength(1);
    await expect(togliCollegamento(socio(), primo.id)).rejects.toMatchObject({ codice: "non_trovato" });
  });

  it("dai dati degli altri moduli: annunci, lotti, posizioni, cassa, cantieri, preventivi, SAL, varianti, pagamenti, prezzi, fatture", async () => {
    const agente = await collegamentiContatto(socio(), CONTATTI.agente);
    expect(agente.espliciti).toEqual([expect.objectContaining({ rif_tipo: "bene", rif_id: BENI.mercato, ruolo: "agente" })]);
    expect(agente.derivati).toEqual([expect.objectContaining({ origine: "annuncio", rif_tipo: "bene", rif_id: BENI.mercato, stato: "da_offrire" })]);

    const delegato = await collegamentiContatto(socio(), CONTATTI.delegato);
    expect(delegato.derivati.map((d) => [d.origine, d.rif_id, d.stato]).sort()).toEqual(
      [
        ["lotto_delegato", BENI.asta, "da_studiare"],
        ["lotto_delegato", BENI.operazione2, "aggiudicato"],
      ].sort(),
    );
    expect(delegato.derivati.every((d) => d.riga_id && d.dettaglio?.startsWith("Tribunale Esempio"))).toBe(true);

    const investitore = await collegamentiContatto(admin(), CONTATTI.investitore);
    expect(investitore.derivati.filter((d) => d.origine === "posizione").map((d) => d.riga_id).sort()).toEqual(
      [POSIZIONI.investitoreO1, POSIZIONI.investitoreBozzaO2].sort(),
    );
    // La cassa: i movimenti raggruppati per salvadanaio (qui quello di O1, che porta all'operazione)
    // e il salvadanaio della persona.
    expect(investitore.derivati.filter((d) => d.origine === "movimento")).toEqual([
      expect.objectContaining({ rif_tipo: "operazione", rif_id: OPERAZIONI.o1, riga_id: SALVADANAI.o1, dettaglio: null, quanti: 1 }),
    ]);
    expect(investitore.derivati.filter((d) => d.origine === "salvadanaio")).toEqual([
      expect.objectContaining({ rif_tipo: null, nome: "Cassa", riga_id: SALVADANAI.investitore, dettaglio: "Investitore Uno Esempio", stato: "attivo" }),
    ]);
    // Chi compare solo in cassa ha comunque le sue righe: qui l'investitrice di O2.
    const investitrice = await collegamentiContatto(admin(), CONTATTI.investitore2);
    expect(investitrice.derivati.filter((d) => d.origine === "movimento")).toEqual([
      expect.objectContaining({ rif_tipo: "operazione", rif_id: OPERAZIONI.o2, riga_id: SALVADANAI.o2, quanti: 1 }),
    ]);

    const impresa = await collegamentiContatto(socio(), CONTATTI.impresa);
    expect(impresa.espliciti).toEqual([expect.objectContaining({ rif_tipo: "cantiere", rif_id: CANTIERI.a, ruolo: "impresa" })]);
    const perOrigine = (origine: string) => impresa.derivati.filter((d) => d.origine === origine);
    expect(perOrigine("cantiere_assegnato")).toEqual([expect.objectContaining({ rif_id: CANTIERI.a, dettaglio: "impresa" })]);
    expect(perOrigine("preventivo")).toEqual([expect.objectContaining({ rif_id: CANTIERI.a, riga_id: "94000000-0000-4000-8000-000000000001" })]);
    expect(perOrigine("sal")).toEqual([expect.objectContaining({ rif_id: CANTIERI.a, quanti: 1, riga_id: null })]);
    expect(perOrigine("variante")).toEqual([expect.objectContaining({ rif_tipo: "cantiere", rif_id: CANTIERI.a, dettaglio: "1", stato: "proposta" })]);
    expect(perOrigine("prezzo")).toEqual([expect.objectContaining({ rif_tipo: null, rif_id: null, nome: "Prezziario", quanti: 1 })]);
    expect(perOrigine("pagamento").map((d) => [d.rif_id, d.quanti]).sort()).toEqual(
      [
        [CANTIERI.a, 1],
        [CANTIERI.c, 1],
      ].sort(),
    );
    expect(impresa.fattureTotali).toBe(1);
    expect(impresa.fatture).toEqual([expect.objectContaining({ numero: "A-15", direzione: "passiva", totale: 16500, stato: "ricevuta" })]);

    // I SAL di un'impresa su due cantieri: una riga per cantiere.
    const impresa2 = await collegamentiContatto(socio(), CONTATTI.impresa2);
    expect(impresa2.derivati.filter((d) => d.origine === "sal").map((d) => d.rif_id).sort()).toEqual([CANTIERI.a, CANTIERI.b].sort());
    expect(SAL.aImpresa2).toBeTruthy();

    const cliente = await collegamentiContatto(socio(), CONTATTI.cliente);
    expect(cliente.derivati.map((d) => d.origine).sort()).toEqual(["cantiere_cliente", "cliente_renovation", "incarico"]);
    expect(cliente.derivati.find((d) => d.origine === "incarico")).toMatchObject({ rif_tipo: "cantiere", rif_id: CANTIERI.a });

    const partner = await collegamentiContatto(socio(), CONTATTI.partner);
    expect(partner.derivati).toEqual([expect.objectContaining({ origine: "partner_renovation", rif_tipo: "contatto", rif_id: CONTATTI.cliente })]);
  });

  it("le scelte per collegare: immobili, operazioni e cantieri", async () => {
    const opzioni = await opzioniRiferimento(socio());
    expect(opzioni).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ tipo: "bene", id: BENI.mercato, codice: codici[BENI.mercato] }),
        expect.objectContaining({ tipo: "operazione", id: OPERAZIONI.o1 }),
        expect.objectContaining({ tipo: "cantiere", id: CANTIERI.b }),
      ]),
    );
    // Prima gli immobili, poi le operazioni, poi i cantieri.
    const tipi = opzioni.map((o) => o.tipo);
    expect(tipi.indexOf("operazione")).toBeGreaterThan(tipi.lastIndexOf("bene"));
    expect(tipi.indexOf("cantiere")).toBeGreaterThan(tipi.lastIndexOf("operazione"));

    // Il tetto è per tipo e non sul totale: con tanti immobili, operazioni e cantieri restano tra le scelte.
    const unoPerTipo = await opzioniRiferimento(socio(), 1);
    expect(unoPerTipo.map((o) => o.tipo)).toEqual(["bene", "operazione", "cantiere"]);
  });
});

describe("dati riservati", () => {
  it("l'amministratore li scrive e li rilegge; ogni lettura è nel registro; il socio non li vede in nessun modo", async () => {
    const id = await nuova("Prova Riservati Esempio");
    const iban = ibanFinto();
    await salvaRiservati(admin(), id, { codiceFiscale: "fntprv00a01x000y", iban, documento: "Documento di prova n. 0000" });

    expect(await leggiRiservati(admin(), id)).toEqual({ codiceFiscale: "FNTPRV00A01X000Y", iban, documento: "Documento di prova n. 0000" });
    const { righe: eventi } = await come<{ n: number }>(
      pg,
      "servizio",
      "select count(*)::int as n from public.registro where tabella = 'eventi' and evento = 'esportazione_dati' and dopo ->> 'contatto' = $1",
      [id],
    );
    expect(eventi[0]?.n).toBe(1);

    const scheda = await schedaContatto(admin(), id);
    expect(scheda?.riservati).toMatchObject({ codiceFiscale: true, iban: true, documento: true, ibanFinale: iban.slice(-4) });
    expect(JSON.stringify(scheda)).not.toMatch(/FNTPRV|Documento di prova|v1:/);
    expect(JSON.stringify(scheda)).not.toContain(iban);
    expect((await schedaContatto(socio(), id))?.riservati).toBeNull();

    // Il socio non li legge: né dal server, né dal database, né in chiaro né cifrati.
    expect(await leggiRiservati(socio(), id)).toBeNull();
    await expect(salvaRiservati(socio(), id, { codiceFiscale: null, iban: null, documento: null })).rejects.toMatchObject({ codice: "permesso" });
    expect((await come(pg, "socio", "select * from public.contatti_riservati where contatto_id = $1", [id])).righe).toEqual([]);
    expect((await come(pg, "socio", "select * from public.contatti_riservati")).righe).toEqual([]);
    const scrittura = await come(pg, "socio", "update public.contatti_riservati set iban_finale = '9999' where contatto_id = $1", [id]);
    expect(scrittura.toccate).toBe(0);
    const inserimento = await come(pg, "socio", "insert into public.contatti_riservati (contatto_id, iban_finale) values ($1, '9999')", [randomUUID()]);
    expect(inserimento.codice).not.toBeNull();

    // Un campo vuoto cancella quel dato.
    await salvaRiservati(admin(), id, { codiceFiscale: "FNTPRV00A01X000Y", iban: null, documento: null });
    expect((await schedaContatto(admin(), id))?.riservati).toMatchObject({ codiceFiscale: true, iban: false, documento: false, ibanFinale: null });
  });

  it("il socio sa soltanto se ci sono (riservati_presenti, 0038); gli altri e il token di Supabase niente", async () => {
    const id = await nuova("Prova Presenti Esempio");
    expect((await schedaContatto(socio(), id))?.riservatiPresenti).toEqual({ codiceFiscale: false, iban: false, documento: false });
    await salvaRiservati(admin(), id, { codiceFiscale: "FNTPRV00A01X000Y", iban: null, documento: "Documento finto n. 0001" });

    const scheda = await schedaContatto(socio(), id);
    expect(scheda?.riservatiPresenti).toEqual({ codiceFiscale: true, iban: false, documento: true });
    expect(scheda?.riservati).toBeNull();
    expect(JSON.stringify(scheda)).not.toMatch(/FNTPRV|Documento finto|v1:/);
    // L'amministratore ha già la sua presenza, con le ultime cifre dell'IBAN.
    expect((await schedaContatto(admin(), id))?.riservatiPresenti).toBeNull();

    // Dal database: tre sì o no, mai il dato, solo agli interni con la seconda verifica e dal server.
    const chiedi = "select * from public.riservati_presenti($1)";
    const presenti = [{ codice_fiscale: true, iban: false, documento: true }];
    expect((await come(pg, "socio", chiedi, [id])).righe).toEqual(presenti);
    expect((await come(pg, "admin", chiedi, [id])).righe).toEqual(presenti);
    for (const chi of ["tecnico", "direttore", "impresa", "investitore", "cliente", "disattivato", "estraneo"] as const) {
      expect((await come(pg, chi, chiedi, [id])).righe, chi).toEqual([]);
    }
    expect((await come(pg, "socio", chiedi, [id], { aal: "aal1" })).righe).toEqual([]);
    expect((await come(pg, "socio", chiedi, [id], { tokenSupabase: true })).righe).toEqual([]);
    expect((await come(pg, "admin", chiedi, [id], { tokenSupabase: true })).righe).toEqual([]);
    expect((await come(pg, "anon", chiedi, [id])).codice).toBe("42501");
    // Di una persona senza dati riservati nessuna riga, come di una che non esiste.
    expect((await come(pg, "socio", chiedi, [randomUUID()])).righe).toEqual([]);
  });

  it("controlli: codice fiscale e IBAN devono essere validi", async () => {
    const id = await nuova("Prova Riservati Controlli");
    await expect(salvaRiservati(admin(), id, { codiceFiscale: "CORTO", iban: null, documento: null })).rejects.toThrow("Codice fiscale non valido.");
    await expect(salvaRiservati(admin(), id, { codiceFiscale: null, iban: "IT00X0000000000000000000000", documento: null })).rejects.toThrow("IBAN non valido.");
  });

  it("dal database nessuno li legge tranne l'amministratore con la seconda verifica, nemmeno quali ci sono", async () => {
    for (const chi of ["socio", "tecnico", "impresa", "investitore", "investitore2", "cliente", "estraneo"] as const) {
      expect((await come(pg, chi, "select contatto_id from public.contatti_riservati")).righe, chi).toEqual([]);
    }
    expect((await come(pg, "admin", "select contatto_id from public.contatti_riservati", [], { aal: "aal1" })).righe).toEqual([]);
    expect((await come(pg, "admin", "select contatto_id from public.contatti_riservati where contatto_id = $1", [CONTATTI.investitore])).righe).toHaveLength(1);
    expect((await come(pg, "anon", "select contatto_id from public.contatti_riservati")).codice).toBe("42501");
  });
});

describe("cancellazione dei dati di una persona (privacy)", () => {
  it("svuota le note dei collegamenti, e dopo la scheda non si modifica più", async () => {
    const id = await nuova("Prova Da Cancellare", { email: "da.cancellare@esempio.test", note: "Nota personale di prova" });
    await aggiungiCollegamento(socio(), { contattoId: id, riferimento: { tipo: "bene", id: BENI.asta }, ruolo: "altro", note: "Nota personale del legame" });
    await aggiungiVoceStorico(socio(), { contattoId: id, tipo: "chiamata", testo: "Prova da cancellare" });

    const esito = await comeEConferma(pg, "admin", "select public.cancella_dati_contatto($1) as esito", [id]);
    expect((esito.rows[0] as { esito: string }).esito).toBe("completa");

    const { righe } = await come<{ ruolo: string; note: string | null }>(pg, "admin", "select ruolo, note from public.collegamenti where contatto_id = $1", [id]);
    expect(righe).toEqual([{ ruolo: "altro", note: null }]);
    expect((await storicoContatto(socio(), id)).totale).toBe(0);

    const scheda = await schedaContatto(socio(), id);
    expect(scheda?.anonimizzato_il).not.toBeNull();
    expect(scheda?.email).toBeNull();
    expect(await statoContatto(socio(), id)).toMatchObject({ anonimizzato: true });
    await expect(aggiungiVoceStorico(socio(), { contattoId: id, tipo: "nota", testo: "Prova" })).rejects.toMatchObject({ codice: "regola" });
    await expect(aggiungiCollegamento(socio(), { contattoId: id, riferimento: { tipo: "bene", id: BENI.mercato }, ruolo: "altro" })).rejects.toMatchObject({
      codice: "regola",
    });
    await expect(modificaContatto(socio(), id, { tipo: "persona", nome: "Nome Ritrovato Finto", categorie: [] })).rejects.toMatchObject({ codice: "regola" });
    await expect(archiviaContatto(socio(), id, false)).rejects.toMatchObject({ codice: "regola" });

    // Chi ha avuto i dati cancellati non è un doppione di nessuno.
    expect(await cercaDoppioneContatto(socio(), { nome: scheda?.nome ?? "", categorie: [] })).toBeNull();
  });

  it("con obblighi ancora aperti è parziale: le note dei collegamenti se ne vanno lo stesso, il ruolo resta", async () => {
    const id = await nuova("Prova Cancellazione Parziale", { email: "cancellazione.parziale@esempio.test" });
    const legame = await aggiungiCollegamento(socio(), {
      contattoId: id,
      riferimento: { tipo: "operazione", id: OPERAZIONI.o1 },
      ruolo: "altro",
      note: "Prima nota di prova",
    });
    await aggiungiVoceStorico(socio(), { contattoId: id, tipo: "chiamata", testo: "Prova da cancellare" });

    // Cambiare la nota: nel registro la modifica c'è, ma la nota non compare né prima né dopo (0033).
    await comeEConferma(pg, "admin", "update public.collegamenti set note = 'Seconda nota di prova' where id = $1", [legame.id]);
    const registro = await righeRegistro("collegamenti", legame.id);
    expect(registro.map((r) => r.azione)).toEqual(["inserimento", "modifica"]);
    expect(registro[1]?.prima?.note).toBe("***");
    expect(registro[1]?.dopo?.note).toBe("***");
    expect(JSON.stringify(registro)).not.toContain("nota di prova");

    // Una posizione in bozza è un obbligo ancora aperto: la persona resta, senza i dati personali.
    await comeEConferma(
      pg,
      "admin",
      "insert into public.posizioni (operazione_id, contatto_id, formula, capitale, tasso_annuo) values ($1, $2, 'prestito', 10000, 0.05)",
      [OPERAZIONI.o1, id],
    );
    const esito = await comeEConferma(pg, "admin", "select public.cancella_dati_contatto($1) as esito", [id]);
    expect((esito.rows[0] as { esito: string }).esito).toBe("parziale");

    const { righe } = await come<{ ruolo: string; note: string | null }>(pg, "admin", "select ruolo, note from public.collegamenti where contatto_id = $1", [id]);
    expect(righe).toEqual([{ ruolo: "altro", note: null }]);
    expect((await storicoContatto(socio(), id)).totale).toBe(0);
    const scheda = await schedaContatto(socio(), id);
    expect(scheda).toMatchObject({ nome: "Prova Cancellazione Parziale", email: null });
    // La posizione resta, e la scheda dice ancora dove compare la persona.
    expect((await collegamentiContatto(socio(), id)).derivati).toEqual([
      expect.objectContaining({ origine: "posizione", rif_tipo: "operazione", rif_id: OPERAZIONI.o1, stato: "bozza" }),
    ]);
  });
});
