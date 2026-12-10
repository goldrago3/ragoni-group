// Prove della scheda immobile (src/server/moduli/immobili.ts) sul database di prova: che cosa
// legge chi apre la scheda (annuncio, lotto, operazione, collegati, calcoli, check list,
// sopralluoghi), i dati dell'immobile con i loro doppioni, le Note mie che scrive solo
// l'amministratore dal gestionale, la check list a sezioni e che collaboratori, investitori,
// clienti e interni senza seconda verifica non leggono né scrivono niente. Le prove che
// scrivono usano immobili loro, in comuni inventati: l'ordine delle prove non conta.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { PGlite } from "@electric-sql/pglite";
import { FONTI_MAX, SEZIONI, STATI_VOCE, TIPOLOGIE, VOCI_TIPICHE, type Sezione } from "@/app/(interno)/immobili/valori";
import { formatoDataOra } from "@/lib/formato";
import type { Utente } from "@/server/contesto";
import {
  aggiungiVoce,
  aggiungiVociTipiche,
  beneBreve,
  cambiaStatoVoce,
  eliminaVoce,
  idDaCodice,
  leggiBene,
  leggiImmobile,
  leggiVoce,
  modificaImmobile,
  modificaVoce,
  salvaNoteMie,
  type DatiImmobile,
} from "@/server/moduli/immobili";
import { BENI, CONTATTI, come, comeEConferma } from "../aiuto";
import { chiudiModuli, preparaModuli, utenteDiProva, valoriAmmessi } from "./aiuto-moduli";

let pg: PGlite;
let oggi = "";
let codiceMercato = "";
let voceOperazione = "";

const socio = () => utenteDiProva("socio");
const admin = () => utenteDiProva("admin");

/** Chi non deve vedere la scheda: collaboratori, investitori, clienti, interni senza MFA. */
const ESCLUSI: [string, () => Utente][] = [
  ["tecnico del cantiere A", () => utenteDiProva("tecnico")],
  ["direttore dei lavori", () => utenteDiProva("direttore")],
  ["impresa", () => utenteDiProva("impresa")],
  ["tecnico del cantiere B", () => utenteDiProva("tecnico_b")],
  ["investitore", () => utenteDiProva("investitore")],
  ["investitrice", () => utenteDiProva("investitore2")],
  ["cliente", () => utenteDiProva("cliente")],
  ["cliente due", () => utenteDiProva("cliente2")],
  ["socio disattivato", () => utenteDiProva("disattivato")],
  ["persona senza profilo", () => utenteDiProva("estraneo")],
  ["socio senza seconda verifica", () => utenteDiProva("socio", { aal: "aal1" })],
  ["amministratore senza seconda verifica", () => utenteDiProva("admin", { aal: "aal1" })],
];

/** Un immobile nuovo, inserito dal socio come farebbe il modulo «Nuovo annuncio». */
async function nuovoBene(comune: string, via: string, civico: string, altro: { link?: string; canale?: string } = {}) {
  const esito = await comeEConferma(
    pg,
    "socio",
    "insert into public.beni (canale, comune, via, civico, link) values ($1, $2, $3, $4, $5) returning id, codice",
    [altro.canale ?? "mercato", comune, via, civico, altro.link ?? null],
  );
  const riga = esito.rows[0] as { id: string; codice: string } | undefined;
  if (!riga) throw new Error("Immobile di prova non creato");
  return riga;
}

async function beneNelDb(id: string) {
  const { righe } = await come<{ nome: string; note_mie: string | null; zona: string | null; fonte_max: string | null; max_il: string | null }>(
    pg,
    "admin",
    `select b.nome, r.note_mie, b.zona, r.fonte_max, r.max_aggiornato_il::text as max_il
     from public.beni b left join public.beni_riservati r on r.id = b.id where b.id = $1`,
    [id],
  );
  return righe[0];
}

