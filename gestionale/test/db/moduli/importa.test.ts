// Prove dell'importazione dai fogli (src/server/moduli/importa.ts) sul database di prova: la prova
// senza scrivere non lascia niente (nemmeno un codice consumato), l'importazione scrive con le
// regole di «Nuovo annuncio», reimportare lo stesso foglio non crea doppioni, l'Archivio entra già
// archiviato con motivo, data e stato di prima, le Note mie entrano solo dall'amministratore, e
// chi non è socio con la seconda verifica non scrive niente. Ogni prova usa comuni inventati.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { PGlite } from "@electric-sql/pglite";
import { AUTORE_IMPORTAZIONE, importaFoglio, leggiTesto } from "@/server/moduli/importa";
import { come } from "../aiuto";
import { chiudiModuli, preparaModuli, utenteDiProva } from "./aiuto-moduli";

let pg: PGlite;
beforeAll(async () => {
  ({ pg } = await preparaModuli());
});
afterAll(chiudiModuli);

const INTESTAZIONE_PIPELINE = ["Immobile", "Link annuncio", "Agenzia", "MQ", "Prezzo richiesto", "Semaforo", "Perché", "Struttura", "Stato", "Prossima mossa", "Quando", "Note mie", "Note AI", "Occupazione", "Categoria", "Comune"];
const INTESTAZIONE_ARCHIVIO = ["Data", "Immobile", "Link annuncio", "Agenzia", "MQ", "Prezzo richiesto", "Semaforo", "Perché", "Motivo", "Arrivato a", "Note mie", "Note AI", "ID", "Rimetti in Pipeline", "Categoria"];

function pipeline(comune: string, n = 1): string[][] {
  const righe = [["PIPELINE — MERCATO LIBERO"], INTESTAZIONE_PIPELINE];
  for (let i = 1; i <= n; i++) {
    righe.push([
      `${comune} - Via delle Prove ${i} (Centro)`, `https://esempio-annunci.it/annunci/${comune.toLowerCase()}-${i}/`, "Agenzia delle Prove", "90", "150.000 €",
      "Verde", "Due bilocali", "Acquisto", "Da vedere", "Chiamare l'agenzia", "20/12/2026", "Mi piace la luce", "Scheda dell'annuncio", "Libero", "FRAZ", comune,
    ]);
  }
  return righe;
}

async function quantiBeni(comune: string): Promise<number> {
  const r = await come<{ n: number }>(pg, "admin", "select count(*)::int as n from public.beni where comune = $1", [comune]);
  return r.righe[0]?.n ?? 0;
}

describe("prova senza scrivere", () => {
  it("dice che cosa creerebbe e non lascia niente, nemmeno i codici", async () => {
    const prima = await come<{ ultimo: number }>(pg, "servizio", "select ultimo from public.contatori_codici where prefisso = 'ML'");
    const esito = await importaFoglio(utenteDiProva("socio"), "pipeline", pipeline("Provamare", 3), true);
    expect(esito.prova).toBe(true);
    expect(esito.conteggi).toMatchObject({ creati: 3, doppioni: 0, scartati: 0 });
    expect(await quantiBeni("Provamare")).toBe(0);
    const dopo = await come<{ ultimo: number }>(pg, "servizio", "select ultimo from public.contatori_codici where prefisso = 'ML'");
    expect(dopo.righe[0]?.ultimo).toBe(prima.righe[0]?.ultimo);
  });
  it("vede anche i doppioni dentro lo stesso foglio", async () => {
    const righe = pipeline("Provasole", 1);
    righe.push([...righe[2]!]);
    const esito = await importaFoglio(utenteDiProva("socio"), "pipeline", righe, true);
    expect(esito.conteggi).toMatchObject({ creati: 1, doppioni: 1 });
  });
});

