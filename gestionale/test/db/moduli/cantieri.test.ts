// Prove dei Cantieri (src/server/moduli/cantieri.ts) sul database di prova: che cosa leggono e
// scrivono i ruoli (un tecnico solo i cantieri a cui è assegnato, un'impresa solo i suoi
// preventivi, SAL e pagamenti; investitori, soci senza seconda verifica ed estranei niente), il
// percorso dei SAL (l'impresa presenta, il direttore dei lavori approva o rimanda, mai il
// contrario), diario, cronoprogramma, pagamenti, e margine e scostamenti su un cantiere di prova
// tutto suo. Le prove che scrivono usano dati loro (cantieri nuovi, SAL con numeri propri):
// l'ordine delle prove non conta.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { PGlite } from "@electric-sql/pglite";
import {
  PAGATORI,
  RUOLI_CANTIERE,
  STATI_ATTIVITA,
  STATI_CANTIERE,
  STATI_PAGAMENTO,
  STATI_PREVENTIVO,
  STATI_SAL,
  STATI_VARIANTE,
} from "@/app/(interno)/cantieri/_lib/nomi";
import { confrontoCantiere, margineCantiere } from "@/app/(interno)/cantieri/_lib/quadro";
import {
  aggiornaAvanzamento,
  annullaPagamento,
  approvaSal,
  assegnaAlCantiere,
  assegnazioniCantiere,
  attivitaDi,
  baseSal,
  cambiaStatoPreventivo,
  computoDi,
  contattiCantiere,
  creaCantiere,
  cronoprogrammaCliente,
  decidiVariante,
  diarioDi,
  elencoCantieri,
  lavorazioniCantiere,
  eliminaPreventivo,
  eliminaSal,
  eliminaVariante,
  eliminaVoceDiario,
  eNumeroSalDoppio,
  fotoDiario,
  leggiAttivita,
  leggiCantiere,
  leggiPagamento,
  leggiPreventivo,
  leggiSal,
  leggiVariante,
  leggiVoceDiario,
  modificaCantiere,
  pagamentiDi,
  personeCantiere,
  presentaSalImpresa,
  preventiviDi,
  quadroCantieri,
  riapriSal,
  riepilogoCantiere,
  riportaSalApprovato,
  salDi,
  salvaAttivita,
  salvaPagamento,
  salvaPreventivo,
  salvaSalInterno,
  salvaVariante,
  salvaVoceComputo,
  salvaVoceDiario,
  salvaVociPreventivo,
  segnaPagamentoFatto,
  segnaSalPagato,
  togliDalCantiere,
  variantiDi,
  vociPreventivi,
  voceDiarioDelCantiere,
  type DatiAttivitaDb,
  type FiltriCantieri,
} from "@/server/moduli/cantieri";
import { operazioniArea } from "@/server/moduli/area";
import { BENI, CANTIERI, CONTATTI, OPERAZIONI, SAL, UTENTI, come, comeEConferma } from "../aiuto";
import { chiudiModuli, preparaModuli, utenteDiProva, valoriAmmessi } from "./aiuto-moduli";

const VOCE_DEMOLIZIONI_A = "93000000-0000-4000-8000-000000000001";
const PREVENTIVO_A_IMPRESA = "94000000-0000-4000-8000-000000000001";
const PREVENTIVO_A_IMPRESA2 = "94000000-0000-4000-8000-000000000002";

const FILTRI: FiltriCantieri = { ordina: "codice", verso: "asc", pagina: 1, perPagina: 100 };

let pg: PGlite;
let oggi = "";

const socio = () => utenteDiProva("socio");
const admin = () => utenteDiProva("admin");

/** Un giorno di calendario a partire da oggi (AAAA-MM-GG). */
function traGiorni(giorni: number): string {
  const data = new Date(`${oggi}T12:00:00Z`);
  data.setUTCDate(data.getUTCDate() + giorni);
  return data.toISOString().slice(0, 10);
}

/** Un cantiere nuovo del cliente 2, sul suo immobile (codice con /2, /3…): dati tutti suoi. */
async function nuovoCantiere(budget = 50000): Promise<string> {
  return creaCantiere(socio(), { beneId: BENI.clienteB, clienteId: CONTATTI.cliente2 }, {
    stato: "in_corso",
    budgetLavori: budget,
    inizioPrevisto: traGiorni(-10),
    finePrevista: traGiorni(10),
  });
}

async function nomeContatto(id: string): Promise<string | undefined> {
  const { righe } = await come<{ nome: string }>(pg, "admin", "select nome from public.contatti where id = $1", [id]);
  return righe[0]?.nome;
}

const ATTIVITA_FINTA: DatiAttivitaDb = { titolo: "Attività finta", completamento: 0, stato: "da_fare", visibileCliente: false };

beforeAll(async () => {
  ({ pg } = await preparaModuli());
  const { righe } = await come<{ oggi: string }>(pg, "admin", "select current_date::text as oggi");
  oggi = righe[0]?.oggi ?? "";
});
afterAll(async () => chiudiModuli());

describe("i valori del codice sono quelli del database", () => {
  it.each([
    ["cantieri", "stato", STATI_CANTIERE],
    ["cantieri_assegnazioni", "ruolo", RUOLI_CANTIERE],
    ["preventivi", "stato", STATI_PREVENTIVO],
    ["sal", "stato", STATI_SAL],
    ["varianti", "stato", STATI_VARIANTE],
    ["pagamenti", "stato", STATI_PAGAMENTO],
    ["pagamenti", "pagatore", PAGATORI],
    ["attivita", "stato", STATI_ATTIVITA],
  ] as const)("%s.%s", async (tabella, colonna, valori) => {
    expect(await valoriAmmessi(pg, tabella, colonna)).toEqual([...valori].sort());
  });
});

