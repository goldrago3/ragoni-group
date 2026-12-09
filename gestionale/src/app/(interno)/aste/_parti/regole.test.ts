// Le regole pure delle Aste: conti di legge (offerta minima, ribasso, rientro), triage in parole,
// filtri e ordini degli elenchi, pagine, mesi del calendario e indirizzi sicuri. Senza database.
import { describe, expect, it } from "vitest";
import { RIBASSI_MASSIMI, triageAsta } from "@/conti";
import {
  aggiungiGiorni,
  anniDegliEsiti,
  baseDopoRibasso,
  contaPerColore,
  descriviTriage,
  filtraEsiti,
  filtraLotti,
  inCorsa,
  linkEsterno,
  meseValido,
  mesiTra,
  nomeSeguito,
  offertaMinimaDaBase,
  offertaMinimaDopoRibassi,
  ordinale,
  ordinaEsiti,
  ordinaLotti,
  paginaValida,
  passaggiDa,
  perCampoDataOra,
  prossimoEsperimento,
  rientroDi,
  righeDellaPagina,
  ritornoSicuro,
  sitoDi,
  spostaMese,
  testoProcedura,
  type Censimento,
  type EsitoGara,
  type StatoLotto,
} from "./regole";

const RIBASSO = 0.25;

function triage(offertaMinima: number | null, prezzoLimite: number | null, ribasso: number | null = RIBASSO) {
  return triageAsta({ offertaMinima, prezzoLimite, ribasso });
}

describe("conti di legge", () => {
  it("l'offerta minima è la base per la frazione dei parametri; senza un dato valido resta mancante", () => {
    expect(offertaMinimaDaBase(100_000, 0.75)).toBe(75_000);
    expect(offertaMinimaDaBase(123_456, 0.75)).toBe(92_592);
    expect(offertaMinimaDaBase(100_000, 1)).toBe(100_000);
    expect(offertaMinimaDaBase(null, 0.75)).toBeNull();
    expect(offertaMinimaDaBase(0, 0.75)).toBeNull();
    expect(offertaMinimaDaBase(-5, 0.75)).toBeNull();
    expect(offertaMinimaDaBase(100_000, null)).toBeNull();
    expect(offertaMinimaDaBase(100_000, 0)).toBeNull();
    expect(offertaMinimaDaBase(100_000, 1.2)).toBeNull();
  });

  it("dopo un'asta deserta la base scende del ribasso; un ribasso di tutto o di niente non vale", () => {
    expect(baseDopoRibasso(100_000, RIBASSO)).toBe(75_000);
    expect(baseDopoRibasso(200_000, 0.2)).toBe(160_000);
    expect(baseDopoRibasso(100_000, 1)).toBeNull();
    expect(baseDopoRibasso(100_000, 0)).toBeNull();
    expect(baseDopoRibasso(null, RIBASSO)).toBeNull();
  });

  it("l'offerta minima dopo n ribassi: zero ribassi è quella di oggi, anche senza parametro", () => {
    expect(offertaMinimaDopoRibassi(75_000, RIBASSO, 0)).toBe(75_000);
    expect(offertaMinimaDopoRibassi(75_000, null, 0)).toBe(75_000);
    expect(offertaMinimaDopoRibassi(75_000, RIBASSO, 1)).toBe(56_250);
    expect(offertaMinimaDopoRibassi(75_000, RIBASSO, 2)).toBe(42_187.5);
    expect(offertaMinimaDopoRibassi(75_000, null, 1)).toBeNull();
    expect(offertaMinimaDopoRibassi(75_000, RIBASSO, -1)).toBeNull();
    expect(offertaMinimaDopoRibassi(75_000, RIBASSO, 1.5)).toBeNull();
    expect(offertaMinimaDopoRibassi(null, RIBASSO, 1)).toBeNull();
  });

  const PARAMETRI = { frazioneMinima: 0.75, ribasso: RIBASSO };

  it("dopo una deserta base e minima scendono del ribasso; senza base scende la minima di oggi", () => {
    expect(prossimoEsperimento({ rinvio: false, base: 140_000, minima: 105_000, ...PARAMETRI })).toEqual({ base: 105_000, minima: 78_750 });
    // Senza base la cifra nota non si perde: 60.000 meno un quarto.
    expect(prossimoEsperimento({ rinvio: false, base: null, minima: 60_000, ...PARAMETRI })).toEqual({ base: null, minima: 45_000 });
    expect(prossimoEsperimento({ rinvio: false, base: null, minima: null, ...PARAMETRI })).toEqual({ base: null, minima: null });
    // Senza parametri niente di inventato: restano mancanti.
    expect(prossimoEsperimento({ rinvio: false, base: 140_000, minima: 105_000, frazioneMinima: null, ribasso: null })).toEqual({ base: null, minima: null });
    expect(prossimoEsperimento({ rinvio: false, base: null, minima: 60_000, frazioneMinima: null, ribasso: null })).toEqual({ base: null, minima: null });
  });

  it("dopo un rinvio restano base e minima di oggi; quello che si scrive vince sempre", () => {
    expect(prossimoEsperimento({ rinvio: true, base: 260_000, minima: 200_000, ...PARAMETRI })).toEqual({ base: 260_000, minima: 200_000 });
    expect(prossimoEsperimento({ rinvio: true, base: 260_000, minima: 200_000, nuovaBase: 240_000, ...PARAMETRI })).toEqual({ base: 240_000, minima: 180_000 });
    expect(prossimoEsperimento({ rinvio: false, base: 140_000, minima: 105_000, nuovaBase: 100_000, ...PARAMETRI })).toEqual({ base: 100_000, minima: 75_000 });
    expect(prossimoEsperimento({ rinvio: false, base: 140_000, minima: 105_000, nuovaMinima: 70_000, ...PARAMETRI })).toEqual({ base: 105_000, minima: 70_000 });
    expect(prossimoEsperimento({ rinvio: false, base: null, minima: 60_000, nuovaBase: null, nuovaMinima: null, ...PARAMETRI })).toEqual({ base: null, minima: 45_000 });
  });
});