describe("importazione", () => {
  it("scrive immobile, annuncio, contatto e nota; la seconda volta sono tutti doppioni", async () => {
    const esito = await importaFoglio(utenteDiProva("admin"), "pipeline", pipeline("Provaluna", 2), false);
    expect(esito.conteggi).toMatchObject({ creati: 2, doppioni: 0, scartati: 0 });
    const riga = await come<{ stato: string; struttura: string; prezzo: number; quando: string; categoria: string; mq: number; contatto: string; nota: string; autore: string; note_mie: string }>(
      pg,
      "admin",
      `select a.stato, a.struttura, a.prezzo_richiesto::float8 as prezzo, a.quando::text as quando, a.categoria, b.mq_commerciali::float8 as mq,
         c.nome as contatto, n.testo as nota, n.autore, br.note_mie
       from public.beni b join public.annunci a on a.bene_id = b.id left join public.contatti c on c.id = a.contatto_id
       join public.note_ai n on n.bene_id = b.id left join public.beni_riservati br on br.id = b.id
       where b.comune = 'Provaluna' and b.civico = '1'`,
    );
    expect(riga.righe[0]).toMatchObject({ stato: "da_vedere", struttura: "acquisto", prezzo: 150000, quando: "2026-12-20", categoria: "fraz", mq: 90, contatto: "Agenzia delle Prove", autore: AUTORE_IMPORTAZIONE, note_mie: "Mi piace la luce" });
    expect(riga.righe[0]?.nota).toContain("Semaforo: Verde.");
    const ancora = await importaFoglio(utenteDiProva("admin"), "pipeline", pipeline("Provaluna", 2), false);
    expect(ancora.conteggi).toMatchObject({ creati: 0, doppioni: 2 });
    expect(await quantiBeni("Provaluna")).toBe(2);
  });
  it("le Note mie entrano solo dall'amministratore: il socio importa il resto e lo sa", async () => {
    const esito = await importaFoglio(utenteDiProva("socio"), "pipeline", pipeline("Provastella", 1), false);
    const r = esito.righe[0];
    expect(r?.esito).toBe("creato");
    expect(r && r.esito === "creato" ? r.avvisi : []).toContain("Note mie non importate: le scrive solo l'amministratore.");
  });
  it("l'Archivio entra archiviato, con motivo, data del foglio e stato di prima", async () => {
    const righe = [
      INTESTAZIONE_ARCHIVIO,
      ["15/12/2026", "Provanube - Via Giotto 40", "", "DREAM Prove", "180", "239.000 €", "Verde", "Terratetto", "Prezzo / numeri", "Da vedere", "", "Nota", "87", "FALSE", "FRAZ"],
    ];
    const esito = await importaFoglio(utenteDiProva("socio"), "archivio", righe, false);
    expect(esito.conteggi.creati).toBe(1);
    const a = await come<{ stato: string; motivo: string; stato_prima: string; giorno: string }>(
      pg,
      "admin",
      `select a.stato, a.motivo, a.stato_prima, (a.archiviato_il at time zone 'Europe/Rome')::date::text as giorno
       from public.annunci a join public.beni b on b.id = a.bene_id where b.comune = 'Provanube'`,
    );
    expect(a.righe[0]).toEqual({ stato: "archiviato", motivo: "prezzo_numeri", stato_prima: "da_vedere", giorno: "2026-12-15" });
  });
  it("una riga che il database rifiuta si annulla da sola, le altre entrano", async () => {
    const righe = pipeline("Provavento", 2);
    righe[2]![11] = "x".repeat(9000); // Note mie oltre gli 8.000 caratteri: la lettura le passa, il database no
    const esito = await importaFoglio(utenteDiProva("admin"), "pipeline", righe, false);
    expect(esito.conteggi).toMatchObject({ creati: 1, scartati: 1 });
    expect(esito.righe[0]).toMatchObject({ numero: 3, esito: "scartato" });
    expect(await quantiBeni("Provavento")).toBe(1);
  });
});

