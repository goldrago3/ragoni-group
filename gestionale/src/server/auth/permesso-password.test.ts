// Il permesso di scegliere la password dopo un link dell'email (permesso-password.ts): firmato,
// legato a persona, sessione e tipo di link, con la scadenza dentro la firma.
import { createHmac } from "node:crypto";
import { describe, expect, it } from "vitest";
import {
  COOKIE_PERMESSO_PASSWORD,
  DURATA_PERMESSO_SECONDI,
  permessoPasswordValido,
  valorePermessoPassword,
  type LegamePermesso,
} from "./permesso-password";

const SEGRETO = "segreto-di-prova-inventato-lungo-almeno-32";
const PERSONA = "0a1b2c3d-1111-4222-8333-444444444444";
const ALTRA_PERSONA = "0a1b2c3d-9999-4222-8333-444444444444";
const SESSIONE = "5b0e8f3e-1111-4222-8333-444444444444";
const ALTRA_SESSIONE = "5b0e8f3e-9999-4222-8333-444444444444";
const ORA = 1_800_000_000;

const recupero: LegamePermesso = { tipo: "recupero", utenteId: PERSONA, sessioneId: SESSIONE };
const invito: LegamePermesso = { tipo: "invito", utenteId: PERSONA, sessioneId: SESSIONE };

describe("valori", () => {
  it("un quarto d'ora dopo il recupero, un'ora dopo l'invito, in un cookie con il suo nome", () => {
    expect(DURATA_PERMESSO_SECONDI).toEqual({ invito: 3600, recupero: 900 });
    expect(COOKIE_PERMESSO_PASSWORD).toBe("rg_permesso_password");
  });
});

describe("permesso scritto dal server", () => {
  it("vale per la sessione, la persona e il tipo di link per cui è nato, fino alla scadenza", async () => {
    const scadeIl = ORA + DURATA_PERMESSO_SECONDI.recupero;
    const valore = await valorePermessoPassword(SEGRETO, recupero, scadeIl);
    // Nel cookie solo tipo, scadenza e firma: persona e sessione stanno dentro la firma.
    expect(valore).toMatch(/^recupero\.1800000900\.[A-Za-z0-9_-]{43}$/);
    expect(valore).not.toContain(PERSONA);
    expect(valore).not.toContain(SESSIONE);

    expect(await permessoPasswordValido(SEGRETO, recupero, valore, ORA)).toBe(true);
    expect(await permessoPasswordValido(SEGRETO, recupero, valore, scadeIl - 1)).toBe(true);
    // Alla scadenza non vale più, nemmeno un secondo.
    expect(await permessoPasswordValido(SEGRETO, recupero, valore, scadeIl)).toBe(false);
    expect(await permessoPasswordValido(SEGRETO, recupero, valore, scadeIl + 3600)).toBe(false);
  });

  it("la firma è l'HMAC-SHA-256 di tipo, persona, sessione e scadenza, con uno scopo suo", async () => {
    const scadeIl = ORA + 60;
    const attesa = createHmac("sha256", SEGRETO).update(`permesso-password:invito.${PERSONA}.${SESSIONE}.${scadeIl}`).digest("base64url");
    expect(await valorePermessoPassword(SEGRETO, invito, scadeIl)).toBe(`invito.${scadeIl}.${attesa}`);
  });

  it("copiato in un'altra sessione non vale, nemmeno se è della stessa persona", async () => {
    const valore = await valorePermessoPassword(SEGRETO, recupero, ORA + 600);
    expect(await permessoPasswordValido(SEGRETO, { ...recupero, sessioneId: ALTRA_SESSIONE }, valore, ORA)).toBe(false);
    expect(await permessoPasswordValido(SEGRETO, { ...recupero, utenteId: ALTRA_PERSONA }, valore, ORA)).toBe(false);
  });

  it("quello dell'invito non apre il recupero, e viceversa, nemmeno cambiando la parola nel cookie", async () => {
    const delRecupero = await valorePermessoPassword(SEGRETO, recupero, ORA + 600);
    const dellInvito = await valorePermessoPassword(SEGRETO, invito, ORA + 600);
    expect(await permessoPasswordValido(SEGRETO, invito, delRecupero, ORA)).toBe(false);
    expect(await permessoPasswordValido(SEGRETO, recupero, dellInvito, ORA)).toBe(false);
    expect(await permessoPasswordValido(SEGRETO, invito, delRecupero.replace(/^recupero/, "invito"), ORA)).toBe(false);
    expect(await permessoPasswordValido(SEGRETO, recupero, dellInvito.replace(/^invito/, "recupero"), ORA)).toBe(false);
  });

  it("allungare la scadenza nel cookie non serve: è dentro la firma", async () => {
    const valore = await valorePermessoPassword(SEGRETO, recupero, ORA + 600);
    const [tipo, , firma] = valore.split(".");
    // Scaduto da un'ora, con la scadenza riscritta a tra un'ora.
    expect(await permessoPasswordValido(SEGRETO, recupero, `${tipo}.${ORA + 7200}.${firma}`, ORA + 3600)).toBe(false);
    expect(await permessoPasswordValido(SEGRETO, recupero, valore, ORA + 3600)).toBe(false);
  });

  it("firmato con un altro segreto non vale", async () => {
    const valore = await valorePermessoPassword("un-altro-segreto-inventato-lungo-almeno-32", recupero, ORA + 600);
    expect(await permessoPasswordValido(SEGRETO, recupero, valore, ORA)).toBe(false);
  });
});

