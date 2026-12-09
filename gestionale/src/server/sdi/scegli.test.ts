import { beforeEach, describe, expect, it, vi } from "vitest";
import { ErroreSdi, INTERMEDIARI_PREVISTI, TIPI_RICEVUTA, creaSdiFinto, scegliInvioSdi, sdiFinto } from "./index";

// Un ambiente finto: le prove non dipendono dalle variabili della macchina su cui girano, né dal
// fatto che ambiente() legga process.env una volta sola.
const ambienteFinto = vi.hoisted(() => ({
  valori: { NODE_ENV: "test" as "development" | "production" | "test", SDI_FORNITORE: undefined as string | undefined },
}));
vi.mock("../ambiente", () => ({ ambiente: () => ambienteFinto.valori }));

beforeEach(() => {
  ambienteFinto.valori = { NODE_ENV: "test", SDI_FORNITORE: undefined };
});

describe("scegliInvioSdi", () => {
  it("senza SDI_FORNITORE usa la simulazione", () => {
    const sdi = scegliInvioSdi();
    expect(sdi.nome).toBe("finto");
    expect(sdi.simulato).toBe(true);
  });

  it("SDI_FORNITORE vuoto o fatto di spazi vale come assente", () => {
    ambienteFinto.valori.SDI_FORNITORE = "   ";
    expect(scegliInvioSdi().nome).toBe("finto");
  });

  it("SDI_FORNITORE=finto e il nome chiesto a mano, con maiuscole e spazi", () => {
    ambienteFinto.valori.SDI_FORNITORE = "finto";
    expect(scegliInvioSdi()).toBe(scegliInvioSdi(" Finto "));
  });

  it("SDI_FORNITORE con un intermediario previsto: non ancora collegato", () => {
    ambienteFinto.valori.SDI_FORNITORE = "aruba";
    expect(() => scegliInvioSdi()).toThrow(ErroreSdi);
    expect(() => scegliInvioSdi()).toThrow("L'invio allo SDI tramite «aruba» non è ancora collegato");
  });

  it("la simulazione è una sola per processo, così gli invii restano tra una richiesta e l'altra", () => {
    expect(scegliInvioSdi("finto")).toBe(scegliInvioSdi(" Finto "));
    expect(sdiFinto()).toBe(scegliInvioSdi("finto"));
  });

  it("in produzione la simulazione è rifiutata, anche chiesta per nome", () => {
    ambienteFinto.valori.NODE_ENV = "production";
    for (const chiedi of [() => scegliInvioSdi(), () => scegliInvioSdi("finto"), () => sdiFinto()]) {
      expect(chiedi).toThrow(ErroreSdi);
      expect(chiedi).toThrow(/^In produzione le fatture non si inviano con la simulazione/);
    }
  });

  it("l'opzione produzione vince su NODE_ENV (serve alle prove)", () => {
    expect(() => scegliInvioSdi("finto", { produzione: true })).toThrow(ErroreSdi);
    ambienteFinto.valori.NODE_ENV = "production";
    expect(sdiFinto({ produzione: false }).simulato).toBe(true);
  });

  it.each(INTERMEDIARI_PREVISTI)("«%s» è previsto ma non ancora collegato", (nome) => {
    expect(() => scegliInvioSdi(nome)).toThrow(ErroreSdi);
    expect(() => scegliInvioSdi(nome.toUpperCase())).toThrow(`L'invio allo SDI tramite «${nome}» non è ancora collegato`);
  });

  it("un nome sconosciuto dà l'elenco di quelli previsti", () => {
    expect(() => scegliInvioSdi("pippo")).toThrow(
      "Intermediario SDI sconosciuto: «pippo». Quelli previsti sono: finto, aruba, fatture-in-cloud, a-cube, openapi.",
    );
  });

  it("il modulo espone anche la simulazione a parte e i nomi delle ricevute", () => {
    const aParte = creaSdiFinto();
    expect(aParte.simulato).toBe(true);
    expect(aParte).not.toBe(sdiFinto());
    expect(TIPI_RICEVUTA.NS).toBe("Notifica di scarto");
  });
});
