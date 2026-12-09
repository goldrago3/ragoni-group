// Le forme dei parametri: dal JSON al modulo e ritorno senza perdere niente, righe e percentuali
// lette come le scrive una persona, differenze e controlli del motore dei conti.
import { describe, expect, it } from "vitest";
import { PARAMETRI_ESEMPIO } from "@/conti";
import { formaDi } from "./forme";
import {
  controllaVersione,
  differenze,
  prossimaVersione,
  righeDelModulo,
  schemaVersione,
  statoVersione,
  testoCanonico,
  valoreDa,
  valoriIniziali,
  versioneInVigore,
} from "./valori";

type Oggetto = Record<string, unknown>;

/** Senza validiDal: nel database la data sta nella colonna valido_dal, non nel JSON. */
function senzaData<T extends { validiDal: string }>(gruppo: T): Oggetto {
  const { validiDal: _data, ...resto } = gruppo;
  return resto;
}

const ESEMPI: Record<string, Oggetto> = {
  calcolo: senzaData(PARAMETRI_ESEMPIO.calcolo),
  vendite: senzaData(PARAMETRI_ESEMPIO.vendite),
  imposte: senzaData(PARAMETRI_ESEMPIO.imposte),
  max_veloce: senzaData(PARAMETRI_ESEMPIO.maxVeloce),
  renovation: senzaData(PARAMETRI_ESEMPIO.renovation),
  aste: { offertaMinima: 0.75, ribasso: 0.25 },
  conservazione: { richiesteMesi: 24, iscrittiDisiscrittiMesi: 1, tentativiGiorni: 90, fattureAnni: 10, documentiOperazioneAnni: 10 },
  societa: {
    group: {
      denominazione: "Società Esempio Srl",
      partitaIva: "11111118904",
      regimeFiscale: "RF01",
      sede: { indirizzo: "Via dell'Esempio", numeroCivico: "1", cap: "09100", comune: "Città Esempio", provincia: "CA", nazione: "IT" },
      rea: { ufficio: "CA", numero: "000001", capitaleSociale: "10000.00", socioUnico: false, inLiquidazione: false },
      contatti: { email: "amministrazione@esempio.test" },
      pagamento: { iban: "IT60X0542811101000000123456", istitutoFinanziario: "Banca Esempio" },
      prefissoNumero: "G",
    },
    renovation: {
      denominazione: "Altra Società Esempio Srl",
      partitaIva: "22222228904",
      regimeFiscale: "RF01",
      sede: { indirizzo: "Via dell'Esempio", numeroCivico: "1", cap: "09100", comune: "Città Esempio", provincia: "CA", nazione: "IT" },
      rea: { ufficio: "CA", numero: "000002", capitaleSociale: "10000.00", socioUnico: true, inLiquidazione: false },
      contatti: { email: "renovation@esempio.test" },
      pagamento: { iban: "IT60X0542811101000000123456", istitutoFinanziario: "Banca Esempio" },
      prefissoNumero: "R",
    },
  },
};

/** Come arriva il modulo: i valori scritti, più data, nota e comando. */
function inviato(valori: Record<string, string>, altro: Record<string, string> = {}) {
  return { validoDal: "2027-01-01", nota: "Prova di lettura", intento: "anteprima", ...valori, ...altro };
}

function leggi(chiave: string, valori: Record<string, string>, precedente: Oggetto | null = ESEMPI[chiave] ?? null) {
  const forma = formaDi(chiave, precedente);
  const campi = inviato(valori);
  const esito = schemaVersione(forma.campi, Object.keys(campi)).safeParse(campi);
  if (!esito.success) return { ok: false as const, errori: esito.error.issues.map((i) => ({ campo: i.path.join("."), messaggio: i.message })) };
  return { ok: true as const, valore: valoreDa(forma.campi, esito.data as Oggetto, Object.keys(campi), precedente) };
}

