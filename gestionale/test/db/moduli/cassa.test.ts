// Prove della Cassa (src/server/moduli/cassa.ts) sul database di prova: saldi, stato delle
// operazioni, chi ha messo cosa e quadratura sui dati di prova (aiuto.ts); le regole dei tipi di
// movimento, nel server e nel database; movimenti, salvadanai e quadrature scritti e cancellati;
// chi può vedere la cassa (amministratore e soci con la seconda verifica) e chi no. Le prove sui
// dati di prova vengono prima: quelle che scrivono controllano le differenze, non i totali.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { PGlite } from "@electric-sql/pglite";
import { STATI_RIGA, TIPI_MOVIMENTO, TIPI_SALVADANAIO, VOCI, type TipoMovimento } from "@/app/(interno)/cassa/valori";
import {
  andamentoSomma,
  apportiPerPersona,
  creaMovimento,
  creaSalvadanaio,
  effettoInBanca,
  eliminaMovimento,
  eliminaQuadratura,
  eliminaSalvadanaio,
  elencoMovimenti,
  erroriMovimento,
  libroCassa,
  opzioniMovimento,
  opzioniNuovoSalvadanaio,
  paginaQuadratura,
  panoramicaCassa,
  registraQuadratura,
  salvadanaioDaModificare,
  salvaMovimento,
  salvaSalvadanaio,
  schedaMovimento,
  type ApportoVisibile,
  type DatiMovimento,
  type FiltriMovimenti,
  type RigaMotore,
} from "@/server/moduli/cassa";
import { CONTATTI, OPERAZIONI, SALVADANAI, come } from "../aiuto";
import { chiudiModuli, preparaModuli, utenteDiProva, valoriAmmessi } from "./aiuto-moduli";

let pg: PGlite;
let oggi = "";

const S = SALVADANAI;
const socio = () => utenteDiProva("socio");
const admin = () => utenteDiProva("admin");

function traGiorni(giorni: number): string {
  const data = new Date(`${oggi}T12:00:00Z`);
  data.setUTCDate(data.getUTCDate() + giorni);
  return data.toISOString().slice(0, 10);
}

function filtri(f: Partial<FiltriMovimenti> = {}): FiltriMovimenti {
  return { ordina: "data", verso: "desc", pagina: 1, perPagina: 200, ...f };
}

function movimento(d: Partial<DatiMovimento> = {}): DatiMovimento {
  return { data: oggi, tipo: "versamento", salvadanaio: S.socio, descrizione: "Movimento di prova", importo: 100, fuoriBanca: false, previsto: false, ...d };
}

/** Un movimento registrato davvero: se il server lo respinge, la prova si ferma e dice perché. */
async function registra(d: Partial<DatiMovimento>): Promise<string> {
  const esito = await creaMovimento(socio(), movimento(d));
  if (!esito.ok) throw new Error(`Movimento respinto: ${JSON.stringify(esito.errori)}`);
  return esito.id;
}

beforeAll(async () => {
  ({ pg } = await preparaModuli());
  const { righe } = await come<{ oggi: string }>(pg, "admin", "select current_date::text as oggi");
  oggi = righe[0]?.oggi ?? "";
});

afterAll(chiudiModuli);

describe("i valori del codice sono quelli dei vincoli del database", () => {
  it("tipi di movimento, voci, tipi di salvadanaio, stati delle righe della banca", async () => {
    expect(await valoriAmmessi(pg, "movimenti", "tipo")).toEqual([...TIPI_MOVIMENTO].sort());
    expect(await valoriAmmessi(pg, "movimenti", "voce")).toEqual([...VOCI].sort());
    expect(await valoriAmmessi(pg, "salvadanai", "tipo")).toEqual([...TIPI_SALVADANAIO].sort());
    expect(await valoriAmmessi(pg, "righe_estratto", "stato")).toEqual([...STATI_RIGA].sort());
  });
});