describe("chi vede quali cantieri", () => {
  it("amministratore e soci li vedono tutti; senza la seconda verifica niente", async () => {
    for (const chi of [admin(), socio()]) {
      const { righe, totale } = await elencoCantieri(chi, FILTRI);
      expect(righe.map((r) => r.id)).toEqual(expect.arrayContaining([CANTIERI.a, CANTIERI.b, CANTIERI.c]));
      expect(totale).toBeGreaterThanOrEqual(3);
    }
    // Socio e amministratore senza la seconda verifica: niente.
    for (const chi of ["socio", "admin"] as const) {
      const senzaVerifica = utenteDiProva(chi, { aal: "aal1" });
      expect(await elencoCantieri(senzaVerifica, FILTRI), chi).toEqual({ righe: [], totale: 0 });
      expect(await leggiCantiere(senzaVerifica, CANTIERI.a), chi).toBeNull();
      expect(await computoDi(senzaVerifica, CANTIERI.a), chi).toEqual([]);
      expect(await salDi(senzaVerifica, CANTIERI.a), chi).toEqual([]);
      expect(await pagamentiDi(senzaVerifica, CANTIERI.a), chi).toEqual([]);
      expect(await contattiCantiere(senzaVerifica, CANTIERI.a), chi).toEqual([]);
      expect(await quadroCantieri(senzaVerifica), chi).toEqual({
        in_corso: 0,
        in_ritardo: 0,
        sal_da_approvare: 0,
        pagamenti_30: 0,
        pagamenti_30_numero: 0,
        pagamenti_scaduti: 0,
        pagamenti_scaduti_numero: 0,
      });
      await expect(modificaCantiere(senzaVerifica, CANTIERI.a, undefined, { stato: "chiuso" }), chi).rejects.toMatchObject({ codice: "non_trovato" });
    }
  });

  it("l'impresa legge il suo cantiere ma non il budget dei lavori del committente", async () => {
    const impresa = utenteDiProva("impresa");
    const suo = await leggiCantiere(impresa, CANTIERI.a);
    expect(suo).toMatchObject({ id: CANTIERI.a, miei_ruoli: ["impresa"], budget_lavori: null });
    // Il bene e il committente li legge ancora (codice dell'immobile e nome del cliente).
    expect(suo?.bene_codice).not.toBeNull();
    expect(suo?.cliente_nome).toBe(await nomeContatto(CONTATTI.cliente));
    const elenco = await elencoCantieri(impresa, FILTRI);
    expect(elenco.righe.map((r) => [r.id, r.budget_lavori])).toEqual([[CANTIERI.a, null]]);
    expect(elenco.totale).toBe(1);
    // Nemmeno dalla tabella, con il suo token: la riga non c'è, e senza errori che lo tradiscano.
    const diretta = await come(pg, "impresa", "select budget_lavori from public.cantieri");
    expect(diretta.errore).toBeNull();
    expect(diretta.righe).toEqual([]);
    // Dalla funzione arrivano i suoi cantieri, senza la colonna del budget.
    const funzione = await come<Record<string, unknown>>(pg, "impresa", "select * from public.cantieri_impresa()");
    expect(funzione.righe.map((r) => r.id)).toEqual([CANTIERI.a]);
    expect(Object.keys(funzione.righe[0] ?? {})).not.toContain("budget_lavori");
    // Chi lavora dalla parte del committente il budget lo legge; la funzione a loro non dà niente.
    for (const chi of ["tecnico", "direttore", "cliente"] as const) {
      expect((await leggiCantiere(utenteDiProva(chi), CANTIERI.a))?.budget_lavori, chi).toBe(120000);
      expect((await come(pg, chi, "select * from public.cantieri_impresa()")).righe, chi).toEqual([]);
    }
    expect((await leggiCantiere(socio(), CANTIERI.a))?.budget_lavori).toBe(120000);
  });

  it("un collaboratore vede solo i cantieri a cui è assegnato, con i suoi ruoli e il nome del committente", async () => {
    const delTecnico = await elencoCantieri(utenteDiProva("tecnico"), FILTRI);
    expect(delTecnico.righe.map((r) => [r.id, r.miei_ruoli])).toEqual([[CANTIERI.a, ["tecnico"]]]);
    expect(delTecnico.totale).toBe(1);
    // Il nome del cliente arriva dalla funzione contatti_cantiere: la rubrica non la legge.
    expect(delTecnico.righe[0]?.cliente_nome).toBe(await nomeContatto(CONTATTI.cliente));

    const delDirettore = (await elencoCantieri(utenteDiProva("direttore"), FILTRI)).righe;
    expect(delDirettore.find((r) => r.id === CANTIERI.a)?.miei_ruoli).toEqual(["direttore_lavori"]);
    expect(delDirettore.map((r) => r.id)).not.toContain(CANTIERI.b);
    expect(delDirettore.map((r) => r.id)).not.toContain(CANTIERI.c);

    const delTecnicoB = (await elencoCantieri(utenteDiProva("tecnico_b"), FILTRI)).righe.map((r) => r.id);
    expect(delTecnicoB).toContain(CANTIERI.b);
    expect(delTecnicoB).not.toContain(CANTIERI.a);
    expect(delTecnicoB).not.toContain(CANTIERI.c);

    for (const chi of ["investitore", "investitore2", "disattivato", "estraneo"] as const) {
      expect((await elencoCantieri(utenteDiProva(chi), FILTRI)).righe, chi).toEqual([]);
      expect(await leggiCantiere(utenteDiProva(chi), CANTIERI.a), chi).toBeNull();
    }
  });

  it("un tecnico non legge né scrive i cantieri a cui non è assegnato (e nel suo scrive solo diario e avanzamento)", async () => {
    const tecnico = utenteDiProva("tecnico");
    expect(await leggiCantiere(tecnico, CANTIERI.b)).toBeNull();
    expect(await computoDi(tecnico, CANTIERI.b)).toEqual([]);
    expect(await salDi(tecnico, CANTIERI.b)).toEqual([]);
    expect(await preventiviDi(tecnico, CANTIERI.b)).toEqual([]);
    expect(await pagamentiDi(tecnico, CANTIERI.b)).toEqual([]);
    expect(await attivitaDi(tecnico, CANTIERI.b)).toEqual([]);
    expect(await contattiCantiere(tecnico, CANTIERI.b)).toEqual([]);
    expect((await diarioDi(tecnico, CANTIERI.b, { pagina: 1, perPagina: 10 })).totale).toBe(0);

    await expect(
      salvaVoceDiario(tecnico, CANTIERI.b, undefined, { data: oggi, testo: "Prova fuori dal mio cantiere", visibileCliente: false }, false),
    ).rejects.toMatchObject({ codice: "permesso" });
    await expect(modificaCantiere(tecnico, CANTIERI.b, undefined, { stato: "chiuso" })).rejects.toMatchObject({ codice: "non_trovato" });
    // Nel suo cantiere: stato, budget, computo e cronoprogramma restano di Ragoni.
    await expect(modificaCantiere(tecnico, CANTIERI.a, undefined, { stato: "chiuso" })).rejects.toMatchObject({ codice: "non_trovato" });
    await expect(
      salvaVoceComputo(tecnico, CANTIERI.a, undefined, { categoria: "Prova", descrizione: "Voce finta", unitaMisura: "mq", quantita: 1 }),
    ).rejects.toMatchObject({ codice: "permesso" });
    await expect(salvaAttivita(tecnico, CANTIERI.a, undefined, ATTIVITA_FINTA)).rejects.toMatchObject({ codice: "permesso" });
    await expect(
      salvaPagamento(tecnico, CANTIERI.a, undefined, { beneficiarioId: CONTATTI.impresa, descrizione: "Pagamento finto", importo: 100, stato: "previsto", dataPrevista: oggi }),
    ).rejects.toMatchObject({ codice: "permesso" });
    expect((await leggiCantiere(socio(), CANTIERI.a))?.stato).toBe("in_corso");
  });

  it("l'elenco si cerca, si filtra e va a pagine", async () => {
    const s = socio();
    const a = await leggiCantiere(s, CANTIERI.a);
    expect((await elencoCantieri(s, { ...FILTRI, testo: a?.codice })).righe.map((r) => r.id)).toContain(CANTIERI.a);
    const nomeCliente = (await nomeContatto(CONTATTI.cliente)) ?? "";
    expect((await elencoCantieri(s, { ...FILTRI, testo: nomeCliente })).righe.map((r) => r.id)).toContain(CANTIERI.a);
    const operazioni = (await elencoCantieri(s, { ...FILTRI, committente: "operazione" })).righe;
    expect(operazioni.map((r) => r.id)).toContain(CANTIERI.c);
    expect(operazioni.every((r) => r.operazione_id !== null && r.operazione_codice !== null)).toBe(true);
    const clienti = (await elencoCantieri(s, { ...FILTRI, committente: "cliente" })).righe;
    expect(clienti.every((r) => r.cliente_id !== null)).toBe(true);
    expect((await elencoCantieri(s, { ...FILTRI, stato: "chiuso" })).righe.every((r) => r.stato === "chiuso")).toBe(true);
    const prima = await elencoCantieri(s, { ...FILTRI, perPagina: 1 });
    const seconda = await elencoCantieri(s, { ...FILTRI, perPagina: 1, pagina: 2 });
    expect(prima.righe).toHaveLength(1);
    expect(seconda.righe).toHaveLength(1);
    expect(prima.righe[0]?.id).not.toBe(seconda.righe[0]?.id);
    expect((await quadroCantieri(s)).sal_da_approvare).toBeGreaterThanOrEqual(1);
  });
});

