// Aste: triage e watchlist sui dati di prova, statistiche dell'archivio, scritture (inserimento
// rapido col max veloce, censimento, esito della gara) e permessi: i lotti sono solo di
// amministratore e soci con la seconda verifica; collaboratori, investitori e clienti non vedono
// niente e non scrivono niente. Nomi, indirizzi e importi sono inventati.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { PGlite } from "@electric-sql/pglite";
import { calcolaMaxVeloce } from "@/conti";
import {
  baseDopoRibasso,
  descriviTriage,
  offertaMinimaDaBase,
  perCampoDataOra,
} from "@/app/(interno)/aste/_parti/regole";
import { ErroreDati } from "@/server/db/errori";
import {
  aggiornaLotto,
  archivioEsiti,
  cambiaCensimento,
  conConti,
  contattiDelleAste,
  eliminaEsito,
  gareDaRegistrare,
  inserisciLottoRapido,
  lottiDelCalendario,
  lottiDelCensimento,
  lottiViviEWatchlist,
  parametriDelleAste,
  raggruppaPerGiorno,
  registraEsito,
  ricalcolaMaxVeloce,
  schedaLotto,
  separaRge,
  schemaEsito,
  schemaInserimentoRapido,
  schemaLotto,
  statisticheDegliEsiti,
  vociDelCalendario,
  type Lotto,
} from "@/server/moduli/aste";
import { BENI, CONTATTI, comeEConferma } from "../aiuto";
import { chiudiModuli, preparaModuli, utenteDiProva } from "./aiuto-moduli";

let pg: PGlite;

// Tre lotti in più accanto a quello dei dati di prova (BENI.asta, offerta minima 75.000):
// uno che rientra con un ribasso, uno in watchlist che ne vuole quattro, uno nuovo senza conti.
const BENE_GIALLO = "20000000-0000-4000-8000-0000000000a1";
const BENE_GRIGIO = "20000000-0000-4000-8000-0000000000a2";
const BENE_NUOVO = "20000000-0000-4000-8000-0000000000a3";
const LOTTO_GIALLO = "60000000-0000-4000-8000-0000000000a1";
const LOTTO_GRIGIO = "60000000-0000-4000-8000-0000000000a2";
const LOTTO_NUOVO = "60000000-0000-4000-8000-0000000000a3";
let lottoVerde = "";

const admin = utenteDiProva("admin");
const socio = utenteDiProva("socio");

/** Un errore del database con il suo codice: permesso, doppione, regola… */
async function codiceErrore(promessa: Promise<unknown>): Promise<string> {
  try {
    await promessa;
  } catch (errore) {
    return errore instanceof ErroreDati ? errore.codice : `non ErroreDati: ${String(errore)}`;
  }
  return "nessun errore";
}

beforeAll(async () => {
  ({ pg } = await preparaModuli());
  // Il bene dei dati di prova non ha ancora max e limite: glieli diamo, così il suo lotto è «verde».
  await comeEConferma(pg, "admin", "update public.beni set offerta_max = 70000, prezzo_limite = 80000, fonte_max = 'calcolo' where id = $1", [
    BENI.asta,
  ]);
  await comeEConferma(
    pg,
    "admin",
    `insert into public.beni (id, canale, comune, via, civico, zona, mq_commerciali, offerta_max, prezzo_limite, fonte_max) values
      ($1, 'asta', 'Città Esempio', 'Via Finta', '10', 'Centro', 100, 70000, 80000, 'calcolo'),
      ($2, 'asta', 'Città Esempio', 'Via di Prova', '20', 'Semicentro', 80, 70000, 80000, 'calcolo'),
      ($3, 'asta', 'Borgo Finto', 'Via Inventata', '30', 'Periferia', 60, null, null, null)`,
    [BENE_GIALLO, BENE_GRIGIO, BENE_NUOVO],
  );
  await comeEConferma(
    pg,
    "admin",
    `insert into public.lotti (id, bene_id, tribunale, rge, numero_lotto, delegato_id, esperimento, prezzo_base, offerta_minima,
        censimento, stato, termine_offerte, data_asta, prossima_mossa, quando) values
      ($1, $4, 'Tribunale Esempio', '10/2026', '1', $7, 1, 140000, 100000, 'promosso', 'visita_da_chiedere',
        now() + interval '9 days', now() + interval '10 days', 'Chiedere la visita al custode', current_date + 2),
      ($2, $5, 'Tribunale Esempio', '20/2026', '1', null, 2, 260000, 200000, 'watchlist', 'da_studiare',
        null, now() + interval '30 days', 'Aspettare il prossimo ribasso', null),
      ($3, $6, null, null, null, null, 1, 50000, 37500, 'nuovo', 'da_studiare', null, null, null, null)`,
    [LOTTO_GIALLO, LOTTO_GRIGIO, LOTTO_NUOVO, BENE_GIALLO, BENE_GRIGIO, BENE_NUOVO, CONTATTI.delegato],
  );
  const verde = await pg.query<{ id: string }>("select id from public.lotti where bene_id = $1", [BENI.asta]);
  lottoVerde = verde.rows[0]?.id ?? "";
});
afterAll(chiudiModuli);