describe("i conti sui dati di prova", () => {
  it("saldi dei salvadanai: la somma è il saldo della banca", async () => {
    const cassa = await panoramicaCassa(socio());
    const saldo = (id: string) => cassa.salvadanai.find((s) => s.id === id)?.saldo;
    expect(saldo(S.socio)).toBe(20000);
    expect(saldo(S.investitore)).toBe(0);
    expect(saldo(S.o1)).toBe(90000);
    expect(saldo(S.o2)).toBe(10000);
    expect(cassa.somma).toBe(120000);
    expect(cassa.avvisi).toEqual([]);
    expect(cassa.scartati).toEqual([]);
    expect(cassa.speseDiTasca).toBe(1000);
    expect(cassa.righeDaAbbinare).toBe(2);
    expect(cassa.senzaSalvadanaio).toEqual([]);
  });

  it("l'ultima quadratura torna: saldo della banca uguale alla somma dei salvadanai", async () => {
    const cassa = await panoramicaCassa(socio());
    expect(cassa.ultimaQuadratura).toMatchObject({ data: oggi, saldo_banca: 120000, somma_salvadanai: 120000, differenza: 0 });
  });

  it("stato del salvadanaio di un'operazione: budget, speso (anche di tasca), budget residuo, margine", async () => {
    const cassa = await panoramicaCassa(socio());
    const o1 = cassa.salvadanai.find((s) => s.id === S.o1);
    // Codice e nome dell'operazione, come in tutto il gestionale.
    expect(o1?.operazione_codice).toBeTruthy();
    expect(o1?.nomeVisibile).toBe(`${o1?.operazione_codice} · ${o1?.operazione_nome}`);
    expect(o1?.stato).toMatchObject({
      budget: 290000,
      bloccato: 0,
      saldo: 90000,
      speso: 51000,
      disponibile: 90000,
      budgetResiduo: 239000,
      margine: -149000,
      serveCapitale: true,
    });
    expect(cassa.salvadanai.find((s) => s.id === S.socio)?.stato).toBeNull();
  });

  it("chi ha messo cosa: spostamenti, versamenti e spese di tasca per persona e operazione", async () => {
    const { apporti } = await panoramicaCassa(socio());
    const di = (persona: string, salvadanaio: string) => apporti.find((a) => a.persona === persona && a.salvadanaio === salvadanaio);
    expect(di(CONTATTI.socio, S.o1)).toMatchObject({ spostamentiDentro: 80000, speseFuoriBanca: 1000, versamenti: 0, netto: 81000, personaNome: "Socio Esempio" });
    expect(di(CONTATTI.investitore, S.o1)).toMatchObject({ versamenti: 60000, netto: 60000, operazioneId: OPERAZIONI.o1 });
    expect(di(CONTATTI.investitore2, S.o2)).toMatchObject({ versamenti: 40000, netto: 40000 });
    expect(apporti).toHaveLength(3);
  });

  it("chi ha messo cosa per persona: le righe del motore sommate al centesimo, in ordine di nome", async () => {
    const { apporti } = await panoramicaCassa(socio());
    const totali = apportiPerPersona(apporti);
    expect(totali).toHaveLength(3);
    expect(totali.find((t) => t.persona === CONTATTI.socio)).toMatchObject({ operazioni: 1, spostamentiDentro: 80000, speseFuoriBanca: 1000, netto: 81000 });
    const nomi = totali.map((t) => t.personaNome);
    expect(nomi).toEqual([...nomi].sort((a, b) => a.localeCompare(b, "it")));

    const base: Omit<ApportoVisibile, "persona" | "personaNome" | "salvadanaio"> = {
      operazione: "op",
      operazioneId: null,
      operazioneCodice: null,
      operazioneNome: null,
      versamenti: 0,
      spostamentiDentro: 0,
      speseFuoriBanca: 0,
      restituzioni: 0,
      spostamentiFuori: 0,
      incassiFuoriBanca: 0,
      netto: 0,
    };
    const somma = apportiPerPersona([
      { ...base, persona: "b", personaNome: "Finto Bruno", salvadanaio: "s1", versamenti: 0.1, netto: 0.1 },
      { ...base, persona: "a", personaNome: "Esempio Anna", salvadanaio: "s1", versamenti: 100, netto: 100 },
      { ...base, persona: "b", personaNome: "Finto Bruno", salvadanaio: "s2", versamenti: 0.2, restituzioni: 0.05, netto: 0.15 },
    ]);
    expect(somma.map((t) => [t.persona, t.operazioni, t.versamenti, t.restituzioni, t.netto])).toEqual([
      ["a", 1, 100, 0, 100],
      ["b", 2, 0.3, 0.05, 0.25],
    ]);
  });

  it("l'effetto in banca del motore è quello calcolato dal database, movimento per movimento", async () => {
    const { righe } = await come<RigaMotore & { effetto_banca: number }>(
      pg,
      "admin",
      `select id, data::text as data, tipo, importo::float8 as importo, salvadanaio_id, verso_salvadanaio_id, contatto_id, voce,
         fuori_banca, previsto, effetto_banca::float8 as effetto_banca from public.movimenti`,
    );
    expect(righe.length).toBeGreaterThanOrEqual(7);
    for (const r of righe) expect(effettoInBanca(r), r.id).toBe(r.effetto_banca);
  });

  it("l'andamento della somma arriva al saldo di oggi", async () => {
    const pagina = await paginaQuadratura(socio(), { pagina: 1, perPagina: 20 });
    expect(pagina.somma).toBe(120000);
    expect(pagina.andamento.at(-1)).toEqual({ data: traGiorni(-44), somma: 120000 });
    expect(pagina.andamento[0]).toEqual({ data: traGiorni(-50), somma: 100000 });
    expect(pagina.storico.map((q) => q.saldo_banca)).toEqual([120000]);
    expect(pagina.daAbbinare).toEqual({ conteggio: 2, entrate: 100000, uscite: 50000 });
    expect(andamentoSomma([])).toEqual([]);
  });

  it("libro cassa: saldo progressivo, totali e chi ha messo cosa del salvadanaio", async () => {
    const libro = await libroCassa(socio(), S.o2);
    expect(libro?.voci.map((v) => v.saldo)).toEqual([40000, 10000]);
    expect(libro?.totali).toEqual({ entrate: 40000, uscite: 30000, diTasca: 0, daPagare: 0, daIncassare: 0 });
    expect(libro?.apporti.map((a) => [a.persona, a.netto])).toEqual([[CONTATTI.investitore2, 40000]]);

    const persona = await libroCassa(socio(), S.socio);
    expect(persona?.voci.map((v) => [v.movimento.tipo, v.effetto, v.saldo])).toEqual([
      ["versamento", 100000, 100000],
      ["spostamento", -80000, 20000],
    ]);

    const o1 = await libroCassa(socio(), S.o1);
    const tasca = o1?.voci.find((v) => v.movimento.fuori_banca);
    expect(tasca).toMatchObject({ effetto: 0, diTasca: 1000 });
    expect(o1?.totali.diTasca).toBe(1000);
    expect(await libroCassa(socio(), "70000000-0000-4000-8000-0000000000ff")).toBeNull();
  });
});

