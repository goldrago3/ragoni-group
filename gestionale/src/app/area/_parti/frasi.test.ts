// Le frasi dell'area nelle due lingue: i testi della specifica riempiti con i numeri giusti, i
// numeri in lettere, le condizioni dei contratti, gli avvisi. Dove la specifica ha un esempio
// («Tre operazioni: due aperte, una chiusa.», «55% fatto, 62% previsto a oggi»), la frase
// composta deve venire identica. Gli spazi fissi dei numeri diventano spazi normali per leggere.
import { describe, expect, it } from "vitest";
import {
  aggiornatoAl,
  cifreUnaAUna,
  contatoreAvvisi,
  cosaIncasso,
  dataBreve,
  descriviLavori,
  dettaglioContratto,
  enunciato,
  euro,
  formatoFile,
  indirizzoSuUnaRiga,
  inLettere,
  introOperazioni,
  messaggioPassword,
  nomeTipo,
  quandoRealizzato,
  riempi,
  sottoEnunciato,
  testoAvviso,
  testoValoreStima,
  valoreOperazioni,
  valoreRealizzato,
} from "./frasi";
import { TESTI, testiArea } from "./testi";

const IT = testiArea("it");
const EN = testiArea("en");

/** Gli spazi fissi (tra cifra e simbolo dell'euro, nelle superfici) diventano spazi normali. */
function piano(testo: string | null): string | null {
  return testo === null ? null : testo.replace(/[  ]/g, " ");
}

// ─── I testi ────────────────────────────────────────────────────────────────────────────────

function segnaposto(testo: string): string[] {
  return [...testo.matchAll(/\{(\w+)\}/g)].map((m) => m[1] ?? "").sort();
}

/** Confronta due alberi di testi: stesse chiavi, stessi segnaposto, stesse lunghezze delle liste. */
function differenze(it: unknown, en: unknown, percorso: string): string[] {
  if (typeof it === "string") {
    if (typeof en !== "string") return [`${percorso}: manca in inglese`];
    if (en.trim() === "") return [`${percorso}: vuoto in inglese`];
    return segnaposto(it).join() === segnaposto(en).join() ? [] : [`${percorso}: segnaposto diversi`];
  }
  if (Array.isArray(it)) {
    return Array.isArray(en) && en.length === it.length ? [] : [`${percorso}: liste diverse`];
  }
  if (typeof it === "object" && it !== null) {
    if (typeof en !== "object" || en === null) return [`${percorso}: manca in inglese`];
    const chiavi = new Set([...Object.keys(it), ...Object.keys(en)]);
    return [...chiavi].flatMap((chiave) =>
      differenze((it as Record<string, unknown>)[chiave], (en as Record<string, unknown>)[chiave], `${percorso}.${chiave}`),
    );
  }
  return [];
}

describe("i testi delle due lingue", () => {
  it("hanno le stesse chiavi e gli stessi segnaposto", () => {
    expect(differenze(TESTI.it, TESTI.en, "testi")).toEqual([]);
  });

  it("riempi lascia in vista un segnaposto senza valore", () => {
    expect(riempi("Oggi hai {capitale} in {n} operazioni.", { capitale: "1 €" })).toBe("Oggi hai 1 € in {n} operazioni.");
  });
});

// ─── Numeri e date ──────────────────────────────────────────────────────────────────────────

describe("numeri e date nella lingua di chi legge", () => {
  it("euro interi; i centesimi solo dove ci sono e servono", () => {
    expect(piano(euro(75000, "it"))).toBe("75.000 €");
    expect(piano(euro(75000, "en"))).toBe("€75,000");
    expect(piano(euro(1400.5, "it", true))).toBe("1.400,50 €");
    expect(piano(euro(1400, "it", true))).toBe("1.400 €");
  });

  it("date brevi e lunghe, mesi delle stime", () => {
    expect(dataBreve("2027-04-30", "it")).toBe("30/04/2027");
    expect(dataBreve("2027-04-30", "en")).toBe("30 Apr 2027");
    expect(aggiornatoAl(IT, "it", "2026-12-07")).toBe("Dati aggiornati al 7 dicembre 2026");
    expect(testoValoreStima(IT, "it", { tipo: "mese" }, "2027-04")).toBe("aprile 2027");
    expect(testoValoreStima(IT, "it", { tipo: "mesi" }, "18")).toBe("18 mesi");
    expect(testoValoreStima(EN, "en", { tipo: "mesi" }, "1")).toBe("1 month");
    expect(piano(testoValoreStima(IT, "it", { tipo: "euro" }, "2800.00"))).toBe("2.800 €");
  });

  it("i numeri piccoli in lettere, gli altri in cifre", () => {
    expect(inLettere(2, IT, "it")).toBe("due");
    expect(inLettere(3, EN, "en")).toBe("three");
    expect(inLettere(7, IT, "it")).toBe("7");
  });
});