describe("SAL: l'impresa presenta, il direttore dei lavori approva", () => {
  it("l'impresa presenta il suo SAL e il direttore dei lavori lo approva, non il contrario", async () => {
    const impresa = utenteDiProva("impresa");
    const direttore = utenteDiProva("direttore");
    const id = await presentaSalImpresa(impresa, CANTIERI.a, {
      numero: 2,
      data: oggi,
      importo: 10000,
      presenta: true,
      voci: [{ computoVoceId: VOCE_DEMOLIZIONI_A, descrizione: "Demolizione tramezzi", percentuale: 50, importo: 10000 }],
    });
    expect((await leggiSal(direttore, CANTIERI.a, id))?.stato).toBe("presentato");

    // Il direttore non presenta SAL al posto dell'impresa; l'impresa e il tecnico non approvano.
    await expect(
      presentaSalImpresa(direttore, CANTIERI.a, { numero: 20, data: oggi, importo: 100, presenta: true, voci: [] }),
    ).rejects.toMatchObject({ codice: "permesso" });
    await expect(approvaSal(impresa, CANTIERI.a, id, true, undefined)).rejects.toMatchObject({ codice: "permesso" });
    await expect(approvaSal(utenteDiProva("tecnico"), CANTIERI.a, id, true, undefined)).rejects.toMatchObject({ codice: "permesso" });
    expect((await leggiSal(socio(), CANTIERI.a, id))?.stato).toBe("presentato");

    await approvaSal(direttore, CANTIERI.a, id, true, "Lavori verificati in cantiere.");
    expect(await leggiSal(socio(), CANTIERI.a, id)).toMatchObject({
      stato: "approvato",
      approvato_da_nome: "Architetta Inventata",
      nota_direttore: "Lavori verificati in cantiere.",
    });
    // L'impresa vede chi l'ha approvato: il nome arriva dalla squadra del cantiere, non dai profili.
    expect((await leggiSal(impresa, CANTIERI.a, id))?.approvato_da_nome).toBe("Architetta Inventata");
    // Un SAL approvato non si approva di nuovo e non si elimina.
    await expect(approvaSal(direttore, CANTIERI.a, id, true, undefined)).rejects.toMatchObject({ codice: "regola" });
    await expect(eliminaSal(socio(), CANTIERI.a, id)).rejects.toMatchObject({ codice: "regola" });
    // L'avanzamento approvato è la base del SAL successivo.
    const base = await baseSal(impresa, CANTIERI.a, CONTATTI.impresa);
    expect(base.find((v) => v.computo_voce_id === VOCE_DEMOLIZIONI_A)?.precedente).toBeGreaterThanOrEqual(50);
    expect(base.find((v) => v.computo_voce_id === VOCE_DEMOLIZIONI_A)?.contratto).toBe(1000);
  });

  it("il direttore dei lavori rimanda un SAL con la nota; l'impresa lo riapre, lo corregge e lo ripresenta", async () => {
    const impresa = utenteDiProva("impresa");
    const direttore = utenteDiProva("direttore");
    const voci = [{ descrizione: "Opere finte di prova", importo: 4000 }];
    const id = await presentaSalImpresa(impresa, CANTIERI.a, { numero: 3, data: oggi, importo: 4000, presenta: true, voci });
    await approvaSal(direttore, CANTIERI.a, id, false, "Manca la misura delle opere.");
    expect(await leggiSal(impresa, CANTIERI.a, id)).toMatchObject({ stato: "respinto", nota_direttore: "Manca la misura delle opere." });

    // Riaprire tocca all'impresa (o a Ragoni), non al direttore.
    await expect(riapriSal(direttore, CANTIERI.a, id)).rejects.toMatchObject({ codice: "permesso" });
    await riapriSal(impresa, CANTIERI.a, id);
    expect((await leggiSal(impresa, CANTIERI.a, id))?.stato).toBe("bozza");
    // In bozza il cliente non lo vede.
    expect((await salDi(utenteDiProva("cliente"), CANTIERI.a)).map((s) => s.id)).not.toContain(id);

    const ripresentato = await presentaSalImpresa(
      impresa,
      CANTIERI.a,
      { numero: 3, data: oggi, importo: 3500, presenta: true, voci: [{ descrizione: "Opere finte di prova", importo: 3500 }] },
      id,
    );
    expect(ripresentato).toBe(id);
    expect(await leggiSal(direttore, CANTIERI.a, id)).toMatchObject({ stato: "presentato", importo: 3500 });
    expect((await salDi(utenteDiProva("cliente"), CANTIERI.a)).map((s) => s.id)).toContain(id);
    // Due SAL con lo stesso numero no.
    await expect(
      salvaSalInterno(socio(), CANTIERI.a, undefined, { impresaId: CONTATTI.impresa, numero: 3, data: oggi, importo: 1, ritenuta: 0, presenta: false, voci: [] }),
    ).rejects.toMatchObject({ codice: "doppione" });
  });

  it("un SAL nuovo dell'impresa non sovrascrive una sua bozza con lo stesso numero", async () => {
    const impresa = utenteDiProva("impresa");
    const bozza = await presentaSalImpresa(impresa, CANTIERI.a, {
      numero: 9,
      data: oggi,
      importo: 500,
      presenta: false,
      voci: [{ descrizione: "Opere finte della bozza", importo: 500 }],
    });
    const nuovo = { numero: 9, data: oggi, importo: 700, presenta: false, voci: [{ descrizione: "Altre opere finte", importo: 700 }] };
    const errore: unknown = await presentaSalImpresa(impresa, CANTIERI.a, nuovo).catch((e: unknown) => e);
    expect(errore).toMatchObject({ codice: "doppione" });
    expect(eNumeroSalDoppio(errore)).toBe(true);
    // La bozza è com'era, con le sue voci.
    expect(await leggiSal(impresa, CANTIERI.a, bozza)).toMatchObject({ numero: 9, importo: 500, stato: "bozza" });
    // Si corregge dal suo id; il numero di un SAL salvato non cambia.
    expect(await presentaSalImpresa(impresa, CANTIERI.a, { ...nuovo, importo: 600 }, bozza)).toBe(bozza);
    expect(await leggiSal(impresa, CANTIERI.a, bozza)).toMatchObject({ importo: 600 });
    await expect(presentaSalImpresa(impresa, CANTIERI.a, { ...nuovo, numero: 10 }, bozza)).rejects.toMatchObject({ codice: "regola" });
    await eliminaSal(socio(), CANTIERI.a, bozza);
  });

  it("ognuno vede i SAL, i preventivi e i pagamenti che gli spettano", async () => {
    const impresa = utenteDiProva("impresa");
    const salImpresa = await salDi(impresa, CANTIERI.a);
    expect(salImpresa.length).toBeGreaterThan(0);
    expect(new Set(salImpresa.map((s) => s.impresa_id))).toEqual(new Set([CONTATTI.impresa]));
    expect(salImpresa.every((s) => s.impresa_nome !== null)).toBe(true);
    expect(salImpresa.map((s) => s.id)).not.toContain(SAL.aImpresa2);

    const preventiviImpresa = await preventiviDi(impresa, CANTIERI.a);
    expect(preventiviImpresa.map((p) => p.id)).toEqual([PREVENTIVO_A_IMPRESA]);
    expect(preventiviImpresa[0]?.impresa_nome).toBe(await nomeContatto(CONTATTI.impresa));
    expect((await vociPreventivi(impresa, CANTIERI.a)).map((v) => v.preventivo_id)).toEqual([PREVENTIVO_A_IMPRESA]);

    // Il computo con i prezzi di riferimento di Ragoni no: l'impresa vede lavorazioni e quantità.
    expect(await computoDi(impresa, CANTIERI.a)).toEqual([]);
    const lavorazioni = await lavorazioniCantiere(impresa, CANTIERI.a);
    expect(lavorazioni.map((v) => v.id)).toContain(VOCE_DEMOLIZIONI_A);
    expect(lavorazioni.every((v) => !("prezzo_riferimento" in v) && !("importo" in v))).toBe(true);
    expect((await computoDi(utenteDiProva("direttore"), CANTIERI.a)).map((v) => v.id)).toContain(VOCE_DEMOLIZIONI_A);

    // Il direttore dei lavori confronta tutti i preventivi, con il nome di ogni impresa.
    const delDirettore = await preventiviDi(utenteDiProva("direttore"), CANTIERI.a);
    expect(delDirettore.map((p) => p.id).sort()).toEqual([PREVENTIVO_A_IMPRESA, PREVENTIVO_A_IMPRESA2].sort());
    expect(delDirettore.every((p) => p.impresa_nome !== null)).toBe(true);

    // Il cliente: i preventivi che gli mostriamo e i SAL presentati, mai le bozze.
    const cliente = utenteDiProva("cliente");
    expect((await preventiviDi(cliente, CANTIERI.a)).map((p) => p.id)).toEqual([PREVENTIVO_A_IMPRESA]);
    const salCliente = (await salDi(cliente, CANTIERI.a)).map((s) => s.id);
    expect(salCliente).toContain(SAL.aImpresa);
    expect(salCliente).not.toContain(SAL.aImpresa2);

    const pagamentiImpresa = await pagamentiDi(impresa, CANTIERI.a);
    expect(pagamentiImpresa.length).toBeGreaterThan(0);
    expect(new Set(pagamentiImpresa.map((p) => p.beneficiario_id))).toEqual(new Set([CONTATTI.impresa]));

    for (const chi of ["tecnico_b", "investitore", "cliente2"] as const) {
      const u = utenteDiProva(chi);
      expect(await preventiviDi(u, CANTIERI.a), chi).toEqual([]);
      expect(await salDi(u, CANTIERI.a), chi).toEqual([]);
      expect(await pagamentiDi(u, CANTIERI.a), chi).toEqual([]);
      expect(await computoDi(u, CANTIERI.a), chi).toEqual([]);
    }
  });
});