describe("le regole dei tipi di movimento", () => {
  const CHIUSO = "70000000-0000-4000-8000-0000000000aa";
  const salvadanai: Parameters<typeof erroriMovimento>[1] = [
    { id: S.socio, tipo: "persona", nome: "Socio Esempio", attivo: true, contatto_id: CONTATTI.socio, contatto_nome: "Socio Esempio", operazione_id: null, operazione_codice: null, operazione_nome: null, budget: null },
    { id: S.o1, tipo: "operazione", nome: "Operazione O1", attivo: true, contatto_id: null, contatto_nome: null, operazione_id: OPERAZIONI.o1, operazione_codice: "ML-001", operazione_nome: "Città Esempio - Via Finta 1", budget: 290000 },
    { id: CHIUSO, tipo: "generale", nome: "Fondo chiuso di prova", attivo: false, contatto_id: null, contatto_nome: null, operazione_id: null, operazione_codice: null, operazione_nome: null, budget: null },
  ];
  const campi = (d: Partial<DatiMovimento>, prima?: { salvadanaio: string; verso: string | null }) =>
    Object.keys(erroriMovimento(movimento({ data: "2026-03-01", ...d }), salvadanai, prima));

  it("«verso quale salvadanaio» solo per gli spostamenti, e diverso dalla partenza", () => {
    expect(campi({ tipo: "spostamento" })).toEqual(["verso"]);
    expect(campi({ tipo: "spostamento", verso: S.socio })).toEqual(["verso"]);
    expect(campi({ tipo: "versamento", verso: S.o1 })).toEqual(["verso"]);
    expect(campi({ tipo: "spostamento", verso: S.o1 })).toEqual([]);
  });

  it("la voce solo per spese e incassi, e lì è obbligatoria", () => {
    expect(campi({ tipo: "spesa", salvadanaio: S.o1 })).toEqual(["voce"]);
    expect(campi({ tipo: "incasso", salvadanaio: S.o1 })).toEqual(["voce"]);
    expect(campi({ tipo: "versamento", voce: "opere" })).toEqual(["voce"]);
    expect(campi({ tipo: "spostamento", verso: S.o1, voce: "opere" })).toEqual(["voce"]);
    expect(campi({ tipo: "spesa", salvadanaio: S.o1, voce: "opere" })).toEqual([]);
  });

  it("l'importo è sempre positivo: il segno lo dà il tipo", () => {
    expect(campi({ importo: 0 })).toEqual(["importo"]);
    expect(campi({ importo: -50 })).toEqual(["importo"]);
  });

  it("le spese di tasca solo sul salvadanaio di un'operazione e con chi le ha pagate; mai previste", () => {
    expect(campi({ tipo: "spesa", voce: "utenze", salvadanaio: S.socio, fuoriBanca: true, persona: CONTATTI.socio })).toEqual(["pagamento"]);
    expect(campi({ tipo: "spesa", voce: "utenze", salvadanaio: S.o1, fuoriBanca: true })).toEqual(["persona"]);
    expect(campi({ tipo: "spesa", voce: "utenze", salvadanaio: S.o1, fuoriBanca: true, persona: CONTATTI.socio })).toEqual([]);
    expect(campi({ tipo: "spesa", voce: "utenze", salvadanaio: S.o1, fuoriBanca: true, previsto: true, persona: CONTATTI.socio })).toEqual(["pagamento"]);
  });

  it("versamenti e restituzioni sul salvadanaio di un'operazione dicono di chi sono i soldi", () => {
    expect(campi({ tipo: "versamento", salvadanaio: S.o1 })).toEqual(["persona"]);
    expect(campi({ tipo: "restituzione", salvadanaio: S.o1 })).toEqual(["persona"]);
    expect(campi({ tipo: "versamento", salvadanaio: S.o1, persona: CONTATTI.investitore })).toEqual([]);
    expect(campi({ tipo: "versamento", salvadanaio: S.socio })).toEqual([]);
  });

  it("previsti solo spese e incassi; un salvadanaio chiuso non prende movimenti nuovi", () => {
    expect(campi({ previsto: true })).toEqual(["pagamento"]);
    expect(campi({ tipo: "spesa", salvadanaio: S.o1, voce: "opere", previsto: true })).toEqual([]);
    expect(campi({ salvadanaio: CHIUSO, persona: CONTATTI.socio })).toEqual(["salvadanaio"]);
    expect(campi({ salvadanaio: CHIUSO, persona: CONTATTI.socio }, { salvadanaio: CHIUSO, verso: null })).toEqual([]);
    expect(campi({ tipo: "spostamento", verso: CHIUSO })).toEqual(["verso"]);
    expect(campi({ salvadanaio: "70000000-0000-4000-8000-0000000000bb" })).toEqual(["salvadanaio"]);
  });

  it("il database fa valere le stesse regole anche senza il server", async () => {
    const inserisci = (tipo: TipoMovimento, salvadanaio: string, verso: string | null, voce: string | null, importo: number, contatto: string | null = null) =>
      come(
        pg,
        "admin",
        `insert into public.movimenti (data, salvadanaio_id, tipo, verso_salvadanaio_id, voce, descrizione, importo, contatto_id)
         values (current_date, $1, $2, $3, $4, 'Prova dei vincoli', $5, $6)`,
        [salvadanaio, tipo, verso, voce, importo, contatto],
      );
    expect((await inserisci("versamento", S.socio, S.o1, null, 100)).codice).toBe("23514");
    expect((await inserisci("spostamento", S.socio, null, null, 100)).codice).toBe("23514");
    expect((await inserisci("spesa", S.o1, null, null, 100)).codice).toBe("23514");
    expect((await inserisci("versamento", S.socio, null, "opere", 100)).codice).toBe("23514");
    expect((await inserisci("versamento", S.socio, null, null, -100)).codice).toBe("23514");
    expect((await inserisci("versamento", S.o1, null, null, 100)).codice).toBe("22023");
  });
});

