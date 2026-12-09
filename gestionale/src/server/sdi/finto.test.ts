import { describe, expect, it } from "vitest";
import { CLIENTE_ESTERO, CLIENTE_SOCIETA, OROLOGIO_DI_PROVA, SOCIETA_DI_PROVA, fatturaDiProva } from "../fatturapa/dati-di-prova";
import { generaFatturaPA } from "../fatturapa/genera";
import type { FatturaAttiva } from "../fatturapa/tipi";
import { DIMENSIONE_MASSIMA } from "../fatturapa/valida";
import { creaSdiFinto } from "./finto";
import { ErroreSdi, type FileFattura } from "./tipi";

const INIZIO = Date.parse("2026-12-07T10:00:00.000Z");
const UN_MINUTO = 60_000;

/** Un orologio che avanza solo quando lo dice la prova: niente timer veri. */
function orologioFinto() {
  let adesso = INIZIO;
  return {
    orologio: () => new Date(adesso),
    avanza: (millisecondi: number) => {
      adesso += millisecondi;
    },
  };
}

function file(modifiche: Partial<FatturaAttiva> = {}): FileFattura {
  const { xml, nomeFile } = generaFatturaPA(fatturaDiProva(modifiche), SOCIETA_DI_PROVA, { orologio: OROLOGIO_DI_PROVA });
  return { xml, nomeFile };
}

