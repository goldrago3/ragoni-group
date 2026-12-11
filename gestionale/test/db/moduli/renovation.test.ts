// Ragoni Renovation sul database di prova: che cosa legge e scrive ogni ruolo, le regole di
// clienti, offerte, incarichi e tranche, e i conti coerenti col motore sui parametri di prova.
//
// Le regole di riservatezza che contano di più: la scheda di trattativa (profilo, budget, partner,
// note) resta agli interni, anche per il cliente di cui parla (0039); il cliente legge solo le sue
// offerte inviate e i suoi incarichi firmati, mai quelli di un altro né quelli in bozza;
// collaboratori (anche quelli del cantiere dell'incarico), investitori, socio e amministratore
// senza seconda verifica, profili disattivati e utenti senza profilo non leggono niente del modulo.
// I clienti nuovi delle prove hanno nomi finti e recapiti inventati.
import type { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { centesimi, compensoPartner, feeNetta, feeProjectManagement, tranche, type ParametriRenovation } from "@/conti";
import { adesso, dataIso } from "@/lib/formato";
import type { Utente } from "@/server/contesto";
import {
  aggiungiVoce,
  cambiaStatoClienteDi,
  cambiaStatoIncaricoDi,
  cambiaStatoOffertaDi,
  cambiaStatoTrancheDi,
  creaCliente,
  creaIncaricoDaOfferta,
  creaOfferta,
  eliminaCliente,
  eliminaIncarico,
  eliminaOfferta,
  eliminaTranche,
  elencoClienti,
  incarichiDelCantiere,
  elencoIncarichi,
  elencoOfferte,
  listinoInVigore,
  modificaCliente,
  modificaIncarico,
  modificaOfferta,
  opzioniCliente,
  quadroRenovation,
  ricalcolaProjectManagement,
  ricalcolaTranche,
  salvaTranche,
  schedaCliente,
  schedaIncarico,
  schedaOfferta,
  schedaTranche,
  togliVoce,
  type CampiCliente,
  type CampiIncarico,
  type FiltriClienti,
  type NuovaOfferta,
} from "@/server/moduli/renovation";
import { calcolaFee, compensiPartner, NESSUN_ACQUISTO, scostamentoFee, verificaProjectManagement } from "@/app/(interno)/renovation/_lib/conti";
import {
  numeroOfferta,
  SERVIZI_CLIENTE,
  SERVIZI_INCARICO,
  SERVIZI_RIGA,
  STATI_CLIENTE,
  STATI_INCARICO,
  STATI_OFFERTA,
  STATI_TRANCHE,
} from "@/app/(interno)/renovation/valori";
import { CANTIERI, CONTATTI, come } from "../aiuto";
import { chiudiModuli, preparaModuli, utenteDiProva, valoriAmmessi } from "./aiuto-moduli";

let pg: PGlite;
/** Il listino dei parametri di prova (i valori di esempio della migrazione). */
let r: ParametriRenovation;
/** Le righe Renovation di test/db/aiuto.ts: il cliente uno (con offerta accettata e incarico) e il due. */
const fissi = { clienteUno: "", clienteDue: "", offertaUno: "", offertaDue: "", incaricoUno: "" };

const oggi = dataIso(adesso());
const anno = Number(oggi.slice(0, 4));

const socio = utenteDiProva("socio");
const admin = utenteDiProva("admin");
/** Chi non deve leggere niente del modulo (il cliente legge le sue offerte, ma non da queste pagine). */
const ESCLUSI: readonly [string, Utente][] = [
  ["tecnico del cantiere dell'incarico", utenteDiProva("tecnico")],
  ["direttore dei lavori", utenteDiProva("direttore")],
  ["impresa", utenteDiProva("impresa")],
  ["tecnico di un altro cantiere", utenteDiProva("tecnico_b")],
  ["investitore", utenteDiProva("investitore")],
  ["investitrice", utenteDiProva("investitore2")],
  ["cliente", utenteDiProva("cliente")],
  ["cliente due", utenteDiProva("cliente2")],
  ["socio senza seconda verifica", utenteDiProva("socio", { aal: "aal1" })],
  ["amministratore senza seconda verifica", utenteDiProva("admin", { aal: "aal1" })],
  ["socio disattivato", utenteDiProva("disattivato")],
  ["utente senza profilo", utenteDiProva("estraneo")],
];

/** SQL come amministratore, senza toccare niente: per controllare che cosa è stato scritto davvero. */
async function leggi<T>(testo: string, parametri: unknown[] = []): Promise<T[]> {
  const esito = await come<T>(pg, "admin", testo, parametri);
  if (esito.errore) throw new Error(esito.errore);
  return esito.righe;
}

async function primo(testo: string, parametri: unknown[]): Promise<string> {
  const [riga] = await leggi<{ id: string }>(testo, parametri);
  if (!riga) throw new Error(`Riga di prova mancante: ${testo}`);
  return riga.id;
}

function campiCliente(parziali: Partial<CampiCliente> = {}): CampiCliente {
  return {
    primoContatto: oggi,
    comeCiHaConosciuti: null,
    partnerId: null,
    profilo: null,
    cosaCerca: null,
    zona: null,
    budget: null,
    servizio: null,
    stato: "nuovo",
    prossimoPasso: null,
    quando: null,
    note: null,
    ...parziali,
  };
}

function offertaNuova(clienteId: string, parziali: Partial<NuovaOfferta> = {}): NuovaOfferta {
  return { clienteId, data: oggi, validaFino: null, budgetLavori: null, prezzoVendita: null, note: null, voci: [], ...parziali };
}

const TUTTI: FiltriClienti = { ordina: "nome", verso: "asc", pagina: 1, perPagina: 100 };

/** Un cliente nuovo con un nome finto e un'email inventata (una per prova, così non c'è doppione). */
async function nuovoCliente(nome: string, parziali: Partial<CampiCliente> = {}): Promise<string> {
  const email = `${nome.toLowerCase().replace(/[^a-z]+/g, ".")}@esempio.test`;
  const { id } = await creaCliente(socio, { nuova: { nome, nazionalita: null, telefono: null, email, linkedin: null } }, campiCliente(parziali));
  return id;
}

/** La fee a scaglioni scritta qui per conto suo, dai parametri: la controprova del motore. */
function feeAMano(budget: number, p: ParametriRenovation): number {
  let da = 0;
  let fee = 0;
  for (const s of p.projectManagement.scaglioni) {
    const fino = s.fino ?? Number.POSITIVE_INFINITY;
    if (budget > da) fee += (Math.min(budget, fino) - da) * s.aliquota;
    da = fino;
  }
  return Math.max(Math.round(fee * 100) / 100, p.projectManagement.minimo);
}

/** Un budget lavori che attraversa il primo scaglione: 100.000 € oltre la sua soglia. */
function budgetDiProva(): number {
  return (r.projectManagement.scaglioni[0]?.fino ?? 100000) + 100000;
}

beforeAll(async () => {
  ({ pg } = await preparaModuli());
  r = (await listinoInVigore(socio)).renovation;
  fissi.clienteUno = await primo("select id from public.clienti_renovation where contatto_id = $1", [CONTATTI.cliente]);
  fissi.clienteDue = await primo("select id from public.clienti_renovation where contatto_id = $1", [CONTATTI.cliente2]);
  fissi.offertaUno = await primo("select id from public.offerte_renovation where cliente_id = $1", [fissi.clienteUno]);
  fissi.offertaDue = await primo("select id from public.offerte_renovation where cliente_id = $1", [fissi.clienteDue]);
  fissi.incaricoUno = await primo("select id from public.incarichi where cliente_id = $1", [fissi.clienteUno]);
});
afterAll(chiudiModuli);

describe("chi legge e chi scrive", () => {
  it("socio e amministratore con la seconda verifica leggono clienti, offerte, incarichi e numeri", async () => {
    for (const chi of [socio, admin]) {
      const clienti = await elencoClienti(chi, TUTTI);
      expect(clienti.righe.map((c) => c.id).sort(), chi.nome).toEqual([fissi.clienteUno, fissi.clienteDue].sort());
      expect((await elencoOfferte(chi, { ordina: "numero", verso: "asc", pagina: 1, perPagina: 50 })).righe.map((o) => o.numero)).toEqual([
        "2026-001",
        "2026-002",
      ]);
      expect((await elencoIncarichi(chi, { ordina: "firma", verso: "desc", pagina: 1, perPagina: 50 })).righe.map((i) => i.id)).toEqual([fissi.incaricoUno]);
    }
    expect(await quadroRenovation(socio)).toEqual({
      trattativa: 0,
      conIncarico: 2,
      chiusi: 0,
      passiScaduti: 0,
      offerteInviate: 0,
      incarichiAttivi: 1,
      daIncassare: 11700,
    });
  });

  it("la scheda del cliente porta offerte, incarichi, cantiere e partner; i conteggi tornano", async () => {
    const scheda = await schedaCliente(socio, fissi.clienteUno);
    expect(scheda?.cliente).toMatchObject({ nome: "Cliente Uno Esempio", partner_id: CONTATTI.partner, partner_nome: "Partner Fittizio", budget: 150000 });
    expect(scheda?.offerte.map((o) => o.numero)).toEqual(["2026-001"]);
    expect(scheda?.incarichi).toEqual([expect.objectContaining({ id: fissi.incaricoUno, offerta_numero: "2026-001", cantiere_id: CANTIERI.a })]);
    expect(scheda?.cantieri.map((c) => c.id)).toEqual([CANTIERI.a]);
    const riga = (await elencoClienti(socio, TUTTI)).righe.find((c) => c.id === fissi.clienteUno);
    expect(riga).toMatchObject({ offerte: 1, incarichi_attivi: 1 });
  });

  it("la scheda del cantiere porta all'incarico che lo segue, solo per gli interni", async () => {
    expect(await incarichiDelCantiere(socio, CANTIERI.a)).toEqual([
      { id: fissi.incaricoUno, servizio: "project_management", stato: expect.any(String), cliente_nome: "Cliente Uno Esempio" },
    ]);
    expect(await incarichiDelCantiere(socio, CANTIERI.b)).toEqual([]);
    expect(await incarichiDelCantiere(socio, "non-un-id")).toEqual([]);
    for (const [nome, chi] of ESCLUSI) expect(await incarichiDelCantiere(chi, CANTIERI.a), nome).toEqual([]);
  });

  it("la guardia sugli interni sta anche nel codice: un ruolo esterno non legge, anche se il database lo lascerebbe fare", async () => {
    // Per il database è il socio (la RLS gli darebbe l'incarico); il ruolo dell'utente dice altro.
    for (const ruolo of ["collaboratore", "cliente", "investitore"] as const) {
      expect(await incarichiDelCantiere({ ...socio, ruolo }, CANTIERI.a), ruolo).toEqual([]);
    }
  });

  it("collaboratori, investitori, clienti e chi non ha la seconda verifica non leggono niente del modulo", async () => {
    for (const [nome, chi] of ESCLUSI) {
      expect(await elencoClienti(chi, TUTTI), nome).toEqual({ righe: [], totale: 0 });
      expect((await elencoOfferte(chi, { ordina: "data", verso: "desc", pagina: 1, perPagina: 50 })).righe, nome).toEqual([]);
      expect((await elencoIncarichi(chi, { ordina: "firma", verso: "desc", pagina: 1, perPagina: 50 })).righe, nome).toEqual([]);
      expect(await schedaCliente(chi, fissi.clienteUno), nome).toBeNull();
      expect(await schedaOfferta(chi, fissi.offertaUno), nome).toBeNull();
      expect(await schedaIncarico(chi, fissi.incaricoUno), nome).toBeNull();
      // Il cliente uno conta solo il suo incarico e le sue tranche, che legge già; nessuna trattativa.
      const suo = nome === "cliente" ? { incarichiAttivi: 1, daIncassare: 11700 } : { incarichiAttivi: 0, daIncassare: 0 };
      expect(await quadroRenovation(chi), nome).toEqual({ trattativa: 0, conIncarico: 0, chiusi: 0, passiScaduti: 0, offerteInviate: 0, ...suo });
      // Il listino sta nei parametri, che leggono solo gli interni.
      await expect(listinoInVigore(chi), nome).rejects.toThrow();
    }
  });

  it("chi è escluso non scrive: né clienti, né offerte, né stati, né tranche", async () => {
    const prima = await leggi<{ quanti: number }>("select count(*)::int as quanti from public.clienti_renovation");
    for (const [nome, chi] of ESCLUSI) {
      await expect(
        creaCliente(chi, { nuova: { nome: "Persona Finta Esclusa", nazionalita: null, telefono: null, email: null, linkedin: null } }, campiCliente()),
        nome,
      ).rejects.toThrow();
      await expect(cambiaStatoClienteDi(chi, fissi.clienteUno, "perso"), nome).rejects.toThrow();
      await expect(creaOfferta(chi, offertaNuova(fissi.clienteUno, { voci: ["call"] })), nome).rejects.toThrow();
      await expect(cambiaStatoOffertaDi(chi, fissi.offertaDue, "inviata"), nome).rejects.toThrow();
      await expect(cambiaStatoIncaricoDi(chi, fissi.incaricoUno, "concluso"), nome).rejects.toThrow();
    }
    const [tranche1] = await leggi<{ id: string }>("select id from public.incarichi_tranche where incarico_id = $1 and numero = 1", [fissi.incaricoUno]);
    await expect(cambiaStatoTrancheDi(utenteDiProva("cliente"), tranche1?.id ?? "", "incassata")).rejects.toThrow();
    expect(await leggi("select count(*)::int as quanti from public.clienti_renovation")).toEqual(prima);
    expect(await leggi("select stato from public.clienti_renovation where id = $1", [fissi.clienteUno])).toEqual([{ stato: "in_cantiere" }]);
    expect(await leggi("select stato from public.offerte_renovation where id = $1", [fissi.offertaDue])).toEqual([{ stato: "bozza" }]);
    expect(await leggi("select stato from public.incarichi where id = $1", [fissi.incaricoUno])).toEqual([{ stato: "attivo" }]);
    expect(await leggi("select stato from public.incarichi_tranche where id = $1", [tranche1?.id])).toEqual([{ stato: "da_fatturare" }]);
  });

  it("il cliente legge le sue offerte inviate e i suoi incarichi firmati, mai quelli in bozza né quelli di un altro", async () => {
    const budget = budgetDiProva();
    const { id } = await creaOfferta(socio, offertaNuova(fissi.clienteUno, { budgetLavori: budget, voci: ["project_management"] }));
    const idDi = async (chi: "cliente" | "cliente2", tabella: string) =>
      (await come<{ id: string }>(pg, chi, `select id from public.${tabella}`)).righe.map((x) => x.id);
    expect(await idDi("cliente", "offerte_renovation")).toEqual([fissi.offertaUno]);
    await cambiaStatoOffertaDi(socio, id, "inviata");
    expect((await idDi("cliente", "offerte_renovation")).sort()).toEqual([fissi.offertaUno, id].sort());
    expect(await idDi("cliente2", "offerte_renovation")).toEqual([]);
    const vociOfferta = "select importo from public.offerte_righe where offerta_id = $1";
    expect((await come(pg, "cliente", vociOfferta, [id])).righe).toHaveLength(1);
    expect((await come(pg, "cliente2", vociOfferta, [id])).righe).toEqual([]);

    await cambiaStatoOffertaDi(socio, id, "accettata");
    const incarico = await creaIncaricoDaOfferta(socio, id);
    expect(await idDi("cliente", "incarichi")).toEqual([fissi.incaricoUno]);
    await cambiaStatoIncaricoDi(socio, incarico.id, "attivo", oggi);
    expect((await idDi("cliente", "incarichi")).sort()).toEqual([fissi.incaricoUno, incarico.id].sort());
    expect(await idDi("cliente2", "incarichi")).toEqual([]);
    const trancheIncarico = "select importo from public.incarichi_tranche where incarico_id = $1";
    expect((await come(pg, "cliente", trancheIncarico, [incarico.id])).righe).toHaveLength(r.tranche.length);
    expect((await come(pg, "cliente2", trancheIncarico, [incarico.id])).righe).toEqual([]);
    // Lo stato della sua trattativa e la scheda restano interni, anche dopo la firma.
    expect((await come(pg, "cliente", "select stato from public.clienti_renovation")).righe).toEqual([]);

    // L'offerta in bozza del cliente due la vede solo quando è inviata, e solo lui.
    await cambiaStatoOffertaDi(socio, fissi.offertaDue, "inviata");
    expect(await idDi("cliente2", "offerte_renovation")).toEqual([fissi.offertaDue]);
    expect(await idDi("cliente", "offerte_renovation")).not.toContain(fissi.offertaDue);
    await cambiaStatoOffertaDi(socio, fissi.offertaDue, "bozza");
    expect(await idDi("cliente2", "offerte_renovation")).toEqual([]);
  });
});

describe("i valori del codice sono quelli dei vincoli del database", () => {
  it("stati e servizi di clienti, offerte, voci, incarichi e tranche", async () => {
    expect(await valoriAmmessi(pg, "clienti_renovation", "stato")).toEqual([...STATI_CLIENTE].sort());
    expect(await valoriAmmessi(pg, "clienti_renovation", "servizio")).toEqual([...SERVIZI_CLIENTE].sort());
    expect(await valoriAmmessi(pg, "offerte_renovation", "stato")).toEqual([...STATI_OFFERTA].sort());
    expect(await valoriAmmessi(pg, "offerte_righe", "servizio")).toEqual([...SERVIZI_RIGA].sort());
    expect(await valoriAmmessi(pg, "incarichi", "servizio")).toEqual([...SERVIZI_INCARICO].sort());
    expect(await valoriAmmessi(pg, "incarichi", "stato")).toEqual([...STATI_INCARICO].sort());
    expect(await valoriAmmessi(pg, "incarichi_tranche", "stato")).toEqual([...STATI_TRANCHE].sort());
  });
});

describe("clienti", () => {
  it("un id scritto male nell'indirizzo è «non trovato», non un errore", async () => {
    expect(await schedaCliente(socio, "non-un-id")).toBeNull();
    expect(await schedaOfferta(socio, "2026-001")).toBeNull();
    expect(await schedaIncarico(socio, "")).toBeNull();
    expect(await schedaTranche(socio, "1; drop table x")).toBeNull();
  });

  it("una persona nuova entra in rubrica come cliente, con la sua scheda di trattativa", async () => {
    const { id, nome } = await creaCliente(
      socio,
      { nuova: { nome: "Cliente Prova Nuovo", nazionalita: "Paese Finto", telefono: "+39 000 1110001", email: "Prova.Nuovo@Esempio.test", linkedin: null } },
      campiCliente({ zona: "Quartiere Inventato", budget: 90000, servizio: "advisory", partnerId: CONTATTI.partner, profilo: "Profilo di prova" }),
    );
    expect(nome).toBe("Cliente Prova Nuovo");
    const scheda = await schedaCliente(socio, id);
    expect(scheda?.cliente).toMatchObject({
      nome: "Cliente Prova Nuovo",
      email: "prova.nuovo@esempio.test",
      stato: "nuovo",
      zona: "Quartiere Inventato",
      budget: 90000,
      partner_nome: "Partner Fittizio",
    });
    expect(await leggi("select categorie from public.contatti where id = $1", [scheda?.cliente.contatto_id])).toEqual([{ categorie: ["cliente"] }]);
    // La si trova per nome e per zona, per stato, per fase e per servizio.
    for (const filtri of [{ testo: "prova nuovo" }, { testo: "quartiere inventato" }, { stato: "nuovo" as const }, { stato: "trattativa" as const }, { servizio: "advisory" as const }]) {
      expect((await elencoClienti(socio, { ...TUTTI, ...filtri })).righe.map((c) => c.id), JSON.stringify(filtri)).toEqual([id]);
    }
    expect((await elencoClienti(socio, { ...TUTTI, stato: "chiusi" })).righe).toEqual([]);
    expect((await quadroRenovation(socio)).trattativa).toBe(1);
  });

  it("i doppioni: la stessa email in rubrica, una persona già cliente, il partner che è il cliente", async () => {
    await expect(
      creaCliente(socio, { nuova: { nome: "Altro Nome Finto", nazionalita: null, telefono: null, email: "cliente@esempio.test", linkedin: null } }, campiCliente()),
    ).rejects.toMatchObject({ codice: "doppione", message: expect.stringContaining("Cliente Uno Esempio") });
    await expect(creaCliente(socio, { contattoId: CONTATTI.cliente }, campiCliente())).rejects.toMatchObject({ codice: "doppione" });
    await expect(creaCliente(socio, { contattoId: CONTATTI.agente }, campiCliente({ partnerId: CONTATTI.agente }))).rejects.toMatchObject({ codice: "regola" });
    // Niente è rimasto a metà: l'agente non ha preso la categoria cliente.
    expect(await leggi("select categorie from public.contatti where id = $1", [CONTATTI.agente])).toEqual([{ categorie: ["agente"] }]);
    // Il doppione archiviato non è tra le persone da scegliere: il messaggio dice di rimetterlo in rubrica.
    await pg.query(
      "insert into public.contatti (tipo, nome, categorie, email, archiviato) values ('persona', 'Persona Archiviata Prova', '{}', 'archiviata.prova@esempio.test', true)",
    );
    await expect(
      creaCliente(socio, { nuova: { nome: "Nome Diverso Prova", nazionalita: null, telefono: null, email: "archiviata.prova@esempio.test", linkedin: null } }, campiCliente()),
    ).rejects.toMatchObject({ codice: "doppione", message: expect.stringMatching(/Persona Archiviata Prova.*archiviata: rimettila in rubrica/) });
    expect((await opzioniCliente(socio)).persone.map((p) => p.nome)).not.toContain("Persona Archiviata Prova");
  });

  it("una persona già in rubrica diventa cliente; le opzioni non la propongono più", async () => {
    const prima = await opzioniCliente(socio);
    expect(prima.persone.map((p) => p.id)).toContain(CONTATTI.agente);
    expect(prima.persone.map((p) => p.id)).not.toContain(CONTATTI.cliente);
    expect(prima.partner.map((p) => p.id)).toEqual([CONTATTI.partner]);
    const { id } = await creaCliente(socio, { contattoId: CONTATTI.agente }, campiCliente({ stato: "call_fissata" }));
    expect(await leggi("select categorie from public.contatti where id = $1", [CONTATTI.agente])).toEqual([{ categorie: ["agente", "cliente"] }]);
    expect((await opzioniCliente(socio)).persone.map((p) => p.id)).not.toContain(CONTATTI.agente);
    // Modifica, stato rapido e il partner che non può essere il cliente stesso.
    await modificaCliente(socio, id, campiCliente({ stato: "call_fatta", cosaCerca: "Bilocale finto da ristrutturare", quando: "2000-01-01", prossimoPasso: "Richiamare" }));
    expect((await schedaCliente(socio, id))?.cliente).toMatchObject({ stato: "call_fatta", cosa_cerca: "Bilocale finto da ristrutturare" });
    expect((await quadroRenovation(socio)).passiScaduti).toBe(1);
    await expect(modificaCliente(socio, id, campiCliente({ partnerId: CONTATTI.agente }))).rejects.toMatchObject({ codice: "regola" });
    await cambiaStatoClienteDi(socio, id, "perso");
    expect((await elencoClienti(socio, { ...TUTTI, stato: "chiusi" })).righe.map((c) => c.id)).toEqual([id]);
    // Senza offerte né incarichi si cancella; la persona resta in rubrica.
    await eliminaCliente(socio, id);
    expect(await schedaCliente(socio, id)).toBeNull();
    expect(await leggi("select nome from public.contatti where id = $1", [CONTATTI.agente])).toEqual([{ nome: "Agente Immaginario" }]);
    await expect(eliminaCliente(socio, fissi.clienteUno)).rejects.toMatchObject({ codice: "regola" });
  });

  it("l'elenco si ordina per stato nell'ordine della trattativa e si sfoglia a pagine", async () => {
    const righe = (await elencoClienti(socio, { ...TUTTI, ordina: "stato", verso: "asc" })).righe;
    const posizioni = righe.map((c) => STATI_CLIENTE.indexOf(c.stato));
    expect(posizioni).toEqual([...posizioni].sort((a, b) => a - b));
    const pagina = await elencoClienti(socio, { ...TUTTI, perPagina: 1, pagina: 2 });
    expect(pagina.righe).toHaveLength(1);
    expect(pagina.totale).toBe(righe.length);
  });
});

describe("offerte", () => {
  let cliente = "";
  beforeAll(async () => {
    cliente = await nuovoCliente("Cliente Offerte Prova");
  });

  it("un'offerta dal listino: numero dell'anno, voci e imponibile coerenti col motore", async () => {
    const [ultimo] = await leggi<{ n: number }>(
      "select coalesce(max(split_part(numero, '-', 2)::int), 0)::int as n from public.offerte_renovation where numero like $1",
      [`${anno}-%`],
    );
    const budget = budgetDiProva();
    const { id, numero } = await creaOfferta(socio, offertaNuova(cliente, { budgetLavori: budget, voci: ["call", "advisory", "project_management"] }));
    expect(numero).toBe(numeroOfferta(anno, (ultimo?.n ?? 0) + 1));
    const scheda = await schedaOfferta(socio, id);
    const lorda = feeProjectManagement(budget, r).fee;
    expect(lorda).toBe(feeAMano(budget, r));
    const netta = feeNetta(lorda, { advisory: r.advisoryPreliminare }).feeNetta;
    expect(scheda?.righe.map((x) => [x.servizio, x.importo, x.scalabile])).toEqual([
      ["call", 0, false],
      ["advisory", r.advisoryPreliminare, true],
      ["project_management", netta, false],
    ]);
    // Advisory scalato più fee netta fanno la fee di listino: il cliente paga la fee, non di più.
    expect(scheda?.offerta.imponibile).toBe(lorda);
    expect(scheda?.offerta.stato).toBe("bozza");
    expect(scheda && verificaProjectManagement(scheda.righe, budget, scheda.acquistati, scheda.renovation)?.coerente).toBe(true);
    expect(scheda?.esempio).toContain("listino Renovation");
    // Due offerte create insieme prendono numeri diversi.
    const [a, b] = await Promise.all([
      creaOfferta(socio, offertaNuova(cliente, { voci: ["call"] })),
      creaOfferta(socio, offertaNuova(cliente, { voci: ["call"] })),
    ]);
    expect(a.numero).not.toBe(b.numero);
    await eliminaOfferta(socio, a.id);
    await eliminaOfferta(socio, b.id);
  });

  it("budget cambiato e voci aggiunte: la verifica lo dice e il ricalcolo riporta la fee al listino", async () => {
    const budget = budgetDiProva();
    const { id } = await creaOfferta(socio, offertaNuova(cliente, { budgetLavori: budget, voci: ["project_management"] }));
    const nuovoBudget = budget + 50000;
    await modificaOfferta(socio, id, { data: oggi, validaFino: null, budgetLavori: nuovoBudget, note: "Nota per il cliente, finta." });
    let scheda = await schedaOfferta(socio, id);
    expect(scheda && verificaProjectManagement(scheda.righe, nuovoBudget, scheda.acquistati, scheda.renovation)?.coerente).toBe(false);
    await ricalcolaProjectManagement(socio, id);
    await aggiungiVoce(socio, id, { tipo: "listino", voce: "pacchetto", prezzoVendita: null });
    await ricalcolaProjectManagement(socio, id);
    scheda = await schedaOfferta(socio, id);
    const lorda = feeProjectManagement(nuovoBudget, r).fee;
    const netta = feeNetta(lorda, { pacchetto: r.pacchettoPreventiviComputo }).feeNetta;
    expect(scheda?.righe.map((x) => [x.servizio, x.importo])).toEqual([
      ["project_management", netta],
      ["pacchetto_preventivi", r.pacchettoPreventiviComputo],
    ]);
    expect(scheda?.offerta.imponibile).toBe(lorda);
    // Una voce libera si aggiunge e si toglie; l'imponibile la segue.
    await aggiungiVoce(socio, id, { tipo: "libera", servizio: "altro", descrizione: "Sopralluogo aggiuntivo di prova", importo: 200, scalabile: false });
    scheda = await schedaOfferta(socio, id);
    expect(scheda?.offerta.imponibile).toBe(lorda + 200);
    const libera = scheda?.righe.find((x) => x.servizio === "altro");
    await togliVoce(socio, libera?.id ?? "");
    expect((await schedaOfferta(socio, id))?.offerta.imponibile).toBe(lorda);
    // Il numero è dell'anno della data: un altro anno vuole un'offerta nuova.
    await expect(modificaOfferta(socio, id, { data: `${anno + 1}-01-15`, validaFino: null, budgetLavori: nuovoBudget, note: null })).rejects.toMatchObject({
      codice: "regola",
    });
    await eliminaOfferta(socio, id);
    expect(await schedaOfferta(socio, id)).toBeNull();
  });

  it("le regole: project management senza budget no, inviata senza voci no, cambi solo in bozza", async () => {
    await expect(creaOfferta(socio, offertaNuova(cliente, { voci: ["project_management"] }))).rejects.toMatchObject({ codice: "regola" });
    await expect(creaOfferta(socio, offertaNuova(cliente, { voci: ["programma_investitori"] }))).rejects.toMatchObject({ codice: "regola" });
    const vuota = await creaOfferta(socio, offertaNuova(cliente));
    await expect(cambiaStatoOffertaDi(socio, vuota.id, "inviata")).rejects.toMatchObject({ codice: "regola" });
    await expect(cambiaStatoOffertaDi(socio, vuota.id, "accettata")).rejects.toMatchObject({ codice: "regola" });
    await aggiungiVoce(socio, vuota.id, { tipo: "listino", voce: "advisory", prezzoVendita: null });
    await expect(aggiungiVoce(socio, vuota.id, { tipo: "listino", voce: "project_management", prezzoVendita: null })).rejects.toMatchObject({ codice: "regola" });
    const { cliente: statoCliente } = await cambiaStatoOffertaDi(socio, vuota.id, "inviata");
    expect(statoCliente).toBe("offerta_inviata");
    expect((await schedaCliente(socio, cliente))?.cliente.stato).toBe("offerta_inviata");
    await expect(modificaOfferta(socio, vuota.id, { data: oggi, validaFino: null, budgetLavori: null, note: null })).rejects.toMatchObject({ codice: "regola" });
    await expect(aggiungiVoce(socio, vuota.id, { tipo: "listino", voce: "call", prezzoVendita: null })).rejects.toMatchObject({ codice: "regola" });
    await expect(eliminaOfferta(socio, vuota.id)).rejects.toMatchObject({ codice: "regola" });
    // Rifiutata e di nuovo inviata (una trattativa che riprende), poi di nuovo in bozza e cancellata.
    await cambiaStatoOffertaDi(socio, vuota.id, "rifiutata");
    await cambiaStatoOffertaDi(socio, vuota.id, "inviata");
    await cambiaStatoOffertaDi(socio, vuota.id, "bozza");
    await eliminaOfferta(socio, vuota.id);
  });

  it("una sola voce di project management, né dal listino né scritta a mano; il programma investitori va da solo", async () => {
    const { id } = await creaOfferta(socio, offertaNuova(cliente, { budgetLavori: budgetDiProva(), voci: ["project_management"] }));
    await expect(aggiungiVoce(socio, id, { tipo: "listino", voce: "project_management", prezzoVendita: null })).rejects.toMatchObject({ codice: "regola" });
    await expect(
      aggiungiVoce(socio, id, { tipo: "libera", servizio: "project_management", descrizione: "Seconda fee di prova", importo: 1000, scalabile: false }),
    ).rejects.toMatchObject({ codice: "regola" });
    await expect(aggiungiVoce(socio, id, { tipo: "listino", voce: "programma_investitori", prezzoVendita: 300000 })).rejects.toMatchObject({ codice: "regola" });
    expect((await schedaOfferta(socio, id))?.righe.map((x) => x.servizio)).toEqual(["project_management"]);
    // Un'offerta scritta prima della regola, con due voci di project management, non parte.
    await pg.query(
      `insert into public.offerte_righe (offerta_id, servizio, descrizione, importo, scalabile, posizione)
       values ($1, 'project_management', 'Seconda fee di prova', 1000, false, 9)`,
      [id],
    );
    await expect(cambiaStatoOffertaDi(socio, id, "inviata")).rejects.toMatchObject({ codice: "regola" });
    await eliminaOfferta(socio, id);
    // Il programma investitori si paga alla vendita: con altre voci a pagamento no, con la call sì.
    await expect(creaOfferta(socio, offertaNuova(cliente, { prezzoVendita: 300000, voci: ["advisory", "programma_investitori"] }))).rejects.toMatchObject({
      codice: "regola",
    });
    const programma = await creaOfferta(socio, offertaNuova(cliente, { prezzoVendita: 300000, voci: ["call", "programma_investitori"] }));
    await expect(
      aggiungiVoce(socio, programma.id, { tipo: "libera", servizio: "altro", descrizione: "Voce di prova", importo: 200, scalabile: false }),
    ).rejects.toMatchObject({ codice: "regola" });
    await eliminaOfferta(socio, programma.id);
  });

  it("advisory comprato prima si scala dalla fee dell'offerta di project management dopo", async () => {
    const chi = await nuovoCliente("Cliente Scalato Prova");
    const advisory = await creaOfferta(socio, offertaNuova(chi, { voci: ["advisory"] }));
    await cambiaStatoOffertaDi(socio, advisory.id, "inviata");
    await cambiaStatoOffertaDi(socio, advisory.id, "accettata");
    const budget = budgetDiProva();
    const pm = await creaOfferta(socio, offertaNuova(chi, { budgetLavori: budget, voci: ["project_management"] }));
    const scheda = await schedaOfferta(socio, pm.id);
    expect(scheda?.acquistati).toEqual({ advisory: r.advisoryPreliminare, pacchetto: 0 });
    const netta = feeNetta(feeProjectManagement(budget, r).fee, { advisory: r.advisoryPreliminare }).feeNetta;
    expect(scheda?.righe.map((x) => x.importo)).toEqual([netta]);
    expect(scheda && verificaProjectManagement(scheda.righe, budget, scheda.acquistati, scheda.renovation)?.coerente).toBe(true);
    // Per l'offerta di advisory stessa non c'è niente di già acquistato.
    expect((await schedaOfferta(socio, advisory.id))?.acquistati).toEqual(NESSUN_ACQUISTO);
  });
});

describe("incarichi e tranche", () => {
  let cliente = "";
  let offerta = "";
  let incarico = "";
  const budget = () => budgetDiProva();

  beforeAll(async () => {
    cliente = await nuovoCliente("Cliente Incarico Prova", { partnerId: CONTATTI.partner, primoContatto: oggi });
    const o = await creaOfferta(socio, offertaNuova(cliente, { budgetLavori: budget(), voci: ["advisory", "project_management"] }));
    offerta = o.id;
  });

  it("l'incarico nasce solo da un'offerta accettata, una volta sola, in bozza e con le tranche del listino", async () => {
    await expect(creaIncaricoDaOfferta(socio, offerta)).rejects.toMatchObject({ codice: "regola" });
    await cambiaStatoOffertaDi(socio, offerta, "inviata");
    await expect(creaIncaricoDaOfferta(socio, offerta)).rejects.toMatchObject({ codice: "regola" });
    await cambiaStatoOffertaDi(socio, offerta, "accettata");
    ({ id: incarico } = await creaIncaricoDaOfferta(socio, offerta));
    await expect(creaIncaricoDaOfferta(socio, offerta)).rejects.toMatchObject({ codice: "regola" });
    // Con l'incarico, l'offerta accettata non torna indietro.
    await expect(cambiaStatoOffertaDi(socio, offerta, "inviata")).rejects.toMatchObject({ codice: "regola" });

    const scheda = await schedaIncarico(socio, incarico);
    const lorda = feeProjectManagement(budget(), r).fee;
    // L'advisory sta nella stessa offerta: non è «già pagato» (scomputo zero), lo fatturano le
    // tranche. Fee concordata = imponibile dell'offerta = advisory + fee netta = fee di listino.
    const imponibile = (await schedaOfferta(socio, offerta))?.offerta.imponibile;
    expect(imponibile).toBe(lorda);
    expect(scheda?.incarico).toMatchObject({
      stato: "bozza",
      servizio: "project_management",
      budget_lavori: budget(),
      fee_calcolata: lorda,
      scomputo: 0,
      fee_concordata: imponibile,
      // Il cliente nuovo non ha cantieri: nessun collegamento automatico.
      cantiere_id: null,
      partner_nome: "Partner Fittizio",
    });
    expect(scheda?.fuoriListino).toBe(0);
    expect(scheda?.tranche.map((t) => t.importo)).toEqual(tranche(lorda, r.tranche).importi);
    expect(scheda?.tranche.map((t) => t.percentuale)).toEqual(r.tranche);
    expect(scheda?.tranche.every((t) => t.stato === "da_fatturare")).toBe(true);
  });

  it("la firma vuole la data; da firmato il cliente passa a «Incarico firmato»", async () => {
    await expect(cambiaStatoIncaricoDi(socio, incarico, "attivo")).rejects.toMatchObject({ codice: "regola" });
    // In bozza le tranche non si fatturano.
    const [prima] = (await schedaIncarico(socio, incarico))?.tranche ?? [];
    await expect(cambiaStatoTrancheDi(socio, prima?.id ?? "", "fatturata")).rejects.toMatchObject({ codice: "regola" });
    const { cliente: stato } = await cambiaStatoIncaricoDi(socio, incarico, "attivo", oggi);
    expect(stato).toBe("incarico_firmato");
    expect((await schedaIncarico(socio, incarico))?.incarico).toMatchObject({ stato: "attivo", data_firma: oggi });
    await expect(eliminaIncarico(socio, incarico)).rejects.toMatchObject({ codice: "regola" });
    await expect(cambiaStatoIncaricoDi(socio, incarico, "bozza")).rejects.toMatchObject({ codice: "regola" });
  });

  it("modifica: cantiere e contratto devono essere del cliente; la fee di listino la ricalcola il server", async () => {
    const scheda = await schedaIncarico(socio, incarico);
    const contatto = scheda?.incarico.contatto_id ?? "";
    const campi = (parziali: Partial<CampiIncarico>): CampiIncarico => ({
      dataFirma: oggi,
      budgetLavori: budget(),
      prezzoVendita: null,
      scomputo: 0,
      feeConcordata: scheda?.incarico.fee_concordata ?? null,
      cantiereId: null,
      contrattoId: null,
      note: null,
      ...parziali,
    });
    await expect(modificaIncarico(socio, incarico, campi({ cantiereId: CANTIERI.b }))).rejects.toMatchObject({ codice: "regola" });
    // Firmato, la data della firma non si toglie.
    await expect(modificaIncarico(socio, incarico, campi({ dataFirma: null }))).rejects.toMatchObject({ codice: "regola" });
    // Il contratto lo scrive il proprietario del database: come() annulla quello che scrive.
    const inserito = await pg.query<{ id: string }>(
      `insert into public.documenti (titolo, tipo, percorso, nome_file, mime, dimensione, impronta, contatto_id)
       values ('Contratto di prova', 'contratto', 'contatti/prova/contratto.pdf', 'contratto.pdf', 'application/pdf', 100, repeat('c', 64), $1)
       returning id`,
      [contatto],
    );
    const contratto = inserito.rows[0]?.id ?? "";
    const altro = (await pg.query<{ id: string }>("select id from public.documenti where tipo = 'planimetria' limit 1")).rows[0]?.id ?? "";
    await expect(modificaIncarico(socio, incarico, campi({ contrattoId: altro }))).rejects.toMatchObject({ codice: "regola" });
    const piuAlto = budget() + 100000;
    const esito = await modificaIncarico(socio, incarico, campi({ contrattoId: contratto, budgetLavori: piuAlto, note: "Nota per il cliente, finta." }));
    expect(esito).toEqual({ feeCalcolata: feeProjectManagement(piuAlto, r).fee, avviso: null });
    const dopo = await schedaIncarico(socio, incarico);
    expect(dopo?.incarico).toMatchObject({ contratto_id: contratto, contratto_titolo: "Contratto di prova", budget_lavori: piuAlto, fee_calcolata: esito.feeCalcolata });
    expect(dopo?.documenti.map((d) => d.id)).toContain(contratto);
  });

  it("tranche: fatturata, incassata, indietro solo di un passo; ricalcolo e cancellazione solo da fatturare", async () => {
    const [t1, t2] = (await schedaIncarico(socio, incarico))?.tranche ?? [];
    await cambiaStatoTrancheDi(socio, t1?.id ?? "", "fatturata");
    await cambiaStatoTrancheDi(socio, t1?.id ?? "", "incassata");
    await expect(cambiaStatoTrancheDi(socio, t1?.id ?? "", "da_fatturare")).rejects.toMatchObject({ codice: "regola" });
    // L'importo di una tranche incassata non cambia; descrizione e scadenza sì.
    await expect(salvaTranche(socio, incarico, t1?.id ?? "", { descrizione: "Alla firma", importo: (t1?.importo ?? 0) + 1, scadenza: null })).rejects.toMatchObject({
      codice: "regola",
    });
    await salvaTranche(socio, incarico, t1?.id ?? "", { descrizione: "Alla firma del contratto", importo: t1?.importo ?? 0, scadenza: oggi });
    await expect(ricalcolaTranche(socio, incarico)).rejects.toMatchObject({ codice: "regola" });
    await expect(eliminaTranche(socio, t1?.id ?? "")).rejects.toMatchObject({ codice: "regola" });
    // Una tranche in più, scritta a mano: prende il numero dopo l'ultima e la sua frazione della fee.
    const fee = (await schedaIncarico(socio, incarico))?.incarico.fee_concordata ?? 0;
    const { numero } = await salvaTranche(socio, incarico, null, { descrizione: "Extra di prova", importo: 100, scadenza: null });
    expect(numero).toBe(r.tranche.length + 1);
    const extra = ((await schedaIncarico(socio, incarico))?.tranche ?? []).find((t) => t.numero === numero);
    expect(extra?.percentuale).toBeCloseTo(100 / fee, 5);
    await eliminaTranche(socio, extra?.id ?? "");
    // Riportata la prima da fatturare (incassata → fatturata → da fatturare), il ricalcolo rifà tutto
    // dal listino e la scadenza scritta resta sulla tranche con lo stesso numero.
    await cambiaStatoTrancheDi(socio, t1?.id ?? "", "fatturata");
    await cambiaStatoTrancheDi(socio, t1?.id ?? "", "da_fatturare");
    await salvaTranche(socio, incarico, t2?.id ?? "", { descrizione: "A metà lavori", importo: 1, scadenza: "2000-06-30" });
    await ricalcolaTranche(socio, incarico);
    const rifatte = (await schedaIncarico(socio, incarico))?.tranche ?? [];
    expect(rifatte.map((t) => t.importo)).toEqual(tranche(fee, r.tranche).importi);
    expect(rifatte.map((t) => t.scadenza)).toEqual(r.tranche.map((_, i) => (i === 0 ? oggi : i === 1 ? "2000-06-30" : null)));
  });

  it("il compenso del partner tranche per tranche è quello del motore, sui mesi dalla segnalazione", async () => {
    const scheda = await schedaIncarico(socio, incarico);
    if (!scheda) throw new Error("incarico mancante");
    const conti = compensiPartner(scheda.tranche, scheda.incarico.primo_contatto, scheda.renovation);
    for (const t of scheda.tranche) {
      const riga = conti.righe.find((x) => x.numero === t.numero);
      if (!t.scadenza) {
        expect(riga?.compenso).toBeNull();
        continue;
      }
      const atteso = compensoPartner({ feeNostra: t.importo, dataSegnalazione: scheda.incarico.primo_contatto, dataFee: t.scadenza }, r);
      expect(riga).toEqual({ numero: t.numero, compenso: atteso.compenso, rientra: atteso.rientra });
    }
    // La prima scade oggi, entro i mesi: il compenso c'è. La seconda è scaduta prima della segnalazione.
    expect(conti.righe[0]?.rientra).toBe(true);
    expect(conti.righe[0]?.compenso).toBeGreaterThan(0);
  });

  it("annullato non si fattura né si modifica; firmato non torna in bozza, si riapre", async () => {
    await cambiaStatoIncaricoDi(socio, incarico, "annullato");
    const [t] = (await schedaIncarico(socio, incarico))?.tranche ?? [];
    await expect(cambiaStatoTrancheDi(socio, t?.id ?? "", "fatturata")).rejects.toMatchObject({ codice: "regola" });
    await expect(modificaIncarico(socio, incarico, {
      dataFirma: oggi, budgetLavori: null, prezzoVendita: null, scomputo: 0, feeConcordata: null, cantiereId: null, contrattoId: null, note: null,
    })).rejects.toMatchObject({ codice: "regola" });
    await expect(cambiaStatoIncaricoDi(socio, incarico, "bozza")).rejects.toMatchObject({ codice: "regola" });
    await expect(eliminaIncarico(socio, incarico)).rejects.toMatchObject({ codice: "regola" });
    await cambiaStatoIncaricoDi(socio, incarico, "attivo");
    expect((await schedaIncarico(socio, incarico))?.incarico).toMatchObject({ stato: "attivo", data_firma: oggi });
  });

  it("firmato, con una tranche fatturata, poi annullato: non torna in bozza, non si cancella, non si rifà dall'offerta", async () => {
    const chi = await nuovoCliente("Cliente Annullato Prova");
    const o = await creaOfferta(socio, offertaNuova(chi, { voci: ["advisory"] }));
    await cambiaStatoOffertaDi(socio, o.id, "inviata");
    await cambiaStatoOffertaDi(socio, o.id, "accettata");
    const { id } = await creaIncaricoDaOfferta(socio, o.id);
    await cambiaStatoIncaricoDi(socio, id, "attivo", oggi);
    const [t] = (await schedaIncarico(socio, id))?.tranche ?? [];
    await cambiaStatoTrancheDi(socio, t?.id ?? "", "fatturata");
    await cambiaStatoIncaricoDi(socio, id, "annullato");
    await expect(cambiaStatoIncaricoDi(socio, id, "bozza")).rejects.toMatchObject({ codice: "regola" });
    await expect(eliminaIncarico(socio, id)).rejects.toMatchObject({ codice: "regola" });
    await expect(creaIncaricoDaOfferta(socio, o.id)).rejects.toMatchObject({ codice: "regola" });
    // Riaperto, ha la sua firma e la tranche fatturata com'erano.
    await cambiaStatoIncaricoDi(socio, id, "attivo");
    const dopo = await schedaIncarico(socio, id);
    expect(dopo?.incarico).toMatchObject({ stato: "attivo", data_firma: oggi });
    expect(dopo?.tranche.map((x) => x.stato)).toEqual(["fatturata"]);
  });

  it("una bozza annullata perde la data scritta in anticipo, torna in bozza e si cancella; l'offerta torna senza incarico", async () => {
    const chi = await nuovoCliente("Cliente Bozza Prova");
    const o = await creaOfferta(socio, offertaNuova(chi, { voci: ["advisory"] }));
    await cambiaStatoOffertaDi(socio, o.id, "inviata");
    await cambiaStatoOffertaDi(socio, o.id, "accettata");
    const { id } = await creaIncaricoDaOfferta(socio, o.id);
    await modificaIncarico(socio, id, {
      dataFirma: oggi, budgetLavori: null, prezzoVendita: null, scomputo: 0, feeConcordata: r.advisoryPreliminare, cantiereId: null, contrattoId: null, note: null,
    });
    await cambiaStatoIncaricoDi(socio, id, "annullato");
    expect((await schedaIncarico(socio, id))?.incarico).toMatchObject({ stato: "annullato", data_firma: null });
    // Mai firmato: non si riapre come attivo (salterebbe la firma), torna in bozza.
    await expect(cambiaStatoIncaricoDi(socio, id, "attivo")).rejects.toMatchObject({ codice: "regola" });
    await cambiaStatoIncaricoDi(socio, id, "bozza");
    await eliminaIncarico(socio, id);
    expect(await schedaIncarico(socio, id)).toBeNull();
    expect((await schedaOfferta(socio, o.id))?.incarico).toBeNull();
    // Ora l'offerta accettata può tornare inviata.
    await cambiaStatoOffertaDi(socio, o.id, "inviata");
  });

  it("una bozza con qualcosa di già fatturato non si cancella (dati scritti prima della regola)", async () => {
    const chi = await nuovoCliente("Cliente Fatturato Prova");
    const o = await creaOfferta(socio, offertaNuova(chi, { voci: ["advisory"] }));
    await cambiaStatoOffertaDi(socio, o.id, "inviata");
    await cambiaStatoOffertaDi(socio, o.id, "accettata");
    const { id } = await creaIncaricoDaOfferta(socio, o.id);
    // Lo scrive il proprietario del database: con i comandi una bozza non ha tranche fatturate.
    await pg.query("update public.incarichi_tranche set stato = 'fatturata' where incarico_id = $1", [id]);
    await expect(eliminaIncarico(socio, id)).rejects.toMatchObject({ codice: "regola" });
    expect((await schedaIncarico(socio, id))?.tranche).toHaveLength(1);
  });

  it("advisory e pacchetto nella stessa offerta: l'incarico li fattura tutti e due", async () => {
    const chi = await nuovoCliente("Cliente Pacchetto Prova");
    const o = await creaOfferta(socio, offertaNuova(chi, { voci: ["advisory", "pacchetto"] }));
    await cambiaStatoOffertaDi(socio, o.id, "inviata");
    await cambiaStatoOffertaDi(socio, o.id, "accettata");
    const { id } = await creaIncaricoDaOfferta(socio, o.id);
    const imponibile = (await schedaOfferta(socio, o.id))?.offerta.imponibile;
    expect(imponibile).toBe(centesimi(r.advisoryPreliminare + r.pacchettoPreventiviComputo));
    const scheda = await schedaIncarico(socio, id);
    expect(scheda?.incarico).toMatchObject({ servizio: "pacchetto_preventivi", fee_calcolata: imponibile, scomputo: 0, fee_concordata: imponibile });
    expect(scheda?.tranche.map((t) => [t.importo, t.percentuale])).toEqual([[imponibile, 1]]);
    expect(scheda?.fuoriListino).toBe(0);
    // Il project management offerto dopo scala advisory e pacchetto: questo incarico li fattura.
    const pm = await creaOfferta(socio, offertaNuova(chi, { budgetLavori: budget(), voci: ["project_management"] }));
    expect((await schedaOfferta(socio, pm.id))?.acquistati).toEqual({ advisory: r.advisoryPreliminare, pacchetto: r.pacchettoPreventiviComputo });
  });

  it("project management e una voce scritta a mano: fee concordata e tranche sono tutta l'offerta", async () => {
    const chi = await nuovoCliente("Cliente Voce Libera Prova");
    const o = await creaOfferta(socio, offertaNuova(chi, { budgetLavori: budget(), voci: ["project_management"] }));
    await aggiungiVoce(socio, o.id, { tipo: "libera", servizio: "altro", descrizione: "Sopralluogo aggiuntivo di prova", importo: 200, scalabile: false });
    await cambiaStatoOffertaDi(socio, o.id, "inviata");
    await cambiaStatoOffertaDi(socio, o.id, "accettata");
    const { id } = await creaIncaricoDaOfferta(socio, o.id);
    const scheda = await schedaIncarico(socio, id);
    if (!scheda) throw new Error("incarico mancante");
    const lorda = feeProjectManagement(budget(), r).fee;
    const tutto = centesimi(lorda + 200);
    expect(scheda.incarico).toMatchObject({ fee_calcolata: lorda, scomputo: 0, fee_concordata: tutto });
    expect(scheda.fuoriListino).toBe(200);
    expect(scheda.tranche.map((t) => t.importo)).toEqual(tranche(tutto, r.tranche).importi);
    // Listino meno scalati, più la voce scritta a mano, fa la fee concordata: nessuno scostamento.
    const { fee_calcolata, scomputo, fee_concordata } = scheda.incarico;
    expect(scostamentoFee({ feeCalcolata: fee_calcolata, scomputo, feeConcordata: fee_concordata, fuoriListino: scheda.fuoriListino })).toBeNull();
  });

  it("un incarico per un cliente con un solo cantiere aperto nasce già collegato al cantiere", async () => {
    const o = await creaOfferta(socio, offertaNuova(fissi.clienteDue, { voci: ["advisory"] }));
    await cambiaStatoOffertaDi(socio, o.id, "inviata");
    await cambiaStatoOffertaDi(socio, o.id, "accettata");
    const { id } = await creaIncaricoDaOfferta(socio, o.id);
    const scheda = await schedaIncarico(socio, id);
    expect(scheda?.incarico).toMatchObject({ servizio: "advisory", cantiere_id: CANTIERI.b, fee_concordata: r.advisoryPreliminare });
    expect(scheda?.tranche.map((t) => [t.importo, t.percentuale])).toEqual([[r.advisoryPreliminare, 1]]);
    // Il tecnico del cantiere B non vede l'incarico, nemmeno conoscendone l'id.
    expect(await schedaIncarico(utenteDiProva("tecnico_b"), id)).toBeNull();
    expect((await come(pg, "tecnico_b", "select id from public.incarichi where id = $1", [id])).righe).toEqual([]);
  });
});

describe("listino e calcolatore", () => {
  it("il listino in vigore è quello dei parametri di prova, ancora di esempio e senza problemi", async () => {
    const listino = await listinoInVigore(admin);
    expect(listino.esempio).toBe(true);
    expect(listino.problemi).toEqual([]);
    expect(listino.renovation.projectManagement.scaglioni.length).toBeGreaterThan(0);
  });

  it("scaglioni, minimo, scalato e tranche del calcolatore sono quelli del motore sui parametri di prova", async () => {
    const soglia = r.projectManagement.scaglioni[0]?.fino ?? 100000;
    for (const budget of [0, 10000, soglia, soglia + 1, budgetDiProva(), 1_000_000]) {
      const calcolo = calcolaFee(budget, { advisory: true, pacchetto: true }, r);
      expect(calcolo.fee.fee, `budget ${budget}`).toBe(feeAMano(budget, r));
      expect(calcolo.fee.minimoApplicato, `budget ${budget}`).toBe(calcolo.fee.feeScaglioni < r.projectManagement.minimo);
      const netta = feeNetta(calcolo.fee.fee, { advisory: r.advisoryPreliminare, pacchetto: r.pacchettoPreventiviComputo });
      expect(calcolo.netta?.feeNetta, `budget ${budget}`).toBe(netta.feeNetta);
      expect(calcolo.rate.map((x) => x.importo), `budget ${budget}`).toEqual(tranche(netta.feeNetta, r.tranche).importi);
      // Le tranche sommano alla fee netta, al centesimo.
      expect(Math.round(calcolo.rate.reduce((s, x) => s + x.importo, 0) * 100)).toBe(Math.round(netta.feeNetta * 100));
    }
    // Sotto la soglia del minimo vale il minimo.
    expect(calcolaFee(10000, { advisory: false, pacchetto: false }, r).fee.fee).toBe(r.projectManagement.minimo);
  });
});
