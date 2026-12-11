// Prove delle regole pure della rubrica: categorie in ordine e in parole, i recapiti che
// diventano collegamenti (WhatsApp solo quando il numero lo permette, mailto, siti solo http e
// https), partita IVA, IBAN mascherato, indirizzo, riferimenti dei moduli e righe derivate.
// I valori dei vincoli del database si provano in test/db/moduli/rubrica.test.ts.
// Numeri, indirizzi e codici sono inventati (tutti zeri o «Esempio»).
import { describe, expect, it } from "vitest";
import {
  CATEGORIE,
  categorieInOrdine,
  collegamentoEmail,
  collegamentoWeb,
  collegamentoWhatsApp,
  confermaVoce,
  DATA_ORA,
  descriviDerivato,
  eCategoria,
  eId,
  ibanAGruppi,
  indirizzoCompleto,
  leggiRiferimento,
  MASCHERA,
  mascheraIban,
  NOMI_CATEGORIE,
  NOMI_ORIGINI,
  NOMI_RUOLI_COLLEGAMENTO,
  NOMI_TIPI_STORICO,
  nomiCategorie,
  normalizzaSito,
  ORIGINI,
  partitaIvaValida,
  percorsoDerivato,
  PLURALI_CATEGORIE,
  pulisciPartitaIva,
  RUOLI_COLLEGAMENTO,
  ruoloSuggerito,
  scriviRiferimento,
  sitoDaLeggere,
  TIPI_STORICO,
  umano,
} from "./valori";

const ID = "aaaaaaaa-0000-4000-8000-000000000001";
const ALTRO_ID = "bbbbbbbb-0000-4000-8000-000000000002";

describe("categorie", () => {
  it("hanno tutte il nome, il plurale e l'ordine della rubrica", () => {
    for (const c of CATEGORIE) {
      expect(NOMI_CATEGORIE[c]).toBeTruthy();
      expect(PLURALI_CATEGORIE[c]).toBeTruthy();
    }
    expect(categorieInOrdine(["socio", "sconosciuta", "agente", "agente"])).toEqual(["agente", "socio"]);
    expect(nomiCategorie(["venditore", "agente"])).toBe("Agente immobiliare, Venditore privato");
    expect(nomiCategorie([])).toBe("");
    expect(eCategoria("delegato")).toBe(true);
    expect(eCategoria("Delegato")).toBe(false);
  });

  it("propongono il ruolo del collegamento: un socio entra come investitore", () => {
    expect(ruoloSuggerito(["agente"])).toBe("agente");
    expect(ruoloSuggerito(["socio"])).toBe("investitore");
    expect(ruoloSuggerito(["professionista", "notaio"])).toBe("notaio");
    expect(ruoloSuggerito(["altro"])).toBeUndefined();
    expect(ruoloSuggerito([])).toBeUndefined();
    for (const r of RUOLI_COLLEGAMENTO) expect(NOMI_RUOLI_COLLEGAMENTO[r]).toBeTruthy();
  });
});

describe("WhatsApp solo per i numeri che lo possono avere", () => {
  it("cellulari italiani, con o senza +39, e numeri con il prefisso internazionale", () => {
    expect(collegamentoWhatsApp("+39 300 000 0000")).toBe("https://wa.me/393000000000");
    expect(collegamentoWhatsApp("300 0000000")).toBe("https://wa.me/393000000000");
    expect(collegamentoWhatsApp("0039 300-000-0000")).toBe("https://wa.me/393000000000");
    expect(collegamentoWhatsApp("+33 6 00 00 00 00")).toBe("https://wa.me/33600000000");
  });

  it("niente link per fissi italiani, numeri finti, testo o vuoto: meglio nessun link che la persona sbagliata", () => {
    expect(collegamentoWhatsApp("+39 000 0000001")).toBeNull();
    expect(collegamentoWhatsApp("070 000000")).toBeNull();
    expect(collegamentoWhatsApp("+39 070 000000")).toBeNull();
    expect(collegamentoWhatsApp("+39 300 000 0000 int. 2")).toBeNull();
    expect(collegamentoWhatsApp("300 0000000 / 300 0000001")).toBeNull();
    expect(collegamentoWhatsApp("+1234")).toBeNull();
    expect(collegamentoWhatsApp("")).toBeNull();
    expect(collegamentoWhatsApp(null)).toBeNull();
  });
});

