// Le variabili d'ambiente: in produzione connessioni sempre verificate (ASVS V12.3.1, V12.3.2,
// V12.3.4), e negli errori mai i valori.
import { describe, expect, it } from "vitest";
import { controllaAmbiente } from "./ambiente";

// Un certificato finto: lo schema guarda solo che sia un PEM, la verifica vera la fa il TLS.
const CERTIFICATO = "-----BEGIN CERTIFICATE-----\nMIIBcertificatofinto\n-----END CERTIFICATE-----\n";
const PRODUZIONE = {
  NODE_ENV: "production",
  DATABASE_URL: "postgres://utente:segreto-finto@db.esempio.test:6543/postgres",
  DATABASE_CA_CERT: CERTIFICATO,
  NEXT_PUBLIC_SUPABASE_URL: "https://progetto-finto.supabase.co",
};

describe("controllaAmbiente", () => {
  it("in produzione accetta il certificato della CA e Supabase in HTTPS", () => {
    expect(controllaAmbiente(PRODUZIONE)).toMatchObject({ NODE_ENV: "production", DATABASE_CA_CERT: CERTIFICATO });
  });

  it("in produzione vuole il certificato della CA del database, in formato PEM", () => {
    expect(() => controllaAmbiente({ ...PRODUZIONE, DATABASE_CA_CERT: undefined })).toThrow(
      "Configurazione non valida: controlla DATABASE_CA_CERT",
    );
    expect(() => controllaAmbiente({ ...PRODUZIONE, DATABASE_CA_CERT: "" })).toThrow("DATABASE_CA_CERT");
    expect(() => controllaAmbiente({ ...PRODUZIONE, DATABASE_CA_CERT: "non è un certificato" })).toThrow("DATABASE_CA_CERT");
  });

  it("in produzione vuole Supabase in HTTPS, e l'errore non mostra l'indirizzo", () => {
    let messaggio = "";
    try {
      controllaAmbiente({ ...PRODUZIONE, NEXT_PUBLIC_SUPABASE_URL: "http://progetto-finto.supabase.co" });
    } catch (errore) {
      messaggio = (errore as Error).message;
    }
    expect(messaggio).toBe("Configurazione non valida: controlla NEXT_PUBLIC_SUPABASE_URL");
    expect(messaggio).not.toContain("progetto-finto");
  });

  it("dice tutte le variabili sbagliate insieme, senza i valori", () => {
    expect(() =>
      controllaAmbiente({ ...PRODUZIONE, DATABASE_CA_CERT: "certificato-segreto", NEXT_PUBLIC_SUPABASE_URL: "http://a.test" }),
    ).toThrow(/^Configurazione non valida: controlla DATABASE_CA_CERT, NEXT_PUBLIC_SUPABASE_URL$/);
  });

  it("in sviluppo e nelle prove certificato e HTTPS non servono (Supabase locale è in http)", () => {
    const locale = { DATABASE_CA_CERT: undefined, NEXT_PUBLIC_SUPABASE_URL: "http://127.0.0.1:54321" };
    expect(controllaAmbiente({ ...PRODUZIONE, ...locale, NODE_ENV: "development" }).NODE_ENV).toBe("development");
    expect(controllaAmbiente({ ...PRODUZIONE, ...locale, NODE_ENV: "test" }).NODE_ENV).toBe("test");
    expect(controllaAmbiente({}).NODE_ENV).toBe("development");
  });

  it("non ferma `next build`, che gira senza segreti e non si collega", () => {
    const build = { NODE_ENV: "production", NEXT_PHASE: "phase-production-build" };
    expect(controllaAmbiente(build).NODE_ENV).toBe("production");
    // A server acceso NEXT_PHASE non c'è: lo stesso ambiente non parte.
    expect(() => controllaAmbiente({ NODE_ENV: "production" })).toThrow("DATABASE_CA_CERT");
    expect(() => controllaAmbiente({ NODE_ENV: "production", NEXT_PHASE: "phase-production-server" })).toThrow("DATABASE_CA_CERT");
  });

  it("con la modalità dimostrativa decide modalitaDemo, che in produzione si ferma", () => {
    expect(controllaAmbiente({ NODE_ENV: "production", GESTIONALE_DEMO: "1" }).GESTIONALE_DEMO).toBe("1");
  });
});
