import { describe, expect, it } from "vitest";
import {
  chiHaMessoCosa,
  effettoBanca,
  quadratura,
  saldiPerSalvadanaio,
  statoSalvadanaioOperazione,
  validaMovimento,
  type MovimentoCassa,
  type Salvadanaio,
  type TipoMovimento,
} from "./cassa";

// Persone e operazioni palesemente finte.
const MARIO = "Mario Esempio";
const LUCIA = "Lucia Prova";

const SALVADANAI: Salvadanaio[] = [
  { id: "p-mario", nome: "Soldi di Mario", tipo: "persona", persona: MARIO },
  { id: "p-lucia", nome: "Soldi di Lucia", tipo: "persona", persona: LUCIA },
  { id: "op-1", nome: "Via delle Prove 1", tipo: "operazione", operazione: "Via delle Prove 1", budget: 50000, bloccato: 5000 },
];

const MOVIMENTI: MovimentoCassa[] = [
  { data: "2026-01-10", tipo: "versamento", importo: 30000, salvadanaio: "p-mario", persona: MARIO },
  { data: "2026-01-12", tipo: "spostamento", importo: 20000, salvadanaio: "p-mario", versoSalvadanaio: "op-1" },
  { data: "2026-01-15", tipo: "versamento", importo: 15000, salvadanaio: "op-1", persona: LUCIA },
  { data: "2026-02-01", tipo: "spesa", importo: 12000, salvadanaio: "op-1", voce: "Opere" },
  { data: "2026-02-03", tipo: "spesa", importo: 800, salvadanaio: "op-1", voce: "Pulizie", fuoriBanca: true, persona: MARIO },
  { data: "2026-02-05", tipo: "incasso", importo: 300, salvadanaio: "op-1", voce: "Rimborso", fuoriBanca: true, persona: LUCIA },
  { data: "2026-03-01", tipo: "restituzione", importo: 2000, salvadanaio: "op-1", persona: LUCIA },
  { data: "2026-03-02", tipo: "spostamento", importo: 1000, salvadanaio: "op-1", versoSalvadanaio: "p-mario" },
];

describe("effetto in banca", () => {
  it("il segno lo dà il tipo; spostamenti e fuori banca non toccano la banca", () => {
    expect(effettoBanca({ tipo: "versamento", importo: 100 })).toBe(100);
    expect(effettoBanca({ tipo: "incasso", importo: 100 })).toBe(100);
    expect(effettoBanca({ tipo: "restituzione", importo: 100 })).toBe(-100);
    expect(effettoBanca({ tipo: "spesa", importo: 100 })).toBe(-100);
    expect(effettoBanca({ tipo: "spostamento", importo: 100 })).toBe(0);
    expect(effettoBanca({ tipo: "spesa", importo: 100, fuoriBanca: true })).toBe(0);
  });

  it("tipo sconosciuto o importo non valido: null, non un numero a caso", () => {
    expect(effettoBanca({ tipo: "regalo" as string as TipoMovimento, importo: 100 })).toBeNull();
    // Una spesa negativa non deve far salire la banca.
    expect(effettoBanca({ tipo: "spesa", importo: -50 })).toBeNull();
    expect(effettoBanca({ tipo: "versamento", importo: Number.NaN })).toBeNull();
    expect(effettoBanca({ tipo: "versamento", importo: 0 })).toBeNull();
    expect(effettoBanca({ tipo: "spesa", importo: Number.POSITIVE_INFINITY, fuoriBanca: true })).toBeNull();
  });
});