describe("email e siti", () => {
  it("mailto solo per un'email che sembra vera, senza caratteri che cambiano il link", () => {
    expect(collegamentoEmail("persona@esempio.test")).toBe("mailto:persona@esempio.test");
    expect(collegamentoEmail("  Persona.Finta+rubrica@esempio.it ")).toBe("mailto:Persona.Finta+rubrica@esempio.it");
    expect(collegamentoEmail("persona@esempio")).toBeNull();
    expect(collegamentoEmail("persona@esempio.it?subject=ciao")).toBeNull();
    expect(collegamentoEmail("")).toBeNull();
  });

  it("i siti sono solo http e https; senza schema prendono https", () => {
    expect(collegamentoWeb("www.esempio.it")).toBe("https://www.esempio.it/");
    expect(collegamentoWeb("https://esempio.it/chi-siamo")).toBe("https://esempio.it/chi-siamo");
    expect(collegamentoWeb("javascript:alert(1)")).toBeNull();
    expect(collegamentoWeb("ftp://esempio.it")).toBeNull();
    expect(collegamentoWeb("due parole")).toBeNull();
    expect(collegamentoWeb("nomeutente")).toBeNull();
    expect(sitoDaLeggere("https://www.esempio.it/")).toBe("esempio.it");
    expect(normalizzaSito("www.esempio.it")).toBe("https://www.esempio.it");
    expect(normalizzaSito("https://esempio.it")).toBe("https://esempio.it");
    expect(normalizzaSito("javascript:alert(1)")).toBe("javascript:alert(1)");
  });
});

describe("dati fiscali e indirizzo", () => {
  it("partita IVA: spazi e IT davanti si tolgono, la cifra di controllo deve tornare", () => {
    expect(pulisciPartitaIva("IT 123.456.789-03")).toBe("12345678903");
    expect(partitaIvaValida("12345678903")).toBe(true);
    expect(partitaIvaValida("12345678901")).toBe(false);
    expect(partitaIvaValida("1234567890")).toBe(false);
    expect(partitaIvaValida("1234567890A")).toBe(false);
  });

  it("IBAN a gruppi di quattro e mascherato con le sole ultime cifre", () => {
    expect(ibanAGruppi("it00 a000 0000000000000000000")).toBe("IT00 A000 0000 0000 0000 0000 000");
    expect(mascheraIban("0001")).toBe("•••• •••• 0001");
    expect(mascheraIban(null)).toBe(MASCHERA);
  });

  it("indirizzo completo, con la nazione solo se non è l'Italia", () => {
    const base = { indirizzo: "Via delle Prove 1", cap: "09100", comune: "Città Esempio", provincia: "CA", nazione: "IT" };
    expect(indirizzoCompleto(base)).toBe("Via delle Prove 1, 09100 Città Esempio (CA)");
    expect(indirizzoCompleto({ ...base, nazione: "FR", provincia: null })).toBe("Via delle Prove 1, 09100 Città Esempio, FR");
    expect(indirizzoCompleto({ indirizzo: null, cap: null, comune: "Paese Finto", provincia: null, nazione: "IT" })).toBe("Paese Finto");
    expect(indirizzoCompleto({ indirizzo: " ", cap: null, comune: null, provincia: null, nazione: "IT" })).toBeNull();
  });
});