describe("le persone del cantiere", () => {
  it("arrivano con ruoli, telefono ed email, secondo chi chiede", async () => {
    const delTecnico = await contattiCantiere(utenteDiProva("tecnico"), CANTIERI.a);
    const ruoli = new Map(delTecnico.map((c) => [c.contatto_id, c.ruoli]));
    expect(ruoli.get(CONTATTI.cliente)).toContain("cliente");
    expect(ruoli.get(CONTATTI.direttore)).toContain("direttore_lavori");
    expect(ruoli.get(CONTATTI.impresa)).toContain("impresa");
    expect(delTecnico[0]?.contatto_id).toBe(CONTATTI.direttore);
    for (const c of delTecnico) expect(Object.keys(c).sort()).toEqual(["contatto_id", "email", "nome", "ruoli", "telefono"]);

    // L'impresa non vede la concorrente in gara; chi è fuori dal cantiere non vede nessuno.
    expect((await contattiCantiere(utenteDiProva("impresa"), CANTIERI.a)).map((c) => c.contatto_id)).not.toContain(CONTATTI.impresa2);
    expect((await contattiCantiere(utenteDiProva("direttore"), CANTIERI.a)).map((c) => c.contatto_id)).toContain(CONTATTI.impresa2);
    expect(await contattiCantiere(utenteDiProva("tecnico_b"), CANTIERI.a)).toEqual([]);
    expect(await contattiCantiere(utenteDiProva("investitore"), CANTIERI.a)).toEqual([]);

    const persone = await personeCantiere(utenteDiProva("impresa"), CANTIERI.a);
    expect(persone.map((p) => p.nome)).toEqual(expect.arrayContaining(["Architetta Inventata", "Geometra Finto", "Impresa Esempio Srl"]));
    expect(persone[0]?.ruolo).toBe("direttore_lavori");
  });

  it("si assegnano solo collaboratori attivi, una volta per ruolo; l'assegnazione decide che cosa vedono", async () => {
    const s = socio();
    const id = await nuovoCantiere();
    const tecnicoB = utenteDiProva("tecnico_b");
    expect(await leggiCantiere(tecnicoB, id)).toBeNull();

    await assegnaAlCantiere(s, id, UTENTI.tecnico_b, "tecnico");
    expect((await leggiCantiere(tecnicoB, id))?.miei_ruoli).toEqual(["tecnico"]);
    await expect(assegnaAlCantiere(s, id, UTENTI.tecnico_b, "tecnico")).rejects.toMatchObject({ codice: "doppione" });
    await expect(assegnaAlCantiere(s, id, UTENTI.investitore, "tecnico")).rejects.toMatchObject({ codice: "non_trovato" });
    // Un collaboratore non assegna nessuno, nemmeno sé stesso.
    await expect(assegnaAlCantiere(utenteDiProva("tecnico"), id, UTENTI.tecnico, "tecnico")).rejects.toThrow();
    expect(await leggiCantiere(utenteDiProva("tecnico"), id)).toBeNull();

    // Chi ha una scheda in rubrica entra anche nella squadra: gli altri ne vedono nome e telefono.
    await assegnaAlCantiere(s, id, UTENTI.direttore, "direttore_lavori");
    expect((await contattiCantiere(tecnicoB, id)).find((c) => c.contatto_id === CONTATTI.direttore)?.ruoli).toContain("direttore_lavori");

    for (const a of await assegnazioniCantiere(s, id)) await togliDalCantiere(s, id, a.id);
    expect(await leggiCantiere(tecnicoB, id)).toBeNull();
    expect(await leggiCantiere(utenteDiProva("direttore"), id)).toBeNull();
    await expect(togliDalCantiere(s, id, UTENTI.tecnico_b)).rejects.toMatchObject({ codice: "non_trovato" });
  });

  it("chi esce dalla squadra e l'impresa non più scelta spariscono dalle persone del cantiere", async () => {
    const s = socio();
    const id = await nuovoCantiere();
    await assegnaAlCantiere(s, id, UTENTI.tecnico_b, "tecnico");
    await assegnaAlCantiere(s, id, UTENTI.impresa, "impresa");
    await assegnaAlCantiere(s, id, UTENTI.direttore, "direttore_lavori");
    const tecnicoB = utenteDiProva("tecnico_b");
    const impresa = utenteDiProva("impresa");
    const cliente2 = utenteDiProva("cliente2");
    const persone = async (u: ReturnType<typeof socio>) => (await contattiCantiere(u, id)).map((c) => c.contatto_id);
    const collegati = async (ruolo: string) =>
      (await come<{ contatto_id: string }>(pg, "admin", "select contatto_id from public.collegamenti where cantiere_id = $1 and ruolo = $2", [id, ruolo])).righe.map(
        (r) => r.contatto_id,
      );
    for (const u of [tecnicoB, impresa, cliente2]) expect(await persone(u), u.ruolo).toContain(CONTATTI.direttore);

    // Il direttore dei lavori esce dalla squadra: sparisce per tutti, e con lui il collegamento.
    const delDirettore = (await assegnazioniCantiere(s, id)).find((a) => a.ruolo === "direttore_lavori");
    await togliDalCantiere(s, id, delDirettore?.id ?? "");
    for (const u of [tecnicoB, impresa, cliente2, s]) expect(await persone(u), u.ruolo).not.toContain(CONTATTI.direttore);
    expect(await collegati("direttore_lavori")).toEqual([]);
    // Un collegamento rimasto (scritto a mano, con una nota) non lo riporta nella squadra.
    await comeEConferma(
      pg,
      "admin",
      `insert into public.collegamenti (contatto_id, cantiere_id, ruolo, note) values ('${CONTATTI.direttore}', '${id}', 'direttore_lavori', 'Nota di prova')`,
    );
    for (const u of [tecnicoB, impresa, cliente2]) expect(await persone(u), u.ruolo).not.toContain(CONTATTI.direttore);

    // L'impresa concorrente: in gara la vede solo chi confronta i preventivi; scelta entra nella
    // squadra; scartata, rimessa in gara o eliminata ne esce.
    const p = await salvaPreventivo(s, id, undefined, { impresaId: CONTATTI.impresa2, stato: "ricevuto", visibileCliente: false, importo: 1000 });
    expect(await persone(impresa)).not.toContain(CONTATTI.impresa2);
    expect(await persone(cliente2)).not.toContain(CONTATTI.impresa2);
    expect(await persone(tecnicoB)).toContain(CONTATTI.impresa2);
    await cambiaStatoPreventivo(s, id, p, "scelto");
    expect(await persone(impresa)).toContain(CONTATTI.impresa2);
    expect(await persone(cliente2)).toContain(CONTATTI.impresa2);
    expect((await collegati("impresa")).sort()).toEqual([CONTATTI.impresa, CONTATTI.impresa2].sort());
    await cambiaStatoPreventivo(s, id, p, "scartato");
    expect(await persone(impresa)).not.toContain(CONTATTI.impresa2);
    expect(await persone(cliente2)).not.toContain(CONTATTI.impresa2);
    // Esce solo il suo collegamento: quello dell'impresa assegnata ha ancora un motivo.
    expect(await collegati("impresa")).toEqual([CONTATTI.impresa]);

    await cambiaStatoPreventivo(s, id, p, "scelto");
    await salvaPreventivo(s, id, p, { impresaId: CONTATTI.impresa2, stato: "ricevuto", visibileCliente: false, importo: 1000 });
    expect(await persone(impresa)).not.toContain(CONTATTI.impresa2);
    expect(await persone(cliente2)).not.toContain(CONTATTI.impresa2);
    expect(await collegati("impresa")).toEqual([CONTATTI.impresa]);
    await eliminaPreventivo(s, id, p);
    expect(await persone(tecnicoB)).not.toContain(CONTATTI.impresa2);
    // L'impresa assegnata resta nella squadra: il suo collegamento ha ancora un motivo.
    expect(await persone(cliente2)).toContain(CONTATTI.impresa);
  });
});