async function quanteVoci(beneId: string): Promise<number> {
  const { righe } = await come<{ n: number }>(pg, "admin", "select count(*)::int as n from public.checklist_voci where bene_id = $1", [beneId]);
  return righe[0]?.n ?? -1;
}

beforeAll(async () => {
  ({ pg } = await preparaModuli());
  const { righe } = await come<{ oggi: string; codice: string; voce: string }>(
    pg,
    "admin",
    `select current_date::text as oggi,
       (select codice from public.beni where id = $1) as codice,
       (select id::text from public.checklist_voci where bene_id = $2 and voce = 'Visura catastale') as voce`,
    [BENI.mercato, BENI.operazione],
  );
  oggi = righe[0]?.oggi ?? "";
  codiceMercato = righe[0]?.codice ?? "";
  voceOperazione = righe[0]?.voce ?? "";
});
afterAll(chiudiModuli);

describe("Scheda: che cosa si legge", () => {
  it("immobile del mercato libero: dati, annuncio con contatto, collegati, calcoli e sopralluoghi", async () => {
    const scheda = await leggiImmobile(socio(), BENI.mercato);
    expect(scheda).not.toBeNull();
    if (!scheda) return;
    expect(scheda.bene).toMatchObject({
      id: BENI.mercato,
      codice: codiceMercato,
      nome: "Città Esempio - Via delle Prove 1 (Centro)",
      canale: "mercato",
      comune: "Città Esempio",
      zona: "Centro",
      mqCommerciali: 90,
      mqNetti: null,
      rendita: 800,
      link: "https://annunci.esempio.test/1",
      noteMie: null,
    });
    expect(codiceMercato).toMatch(/^ML-[0-9]{3,}$/);
    expect(scheda.annuncio).toMatchObject({
      stato: "da_offrire",
      struttura: "acquisto",
      categoria: "fraz",
      prezzoRichiesto: 250_000,
      prossimaMossa: "Mandare offerta",
      motivo: null,
      archiviatoIl: null,
      contatto: { id: CONTATTI.agente, nome: "Agente Immaginario", telefono: "+39 000 0000003" },
    });
    expect(scheda.lotto).toBeNull();
    expect(scheda.operazione).toBeNull();
    expect(scheda.cantieri).toEqual([]);
    expect(scheda.collegati).toEqual([expect.objectContaining({ contattoId: CONTATTI.agente, nome: "Agente Immaginario", ruolo: "agente" })]);
    expect(scheda.calcoli).toEqual([
      expect.objectContaining({ tipo: "preventivo", versione: 1, esito: "borderline", offertaMax: 210_000, prezzoLimite: 230_000, parametriEsempio: false }),
    ]);
    expect(scheda.sopralluoghi).toEqual([
      expect.objectContaining({ note: "Luce buona, bagno da rifare.", verifiche: 1, daGuardare: 0, inCorso: false, fine: null }),
    ]);
    expect(scheda.checklist).toEqual([]);
  });

  it("sopralluoghi: quello in corso si riconosce, dei conclusi c'è l'ora di fine", async () => {
    const bene = await nuovoBene("Città Esempio", "Via dei Sopralluoghi Finti", "3");
    await comeEConferma(
      pg,
      "socio",
      `insert into public.sopralluoghi (bene_id, quando, fine, giudizio, note) values
         ($1, '2026-12-01 09:30+01', '2026-12-01 11:00+01', 'promosso', 'Concluso di prova'),
         ($1, '2026-12-05 15:00+01', null, null, 'Scritto a cose fatte')`,
      [bene.id],
    );
    await comeEConferma(pg, "socio", "insert into public.sopralluoghi (bene_id, quando, in_corso, note) values ($1, '2026-12-09 10:00+01', true, 'In corso di prova')", [bene.id]);
    const scheda = await leggiImmobile(socio(), bene.id);
    // L'ora di fine si legge come la legge la scheda: a Roma.
    const voci = (scheda?.sopralluoghi ?? []).map((s) => ({ note: s.note, inCorso: s.inCorso, fine: s.fine === null ? null : formatoDataOra(s.fine) }));
    expect(voci).toEqual([
      { note: "In corso di prova", inCorso: true, fine: null },
      { note: "Scritto a cose fatte", inCorso: false, fine: null },
      { note: "Concluso di prova", inCorso: false, fine: "01/12/2026, 11:00" },
    ]);
  });

  it("lotto d'asta: la sezione Asta in sola lettura, senza annuncio", async () => {
    const scheda = await leggiImmobile(admin(), BENI.asta);
    expect(scheda?.bene.codice).toMatch(/^AS-[0-9]{3,}$/);
    expect(scheda?.annuncio).toBeNull();
    expect(scheda?.lotto).toMatchObject({
      tribunale: "Tribunale Esempio",
      rge: "1/2026",
      numeroLotto: "1",
      delegato: "Avvocato Delegato Esempio",
      esperimento: 1,
      prezzoBase: 100_000,
      offertaMinima: 75_000,
      censimento: "promosso",
      stato: "da_studiare",
    });
  });

  it("immobile in operazione: operazione, cantiere e check list nell'ordine delle sezioni", async () => {
    const scheda = await leggiImmobile(socio(), BENI.operazione);
    expect(scheda?.operazione).toMatchObject({ stato: "in_lavori" });
    expect(scheda?.cantieri).toHaveLength(1);
    expect(scheda?.checklist.map((v) => [v.sezione, v.voce, v.stato])).toEqual([
      ["catasto", "Visura catastale", "ricevuto"],
      ["urbanistica", "Ultimo titolo edilizio", "richiesto"],
    ]);
  });

  it("dal codice breve all'id; codice e nome per le pagine piccole", async () => {
    expect(await idDaCodice(socio(), codiceMercato)).toBe(BENI.mercato);
    expect(await idDaCodice(socio(), "ML-999999")).toBeNull();
    expect(await beneBreve(admin(), BENI.mercato)).toEqual({ id: BENI.mercato, codice: codiceMercato, nome: "Città Esempio - Via delle Prove 1 (Centro)" });
    expect((await leggiBene(socio(), BENI.operazione))?.nome).toBe("Borgo Finto - Piazza Inventata 3");
    expect(await leggiImmobile(socio(), "20000000-0000-4000-8000-0000000000ff")).toBeNull();
  });

  it.each(ESCLUSI)("%s: nessuna scheda, nessun dato, nessuna voce", async (_chi, utente) => {
    for (const bene of [BENI.mercato, BENI.asta, BENI.operazione, BENI.clienteA, BENI.clienteB]) {
      expect(await leggiImmobile(utente(), bene)).toBeNull();
      expect(await leggiBene(utente(), bene)).toBeNull();
      expect(await beneBreve(utente(), bene)).toBeNull();
    }
    expect(await idDaCodice(utente(), codiceMercato)).toBeNull();
    expect(await leggiVoce(utente(), voceOperazione)).toBeNull();
  });
});

