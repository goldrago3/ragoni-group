// Prove delle regole pure della Pipeline: le etichette leggibili dei valori (come nei fogli di
// lavoro), che cosa è in evidenza, come si giudica il prezzo richiesto, i collegamenti sicuri
// (telefono, annuncio) e dove si torna dopo un comando rapido.
import { describe, expect, it } from "vitest";
import {
  collegamentoEsterno,
  collegamentoTelefono,
  destinazioneRitorno,
  esclusioneDallaPipeline,
  giudizioPrezzo,
  inValutazione,
  motivoEvidenza,
  nomeDi,
  notaContatto,
  NOMI_CATEGORIE,
  NOMI_MOTIVI,
  NOMI_OCCUPAZIONI,
  NOMI_STATI,
  NOMI_STRUTTURE,
  sitoDi,
  SPIEGAZIONI_ESCLUSIONE,
  STATI,
  STATI_IN_VALUTAZIONE,
  STATI_VIVI,
} from "./valori";

describe("le etichette sono quelle dei fogli di lavoro", () => {
  it("stati, strutture, motivi, occupazioni e categorie, nell'ordine dei fogli", () => {
    expect(Object.values(NOMI_STATI)).toEqual(["Da chiamare", "Da vedere", "Da offrire", "Offerta fatta", "Trattativa", "Archiviato"]);
    expect(Object.values(NOMI_STRUTTURE)).toEqual(["Acquisto", "Cessione preliminare", "Da decidere"]);
    expect(Object.values(NOMI_MOTIVI)).toEqual([
      "Prezzo / numeri",
      "Venduto / ritirato",
      "Occupato o non libero",
      "Urbanistica / abitabilità",
      "Luce / distribuzione",
      "Zona",
      "Capitale",
      "Fuori modello",
      "Non convince",
      "In pausa",
      "Chiuso senza esito",
      "Altro",
    ]);
    expect(Object.values(NOMI_OCCUPAZIONI)).toEqual(["Libero", "Libero al rogito", "Occupato", "Locato", "Da chiedere"]);
    expect(Object.values(NOMI_CATEGORIE)).toEqual(["FRAZ", "CAMBIO D'USO", "OCCASIONE"]);
  });

  it("gli stati vivi sono tutti tranne Archiviato; in valutazione Da offrire, Offerta fatta e Trattativa", () => {
    expect(STATI_VIVI).toEqual(STATI.filter((s) => s !== "archiviato"));
    expect(STATI_IN_VALUTAZIONE).toEqual(["da_offrire", "offerta_fatta", "trattativa"]);
    expect(inValutazione("offerta_fatta")).toBe(true);
    expect(inValutazione("da_vedere")).toBe(false);
  });

  it("nomeDi: il nome leggibile, il valore stesso se sconosciuto, null se manca", () => {
    expect(nomeDi(NOMI_STATI, "da_vedere")).toBe("Da vedere");
    expect(nomeDi(NOMI_STATI, "valore_nuovo")).toBe("valore_nuovo");
    // Una chiave del prototipo non è un valore: niente funzioni al posto del testo.
    expect(nomeDi(NOMI_STATI, "toString")).toBe("toString");
    expect(nomeDi(NOMI_STATI, null)).toBeNull();
    expect(nomeDi(NOMI_STATI, "")).toBeNull();
  });
});

