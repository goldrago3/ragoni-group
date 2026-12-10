// La scadenza delle sessioni (scadenza.ts): 60 minuti senza attività, 12 ore al massimo, cookie
// dell'ultima attività firmato e legato alla sessione, riscritto al massimo una volta al minuto.
import { createHmac } from "node:crypto";
import { describe, expect, it } from "vitest";
import {
  AGGIORNAMENTO_ATTIVITA_SECONDI,
  controllaSessione,
  DURATA_MASSIMA_SECONDI,
  INATTIVITA_MASSIMA_SECONDI,
  leggiCookieAttivita,
  leggiCookieDemo,
  oraAccessoDaAmr,
  valoreCookieAttivita,
  valoreCookieDemo,
  valutaSessione,
} from "./scadenza";

const SEGRETO = "segreto-di-prova-inventato-lungo-almeno-32";
const SESSIONE = "5b0e8f3e-1111-4222-8333-444444444444";
const ALTRA = "5b0e8f3e-9999-4222-8333-444444444444";
const ORA = 1_800_000_000;
const MINUTO = 60;

describe("valori", () => {
  it("un'ora d'inattività, 12 ore al massimo, cookie riscritto al massimo ogni minuto", () => {
    expect(INATTIVITA_MASSIMA_SECONDI).toBe(3600);
    expect(DURATA_MASSIMA_SECONDI).toBe(12 * 3600);
    expect(AGGIORNAMENTO_ATTIVITA_SECONDI).toBe(60);
  });
});

describe("valutaSessione", () => {
  it("scade dopo 60 minuti senza attività, non un secondo prima", () => {
    const accesso = ORA - 3 * 3600;
    expect(valutaSessione(ORA, accesso, ORA - 59 * MINUTO)).toEqual({ scaduta: false, aggiornaAttivita: true });
    expect(valutaSessione(ORA, accesso, ORA - INATTIVITA_MASSIMA_SECONDI + 1).scaduta).toBe(false);
    expect(valutaSessione(ORA, accesso, ORA - INATTIVITA_MASSIMA_SECONDI)).toEqual({ scaduta: true, motivo: "inattivita" });
  });

  it("scade 12 ore dopo l'accesso anche con attività di un attimo fa", () => {
    expect(valutaSessione(ORA, ORA - DURATA_MASSIMA_SECONDI, ORA - 5)).toEqual({ scaduta: true, motivo: "durata" });
    expect(valutaSessione(ORA, ORA - DURATA_MASSIMA_SECONDI + 1, ORA - 5).scaduta).toBe(false);
  });

  it("senza cookie dell'attività conta l'ora dell'accesso: toglierlo non allunga la sessione", () => {
    expect(valutaSessione(ORA, ORA - 10 * MINUTO, null)).toEqual({ scaduta: false, aggiornaAttivita: true });
    expect(valutaSessione(ORA, ORA - 61 * MINUTO, null)).toEqual({ scaduta: true, motivo: "inattivita" });
  });

  it("il cookie si riscrive al massimo una volta al minuto", () => {
    const accesso = ORA - 3600;
    expect(valutaSessione(ORA, accesso, ORA)).toEqual({ scaduta: false, aggiornaAttivita: false });
    expect(valutaSessione(ORA, accesso, ORA - 59)).toEqual({ scaduta: false, aggiornaAttivita: false });
    expect(valutaSessione(ORA, accesso, ORA - AGGIORNAMENTO_ATTIVITA_SECONDI)).toEqual({ scaduta: false, aggiornaAttivita: true });
  });

  it("un'attività prima dell'accesso o nel futuro resta dentro l'intervallo", () => {
    // Attività più vecchia dell'accesso (cookie di prima): vale l'accesso.
    expect(valutaSessione(ORA, ORA - 30 * MINUTO, ORA - 2 * 3600).scaduta).toBe(false);
    // Orologio di un altro server un po' avanti: niente riscrittura e niente scadenza.
    expect(valutaSessione(ORA, ORA - 30 * MINUTO, ORA + 20)).toEqual({ scaduta: false, aggiornaAttivita: false });
  });
});

describe("cookie dell'ultima attività", () => {
  it("si legge l'ora scritta, solo per la sessione a cui è legato", async () => {
    const valore = await valoreCookieAttivita(SEGRETO, SESSIONE, ORA);
    expect(valore).toMatch(/^1800000000\.[A-Za-z0-9_-]{43}$/);
    expect(await leggiCookieAttivita(SEGRETO, SESSIONE, valore)).toBe(ORA);
    expect(await leggiCookieAttivita(SEGRETO, ALTRA, valore)).toBeNull();
    expect(await leggiCookieAttivita(SEGRETO, "", valore)).toBeNull();
  });

  it("un'ora cambiata, una firma inventata o un altro segreto non valgono", async () => {
    const valore = await valoreCookieAttivita(SEGRETO, SESSIONE, ORA - 3600);
    const [, firma] = valore.split(".");
    expect(await leggiCookieAttivita(SEGRETO, SESSIONE, `${ORA}.${firma}`)).toBeNull();
    expect(await leggiCookieAttivita(SEGRETO, SESSIONE, `${ORA}.${"A".repeat(43)}`)).toBeNull();
    expect(await leggiCookieAttivita("un-altro-segreto-inventato-lungo-32-car", SESSIONE, valore)).toBeNull();
    for (const rotto of [undefined, "", "abc", `${ORA}`, `${ORA}.`, `-1.${firma}`, `${ORA}.${firma}.x`]) {
      expect(await leggiCookieAttivita(SEGRETO, SESSIONE, rotto)).toBeNull();
    }
  });

  it("la firma è un HMAC-SHA-256 normale: la verifica anche Node (scopo, sessione e ora)", async () => {
    const attesa = createHmac("sha256", SEGRETO).update(`attivita:${SESSIONE}.${ORA}`).digest("base64url");
    expect(await valoreCookieAttivita(SEGRETO, SESSIONE, ORA)).toBe(`${ORA}.${attesa}`);
  });
});

