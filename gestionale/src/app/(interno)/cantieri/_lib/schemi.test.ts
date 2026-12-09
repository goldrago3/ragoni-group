import { describe, expect, it } from "vitest";
import {
  schemaApprovaSal,
  schemaNuovoCantiere,
  schemaPagamento,
  schemaPreventivo,
  schemaPrezzo,
  schemaSal,
  schemaVariante,
  schemaVociPreventivo,
  statoCoerente,
} from "./schemi";

const CANTIERE = "40000000-0000-4000-8000-000000000001";
const VOCE = "93000000-0000-4000-8000-000000000001";
const PREVENTIVO = "94000000-0000-4000-8000-000000000001";

function errori(esito: { success: boolean; error?: { issues: { path: PropertyKey[]; message: string }[] } }): Record<string, string> {
  return Object.fromEntries((esito.error?.issues ?? []).map((p) => [p.path.map(String).join("."), p.message]));
}

describe("nuovo cantiere", () => {
  it("per un cliente servono immobile e cliente; per un'operazione l'operazione", () => {
    expect(errori(schemaNuovoCantiere.safeParse({ committente: "cliente", stato: "preparazione" }))).toMatchObject({
      beneId: "Scegli l'immobile del cliente.",
      clienteId: "Scegli il cliente.",
    });
    expect(errori(schemaNuovoCantiere.safeParse({ committente: "operazione", stato: "preparazione" }))).toMatchObject({ operazioneId: "Scegli l'operazione." });
  });

  it("legge il budget all'italiana e controlla le date", () => {
    const esito = schemaNuovoCantiere.safeParse({
      committente: "operazione",
      operazioneId: CANTIERE,
      stato: "in_corso",
      budgetLavori: "120.000",
      inizioPrevisto: "2026-10-01",
      finePrevista: "2026-09-01",
    });
    expect(errori(esito)).toEqual({ finePrevista: "La fine prevista viene prima dell'inizio previsto." });
    const giusto = schemaNuovoCantiere.parse({ committente: "operazione", operazioneId: CANTIERE, stato: "in_corso", budgetLavori: "120.000", descrizione: "" });
    expect(giusto.budgetLavori).toBe(120_000);
    expect(giusto.descrizione).toBeUndefined();
  });
});

describe("voci di un preventivo, una riga per voce", () => {
  it("calcola l'importo da quantità e prezzo, salta le righe vuote, toglie solo id validi", () => {
    const dati = schemaVociPreventivo.parse({
      cantiereId: CANTIERE,
      preventivoId: PREVENTIVO,
      id: ["", "", ""],
      computoVoceId: [VOCE, "", ""],
      descrizione: ["Demolizione tramezzi", "Smaltimento", ""],
      unitaMisura: ["mq", "a corpo", ""],
      quantita: ["40", "", ""],
      prezzoUnitario: ["25,50", "", ""],
      importo: ["", "1.200", ""],
      togli: ["non-un-id", VOCE],
    });
    expect(dati.righe).toEqual([
      { id: undefined, computoVoceId: VOCE, descrizione: "Demolizione tramezzi", unitaMisura: "mq", quantita: 40, prezzoUnitario: 25.5, importo: 1_020, indice: 0 },
      { id: undefined, computoVoceId: undefined, descrizione: "Smaltimento", unitaMisura: "a corpo", quantita: undefined, prezzoUnitario: undefined, importo: 1_200, indice: 1 },
    ]);
    expect(dati.togli).toEqual([VOCE]);
  });

  it("l'errore torna con la posizione della riga", () => {
    const esito = schemaVociPreventivo.safeParse({
      cantiereId: CANTIERE,
      preventivoId: PREVENTIVO,
      id: ["", ""],
      computoVoceId: ["", ""],
      descrizione: ["Voce buona", "Senza importo"],
      unitaMisura: ["", ""],
      quantita: ["", "tre"],
      prezzoUnitario: ["", ""],
      importo: ["100", ""],
    });
    expect(errori(esito)).toEqual({ "quantita.1": "Scrivi un numero, per esempio 85 o 12,5." });
    const senza = schemaVociPreventivo.safeParse({ cantiereId: CANTIERE, preventivoId: PREVENTIVO, descrizione: "Una voce", importo: "" });
    expect(errori(senza)).toEqual({ "importo.0": "Scrivi l'importo, oppure quantità e prezzo unitario." });
  });
});

