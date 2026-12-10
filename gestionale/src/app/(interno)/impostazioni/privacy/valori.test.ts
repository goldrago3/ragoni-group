// Le regole della pagina Privacy senza database: tempi di conservazione con i valori di riserva,
// conferma col nome, indirizzi di ritorno, nomi delle richieste, testi in bozza dai parametri.
import { describe, expect, it } from "vitest";
import { informativaClienti, informativaInvestitori, registroTrattamenti, titolareDa } from "./testi";
import { confermaNome, durata, nomeRichiesta, paginaPrivacy, tempiDa, TEMPI_DI_RISERVA } from "./valori";

const ID = "11111111-2222-4333-8444-555555555555";

const SOCIETA = {
  group: {
    denominazione: "Società Finta Esempio Srl",
    partitaIva: "00000000000",
    sede: { indirizzo: "Via delle Prove", numeroCivico: "3", cap: "00000", comune: "Città Esempio", provincia: "EE" },
    contatti: { email: "privacy@esempio.test" },
  },
};

describe("tempi di conservazione", () => {
  it("dal parametro completo, senza valori di riserva", () => {
    const tempi = tempiDa({ richiesteMesi: 12, iscrittiDisiscrittiMesi: 2, tentativiGiorni: 30, fattureAnni: 11, documentiOperazioneAnni: 5 });
    expect(tempi).toEqual({ richiesteMesi: 12, iscrittiDisiscrittiMesi: 2, tentativiGiorni: 30, fattureAnni: 11, documentiOperazioneAnni: 5, diRiserva: [] });
  });

  it("quello che manca o non è un intero positivo prende il valore di riserva del database", () => {
    const tempi = tempiDa({ richiesteMesi: 0, fattureAnni: "10" });
    expect(tempi.richiesteMesi).toBe(TEMPI_DI_RISERVA.richiesteMesi);
    expect(tempi.fattureAnni).toBe(TEMPI_DI_RISERVA.fattureAnni);
    expect(tempi.diRiserva).toEqual(["richiesteMesi", "iscrittiDisiscrittiMesi", "tentativiGiorni", "fattureAnni"]);
    expect(tempi.documentiOperazioneAnni).toBeNull();
    expect(tempiDa(null).diRiserva).toHaveLength(4);
  });

  it("singolare e plurale", () => {
    expect(durata(1, "mesi")).toBe("1 mese");
    expect(durata(24, "mesi")).toBe("24 mesi");
    expect(durata(1, "anni")).toBe("1 anno");
    expect(durata(90, "giorni")).toBe("90 giorni");
    expect(durata(1, "richieste")).toBe("1 richiesta");
  });
});

describe("conferma col nome", () => {
  it("vale lo stesso nome senza badare a maiuscole, accenti e spazi", () => {
    expect(confermaNome("  prova   ESEMPIO ", "Prova Esempio")).toBe(true);
    expect(confermaNome("Nicolo Finto", "Nicolò Finto")).toBe(true);
  });

  it("un nome diverso, o vuoto, non vale", () => {
    expect(confermaNome("Prova Esmpio", "Prova Esempio")).toBe(false);
    expect(confermaNome("", "")).toBe(false);
    expect(confermaNome("cancella", "Prova Esempio")).toBe(false);
  });
});

describe("indirizzi e nomi", () => {
  it("si torna alla Privacy, con la persona solo se l'id è valido", () => {
    expect(paginaPrivacy(ID)).toBe(`/impostazioni/privacy?contatto=${ID}`);
    expect(paginaPrivacy("https://altro.esempio")).toBe("/impostazioni/privacy");
    expect(paginaPrivacy(null)).toBe("/impostazioni/privacy");
  });

  it("il nome di ogni richiesta nel registro", () => {
    expect(nomeRichiesta({ evento: "esportazione_dati", esito: null, fonte: null })).toBe("Esportazione dei dati");
    expect(nomeRichiesta({ evento: "cancellazione_dati", esito: "completa", fonte: null })).toBe("Cancellazione completa");
    expect(nomeRichiesta({ evento: "cancellazione_dati", esito: "parziale", fonte: null })).toBe("Cancellazione parziale");
    expect(nomeRichiesta({ evento: "cancellazione_dati", esito: null, fonte: "sito" })).toBe("Dati del sito cancellati");
  });
});

describe("testi in bozza", () => {
  it("il titolare viene dai dati della società; quello che manca resta vuoto", () => {
    expect(titolareDa(SOCIETA, "group")).toEqual({
      denominazione: "Società Finta Esempio Srl",
      partitaIva: "00000000000",
      sede: "Via delle Prove 3, 00000 Città Esempio (EE)",
      email: "privacy@esempio.test",
    });
    expect(titolareDa(SOCIETA, "renovation")).toEqual({ denominazione: null, partitaIva: null, sede: null, email: null });
  });

  it("le informative usano titolare e tempi dei parametri, e dicono dove mancano", () => {
    const tempi = tempiDa({ richiesteMesi: 12, iscrittiDisiscrittiMesi: 2, tentativiGiorni: 30, fattureAnni: 11, documentiOperazioneAnni: 5 });
    const investitori = informativaInvestitori(titolareDa(SOCIETA, "group"), tempi).flatMap((p) => p.testi).join(" ");
    expect(investitori).toContain("Società Finta Esempio Srl");
    expect(investitori).toContain("privacy@esempio.test");
    expect(investitori).toContain("11 anni");
    const clienti = informativaClienti(titolareDa(SOCIETA, "renovation"), tempi).flatMap((p) => p.testi).join(" ");
    expect(clienti).toContain("[da completare nei parametri]");
    expect(clienti).toContain("5 anni");
  });

  it("il registro dei trattamenti riporta i tempi del parametro", () => {
    const trattamenti = registroTrattamenti(tempiDa({ richiesteMesi: 12, iscrittiDisiscrittiMesi: 2, tentativiGiorni: 30, fattureAnni: 11 }));
    expect(trattamenti.length).toBeGreaterThanOrEqual(5);
    const sito = trattamenti.find((t) => t.nome.startsWith("Richieste dal sito"));
    expect(sito?.conservazione).toContain("12 mesi");
    expect(sito?.conservazione).toContain("2 mesi");
    expect(trattamenti.find((t) => t.nome.startsWith("Sicurezza"))?.conservazione).toContain("30 giorni");
  });
});