describe("saldi e quadratura", () => {
  it("saldo di ogni salvadanaio, anche di quelli senza movimenti", () => {
    expect(saldiPerSalvadanaio(MOVIMENTI, SALVADANAI)).toEqual({
      saldi: { "p-mario": 11000, "p-lucia": 0, "op-1": 20000 },
      scartati: [],
    });
    expect(saldiPerSalvadanaio(MOVIMENTI).saldi).toEqual({ "p-mario": 11000, "op-1": 20000 });
  });

  it("i movimenti con errori non toccano i saldi: sono scartati, con il motivo", () => {
    const sbagliati: MovimentoCassa[] = [
      { id: "m1", data: "2026-01-01", tipo: "spesa", importo: -500, salvadanaio: "op-1", voce: "Opere" },
      { id: "m2", data: "2026-01-01", tipo: "versamento", importo: Number.NaN, salvadanaio: "op-1", persona: MARIO },
      { id: "m3", data: "2026-01-01", tipo: "spostamento", importo: 100, salvadanaio: "p-mario" },
      { id: "m4", data: "2026-01-01", tipo: "regalo" as string as TipoMovimento, importo: 100, salvadanaio: "op-1" },
      null as unknown as MovimentoCassa,
    ];
    const risultato = saldiPerSalvadanaio([...MOVIMENTI, ...sbagliati], SALVADANAI);
    // I saldi sono quelli dei soli movimenti buoni: la spesa negativa non fa salire l'operazione.
    expect(risultato.saldi).toEqual({ "p-mario": 11000, "p-lucia": 0, "op-1": 20000 });
    expect(risultato.scartati.map((scartato) => [scartato.indice, scartato.id, scartato.controlli[0]?.codice])).toEqual([
      [8, "m1", "importo_non_valido"],
      [9, "m2", "importo_non_valido"],
      [10, "m3", "verso_mancante"],
      [11, "m4", "tipo_non_valido"],
      [12, null, "movimento_non_valido"],
    ]);
  });

  it("con l'elenco dei salvadanai, un movimento su un salvadanaio che non c'è è scartato", () => {
    const risultato = saldiPerSalvadanaio(
      [
        { data: "2026-01-01", tipo: "versamento", importo: 100, salvadanaio: "altrove", persona: MARIO },
        { data: "2026-01-01", tipo: "spostamento", importo: 100, salvadanaio: "p-mario", versoSalvadanaio: "altrove" },
      ],
      SALVADANAI,
    );
    expect(risultato.saldi).toEqual({ "p-mario": 0, "p-lucia": 0, "op-1": 0 });
    expect(risultato.scartati.map((scartato) => scartato.controlli[0]?.codice)).toEqual(["salvadanaio_sconosciuto", "salvadanaio_sconosciuto"]);
    // Senza l'elenco non si può sapere: il salvadanaio compare nei saldi.
    expect(saldiPerSalvadanaio([{ data: "2026-01-01", tipo: "versamento", importo: 100, salvadanaio: "altrove" }]).saldi).toEqual({ altrove: 100 });
  });

  it("elenchi letti male dal database: niente eccezioni", () => {
    // Un elenco dei salvadanai che non è un elenco vale come non passato.
    expect(saldiPerSalvadanaio(MOVIMENTI, null as unknown as Salvadanaio[])).toEqual(saldiPerSalvadanaio(MOVIMENTI));
    expect(saldiPerSalvadanaio(MOVIMENTI, "salvadanai" as unknown as Salvadanaio[])).toEqual(saldiPerSalvadanaio(MOVIMENTI));
    // Le voci scritte male (senza id di testo) si saltano, le altre contano.
    const conVociRotte = [null, "op-1", { nome: "Senza id" }, ...SALVADANAI] as unknown as Salvadanaio[];
    expect(saldiPerSalvadanaio(MOVIMENTI, conVociRotte)).toEqual(saldiPerSalvadanaio(MOVIMENTI, SALVADANAI));
    // Movimenti che non sono un elenco: nessun movimento.
    expect(saldiPerSalvadanaio(null as unknown as MovimentoCassa[], SALVADANAI)).toEqual({
      saldi: { "p-mario": 0, "p-lucia": 0, "op-1": 0 },
      scartati: [],
    });
  });

  it("la somma dei saldi quadra con la banca", () => {
    const saldi = saldiPerSalvadanaio(MOVIMENTI, SALVADANAI);
    // Banca: +30.000 +15.000 -12.000 -2.000 = 31.000
    const bancaDaiMovimenti = MOVIMENTI.reduce((somma, movimento) => somma + (effettoBanca(movimento) ?? 0), 0);
    expect(bancaDaiMovimenti).toBe(31000);
    expect(quadratura(saldi, 31000)).toEqual({ sommaSaldi: 31000, saldoBanca: 31000, differenza: 0, quadra: true, controlli: [] });
    expect(quadratura(saldi.saldi, 31000.5)).toEqual({
      sommaSaldi: 31000,
      saldoBanca: 31000.5,
      differenza: 0.5,
      quadra: false,
      controlli: [],
    });
  });

  it("saldo della banca mancante o non valido, saldi non validi, movimenti scartati: la quadratura lo dice", () => {
    const saldi = saldiPerSalvadanaio(MOVIMENTI, SALVADANAI);
    expect(quadratura(saldi, null)).toMatchObject({ differenza: null, quadra: false, controlli: [{ codice: "dati_mancanti" }] });
    expect(quadratura(saldi, Number.NaN)).toMatchObject({ saldoBanca: null, differenza: null, quadra: false, controlli: [{ codice: "dati_non_validi" }] });
    expect(quadratura({ x: 100, y: Number.NaN }, 100)).toMatchObject({ sommaSaldi: null, quadra: false, controlli: [{ codice: "dati_non_validi" }] });
    const conScartati = saldiPerSalvadanaio(
      [...MOVIMENTI, { data: "2026-01-01", tipo: "spesa", importo: -500, salvadanaio: "op-1", voce: "Opere" }],
      SALVADANAI,
    );
    const risultato = quadratura(conScartati, 31000);
    expect(risultato.quadra).toBe(true);
    expect(risultato.controlli).toEqual([expect.objectContaining({ codice: "movimenti_scartati", livello: "avviso" })]);
  });

  it("in centesimi interi: 0,10 + 0,20 fa 0,30", () => {
    const saldi = saldiPerSalvadanaio([
      { data: "2026-01-01", tipo: "versamento", importo: 0.1, salvadanaio: "x" },
      { data: "2026-01-01", tipo: "versamento", importo: 0.2, salvadanaio: "x" },
    ]);
    expect(saldi.saldi.x).toBe(0.3);
    expect(quadratura(saldi, 0.3).quadra).toBe(true);
  });
});