describe("preventivi, margine e scostamenti", () => {
  it("il preventivo scelto entra nel contratto e porta l'impresa nella squadra; il margine segue in tempo reale", async () => {
    const s = socio();
    const id = await nuovoCantiere(50000);
    expect((await leggiCantiere(s, id))?.codice).toMatch(/\/\d+$/);
    const pavimento = await salvaVoceComputo(s, id, undefined, {
      categoria: "Pavimenti",
      descrizione: "Pavimento in gres finto",
      unitaMisura: "mq",
      quantita: 50,
      prezzoRiferimento: 40,
    });
    const pareti = await salvaVoceComputo(s, id, undefined, {
      categoria: "Finiture",
      descrizione: "Tinteggiatura di prova",
      unitaMisura: "mq",
      quantita: 200,
      prezzoRiferimento: 10,
    });

    const basso = await salvaPreventivo(s, id, undefined, { impresaId: CONTATTI.impresa2, stato: "ricevuto", visibileCliente: false, importo: 1 });
    await salvaVociPreventivo(
      s,
      id,
      basso,
      [
        { computoVoceId: pavimento, descrizione: "Pavimento", unitaMisura: "mq", quantita: 50, prezzoUnitario: 38, importo: 1900 },
        { computoVoceId: pareti, descrizione: "Pareti", unitaMisura: "mq", quantita: 200, prezzoUnitario: 9.5, importo: 1900 },
      ],
      [],
      true,
    );
    expect((await leggiPreventivo(s, id, basso))?.importo).toBe(3800);
    const alto = await salvaPreventivo(s, id, undefined, { impresaId: CONTATTI.impresa, stato: "ricevuto", visibileCliente: false, importo: 4500 });
    await salvaVociPreventivo(
      s,
      id,
      alto,
      [
        { computoVoceId: pavimento, descrizione: "Pavimento", importo: 2200 },
        { computoVoceId: pareti, descrizione: "Pareti", importo: 2300 },
      ],
      [],
      false,
    );

    // Il confronto voce per voce: il migliore evidenziato, i totali per impresa.
    let dati = await riepilogoCantiere(s, id);
    const confronto = confrontoCantiere(dati);
    const colonnaBassa = confronto.colonne.indexOf(basso);
    const colonnaAlta = confronto.colonne.indexOf(alto);
    expect(colonnaBassa).toBeGreaterThanOrEqual(0);
    expect(confronto.righe.map((r) => r.celle[colonnaBassa]?.migliore)).toEqual([true, true]);
    expect(confronto.righe.map((r) => r.celle[colonnaAlta]?.importo)).toEqual([2200, 2300]);
    expect(confronto.righe[0]?.celle[colonnaAlta]?.prezzoUnitario).toBe(44);
    expect(confronto.totali.find((t) => t.preventivoId === basso)).toMatchObject({ dichiarato: 3800, migliore: true, differenzaComputo: -200, vociPrezzate: 2 });

    // Prima della scelta la spesa si stima dal computo (e lo si dice).
    const prima = margineCantiere((await leggiCantiere(s, id))!, dati, oggi);
    expect(prima).toMatchObject({ baseSpesa: "computo", computo: 4000, contratto: null, spesaPrevista: 4000, margine: 46000 });

    await cambiaStatoPreventivo(s, id, basso, "scelto");
    const squadra = await come<{ contatto_id: string }>(
      pg,
      "admin",
      "select contatto_id from public.collegamenti where cantiere_id = $1 and ruolo = 'impresa'",
      [id],
    );
    expect(squadra.righe.map((r) => r.contatto_id)).toEqual([CONTATTI.impresa2]);

    // Varianti: una approvata entra nella spesa, una proposta resta un rischio a parte.
    const approvata = await salvaVariante(s, id, undefined, { numero: 1, data: oggi, descrizione: "Variante finta approvata", impresaId: CONTATTI.impresa2, importo: 500 });
    await decidiVariante(s, id, approvata, "approvata", undefined);
    await salvaVariante(s, id, undefined, { numero: 2, data: oggi, descrizione: "Variante finta proposta", importo: 300 });
    await expect(salvaVariante(s, id, approvata, { numero: 1, data: oggi, descrizione: "Ritocco", importo: 1 })).rejects.toMatchObject({ codice: "regola" });
    await expect(eliminaVariante(s, id, approvata)).rejects.toMatchObject({ codice: "regola" });
    await expect(salvaVariante(s, id, undefined, { numero: 2, data: oggi, descrizione: "Doppione", importo: 1 })).rejects.toMatchObject({ codice: "doppione" });

    // Un SAL dell'impresa scelta, preparato da Ragoni e approvato; pagato in parte.
    const sal = await salvaSalInterno(s, id, undefined, {
      impresaId: CONTATTI.impresa2,
      numero: 1,
      data: oggi,
      importo: 1900,
      ritenuta: 0,
      presenta: true,
      voci: [{ computoVoceId: pavimento, descrizione: "Pavimento", percentuale: 100, importo: 1900 }],
    });
    await approvaSal(s, id, sal, true, undefined);
    const acconto = await salvaPagamento(s, id, undefined, {
      beneficiarioId: CONTATTI.impresa2,
      salId: sal,
      descrizione: "SAL 1, acconto",
      importo: 1000,
      stato: "pagato",
      dataPagamento: oggi,
    });
    const saldo = await salvaPagamento(s, id, undefined, {
      beneficiarioId: CONTATTI.impresa2,
      salId: sal,
      descrizione: "SAL 1, saldo",
      importo: 900,
      stato: "previsto",
      dataPrevista: traGiorni(5),
    });
    // Il cantiere è di un cliente: paga lui, non Ragoni Renovation.
    expect((await leggiPagamento(s, id, acconto))?.pagatore).toBe("cliente");

    dati = await riepilogoCantiere(s, id);
    let margine = margineCantiere((await leggiCantiere(s, id))!, dati, oggi);
    expect(margine).toMatchObject({
      budget: 50000,
      computo: 4000,
      contratto: 3800,
      preventiviScelti: 1,
      variantiApprovate: 500,
      variantiProposte: 300,
      baseSpesa: "contratto",
      spesaPrevista: 4300,
      margine: 45700,
      margineConProposte: 45400,
      scostamentoContratto: -200,
      salApprovati: 1900,
      ritenute: 0,
      pagato: 1000,
      previsto: 900,
      residuoSal: 900,
      giorniTotali: 20,
      giorniTrascorsi: 10,
      avanzamentoTemporale: 0.5,
      scostamentoVoci: -200,
      fuoriComputo: 0,
    });
    expect(margine.scostamentoPercentuale).toBeCloseTo(-0.05);
    expect(margine.avanzamentoEconomico).toBeCloseTo(1900 / 4300);
    expect(margine.scarto).toBeCloseTo(1900 / 4300 - 0.5);
    expect(margine.voci).toEqual([
      { computoVoceId: pavimento, computo: 2000, contratto: 1900, scostamento: -100, maturato: 1900, avanzamento: 1 },
      { computoVoceId: pareti, computo: 2000, contratto: 1900, scostamento: -100, maturato: 0, avanzamento: null },
    ]);

    // Il saldo pagato chiude il SAL da solo; i SAL pagati restano nei maturati.
    await segnaPagamentoFatto(s, id, saldo, oggi);
    expect((await leggiSal(s, id, sal))?.stato).toBe("pagato");
    margine = margineCantiere((await leggiCantiere(s, id))!, await riepilogoCantiere(s, id), oggi);
    expect(margine).toMatchObject({ salApprovati: 1900, pagato: 1900, previsto: 0, residuoSal: 0 });

    // Se il budget scende sotto la spesa prevista il margine va sotto zero.
    await modificaCantiere(s, id, undefined, { stato: "in_corso", budgetLavori: 4000, inizioPrevisto: traGiorni(-10), finePrevista: traGiorni(10) });
    margine = margineCantiere((await leggiCantiere(s, id))!, await riepilogoCantiere(s, id), oggi);
    expect(margine.margine).toBe(-300);
    expect(margine.margineConProposte).toBe(-600);
    // Senza budget il margine è mancante, non zero.
    await modificaCantiere(s, id, undefined, { stato: "in_corso" });
    margine = margineCantiere((await leggiCantiere(s, id))!, await riepilogoCantiere(s, id), oggi);
    expect(margine.margine).toBeNull();
    expect(margine.avanzamentoTemporale).toBeNull();
  });

  it("una voce del computo senza prezzo è mancante nel margine e nel confronto, non zero", async () => {
    const s = socio();
    const id = await nuovoCantiere(10000);
    const prezzata = await salvaVoceComputo(s, id, undefined, { categoria: "Prova", descrizione: "Voce finta con prezzo", unitaMisura: "a corpo", quantita: 1, prezzoRiferimento: 1000 });
    const senza = await salvaVoceComputo(s, id, undefined, { categoria: "Prova", descrizione: "Voce finta senza prezzo", unitaMisura: "a corpo", quantita: 1 });
    const p = await salvaPreventivo(s, id, undefined, { impresaId: CONTATTI.impresa2, stato: "ricevuto", visibileCliente: false, importo: 1 });
    await salvaVociPreventivo(
      s,
      id,
      p,
      [
        { computoVoceId: prezzata, descrizione: "Voce con prezzo", importo: 1000 },
        { computoVoceId: senza, descrizione: "Voce senza prezzo", importo: 2000 },
      ],
      [],
      true,
    );
    const cantiere = await leggiCantiere(s, id);
    // Senza preventivo scelto la spesa non si stima da un computo incompleto.
    let dati = await riepilogoCantiere(s, id);
    expect(margineCantiere(cantiere!, dati, oggi)).toMatchObject({ computo: 1000, vociSenzaPrezzo: 1, baseSpesa: "computo", spesaPrevista: null, margine: null });
    const confronto = confrontoCantiere(dati);
    expect(confronto).toMatchObject({ computo: 1000, vociSenzaPrezzo: 1 });
    expect(confronto.totali[0]?.differenzaComputo).toBeNull();
    expect(confronto.righe.map((r) => r.celle[0]?.differenzaComputo)).toEqual([0, null]);

    // Con il preventivo scelto: spesa e margine dal contratto, nessuno scostamento inventato.
    await cambiaStatoPreventivo(s, id, p, "scelto");
    dati = await riepilogoCantiere(s, id);
    const margine = margineCantiere(cantiere!, dati, oggi);
    expect(margine).toMatchObject({ contratto: 3000, spesaPrevista: 3000, margine: 7000, scostamentoContratto: null, scostamentoVoci: 0 });
    expect(margine.voci.find((v) => v.computoVoceId === senza)).toMatchObject({ computo: null, contratto: 2000, scostamento: null });
  });

  it("regole dei preventivi: il totale prima della scelta, le voci del proprio computo, niente eliminazioni dello scelto", async () => {
    const s = socio();
    const id = await nuovoCantiere();
    await salvaVoceComputo(s, id, undefined, { categoria: "Prova", descrizione: "Voce di prova", unitaMisura: "a corpo", quantita: 1, prezzoRiferimento: 100 });
    const p = await salvaPreventivo(s, id, undefined, { impresaId: CONTATTI.impresa2, stato: "richiesto", visibileCliente: false });
    await expect(cambiaStatoPreventivo(s, id, p, "scelto")).rejects.toMatchObject({ codice: "regola" });

    // Una voce del computo di un altro cantiere non si collega.
    const { voci, totale } = await salvaVociPreventivo(s, id, p, [{ computoVoceId: VOCE_DEMOLIZIONI_A, descrizione: "Voce di un altro cantiere", importo: 120 }], [], true);
    expect({ voci, totale }).toEqual({ voci: 1, totale: 120 });
    const [voce] = await vociPreventivi(s, id, p);
    expect(voce?.computo_voce_id).toBeNull();
    // Togliere una voce.
    await salvaVociPreventivo(s, id, p, [], [voce?.id ?? ""], true);
    expect(await vociPreventivi(s, id, p)).toEqual([]);
    expect((await leggiPreventivo(s, id, p))?.importo).toBe(0);

    await salvaPreventivo(s, id, p, { impresaId: CONTATTI.impresa2, stato: "ricevuto", visibileCliente: false, importo: 900 });
    await cambiaStatoPreventivo(s, id, p, "scelto");
    await expect(eliminaPreventivo(s, id, p)).rejects.toMatchObject({ codice: "regola" });
    await cambiaStatoPreventivo(s, id, p, "scartato");
    await eliminaPreventivo(s, id, p);
    expect(await leggiPreventivo(s, id, p)).toBeNull();
    // I collaboratori non scrivono preventivi.
    await expect(
      salvaPreventivo(utenteDiProva("direttore"), CANTIERI.a, undefined, { impresaId: CONTATTI.impresa2, stato: "richiesto", visibileCliente: false }),
    ).rejects.toMatchObject({ codice: "permesso" });
  });
});