describe("in evidenza", () => {
  const oggi = "2026-12-09";

  it("le righe in valutazione, anche senza data", () => {
    expect(motivoEvidenza({ stato: "da_offrire", quando: null }, oggi)).toBe("in valutazione");
    expect(motivoEvidenza({ stato: "trattativa", quando: "2027-03-01" }, oggi)).toBe("in valutazione");
  });

  it("il Quando scaduto o entro 7 giorni, con le parole giuste", () => {
    expect(motivoEvidenza({ stato: "da_chiamare", quando: "2026-12-08" }, oggi)).toBe("prossima mossa scaduta ieri");
    expect(motivoEvidenza({ stato: "da_chiamare", quando: "2026-12-04" }, oggi)).toBe("prossima mossa scaduta da 5 giorni");
    expect(motivoEvidenza({ stato: "da_vedere", quando: oggi }, oggi)).toBe("prossima mossa oggi");
    expect(motivoEvidenza({ stato: "da_vedere", quando: "2026-12-10" }, oggi)).toBe("prossima mossa domani");
    expect(motivoEvidenza({ stato: "da_vedere", quando: "2026-12-16" }, oggi)).toBe("prossima mossa tra 7 giorni");
  });

  it("oltre i 7 giorni, o senza data, una riga che non è in valutazione non è in evidenza", () => {
    expect(motivoEvidenza({ stato: "da_chiamare", quando: "2026-12-17" }, oggi)).toBeNull();
    expect(motivoEvidenza({ stato: "da_chiamare", quando: null }, oggi)).toBeNull();
  });

  it("i motivi si sommano; l'archivio non è mai in evidenza", () => {
    expect(motivoEvidenza({ stato: "offerta_fatta", quando: "2026-12-08" }, oggi)).toBe("in valutazione, prossima mossa scaduta ieri");
    expect(motivoEvidenza({ stato: "archiviato", quando: "2026-12-01" }, oggi)).toBeNull();
  });
});

describe("giudizio del prezzo richiesto", () => {
  it("entro l'offerta max, tra max e limite, oltre il limite", () => {
    expect(giudizioPrezzo(200_000, 210_000, 230_000)).toEqual({ tono: "positivo", parola: "entro l'offerta max" });
    expect(giudizioPrezzo(210_000, 210_000, 230_000)).toEqual({ tono: "positivo", parola: "entro l'offerta max" });
    expect(giudizioPrezzo(220_000, 210_000, 230_000)).toEqual({ tono: "attenzione", parola: "tra offerta max e prezzo limite" });
    expect(giudizioPrezzo(230_000, 210_000, 230_000)).toEqual({ tono: "attenzione", parola: "tra offerta max e prezzo limite" });
    expect(giudizioPrezzo(250_000, 210_000, 230_000)).toEqual({ tono: "negativo", parola: "oltre il prezzo limite" });
  });

  it("senza prezzo, max o limite non si giudica (e un dato mancante non diventa zero)", () => {
    expect(giudizioPrezzo(null, 210_000, 230_000)).toEqual({ tono: "spento", parola: null });
    expect(giudizioPrezzo(250_000, null, 230_000)).toEqual({ tono: "neutro", parola: null });
    expect(giudizioPrezzo(250_000, 210_000, null)).toEqual({ tono: "neutro", parola: null });
  });
});

describe("collegamenti sicuri", () => {
  it("telefono: tel: con le sole cifre e il + iniziale", () => {
    expect(collegamentoTelefono("+39 000 0000003")).toBe("tel:+390000000003");
    expect(collegamentoTelefono("000-123.456")).toBe("tel:000123456");
    expect(collegamentoTelefono("12345")).toBeNull();
    expect(collegamentoTelefono("1234567890123456")).toBeNull();
    expect(collegamentoTelefono(null)).toBeNull();
    expect(collegamentoTelefono("")).toBeNull();
  });

  it("annuncio: solo http e https; il sito senza www", () => {
    expect(collegamentoEsterno("https://annunci.esempio.test/1")).toBe("https://annunci.esempio.test/1");
    expect(collegamentoEsterno("http://annunci.esempio.test")).toBe("http://annunci.esempio.test/");
    expect(collegamentoEsterno("javascript:alert(1)")).toBeNull();
    expect(collegamentoEsterno("data:text/html,prova")).toBeNull();
    expect(collegamentoEsterno("non è un link")).toBeNull();
    expect(collegamentoEsterno(null)).toBeNull();
    expect(sitoDi("https://www.annunci.esempio.test/casa?id=1")).toBe("annunci.esempio.test");
    expect(sitoDi("javascript:alert(1)")).toBeNull();
  });
});