describe("riferimenti e righe che vengono dagli altri moduli", () => {
  it("il valore delle scelte «tipo:id» si legge solo se il tipo e l'id sono validi", () => {
    expect(leggiRiferimento(scriviRiferimento("bene", ID))).toEqual({ tipo: "bene", id: ID });
    expect(leggiRiferimento(`cantiere:${ID.toUpperCase()}`)).toEqual({ tipo: "cantiere", id: ID });
    expect(leggiRiferimento(`contatto:${ID}`)).toBeNull();
    expect(leggiRiferimento("bene:non-un-id")).toBeNull();
    expect(leggiRiferimento(`bene:${ID}:altro`)).toBeNull();
    expect(leggiRiferimento("")).toBeNull();
    expect(eId(ID)).toBe(true);
    expect(eId("../impostazioni")).toBe(false);
    expect(eId(undefined)).toBe(false);
  });

  it("ogni origine ha il suo nome e la riga si legge in parole", () => {
    for (const o of ORIGINI) expect(NOMI_ORIGINI[o]).toBeTruthy();
    expect(descriviDerivato({ origine: "sal", dettaglio: null, quanti: 3 })).toBe("3 SAL");
    expect(descriviDerivato({ origine: "pagamento", dettaglio: null, quanti: 1 })).toBe("1 pagamento");
    expect(descriviDerivato({ origine: "pagamento", dettaglio: null, quanti: 4 })).toBe("4 pagamenti");
    expect(descriviDerivato({ origine: "cantiere_assegnato", dettaglio: "direttore_lavori", quanti: 1 })).toBe(
      "Lavora nel cantiere come direttore lavori",
    );
    expect(descriviDerivato({ origine: "preventivo", dettaglio: "12", quanti: 1 })).toBe("Preventivo n. 12");
    expect(descriviDerivato({ origine: "annuncio", dettaglio: null, quanti: 1 })).toBe("Contatto dell'annuncio");
    expect(descriviDerivato({ origine: "movimento", dettaglio: null, quanti: 1 })).toBe("1 movimento di cassa");
    expect(descriviDerivato({ origine: "movimento", dettaglio: "Socio Esempio", quanti: 2 })).toBe("2 movimenti di cassa nel salvadanaio Socio Esempio");
    expect(descriviDerivato({ origine: "salvadanaio", dettaglio: "Socio Esempio", quanti: 1 })).toBe("Salvadanaio: Socio Esempio");
    expect(descriviDerivato({ origine: "variante", dettaglio: "2", quanti: 1 })).toBe("Variante n. 2");
    expect(descriviDerivato({ origine: "prezzo", dettaglio: null, quanti: 3 })).toBe("3 prezzi praticati");
  });

  it("porta alla pagina giusta: il lotto, la posizione, i SAL, le varianti, la cassa, il prezziario; altrimenti alla scheda", () => {
    expect(percorsoDerivato({ origine: "lotto_delegato", rif_tipo: "bene", rif_id: ALTRO_ID, riga_id: ID })).toBe(`/aste/${ID}`);
    expect(percorsoDerivato({ origine: "posizione", rif_tipo: "operazione", rif_id: ALTRO_ID, riga_id: ID })).toBe(`/investitori/posizioni/${ID}`);
    expect(percorsoDerivato({ origine: "sal", rif_tipo: "cantiere", rif_id: ALTRO_ID, riga_id: null })).toBe(`/cantieri/${ALTRO_ID}/sal`);
    expect(percorsoDerivato({ origine: "pagamento", rif_tipo: "cantiere", rif_id: ALTRO_ID, riga_id: null })).toBe(`/cantieri/${ALTRO_ID}/pagamenti`);
    expect(percorsoDerivato({ origine: "annuncio", rif_tipo: "bene", rif_id: ALTRO_ID, riga_id: ID })).toBeNull();
    expect(percorsoDerivato({ origine: "variante", rif_tipo: "cantiere", rif_id: ALTRO_ID, riga_id: ID })).toBe(`/cantieri/${ALTRO_ID}/varianti/${ID}`);
    // La cassa: quella dell'operazione, oppure il salvadanaio dei movimenti.
    expect(percorsoDerivato({ origine: "movimento", rif_tipo: "operazione", rif_id: ALTRO_ID, riga_id: ID })).toBe(`/operazioni/${ALTRO_ID}/cassa`);
    expect(percorsoDerivato({ origine: "movimento", rif_tipo: null, rif_id: null, riga_id: ID })).toBe(`/cassa/salvadanai/${ID}`);
    expect(percorsoDerivato({ origine: "salvadanaio", rif_tipo: null, rif_id: null, riga_id: ID })).toBe(`/cassa/salvadanai/${ID}`);
    // I prezzi: il prezziario filtrato sull'impresa della scheda.
    expect(percorsoDerivato({ origine: "prezzo", rif_tipo: null, rif_id: null, riga_id: null }, ID)).toBe(`/cantieri/prezziario?impresa=${ID}`);
  });

  it("Ragoni Renovation: il cliente e il partner portano alla scheda del cliente, l'incarico alla sua scheda (non al cantiere)", () => {
    expect(percorsoDerivato({ origine: "cliente_renovation", rif_tipo: null, rif_id: null, riga_id: ID })).toBe(`/renovation/clienti/${ID}`);
    expect(percorsoDerivato({ origine: "partner_renovation", rif_tipo: "contatto", rif_id: ALTRO_ID, riga_id: ID })).toBe(`/renovation/clienti/${ID}`);
    expect(percorsoDerivato({ origine: "incarico", rif_tipo: "cantiere", rif_id: ALTRO_ID, riga_id: ID })).toBe(`/renovation/incarichi/${ID}`);
    expect(percorsoDerivato({ origine: "incarico", rif_tipo: null, rif_id: null, riga_id: ID })).toBe(`/renovation/incarichi/${ID}`);
    expect(percorsoDerivato({ origine: "cliente_renovation", rif_tipo: null, rif_id: null, riga_id: null })).toBeNull();
  });

  it("stati del database in parole", () => {
    expect(umano("da_chiamare")).toBe("Da chiamare");
    expect(umano("aggiudicato")).toBe("Aggiudicato");
  });
});

describe("storico", () => {
  it("ogni tipo ha il nome e la conferma giusta", () => {
    for (const t of TIPI_STORICO) expect(NOMI_TIPI_STORICO[t]).toBeTruthy();
    expect(confermaVoce("chiamata")).toBe("Chiamata aggiunta allo storico.");
    expect(confermaVoce("incontro")).toBe("Incontro aggiunto allo storico.");
    expect(confermaVoce("email")).toBe("Email aggiunta allo storico.");
  });

  it("data e ora come le scrive il campo del browser", () => {
    expect(DATA_ORA.test("2026-03-01T09:30")).toBe(true);
    expect(DATA_ORA.test("2026-03-01T09:30:15")).toBe(true);
    expect(DATA_ORA.test("2026-03-01")).toBe(false);
    expect(DATA_ORA.test("01/03/2026 09:30")).toBe(false);
  });
});