describe("triage e rientro", () => {
  it("verde entro il limite, giallo con un ribasso, grigio con più ribassi: la frase dice quanti", () => {
    expect(descriviTriage(triage(50_000, 60_000), { offertaMinima: 50_000, prezzoLimite: 60_000 })).toBe("Entro il limite");
    expect(descriviTriage(triage(75_000, 60_000), { offertaMinima: 75_000, prezzoLimite: 60_000 })).toBe("Rientra con un ribasso");
    expect(descriviTriage(triage(100_000, 50_000), { offertaMinima: 100_000, prezzoLimite: 50_000 })).toBe("Servono 3 ribassi");
    expect(descriviTriage(triage(1_000_000, 1_000), { offertaMinima: 1_000_000, prezzoLimite: 1_000 })).toBe(
      `Non rientra nemmeno con ${RIBASSI_MASSIMI} ribassi`,
    );
  });

  it("senza conti la frase dice che cosa manca", () => {
    expect(descriviTriage(triage(75_000, null), { offertaMinima: 75_000, prezzoLimite: null })).toBe("Manca il prezzo limite");
    expect(descriviTriage(triage(null, 60_000), { offertaMinima: null, prezzoLimite: 60_000 })).toBe("Manca l'offerta minima");
    // Con minima e limite ma senza i parametri il server passa una minima vuota al motore.
    expect(descriviTriage(triage(null, 60_000), { offertaMinima: 75_000, prezzoLimite: 60_000 })).toBe("Mancano i parametri delle aste");
  });

  it("il rientro dice a quale esperimento e con quale offerta minima il lotto regge", () => {
    expect(rientroDi({ esperimento: 2, offertaMinima: 75_000, triage: triage(75_000, 60_000) }, RIBASSO)).toEqual({
      ribassi: 1,
      esperimento: 3,
      offertaMinima: 56_250,
      soglia: 60_000,
    });
    expect(rientroDi({ esperimento: 1, offertaMinima: 100_000, triage: triage(100_000, 50_000) }, RIBASSO)).toEqual({
      ribassi: 3,
      esperimento: 4,
      offertaMinima: 42_187.5,
      soglia: 50_000,
    });
    expect(rientroDi({ esperimento: 1, offertaMinima: 50_000, triage: triage(50_000, 60_000) }, RIBASSO)).toEqual({
      ribassi: 0,
      esperimento: 1,
      offertaMinima: 50_000,
      soglia: 60_000,
    });
    expect(rientroDi({ esperimento: 1, offertaMinima: null, triage: triage(null, 60_000) }, RIBASSO)).toBeNull();
    expect(rientroDi({ esperimento: 1, offertaMinima: 1_000_000, triage: triage(1_000_000, 1_000) }, RIBASSO)).toBeNull();
  });

  it("i conti per colore contano tutti i lotti", () => {
    const lotti = [triage(50_000, 60_000), triage(75_000, 60_000), triage(75_000, 60_000), triage(100_000, 50_000), triage(null, 1)].map((t) => ({
      triage: t,
    }));
    expect(contaPerColore(lotti)).toEqual({ verde: 1, giallo: 2, grigio: 1, nd: 1 });
    expect(contaPerColore([])).toEqual({ verde: 0, giallo: 0, grigio: 0, nd: 0 });
  });
});

