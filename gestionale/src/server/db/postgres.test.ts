// La connessione al database di produzione è sempre verificata (ASVS V12.3.2, V12.3.4): niente
// rejectUnauthorized false, e DATABASE_URL non può cambiare il TLS scelto qui.
import { describe, expect, it } from "vitest";
import { databasePostgres, opzioniTls } from "./postgres";

const CERTIFICATO = "-----BEGIN CERTIFICATE-----\nMIIBcertificatofinto\n-----END CERTIFICATE-----\n";
const URL_DB = "postgres://utente:segreto-finto@db.esempio.test:6543/postgres";

describe("opzioniTls in produzione", () => {
  it("usa il certificato della CA e verifica sempre il server", () => {
    expect(opzioniTls(URL_DB, CERTIFICATO, true)).toEqual({ ca: CERTIFICATO, rejectUnauthorized: true });
    expect(opzioniTls(`${URL_DB}?application_name=gestionale`, CERTIFICATO, true)).toEqual({
      ca: CERTIFICATO,
      rejectUnauthorized: true,
    });
  });

  it("senza certificato non si collega", () => {
    expect(() => opzioniTls(URL_DB, undefined, true)).toThrow("In produzione serve DATABASE_CA_CERT");
    expect(() => opzioniTls(URL_DB, "", true)).toThrow("In produzione serve DATABASE_CA_CERT");
  });

  it("rifiuta i parametri dell'indirizzo che toglierebbero verifica o cifratura, senza mostrare la password", () => {
    for (const parametro of ["sslmode=no-verify", "sslmode=disable", "ssl=0", "sslmode=require", "sslrootcert=/tmp/ca.pem", "uselibpqcompat=true"]) {
      const nome = parametro.split("=")[0] as string;
      let messaggio = "";
      try {
        opzioniTls(`${URL_DB}?application_name=gestionale&${parametro}`, CERTIFICATO, true);
      } catch (errore) {
        messaggio = (errore as Error).message;
      }
      expect(messaggio).toBe(`In produzione DATABASE_URL non deve avere ${nome}: il TLS lo decide il gestionale.`);
      expect(messaggio).not.toContain("segreto-finto");
    }
  });

  it("databasePostgres in produzione non crea il pool senza certificato (e non si collega per provarci)", () => {
    expect(() => databasePostgres({ url: URL_DB, produzione: true })).toThrow("In produzione serve DATABASE_CA_CERT");
  });
});

describe("opzioniTls in sviluppo", () => {
  it("con il certificato verifica, senza resta cifrata ma non verificata (Supabase locale)", () => {
    expect(opzioniTls(URL_DB, CERTIFICATO, false)).toEqual({ ca: CERTIFICATO, rejectUnauthorized: true });
    expect(opzioniTls(`${URL_DB}?sslmode=disable`, undefined, false)).toEqual({ rejectUnauthorized: false });
  });
});