describe("dal JSON al modulo e ritorno", () => {
  it.each(Object.keys(ESEMPI))("il gruppo %s torna identico", (chiave) => {
    const valore = ESEMPI[chiave] as Oggetto;
    const forma = formaDi(chiave, valore);
    const esito = leggi(chiave, valoriIniziali(forma.campi, valore));
    expect(esito).toEqual({ ok: true, valore });
  });

  it("le percentuali si scrivono all'italiana e si salvano come frazioni", () => {
    const valori = valoriIniziali(formaDi("calcolo", ESEMPI.calcolo).campi, ESEMPI.calcolo);
    expect(valori["v.provvigioneAcquisto"]).toBe("3");
    expect(valori["v.tassoDenaroAnnuo"]).toBe("3,5");
    expect(valori["v.sogliaLavoriEuroMq"]).toBe("750");
    const esito = leggi("calcolo", { ...valori, "v.tassoDenaroAnnuo": "4,75", "v.sogliaLavoriEuroMq": "1.200" });
    expect(esito.ok && esito.valore.tassoDenaroAnnuo).toBe(0.0475);
    expect(esito.ok && esito.valore.sogliaLavoriEuroMq).toBe(1200);
  });

  it("lo scaglione senza limite resta «oltre» (null) e le righe vuote si ignorano", () => {
    const forma = formaDi("renovation", ESEMPI.renovation);
    const valori = valoriIniziali(forma.campi, ESEMPI.renovation);
    expect(valori["v.projectManagement.scaglioni.2.fino"]).toBeUndefined();
    expect(righeDelModulo(valori, "v.projectManagement.scaglioni")).toEqual([0, 1, 2, 3, 4]);
    const esito = leggi("renovation", { ...valori, "v.projectManagement.scaglioni.3.fino": "", "v.projectManagement.scaglioni.3.aliquota": "" });
    expect(esito.ok && (esito.valore.projectManagement as Oggetto).scaglioni).toEqual([
      { fino: 120000, aliquota: 0.09 },
      { fino: 350000, aliquota: 0.06 },
      { fino: null, aliquota: 0.04 },
    ]);
  });

  it("una riga scritta a metà chiede di completarla", () => {
    const forma = formaDi("max_veloce", ESEMPI.max_veloce);
    const valori = valoriIniziali(forma.campi, ESEMPI.max_veloce);
    const esito = leggi("max_veloce", { ...valori, "v.uscitePerZona.4.chiave": "Marina" });
    expect(esito.ok).toBe(false);
    expect(!esito.ok && esito.errori).toContainEqual({ campo: "v.uscitePerZona.4.valore", messaggio: "Completa la riga o svuotala tutta." });
  });

  it("una zona scritta due volte è un errore; una zona nuova si aggiunge", () => {
    const valori = valoriIniziali(formaDi("max_veloce", ESEMPI.max_veloce).campi, ESEMPI.max_veloce);
    const doppia = leggi("max_veloce", { ...valori, "v.uscitePerZona.4.chiave": "centro", "v.uscitePerZona.4.valore": "3.000" });
    expect(!doppia.ok && doppia.errori.map((e) => e.campo)).toContain("v.uscitePerZona.4.chiave");
    const nuova = leggi("max_veloce", { ...valori, "v.uscitePerZona.4.chiave": "Marina", "v.uscitePerZona.4.valore": "3.000" });
    expect(nuova.ok && nuova.valore.uscitePerZona).toEqual({ Centro: 3200, Semicentro: 2400, Periferia: 1700, Hinterland: 1400, Marina: 3000 });
  });

  it("data di validità e nota sono obbligatorie; i formati si controllano", () => {
    const forma = formaDi("societa", ESEMPI.societa);
    const campi = { ...valoriIniziali(forma.campi, ESEMPI.societa), "v.group.sede.cap": "9100", "v.group.sede.provincia": "ca" };
    const esito = schemaVersione(forma.campi, Object.keys(campi)).safeParse({ ...campi, validoDal: "", nota: "" });
    expect(esito.success).toBe(false);
    const campiSbagliati = esito.error?.issues.map((i) => i.path.join("."));
    expect(campiSbagliati).toEqual(expect.arrayContaining(["validoDal", "nota", "v.group.sede.cap"]));
    // La sigla in minuscolo si corregge da sola.
    expect(campiSbagliati).not.toContain("v.group.sede.provincia");
  });

  it("un gruppo sconosciuto prende la forma dai valori e non perde niente", () => {
    const valore = { valore: 1, attivo: true, nome: "Prova", elenco: [1, 2], strano: { "chiave.con.punti": 1 } };
    const forma = formaDi("prova", valore);
    expect(forma.dedotta).toBe(true);
    expect(leggi("prova", valoriIniziali(forma.campi, valore), valore)).toEqual({ ok: true, valore });
  });

  it("una chiave nuova dentro un gruppo noto resta nella versione nuova", () => {
    const valore = { ...ESEMPI.aste, nuovaRegola: 3 };
    const forma = formaDi("aste", valore);
    expect(forma.campi.map((c) => c.chiave)).toEqual(["offertaMinima", "ribasso", "nuovaRegola"]);
    expect(leggi("aste", valoriIniziali(forma.campi, valore), valore)).toEqual({ ok: true, valore });
  });
});