describe("lotti delle aste", () => {
  const ASTE = ["Immobile", "Link annuncio", "Procedura", "Contatto", "MQ", "Occupazione", "Esp.", "Offerta minima", "Semaforo", "Perché", "Termine offerte", "Data asta", "Visita entro", "Visita", "Stato", "Prossima mossa", "Quando", "Nota"];
  const righe = (comune: string) => [
    ASTE,
    [`${comune} - Via del Tribunale 9`, `https://aste.esempio.test/${comune}-9`, "RGE 999/2025 · lotto unico", "Delegato Finto 070 000", "120", "Libero", "2", "90.000 €", "Verde", "Due bilocali", "11/01/27 13:00", "12/01/2027", "", "", "Prenotazione visita", "Chiedere la visita", "22/12/2026", ""],
    ["WATCHLIST · oggi non reggono"],
    [`${comune} (Borgo) - Via delle Aste 4 · L2`, "", "F 77/2020 (fallimento) · lotto 2", "", "300", "Occupato da esecutato", "5", "50.000 €", "Giallo", "", "", "", "", "", "Watchlist", "", "", ""],
  ];
  it("promossi e Watchlist, con la procedura; la seconda volta sono doppioni", async () => {
    const esito = await importaFoglio(utenteDiProva("socio"), "lotti", righe("Astopoli"), false);
    expect(esito.conteggi).toMatchObject({ creati: 2, doppioni: 0, scartati: 0 });
    const lotti = await come<{ via: string; censimento: string; stato: string; rge: string; numero_lotto: string; esperimento: number; minima: number; termine: string }>(
      pg,
      "admin",
      `select b.via, l.censimento, l.stato, l.rge, l.numero_lotto, l.esperimento, l.offerta_minima::float8 as minima,
         to_char(l.termine_offerte at time zone 'Europe/Rome', 'YYYY-MM-DD HH24:MI') as termine
       from public.lotti l join public.beni b on b.id = l.bene_id where b.comune = 'Astopoli' order by b.via`,
    );
    expect(lotti.righe).toEqual([
      { via: "Via del Tribunale", censimento: "promosso", stato: "visita_da_chiedere", rge: "999/2025", numero_lotto: "unico", esperimento: 2, minima: 90000, termine: "2027-01-11 13:00" },
      { via: "Via delle Aste", censimento: "watchlist", stato: "da_studiare", rge: "F 77/2020", numero_lotto: "2", esperimento: 5, minima: 50000, termine: null },
    ]);
    const ancora = await importaFoglio(utenteDiProva("socio"), "lotti", righe("Astopoli"), false);
    expect(ancora.conteggi).toMatchObject({ creati: 0, doppioni: 2 });
  });
  it("la prova non lascia niente", async () => {
    const esito = await importaFoglio(utenteDiProva("socio"), "lotti", righe("Astoprova"), true);
    expect(esito.conteggi.creati).toBe(2);
    expect(await quantiBeni("Astoprova")).toBe(0);
  });
});

describe("chi non può", () => {
  it("il socio senza seconda verifica non scrive niente", async () => {
    const esito = await importaFoglio(utenteDiProva("socio", { aal: "aal1" }), "pipeline", pipeline("Provapioggia", 1), false);
    expect(esito.conteggi.creati).toBe(0);
    expect(await quantiBeni("Provapioggia")).toBe(0);
  });
  it("senza intestazioni riconoscibili si ferma con un messaggio", async () => {
    await expect(importaFoglio(utenteDiProva("socio"), "pipeline", [["a", "b"], ["1", "2"]], false)).rejects.toMatchObject({ codice: "regola" });
  });
});

describe("testo incollato", () => {
  it("le righe copiate da Google Sheets arrivano separate da tabulazioni", () => {
    expect(leggiTesto("Immobile\tMQ\nCagliari - Via Roma 1\t80\n")).toEqual([["Immobile", "MQ"], ["Cagliari - Via Roma 1", "80"]]);
  });
});