describe("regole del modulo", () => {
  it("offerta minima e base dopo il ribasso vengono dalle frazioni dei parametri", () => {
    expect(offertaMinimaDaBase(100000, 0.75)).toBe(75000);
    expect(offertaMinimaDaBase(133333.33, 0.75)).toBe(100000);
    expect(offertaMinimaDaBase(null, 0.75)).toBeNull();
    expect(offertaMinimaDaBase(100000, null)).toBeNull();
    expect(offertaMinimaDaBase(100000, 1.5)).toBeNull();
    expect(baseDopoRibasso(140000, 0.25)).toBe(105000);
    expect(baseDopoRibasso(140000, 0)).toBeNull();
    expect(baseDopoRibasso(0, 0.25)).toBeNull();
  });

  it("i campi data e ora sono in ora di Roma, anche con l'ora legale", () => {
    expect(perCampoDataOra("2027-01-20T09:00:00Z")).toBe("2027-01-20T10:00");
    expect(perCampoDataOra("2027-07-20T09:00:00Z")).toBe("2027-07-20T11:00");
    expect(perCampoDataOra("2027-01-19T23:30:00Z")).toBe("2027-01-20T00:30");
    expect(perCampoDataOra(null)).toBe("");
    expect(perCampoDataOra("non è una data")).toBe("");
  });

  it("gli schemi leggono i numeri all'italiana e controllano i campi tra loro", () => {
    const rapido = schemaInserimentoRapido.safeParse({
      comune: "Città Esempio",
      via: "Via Finta",
      prezzoBase: "120.000",
      esperimento: "2",
      mq: "85,5",
      termineOfferte: "2027-01-19T12:00",
      dataAsta: "2027-01-20T10:00",
    });
    expect(rapido.success && rapido.data.prezzoBase).toBe(120000);
    expect(rapido.success && rapido.data.mq).toBe(85.5);

    const date = schemaInserimentoRapido.safeParse({
      comune: "Città Esempio",
      via: "Via Finta",
      prezzoBase: "120.000",
      esperimento: "1",
      termineOfferte: "2027-01-21T12:00",
      dataAsta: "2027-01-20T10:00",
    });
    expect(date.success).toBe(false);
    expect(date.error?.issues.map((i) => i.path.join("."))).toContain("termineOfferte");

    const minima = schemaLotto.safeParse({ comune: "Città Esempio", via: "Via Finta", esperimento: "1", prezzoBase: "100.000", offertaMinima: "120.000" });
    expect(minima.error?.issues.map((i) => i.path.join("."))).toContain("offertaMinima");
  });

  it("l'esito: aggiudicazione solo se aggiudicata, offerta se abbiamo partecipato, seguito se non aggiudicata", () => {
    const campi = (d: Record<string, string>) =>
      (schemaEsito.safeParse({ dataAsta: "2026-12-01", cosaAbbiamoFatto: "studiato", ...d }).error?.issues ?? []).map((i) => i.path.join("."));
    expect(campi({ esito: "aggiudicato_altri" })).toContain("prezzoAggiudicazione");
    expect(campi({ esito: "deserta", prezzoAggiudicazione: "90.000", seguito: "vivi" })).toContain("prezzoAggiudicazione");
    expect(campi({ esito: "aggiudicato_noi", prezzoAggiudicazione: "90.000" })).toContain("cosaAbbiamoFatto");
    expect(campi({ esito: "deserta" })).toContain("seguito");
    expect(campi({ esito: "deserta", seguito: "vivi" })).toEqual([]);
    expect(campi({ esito: "aggiudicato_altri", prezzoAggiudicazione: "90.000", cosaAbbiamoFatto: "gara" })).toContain("nostraOfferta");
  });
});

