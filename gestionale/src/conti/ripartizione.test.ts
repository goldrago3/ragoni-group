import { describe, expect, it } from "vitest";
import { inCentesimi } from "./numeri";
import {
  FORMULE_PARTECIPAZIONE,
  ripartisciOperazione,
  type FormulaPartecipazione,
  type PartecipanteRipartizione,
  type RisultatoRipartizione,
} from "./ripartizione";

// Nomi palesemente finti.
function riga(risultato: RisultatoRipartizione, id: string) {
  const trovata = risultato.righe.find((voce) => voce.id === id);
  if (trovata === undefined) throw new Error(`manca la riga ${id}`);
  return trovata;
}

function codici(risultato: RisultatoRipartizione): string[] {
  return risultato.controlli.map((controllo) => controllo.codice);
}

function generatore(seme: number): () => number {
  let stato = seme >>> 0;
  return () => {
    stato = (stato + 0x6d2b79f5) >>> 0;
    let t = stato;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

describe("ripartizione di un'operazione", () => {
  it("due soci: prima i capitali, poi l'utile per quota", () => {
    const risultato = ripartisciOperazione({
      cassaFinale: 130000,
      partecipanti: [
        { id: "a", nome: "Socio Alfa", formula: "socio", capitaleVersato: 60000, quota: 0.6 },
        { id: "b", nome: "Socio Beta", formula: "socio", capitaleVersato: 40000, quota: 0.4 },
      ],
    });
    expect(risultato.utile).toBe(30000);
    expect(riga(risultato, "a")).toMatchObject({ capitaleRestituito: 60000, quotaUtile: 18000, totale: 78000, perditaCapitale: 0 });
    expect(riga(risultato, "b")).toMatchObject({ capitaleRestituito: 40000, quotaUtile: 12000, totale: 52000 });
    expect(risultato.controlli).toEqual([]);
  });

  it("prestito a rendimento fisso pagato per primo, con interesse semplice", () => {
    const risultato = ripartisciOperazione({
      cassaFinale: 120000,
      partecipanti: [
        { id: "p", nome: "Prestatore Prova", formula: "prestito_fisso", capitaleVersato: 50000, tassoAnnuo: 0.08, mesi: 18 },
        { id: "s", nome: "Socio Unico", formula: "socio", capitaleVersato: 50000 },
      ],
    });
    // 50.000 × 8% × 18 / 12 = 6.000
    expect(riga(risultato, "p")).toMatchObject({ capitaleRestituito: 50000, interessi: 6000, quotaUtile: 0, totale: 56000 });
    // Un solo titolare di quota: la quota vale 1 anche se non è scritta.
    expect(riga(risultato, "s")).toMatchObject({ capitaleRestituito: 50000, quotaUtile: 14000, totale: 64000 });
    expect(risultato.utile).toBe(14000);
    expect(risultato.controlli).toEqual([]);
  });

  it("per conto dell'investitore: il compenso di gestione va a un beneficiario esterno", () => {
    const risultato = ripartisciOperazione({
      cassaFinale: 130000,
      partecipanti: [
        {
          id: "i",
          nome: "Investitore Esempio",
          formula: "conto_investitore",
          capitaleVersato: 100000,
          quota: 1,
          compensoGestione: { tipo: "percentuale", valore: 0.2, beneficiario: "Gestione Finta Srl" },
        },
      ],
    });
    expect(riga(risultato, "i")).toMatchObject({ quotaUtile: 30000, compensoPagato: 6000, totale: 124000 });
    expect(risultato.beneficiariEsterni).toEqual([{ beneficiario: "Gestione Finta Srl", importo: 6000 }]);
  });

  it("il compenso può andare a un altro partecipante", () => {
    const risultato = ripartisciOperazione({
      cassaFinale: 120000,
      partecipanti: [
        {
          id: "i",
          nome: "Investitore Esempio",
          formula: "conto_investitore",
          capitaleVersato: 90000,
          quota: 0.9,
          compensoGestione: { tipo: "percentuale", valore: 0.3, beneficiario: "g" },
        },
        { id: "g", nome: "Gestore Prova", formula: "socio", capitaleVersato: 10000, quota: 0.1 },
      ],
    });
    // Utile 20.000: 18.000 e 2.000. Compenso 30% di 18.000 = 5.400.
    expect(riga(risultato, "i")).toMatchObject({ quotaUtile: 18000, compensoPagato: 5400, totale: 102600 });
    expect(riga(risultato, "g")).toMatchObject({ quotaUtile: 2000, compensoRicevuto: 5400, totale: 17400 });
    expect(risultato.beneficiariEsterni).toEqual([]);
  });

  it("compenso fisso oltre la quota: pagato fin dove arriva; compenso su chi non investe per conto: ignorato", () => {
    const ridotto = ripartisciOperazione({
      cassaFinale: 110000,
      partecipanti: [
        {
          id: "i",
          nome: "Investitore Esempio",
          formula: "conto_investitore",
          capitaleVersato: 100000,
          compensoGestione: { tipo: "importo", valore: 15000, beneficiario: "Gestione Finta Srl" },
        },
      ],
    });
    expect(riga(ridotto, "i")).toMatchObject({ quotaUtile: 10000, compensoPagato: 10000, totale: 100000 });
    expect(codici(ridotto)).toEqual(["compenso_ridotto"]);

    const ignorato = ripartisciOperazione({
      cassaFinale: 110000,
      partecipanti: [
        {
          id: "s",
          nome: "Socio Unico",
          formula: "socio",
          capitaleVersato: 100000,
          compensoGestione: { tipo: "importo", valore: 1000, beneficiario: "Gestione Finta Srl" },
        },
      ],
    });
    expect(riga(ignorato, "s").totale).toBe(110000);
    expect(codici(ignorato)).toEqual(["compenso_ignorato"]);
  });

  it("la cassa non basta ai prestiti: pro quota tra loro, prima gli interessi", () => {
    const risultato = ripartisciOperazione({
      cassaFinale: 32500,
      partecipanti: [
        { id: "p1", nome: "Prestatore Uno", formula: "prestito_fisso", capitaleVersato: 40000, tassoAnnuo: 0.1, mesi: 12 },
        { id: "p2", nome: "Prestatore Due", formula: "prestito_fisso", capitaleVersato: 20000, tassoAnnuo: 0.1, mesi: 6 },
        { id: "s", nome: "Socio Unico", formula: "socio", capitaleVersato: 30000 },
      ],
    });
    // Dovuti 44.000 e 21.000 (65.000): la cassa va pro quota, 22.000 e 10.500.
    expect(riga(risultato, "p1")).toMatchObject({ interessi: 4000, capitaleRestituito: 18000, perditaCapitale: 22000, totale: 22000 });
    expect(riga(risultato, "p2")).toMatchObject({ interessi: 1000, capitaleRestituito: 9500, perditaCapitale: 10500 });
    expect(riga(risultato, "s")).toMatchObject({ capitaleRestituito: 0, perditaCapitale: 30000, totale: 0 });
    expect(risultato.perditaTotale).toBe(62500);
    expect(codici(risultato)).toEqual(["cassa_insufficiente"]);
  });

  it("pagamento parziale di un prestito: prima gli interessi (art. 1194 c.c.)", () => {
    const risultato = ripartisciOperazione({
      cassaFinale: 1000,
      partecipanti: [{ id: "p", nome: "Prestatore Prova", formula: "prestito_fisso", capitaleVersato: 10000, tassoAnnuo: 0.12, mesi: 12 }],
    });
    expect(riga(risultato, "p")).toMatchObject({
      interessi: 1000,
      capitaleRestituito: 0,
      interessiNonPagati: 200,
      perditaCapitale: 10000,
      totale: 1000,
    });
  });

  it("la cassa non copre i capitali: perdita pro quota del capitale, utile zero", () => {
    const risultato = ripartisciOperazione({
      cassaFinale: 80000,
      partecipanti: [
        { id: "a", nome: "Socio Alfa", formula: "socio", capitaleVersato: 60000, quota: 0.5 },
        { id: "b", nome: "Socio Beta", formula: "quota_utile", capitaleVersato: 40000, quota: 0.5 },
      ],
    });
    expect(riga(risultato, "a")).toMatchObject({ capitaleRestituito: 48000, perditaCapitale: 12000, quotaUtile: 0 });
    expect(riga(risultato, "b")).toMatchObject({ capitaleRestituito: 32000, perditaCapitale: 8000 });
    expect(risultato.utile).toBe(0);
    expect(codici(risultato)).toEqual(["cassa_insufficiente"]);
  });

  it("quote che non fanno 100%: riportate in proporzione; quota mancante con più titolari: zero", () => {
    const normalizzate = ripartisciOperazione({
      cassaFinale: 20000,
      partecipanti: [
        { id: "a", nome: "Socio Alfa", formula: "socio", capitaleVersato: 5000, quota: 0.5 },
        { id: "b", nome: "Socio Beta", formula: "socio", capitaleVersato: 5000, quota: 0.3 },
      ],
    });
    expect(riga(normalizzate, "a").quotaUtile).toBe(6250);
    expect(riga(normalizzate, "b").quotaUtile).toBe(3750);
    expect(normalizzate.controlli[0]).toMatchObject({ codice: "quote_normalizzate", livello: "avviso" });
    expect(normalizzate.controlli[0]?.messaggio).toContain("80,00%");

    const mancante = ripartisciOperazione({
      cassaFinale: 20000,
      partecipanti: [
        { id: "a", nome: "Socio Alfa", formula: "socio", capitaleVersato: 5000, quota: 1 },
        { id: "b", nome: "Socio Beta", formula: "socio", capitaleVersato: 5000 },
      ],
    });
    expect(riga(mancante, "a").quotaUtile).toBe(10000);
    expect(riga(mancante, "b").quotaUtile).toBe(0);
    expect(codici(mancante)).toEqual(["quota_mancante"]);
  });

  it("utile senza titolari: resta da ripartire, con errore", () => {
    const risultato = ripartisciOperazione({
      cassaFinale: 15000,
      partecipanti: [{ id: "p", nome: "Prestatore Prova", formula: "prestito_fisso", capitaleVersato: 10000, tassoAnnuo: 0, mesi: 12 }],
    });
    expect(risultato.utileNonRipartito).toBe(5000);
    expect(risultato.controlli).toEqual([expect.objectContaining({ codice: "utile_non_ripartito", livello: "errore" })]);
  });

  it("cassa negativa, mancante, dati sbagliati", () => {
    const negativa = ripartisciOperazione({
      cassaFinale: -5000,
      partecipanti: [{ id: "a", nome: "Socio Alfa", formula: "socio", capitaleVersato: 10000 }],
    });
    expect(negativa.cassaFinale).toBe(0);
    expect(riga(negativa, "a").perditaCapitale).toBe(10000);
    expect(codici(negativa)).toContain("cassa_negativa");

    expect(codici(ripartisciOperazione({ cassaFinale: null as unknown as number, partecipanti: [] }))).toEqual(["dati_mancanti"]);
    // NaN non è una cassa che manca: c'è scritto qualcosa che non è un numero.
    expect(codici(ripartisciOperazione({ cassaFinale: Number.NaN, partecipanti: [] }))).toEqual(["dati_non_validi"]);

    const sbagliati = ripartisciOperazione({
      cassaFinale: 10000,
      partecipanti: [
        { id: "a", nome: "Socio Alfa", formula: "socio", capitaleVersato: -1, quota: 0.5 },
        { id: "a", nome: "Socio Doppio", formula: "socio", capitaleVersato: 1000, quota: 0.5 },
        { id: "p", nome: "Prestatore Prova", formula: "prestito_fisso", capitaleVersato: 1000 },
        { id: "x", nome: "Formula Strana", formula: "baratto" as string as FormulaPartecipazione, capitaleVersato: 0 },
      ],
    });
    expect(codici(sbagliati)).toEqual(expect.arrayContaining(["dati_non_validi", "dati_mancanti"]));
    expect(riga(sbagliati, "p").interessi).toBe(0);
  });

  it("partecipanti letti male dal database: errore, niente eccezioni, le voci buone contano", () => {
    const senzaElenco = ripartisciOperazione({ cassaFinale: 1000, partecipanti: null as unknown as PartecipanteRipartizione[] });
    expect(codici(senzaElenco)).toEqual(["dati_mancanti", "utile_non_ripartito"]);
    expect(senzaElenco.righe).toEqual([]);
    expect(senzaElenco.utileNonRipartito).toBe(1000);

    const conVociRotte = ripartisciOperazione({
      cassaFinale: 12000,
      partecipanti: [null, "socio", { id: "a", nome: "Socio Alfa", formula: "socio", capitaleVersato: 10000 }] as unknown as PartecipanteRipartizione[],
    });
    expect(conVociRotte.controlli).toEqual([
      expect.objectContaining({ codice: "dati_non_validi", livello: "errore", messaggio: expect.stringContaining("n. 1 e n. 2") }),
    ]);
    expect(conVociRotte.righe.map((voce) => voce.id)).toEqual(["a"]);
    expect(riga(conVociRotte, "a")).toMatchObject({ capitaleRestituito: 10000, quotaUtile: 2000, totale: 12000 });
  });

  it("compenso di gestione fuori misura: errore e non applicato (mai tutto l'utile con un semplice avviso)", () => {
    // 20 è «20%» scritto senza la virgola: sarebbe il 2.000% dell'utile. 1,5 è il 150%.
    for (const valore of [20, 1.5, -0.1, Number.NaN]) {
      const risultato = ripartisciOperazione({
        cassaFinale: 130000,
        partecipanti: [
          {
            id: "i",
            nome: "Investitore Esempio",
            formula: "conto_investitore",
            capitaleVersato: 100000,
            compensoGestione: { tipo: "percentuale", valore, beneficiario: "Gestione Finta Srl" },
          },
        ],
      });
      expect(riga(risultato, "i")).toMatchObject({ quotaUtile: 30000, compensoPagato: 0, totale: 130000 });
      expect(risultato.beneficiariEsterni).toEqual([]);
      expect(risultato.controlli).toEqual([expect.objectContaining({ codice: "dati_non_validi", livello: "errore" })]);
    }
    const senzaBeneficiario = ripartisciOperazione({
      cassaFinale: 130000,
      partecipanti: [
        {
          id: "i",
          nome: "Investitore Esempio",
          formula: "conto_investitore",
          capitaleVersato: 100000,
          compensoGestione: { tipo: "importo", valore: 1000, beneficiario: "" },
        },
      ],
    });
    expect(riga(senzaBeneficiario, "i").compensoPagato).toBe(0);
    expect(codici(senzaBeneficiario)).toEqual(["dati_non_validi"]);
    // Al limite, il 100% dell'utile è un compenso valido.
    const tutto = ripartisciOperazione({
      cassaFinale: 130000,
      partecipanti: [
        {
          id: "i",
          nome: "Investitore Esempio",
          formula: "conto_investitore",
          capitaleVersato: 100000,
          compensoGestione: { tipo: "percentuale", valore: 1, beneficiario: "Gestione Finta Srl" },
        },
      ],
    });
    expect(riga(tutto, "i")).toMatchObject({ compensoPagato: 30000, totale: 100000 });
    expect(tutto.controlli).toEqual([]);
  });

  it("tasso del prestito oltre il 100% l'anno o quota negativa: errore, non conti sbagliati in silenzio", () => {
    const tasso = ripartisciOperazione({
      cassaFinale: 120000,
      partecipanti: [
        // 8 invece di 0,08: sarebbero interessi dell'800% l'anno.
        { id: "p", nome: "Prestatore Prova", formula: "prestito_fisso", capitaleVersato: 50000, tassoAnnuo: 8, mesi: 12 },
        { id: "s", nome: "Socio Unico", formula: "socio", capitaleVersato: 50000 },
      ],
    });
    expect(riga(tasso, "p")).toMatchObject({ interessi: 0, capitaleRestituito: 50000 });
    expect(tasso.controlli).toEqual([expect.objectContaining({ codice: "dati_non_validi", livello: "errore" })]);
    expect(tasso.controlli[0]?.messaggio).toContain("100%");

    const quota = ripartisciOperazione({
      cassaFinale: 20000,
      partecipanti: [
        { id: "a", nome: "Socio Alfa", formula: "socio", capitaleVersato: 5000, quota: 1 },
        { id: "b", nome: "Socio Beta", formula: "socio", capitaleVersato: 5000, quota: -0.5 },
      ],
    });
    expect(riga(quota, "b").quotaUtile).toBe(0);
    expect(codici(quota)).toEqual(["dati_non_validi"]);
  });

  it("mesi di interesse frazionari o molti (interessi residui su poco capitale): si contano; negativi o assurdi: errore", () => {
    // Chi chiama può passare i mesi che danno gli interessi ancora da pagare sul capitale rimasto:
    // 1.000 € all'8% per 2.400 mesi = 16.000 € di interessi. Il tetto dei 600 mesi vale per il piano.
    const residui = ripartisciOperazione({
      cassaFinale: 20000,
      partecipanti: [
        { id: "p", nome: "Prestatore Prova", formula: "prestito_fisso", capitaleVersato: 1000, tassoAnnuo: 0.08, mesi: (16000 * 12) / (1000 * 0.08) },
        { id: "s", nome: "Socio Unico", formula: "socio", capitaleVersato: 0 },
      ],
    });
    expect(residui.controlli).toEqual([]);
    expect(riga(residui, "p")).toMatchObject({ capitaleRestituito: 1000, interessi: 16000, totale: 17000 });
    expect(riga(residui, "s").quotaUtile).toBe(3000);

    const partecipanti = (mesi: number): PartecipanteRipartizione[] => [
      { id: "p", nome: "Prestatore Prova", formula: "prestito_fisso", capitaleVersato: 10000, tassoAnnuo: 0.06, mesi },
      { id: "s", nome: "Socio Unico", formula: "socio", capitaleVersato: 0 },
    ];
    expect(riga(ripartisciOperazione({ cassaFinale: 20000, partecipanti: partecipanti(7.5) }), "p").interessi).toBe(375);
    for (const mesi of [-1, 1e300, Number.MAX_VALUE]) {
      const sbagliati = ripartisciOperazione({ cassaFinale: 20000, partecipanti: partecipanti(mesi) });
      expect(riga(sbagliati, "p")).toMatchObject({ interessi: 0, capitaleRestituito: 10000 });
      expect(sbagliati.controlli).toEqual([expect.objectContaining({ codice: "dati_non_validi", livello: "errore" })]);
    }
  });

  it("proprietà: per partecipanti e casse a caso i conti tornano al centesimo", () => {
    const casuale = generatore(2026);
    for (let prova = 0; prova < 400; prova += 1) {
      const quanti = 1 + Math.floor(casuale() * 5);
      const partecipanti: PartecipanteRipartizione[] = Array.from({ length: quanti }, (_, indice) => {
        const formula = FORMULE_PARTECIPAZIONE[Math.floor(casuale() * FORMULE_PARTECIPAZIONE.length)] ?? "socio";
        return {
          id: `p${indice}`,
          nome: `Partecipante ${indice}`,
          formula,
          capitaleVersato: Math.round(casuale() * 10_000_000) / 100,
          tassoAnnuo: Math.round(casuale() * 1500) / 10000,
          mesi: Math.floor(casuale() * 36),
          quota: casuale() < 0.2 ? null : Math.round(casuale() * 100) / 100,
          // Percentuali anche oltre il 100% (scritte male): non si applicano, ma i conti tornano lo stesso.
          compensoGestione:
            casuale() < 0.5
              ? casuale() < 0.5
                ? { tipo: "percentuale", valore: Math.round(casuale() * 120) / 100, beneficiario: casuale() < 0.5 ? "p0" : "Gestione Finta Srl" }
                : { tipo: "importo", valore: Math.round(casuale() * 3_000_000) / 100, beneficiario: casuale() < 0.5 ? "p0" : "Gestione Finta Srl" }
              : null,
        };
      });
      const cassaFinale = Math.round(casuale() * 30_000_000) / 100;
      const risultato = ripartisciOperazione({ cassaFinale, partecipanti });

      const pagati = risultato.righe.reduce((somma, voce) => somma + inCentesimi(voce.totale), 0);
      const esterni = risultato.beneficiariEsterni.reduce((somma, voce) => somma + inCentesimi(voce.importo), 0);
      expect(pagati + esterni + inCentesimi(risultato.utileNonRipartito)).toBe(inCentesimi(cassaFinale));
      for (const voce of risultato.righe) {
        expect(voce.totale).toBeGreaterThanOrEqual(0);
        expect(voce.perditaCapitale).toBeGreaterThanOrEqual(0);
        expect(voce.capitaleRestituito).toBeLessThanOrEqual(voce.capitaleVersato);
        expect(voce.compensoPagato).toBeLessThanOrEqual(voce.quotaUtile);
      }
      partecipanti.forEach((partecipante, indice) => {
        const compenso = partecipante.compensoGestione;
        if (compenso?.tipo === "percentuale" && compenso.valore > 1) expect(risultato.righe[indice]?.compensoPagato).toBe(0);
      });
    }
  });
});