describe("censimento", () => {
  it("da ogni posto i passaggi verso gli altri; un chiuso si riapre e basta", () => {
    expect(passaggiDa("nuovo")).toEqual(["promosso", "watchlist"]);
    expect(passaggiDa("promosso")).toEqual(["watchlist", "nuovo"]);
    expect(passaggiDa("watchlist")).toEqual(["promosso", "nuovo"]);
    expect(passaggiDa("scartato")).toEqual(["promosso", "watchlist", "nuovo"]);
    expect(passaggiDa("chiuso")).toEqual(["riapri"]);
  });

  it("in corsa sono solo i vivi e la watchlist: gli altri non hanno esiti né scadenze", () => {
    expect((["nuovo", "promosso", "watchlist", "scartato", "chiuso"] as const).filter(inCorsa)).toEqual(["promosso", "watchlist"]);
  });

  it("il seguito dopo la gara si dice rispetto a dove sta il lotto adesso", () => {
    expect(nomeSeguito("vivi", "vivi")).toBe("Resta tra i lotti vivi");
    expect(nomeSeguito("vivi", "watchlist")).toBe("Passa tra i lotti vivi");
    expect(nomeSeguito("watchlist", "watchlist")).toBe("Resta in watchlist");
    expect(nomeSeguito("watchlist", "vivi")).toBe("Va in watchlist");
    expect(nomeSeguito("chiudi", "vivi")).toBe("Si chiude: non lo seguiamo più");
  });
});

describe("elenchi dei lotti", () => {
  const lotto = (
    nome: string,
    dati: Partial<{
      dataAsta: string | null;
      offertaMinima: number | null;
      euroMqMinima: number | null;
      minima: number | null;
      limite: number | null;
      stato: StatoLotto;
      censimento: Censimento;
    }> = {},
  ) => ({
    nome,
    dataAsta: dati.dataAsta ?? null,
    termineOfferte: null,
    offertaMinima: dati.offertaMinima ?? null,
    euroMqMinima: dati.euroMqMinima ?? null,
    quando: null,
    aggiornatoIl: "2026-12-01T10:00:00Z",
    stato: dati.stato ?? ("da_studiare" as StatoLotto),
    censimento: dati.censimento ?? ("promosso" as Censimento),
    triage: triage(dati.minima ?? null, dati.limite ?? null),
  });

  const verde = lotto("Città Esempio - Via Prova 1", { minima: 50_000, limite: 60_000, offertaMinima: 50_000, dataAsta: "2027-02-01T11:00:00Z" });
  const giallo = lotto("Città Esempio - Via Prova 2", { minima: 75_000, limite: 60_000, offertaMinima: 75_000, dataAsta: "2027-01-10T11:00:00Z" });
  const grigio = lotto("Città Esempio - Via Prova 3", { minima: 100_000, limite: 50_000, offertaMinima: 100_000, censimento: "watchlist" });
  const oltre = lotto("Città Esempio - Via Prova 4", { minima: 1_000_000, limite: 1_000, offertaMinima: 1_000_000, stato: "visitato" });
  const senzaConti = lotto("Città Esempio - Via Prova 5", { stato: "visitato" });
  const tutti = [senzaConti, oltre, grigio, giallo, verde];

  it("il triage ordina verdi, gialli, grigi per ribassi e in fondo chi non ha i conti", () => {
    expect(ordinaLotti(tutti, "triage", "asc").map((l) => l.nome)).toEqual([verde.nome, giallo.nome, grigio.nome, oltre.nome, senzaConti.nome]);
  });

  it("i valori mancanti restano in fondo in tutti e due i versi", () => {
    expect(ordinaLotti(tutti, "minima", "asc").map((l) => l.nome)).toEqual([verde.nome, giallo.nome, grigio.nome, oltre.nome, senzaConti.nome]);
    expect(ordinaLotti(tutti, "minima", "desc").map((l) => l.nome)).toEqual([oltre.nome, grigio.nome, giallo.nome, verde.nome, senzaConti.nome]);
    expect(ordinaLotti(tutti, "asta", "asc").map((l) => l.nome)).toEqual([giallo.nome, verde.nome, grigio.nome, oltre.nome, senzaConti.nome]);
  });

  it("a parità l'ordine è per nome, e l'elenco di partenza non cambia", () => {
    const copia = [...tutti];
    expect(ordinaLotti(tutti, "euromq", "asc").map((l) => l.nome)).toEqual([verde.nome, giallo.nome, grigio.nome, oltre.nome, senzaConti.nome]);
    expect(tutti).toEqual(copia);
  });

  it("i filtri tengono solo i lotti col triage, lo stato e il censimento scelti", () => {
    expect(filtraLotti(tutti, { triage: "grigio" }).map((l) => l.nome)).toEqual([oltre.nome, grigio.nome]);
    expect(filtraLotti(tutti, { stato: "visitato" }).map((l) => l.nome)).toEqual([senzaConti.nome, oltre.nome]);
    expect(filtraLotti(tutti, { censimento: "watchlist" }).map((l) => l.nome)).toEqual([grigio.nome]);
    expect(filtraLotti(tutti, { triage: "grigio", stato: "visitato" }).map((l) => l.nome)).toEqual([oltre.nome]);
    expect(filtraLotti(tutti, {})).toHaveLength(5);
  });
});