describe("dove si torna dopo un comando rapido", () => {
  it("le pagine del mercato e delle schede immobile, con i loro filtri", () => {
    expect(destinazioneRitorno("/mercato?stato=da_vedere&pagina=2", "/mercato")).toBe("/mercato?stato=da_vedere&pagina=2");
    expect(destinazioneRitorno("/mercato/chiamate", "/mercato")).toBe("/mercato/chiamate");
    expect(destinazioneRitorno("/mercato/archivio?motivo=zona", "/mercato")).toBe("/mercato/archivio?motivo=zona");
    expect(destinazioneRitorno("/immobili/20000000-0000-4000-8000-000000000001", "/mercato")).toBe("/immobili/20000000-0000-4000-8000-000000000001");
  });

  it("mai fuori dal modulo né fuori dal sito", () => {
    expect(destinazioneRitorno("https://altro.esempio.test/mercato", "/mercato")).toBe("/mercato");
    expect(destinazioneRitorno("//altro.esempio.test/mercato", "/mercato")).toBe("/mercato");
    expect(destinazioneRitorno("/rubrica/1", "/mercato")).toBe("/mercato");
    expect(destinazioneRitorno("/mercatone", "/mercato")).toBe("/mercato");
    expect(destinazioneRitorno("/immobili", "/mercato")).toBe("/mercato");
    expect(destinazioneRitorno("/accesso", "/mercato")).toBe("/mercato");
    expect(destinazioneRitorno(undefined, "/mercato/archivio")).toBe("/mercato/archivio");
    expect(destinazioneRitorno("", "/mercato")).toBe("/mercato");
  });
});

describe("chi entra nella Pipeline", () => {
  it("un immobile libero sì; un lotto, un immobile con l'operazione o di un cliente no", () => {
    expect(esclusioneDallaPipeline({ lotto: false, operazione: false, canale: "mercato" })).toBeNull();
    expect(esclusioneDallaPipeline({ lotto: false, operazione: false, canale: "altro" })).toBeNull();
    expect(esclusioneDallaPipeline({ lotto: true, operazione: true, canale: "asta" })).toBe("lotto");
    expect(esclusioneDallaPipeline({ lotto: false, operazione: true, canale: "mercato" })).toBe("operazione");
    expect(esclusioneDallaPipeline({ lotto: false, operazione: false, canale: "cliente" })).toBe("cliente");
    for (const spiegazione of Object.values(SPIEGAZIONI_ESCLUSIONE)) expect(spiegazione.testo).toMatch(/Pipeline del mercato libero\.$/);
  });
});

describe("il messaggio sul contatto dell'annuncio", () => {
  const base = { nome: "Agenzia Prova Finta", aggiunti: [], nonSalvati: [] } as const;

  it("senza contatto nuovo non dice niente; un contatto creato lo dice", () => {
    expect(notaContatto(null)).toBeNull();
    expect(notaContatto(undefined)).toBeNull();
    expect(notaContatto({ ...base, trovatoPer: null })).toBe("Contatto nuovo in rubrica: «Agenzia Prova Finta».");
  });

  it("un contatto già in rubrica: con che cosa si è riconosciuto, che cosa si è aggiunto o no", () => {
    expect(notaContatto({ ...base, trovatoPer: "nome" })).toBe("Contatto già in rubrica: «Agenzia Prova Finta» (stesso nome).");
    expect(notaContatto({ ...base, trovatoPer: "nome", aggiunti: ["telefono", "email"] })).toBe(
      "Contatto già in rubrica: «Agenzia Prova Finta» (stesso nome). Aggiunti in rubrica il telefono e l'email scritti.",
    );
    expect(notaContatto({ ...base, trovatoPer: "telefono", aggiunti: ["email"] })).toBe(
      "Contatto già in rubrica: «Agenzia Prova Finta» (stesso telefono). Aggiunta in rubrica l'email scritta.",
    );
    expect(notaContatto({ ...base, trovatoPer: "email", nonSalvati: ["telefono"] })).toBe(
      "Contatto già in rubrica: «Agenzia Prova Finta» (stessa email). Il telefono scritto non è stato salvato: controllalo nella rubrica.",
    );
  });
});