describe("SAL", () => {
  it("conta solo le righe con avanzamento o importo; «presenta» dal pulsante", () => {
    const dati = schemaSal.parse({
      cantiereId: CANTIERE,
      numero: "2",
      data: "2026-12-01",
      invio: "presenta",
      computoVoceId: [VOCE, VOCE],
      descrizione: ["Demolizione tramezzi", "Impianto elettrico"],
      percentuale: ["50", ""],
      importoVoce: ["", ""],
    });
    expect(dati.presenta).toBe(true);
    expect(dati.righe).toEqual([{ computoVoceId: VOCE, descrizione: "Demolizione tramezzi", percentuale: 50, importoVoce: undefined, indice: 0 }]);
  });

  it("numero da 1 a 99 e periodo in ordine", () => {
    expect(errori(schemaSal.safeParse({ cantiereId: CANTIERE, numero: "100", data: "2026-12-01", invio: "bozza" }))).toEqual({ numero: "Il valore massimo è 99." });
    const periodo = schemaSal.safeParse({ cantiereId: CANTIERE, numero: "1", data: "2026-12-01", invio: "bozza", periodoDal: "2026-11-30", periodoAl: "2026-11-01" });
    expect(errori(periodo)).toEqual({ periodoAl: "La fine del periodo viene prima dell'inizio." });
  });

  it("rimandare un SAL vuole la nota per l'impresa", () => {
    const esito = schemaApprovaSal.safeParse({ cantiereId: CANTIERE, salId: CANTIERE, esito: "rimanda" });
    expect(errori(esito)).toEqual({ nota: "Scrivi perché lo rimandi: l'impresa lo legge e lo corregge." });
    expect(schemaApprovaSal.safeParse({ cantiereId: CANTIERE, salId: CANTIERE, esito: "approva" }).success).toBe(true);
  });
});

describe("altri moduli", () => {
  it("un preventivo ricevuto vuole il totale", () => {
    const esito = schemaPreventivo.safeParse({ cantiereId: CANTIERE, impresaId: CANTIERE, stato: "ricevuto" });
    expect(errori(esito)).toEqual({ importo: "Scrivi il totale del preventivo, IVA esclusa." });
    expect(schemaPreventivo.safeParse({ cantiereId: CANTIERE, impresaId: CANTIERE, stato: "richiesto" }).success).toBe(true);
  });

  it("una variante può far risparmiare (importo negativo)", () => {
    const dati = schemaVariante.parse({ cantiereId: CANTIERE, numero: "2", data: "2026-12-01", descrizione: "Niente controsoffitto", importo: "-1.500" });
    expect(dati.importo).toBe(-1_500);
  });

  it("un pagamento fatto vuole la data; uno previsto la data prevista", () => {
    const base = { cantiereId: CANTIERE, beneficiarioId: CANTIERE, descrizione: "SAL 1", importo: "1.000" };
    expect(errori(schemaPagamento.safeParse({ ...base, stato: "pagato" }))).toEqual({ dataPagamento: "Scrivi quando è stato pagato." });
    expect(errori(schemaPagamento.safeParse({ ...base, stato: "previsto" }))).toEqual({ dataPrevista: "Scrivi quando è previsto il pagamento." });
    expect(errori(schemaPagamento.safeParse({ ...base, importo: "0", stato: "previsto", dataPrevista: "2026-12-20" }))).toEqual({ importo: "Il valore minimo è 0,01." });
  });

  it("prezziario: il Prezzario regionale è senza impresa, gli altri prezzi con", () => {
    const base = { lavorazione: "Massetto", categoria: "Sottofondi", unitaMisura: "mq", prezzoUnitario: "18,50", data: "2026-12-01" };
    expect(errori(schemaPrezzo.safeParse({ ...base, fonte: "preventivo" }))).toEqual({ impresaId: "Scegli l'impresa che ha fatto il prezzo." });
    expect(errori(schemaPrezzo.safeParse({ ...base, fonte: "prezzario_regionale", impresaId: CANTIERE }))).toEqual({
      impresaId: "Un prezzo del Prezzario regionale non ha impresa: lascia vuoto.",
    });
    expect(schemaPrezzo.parse({ ...base, fonte: "prezzario_regionale", codiceRegionale: "PR-01" }).prezzoUnitario).toBe(18.5);
  });

  it("stato e avanzamento di un'attività dicono la stessa cosa", () => {
    expect(statoCoerente("fatta", 40)).toEqual({ stato: "fatta", completamento: 100 });
    expect(statoCoerente("in_corso", 100)).toEqual({ stato: "fatta", completamento: 100 });
    expect(statoCoerente("da_fare", 20)).toEqual({ stato: "in_corso", completamento: 20 });
    expect(statoCoerente("bloccata", 100)).toEqual({ stato: "bloccata", completamento: 100 });
  });
});