describe("stato del salvadanaio di un'operazione", () => {
  it("speso (anche fuori banca), disponibile, budget residuo e capitale che manca", () => {
    const operazione = SALVADANAI[2] as Salvadanaio;
    expect(statoSalvadanaioOperazione(operazione, MOVIMENTI)).toEqual({
      budget: 50000,
      bloccato: 5000,
      saldo: 20000,
      speso: 12800,
      incassato: 300,
      disponibile: 15000,
      budgetResiduo: 37200,
      margine: -17200,
      serveCapitale: true,
      capitaleMancante: 17200,
      scartati: [],
      controlli: [],
    });
  });

  it("budget o soldi bloccati non validi e movimenti con errori: segnalati, non contati", () => {
    const operazione: Salvadanaio = { id: "op-1", nome: "Via delle Prove 1", tipo: "operazione", budget: -1, bloccato: Number.NaN };
    const movimenti: MovimentoCassa[] = [
      ...MOVIMENTI,
      { data: "2026-04-01", tipo: "spesa", importo: -3000, salvadanaio: "op-1", voce: "Opere" },
    ];
    const stato = statoSalvadanaioOperazione(operazione, movimenti);
    expect(stato).toMatchObject({ budget: null, bloccato: 0, saldo: 20000, speso: 12800, serveCapitale: false });
    expect(stato.scartati).toHaveLength(1);
    expect(stato.controlli.map((controllo) => controllo.codice).sort()).toEqual(["dati_non_validi", "dati_non_validi", "movimenti_scartati"]);
  });

  it("senza budget non si sa se serve capitale", () => {
    const senzaBudget: Salvadanaio = { id: "op-1", nome: "Via delle Prove 1", tipo: "operazione" };
    expect(statoSalvadanaioOperazione(senzaBudget, MOVIMENTI)).toMatchObject({
      budget: null,
      budgetResiduo: null,
      margine: null,
      serveCapitale: false,
      capitaleMancante: 0,
      disponibile: 20000,
    });
  });
});