// ─── Panoramica ─────────────────────────────────────────────────────────────────────────────

describe("panoramica", () => {
  it("l'enunciato per due, una e nessuna operazione aperta", () => {
    expect(piano(enunciato(IT, "it", 2, 75000))).toBe("Oggi hai 75.000 € in due operazioni aperte.");
    expect(piano(enunciato(EN, "en", 2, 75000))).toBe("Today you have €75,000 in two open deals.");
    expect(piano(enunciato(IT, "it", 1, 40000))).toBe("Oggi hai 40.000 € in una operazione aperta.");
    expect(enunciato(IT, "it", 0, 0)).toBe(IT.panoramica.enunciatoZero);
  });

  it("la frase sotto, con le chiuse e le cifre rientrate", () => {
    expect(piano(sottoEnunciato(IT, "it", 1, 60000, 11240))).toBe(
      "Una operazione è chiusa. Dall’inizio ti sono rientrati 60.000 € di capitale e 11.240 € tra interessi e utili.",
    );
    expect(piano(sottoEnunciato(IT, "it", 2, 60000, 11240))).toMatch(/^Due operazioni sono chiuse\./);
    expect(piano(sottoEnunciato(IT, "it", 0, 0, 1400))).toBe("Dall’inizio ti sono rientrati 0 € di capitale e 1.400 € tra interessi e utili.");
    expect(sottoEnunciato(IT, "it", 0, 0, 0)).toBe(IT.panoramica.sottoNiente);
  });

  it("«2 attive, 1 chiusa», accordato al numero", () => {
    expect(valoreOperazioni(IT, "it", 2, 1)).toBe("2 attive, 1 chiusa");
    expect(valoreOperazioni(IT, "it", 1, 0)).toBe("1 attiva, 0 chiuse");
    expect(valoreOperazioni(IT, "it", 1, 2)).toBe("1 attiva, 2 chiuse");
    expect(valoreOperazioni(EN, "en", 2, 1)).toBe("2 active, 1 closed");
  });

  it("che cosa è il prossimo incasso", () => {
    expect(cosaIncasso(IT, { tipo: "rata", n: 2, di: 3 })).toBe("Interessi, rata 2 di 3");
    expect(cosaIncasso(IT, { tipo: "rimborso" })).toBe(IT.panoramica.prossimoRimborso);
    expect(cosaIncasso(IT, { tipo: "rientro", prestito: true })).toBe(IT.panoramica.prossimoRientroPrestito);
  });
});

// ─── Operazioni ─────────────────────────────────────────────────────────────────────────────