describe("elenco degli esiti", () => {
  const esito = (nome: string, dataAsta: string, esito: EsitoGara, percentualeSullaBase: number | null, euroMq: number | null) => ({
    nome,
    dataAsta,
    esito,
    analisi: { percentualeSullaBase, euroMq },
  });
  const esiti = [
    esito("Città Esempio - Via Prova 1", "2026-03-10", "aggiudicato_altri", 0.8, 1_500),
    esito("Città Esempio - Via Prova 2", "2025-11-20", "deserta", null, null),
    esito("Città Esempio - Via Prova 3", "2026-06-05", "aggiudicato_noi", 0.7, 1_200),
  ];

  it("si ordinano per data, percentuale sulla base ed €/mq, con i vuoti in fondo", () => {
    expect(ordinaEsiti(esiti, "data", "desc").map((e) => e.dataAsta)).toEqual(["2026-06-05", "2026-03-10", "2025-11-20"]);
    expect(ordinaEsiti(esiti, "sullabase", "asc").map((e) => e.dataAsta)).toEqual(["2026-06-05", "2026-03-10", "2025-11-20"]);
    expect(ordinaEsiti(esiti, "euromq", "desc").map((e) => e.dataAsta)).toEqual(["2026-03-10", "2026-06-05", "2025-11-20"]);
  });

  it("si filtrano per esito e per anno; gli anni vanno dal più recente", () => {
    expect(filtraEsiti(esiti, { esito: "deserta" }).map((e) => e.dataAsta)).toEqual(["2025-11-20"]);
    expect(filtraEsiti(esiti, { anno: "2026" })).toHaveLength(2);
    expect(filtraEsiti(esiti, { esito: "deserta", anno: "2026" })).toHaveLength(0);
    expect(anniDegliEsiti(esiti)).toEqual(["2026", "2025"]);
    expect(anniDegliEsiti([])).toEqual([]);
  });
});

describe("pagine", () => {
  const righe = Array.from({ length: 120 }, (_, i) => i + 1);

  it("la pagina non va mai oltre l'ultima né sotto la prima", () => {
    expect(paginaValida(2, 120, 50)).toBe(2);
    expect(paginaValida(5, 120, 50)).toBe(3);
    expect(paginaValida(0, 120, 50)).toBe(1);
    expect(paginaValida(3, 0, 50)).toBe(1);
  });

  it("le righe della pagina, anche da un indirizzo vecchio", () => {
    expect(righeDellaPagina(righe, 1, 50)).toHaveLength(50);
    expect(righeDellaPagina(righe, 3, 50)).toEqual(righe.slice(100));
    expect(righeDellaPagina(righe, 9, 50)).toEqual(righe.slice(100));
    expect(righeDellaPagina([], 1, 50)).toEqual([]);
  });
});