describe("chi ha messo cosa", () => {
  it("le sei componenti, per persona e operazione", () => {
    expect(chiHaMessoCosa(MOVIMENTI, SALVADANAI)).toEqual([
      {
        persona: LUCIA,
        operazione: "Via delle Prove 1",
        salvadanaio: "op-1",
        versamenti: 15000,
        spostamentiDentro: 0,
        speseFuoriBanca: 0,
        restituzioni: 2000,
        spostamentiFuori: 0,
        incassiFuoriBanca: 300,
        netto: 12700,
      },
      {
        persona: MARIO,
        operazione: "Via delle Prove 1",
        salvadanaio: "op-1",
        versamenti: 0,
        spostamentiDentro: 20000,
        speseFuoriBanca: 800,
        restituzioni: 0,
        spostamentiFuori: 1000,
        incassiFuoriBanca: 0,
        netto: 19800,
      },
    ]);
  });

  it("i movimenti sul salvadanaio personale e quelli senza persona non contano", () => {
    expect(
      chiHaMessoCosa(
        [
          { data: "2026-01-10", tipo: "versamento", importo: 500, salvadanaio: "p-mario", persona: MARIO },
          { data: "2026-01-10", tipo: "versamento", importo: 500, salvadanaio: "op-1" },
          { data: "2026-01-10", tipo: "versamento", importo: 500, salvadanaio: "sconosciuto", persona: MARIO },
        ],
        SALVADANAI,
      ),
    ).toEqual([]);
  });

  it("l'ordine è lo stesso su ogni motore (per codice dei caratteri)", () => {
    const salvadanai: Salvadanaio[] = [{ id: "op", nome: "Op", tipo: "operazione", operazione: "Op" }];
    const movimenti: MovimentoCassa[] = ["beta", "Alfa", "alfa"].map((persona) => ({
      data: "2026-01-01",
      tipo: "versamento",
      importo: 1,
      salvadanaio: "op",
      persona,
    }));
    expect(chiHaMessoCosa(movimenti, salvadanai).map((voce) => voce.persona)).toEqual(["Alfa", "alfa", "beta"]);
  });

  it("nell'ordine accenti e maiuscole non spostano i nomi in fondo", () => {
    const salvadanai: Salvadanaio[] = [{ id: "op", nome: "Op", tipo: "operazione", operazione: "Op" }];
    const movimenti: MovimentoCassa[] = ["Zeno Prova", "Élise Esempio", "elena Esempio", "Ugo Finto"].map((persona) => ({
      data: "2026-01-01",
      tipo: "versamento",
      importo: 1,
      salvadanaio: "op",
      persona,
    }));
    expect(chiHaMessoCosa(movimenti, salvadanai).map((voce) => voce.persona)).toEqual([
      "elena Esempio",
      "Élise Esempio",
      "Ugo Finto",
      "Zeno Prova",
    ]);
  });

  it("i movimenti con errori non contano in «chi ha messo cosa»", () => {
    const apporti = chiHaMessoCosa(
      [
        { data: "2026-01-10", tipo: "versamento", importo: 500, salvadanaio: "op-1", persona: MARIO },
        { data: "2026-01-11", tipo: "versamento", importo: -500, salvadanaio: "op-1", persona: MARIO },
        { data: "2026-01-12", tipo: "restituzione", importo: Number.NaN, salvadanaio: "op-1", persona: MARIO },
      ],
      SALVADANAI,
    );
    expect(apporti.map((voce) => [voce.persona, voce.versamenti, voce.restituzioni, voce.netto])).toEqual([[MARIO, 500, 0, 500]]);
  });

  it("elenchi letti male dal database: niente eccezioni, contano solo i salvadanai scritti bene", () => {
    expect(chiHaMessoCosa(MOVIMENTI, null as unknown as Salvadanaio[])).toEqual([]);
    expect(chiHaMessoCosa(MOVIMENTI, "salvadanai" as unknown as Salvadanaio[])).toEqual([]);
    expect(chiHaMessoCosa(null as unknown as MovimentoCassa[], SALVADANAI)).toEqual([]);
    const conVociRotte = [null, 7, { nome: "Senza id" }, ...SALVADANAI] as unknown as Salvadanaio[];
    expect(chiHaMessoCosa(MOVIMENTI, conVociRotte)).toEqual(chiHaMessoCosa(MOVIMENTI, SALVADANAI));
  });
});