describe("operazioni", () => {
  it("l'introduzione col conteggio, come nella specifica", () => {
    expect(introOperazioni(IT, "it", 2, 1)).toBe(IT.operazioni.intro);
    expect(introOperazioni(EN, "en", 2, 1)).toBe(EN.operazioni.intro);
    expect(introOperazioni(IT, "it", 1, 0)).toBe("Una operazione, aperta.");
    expect(introOperazioni(IT, "it", 2, 0)).toBe("Due operazioni, entrambe aperte.");
    expect(introOperazioni(IT, "it", 0, 3)).toBe("Tre operazioni, tutte chiuse.");
  });

  it("le condizioni del contratto in una riga, senza inventare dati che mancano", () => {
    const prestito = {
      formula: "prestito" as const,
      tassoAnnuo: 0.07,
      periodicitaInteressi: "semestrale" as const,
      quotaUtile: null,
      compensoPercentuale: null,
      compensoFisso: null,
      dataInizio: "2026-05-01",
      scadenza: "2027-11-01",
    };
    expect(dettaglioContratto(prestito, "it")).toBe("7% annuo, interessi ogni sei mesi, 18 mesi");
    expect(dettaglioContratto(prestito, "en")).toBe("7% a year, interest every six months, 18 months");
    const quota = { ...prestito, formula: "quota_utile" as const, tassoAnnuo: null, periodicitaInteressi: null, quotaUtile: 0.5, scadenza: "2028-05-01" };
    expect(dettaglioContratto(quota, "it")).toBe("50% dell’utile, 24 mesi");
    expect(dettaglioContratto({ ...prestito, tassoAnnuo: null, periodicitaInteressi: null, dataInizio: null, scadenza: null }, "it")).toBe("");
  });

  it("il tipo, con l'asta davanti", () => {
    expect(nomeTipo(IT, "frazionamento", "asta")).toBe("Asta, frazionamento");
    expect(nomeTipo(IT, "cambio_uso", "mercato")).toBe("Cambio d’uso");
    expect(nomeTipo(IT, null, "mercato")).toBeNull();
    expect(nomeTipo(EN, null, "asta")).toBe("Court auction");
  });

  it("i lavori in elenco e nella scheda", () => {
    const inLavori = {
      stato: "in_lavori",
      unita: [],
      fineLavori: null,
      lavoriRealizzato: 55,
      lavoriPrevisto: 62,
      prossimaTappa: "Posa dei pavimenti",
      prossimaData: "2027-01-15",
    };
    expect(descriviLavori(IT, "it", inLavori, "elenco")).toEqual({
      testo: "55% fatto, 62% previsto a oggi",
      realizzato: 55,
      previsto: 62,
      prossima: "Posa dei pavimenti, entro il 15 gennaio 2027",
    });
    expect(descriviLavori(IT, "it", inLavori, "scheda")?.prossima).toBe("Prossima tappa: Posa dei pavimenti, entro il 15 gennaio 2027.");
    expect(descriviLavori(IT, "it", { ...inLavori, lavoriPrevisto: null }, "elenco")?.testo).toBe("55% fatto");
    expect(descriviLavori(IT, "it", { ...inLavori, lavoriRealizzato: null }, "elenco")?.testo).toBe(IT.operazioni.lavoriNonDisponibili);
    const finiti = { ...inLavori, stato: "in_vendita", fineLavori: "2025-11-28", lavoriRealizzato: null, lavoriPrevisto: null };
    expect(descriviLavori(IT, "it", finiti, "elenco")).toEqual({ testo: "Finiti, 28/11/2025", realizzato: null, previsto: null, prossima: null });
    expect(descriviLavori(IT, "it", { ...finiti, stato: "acquistata", fineLavori: null }, "elenco")?.testo).toBe("Non ancora iniziati");
    expect(descriviLavori(IT, "it", { ...finiti, stato: "abbandonata" }, "elenco")).toBeNull();
  });

  it("il realizzato: unità vendute su quante, durata, giorno del movimento", () => {
    const unita = { voce: "unitaVendute" as const, valore: 1, su: 2, data: null, movimenti: 0 };
    expect(valoreRealizzato(IT, "it", unita)).toBe("1 di 2");
    expect(valoreRealizzato(IT, "it", { voce: "durata", valore: 13, data: null, movimenti: 0 })).toBe("13 mesi");
    expect(valoreRealizzato(IT, "it", { voce: "versato", valore: null, data: null, movimenti: 0 })).toBeNull();
    expect(quandoRealizzato(IT, "it", { voce: "versato", valore: 60000, data: "2025-03-10", movimenti: 1 })).toBe("il 10/03/2025");
    expect(quandoRealizzato(IT, "it", { voce: "interessi", valore: 2800, data: "2026-10-31", movimenti: 2 })).toBe("ultimo il 31/10/2026");
    expect(quandoRealizzato(IT, "it", { voce: "rientrato", valore: 0, data: null, movimenti: 0 })).toBeNull();
  });
});

// ─── Avvisi ─────────────────────────────────────────────────────────────────────────────────