describe("Dati dell'immobile", () => {
  const COMUNE = "Paese della Scheda Prova";
  const tutti = (d: Partial<DatiImmobile> = {}): DatiImmobile => ({
    comune: COMUNE,
    via: "Via Modifica",
    civico: "1",
    interno: "Int. 3",
    zona: "Nuova",
    provincia: "Provincia Finta",
    cap: "00000",
    tipologia: "appartamento",
    piano: "2",
    mqCommerciali: 85.5,
    mqNetti: 70,
    mqBalconi: 6,
    mqLordi: 95,
    mqGiardino: 0,
    unitaIniziali: 1,
    foglio: "12",
    particella: "345",
    subalterno: "6",
    categoriaCatastale: "A/2",
    rendita: 650.5,
    occupazione: "libero_al_rogito",
    link: "https://www.annunci.esempio.test/modifica-1?utm_source=prova",
    offertaMax: 180_000,
    prezzoLimite: 195_000,
    ...d,
  });

  it("si salvano tutti i campi; il nome lo ricompone il database, il link si pulisce", async () => {
    const bene = await nuovoBene(COMUNE, "Via Modifica", "1");
    const esito = await modificaImmobile(socio(), bene.id, tutti());
    expect(esito).toEqual({ codice: bene.codice, nome: "Paese della Scheda Prova - Via Modifica 1 Int. 3 (Nuova)" });
    expect(await leggiBene(socio(), bene.id)).toMatchObject({
      interno: "Int. 3",
      zona: "Nuova",
      provincia: "Provincia Finta",
      cap: "00000",
      tipologia: "appartamento",
      piano: "2",
      mqCommerciali: 85.5,
      mqNetti: 70,
      mqBalconi: 6,
      mqLordi: 95,
      mqGiardino: 0,
      unitaIniziali: 1,
      foglio: "12",
      particella: "345",
      subalterno: "6",
      categoriaCatastale: "A/2",
      rendita: 650.5,
      occupazione: "libero_al_rogito",
      link: "https://annunci.esempio.test/modifica-1",
      offertaMax: 180_000,
      prezzoLimite: 195_000,
      fonteMax: "manuale",
    });
    expect((await beneNelDb(bene.id))?.max_il).not.toBeNull();
  });

  it("max e limite scritti a mano solo se cambiano: altrimenti restano quelli del calcolo", async () => {
    const bene = await nuovoBene(COMUNE, "Via Modifica", "2");
    await modificaImmobile(socio(), bene.id, tutti({ civico: "2", link: undefined }));
    await comeEConferma(
      pg,
      "socio",
      `insert into public.beni_riservati (id, fonte_max, max_aggiornato_il) values ($1, 'calcolo', now() - interval '30 days')
       on conflict (id) do update set fonte_max = excluded.fonte_max, max_aggiornato_il = excluded.max_aggiornato_il`,
      [bene.id],
    );
    const prima = await beneNelDb(bene.id);
    await modificaImmobile(socio(), bene.id, tutti({ civico: "2", link: undefined, piano: "3", zona: "Altra" }));
    expect(await beneNelDb(bene.id)).toMatchObject({ zona: "Altra", fonte_max: "calcolo", max_il: prima?.max_il });
    expect(prima?.max_il).toBeTruthy();

    await modificaImmobile(socio(), bene.id, tutti({ civico: "2", link: undefined, offertaMax: 170_000 }));
    expect((await beneNelDb(bene.id))?.fonte_max).toBe("manuale");
  });

  it("i campi lasciati vuoti si svuotano, anche max e limite", async () => {
    const bene = await nuovoBene(COMUNE, "Via Modifica", "3");
    await modificaImmobile(socio(), bene.id, tutti({ civico: "3", link: undefined }));
    const esito = await modificaImmobile(socio(), bene.id, { comune: COMUNE, via: "Via Modifica", civico: "3" });
    expect(esito.nome).toBe("Paese della Scheda Prova - Via Modifica 3");
    expect(await leggiBene(socio(), bene.id)).toMatchObject({
      interno: null,
      zona: null,
      tipologia: null,
      mqCommerciali: null,
      categoriaCatastale: null,
      rendita: null,
      occupazione: null,
      link: null,
      offertaMax: null,
      prezzoLimite: null,
      fonteMax: null,
    });
  });

  it("doppioni: stesso indirizzo o stesso link di un altro immobile", async () => {
    const primo = await nuovoBene(COMUNE, "Via Doppia", "1");
    const secondo = await nuovoBene(COMUNE, "Via Doppia", "2");
    await expect(modificaImmobile(socio(), secondo.id, { comune: COMUNE, via: "Via Doppia", civico: "1" })).rejects.toMatchObject({
      codice: "doppione",
      message: `C'è già un immobile a questo indirizzo: ${primo.codice}.`,
    });
    await expect(
      modificaImmobile(socio(), secondo.id, { comune: COMUNE, via: "Via Doppia", civico: "2", link: "https://www.annunci.esempio.test/1?fbclid=prova" }),
    ).rejects.toMatchObject({ codice: "doppione", message: `Questo link è già dell'immobile ${codiceMercato}.` });
    // Il proprio indirizzo e il proprio link non sono un doppione.
    await expect(modificaImmobile(socio(), primo.id, { comune: COMUNE, via: "Via Doppia", civico: "1" })).resolves.toMatchObject({ codice: primo.codice });
    expect((await beneNelDb(secondo.id))?.nome).toBe("Paese della Scheda Prova - Via Doppia 2");
  });

  it("regole e vincoli: limite sotto il max, link non valido, categoria catastale sbagliata", async () => {
    const bene = await nuovoBene(COMUNE, "Via Regole", "1");
    const base = { comune: COMUNE, via: "Via Regole", civico: "1" };
    await expect(modificaImmobile(socio(), bene.id, { ...base, offertaMax: 200_000, prezzoLimite: 190_000 })).rejects.toMatchObject({ codice: "regola" });
    await expect(modificaImmobile(socio(), bene.id, { ...base, link: "non è un link" })).rejects.toMatchObject({ codice: "vincolo" });
    await expect(modificaImmobile(socio(), bene.id, { ...base, categoriaCatastale: "Z/99" })).rejects.toMatchObject({ codice: "vincolo" });
    await expect(modificaImmobile(socio(), bene.id, { ...base, cap: "123" })).rejects.toMatchObject({ codice: "vincolo" });
    expect(await leggiBene(socio(), bene.id)).toMatchObject({ offertaMax: null, link: null, categoriaCatastale: null, cap: null });
  });

  it("chi non è interno non modifica, nemmeno l'immobile del suo cantiere", async () => {
    const dati = { comune: "Città Esempio", via: "Viale dei Clienti", civico: "4", zona: "Cambiata" };
    for (const [chi, utente] of ESCLUSI) {
      await expect(modificaImmobile(utente(), BENI.clienteA, dati), chi).rejects.toMatchObject({ codice: "non_trovato" });
      await expect(modificaImmobile(utente(), BENI.mercato, { comune: "Città Esempio", via: "Via delle Prove", civico: "1" }), chi).rejects.toMatchObject({
        codice: "non_trovato",
      });
    }
    expect((await beneNelDb(BENI.clienteA))?.zona).toBe("Semicentro");
    expect((await beneNelDb(BENI.mercato))?.zona).toBe("Centro");
  });
});