describe("varianti", () => {
  it("l'impresa legge solo le sue varianti; tecnico, direttore dei lavori e cliente tutte", async () => {
    const s = socio();
    const impresa = utenteDiProva("impresa");
    const altra = await salvaVariante(s, CANTIERI.a, undefined, {
      numero: 50,
      data: oggi,
      descrizione: "Variante finta di un'altra impresa",
      impresaId: CONTATTI.impresa2,
      importo: 1000,
    });
    const sue = await variantiDi(impresa, CANTIERI.a);
    expect(sue.length).toBeGreaterThan(0);
    expect(sue.every((v) => v.impresa_id === CONTATTI.impresa)).toBe(true);
    expect(await leggiVariante(impresa, CANTIERI.a, altra)).toBeNull();
    expect((await come(pg, "impresa", "select id from public.varianti where id = $1", [altra])).righe).toEqual([]);
    // E dalla variante non scopre l'impresa concorrente.
    expect((await contattiCantiere(impresa, CANTIERI.a)).map((c) => c.contatto_id)).not.toContain(CONTATTI.impresa2);
    for (const chi of ["tecnico", "direttore", "cliente"] as const) {
      expect((await variantiDi(utenteDiProva(chi), CANTIERI.a)).map((v) => v.id), chi).toContain(altra);
    }
    await eliminaVariante(s, CANTIERI.a, altra);
  });
});