describe("triage e watchlist sui dati di prova", () => {
  it("i lotti vivi hanno il triage del motore: verde dentro il limite, giallo con un ribasso", async () => {
    const { vivi } = await lottiViviEWatchlist(socio);
    const verde = vivi.find((l) => l.beneId === BENI.asta);
    const giallo = vivi.find((l) => l.id === LOTTO_GIALLO);
    expect(verde?.triage.colore).toBe("verde");
    expect(verde?.euroMqMinima).toBe(625); // 75.000 € su 120 m²
    expect(verde?.delegato?.nome).toBe("Avvocato Delegato Esempio");
    expect(giallo?.triage.colore).toBe("giallo");
    expect(giallo?.triage.offertaMinimaDopoUnRibasso).toBe(75000);
    expect(giallo?.esperimentoDiRientro).toBe(2);
    expect(giallo && descriviTriage(giallo.triage, giallo)).toBe("Rientra con un ribasso");
    // Il lotto nuovo e quello in watchlist non sono tra i vivi; quello chiuso dei dati di prova nemmeno.
    expect(vivi.map((l) => l.id)).not.toContain(LOTTO_NUOVO);
    expect(vivi.map((l) => l.beneId)).not.toContain(BENI.operazione2);
  });

  it("la watchlist dice la cifra di rientro e dopo quanti ribassi", async () => {
    const { watchlist } = await lottiViviEWatchlist(admin);
    expect(watchlist.map((l) => l.id)).toEqual([LOTTO_GRIGIO]);
    const grigio = watchlist[0];
    // 200.000 → 150.000 → 112.500 → 84.375 → 63.281,25: al quarto ribasso è sotto il limite di 80.000.
    expect(grigio?.triage.colore).toBe("grigio");
    expect(grigio?.triage.ribassiNecessari).toBe(4);
    expect(grigio?.triage.cifraRientro).toBe(80000);
    expect(grigio?.esperimentoDiRientro).toBe(6);
    expect(grigio && descriviTriage(grigio.triage, grigio)).toBe("Servono 4 ribassi");
  });

  it("senza prezzo limite il triage non giudica e dice che cosa manca", async () => {
    const { lotti } = await lottiDelCensimento(socio);
    const nuovo = lotti.find((l) => l.id === LOTTO_NUOVO);
    expect(nuovo?.triage.colore).toBe("nd");
    expect(nuovo && descriviTriage(nuovo.triage, nuovo)).toBe("Manca il prezzo limite");
    expect(nuovo?.euroMqMinima).toBe(625); // 37.500 € su 60 m²
  });

  it("senza i parametri delle aste niente triage: mai un ribasso inventato", async () => {
    const { lotti } = await lottiDelCensimento(socio);
    const verde = lotti.find((l) => l.beneId === BENI.asta);
    expect(verde && conConti(verde, null).triage.colore).toBe("nd");
    expect(verde && descriviTriage(conConti(verde, null).triage, verde)).toBe("Mancano i parametri delle aste");
  });

  it("il numero di procedura si cerca intero, il resto a parole", () => {
    expect(separaRge("20/2026")).toEqual({ rge: ["20/2026"], resto: "" });
    expect(separaRge("Tribunale Esempio rge 123 / 2024 via finta")).toEqual({ rge: ["123/2024"], resto: "Tribunale Esempio rge via finta" });
    expect(separaRge("via delle prove 1")).toEqual({ rge: [], resto: "via delle prove 1" });
  });

  it("i lotti vivi si cercano come il censimento", async () => {
    const { vivi, watchlist } = await lottiViviEWatchlist(socio, "10/2026");
    expect(vivi.map((l) => l.id)).toEqual([LOTTO_GIALLO]);
    expect(watchlist).toEqual([]);
    expect((await lottiViviEWatchlist(socio, "Semicentro")).watchlist.map((l) => l.id)).toEqual([LOTTO_GRIGIO]);
  });

  it("la ricerca del censimento trova per via, codice e RGE", async () => {
    // «finta» cerca anche «Borgo Finto» (la ricerca toglie la vocale finale): la zona restringe.
    const perVia = await lottiDelCensimento(socio, "via finta centro");
    expect(perVia.lotti.map((l) => l.id)).toEqual([LOTTO_GIALLO]);
    const perRge = await lottiDelCensimento(socio, "20/2026");
    expect(perRge.lotti.map((l) => l.id)).toEqual([LOTTO_GRIGIO]);
    const codice = perVia.lotti[0]?.codice ?? "";
    const perCodice = await lottiDelCensimento(socio, codice.replace("-", "").toLowerCase());
    expect(perCodice.lotti.map((l) => l.id)).toEqual([LOTTO_GIALLO]);
  });
});