describe("cookie della sessione dimostrativa", () => {
  it("porta id e ora dell'accesso, firmati insieme", async () => {
    const valore = await valoreCookieDemo(SEGRETO, SESSIONE, ORA);
    expect(await leggiCookieDemo(SEGRETO, valore)).toEqual({ id: SESSIONE, accessoIl: ORA });
    // Spostare l'accesso più avanti (per allungare la sessione) rompe la firma.
    expect(await leggiCookieDemo(SEGRETO, valore.replace(`.${ORA}.`, `.${ORA + 3600}.`))).toBeNull();
    expect(await leggiCookieDemo(SEGRETO, valore.replace(SESSIONE, ALTRA))).toBeNull();
    expect(await leggiCookieDemo("un-altro-segreto-inventato-lungo-32-car", valore)).toBeNull();
    // Il formato di prima (id e firma, senza l'ora) non vale più: si rientra.
    expect(await leggiCookieDemo(SEGRETO, `${SESSIONE}.${"A".repeat(43)}`)).toBeNull();
    expect(await leggiCookieDemo(SEGRETO, undefined)).toBeNull();
  });

  it("la firma della sessione non vale come firma dell'attività, e il contrario", async () => {
    const demo = await valoreCookieDemo(SEGRETO, SESSIONE, ORA);
    const firmaDemo = demo.split(".")[2];
    expect(await leggiCookieAttivita(SEGRETO, SESSIONE, `${ORA}.${firmaDemo}`)).toBeNull();
  });
});

describe("ora dell'accesso da «amr»", () => {
  it("la più vecchia tra password e codice", () => {
    expect(
      oraAccessoDaAmr([
        { method: "totp", timestamp: ORA - 60 },
        { method: "password", timestamp: ORA - 600 },
      ]),
    ).toBe(ORA - 600);
  });

  it("senza claim o con valori strani: null", () => {
    for (const amr of [undefined, null, "password", [], [{ method: "password" }], [{ timestamp: "1800000000" }], [{ timestamp: -5 }], [null]]) {
      expect(oraAccessoDaAmr(amr)).toBeNull();
    }
  });
});

describe("controllaSessione", () => {
  it("attiva con il cookie della sessione, aggiornato se ha più di un minuto", async () => {
    const sessione = { id: SESSIONE, accessoIl: ORA - 2 * 3600 };
    expect(await controllaSessione(SEGRETO, sessione, await valoreCookieAttivita(SEGRETO, SESSIONE, ORA - 30), ORA)).toEqual({
      scaduta: false,
      aggiornaAttivita: false,
    });
    expect(await controllaSessione(SEGRETO, sessione, await valoreCookieAttivita(SEGRETO, SESSIONE, ORA - 5 * MINUTO), ORA)).toEqual({
      scaduta: false,
      aggiornaAttivita: true,
    });
  });

  it("il cookie di un'altra sessione o falsificato non tiene aperta una sessione ferma da più di un'ora", async () => {
    const sessione = { id: SESSIONE, accessoIl: ORA - 2 * 3600 };
    const altrui = await valoreCookieAttivita(SEGRETO, ALTRA, ORA - 10);
    expect(await controllaSessione(SEGRETO, sessione, altrui, ORA)).toEqual({ scaduta: true, motivo: "inattivita" });
    const vero = await valoreCookieAttivita(SEGRETO, SESSIONE, ORA - 61 * MINUTO);
    const falso = `${ORA - 10}.${vero.split(".")[1]}`;
    expect(await controllaSessione(SEGRETO, sessione, falso, ORA)).toEqual({ scaduta: true, motivo: "inattivita" });
    expect(await controllaSessione(SEGRETO, sessione, vero, ORA)).toEqual({ scaduta: true, motivo: "inattivita" });
  });

  it("una sessione senza ora dell'accesso o senza id si chiude", async () => {
    const cookie = await valoreCookieAttivita(SEGRETO, SESSIONE, ORA);
    expect(await controllaSessione(SEGRETO, { id: SESSIONE, accessoIl: null }, cookie, ORA)).toEqual({ scaduta: true, motivo: "incompleta" });
    expect(await controllaSessione(SEGRETO, { id: "", accessoIl: ORA - 60 }, cookie, ORA)).toEqual({ scaduta: true, motivo: "incompleta" });
  });
});