describe("differenze e controlli", () => {
  it("elenca solo le voci cambiate, con il nome che si legge", () => {
    const prima = ESEMPI.imposte as Oggetto;
    const dopo = structuredClone(prima) as { regimi: Record<string, Oggetto> };
    (dopo.regimi.societa as Oggetto).aliquota = 0.1;
    const { cambi, invariati } = differenze(formaDi("imposte", prima).campi, prima, dopo);
    expect(cambi).toEqual([
      expect.objectContaining({ voce: "Regimi d'acquisto › Acquisto come società › Aliquota", prima: "9%", dopo: "10%", tipo: "cambiato" }),
    ]);
    expect(invariati).toBeGreaterThan(20);
  });

  it("righe tolte e aggiunte si vedono", () => {
    const prima = ESEMPI.renovation as Oggetto;
    const dopo = { ...prima, tranche: [0.5, 0.5] };
    const { cambi } = differenze(formaDi("renovation", prima).campi, prima, dopo);
    expect(cambi.map((c) => [c.voce, c.tipo])).toEqual([
      ["Tranche della fee › Tranche 1", "cambiato"],
      ["Tranche della fee › Tranche 2", "cambiato"],
      ["Tranche della fee › Tranche 3", "tolto"],
    ]);
  });

  it("il motore dei conti ferma le tranche che non fanno 100% e il ROI limite sopra il max", () => {
    expect(controllaVersione("renovation", { ...ESEMPI.renovation, tranche: [0.5, 0.4] }, "2027-01-01").errori).toEqual([
      "Le tranche della fee devono sommare a 100%.",
    ]);
    expect(controllaVersione("max_veloce", { ...ESEMPI.max_veloce, roiLimite: 0.3 }, "2027-01-01").errori).toEqual([
      "Il ROI limite non può superare il ROI max.",
    ]);
    for (const [chiave, controllo] of [
      ["calcolo", "calcolo"],
      ["vendite", "vendite"],
      ["imposte", "imposte"],
      ["aste", "aste"],
    ] as const) {
      expect(controllaVersione(controllo, ESEMPI[chiave] as Oggetto, "2027-01-01").errori).toEqual([]);
    }
  });

  it("l'impronta dell'anteprima non dipende dall'ordine delle chiavi", () => {
    expect(testoCanonico({ b: 1, a: [{ y: 2, x: 1 }] })).toBe(testoCanonico({ a: [{ x: 1, y: 2 }], b: 1 }));
  });
});

describe("versioni nel tempo", () => {
  const versioni = [
    { id: "a", validoDal: "2026-01-01", creatoIl: "2025-12-01 10:00:00+00" },
    { id: "b", validoDal: "2026-06-01", creatoIl: "2026-05-01 10:00:00+00" },
    { id: "c", validoDal: "2026-06-01", creatoIl: "2026-05-02 10:00:00+00" },
    { id: "d", validoDal: "2027-01-01", creatoIl: "2026-11-01 10:00:00+00" },
  ];

  it("in vigore è la più recente già iniziata; a pari data vince l'ultima inserita", () => {
    const inVigore = versioneInVigore(versioni, "2026-12-09");
    expect(inVigore?.id).toBe("c");
    expect(versioni.map((v) => statoVersione(v, inVigore, "2026-12-09"))).toEqual(["superata", "superata", "in_vigore", "futura"]);
    expect(prossimaVersione(versioni, "2026-12-09")?.id).toBe("d");
    expect(versioneInVigore(versioni, "2025-01-01")).toBeNull();
  });
});