describe("validazione dei movimenti", () => {
  const base: MovimentoCassa = { data: "2026-01-10", tipo: "versamento", importo: 100, salvadanaio: "op-1", persona: MARIO };
  const codici = (movimento: MovimentoCassa, salvadanai?: Salvadanaio[]): string[] =>
    validaMovimento(movimento, salvadanai).map((controllo) => controllo.codice);

  it("un movimento giusto non ha controlli", () => {
    expect(validaMovimento(base, SALVADANAI)).toEqual([]);
    for (const movimento of MOVIMENTI) expect(validaMovimento(movimento, SALVADANAI)).toEqual([]);
  });

  it("tipo, data e importo", () => {
    expect(codici({ ...base, tipo: "regalo" as string as TipoMovimento })).toEqual(["tipo_non_valido"]);
    expect(codici({ ...base, data: "2026-02-30" })).toEqual(["data_non_valida"]);
    expect(codici({ ...base, importo: 0 })).toEqual(["importo_non_valido"]);
    expect(codici({ ...base, importo: -5 })).toEqual(["importo_non_valido"]);
    expect(codici({ ...base, importo: Number.NaN })).toEqual(["importo_non_valido"]);
  });

  it("movimento letto male: niente eccezioni", () => {
    expect(codici(null as unknown as MovimentoCassa)).toEqual(["movimento_non_valido"]);
    expect(codici({ ...base, salvadanaio: "" }, SALVADANAI)).toEqual(["salvadanaio_mancante"]);
    expect(codici({ ...base, salvadanaio: undefined as unknown as string })).toEqual(["salvadanaio_mancante"]);
  });

  it("elenco dei salvadanai letto male: se non è un elenco vale come non passato, le voci rotte si saltano", () => {
    expect(codici({ ...base, salvadanaio: "boh" }, null as unknown as Salvadanaio[])).toEqual([]);
    expect(codici({ ...base, salvadanaio: "boh" }, "salvadanai" as unknown as Salvadanaio[])).toEqual([]);
    const conVociRotte = [null, { nome: "Senza id" }, ...SALVADANAI] as unknown as Salvadanaio[];
    expect(codici({ ...base, salvadanaio: "boh" }, conVociRotte)).toEqual(["salvadanaio_sconosciuto"]);
    expect(validaMovimento(base, conVociRotte)).toEqual([]);
  });

  it("verso quale salvadanaio: solo e sempre per gli spostamenti", () => {
    expect(codici({ ...base, tipo: "spostamento" })).toEqual(["verso_mancante"]);
    expect(codici({ ...base, tipo: "spostamento", versoSalvadanaio: "op-1" })).toEqual(["verso_uguale"]);
    expect(codici({ ...base, versoSalvadanaio: "p-mario" })).toEqual(["verso_non_ammesso"]);
    expect(codici({ ...base, tipo: "spostamento", versoSalvadanaio: "altrove" }, SALVADANAI)).toEqual(["salvadanaio_sconosciuto"]);
  });

  it("voce e fuori banca solo per spese e incassi", () => {
    expect(codici({ ...base, voce: "Opere" })).toEqual(["voce_non_ammessa"]);
    expect(codici({ ...base, fuoriBanca: true })).toEqual(["fuori_banca_non_ammesso"]);
    expect(codici({ ...base, tipo: "spesa", fuoriBanca: true, persona: null })).toEqual(["persona_mancante"]);
    expect(codici({ ...base, tipo: "spesa", fuoriBanca: true, salvadanaio: "p-mario" }, SALVADANAI)).toEqual([
      "fuori_banca_non_ammesso",
    ]);
  });

  it("salvadanaio sconosciuto; versamento su un'operazione senza persona: avviso", () => {
    expect(codici({ ...base, salvadanaio: "boh" }, SALVADANAI)).toEqual(["salvadanaio_sconosciuto"]);
    const senzaPersona = validaMovimento({ ...base, persona: null }, SALVADANAI);
    expect(senzaPersona).toEqual([expect.objectContaining({ codice: "persona_mancante", livello: "avviso" })]);
    // Senza l'elenco dei salvadanai non si può sapere: nessun avviso.
    expect(validaMovimento({ ...base, persona: null })).toEqual([]);
  });
});