describe("calendario", () => {
  const lotto = (dati: Partial<Lotto>): Lotto => ({
    id: "l1",
    beneId: "b1",
    codice: "AS-900",
    nome: "Città Esempio - Via Finta 1 (Centro)",
    comune: "Città Esempio",
    via: "Via Finta",
    civico: "1",
    interno: null,
    zona: "Centro",
    link: null,
    mq: 100,
    occupazione: null,
    offertaMax: null,
    prezzoLimite: null,
    fonteMax: null,
    maxAggiornatoIl: null,
    noteMie: null,
    tribunale: null,
    rge: null,
    numeroLotto: null,
    delegato: null,
    custode: null,
    esperimento: 1,
    prezzoBase: 100000,
    offertaMinima: 75000,
    rilancioMinimo: null,
    cauzionePercentuale: null,
    termineOfferte: null,
    dataAsta: null,
    modalita: null,
    visitaEntro: null,
    visita: null,
    censimento: "promosso",
    stato: "da_studiare",
    prossimaMossa: null,
    quando: null,
    motivoScarto: null,
    creatoIl: "2026-12-01T10:00:00Z",
    aggiornatoIl: "2026-12-01T10:00:00Z",
    ...dati,
  });

  it("termini, visite, gare e mosse dei lotti vivi, nel giorno di Roma", () => {
    const voci = vociDelCalendario([
      lotto({
        termineOfferte: "2027-01-19T23:30:00Z", // a Roma è già il 20 gennaio
        dataAsta: "2027-01-20T09:00:00Z",
        visitaEntro: "2027-01-10",
        quando: "2027-01-05",
        prossimaMossa: "Chiamare il custode",
      }),
    ]);
    // Nello stesso giorno conta l'ora: il termine scade alle 00:30, la gara è alle 10.
    expect(voci.map((v) => [v.tipo, v.giorno])).toEqual([
      ["mossa", "2027-01-05"],
      ["visita_entro", "2027-01-10"],
      ["termine", "2027-01-20"],
      ["gara", "2027-01-20"],
    ]);
    expect(voci[0]?.testo).toBe("Chiamare il custode");
    expect(raggruppaPerGiorno(voci).map((g) => [g.giorno, g.voci.length])).toEqual([
      ["2027-01-05", 1],
      ["2027-01-10", 1],
      ["2027-01-20", 2],
    ]);
  });

  it("la watchlist mostra solo gara e prossima mossa; lotti chiusi, nuovi e visite fissate a parte", () => {
    const voci = vociDelCalendario([
      lotto({ id: "w", censimento: "watchlist", termineOfferte: "2027-02-01T10:00:00Z", dataAsta: "2027-02-02T10:00:00Z", visitaEntro: "2027-01-25" }),
      lotto({ id: "c", censimento: "chiuso", stato: "aggiudicato", dataAsta: "2027-02-03T10:00:00Z" }),
      lotto({ id: "n", censimento: "nuovo", dataAsta: "2027-02-04T10:00:00Z" }),
      lotto({ id: "v", stato: "visita_fissata", visitaEntro: "2027-01-25", visita: "2027-01-24T15:00:00Z" }),
    ]);
    expect(voci.map((v) => `${v.lottoId}:${v.tipo}`)).toEqual(["v:visita", "w:gara"]);
  });

  it("le gare passate dei lotti aperti vanno registrate", () => {
    const adesso = new Date("2027-01-21T10:00:00Z");
    const daRegistrare = gareDaRegistrare(
      [
        lotto({ id: "passata", dataAsta: "2027-01-20T09:00:00Z" }),
        lotto({ id: "futura", dataAsta: "2027-01-22T09:00:00Z" }),
        lotto({ id: "chiusa", dataAsta: "2027-01-20T09:00:00Z", censimento: "chiuso", stato: "non_aggiudicato" }),
      ],
      adesso,
    );
    expect(daRegistrare.map((l) => l.id)).toEqual(["passata"]);
  });

  it("dal database: le scadenze dei lotti vivi e della watchlist", async () => {
    const voci = vociDelCalendario(await lottiDelCalendario(socio));
    const delGiallo = voci.filter((v) => v.lottoId === LOTTO_GIALLO).map((v) => v.tipo);
    expect(delGiallo).toEqual(expect.arrayContaining(["termine", "gara", "mossa"]));
    expect(voci.filter((v) => v.lottoId === LOTTO_GRIGIO).map((v) => v.tipo)).toEqual(["gara"]);
    expect(voci.some((v) => v.lottoId === LOTTO_NUOVO)).toBe(false);
  });
});