describe("Note mie: solo l'amministratore, dal gestionale", () => {
  it("l'amministratore scrive e svuota; i soci le leggono", async () => {
    const bene = await nuovoBene("Paese delle Note", "Via Mia", "1");
    await salvaNoteMie(admin(), bene.id, "  Trattare solo sotto i 180 mila.  ");
    expect((await leggiBene(socio(), bene.id))?.noteMie).toBe("Trattare solo sotto i 180 mila.");
    // Il socio che salva i dati dell'immobile non tocca le Note mie.
    await modificaImmobile(socio(), bene.id, { comune: "Paese delle Note", via: "Via Mia", civico: "1", zona: "Nord" });
    expect((await beneNelDb(bene.id))?.note_mie).toBe("Trattare solo sotto i 180 mila.");
    await salvaNoteMie(admin(), bene.id, "   ");
    expect((await beneNelDb(bene.id))?.note_mie).toBeNull();
  });

  it("socio, Claude (canale mcp) e amministratore senza seconda verifica: respinti", async () => {
    const bene = await nuovoBene("Paese delle Note", "Via Mia", "2");
    await salvaNoteMie(admin(), bene.id, "Nota dell'amministratore.");
    await expect(salvaNoteMie(socio(), bene.id, "Nota del socio.")).rejects.toMatchObject({ codice: "permesso" });
    await expect(salvaNoteMie(utenteDiProva("admin", { canale: "mcp" }), bene.id, "Nota da Claude.")).rejects.toMatchObject({ codice: "permesso" });
    await expect(salvaNoteMie(utenteDiProva("admin", { aal: "aal1" }), bene.id, "Nota senza MFA.")).rejects.toMatchObject({ codice: "non_trovato" });
    // Anche scrivendo direttamente nel database il socio è respinto dal trigger.
    const diretto = await come(pg, "socio", "update public.beni_riservati set note_mie = 'Nota del socio.' where id = $1", [bene.id]);
    expect(diretto.codice).toBe("42501");
    // Né cancellando la riga dei dati riservati: nessuno la cancella a mano.
    const cancellata = await come(pg, "socio", "delete from public.beni_riservati where id = $1", [bene.id]);
    expect(cancellata.codice).toBe("42501");
    expect((await beneNelDb(bene.id))?.note_mie).toBe("Nota dell'amministratore.");
  });
});