describe("SDI finto", () => {
  it("file buono a un cliente con codice destinatario: inviata, poi consegnata (RC) passata l'attesa", async () => {
    const { orologio, avanza } = orologioFinto();
    const sdi = creaSdiFinto({ orologio, attesaConsegnaMs: UN_MINUTO });
    expect(sdi.nome).toBe("finto");
    expect(sdi.simulato).toBe(true);

    const esito = await sdi.invia(file({ cliente: CLIENTE_SOCIETA }));
    expect(esito).toEqual({ identificativo: "FINTO-000001", stato: "inviata" });
    expect(await sdi.stato(esito.identificativo)).toEqual({ stato: "inviata", ricevute: [] });

    avanza(UN_MINUTO - 1);
    expect((await sdi.stato(esito.identificativo)).stato).toBe("inviata");

    avanza(1);
    const consegnata = {
      stato: "consegnata",
      ricevute: [{ tipo: "RC", data: "2026-12-07T10:01:00.000Z", messaggio: "[Simulazione] Consegnata al cliente (codice destinatario ESEMPIO)." }],
    };
    expect(await sdi.stato(esito.identificativo)).toEqual(consegnata);
    // Le ricevute arrivano una volta sola.
    avanza(24 * 60 * UN_MINUTO);
    expect(await sdi.stato(esito.identificativo)).toEqual(consegnata);
  });

  it("privato senza codice né PEC e cliente estero: mancata consegna (MC), ma la fattura è emessa", async () => {
    const { orologio, avanza } = orologioFinto();
    const sdi = creaSdiFinto({ orologio, attesaConsegnaMs: UN_MINUTO });
    const privato = await sdi.invia(file());
    const estero = await sdi.invia(file({ cliente: CLIENTE_ESTERO, numero: "2/2026", progressivoInvio: "00002" }));
    avanza(UN_MINUTO);

    const statoPrivato = await sdi.stato(privato.identificativo);
    expect(statoPrivato.stato).toBe("non_consegnata");
    expect(statoPrivato.ricevute.map((ricevuta) => ricevuta.tipo)).toEqual(["MC"]);
    expect(statoPrivato.ricevute[0]?.messaggio).toContain("area riservata");

    const statoEstero = await sdi.stato(estero.identificativo);
    expect(statoEstero.stato).toBe("non_consegnata");
    expect(statoEstero.ricevute[0]?.messaggio).toContain("cliente è estero");
  });

  it("cliente con la sola PEC: consegnata alla PEC", async () => {
    const sdi = creaSdiFinto({ orologio: orologioFinto().orologio, attesaConsegnaMs: 0 });
    const cliente = { ...CLIENTE_SOCIETA, codiceDestinatario: undefined, pec: "fatture@pec.cliente-esempio.example" };
    const { identificativo } = await sdi.invia(file({ cliente }));
    expect(await sdi.stato(identificativo)).toMatchObject({
      stato: "consegnata",
      ricevute: [{ tipo: "RC", messaggio: "[Simulazione] Consegnata alla PEC del cliente." }],
    });
  });

  it("XML non valido: scarto NS 00200 con il motivo, e resta scartata", async () => {
    const { orologio, avanza } = orologioFinto();
    const sdi = creaSdiFinto({ orologio });
    const buono = file();
    const esito = await sdi.invia({ ...buono, xml: buono.xml.replace("<CAP>09100</CAP>", "<CAP>9100</CAP>") });
    expect(esito).toEqual({ identificativo: "FINTO-000001", stato: "scartata" });
    const scarto = {
      stato: "scartata",
      ricevute: [
        {
          tipo: "NS",
          data: "2026-12-07T10:00:00.000Z",
          codice: "00200",
          messaggio:
            "[Simulazione] File non conforme al formato FatturaPA (1 errore): Riga 27: il valore «9100» di CAP non ha il formato richiesto (5 cifre).",
          errori: ["Riga 27: il valore «9100» di CAP non ha il formato richiesto (5 cifre)."],
        },
      ],
    };
    expect(await sdi.stato(esito.identificativo)).toEqual(scarto);
    avanza(10 * UN_MINUTO);
    expect(await sdi.stato(esito.identificativo)).toEqual(scarto);
  });

  it("nome del file sbagliato o già usato, anche dopo uno scarto", async () => {
    const sdi = creaSdiFinto({ orologio: orologioFinto().orologio });
    const buono = file();

    const nomeSbagliato = await sdi.invia({ ...buono, nomeFile: "fattura.xml" });
    expect(nomeSbagliato.stato).toBe("scartata");
    expect((await sdi.stato(nomeSbagliato.identificativo)).ricevute[0]).toMatchObject({ tipo: "NS", codice: "00001" });

    const scartata = await sdi.invia({ ...buono, xml: buono.xml.replace("<CAP>09100</CAP>", "<CAP>9100</CAP>") });
    expect(scartata.stato).toBe("scartata");
    // Corretta, la fattura va rimandata con un nome nuovo: lo stesso nome è un doppione.
    const stessoNome = await sdi.invia(buono);
    expect(stessoNome.stato).toBe("scartata");
    expect((await sdi.stato(stessoNome.identificativo)).ricevute[0]).toMatchObject({
      tipo: "NS",
      codice: "00002",
      messaggio: "[Simulazione] Nome file duplicato: «IT12345678903_00001.xml» è già stato inviato. Ogni invio vuole un progressivo nuovo.",
    });
    expect((await sdi.invia(file({ progressivoInvio: "00002" }))).stato).toBe("inviata");
  });

  it("file oltre 5 MB: scarto 00003", async () => {
    const sdi = creaSdiFinto({ orologio: orologioFinto().orologio });
    const esito = await sdi.invia({ nomeFile: "IT12345678903_00009.xml", xml: "x".repeat(DIMENSIONE_MASSIMA + 1) });
    expect((await sdi.stato(esito.identificativo)).ricevute[0]).toMatchObject({ tipo: "NS", codice: "00003" });
  });

  it("si può passare un controllo del file diverso (per esempio più veloce nelle prove)", async () => {
    const sdi = creaSdiFinto({ orologio: orologioFinto().orologio, valida: async () => ({ valida: false, errori: ["Errore di prova."] }) });
    const esito = await sdi.invia(file());
    expect((await sdi.stato(esito.identificativo)).ricevute[0]).toMatchObject({ codice: "00200", errori: ["Errore di prova."] });
  });

  it("identificativi in sequenza; un identificativo sconosciuto è un ErroreSdi", async () => {
    const sdi = creaSdiFinto({ orologio: orologioFinto().orologio });
    expect((await sdi.invia(file())).identificativo).toBe("FINTO-000001");
    expect((await sdi.invia(file({ progressivoInvio: "00002" }))).identificativo).toBe("FINTO-000002");
    await expect(sdi.stato("FINTO-999999")).rejects.toThrow(ErroreSdi);
    await expect(sdi.stato("FINTO-999999")).rejects.toThrow("Nessun invio con identificativo «FINTO-999999».");
  });

  it("le ricevute restituite sono copie: cambiarle non cambia l'archivio", async () => {
    const sdi = creaSdiFinto({ orologio: orologioFinto().orologio });
    const buono = file();
    const { identificativo } = await sdi.invia({ ...buono, xml: buono.xml.replace("<CAP>09100</CAP>", "<CAP>9100</CAP>") });
    const letto = await sdi.stato(identificativo);
    letto.ricevute[0]?.errori?.push("aggiunto da fuori");
    letto.ricevute.push({ tipo: "RC", data: "2026-12-07T10:00:00.000Z", messaggio: "finta" });
    const riletto = await sdi.stato(identificativo);
    expect(riletto.ricevute).toHaveLength(1);
    expect(riletto.ricevute[0]?.errori).toHaveLength(1);
  });
});
