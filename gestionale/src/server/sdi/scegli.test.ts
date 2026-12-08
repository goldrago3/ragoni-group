import { afterEach, describe, expect, it, vi } from "vitest";
import { ErroreSdi, INTERMEDIARI_PREVISTI, TIPI_RICEVUTA, creaSdiFinto, scegliInvioSdi } from "./index";

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("scegliInvioSdi", () => {
  // Prima prova del file: ambiente() legge le variabili una volta sola.
  it("senza SDI_FORNITORE usa la simulazione", () => {
    vi.stubEnv("SDI_FORNITORE", "");
    const sdi = scegliInvioSdi(undefined, { produzione: false });
    expect(sdi.nome).toBe("finto");
    expect(sdi.simulato).toBe(true);
  });

  it("la simulazione è una sola per processo, così gli invii restano tra una richiesta e l'altra", () => {
    expect(scegliInvioSdi("finto", { produzione: false })).toBe(scegliInvioSdi(" Finto ", { produzione: false }));
  });

  it("in produzione la simulazione è rifiutata", () => {
    expect(() => scegliInvioSdi("finto", { produzione: true })).toThrow(ErroreSdi);
    expect(() => scegliInvioSdi("finto", { produzione: true })).toThrow(/^In produzione le fatture non si inviano con la simulazione/);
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

  it("il modulo espone anche la simulazione e i nomi delle ricevute", () => {
    expect(creaSdiFinto().simulato).toBe(true);
    expect(TIPI_RICEVUTA.NS).toBe("Notifica di scarto");
  });
});