describe("avvisi: il fatto e il numero", () => {
  it("pagamento, unità venduta, lavori", () => {
    expect(piano(testoAvviso(IT, "it", "pagamento", { movimento: "interessi", importo: 1400 }))).toBe(
      "Abbiamo registrato un pagamento a te: interessi, 1.400 €.",
    );
    expect(piano(testoAvviso(IT, "it", "pagamento", { movimento: "rimborso_capitale", importo: "30000.00" }))).toBe(
      "Abbiamo registrato un pagamento a te: rimborso del capitale, 30.000 €.",
    );
    expect(piano(testoAvviso(IT, "it", "venduta", { unita: "Unità A", mq: 70, prezzo: 165000 }))).toBe("Unità A, 70 m², venduta a 165.000 €.");
    expect(testoAvviso(IT, "it", "venduta", { unita: "Unità A", mq: null, prezzo: null })).toBe("Unità A venduta.");
    expect(testoAvviso(IT, "it", "lavori", { realizzato: 40, previsto: 35 })).toBe("Lavori al 40%. A oggi era previsto il 35%.");
    expect(testoAvviso(IT, "it", "lavori", { realizzato: 40, previsto: null })).toBe("Lavori al 40%.");
  });

  it("senza i dati del fatto il testo resta vuoto: basta il titolo", () => {
    expect(testoAvviso(IT, "it", "pagamento", {})).toBe("");
    expect(testoAvviso(IT, "it", "pagamento", { movimento: "versamento", importo: 100 })).toBe("");
    expect(testoAvviso(IT, "it", "venduta", { prezzo: 100 })).toBe("");
    expect(testoAvviso(IT, "it", "lavori", { realizzato: "molto" })).toBe("");
  });
});

// ─── Profilo e documenti ────────────────────────────────────────────────────────────────────

describe("profilo e documenti", () => {
  it("l'indirizzo su una riga, null se non c'è niente", () => {
    expect(indirizzoSuUnaRiga({ indirizzo: "Via delle Prove 1", cap: "09100", comune: "Città Esempio", provincia: "CA", nazione: "IT" })).toBe(
      "Via delle Prove 1, 09100 Città Esempio (CA)",
    );
    expect(indirizzoSuUnaRiga({ indirizzo: null, cap: null, comune: "Borgo Finto", provincia: null, nazione: "FR" })).toBe("Borgo Finto, FR");
    expect(indirizzoSuUnaRiga({ indirizzo: null, cap: null, comune: null, provincia: null, nazione: null })).toBeNull();
  });

  it("le ultime cifre dell'IBAN una per una, formato e peso dei file", () => {
    expect(cifreUnaAUna("421")).toBe("4 2 1");
    expect(formatoFile(IT, "application/pdf", "contratto.pdf", 412 * 1024)).toBe("PDF, 412 KB");
    expect(formatoFile(IT, "application/vnd.openxmlformats-officedocument.wordprocessingml.document", "verbale.docx", 2000)).toBe("DOCX, 2 KB");
    expect(formatoFile(IT, "application/pdf", "piccolo.pdf", 10)).toBe("PDF, 1 KB");
  });

  it("i messaggi del cambio password in inglese, riconosciuti dall'inizio", () => {
    expect(messaggioPassword("La password attuale non è corretta.", "en")).toBe("The current password is not correct.");
    expect(messaggioPassword("La password deve avere almeno 12 caratteri.", "en")).toBe("The password must have at least 12 characters.");
    expect(messaggioPassword("Un errore mai visto.", "en")).toBe("The password could not be changed. Try again.");
    expect(messaggioPassword("La password attuale non è corretta.", "it")).toBe("La password attuale non è corretta.");
  });
});

describe("avvisi da leggere nel menu", () => {
  it("la frase per i lettori di schermo: «1 nuovo» della specifica, il plurale per gli altri", () => {
    expect(contatoreAvvisi(testiArea("it"), 1)).toEqual({ numero: 1, testo: "1 nuovo" });
    expect(contatoreAvvisi(testiArea("it"), 4)).toEqual({ numero: 4, testo: "4 nuovi" });
    expect(contatoreAvvisi(testiArea("en"), 1)).toEqual({ numero: 1, testo: "1 new" });
    expect(contatoreAvvisi(testiArea("en"), 12)).toEqual({ numero: 12, testo: "12 new" });
  });

  it("senza avvisi da leggere niente quadratino", () => {
    expect(contatoreAvvisi(testiArea("it"), 0)).toBeNull();
    expect(contatoreAvvisi(testiArea("it"), -1)).toBeNull();
    expect(contatoreAvvisi(testiArea("en"), Number.NaN)).toBeNull();
  });
});