describe("rubrica contatti", () => {
  const INTESTAZIONE = ["Nome", "Società", "Capitale e condizioni", "Città", "Telefono", "Email", "Come l'ho conosciuto", "Stato", "Ultimo contatto", "Note"];
  const STUDIO = ["Nome", "Studio", "Ruolo", "Zona", "Telefono", "Email", "Come l'ho conosciuto", "Voto (1-5)", "Ultimo contatto", "Note"];
  const righe = (): string[][] => [
    ["Investitori"],
    ["INVESTITORI"],
    INTESTAZIONE,
    ["Ugo Rubricante", "", "300-400k", "Cagliari", "", "", "", "In contatto", "", ""],
    [],
    ["Professionisti"],
    STUDIO,
    ["Ugo Rubricante", "Studio delle Prove", "Avvocato", "", "", "ugo@studio-prove.it", "", "", "", "Avvocato immobiliare."],
  ];
  async function contatto(nome: string) {
    return come<{ categorie: string[]; email: string | null; comune: string | null; note: string | null }>(
      pg,
      "admin",
      "select categorie, email, comune, note from public.contatti where nome = $1",
      [nome],
    );
  }

  it("chi è in due schede entra una volta sola, con le due categorie e l'email", async () => {
    const prova = await importaFoglio(utenteDiProva("socio"), "rubrica", righe(), true);
    expect(prova.conteggi).toMatchObject({ creati: 1, doppioni: 1, scartati: 0 });
    expect((await contatto("Ugo Rubricante")).righe).toHaveLength(0);

    const esito = await importaFoglio(utenteDiProva("socio"), "rubrica", righe(), false);
    expect(esito.conteggi).toMatchObject({ creati: 1, doppioni: 1 });
    const fatto = (await contatto("Ugo Rubricante")).righe;
    expect(fatto).toHaveLength(1);
    expect(fatto[0]).toMatchObject({ categorie: ["investitore", "professionista"], email: "ugo@studio-prove.it", comune: "Cagliari" });
    expect(fatto[0]?.note).toBe("Capitale e condizioni: 300-400k\nStato: In contatto");

    const ancora = await importaFoglio(utenteDiProva("socio"), "rubrica", righe(), false);
    expect(ancora.conteggi).toMatchObject({ creati: 0, doppioni: 2 });
    expect((await contatto("Ugo Rubricante")).righe).toHaveLength(1);
  });
});

