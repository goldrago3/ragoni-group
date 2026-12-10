// Aste: triage e watchlist sui dati di prova, statistiche dell'archivio, scritture (inserimento
// rapido col max veloce, lotto su un immobile che c'è già, censimento, esito della gara) e
// permessi: i lotti sono solo di amministratore e soci con la seconda verifica; collaboratori,
// investitori, clienti, il socio disattivato e chi non ha un profilo non vedono niente e non
// scrivono niente. I lotti fissi del beforeAll si leggono soltanto: ogni prova che scrive usa
// lotti suoi (lottoDiProva), così nessuna dipende dall'ordine. Nomi, indirizzi e importi sono
// inventati.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { PGlite } from "@electric-sql/pglite";
import { calcolaMaxVeloce } from "@/conti";
import { descriviTriage, perCampoDataOra, type Censimento } from "@/app/(interno)/aste/_parti/regole";
import type { Utente } from "@/server/contesto";
import { ErroreDati } from "@/server/db/errori";
import {
  aggiornaLotto,
  archivioEsiti,
  cambiaCensimento,
  conConti,
  contattiDelleAste,
  creaLotto,
  eliminaEsito,
  gareDaRegistrare,
  ImmobileSenzaLotto,
  immobilePerLotto,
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

// Tre lotti fissi accanto a quello dei dati di prova (BENI.asta, offerta minima 75.000): uno che
// rientra con un ribasso, uno in watchlist che ne vuole quattro, uno nuovo senza conti.
const BENE_GIALLO = "20000000-0000-4000-8000-0000000000a1";
const BENE_GRIGIO = "20000000-0000-4000-8000-0000000000a2";
const BENE_NUOVO = "20000000-0000-4000-8000-0000000000a3";
const LOTTO_GIALLO = "60000000-0000-4000-8000-0000000000a1";
const LOTTO_GRIGIO = "60000000-0000-4000-8000-0000000000a2";
const LOTTO_NUOVO = "60000000-0000-4000-8000-0000000000a3";
let lottoVerde = "";
let esitoDelSeme = "";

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

/** L'errore di una promessa che deve fallire, per guardarne codice e messaggio insieme. */
async function erroreDi(promessa: Promise<unknown>): Promise<ErroreDati> {
  const errore: unknown = await promessa.then(
    () => null,
    (e: unknown) => e,
  );
  if (!(errore instanceof ErroreDati)) throw new Error(`Atteso un ErroreDati, arrivato: ${String(errore)}`);
  return errore;
}

let progressivo = 0;

/**
 * Un lotto tutto per la prova che lo usa: un bene d'asta con un indirizzo solo suo (che nessuna
 * ricerca delle prove trova), max e limite dal Calcolo ROI, la gara di ieri da registrare.
 */
async function lottoDiProva(
  d: { base?: number | null; minima?: number | null; max?: number | null; limite?: number | null; censimento?: Censimento; esperimento?: number } = {},
): Promise<{ lottoId: string; beneId: string }> {
  progressivo += 1;
  const max = d.max === undefined ? 70000 : d.max;
  const limite = d.limite === undefined ? 80000 : d.limite;
  const bene = await comeEConferma(
    pg,
    "admin",
    `insert into public.beni (canale, comune, via, civico, zona, mq_commerciali)
     values ('asta', 'Paese di Collaudo', 'Via del Collaudo', $1, 'Periferia', 100) returning id`,
    [String(progressivo)],
  );
  const beneId = (bene.rows[0] as { id: string }).id;
  // Max e limite stanno nei dati riservati del bene (migrazione 0030).
  if (max !== null || limite !== null) {
    await comeEConferma(pg, "admin", "insert into public.beni_riservati (id, offerta_max, prezzo_limite, fonte_max) values ($1, $2, $3, $4)", [
      beneId,
      max,
      limite,
      max === null ? null : "calcolo",
    ]);
  }
  const censimento = d.censimento ?? "promosso";
  const stato = censimento === "scartato" ? "abbandonato" : censimento === "chiuso" ? "non_aggiudicato" : "da_studiare";
  const lotto = await comeEConferma(
    pg,
    "admin",
    `insert into public.lotti (bene_id, esperimento, prezzo_base, offerta_minima, censimento, stato, motivo_scarto, data_asta)
     values ($1, $2, $3, $4, $5, $6, $7, now() - interval '1 day') returning id`,
    [
      beneId,
      d.esperimento ?? 1,
      d.base === undefined ? 100000 : d.base,
      d.minima === undefined ? 75000 : d.minima,
      censimento,
      stato,
      censimento === "scartato" ? "Prova: troppi lavori" : null,
    ],
  );
  return { lottoId: (lotto.rows[0] as { id: string }).id, beneId };
}

/** L'esito di una gara come lo manda il modulo: data e «niente» fatto, se la prova non dice altro. */
function esito(dati: Record<string, string>) {
  return schemaEsito.parse({ dataAsta: "2026-12-01", cosaAbbiamoFatto: "niente", ...dati });
}

beforeAll(async () => {
  ({ pg } = await preparaModuli());
  // Il bene dei dati di prova non ha ancora max e limite: glieli diamo, così il suo lotto è «verde».
  await comeEConferma(
    pg,
    "admin",
    `insert into public.beni_riservati (id, offerta_max, prezzo_limite, fonte_max) values ($1, 70000, 80000, 'calcolo')
     on conflict (id) do update set offerta_max = excluded.offerta_max, prezzo_limite = excluded.prezzo_limite, fonte_max = excluded.fonte_max`,
    [BENI.asta],
  );
  await comeEConferma(
    pg,
    "admin",
    `insert into public.beni (id, canale, comune, via, civico, zona, mq_commerciali) values
      ($1, 'asta', 'Città Esempio', 'Via Finta', '10', 'Centro', 100),
      ($2, 'asta', 'Città Esempio', 'Via di Prova', '20', 'Semicentro', 80),
      ($3, 'asta', 'Borgo Finto', 'Via Inventata', '30', 'Periferia', 60)`,
    [BENE_GIALLO, BENE_GRIGIO, BENE_NUOVO],
  );
  await comeEConferma(
    pg,
    "admin",
    `insert into public.beni_riservati (id, offerta_max, prezzo_limite, fonte_max) values
      ($1, 70000, 80000, 'calcolo'), ($2, 70000, 80000, 'calcolo')`,
    [BENE_GIALLO, BENE_GRIGIO],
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
  const seme = await pg.query<{ id: string }>(
    "select e.id from public.esiti_asta e join public.lotti l on l.id = e.lotto_id where l.bene_id = $1",
    [BENI.operazione2],
  );
  esitoDelSeme = seme.rows[0]?.id ?? "";
});
afterAll(chiudiModuli);

describe("regole del modulo", () => {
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
    expect(vivi.map((l) => l.id)).not.toContain(LOTTO_GRIGIO);
    expect(vivi.map((l) => l.beneId)).not.toContain(BENI.operazione2);
  });

  it("la watchlist dice la cifra di rientro e dopo quanti ribassi", async () => {
    const { watchlist } = await lottiViviEWatchlist(admin);
    expect(watchlist.map((l) => l.id)).toContain(LOTTO_GRIGIO);
    expect(watchlist.map((l) => l.id)).not.toContain(LOTTO_GIALLO);
    const grigio = watchlist.find((l) => l.id === LOTTO_GRIGIO);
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

  it("filtro per contatto (dalla rubrica): solo i lotti in cui la persona è delegato o custode", async () => {
    const persona = await comeEConferma(
      pg,
      "admin",
      "insert into public.contatti (tipo, nome, categorie) values ('persona', 'Custode Delegata Finta', array['custode', 'delegato']) returning id",
    );
    const personaId = (persona.rows[0] as { id: string }).id;
    const comeCustode = await lottoDiProva();
    const comeDelegata = await lottoDiProva({ censimento: "watchlist", max: 10000, limite: 20000 });
    await lottoDiProva();
    await comeEConferma(pg, "admin", "update public.lotti set custode_id = $1 where id = $2", [personaId, comeCustode.lottoId]);
    await comeEConferma(pg, "admin", "update public.lotti set delegato_id = $1 where id = $2", [personaId, comeDelegata.lottoId]);

    const suoi = await lottiViviEWatchlist(admin, undefined, personaId);
    expect(suoi.vivi.map((l) => l.id)).toEqual([comeCustode.lottoId]);
    expect(suoi.watchlist.map((l) => l.id)).toEqual([comeDelegata.lottoId]);
    // Insieme alla ricerca a parole valgono tutte e due.
    expect((await lottiViviEWatchlist(admin, "10/2026", personaId)).vivi).toEqual([]);
    // Il delegato dei dati di prova: i suoi lotti (tra cui quello vivo dei dati di prova), nessun altro.
    const delegato = await lottiViviEWatchlist(socio, undefined, CONTATTI.delegato);
    const lottiDelDelegato = [...delegato.vivi, ...delegato.watchlist];
    expect(lottiDelDelegato.map((l) => l.beneId)).toContain(BENI.asta);
    expect(lottiDelDelegato.every((l) => l.delegato?.id === CONTATTI.delegato || l.custode?.id === CONTATTI.delegato)).toBe(true);
    expect(lottiDelDelegato.map((l) => l.id)).not.toContain(comeCustode.lottoId);
    // Una persona senza lotti: niente.
    const nessuno = await lottiViviEWatchlist(admin, undefined, CONTATTI.agente);
    expect([...nessuno.vivi, ...nessuno.watchlist]).toEqual([]);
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

  it("le gare passate dei lotti in corsa vanno registrate; quelle dei nuovi e degli scartati no", () => {
    const adesso = new Date("2027-01-21T10:00:00Z");
    const daRegistrare = gareDaRegistrare(
      [
        lotto({ id: "passata", dataAsta: "2027-01-20T09:00:00Z" }),
        lotto({ id: "watchlist", censimento: "watchlist", dataAsta: "2027-01-20T09:00:00Z" }),
        lotto({ id: "futura", dataAsta: "2027-01-22T09:00:00Z" }),
        lotto({ id: "chiusa", dataAsta: "2027-01-20T09:00:00Z", censimento: "chiuso", stato: "non_aggiudicato" }),
        lotto({ id: "nuova", dataAsta: "2027-01-20T09:00:00Z", censimento: "nuovo" }),
        lotto({ id: "scartata", dataAsta: "2027-01-20T09:00:00Z", censimento: "scartato", stato: "abbandonato" }),
      ],
      adesso,
    );
    expect(daRegistrare.map((l) => l.id)).toEqual(["passata", "watchlist"]);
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

  it("lo stesso indirizzo o lo stesso avviso di un lotto che c'è già è un doppione, e il messaggio dice quale", async () => {
    const primo = await inserisciLottoRapido(socio, {
      link: "https://esempio.test/avviso/doppione-1",
      comune: "Città Esempio",
      via: "Viale dei Doppioni",
      civico: "3",
      zona: "Periferia",
      prezzoBase: 90000,
      esperimento: 1,
    });
    const stessoIndirizzo = inserisciLottoRapido(socio, {
      comune: "Città Esempio",
      via: "Viale dei Doppioni",
      civico: "3",
      zona: "Periferia",
      prezzoBase: 80000,
      esperimento: 1,
    });
    await expect(stessoIndirizzo).rejects.toThrow(new RegExp(`${primo.codice}.*stesso indirizzo: è nel censimento`));
    const stessoLink = inserisciLottoRapido(socio, {
      link: "esempio.test/avviso/doppione-1?utm_source=prova",
      comune: "Città Esempio",
      via: "Viale Diverso",
      prezzoBase: 90000,
      esperimento: 1,
    });
    await expect(stessoLink).rejects.toThrow(/stesso link/);
  });

  it("un immobile senza lotto con lo stesso indirizzo: il lotto si aggiunge a lui, col suo codice e i suoi dati", async () => {
    const creato = await comeEConferma(
      pg,
      "admin",
      `with b as (
         insert into public.beni (canale, comune, via, civico, zona, mq_commerciali)
         values ('mercato', 'Città Esempio', 'Via del Mercato Esempio', '5', 'Prova', 70) returning id, codice
       ), r as (insert into public.beni_riservati (id, note_mie) select id, 'Nota di prova' from b)
       select id, codice from b`,
    );
    const { id: beneId, codice } = creato.rows[0] as { id: string; codice: string };
    expect(codice).toMatch(/^ML-/);
    const dati = schemaLotto.parse({
      comune: "Città Esempio",
      via: "Via del Mercato Esempio",
      civico: "5",
      zona: "Prova",
      esperimento: "1",
      prezzoBase: "100.000",
      tribunale: "Tribunale Esempio",
      rge: "55/2026",
      numeroLotto: "1",
    });
    // Senza dirlo è un doppione: il server propone l'immobile che c'è già, senza crearne un altro.
    const proposta = await erroreDi(creaLotto(socio, dati));
    expect(proposta).toBeInstanceOf(ImmobileSenzaLotto);
    expect(proposta).toMatchObject({ codice: "doppione", beneId, codiceBene: codice });
    expect(proposta.message).toContain(`aggiungi il lotto a ${codice}`);
    expect((await immobilePerLotto(socio, beneId))?.lottoId).toBeNull();

    const salvato = await creaLotto(admin, dati, { beneId, noteMie: "Va all'asta" });
    expect(salvato.codice).toBe(codice);
    const scheda = await schedaLotto(admin, salvato.id);
    // I campi lasciati vuoti (i mq) non cancellano i dati dell'immobile.
    expect(scheda?.lotto).toMatchObject({ beneId, codice, mq: 70, offertaMinima: 75000, rge: "55/2026", censimento: "nuovo" });
    // Le Note mie scritte col lotto si aggiungono a quelle dell'immobile.
    expect(scheda?.lotto.noteMie).toBe("Nota di prova\n\nVa all'asta");
    expect((await immobilePerLotto(socio, beneId))?.lottoId).toBe(salvato.id);
    const stessoNome = await pg.query<{ n: number }>("select count(*)::int as n from public.beni where nome = $1", [scheda?.lotto.nome]);
    expect(stessoNome.rows[0]?.n).toBe(1);

    // Il socio non scrive le Note mie: il lotto si aggiunge lo stesso e quelle dell'immobile restano.
    const altro = await comeEConferma(
      pg,
      "admin",
      `with b as (
         insert into public.beni (canale, comune, via, civico)
         values ('mercato', 'Città Esempio', 'Via del Mercato Esempio', '6') returning id, codice
       ), r as (insert into public.beni_riservati (id, note_mie) select id, 'Nota di prova' from b)
       select id, codice from b`,
    );
    const altroBene = altro.rows[0] as { id: string; codice: string };
    const delSocio = await creaLotto(socio, { ...dati, civico: "6", rge: "56/2026" }, { beneId: altroBene.id });
    expect(delSocio.codice).toBe(altroBene.codice);
    expect((await schedaLotto(socio, delSocio.id))?.lotto.noteMie).toBe("Nota di prova");

    // Un immobile ha un lotto solo; un immobile che non c'è non si trova.
    expect((await erroreDi(creaLotto(socio, dati, { beneId }))).message).toMatch(/ha già un lotto d'asta/);
    expect(await codiceErrore(creaLotto(socio, { ...dati, via: "Via Altra Esempio" }, { beneId: BENI.asta }))).toBe("doppione");
    expect(await codiceErrore(creaLotto(socio, dati, { beneId: "00000000-0000-4000-8000-000000000000" }))).toBe("non_trovato");
  });

  it("promosso porta il lotto tra i vivi; scartare vuole il motivo; un lotto aperto non si riapre", async () => {
    const { lottoId } = await lottoDiProva({ censimento: "nuovo" });
    await cambiaCensimento(socio, lottoId, "promosso");
    expect((await lottiViviEWatchlist(socio)).vivi.map((l) => l.id)).toContain(lottoId);

    expect(await codiceErrore(cambiaCensimento(socio, lottoId, "scartato"))).toBe("vincolo");
    const scartato = await cambiaCensimento(socio, lottoId, "scartato", "Occupato dal debitore, troppi lavori");
    expect(scartato.censimento).toBe("scartato");
    const scheda = await schedaLotto(socio, lottoId);
    expect(scheda?.lotto.stato).toBe("abbandonato");
    expect(scheda?.lotto.motivoScarto).toBe("Occupato dal debitore, troppi lavori");
    expect(await codiceErrore(cambiaCensimento(socio, lottoId, "riapri"))).toBe("regola");

    // Ripreso dal censimento torna «nuovo» e da studiare, senza il motivo dello scarto.
    await cambiaCensimento(socio, lottoId, "nuovo");
    const ripreso = await schedaLotto(socio, lottoId);
    expect(ripreso?.lotto.stato).toBe("da_studiare");
    expect(ripreso?.lotto.motivoScarto).toBeNull();
  });

  it("la modifica ricalcola il max veloce se cambiano i mq; quello del Calcolo ROI non si tocca", async () => {
    const nuovo = await inserisciLottoRapido(socio, {
      comune: "Città Esempio",
      via: "Viale della Modifica",
      civico: "9",
      zona: "Periferia",
      mq: 90,
      prezzoBase: 100000,
      esperimento: 1,
    });
    const prima = await schedaLotto(admin, nuovo.id);
    const dati = schemaLotto.parse({
      comune: "Città Esempio",
      via: "Viale della Modifica",
      civico: "9",
      zona: "Periferia",
      mq: "100",
      esperimento: "1",
      prezzoBase: "100.000",
      stato: "visita_da_chiedere",
      nuovoDelegato: "Notaio Finto Esempio",
    });
    const salvato = await aggiornaLotto(admin, nuovo.id, dati, { noteMie: "Da rivedere dopo la perizia" });
    expect(salvato.maxVeloce?.salvato).toBe(true);
    const dopo = await schedaLotto(admin, nuovo.id);
    expect(dopo?.lotto.mq).toBe(100);
    expect(dopo?.lotto.stato).toBe("visita_da_chiedere");
    expect(dopo?.lotto.offertaMax).not.toBe(prima?.lotto.offertaMax);
    expect(dopo?.lotto.delegato?.nome).toBe("Notaio Finto Esempio");
    expect(dopo?.lotto.noteMie).toBe("Da rivedere dopo la perizia");
    // Il nuovo delegato è entrato nella rubrica e si sceglie la prossima volta.
    const contatti = await contattiDelleAste(socio);
    expect(contatti.delegati.map((c) => c.etichetta)).toEqual(expect.arrayContaining(["Avvocato Delegato Esempio", "Notaio Finto Esempio"]));

    // Il socio non scrive le Note mie: il database le rifiuta.
    expect(await codiceErrore(aggiornaLotto(socio, nuovo.id, dati, { noteMie: "Prova del socio" }))).toBe("permesso");

    // Un lotto con max e limite dal Calcolo ROI: il ricalcolo veloce non li sovrascrive.
    const { lottoId } = await lottoDiProva();
    const ricalcolo = await erroreDi(ricalcolaMaxVeloce(socio, lottoId, null));
    expect(ricalcolo.codice).toBe("regola");
    expect(ricalcolo.message).toMatch(/Calcolo ROI/);
  });

  it("il lotto completo: delegato e custode nuovi entrano in rubrica; la stessa procedura è un doppione", async () => {
    const dati = schemaLotto.parse({
      comune: "Città Esempio",
      via: "Via della Procedura",
      civico: "4",
      esperimento: "1",
      prezzoBase: "100.000",
      offertaMinima: "75.000",
      tribunale: "Tribunale Esempio",
      rge: "77/2026",
      numeroLotto: "2",
      nuovoDelegato: "Avvocato Finto Prova",
      nuovoCustode: "Custode Finto Prova",
      censimento: "promosso",
    });
    const salvato = await creaLotto(socio, dati);
    const scheda = await schedaLotto(socio, salvato.id);
    expect(scheda?.lotto).toMatchObject({ censimento: "promosso", stato: "da_studiare", rge: "77/2026", numeroLotto: "2" });
    expect(scheda?.lotto.delegato?.nome).toBe("Avvocato Finto Prova");
    expect(scheda?.lotto.custode?.nome).toBe("Custode Finto Prova");
    const contatti = await contattiDelleAste(socio);
    expect(contatti.delegati.map((c) => c.etichetta)).toContain("Avvocato Finto Prova");
    expect(contatti.custodi.map((c) => c.etichetta)).toContain("Custode Finto Prova");

    const doppione = await erroreDi(creaLotto(socio, { ...dati, via: "Via Altra della Procedura" }));
    expect(doppione.codice).toBe("doppione");
    expect(doppione.message).toMatch(/RGE 77\/2026, lotto 2, è già nel censimento/);
  });

  it("un link valido ma troppo lungo lo dice, invece di chiamarlo sbagliato", async () => {
    const lungo = `https://esempio.test/avviso?${"parametro=valore&".repeat(50)}fine=1`;
    expect(lungo.length).toBeGreaterThan(600);
    const troppo = await erroreDi(inserisciLottoRapido(socio, { link: lungo, comune: "Città Esempio", via: "Via del Link Lungo", prezzoBase: 90000, esperimento: 1 }));
    expect(troppo.codice).toBe("vincolo");
    expect(troppo.message).toMatch(/troppo lungo \(oltre 600 caratteri\)/);
    const sbagliato = await erroreDi(
      inserisciLottoRapido(socio, { link: "https://senzadominio/avviso", comune: "Città Esempio", via: "Via del Link Sbagliato", prezzoBase: 90000, esperimento: 1 }),
    );
    expect(sbagliato.message).toMatch(/non è un indirizzo web valido/);
  });
});

describe("esiti e statistiche", () => {
  it("l'esito dei dati di prova: un'aggiudicazione all'83% della base, vinta col nostro max", async () => {
    const { esiti } = await archivioEsiti(admin);
    const delSeme = esiti.find((e) => e.id === esitoDelSeme);
    expect(delSeme?.beneId).toBe(BENI.operazione2);
    const statistiche = statisticheDegliEsiti(delSeme ? [delSeme] : []);
    expect(statistiche).toMatchObject({ totale: 1, aggiudicate: 1, deserte: 0, vinteColNostroMax: 1 });
    expect(statistiche.medianaAggiudicazioneSuBase).toBeCloseTo(150000 / 180000, 6);
    expect(delSeme?.analisi.mancavaAlNostroMax).toBe(-10000);
    expect(delSeme?.analisi.euroMq).toBe(1500);
  });

  it("asta deserta: base e minima scendono del ribasso dei parametri e il lotto giallo diventa verde", async () => {
    const { lottoId } = await lottoDiProva({ base: 140000, minima: 100000, max: 70000, limite: 80000 });
    expect((await schedaLotto(socio, lottoId))?.lotto.triage.colore).toBe("giallo");
    const salvato = await registraEsito(socio, lottoId, esito({ esito: "deserta", cosaAbbiamoFatto: "visitato", seguito: "vivi" }));
    expect(salvato).toMatchObject({ seguito: "vivi", esperimento: 2 });
    const scheda = await schedaLotto(socio, lottoId);
    expect(scheda?.lotto).toMatchObject({ esperimento: 2, prezzoBase: 105000, offertaMinima: 78750, dataAsta: null, censimento: "promosso" });
    expect(scheda?.lotto.triage.colore).toBe("verde");
    expect(scheda?.esiti.map((e) => [e.esperimento, e.esito, e.prezzoBase, e.nostroMax])).toEqual([[1, "deserta", 140000, 70000]]);
  });

  it("asta deserta senza prezzo base: scende del ribasso la minima di oggi, che non si perde", async () => {
    const { lottoId } = await lottoDiProva({ base: null, minima: 60000 });
    const salvato = await registraEsito(socio, lottoId, esito({ esito: "deserta", seguito: "watchlist" }));
    expect(salvato).toMatchObject({ seguito: "watchlist", esperimento: 2 });
    const scheda = await schedaLotto(socio, lottoId);
    expect(scheda?.lotto).toMatchObject({ esperimento: 2, prezzoBase: null, offertaMinima: 45000, censimento: "watchlist" });
    expect(scheda?.esiti.map((e) => [e.esperimento, e.prezzoBase, e.offertaMinima])).toEqual([[1, null, 60000]]);
  });

  it("aggiudicata ad altri: il lotto si chiude e l'archivio dice quanto mancava al nostro max", async () => {
    const { lottoId } = await lottoDiProva({ base: 100000, minima: 75000, max: 70000, limite: 80000 });
    await registraEsito(
      socio,
      lottoId,
      esito({ dataAsta: "2026-12-05", esito: "aggiudicato_altri", cosaAbbiamoFatto: "studiato", prezzoAggiudicazione: "90.000", offerenti: "3" }),
    );
    const scheda = await schedaLotto(socio, lottoId);
    expect(scheda?.lotto).toMatchObject({ censimento: "chiuso", stato: "non_aggiudicato" });
    const registrato = scheda?.esiti[0];
    expect(registrato?.offerenti).toBe(3);
    expect(registrato?.analisi.mancavaAlNostroMax).toBe(20000);
    expect(registrato?.analisi.nostroMaxAvrebbeVinto).toBe(false);
    expect(registrato?.analisi.percentualeSullaBase).toBeCloseTo(0.9, 6);
    expect((await lottiViviEWatchlist(socio)).vivi.map((l) => l.id)).not.toContain(lottoId);
    // Un lotto chiuso non riceve un altro esito.
    expect(await codiceErrore(registraEsito(socio, lottoId, esito({ dataAsta: "2026-12-06", esito: "deserta", seguito: "vivi" })))).toBe("regola");
  });

  it("aggiudicata a noi: il lotto si chiude come aggiudicato e l'archivio ha la nostra offerta", async () => {
    const { lottoId } = await lottoDiProva({ base: 100000, minima: 75000, max: 90000, limite: 95000 });
    const salvato = await registraEsito(
      admin,
      lottoId,
      esito({ esito: "aggiudicato_noi", cosaAbbiamoFatto: "gara", nostraOfferta: "85.000", prezzoAggiudicazione: "85.000", offerenti: "2" }),
    );
    expect(salvato).toMatchObject({ esito: "aggiudicato_noi", seguito: "chiuso", esperimento: 1 });
    const scheda = await schedaLotto(admin, lottoId);
    expect(scheda?.lotto).toMatchObject({ censimento: "chiuso", stato: "aggiudicato", prossimaMossa: null, quando: null });
    expect(scheda?.esiti.map((e) => [e.esito, e.cosaAbbiamoFatto, e.nostraOfferta, e.prezzoAggiudicazione, e.nostroMax])).toEqual([
      ["aggiudicato_noi", "gara", 85000, 85000, 90000],
    ]);
    expect(scheda?.esiti[0]?.analisi.nostroMaxAvrebbeVinto).toBe(true);
    expect(vociDelCalendario(await lottiDelCalendario(admin)).some((v) => v.lottoId === lottoId)).toBe(false);
  });

  it("un rinvio non ribassa e non cambia l'esperimento; poi l'esito vero prende il suo posto e la nota lo ricorda", async () => {
    const { lottoId } = await lottoDiProva({ censimento: "watchlist", esperimento: 2, base: 260000, minima: 200000 });
    const rinvio = await registraEsito(
      admin,
      lottoId,
      esito({ dataAsta: "2026-12-07", esito: "rinviata", seguito: "watchlist", nuovaDataAsta: "2027-03-10T11:00" }),
    );
    expect(rinvio).toMatchObject({ seguito: "watchlist", esperimento: 2 });
    const rinviato = await schedaLotto(admin, lottoId);
    expect(rinviato?.lotto).toMatchObject({ esperimento: 2, prezzoBase: 260000, offertaMinima: 200000, stato: "rinviata", censimento: "watchlist" });
    expect(rinviato?.lotto.dataAsta).toBe("2027-03-10T10:00:00Z");
    // Un rinvio non è un'asta tenuta: non entra nelle statistiche.
    expect(statisticheDegliEsiti(rinviato?.esiti ?? []).totale).toBe(0);

    const deserta = await registraEsito(
      admin,
      lottoId,
      esito({ dataAsta: "2027-03-10", esito: "deserta", cosaAbbiamoFatto: "studiato", seguito: "watchlist", note: "Nessun offerente." }),
    );
    expect(deserta).toMatchObject({ esperimento: 3, seguito: "watchlist" });
    const scheda = await schedaLotto(admin, lottoId);
    expect(scheda?.esiti.map((e) => [e.esperimento, e.esito, e.dataAsta])).toEqual([[2, "deserta", "2027-03-10"]]);
    expect(scheda?.esiti[0]?.note).toBe("Rinviata il 07/12/2026.\nNessun offerente.");
    // 260.000 ribassato del 25%: 195.000, e la minima ai tre quarti.
    expect(scheda?.lotto).toMatchObject({ esperimento: 3, prezzoBase: 195000, offertaMinima: 146250, stato: "da_studiare" });
  });

  it("le statistiche contano solo le aste tenute: mediana sulla base, deserte, vinte col nostro max", async () => {
    const deserta = await lottoDiProva();
    const sopraIlMax = await lottoDiProva({ max: 70000 });
    const sottoIlMax = await lottoDiProva({ max: 70000 });
    const sospesa = await lottoDiProva();
    await registraEsito(socio, deserta.lottoId, esito({ esito: "deserta", seguito: "vivi" }));
    await registraEsito(socio, sopraIlMax.lottoId, esito({ esito: "aggiudicato_altri", prezzoAggiudicazione: "90.000" }));
    await registraEsito(socio, sottoIlMax.lottoId, esito({ esito: "aggiudicato_altri", prezzoAggiudicazione: "60.000" }));
    await registraEsito(socio, sospesa.lottoId, esito({ esito: "sospesa", seguito: "vivi" }));
    const nostri = new Set([deserta, sopraIlMax, sottoIlMax, sospesa].map((l) => l.lottoId));
    const { esiti } = await archivioEsiti(admin);
    const delleProve = esiti.filter((e) => nostri.has(e.lottoId));
    expect(delleProve).toHaveLength(4);
    const statistiche = statisticheDegliEsiti(delleProve);
    expect(statistiche).toMatchObject({ totale: 3, aggiudicate: 2, deserte: 1, vinteColNostroMax: 1 });
    expect(statistiche.percentualeDeserte).toBeCloseTo(1 / 3, 6);
    expect(statistiche.medianaAggiudicazioneSuBase).toBeCloseTo((0.9 + 0.6) / 2, 6);
  });

  it("lo stesso esperimento non riceve due esiti veri", async () => {
    const { lottoId } = await lottoDiProva();
    await registraEsito(admin, lottoId, esito({ esito: "deserta", seguito: "vivi" }));
    // L'esperimento riportato indietro a mano: il secondo esito dello stesso esperimento si rifiuta.
    await comeEConferma(pg, "admin", "update public.lotti set esperimento = 1 where id = $1", [lottoId]);
    expect(await codiceErrore(registraEsito(admin, lottoId, esito({ dataAsta: "2027-03-11", esito: "deserta", seguito: "vivi" })))).toBe("regola");
  });

  it("un esito registrato per sbaglio si toglie; poi il lotto si riapre", async () => {
    const { lottoId } = await lottoDiProva();
    await registraEsito(admin, lottoId, esito({ esito: "aggiudicato_altri", prezzoAggiudicazione: "90.000" }));
    const scheda = await schedaLotto(admin, lottoId);
    const esitoId = scheda?.esiti[0]?.id ?? "";
    expect(await eliminaEsito(admin, esitoId)).toEqual({ lottoId });
    await cambiaCensimento(admin, lottoId, "riapri");
    const riaperto = await schedaLotto(admin, lottoId);
    expect(riaperto?.esiti).toEqual([]);
    expect(riaperto?.lotto).toMatchObject({ censimento: "promosso", stato: "da_studiare" });
  });

  it("un lotto nuovo o scartato non riceve l'esito: prima si promuove o va in watchlist", async () => {
    for (const censimento of ["nuovo", "scartato"] as const) {
      const { lottoId } = await lottoDiProva({ censimento });
      const rifiuto = await erroreDi(registraEsito(socio, lottoId, esito({ esito: "deserta", seguito: "vivi" })));
      expect(rifiuto.codice).toBe("regola");
      expect(rifiuto.message).toMatch(/Promuovilo tra i lotti vivi o mettilo in watchlist/);
      // Niente esito e niente promozione di nascosto.
      const scheda = await schedaLotto(socio, lottoId);
      expect(scheda?.lotto.censimento).toBe(censimento);
      expect(scheda?.esiti).toEqual([]);
    }
    // Rimesso in corsa (come fa il comando della pagina dell'esito), l'esito si registra.
    const nuovo = await lottoDiProva({ censimento: "nuovo" });
    await cambiaCensimento(socio, nuovo.lottoId, "watchlist");
    expect(await registraEsito(socio, nuovo.lottoId, esito({ esito: "deserta", seguito: "watchlist" }))).toMatchObject({ seguito: "watchlist", esperimento: 2 });
    const scartato = await lottoDiProva({ censimento: "scartato" });
    await cambiaCensimento(socio, scartato.lottoId, "promosso");
    expect(await registraEsito(socio, scartato.lottoId, esito({ esito: "deserta", seguito: "vivi" }))).toMatchObject({ seguito: "vivi", esperimento: 2 });
    expect((await schedaLotto(socio, scartato.lottoId))?.lotto).toMatchObject({ censimento: "promosso", stato: "da_studiare", motivoScarto: null });
  });

  it("le gare da registrare sono solo dei lotti in corsa, con i parametri per il loro triage", async () => {
    const inCorsa = await lottoDiProva();
    const nuovo = await lottoDiProva({ censimento: "nuovo" });
    const { daRegistrare, parametri } = await archivioEsiti(socio);
    expect(daRegistrare.map((l) => l.id)).toContain(inCorsa.lottoId);
    expect(daRegistrare.map((l) => l.id)).not.toContain(nuovo.lottoId);
    expect(parametri.aste?.ribasso).toBe(0.25);
    // 75.000 di minima contro 80.000 di limite: entro il limite.
    expect(daRegistrare.find((l) => l.id === inCorsa.lottoId)?.triage.colore).toBe("verde");
  });

  it("l'archivio cerca per indirizzo", async () => {
    const { esiti } = await archivioEsiti(admin, "via delle aste");
    expect(esiti.map((e) => e.beneId)).toEqual([BENI.operazione2]);
  });
});

/** Chi non è interno, o non ha la seconda verifica, non legge niente delle aste. */
async function nienteDaLeggere(utente: Utente) {
  const { vivi, watchlist } = await lottiViviEWatchlist(utente);
  expect([...vivi, ...watchlist]).toEqual([]);
  expect((await lottiDelCensimento(utente)).lotti).toEqual([]);
  const archivio = await archivioEsiti(utente);
  expect(archivio.esiti).toEqual([]);
  expect(archivio.daRegistrare).toEqual([]);
  expect(await lottiDelCalendario(utente)).toEqual([]);
  expect(await schedaLotto(utente, LOTTO_GRIGIO)).toBeNull();
  expect(await immobilePerLotto(utente, BENI.mercato)).toBeNull();
  expect((await contattiDelleAste(utente)).delegati.map((c) => c.etichetta)).not.toContain("Avvocato Delegato Esempio");
}

/**
 * …e non scrive niente: i lotti che ci sono «non si trovano», un lotto nuovo non ha il permesso
 * (nemmeno con la procedura di un lotto che c'è: il messaggio non dice che esiste).
 */
async function nienteDaScrivere(utente: Utente, chi: string) {
  expect(await codiceErrore(inserisciLottoRapido(utente, { comune: "Borgo Finto", via: `Via del ${chi}`, prezzoBase: 50000, esperimento: 1 }))).toBe("permesso");
  const completo = schemaLotto.parse({
    comune: "Borgo Finto",
    via: `Via Completa del ${chi}`,
    esperimento: "1",
    prezzoBase: "50.000",
    tribunale: "Tribunale Esempio",
    rge: "10/2026",
    numeroLotto: "1",
    nuovoDelegato: `Delegato Finto di ${chi}`,
    nuovoCustode: `Custode Finto di ${chi}`,
  });
  expect(await codiceErrore(creaLotto(utente, completo))).toBe("permesso");
  expect(await codiceErrore(creaLotto(utente, completo, { beneId: BENI.mercato }))).toBe("non_trovato");
  expect(await codiceErrore(aggiornaLotto(utente, LOTTO_GRIGIO, completo))).toBe("non_trovato");
  expect(await codiceErrore(cambiaCensimento(utente, LOTTO_GRIGIO, "promosso"))).toBe("non_trovato");
  expect(await codiceErrore(registraEsito(utente, LOTTO_GRIGIO, esito({ esito: "deserta", seguito: "vivi" })))).toBe("non_trovato");
  expect(await codiceErrore(eliminaEsito(utente, esitoDelSeme))).toBe("non_trovato");
  expect(await codiceErrore(ricalcolaMaxVeloce(utente, LOTTO_GRIGIO, null))).toBe("non_trovato");
  // Niente è cambiato: nessun contatto nuovo, il lotto e l'esito dei dati di prova sono com'erano.
  const contatti = await pg.query<{ n: number }>("select count(*)::int as n from public.contatti where nome like $1", [`%Finto di ${chi}`]);
  expect(contatti.rows[0]?.n).toBe(0);
  const grigio = await pg.query<{ censimento: string; esperimento: number }>("select censimento, esperimento from public.lotti where id = $1", [LOTTO_GRIGIO]);
  expect(grigio.rows[0]).toEqual({ censimento: "watchlist", esperimento: 2 });
  const seme = await pg.query<{ n: number }>("select count(*)::int as n from public.esiti_asta where id = $1", [esitoDelSeme]);
  expect(seme.rows[0]?.n).toBe(1);
}

describe("permessi", () => {
  for (const chi of [
    "tecnico",
    "direttore",
    "impresa",
    "tecnico_b",
    "investitore",
    "investitore2",
    "cliente",
    "cliente2",
    "disattivato",
    "estraneo",
  ] as const) {
    it(`${chi}: niente lotti, niente esiti, niente scritture`, async () => {
      const utente = utenteDiProva(chi);
      await nienteDaLeggere(utente);
      await nienteDaScrivere(utente, chi);
    });
  }

  for (const chi of ["socio", "admin"] as const) {
    it(`${chi} senza la seconda verifica non vede i lotti e non scrive`, async () => {
      const senzaMfa = utenteDiProva(chi, { aal: "aal1" });
      await nienteDaLeggere(senzaMfa);
      await nienteDaScrivere(senzaMfa, `${chi} senza verifica`);
    });
  }

  it("amministratore e soci vedono tutto il censimento", async () => {
    const perAdmin = (await lottiDelCensimento(admin)).lotti.map((l) => l.id).sort();
    const perSocio = (await lottiDelCensimento(socio)).lotti.map((l) => l.id).sort();
    expect(perSocio).toEqual(perAdmin);
    expect(perSocio).toEqual(expect.arrayContaining([lottoVerde, LOTTO_GIALLO, LOTTO_GRIGIO, LOTTO_NUOVO]));
  });
});