describe("movimenti scritti dal socio", () => {
  it("una spesa registrata, letta, modificata e cancellata; l'effetto in banca segue", async () => {
    const prima = (await panoramicaCassa(socio())).somma ?? 0;
    const id = await registra({ tipo: "spesa", salvadanaio: S.o1, voce: "opere", descrizione: "Opere di prova Finta", importo: 2500, note: "Fattura di prova" });
    const scheda = await schedaMovimento(socio(), id);
    expect(scheda).toMatchObject({ tipo: "spesa", importo: 2500, effetto: -2500, voce: "opere", note: "Fattura di prova", abbinato: false, riga: null });
    expect(scheda?.salvadanaio).toMatchObject({ id: S.o1, tipo: "operazione", operazioneId: OPERAZIONI.o1 });
    expect(scheda?.creato_da_nome).toBe("Socio Esempio");
    expect((await panoramicaCassa(socio())).somma).toBe(prima - 2500);

    const salvato = await salvaMovimento(socio(), id, movimento({ tipo: "spesa", salvadanaio: S.o1, voce: "opere", descrizione: "Opere di prova Finta", importo: 3000 }));
    expect(salvato).toMatchObject({ ok: true, avviso: null });
    expect((await schedaMovimento(socio(), id))?.importo).toBe(3000);

    const respinto = await salvaMovimento(socio(), id, movimento({ tipo: "spesa", salvadanaio: S.o1, descrizione: "Senza voce", importo: 3000 }));
    expect(respinto).toEqual({ ok: false, errori: { voce: expect.any(String) } });

    expect(await eliminaMovimento(socio(), id)).toEqual({ descrizione: "Opere di prova Finta", salvadanaio: S.o1 });
    expect(await schedaMovimento(socio(), id)).toBeNull();
    await expect(eliminaMovimento(socio(), id)).rejects.toMatchObject({ codice: "non_trovato" });
    expect((await panoramicaCassa(socio())).somma).toBe(prima);
  });

  it("il versamento sul salvadanaio di una persona prende la persona del salvadanaio", async () => {
    const id = await registra({ descrizione: "Versamento di prova del socio", importo: 10 });
    expect((await schedaMovimento(socio(), id))?.contatto_id).toBe(CONTATTI.socio);
    await eliminaMovimento(socio(), id);
  });

  it("modificato dal modulo, un movimento tiene la controparte che il modulo non chiede", async () => {
    // Come lo scrive l'assistente (registra_movimento): un incasso con la persona che paga.
    const incasso = { tipo: "incasso", salvadanaio: S.o1, voce: "caparra", importo: 5000 } as const;
    const id = await registra({ ...incasso, descrizione: "Caparra di prova", persona: CONTATTI.cliente });
    expect((await schedaMovimento(socio(), id))?.contatto_id).toBe(CONTATTI.cliente);

    // Il modulo non manda la persona di un incasso: si corregge solo la descrizione e la controparte resta.
    expect(await salvaMovimento(socio(), id, movimento({ ...incasso, descrizione: "Caparra di prova Finta" }))).toMatchObject({ ok: true });
    expect(await schedaMovimento(socio(), id)).toMatchObject({ descrizione: "Caparra di prova Finta", contatto_id: CONTATTI.cliente });
    // Anche diventato una spesa dal conto.
    const spesa = movimento({ tipo: "spesa", salvadanaio: S.o1, voce: "altro", descrizione: "Spesa di prova Finta", importo: 5000 });
    expect(await salvaMovimento(socio(), id, spesa)).toMatchObject({ ok: true });
    expect((await schedaMovimento(socio(), id))?.contatto_id).toBe(CONTATTI.cliente);
    // Dove il modulo chiede la persona (chi versa nel salvadanaio di un'operazione), vale quella mandata.
    const versamento = movimento({ tipo: "versamento", salvadanaio: S.o1, descrizione: "Versamento di prova Finto", importo: 5000, persona: CONTATTI.investitore });
    expect(await salvaMovimento(socio(), id, versamento)).toMatchObject({ ok: true });
    expect((await schedaMovimento(socio(), id))?.contatto_id).toBe(CONTATTI.investitore);
    await eliminaMovimento(socio(), id);
  });

  it("una spesa non ancora pagata non tocca saldo e banca: è «bloccato»", async () => {
    const prima = (await panoramicaCassa(socio())).salvadanai.find((s) => s.id === S.o1);
    const id = await registra({ tipo: "spesa", salvadanaio: S.o1, voce: "tecnico", descrizione: "Parcella prevista di prova", importo: 4000, previsto: true });
    const dopo = (await panoramicaCassa(socio())).salvadanai.find((s) => s.id === S.o1);
    expect(dopo?.saldo).toBe(prima?.saldo);
    expect(dopo?.bloccato).toBe((prima?.bloccato ?? 0) + 4000);
    expect(dopo?.stato?.disponibile).toBe((dopo?.saldo ?? 0) - (dopo?.bloccato ?? 0));
    expect((await schedaMovimento(socio(), id))?.effetto).toBe(0);
    const previsti = await elencoMovimenti(socio(), filtri({ solo: "previsti" }));
    expect(previsti.righe.map((r) => r.id)).toContain(id);
    expect(previsti.totali.daPagare).toBeGreaterThanOrEqual(4000);
    await eliminaMovimento(socio(), id);
  });

  it("previsti: da pagare e da incassare sono due totali, perché vanno in versi opposti", async () => {
    const solo = filtri({ salvadanaio: S.o1, solo: "previsti" });
    const prima = await elencoMovimenti(socio(), solo);
    const libroPrima = await libroCassa(socio(), S.o1);
    const spesa = await registra({ tipo: "spesa", salvadanaio: S.o1, voce: "notaio", descrizione: "Rogito previsto di prova", importo: 3000, previsto: true });
    const incasso = await registra({ tipo: "incasso", salvadanaio: S.o1, voce: "vendita", descrizione: "Vendita prevista di prova", importo: 90000, previsto: true });

    const dopo = await elencoMovimenti(socio(), solo);
    expect(dopo.totali.daPagare).toBe(prima.totali.daPagare + 3000);
    expect(dopo.totali.daIncassare).toBe(prima.totali.daIncassare + 90000);
    // Non sono ancora in banca: entrate e uscite non cambiano.
    expect(dopo.totali).toMatchObject({ entrate: prima.totali.entrate, uscite: prima.totali.uscite });

    const libro = await libroCassa(socio(), S.o1);
    expect(libro?.totali.daPagare).toBe((libroPrima?.totali.daPagare ?? 0) + 3000);
    expect(libro?.totali.daIncassare).toBe((libroPrima?.totali.daIncassare ?? 0) + 90000);
    expect(libro?.totali).toMatchObject({ entrate: libroPrima?.totali.entrate, uscite: libroPrima?.totali.uscite });
    await eliminaMovimento(socio(), spesa);
    await eliminaMovimento(socio(), incasso);
  });

  it("elenco: filtri per salvadanaio, tipo, voce, periodo, testo e importo, con i totali", async () => {
    const o2 = await elencoMovimenti(socio(), filtri({ salvadanaio: S.o2 }));
    expect(o2.totale).toBe(2);
    expect(o2.totali).toEqual({ conteggio: 2, entrate: 40000, uscite: 30000, diTasca: 0, daPagare: 0, daIncassare: 0 });
    expect(o2.righe.map((r) => r.data)).toEqual([traGiorni(-44), traGiorni(-45)]);

    const crescente = await elencoMovimenti(socio(), filtri({ salvadanaio: S.o2, verso: "asc" }));
    expect(crescente.righe.map((r) => r.data)).toEqual([traGiorni(-45), traGiorni(-44)]);
    const perImporto = await elencoMovimenti(socio(), filtri({ salvadanaio: S.o2, ordina: "importo", verso: "desc" }));
    expect(perImporto.righe.map((r) => r.importo)).toEqual([40000, 30000]);

    // Lo spostamento dal socio compare anche nel salvadanaio che riceve.
    const o1 = await elencoMovimenti(socio(), filtri({ salvadanaio: S.o1, tipo: "spostamento" }));
    expect(o1.righe.map((r) => [r.salvadanaio.id, r.arrivo?.id, r.effetto])).toEqual([[S.socio, S.o1, 0]]);

    expect((await elencoMovimenti(socio(), filtri({ voce: "oneri_asta" }))).righe.map((r) => r.descrizione)).toEqual(["Saldo prezzo"]);
    expect((await elencoMovimenti(socio(), filtri({ dal: traGiorni(-47), al: traGiorni(-46) }))).totale).toBe(2);
    expect((await elencoMovimenti(socio(), filtri({ testo: "allaccio LUCE" }))).righe.map((r) => r.importo)).toEqual([1000]);
    expect((await elencoMovimenti(socio(), filtri({ testo: "30.000" }))).righe.map((r) => r.descrizione)).toEqual(["Saldo prezzo"]);
    expect((await elencoMovimenti(socio(), filtri({ testo: "100%_" }))).totale).toBe(0);

    const tasca = await elencoMovimenti(socio(), filtri({ solo: "fuori_banca" }));
    expect(tasca.righe.map((r) => r.descrizione)).toEqual(["Allaccio luce pagato di tasca"]);
    expect(tasca.totali).toMatchObject({ diTasca: 1000, entrate: 0, uscite: 0 });

    const pagina = await elencoMovimenti(socio(), filtri({ perPagina: 3, pagina: 2 }));
    expect(pagina.righe).toHaveLength(3);
    expect(pagina.totale).toBeGreaterThanOrEqual(7);
  });

  it("le tendine: salvadanai a gruppi e le persone che mettono o ricevono soldi", async () => {
    const opzioni = await opzioniMovimento(socio());
    expect(opzioni.salvadanai.map((s) => s.id)).toEqual(expect.arrayContaining([S.socio, S.investitore, S.o1, S.o2]));
    expect(opzioni.salvadanai[0]?.tipo).toBe("operazione");
    const persone = opzioni.persone.map((p) => p.id);
    expect(persone).toEqual(expect.arrayContaining([CONTATTI.socio, CONTATTI.investitore, CONTATTI.investitore2]));
    expect(persone).not.toContain(CONTATTI.impresa);
  });
});