describe("pagamenti", () => {
  it("i pagamenti dei prossimi 30 giorni non contano quelli scaduti, che si contano a parte", async () => {
    const s = socio();
    const prima = await quadroCantieri(s);
    const id = await nuovoCantiere();
    const base = { beneficiarioId: CONTATTI.impresa2, stato: "previsto" as const };
    await salvaPagamento(s, id, undefined, { ...base, descrizione: "Pagamento finto scaduto", importo: 7000, dataPrevista: traGiorni(-90) });
    await salvaPagamento(s, id, undefined, { ...base, descrizione: "Pagamento finto vicino", importo: 300, dataPrevista: traGiorni(3) });
    await salvaPagamento(s, id, undefined, { ...base, descrizione: "Pagamento finto lontano", importo: 50, dataPrevista: traGiorni(60) });
    const dopo = await quadroCantieri(s);
    expect(dopo.pagamenti_30 - prima.pagamenti_30).toBe(300);
    expect(dopo.pagamenti_30_numero - prima.pagamenti_30_numero).toBe(1);
    expect(dopo.pagamenti_scaduti - prima.pagamenti_scaduti).toBe(7000);
    expect(dopo.pagamenti_scaduti_numero - prima.pagamenti_scaduti_numero).toBe(1);
  });

  it("lo stato «pagato» di un SAL segue i pagamenti, anche all'indietro", async () => {
    const s = socio();
    const id = await nuovoCantiere();
    const sal = await salvaSalInterno(s, id, undefined, { impresaId: CONTATTI.impresa2, numero: 1, data: oggi, importo: 1000, ritenuta: 0, presenta: true, voci: [] });
    await approvaSal(s, id, sal, true, undefined);
    const stato = async () => (await leggiSal(s, id, sal))?.stato;
    const dati = { beneficiarioId: CONTATTI.impresa2, descrizione: "SAL 1 finto", importo: 1000 };
    const pagamento = await salvaPagamento(s, id, undefined, { ...dati, salId: sal, stato: "pagato", dataPagamento: oggi });
    expect(await stato()).toBe("pagato");

    // Corretto in «previsto» dalla sua pagina: il SAL torna tra gli approvati.
    await salvaPagamento(s, id, pagamento, { ...dati, salId: sal, stato: "previsto", dataPrevista: traGiorni(5) });
    expect(await stato()).toBe("approvato");
    await segnaPagamentoFatto(s, id, pagamento, oggi);
    expect(await stato()).toBe("pagato");
    // Spostato fuori dal SAL: torna approvato.
    await salvaPagamento(s, id, pagamento, { ...dati, stato: "pagato", dataPagamento: oggi });
    expect(await stato()).toBe("approvato");

    // Segnato pagato a mano (pagato fuori dal gestionale) si rimette tra gli approvati…
    await segnaSalPagato(s, id, sal);
    expect(await stato()).toBe("pagato");
    await riportaSalApprovato(s, id, sal);
    expect(await stato()).toBe("approvato");
    await expect(riportaSalApprovato(s, id, sal)).rejects.toMatchObject({ codice: "regola" });
    // …ma non se i pagamenti registrati lo coprono tutto.
    await salvaPagamento(s, id, pagamento, { ...dati, salId: sal, stato: "pagato", dataPagamento: oggi });
    expect(await stato()).toBe("pagato");
    await expect(riportaSalApprovato(s, id, sal)).rejects.toMatchObject({ codice: "regola" });
    // I collaboratori non toccano lo stato dei SAL.
    await expect(riportaSalApprovato(utenteDiProva("direttore"), id, sal)).rejects.toMatchObject({ codice: "non_trovato" });
  });

  it("chi paga lo decide il cantiere: il cliente sui cantieri dei clienti, Ragoni sulle sue operazioni", async () => {
    const s = socio();
    const base = { beneficiarioId: CONTATTI.impresa2, descrizione: "Pagamento finto", importo: 100, stato: "previsto" as const, dataPrevista: traGiorni(30) };
    const suCliente = await salvaPagamento(s, CANTIERI.b, undefined, base);
    expect((await leggiPagamento(s, CANTIERI.b, suCliente))?.pagatore).toBe("cliente");
    const suOperazione = await salvaPagamento(s, CANTIERI.c, undefined, base);
    expect((await leggiPagamento(s, CANTIERI.c, suOperazione))?.pagatore).toBe("ragoni");

    // Un pagamento previsto si annulla; annullato non si segna pagato e il cliente non lo vede.
    await annullaPagamento(s, CANTIERI.b, suCliente);
    await expect(segnaPagamentoFatto(s, CANTIERI.b, suCliente, oggi)).rejects.toMatchObject({ codice: "non_trovato" });
    await expect(annullaPagamento(s, CANTIERI.b, suCliente)).rejects.toMatchObject({ codice: "regola" });
    expect((await pagamentiDi(utenteDiProva("cliente2"), CANTIERI.b)).map((p) => p.id)).not.toContain(suCliente);
    // Un SAL di un altro cantiere non si collega.
    await expect(salvaPagamento(s, CANTIERI.b, undefined, { ...base, salId: SAL.aImpresa })).rejects.toMatchObject({ codice: "non_trovato" });
  });
});