describe("movimenti di cassa", () => {
  const INTESTAZIONE = ["N.", "Data", "Salvadanaio", "Tipo", "Verso salvadanaio\n(solo spostamenti)", "Voce\n(solo spese e incassi)", "Descrizione", "Importo", "Documento", "Note", "Effetto\nin banca", "Controllo riga"];
  const righe = (): string[][] => [
    ["MOVIMENTI"],
    ["", "DA COMPILARE", "", "", "", "", "", "", "", "", "CALCOLATO"],
    INTESTAZIONE,
    ["1", "29/09/2026", "Cassa Prova Uno", "Incasso", "", "Altri incassi", "Rimborso di prova", "1.250,50", "Ricevuta 1", "", "1.250,50", "OK"],
    ["2", "30/09/2026", "Cassa Prova Uno", "Spostamento", "Cassa Prova Due", "", "Giro di prova", "200,00", "", "", "-", "OK"],
    ["3", "30/09/2026", "Cassa Prova Due", "Spesa", "", "Tecnici e pratiche", "Pratica di prova", "50", "", "", "-50", "OK"],
    ["4", "01/10/2026", "Cassa Inesistente", "Spesa", "", "Utenze", "Bolletta", "10", "", "", "-10", "OK"],
    ["5", "", "", "", "", "", "", "", "", "", "", ""],
    ["6", "", "", "", "", "", "", "", "", "", "-", "OK"],
  ];
  async function movimenti() {
    return come<{ descrizione: string; tipo: string; voce: string | null; importo: string; note: string | null }>(
      pg,
      "admin",
      "select m.descrizione, m.tipo, m.voce, m.importo::text as importo, m.note from public.movimenti m where m.descrizione in ('Rimborso di prova', 'Giro di prova', 'Pratica di prova') order by m.data, m.descrizione",
    );
  }

  it("entrano nei salvadanai con lo stesso nome; quello che non c'è si dice; la seconda volta sono doppioni", async () => {
    const { creaSalvadanaio } = await import("@/server/moduli/cassa");
    expect(await creaSalvadanaio(utenteDiProva("socio"), { tipo: "generale", nome: "Cassa Prova Uno" })).toMatchObject({ ok: true });
    expect(await creaSalvadanaio(utenteDiProva("socio"), { tipo: "generale", nome: "Cassa Prova Due" })).toMatchObject({ ok: true });

    const prova = await importaFoglio(utenteDiProva("socio"), "movimenti", righe(), true);
    expect(prova.conteggi).toMatchObject({ creati: 3, doppioni: 0, scartati: 1 });
    expect(prova.righe.find((r) => r.numero === 7)).toMatchObject({ esito: "scartato", errore: expect.stringContaining("Cassa Inesistente") });
    expect((await movimenti()).righe).toHaveLength(0);

    const esito = await importaFoglio(utenteDiProva("socio"), "movimenti", righe(), false);
    expect(esito.conteggi).toMatchObject({ creati: 3, scartati: 1 });
    expect((await movimenti()).righe).toEqual([
      { descrizione: "Rimborso di prova", tipo: "incasso", voce: "altro", importo: "1250.50", note: "Documento: Ricevuta 1" },
      { descrizione: "Giro di prova", tipo: "spostamento", voce: null, importo: "200.00", note: null },
      { descrizione: "Pratica di prova", tipo: "spesa", voce: "tecnico", importo: "50.00", note: null },
    ]);
    const ancora = await importaFoglio(utenteDiProva("socio"), "movimenti", righe(), false);
    expect(ancora.conteggi).toMatchObject({ creati: 0, doppioni: 3 });
  });
});

describe("prezziario", () => {
  const righe = (): string[][] => [
    ["PREZZIARIO"],
    ["Prezzi unitari IVA esclusa."],
    [],
    ["Lavorazione", "Categoria", "U.M.", "Prezzo", "Impresa", "Cantiere", "Data", "Prezzario Sardegna 2024", "Note"],
    ["Demolizione di prova", "Demolizioni e rimozioni", "mq", "25,00 €", "Prove Costruzioni Srl", "Via Prova 1", "09/10/2025", "28,06 €", "Trasporto escluso."],
    ["Accantieramento di prova", "", "corpo", "1.200,00 €", "Prove Costruzioni Srl", "", "09/10/2025", "", ""],
    ["Lavoro di nessuno", "Varie", "mq", "10", "Impresa Inesistente", "", "09/10/2025", "", ""],
  ];
  it("ogni riga è un prezzo dell'impresa in rubrica; quella che non c'è si dice; la seconda volta sono doppioni", async () => {
    await importaFoglio(utenteDiProva("socio"), "rubrica", [["IMPRESE EDILI"], ["Nome", "Impresa", "Lavori che fa", "Zona"], ["Prove Costruzioni Srl", "", "Opere edili", "Cagliari"]], false);
    const esito = await importaFoglio(utenteDiProva("socio"), "prezziario", righe(), false);
    expect(esito.conteggi).toMatchObject({ creati: 2, doppioni: 0, scartati: 1 });
    expect(esito.righe.find((r) => r.numero === 7)).toMatchObject({ esito: "scartato", errore: expect.stringContaining("Impresa Inesistente") });
    const fatto = await come<{ lavorazione: string; categoria: string; prezzo: string; fonte: string; note: string | null }>(
      pg,
      "admin",
      "select lavorazione, categoria, prezzo_unitario::text as prezzo, fonte, note from public.prezziario where lavorazione like '%di prova' order by lavorazione",
    );
    expect(fatto.righe).toEqual([
      { lavorazione: "Accantieramento di prova", categoria: "Varie", prezzo: "1200.00", fonte: "preventivo", note: null },
      { lavorazione: "Demolizione di prova", categoria: "Demolizioni e rimozioni", prezzo: "25.00", fonte: "preventivo", note: "Cantiere: Via Prova 1\nPrezzario Sardegna: 28,06 €\nTrasporto escluso." },
    ]);
    const ancora = await importaFoglio(utenteDiProva("socio"), "prezziario", righe(), false);
    expect(ancora.conteggi).toMatchObject({ creati: 0, doppioni: 2 });
  });
});