describe("salvadanai", () => {
  it("uno per persona, uno per operazione, nomi diversi", async () => {
    expect(await creaSalvadanaio(socio(), { tipo: "persona", persona: CONTATTI.socio })).toEqual({ ok: false, errori: { persona: expect.stringContaining("Socio Esempio") } });
    expect(await creaSalvadanaio(socio(), { tipo: "operazione", operazione: OPERAZIONI.o1 })).toEqual({ ok: false, errori: { operazione: expect.any(String) } });
    expect(await creaSalvadanaio(socio(), { tipo: "generale", nome: "operazione o1" })).toEqual({ ok: false, errori: { nome: expect.any(String) } });
    expect(await creaSalvadanaio(socio(), { tipo: "generale" })).toEqual({ ok: false, errori: { nome: expect.any(String) } });
    const opzioni = await opzioniNuovoSalvadanaio(socio());
    expect(opzioni.persone.map((p) => p.id)).toContain(CONTATTI.investitore2);
    expect(opzioni.persone.map((p) => p.id)).not.toContain(CONTATTI.socio);
    expect(opzioni.operazioni).toEqual([]);
  });

  it("un salvadanaio di persona nuovo prende il nome dalla rubrica", async () => {
    const esito = await creaSalvadanaio(socio(), { tipo: "persona", persona: CONTATTI.investitore2 });
    expect(esito).toMatchObject({ ok: true, nome: "Investitrice Due Esempio" });
    if (!esito.ok) return;
    expect(await salvadanaioDaModificare(socio(), esito.id)).toMatchObject({ tipo: "persona", contatto_id: CONTATTI.investitore2, movimenti: 0 });
    expect(await eliminaSalvadanaio(socio(), esito.id)).toEqual({ nome: "Investitrice Due Esempio" });
  });

  it("un fondo generale: chiuso non prende movimenti, con movimenti non si cancella", async () => {
    const esito = await creaSalvadanaio(socio(), { tipo: "generale", nome: "Spese della banca Esempio", budget: 5000, note: "Commissioni" });
    expect(esito).toMatchObject({ ok: true });
    if (!esito.ok) return;
    const fondo = await salvadanaioDaModificare(socio(), esito.id);
    expect(fondo).toMatchObject({ tipo: "generale", budget: null, attivo: true, note: "Commissioni" });

    const id = await registra({ tipo: "spesa", salvadanaio: esito.id, voce: "altro", descrizione: "Commissione di prova", importo: 2 });
    await expect(eliminaSalvadanaio(socio(), esito.id)).rejects.toMatchObject({ codice: "regola" });

    expect(await salvaSalvadanaio(socio(), esito.id, { nome: "Spese della banca Esempio", attivo: false })).toMatchObject({ ok: true });
    const chiuso = await creaMovimento(socio(), movimento({ tipo: "spesa", salvadanaio: esito.id, voce: "altro", descrizione: "Dopo la chiusura", importo: 2 }));
    expect(chiuso).toEqual({ ok: false, errori: { salvadanaio: expect.stringContaining("chiuso") } });
    // Il movimento che c'era già si può ancora correggere.
    const corretto = await salvaMovimento(socio(), id, movimento({ tipo: "spesa", salvadanaio: esito.id, voce: "altro", descrizione: "Commissione di prova", importo: 3 }));
    expect(corretto).toMatchObject({ ok: true });

    expect(await salvaSalvadanaio(socio(), esito.id, { nome: "Operazione O2", attivo: true })).toEqual({ ok: false, errori: { nome: expect.any(String) } });
    await eliminaMovimento(socio(), id);
    expect(await eliminaSalvadanaio(socio(), esito.id)).toEqual({ nome: "Spese della banca Esempio" });
  });

  it("il budget si cambia solo sui salvadanai delle operazioni", async () => {
    expect(await salvaSalvadanaio(socio(), S.o2, { nome: "Operazione O2", budget: 210000, attivo: true })).toMatchObject({ ok: true });
    const o2 = (await panoramicaCassa(socio())).salvadanai.find((s) => s.id === S.o2);
    expect(o2?.stato?.budget).toBe(210000);
    expect(await salvaSalvadanaio(socio(), S.o2, { nome: "Operazione O2", budget: 200000, attivo: true })).toMatchObject({ ok: true });
  });
});