describe("censimento e inserimento rapido", () => {
  let nuovoId = "";

  it("l'inserimento rapido crea il bene AS-, l'offerta minima dai parametri e il max veloce", async () => {
    const parametri = await parametriDelleAste(socio);
    expect(parametri.aste?.offertaMinima).toBe(0.75);
    const salvato = await inserisciLottoRapido(socio, {
      link: "https://www.esempio.test/avviso/prova-1?utm_source=newsletter",
      comune: "Città Esempio",
      via: "Viale delle Prove",
      civico: "7",
      zona: "Periferia",
      mq: 90,
      prezzoBase: 100000,
      esperimento: 1,
      termineOfferte: "2027-01-19T12:00",
      dataAsta: "2027-01-20T10:00",
    });
    nuovoId = salvato.id;
    expect(salvato.codice).toMatch(/^AS-\d{3,}$/);
    expect(salvato.nome).toBe("Città Esempio - Viale delle Prove 7 (Periferia)");

    const atteso = calcolaMaxVeloce({ mq: 90, zona: "Periferia", pratiche: null, senzaProvvigioneAcquisto: true }, parametri.maxVeloce ?? ({} as never));
    expect(salvato.maxVeloce?.salvato).toBe(true);

    const scheda = await schedaLotto(socio, salvato.id);
    expect(scheda?.lotto.censimento).toBe("nuovo");
    expect(scheda?.lotto.offertaMinima).toBe(75000);
    expect(scheda?.lotto.link).toBe("https://esempio.test/avviso/prova-1");
    expect(scheda?.lotto.dataAsta).toBe("2027-01-20T09:00:00Z"); // le 10 a Roma, d'inverno
    expect(scheda?.lotto.fonteMax).toBe("veloce");
    expect(scheda?.lotto.offertaMax).toBeCloseTo(atteso.conLavoriMassimi?.prezzoMax ?? Number.NaN, 2);
    expect(scheda?.lotto.prezzoLimite).toBeCloseTo(atteso.conLavoriMassimi?.prezzoLimite ?? Number.NaN, 2);
    const calcoli = await pg.query<{ n: number; esempio: boolean }>(
      "select count(*)::int as n, bool_and(parametri_esempio) as esempio from public.calcoli where bene_id = $1 and tipo = 'veloce'",
      [scheda?.lotto.beneId],
    );
    expect(calcoli.rows[0]?.n).toBe(1);
    expect(calcoli.rows[0]?.esempio).toBe(parametri.diEsempio.maxVeloce);
  });

  it("lo stesso indirizzo o lo stesso avviso è un doppione, e il messaggio dice quale lotto c'è già", async () => {
    const stessoIndirizzo = inserisciLottoRapido(socio, {
      comune: "Città Esempio",
      via: "Viale delle Prove",
      civico: "7",
      zona: "Periferia",
      prezzoBase: 90000,
      esperimento: 1,
    });
    await expect(stessoIndirizzo).rejects.toThrow(/AS-\d{3,}.*stesso indirizzo/);
    const stessoLink = inserisciLottoRapido(socio, {
      link: "esempio.test/avviso/prova-1",
      comune: "Città Esempio",
      via: "Viale Diverso",
      prezzoBase: 90000,
      esperimento: 1,
    });
    await expect(stessoLink).rejects.toThrow(/stesso link/);
  });

  it("promosso porta il lotto tra i vivi; scartare vuole il motivo; un lotto aperto non si riapre", async () => {
    await cambiaCensimento(socio, nuovoId, "promosso");
    expect((await lottiViviEWatchlist(socio)).vivi.map((l) => l.id)).toContain(nuovoId);

    expect(await codiceErrore(cambiaCensimento(socio, nuovoId, "scartato"))).toBe("vincolo");
    const scartato = await cambiaCensimento(socio, nuovoId, "scartato", "Occupato dal debitore, troppi lavori");
    expect(scartato.censimento).toBe("scartato");
    const scheda = await schedaLotto(socio, nuovoId);
    expect(scheda?.lotto.stato).toBe("abbandonato");
    expect(scheda?.lotto.motivoScarto).toBe("Occupato dal debitore, troppi lavori");
    expect(await codiceErrore(cambiaCensimento(socio, nuovoId, "riapri"))).toBe("regola");

    // Ripreso dal censimento torna «nuovo» e da studiare, senza il motivo dello scarto.
    await cambiaCensimento(socio, nuovoId, "nuovo");
    const ripreso = await schedaLotto(socio, nuovoId);
    expect(ripreso?.lotto.stato).toBe("da_studiare");
    expect(ripreso?.lotto.motivoScarto).toBeNull();
  });

  it("la modifica ricalcola il max veloce se cambiano i mq; quello del Calcolo ROI non si tocca", async () => {
    const prima = await schedaLotto(admin, nuovoId);
    const dati = schemaLotto.parse({
      comune: "Città Esempio",
      via: "Viale delle Prove",
      civico: "7",
      zona: "Periferia",
      mq: "100",
      esperimento: "1",
      prezzoBase: "100.000",
      stato: "visita_da_chiedere",
      nuovoDelegato: "Notaio Finto Esempio",
    });
    const salvato = await aggiornaLotto(admin, nuovoId, dati, { noteMie: "Da rivedere dopo la perizia" });
    expect(salvato.maxVeloce?.salvato).toBe(true);
    const dopo = await schedaLotto(admin, nuovoId);
    expect(dopo?.lotto.mq).toBe(100);
    expect(dopo?.lotto.stato).toBe("visita_da_chiedere");
    expect(dopo?.lotto.offertaMax).not.toBe(prima?.lotto.offertaMax);
    expect(dopo?.lotto.delegato?.nome).toBe("Notaio Finto Esempio");
    expect(dopo?.lotto.noteMie).toBe("Da rivedere dopo la perizia");
    // Il nuovo delegato è entrato nella rubrica e si sceglie la prossima volta.
    const contatti = await contattiDelleAste(socio);
    expect(contatti.delegati.map((c) => c.etichetta)).toEqual(expect.arrayContaining(["Avvocato Delegato Esempio", "Notaio Finto Esempio"]));

    // Il socio non scrive le Note mie: il database le rifiuta.
    expect(await codiceErrore(aggiornaLotto(socio, nuovoId, dati, { noteMie: "Prova del socio" }))).toBe("permesso");

    // Il lotto verde ha max e limite dal Calcolo ROI: il ricalcolo veloce non li sovrascrive.
    expect(await codiceErrore(ricalcolaMaxVeloce(socio, lottoVerde, null))).toBe("regola");
  });
});