describe("calendario", () => {
  it("il mese dell'indirizzo vale solo se è scritto bene", () => {
    expect(meseValido("2026-12")).toBe("2026-12");
    expect(meseValido("2026-13")).toBeNull();
    expect(meseValido("2026-1")).toBeNull();
    expect(meseValido("dicembre")).toBeNull();
    expect(meseValido(undefined)).toBeNull();
  });

  it("i mesi si spostano attraverso l'anno", () => {
    expect(spostaMese("2026-12", 1)).toBe("2027-01");
    expect(spostaMese("2027-01", -1)).toBe("2026-12");
    expect(spostaMese("2026-05", -17)).toBe("2024-12");
    expect(spostaMese("sbagliato", 1)).toBe("sbagliato");
  });

  it("i giorni si sommano col calendario vero (fine anno, bisestili)", () => {
    expect(aggiungiGiorni("2026-12-30", 3)).toBe("2027-01-02");
    expect(aggiungiGiorni("2028-02-28", 1)).toBe("2028-02-29");
    expect(aggiungiGiorni("2026-03-01", -1)).toBe("2026-02-28");
    expect(aggiungiGiorni("2026-12-09", 29)).toBe("2027-01-07");
  });

  it("i mesi del filtro vanno dal primo all'ultimo, al massimo tre anni", () => {
    expect(mesiTra("2026-11", "2027-02")).toEqual(["2026-11", "2026-12", "2027-01", "2027-02"]);
    expect(mesiTra("2027-02", "2026-11")).toEqual([]);
    expect(mesiTra("2020-01", "2030-01")).toHaveLength(36);
  });

  it("un istante diventa data e ora di Roma per il campo, con l'ora legale", () => {
    expect(perCampoDataOra("2027-01-15T11:00:00Z")).toBe("2027-01-15T12:00");
    expect(perCampoDataOra("2027-07-15T10:00:00Z")).toBe("2027-07-15T12:00");
    expect(perCampoDataOra("2026-12-31T23:30:00Z")).toBe("2027-01-01T00:30");
    expect(perCampoDataOra(null)).toBe("");
    expect(perCampoDataOra("non una data")).toBe("");
  });
});

describe("indirizzi e testi", () => {
  it("si torna solo a una pagina delle Aste", () => {
    expect(ritornoSicuro("/aste?triage=verde&ordina=asta", "/aste")).toBe("/aste?triage=verde&ordina=asta");
    expect(ritornoSicuro("/aste/censimento?pagina=2#inserimento-rapido", "/aste")).toBe("/aste/censimento?pagina=2#inserimento-rapido");
    expect(ritornoSicuro("//esempio.invalid/aste", "/aste")).toBe("/aste");
    expect(ritornoSicuro("https://esempio.invalid/aste", "/aste")).toBe("/aste");
    expect(ritornoSicuro("/immobili/123", "/aste")).toBe("/aste");
    expect(ritornoSicuro("/astefinte", "/aste")).toBe("/aste");
    expect(ritornoSicuro("/aste\\esempio.invalid", "/aste")).toBe("/aste");
    expect(ritornoSicuro("/aste\n/esiti", "/aste")).toBe("/aste");
    expect(ritornoSicuro(`/aste/${"x".repeat(500)}`, "/aste")).toBe("/aste");
    expect(ritornoSicuro(null, "/aste/esiti")).toBe("/aste/esiti");
  });

  it("il link dell'avviso finisce in un href solo se è un indirizzo web", () => {
    expect(linkEsterno("https://www.esempio.invalid/avviso/1")).toBe("https://www.esempio.invalid/avviso/1");
    expect(linkEsterno("http://esempio.invalid")).toBe("http://esempio.invalid");
    expect(linkEsterno("javascript:alert(1)")).toBeNull();
    expect(linkEsterno("ftp://esempio.invalid")).toBeNull();
    expect(linkEsterno("https://esempio.invalid/con spazio")).toBeNull();
    expect(linkEsterno(null)).toBeNull();
  });

  it("del link si mostra il sito, corto", () => {
    expect(sitoDi("https://www.esempio.invalid/avviso/1")).toBe("esempio.invalid");
    expect(sitoDi("https://aste.esempio.invalid")).toBe("aste.esempio.invalid");
    expect(sitoDi("non un indirizzo")).toBe("Avviso");
  });

  it("la procedura come nell'avviso, senza parti vuote", () => {
    expect(testoProcedura({ rge: "10/2026", numeroLotto: "1" })).toBe("RGE 10/2026 · lotto 1");
    expect(testoProcedura({ rge: "10/2026", numeroLotto: null })).toBe("RGE 10/2026");
    expect(testoProcedura({ rge: null, numeroLotto: "2" })).toBe("Lotto 2");
    expect(testoProcedura({ rge: null, numeroLotto: null })).toBeNull();
    expect(ordinale(3)).toBe("3°");
  });
});