describe("diario", () => {
  it("il collaboratore scrive le sue voci; che cosa vede il cliente lo decide solo Ragoni", async () => {
    const tecnico = utenteDiProva("tecnico");
    const id = await salvaVoceDiario(
      tecnico,
      CANTIERI.a,
      undefined,
      { data: oggi, testo: "Prova: posati i massetti finti.", meteo: "Sereno", visibileCliente: true },
      false,
    );
    expect(await leggiVoceDiario(socio(), CANTIERI.a, id)).toMatchObject({
      visibile_cliente: false,
      autore_id: UTENTI.tecnico,
      autore_nome: "Geometra Finto",
      meteo: "Sereno",
      foto: 0,
    });
    // Il tecnico corregge la sua voce; il direttore non corregge quella del tecnico; togliere è di Ragoni.
    await salvaVoceDiario(tecnico, CANTIERI.a, id, { data: oggi, testo: "Prova: massetti finti, piano terra.", visibileCliente: false }, false);
    await expect(
      salvaVoceDiario(utenteDiProva("direttore"), CANTIERI.a, id, { data: oggi, testo: "Modifica altrui", visibileCliente: false }, false),
    ).rejects.toMatchObject({ codice: "permesso" });
    await expect(eliminaVoceDiario(tecnico, CANTIERI.a, id)).rejects.toMatchObject({ codice: "permesso" });

    // Una foto della voce (la scheda del documento, come la scrive il caricamento).
    await comeEConferma(
      pg,
      "admin",
      `insert into public.documenti (titolo, tipo, percorso, nome_file, mime, dimensione, impronta, cantiere_id, diario_id)
       values ('Foto di prova', 'foto', $1, 'prova.jpg', 'image/jpeg', 1000, $2, $3, $4)`,
      [`diario/${id}/prova.jpg`, "a".repeat(64), CANTIERI.a, id],
    );
    expect((await leggiVoceDiario(tecnico, CANTIERI.a, id))?.foto).toBe(1);
    expect((await fotoDiario(tecnico, CANTIERI.a, [id])).map((f) => f.nome_file)).toEqual(["prova.jpg"]);
    expect(await fotoDiario(utenteDiProva("tecnico_b"), CANTIERI.a, [id])).toEqual([]);
    expect(await voceDiarioDelCantiere(tecnico, CANTIERI.a, id)).toBe(true);
    expect(await voceDiarioDelCantiere(tecnico, CANTIERI.b, id)).toBe(false);
    expect(await voceDiarioDelCantiere(utenteDiProva("tecnico_b"), CANTIERI.a, id)).toBe(false);

    // Il cliente la vede (con le sue foto) quando Ragoni la mostra; da lì il tecnico non la cambia più.
    const delCliente = async () => (await diarioDi(utenteDiProva("cliente"), CANTIERI.a, { pagina: 1, perPagina: 100 })).voci.map((v) => v.id);
    expect(await delCliente()).not.toContain(id);
    expect(await fotoDiario(utenteDiProva("cliente"), CANTIERI.a, [id])).toEqual([]);
    await salvaVoceDiario(socio(), CANTIERI.a, id, { data: oggi, testo: "Prova: massetti finti, piano terra.", visibileCliente: true }, true);
    expect(await delCliente()).toContain(id);
    expect(await fotoDiario(utenteDiProva("cliente"), CANTIERI.a, [id])).toHaveLength(1);
    expect(await delCliente()).not.toContain((await diarioDi(socio(), CANTIERI.a, { pagina: 1, perPagina: 100 })).voci.find((v) => !v.visibile_cliente)?.id);
    await expect(
      salvaVoceDiario(tecnico, CANTIERI.a, id, { data: oggi, testo: "Ritocco dopo la pubblicazione", visibileCliente: false }, false),
    ).rejects.toMatchObject({ codice: "permesso" });

    await eliminaVoceDiario(socio(), CANTIERI.a, id);
    expect(await leggiVoceDiario(socio(), CANTIERI.a, id)).toBeNull();
  });

  it("il collaboratore non rende una voce visibile agli investitori: né dal gestionale né dal database", async () => {
    const tecnico = utenteDiProva("tecnico");
    const id = await salvaVoceDiario(
      tecnico,
      CANTIERI.a,
      undefined,
      { data: oggi, testo: "Prova: intonaci finti.", visibileCliente: false, visibileInvestitori: true },
      false,
    );
    expect(await leggiVoceDiario(socio(), CANTIERI.a, id)).toMatchObject({ visibile_investitori: false, visibile_cliente: false });
    // Correggendo la sua voce la casella non conta lo stesso.
    await salvaVoceDiario(tecnico, CANTIERI.a, id, { data: oggi, testo: "Prova: intonaci finti, primo piano.", visibileCliente: false, visibileInvestitori: true }, false);
    expect(await leggiVoceDiario(socio(), CANTIERI.a, id)).toMatchObject({ visibile_investitori: false, testo: "Prova: intonaci finti, primo piano." });

    // Scrivendo direttamente nel database lo fermano le policy (diario_*_collaboratori, 0036).
    const nuova = await come(pg, "tecnico", "insert into public.diario (cantiere_id, data, testo, visibile_investitori) values ($1, current_date, 'Prova diretta', true)", [CANTIERI.a]);
    expect(nuova.codice).toBe("42501");
    const cambio = await come(pg, "tecnico", "update public.diario set visibile_investitori = true where id = $1", [id]);
    expect(cambio.codice).toBe("42501");
    expect(await leggiVoceDiario(socio(), CANTIERI.a, id)).toMatchObject({ visibile_investitori: false });
  });

  it("Ragoni la mostra agli investitori dell'operazione del cantiere, e può toglierla", async () => {
    const aggiornamenti = async () => (await operazioniArea(utenteDiProva("investitore"), OPERAZIONI.o1))[0]?.aggiornamenti.map((a) => a.testo) ?? [];
    const dati = { data: oggi, testo: "Prova: tetto finto rifatto.", visibileCliente: false };
    const id = await salvaVoceDiario(socio(), CANTIERI.c, undefined, { ...dati, visibileInvestitori: true }, true);
    expect(await leggiVoceDiario(socio(), CANTIERI.c, id)).toMatchObject({ visibile_investitori: true, visibile_cliente: false });
    expect(await aggiornamenti()).toContain("Prova: tetto finto rifatto.");
    // Un investitore che non ha parte nell'operazione non la vede.
    expect(await operazioniArea(utenteDiProva("investitore2"), OPERAZIONI.o1)).toEqual([]);

    // Senza la casella (per esempio da uno strumento che non la conosce) la scelta resta com'era.
    await salvaVoceDiario(socio(), CANTIERI.c, id, dati, true);
    expect(await leggiVoceDiario(socio(), CANTIERI.c, id)).toMatchObject({ visibile_investitori: true });
    // Tolta la spunta, sparisce dall'area.
    await salvaVoceDiario(socio(), CANTIERI.c, id, { ...dati, visibileInvestitori: false }, true);
    expect(await leggiVoceDiario(socio(), CANTIERI.c, id)).toMatchObject({ visibile_investitori: false });
    expect(await aggiornamenti()).not.toContain("Prova: tetto finto rifatto.");
    await eliminaVoceDiario(socio(), CANTIERI.c, id);
  });
});

describe("cronoprogramma", () => {
  it("il collaboratore aggiorna l'avanzamento; il cliente vede solo le attività per lui, senza note", async () => {
    const s = socio();
    const id = await salvaAttivita(s, CANTIERI.a, undefined, {
      ...ATTIVITA_FINTA,
      titolo: "Massetti di prova",
      inizio: traGiorni(-2),
      fine: traGiorni(5),
      note: "Nota interna finta",
    });
    await aggiornaAvanzamento(utenteDiProva("tecnico"), CANTIERI.a, id, { stato: "in_corso", completamento: 40, note: "Iniziati" });
    expect(await leggiAttivita(s, CANTIERI.a, id)).toMatchObject({ stato: "in_corso", completamento: 40, note: "Iniziati" });
    await expect(
      aggiornaAvanzamento(utenteDiProva("tecnico_b"), CANTIERI.a, id, { stato: "fatta", completamento: 100 }),
    ).rejects.toMatchObject({ codice: "non_trovato" });
    expect((await elencoCantieri(utenteDiProva("tecnico"), FILTRI)).righe[0]?.attivita_aperte).toBeGreaterThanOrEqual(1);

    const cliente = utenteDiProva("cliente");
    expect(await attivitaDi(cliente, CANTIERI.a)).toEqual([]);
    const titoli = (await cronoprogrammaCliente(cliente, CANTIERI.a)).map((a) => a.titolo);
    expect(titoli).toContain("Demolizioni");
    expect(titoli).not.toContain("Massetti di prova");
    expect(titoli).not.toContain("Verifica interna dei costi");
    expect(await cronoprogrammaCliente(utenteDiProva("cliente2"), CANTIERI.a)).toEqual([]);
    expect(await cronoprogrammaCliente(utenteDiProva("tecnico_b"), CANTIERI.a)).toEqual([]);
  });
});