describe("quadratura", () => {
  it("il controllo fotografa la somma dei salvadanai e dice la differenza", async () => {
    const somma = (await panoramicaCassa(socio())).somma ?? 0;
    const esito = await registraQuadratura(socio(), { data: oggi, saldoBanca: somma + 50, note: "Controllo di prova" });
    expect(esito).toMatchObject({ data: oggi, saldoBanca: somma + 50, sommaSalvadanai: somma, differenza: 50, avvisi: [] });
    const pagina = await paginaQuadratura(socio(), { pagina: 1, perPagina: 1 });
    expect(pagina.totale).toBe(2);
    expect(pagina.storico).toHaveLength(1);
    expect(pagina.ultima?.id).toBe(esito.id);
    // Sfogliando lo storico, l'ultimo controllo in alto resta lo stesso.
    const seconda = await paginaQuadratura(socio(), { pagina: 2, perPagina: 1 });
    expect(seconda.storico.map((q) => q.id)).not.toContain(esito.id);
    expect(seconda.ultima?.id).toBe(esito.id);
    expect(await eliminaQuadratura(socio(), esito.id)).toEqual({ data: oggi });
    await expect(eliminaQuadratura(socio(), esito.id)).rejects.toMatchObject({ codice: "non_trovato" });
  });

  it("a una data passata conta solo quello che c'era allora; nel futuro non si controlla", async () => {
    const esito = await registraQuadratura(socio(), { data: traGiorni(-49), saldoBanca: 100000 });
    expect(esito).toMatchObject({ sommaSalvadanai: 100000, differenza: 0 });
    await eliminaQuadratura(socio(), esito.id);
    await expect(registraQuadratura(socio(), { data: traGiorni(5), saldoBanca: 1 })).rejects.toMatchObject({ codice: "regola" });
  });
});