describe("Check list documentale", () => {
  const COMUNE = "Paese della Lista";

  it("voci a mano in fondo alla sezione; la stessa voce due volte è un doppione", async () => {
    const bene = await nuovoBene(COMUNE, "Via Voce", "1");
    const prima = await aggiungiVoce(socio(), bene.id, "catasto", { voce: "Planimetria catastale", stato: "da_chiedere" });
    await aggiungiVoce(socio(), bene.id, "catasto", { voce: "Visura storica", stato: "richiesto", data: "2026-11-30", fornitore: "Venditore", note: "Chiesta per email." });
    await aggiungiVoce(socio(), bene.id, "urbanistica", { voce: "Visura storica", stato: "da_chiedere" });
    await expect(aggiungiVoce(socio(), bene.id, "catasto", { voce: "Planimetria catastale", stato: "ricevuto" })).rejects.toMatchObject({
      codice: "doppione",
      message: "La voce «Planimetria catastale» c'è già in questa sezione.",
    });
    const scheda = await leggiImmobile(socio(), bene.id);
    expect(scheda?.checklist.map((v) => [v.sezione, v.voce, v.posizione])).toEqual([
      ["catasto", "Planimetria catastale", 1],
      ["catasto", "Visura storica", 2],
      ["urbanistica", "Visura storica", 1],
    ]);
    expect(scheda?.checklist[1]).toMatchObject({ stato: "richiesto", data: "2026-11-30", fornitore: "Venditore", note: "Chiesta per email." });
    expect(await leggiVoce(admin(), prima.id)).toMatchObject({ beneId: bene.id, codice: bene.codice, voce: "Planimetria catastale", sezione: "catasto" });
  });

  it("voci tipiche: in coda, senza doppioni, e il comando si può ripetere", async () => {
    const bene = await nuovoBene(COMUNE, "Via Voce", "2");
    await aggiungiVoce(socio(), bene.id, "catasto", { voce: "Planimetria catastale", stato: "ricevuto" });
    const catasto = await aggiungiVociTipiche(socio(), bene.id, "catasto");
    expect(catasto.aggiunte).toBe(VOCI_TIPICHE.catasto.length - 1);
    expect(await aggiungiVociTipiche(socio(), bene.id, "catasto")).toEqual({ aggiunte: 0 });

    const tutte = await aggiungiVociTipiche(admin(), bene.id);
    const totale = SEZIONI.reduce((n, s) => n + VOCI_TIPICHE[s].length, 0);
    expect(tutte.aggiunte).toBe(totale - VOCI_TIPICHE.catasto.length);
    expect(await quanteVoci(bene.id)).toBe(totale);

    const voci = (await leggiImmobile(socio(), bene.id))?.checklist ?? [];
    // La voce scritta a mano resta com'era, prima delle tipiche.
    expect(voci[0]).toMatchObject({ sezione: "catasto", voce: "Planimetria catastale", stato: "ricevuto", posizione: 1 });
    expect(voci.filter((v) => v.sezione === "catasto").map((v) => v.voce)).toEqual([
      "Planimetria catastale",
      ...VOCI_TIPICHE.catasto.filter((v) => v !== "Planimetria catastale"),
    ]);
    const ordineSezioni = [...new Set(voci.map((v) => v.sezione))];
    expect(ordineSezioni).toEqual([...SEZIONI]);
    expect(voci.filter((v) => v.sezione !== "catasto").every((v) => v.stato === "da_chiedere" && v.data === null)).toBe(true);
  });

  it("cambio rapido di stato: la data diventa oggi, tranne tornando a «Da chiedere»", async () => {
    const bene = await nuovoBene(COMUNE, "Via Voce", "3");
    const { id } = await aggiungiVoce(socio(), bene.id, "condominio", { voce: "Regolamento di condominio", stato: "da_chiedere" });
    expect(await cambiaStatoVoce(socio(), id, "richiesto", oggi)).toEqual({ beneId: bene.id, voce: "Regolamento di condominio" });
    expect(await leggiVoce(socio(), id)).toMatchObject({ stato: "richiesto", data: oggi });

    await modificaVoce(socio(), id, { voce: "Regolamento di condominio", stato: "ricevuto", data: "2026-10-01" });
    await cambiaStatoVoce(socio(), id, "da_chiedere", oggi);
    expect(await leggiVoce(socio(), id)).toMatchObject({ stato: "da_chiedere", data: "2026-10-01" });
    await cambiaStatoVoce(admin(), id, "problema", oggi);
    expect(await leggiVoce(socio(), id)).toMatchObject({ stato: "problema", data: oggi });
  });

  it("modifica: il documento collegato dev'essere di questo immobile", async () => {
    const bene = await nuovoBene(COMUNE, "Via Voce", "4");
    const { id } = await aggiungiVoce(socio(), bene.id, "catasto", { voce: "Visura catastale", stato: "richiesto" });
    const altrui = await come<{ id: string }>(pg, "admin", "select id from public.documenti where bene_id = $1", [BENI.mercato]);
    const documentoAltrui = altrui.righe[0]?.id ?? "";
    expect(documentoAltrui).not.toBe("");
    await expect(modificaVoce(socio(), id, { voce: "Visura catastale", stato: "ricevuto", documentoId: documentoAltrui })).rejects.toMatchObject({
      codice: "vincolo",
    });
    await expect(aggiungiVoce(socio(), bene.id, "fiscale", { voce: "Bozza del preliminare", stato: "ricevuto", documentoId: documentoAltrui })).rejects.toMatchObject({
      codice: "vincolo",
    });

    const proprio = await comeEConferma(
      pg,
      "socio",
      `insert into public.documenti (titolo, tipo, percorso, nome_file, mime, dimensione, impronta, bene_id)
       values ('Visura di prova', 'visura', 'beni/prova-lista/visura.pdf', 'visura.pdf', 'application/pdf', 1000, repeat('9', 64), $1)
       returning id`,
      [bene.id],
    );
    const documento = (proprio.rows[0] as { id: string } | undefined)?.id ?? "";
    await modificaVoce(socio(), id, { voce: "Visura catastale aggiornata", stato: "verificato", data: "2026-12-01", fornitore: "Geometra", documentoId: documento, note: "Conforme." });
    expect(await leggiVoce(socio(), id)).toMatchObject({
      voce: "Visura catastale aggiornata",
      stato: "verificato",
      data: "2026-12-01",
      fornitore: "Geometra",
      documentoId: documento,
      documentoTitolo: "Visura di prova",
      note: "Conforme.",
    });
    // Rinominarla come un'altra voce della stessa sezione è un doppione.
    await aggiungiVoce(socio(), bene.id, "catasto", { voce: "Estratto di mappa", stato: "da_chiedere" });
    await expect(modificaVoce(socio(), id, { voce: "Estratto di mappa", stato: "verificato" })).rejects.toMatchObject({ codice: "doppione" });
  });

  it("si toglie una voce; dopo non c'è più", async () => {
    const bene = await nuovoBene(COMUNE, "Via Voce", "5");
    const { id } = await aggiungiVoce(socio(), bene.id, "impianti", { voce: "Libretto della caldaia", stato: "da_chiedere" });
    expect(await eliminaVoce(socio(), id)).toEqual({ beneId: bene.id, voce: "Libretto della caldaia" });
    expect(await leggiVoce(socio(), id)).toBeNull();
    await expect(eliminaVoce(socio(), id)).rejects.toMatchObject({ codice: "non_trovato" });
    await expect(cambiaStatoVoce(socio(), id, "ricevuto", oggi)).rejects.toMatchObject({ codice: "non_trovato" });
  });

  it.each(ESCLUSI)("%s: non aggiunge, non cambia, non toglie voci", async (_chi, utente) => {
    const dati = { voce: "Voce non ammessa", stato: "da_chiedere" as const };
    for (const bene of [BENI.clienteA, BENI.operazione]) {
      await expect(aggiungiVoce(utente(), bene, "catasto", dati)).rejects.toMatchObject({ codice: expect.stringMatching(/^(permesso|non_trovato)$/) });
      await expect(aggiungiVociTipiche(utente(), bene, "catasto")).rejects.toMatchObject({ codice: expect.stringMatching(/^(permesso|non_trovato)$/) });
    }
    await expect(cambiaStatoVoce(utente(), voceOperazione, "problema", oggi)).rejects.toMatchObject({ codice: "non_trovato" });
    await expect(modificaVoce(utente(), voceOperazione, { voce: "Visura catastale", stato: "problema" })).rejects.toMatchObject({ codice: "non_trovato" });
    await expect(eliminaVoce(utente(), voceOperazione)).rejects.toMatchObject({ codice: "non_trovato" });
    expect(await quanteVoci(BENI.clienteA)).toBe(0);
    expect(await quanteVoci(BENI.operazione)).toBe(2);
    const { righe } = await come<{ stato: string }>(pg, "admin", "select stato from public.checklist_voci where id = $1", [voceOperazione]);
    expect(righe[0]?.stato).toBe("ricevuto");
  });

  it("il collaboratore del cantiere vede l'immobile nel database ma non può scrivere voci (permesso)", async () => {
    await expect(aggiungiVoce(utenteDiProva("tecnico"), BENI.clienteA, "catasto", { voce: "Voce del tecnico", stato: "da_chiedere" })).rejects.toMatchObject({
      codice: "permesso",
    });
    await expect(aggiungiVociTipiche(utenteDiProva("tecnico"), BENI.clienteA)).rejects.toMatchObject({ codice: "permesso" });
    await expect(aggiungiVociTipiche(utenteDiProva("investitore"), BENI.clienteA)).rejects.toMatchObject({ codice: "non_trovato" });
  });
});

describe("I valori del codice sono quelli dei vincoli del database", () => {
  it("beni: tipologia e fonte di max e limite; check list: sezione e stato", async () => {
    const coppie: [string, string, readonly string[]][] = [
      ["beni", "tipologia", TIPOLOGIE],
      ["beni_riservati", "fonte_max", FONTI_MAX],
      ["checklist_voci", "sezione", SEZIONI],
      ["checklist_voci", "stato", STATI_VOCE],
    ];
    for (const [tabella, colonna, valori] of coppie) {
      expect(await valoriAmmessi(pg, tabella, colonna), `${tabella}.${colonna}`).toEqual([...valori].sort());
    }
  });

  it("ogni voce tipica entra nel database (al più 200 caratteri, una per sezione)", () => {
    for (const s of SEZIONI) {
      const voci: readonly string[] = VOCI_TIPICHE[s satisfies Sezione];
      expect(new Set(voci).size).toBe(voci.length);
      expect(voci.every((v) => v.length >= 1 && v.length <= 200)).toBe(true);
    }
  });
});