describe("esiti e statistiche", () => {
  it("l'archivio dei dati di prova: un'aggiudicazione al 83% della base, vinta col nostro max", async () => {
    const { esiti } = await archivioEsiti(admin);
    expect(esiti).toHaveLength(1);
    const statistiche = statisticheDegliEsiti(esiti);
    expect(statistiche.totale).toBe(1);
    expect(statistiche.aggiudicate).toBe(1);
    expect(statistiche.deserte).toBe(0);
    expect(statistiche.medianaAggiudicazioneSuBase).toBeCloseTo(150000 / 180000, 6);
    expect(statistiche.vinteColNostroMax).toBe(1);
    expect(esiti[0]?.analisi.mancavaAlNostroMax).toBe(-10000);
    expect(esiti[0]?.analisi.euroMq).toBe(1500);
  });

  it("asta deserta: base e minima scendono del ribasso dei parametri e il lotto giallo diventa verde", async () => {
    const salvato = await registraEsito(socio, LOTTO_GIALLO, schemaEsito.parse({ dataAsta: "2026-12-01", esito: "deserta", cosaAbbiamoFatto: "visitato", seguito: "vivi" }));
    expect(salvato).toMatchObject({ seguito: "vivi", esperimento: 2 });
    const scheda = await schedaLotto(socio, LOTTO_GIALLO);
    expect(scheda?.lotto.esperimento).toBe(2);
    expect(scheda?.lotto.prezzoBase).toBe(105000);
    expect(scheda?.lotto.offertaMinima).toBe(78750);
    expect(scheda?.lotto.triage.colore).toBe("verde");
    expect(scheda?.lotto.dataAsta).toBeNull();
    expect(scheda?.lotto.censimento).toBe("promosso");
    expect(scheda?.esiti.map((e) => [e.esperimento, e.esito, e.prezzoBase, e.nostroMax])).toEqual([[1, "deserta", 140000, 70000]]);
  });

  it("aggiudicata ad altri: il lotto si chiude e l'archivio dice quanto mancava al nostro max", async () => {
    await registraEsito(
      socio,
      lottoVerde,
      schemaEsito.parse({ dataAsta: "2026-12-05", esito: "aggiudicato_altri", cosaAbbiamoFatto: "studiato", prezzoAggiudicazione: "90.000", offerenti: "3" }),
    );
    const scheda = await schedaLotto(socio, lottoVerde);
    expect(scheda?.lotto.censimento).toBe("chiuso");
    expect(scheda?.lotto.stato).toBe("non_aggiudicato");
    const esito = scheda?.esiti[0];
    expect(esito?.analisi.mancavaAlNostroMax).toBe(20000);
    expect(esito?.analisi.nostroMaxAvrebbeVinto).toBe(false);
    expect(esito?.analisi.percentualeSullaBase).toBeCloseTo(0.9, 6);
    expect((await lottiViviEWatchlist(socio)).vivi.map((l) => l.id)).not.toContain(lottoVerde);
    // Un lotto chiuso non riceve un altro esito.
    expect(
      await codiceErrore(registraEsito(socio, lottoVerde, schemaEsito.parse({ dataAsta: "2026-12-06", esito: "deserta", cosaAbbiamoFatto: "niente", seguito: "vivi" }))),
    ).toBe("regola");
  });

  it("rinvii e sospensioni non entrano nelle statistiche, non ribassano la base e non cambiano l'esperimento", async () => {
    const salvato = await registraEsito(
      admin,
      LOTTO_GRIGIO,
      schemaEsito.parse({ dataAsta: "2026-12-07", esito: "rinviata", cosaAbbiamoFatto: "niente", seguito: "watchlist", nuovaDataAsta: "2027-03-10T11:00" }),
    );
    expect(salvato).toMatchObject({ seguito: "watchlist", esperimento: 2 });
    const scheda = await schedaLotto(admin, LOTTO_GRIGIO);
    expect(scheda?.lotto).toMatchObject({ esperimento: 2, prezzoBase: 260000, offertaMinima: 200000, stato: "rinviata", censimento: "watchlist" });
    expect(scheda?.lotto.dataAsta).toBe("2027-03-10T10:00:00Z");

    const { esiti } = await archivioEsiti(admin);
    const statistiche = statisticheDegliEsiti(esiti);
    // Svolte: l'aggiudicazione dei dati di prova (83,3%), la deserta e quella ad altri (90%).
    expect(statistiche.totale).toBe(3);
    expect(statistiche.deserte).toBe(1);
    expect(statistiche.percentualeDeserte).toBeCloseTo(1 / 3, 6);
    expect(statistiche.medianaAggiudicazioneSuBase).toBeCloseTo((150000 / 180000 + 0.9) / 2, 6);
    expect(statistiche.vinteColNostroMax).toBe(1);
  });

  it("dopo un rinvio, l'esito vero dello stesso esperimento prende il suo posto e la nota lo ricorda", async () => {
    const salvato = await registraEsito(
      admin,
      LOTTO_GRIGIO,
      schemaEsito.parse({ dataAsta: "2027-03-10", esito: "deserta", cosaAbbiamoFatto: "studiato", seguito: "watchlist", note: "Nessun offerente." }),
    );
    expect(salvato).toMatchObject({ esperimento: 3, seguito: "watchlist" });
    const scheda = await schedaLotto(admin, LOTTO_GRIGIO);
    expect(scheda?.esiti.map((e) => [e.esperimento, e.esito, e.dataAsta])).toEqual([[2, "deserta", "2027-03-10"]]);
    expect(scheda?.esiti[0]?.note).toBe("Rinviata il 07/12/2026.\nNessun offerente.");
    // 260.000 ribassato del 25%: 195.000, e la minima ai tre quarti.
    expect(scheda?.lotto).toMatchObject({ esperimento: 3, prezzoBase: 195000, offertaMinima: 146250, stato: "da_studiare" });
  });

  it("lo stesso esperimento non riceve due esiti veri", async () => {
    await comeEConferma(pg, "admin", "update public.lotti set esperimento = 2 where id = $1", [LOTTO_GRIGIO]);
    const doppio = registraEsito(admin, LOTTO_GRIGIO, schemaEsito.parse({ dataAsta: "2027-03-11", esito: "deserta", cosaAbbiamoFatto: "niente", seguito: "vivi" }));
    expect(await codiceErrore(doppio)).toBe("regola");
    await comeEConferma(pg, "admin", "update public.lotti set esperimento = 3 where id = $1", [LOTTO_GRIGIO]);
  });

  it("un esito registrato per sbaglio si toglie; poi il lotto si riapre", async () => {
    const scheda = await schedaLotto(admin, lottoVerde);
    const esitoId = scheda?.esiti[0]?.id ?? "";
    expect(await eliminaEsito(admin, esitoId)).toEqual({ lottoId: lottoVerde });
    await cambiaCensimento(admin, lottoVerde, "riapri");
    const riaperto = await schedaLotto(admin, lottoVerde);
    expect(riaperto?.esiti).toEqual([]);
    expect(riaperto?.lotto).toMatchObject({ censimento: "promosso", stato: "da_studiare" });
  });

  it("l'archivio cerca per indirizzo", async () => {
    const { esiti } = await archivioEsiti(admin, "via delle aste");
    expect(esiti.map((e) => e.beneId)).toEqual([BENI.operazione2]);
  });
});