describe("chi vede la cassa", () => {
  it("amministratore e soci con la seconda verifica vedono e scrivono", async () => {
    const cassa = await panoramicaCassa(admin());
    expect(cassa.salvadanai.length).toBeGreaterThanOrEqual(4);
    expect(cassa.somma).toBe((await panoramicaCassa(socio())).somma);
  });

  it.each([
    ["socio senza seconda verifica", () => utenteDiProva("socio", { aal: "aal1" })],
    ["collaboratore", () => utenteDiProva("tecnico")],
    ["investitore", () => utenteDiProva("investitore")],
    ["cliente", () => utenteDiProva("cliente")],
    ["socio disattivato", () => utenteDiProva("disattivato")],
  ])("%s: nessun salvadanaio, nessun movimento, nessuna scrittura", async (_chi, utente) => {
    const u = utente();
    const cassa = await panoramicaCassa(u);
    expect(cassa.salvadanai).toEqual([]);
    expect(cassa.somma).toBe(0);
    expect(cassa.ultimaQuadratura).toBeNull();
    expect((await paginaQuadratura(u, { pagina: 1, perPagina: 5 })).ultima).toBeNull();
    expect((await elencoMovimenti(u, filtri())).totale).toBe(0);
    expect(await libroCassa(u, S.o1)).toBeNull();
    expect((await opzioniMovimento(u)).salvadanai).toEqual([]);
    expect(await creaMovimento(u, movimento())).toEqual({ ok: false, errori: { salvadanaio: expect.any(String) } });
    await expect(registraQuadratura(u, { data: oggi, saldoBanca: 1 })).rejects.toMatchObject({ codice: "permesso" });
    await expect(creaSalvadanaio(u, { tipo: "generale", nome: "Fondo di un estraneo" })).rejects.toMatchObject({ codice: "permesso" });
    await expect(eliminaSalvadanaio(u, S.investitore)).rejects.toMatchObject({ codice: "non_trovato" });
    const { righe } = await come<{ id: string }>(pg, "admin", "select id from public.quadrature limit 1");
    await expect(eliminaQuadratura(u, righe[0]?.id ?? "")).rejects.toMatchObject({ codice: "non_trovato" });
  });
});