describe("cookie che non sono un permesso", () => {
  it("mancante, vuoto, tagliato o scritto a mano: niente permesso", async () => {
    const buono = await valorePermessoPassword(SEGRETO, recupero, ORA + 600);
    const firma = buono.split(".")[2] ?? "";
    const finti = [
      undefined,
      "",
      "recupero",
      `recupero.${ORA + 600}`,
      `recupero.${ORA + 600}.`,
      `recupero.${ORA + 600}.${firma.slice(0, -1)}`,
      `recupero.${ORA + 600}.${firma}x`,
      `recupero.${ORA + 600}.${"A".repeat(43)}`,
      `recupero.${ORA + 600}.${firma}.altro`,
      `altro.${ORA + 600}.${firma}`,
      `recupero.-1.${firma}`,
      `recupero.${"9".repeat(13)}.${firma}`,
      ` ${buono}`,
    ];
    for (const valore of finti) expect(await permessoPasswordValido(SEGRETO, recupero, valore, ORA)).toBe(false);
    expect(await permessoPasswordValido(SEGRETO, recupero, buono, ORA)).toBe(true);
  });

  it("senza una sessione con il suo id non c'è niente a cui legarlo: non si scrive e non vale", async () => {
    const senzaSessione = { ...recupero, sessioneId: "" };
    const nonUnId = { ...recupero, sessioneId: "sessione.finta" };
    await expect(valorePermessoPassword(SEGRETO, senzaSessione, ORA + 600)).rejects.toThrow("senza una persona e una sessione");
    await expect(valorePermessoPassword(SEGRETO, { ...recupero, utenteId: "persona" }, ORA + 600)).rejects.toThrow();
    await expect(valorePermessoPassword(SEGRETO, recupero, Number.NaN)).rejects.toThrow();
    // Nemmeno un cookie firmato proprio per quel legame (costruito a mano) passa.
    for (const legame of [senzaSessione, nonUnId]) {
      const firma = createHmac("sha256", SEGRETO)
        .update(`permesso-password:recupero.${legame.utenteId}.${legame.sessioneId}.${ORA + 600}`)
        .digest("base64url");
      expect(await permessoPasswordValido(SEGRETO, legame, `recupero.${ORA + 600}.${firma}`, ORA)).toBe(false);
    }
  });

  it("senza dire l'ora vale quella di adesso", async () => {
    const adesso = Math.floor(Date.now() / 1000);
    expect(await permessoPasswordValido(SEGRETO, invito, await valorePermessoPassword(SEGRETO, invito, adesso + 60))).toBe(true);
    expect(await permessoPasswordValido(SEGRETO, invito, await valorePermessoPassword(SEGRETO, invito, adesso - 1))).toBe(false);
  });
});