describe("permessi", () => {
  for (const chi of ["tecnico", "direttore", "impresa", "tecnico_b", "investitore", "investitore2", "cliente", "cliente2"] as const) {
    it(`${chi}: niente lotti, niente esiti, niente scritture`, async () => {
      const utente = utenteDiProva(chi);
      const { vivi, watchlist } = await lottiViviEWatchlist(utente);
      expect([...vivi, ...watchlist]).toEqual([]);
      expect((await lottiDelCensimento(utente)).lotti).toEqual([]);
      expect((await archivioEsiti(utente)).esiti).toEqual([]);
      expect(await lottiDelCalendario(utente)).toEqual([]);
      expect(await schedaLotto(utente, LOTTO_GRIGIO)).toBeNull();
      expect((await contattiDelleAste(utente)).delegati.map((c) => c.etichetta)).not.toContain("Avvocato Delegato Esempio");
      expect(
        await codiceErrore(inserisciLottoRapido(utente, { comune: "Borgo Finto", via: `Via del ${chi}`, prezzoBase: 50000, esperimento: 1 })),
      ).toBe("permesso");
      expect(await codiceErrore(cambiaCensimento(utente, LOTTO_GRIGIO, "promosso"))).toBe("non_trovato");
      expect(
        await codiceErrore(registraEsito(utente, LOTTO_GRIGIO, schemaEsito.parse({ dataAsta: "2026-12-01", esito: "deserta", cosaAbbiamoFatto: "niente", seguito: "vivi" }))),
      ).toBe("non_trovato");
    });
  }

  for (const chi of ["socio", "admin"] as const) {
    it(`${chi} senza la seconda verifica non vede i lotti e non scrive`, async () => {
      const senzaMfa = utenteDiProva(chi, { aal: "aal1" });
      expect((await lottiDelCensimento(senzaMfa)).lotti).toEqual([]);
      expect((await archivioEsiti(senzaMfa)).esiti).toEqual([]);
      expect(await schedaLotto(senzaMfa, LOTTO_GRIGIO)).toBeNull();
      expect(await codiceErrore(cambiaCensimento(senzaMfa, LOTTO_GRIGIO, "promosso"))).toBe("non_trovato");
      expect(await codiceErrore(inserisciLottoRapido(senzaMfa, { comune: "Borgo Finto", via: `Via Senza Verifica ${chi}`, prezzoBase: 50000, esperimento: 1 }))).toBe(
        "permesso",
      );
    });
  }

  it("amministratore e soci vedono tutto il censimento", async () => {
    const perAdmin = (await lottiDelCensimento(admin)).lotti.map((l) => l.id).sort();
    const perSocio = (await lottiDelCensimento(socio)).lotti.map((l) => l.id).sort();
    expect(perSocio).toEqual(perAdmin);
    expect(perSocio.length).toBeGreaterThanOrEqual(5);
  });
});