describe("archivio esiti delle aste", () => {
  const INTESTAZIONE = ["Immobile", "Procedura", "Link annuncio", "Tipologia", "MQ", "Esp.", "Data asta", "Base d'asta", "Offerta minima", "Nostro max", "Noi", "Esito", "Aggiudicata a", "% su base", "Nota"];
  const righe = (): string[][] => [
    ["ARCHIVIO ASTE · ESITI E LOTTI CHIUSI"],
    INTESTAZIONE,
    ["Esitopoli - Via degli Esiti 1", "RGE 901/2024 · lotto unico", "", "Casa", "100", "2", "15/12/2026", "176.000 €", "132.000 €", "60.000 €", "Non partecipato", "Deserta", "", "", "Troppi lavori."],
    ["Esitopoli - Via degli Esiti 2", "RGE 902/2024 · lotto 5", "", "Negozio C/1", "116", "2", "03/12/2026", "155.100 €", "116.325 €", "", "Non partecipato", "Aggiudicata", "116.501 €", "75%", ""],
    ["Esitopoli - Via degli Esiti 3", "RGE 903/2024 · lotto unico", "", "Casa", "133", "1", "04/12/2026", "71.928 €", "53.946 €", "", "Non partecipato", "", "", "", "Centro storico A1."],
  ];
  it("lotti chiusi con l'esito, lo scartato senza; la seconda volta sono doppioni", async () => {
    const prova = await importaFoglio(utenteDiProva("socio"), "esiti", righe(), true);
    expect(prova.conteggi).toMatchObject({ creati: 3, scartati: 0 });
    expect(await quantiBeni("Esitopoli")).toBe(0);
    const esito = await importaFoglio(utenteDiProva("socio"), "esiti", righe(), false);
    expect(esito.conteggi).toMatchObject({ creati: 3, scartati: 0 });
    const lotti = await come<{ via: string; censimento: string; stato: string; motivo: string | null; esito: string | null; aggiudicazione: string | null; max: string | null; data: string | null }>(
      pg,
      "admin",
      `select b.via, l.censimento, l.stato, l.motivo_scarto as motivo, e.esito, e.prezzo_aggiudicazione::text as aggiudicazione,
         e.nostro_max::text as max, e.data_asta::text as data
       from public.lotti l join public.beni b on b.id = l.bene_id left join public.esiti_asta e on e.lotto_id = l.id
       where b.comune = 'Esitopoli' order by b.civico`,
    );
    expect(lotti.righe).toEqual([
      { via: "Via degli Esiti", censimento: "chiuso", stato: "abbandonato", motivo: null, esito: "deserta", aggiudicazione: null, max: "60000.00", data: "2026-12-15" },
      { via: "Via degli Esiti", censimento: "chiuso", stato: "non_aggiudicato", motivo: null, esito: "aggiudicato_altri", aggiudicazione: "116501.00", max: null, data: "2026-12-03" },
      { via: "Via degli Esiti", censimento: "scartato", stato: "abbandonato", motivo: "Centro storico A1.", esito: null, aggiudicazione: null, max: null, data: null },
    ]);
    const ancora = await importaFoglio(utenteDiProva("socio"), "esiti", righe(), false);
    expect(ancora.conteggi).toMatchObject({ creati: 0, doppioni: 3 });
  });
});
