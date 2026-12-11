// La lettura del modulo della fattura: numeri all'italiana, righe vuote saltate, errori sulla riga
// giusta. Dati finti, importi tondi.
import { describe, expect, it } from "vitest";
import { datiDaModulo, numeroScritto, rigaPerTotali, rimappaErrori } from "./modulo";
import { RIGA_VUOTA } from "../tipi";

describe("numeri scritti all'italiana", () => {
  it("vuoto, numero, non numero", () => {
    expect(numeroScritto("")).toBeUndefined();
    expect(numeroScritto(undefined)).toBeUndefined();
    expect(numeroScritto("1.250,50")).toBe(1250.5);
    expect(numeroScritto("22")).toBe(22);
    expect(numeroScritto("ventidue")).toBeNaN();
  });
});

describe("riga per i totali", () => {
  it("serve almeno il prezzo; quantità vuota vale 1", () => {
    expect(rigaPerTotali({ ...RIGA_VUOTA, prezzoUnitario: "" })).toBeNull();
    expect(rigaPerTotali({ ...RIGA_VUOTA, quantita: "", prezzoUnitario: "1.000", aliquotaIva: "22" })).toEqual({
      quantita: 1,
      prezzoUnitario: 1000,
      aliquotaIva: 22,
      natura: null,
      riferimentoNormativo: null,
    });
    expect(rigaPerTotali({ ...RIGA_VUOTA, prezzoUnitario: "100", aliquotaIva: "0", natura: "N2.2", riferimentoNormativo: " Art. finto " })).toMatchObject({
      natura: "N2.2",
      riferimentoNormativo: "Art. finto",
    });
    expect(rigaPerTotali({ ...RIGA_VUOTA, prezzoUnitario: "cento" })).toBeNull();
  });
});

describe("dal modulo ai dati", () => {
  const base = {
    direzione: "attiva",
    societa: "renovation",
    tipoDocumento: "TD01",
    data: "2026-12-01",
    controparte: "60000000-0000-4000-8000-000000000001",
    scadenza: "",
    descrizione: "  Lavori di prova  ",
  };

  it("salta le righe vuote e ricorda da dove vengono le altre", () => {
    const letto = datiDaModulo({
      ...base,
      "righe.0.descrizione": "",
      "righe.0.quantita": "1",
      "righe.0.prezzoUnitario": "",
      "righe.0.aliquotaIva": "",
      "righe.1.descrizione": "Opere finte",
      "righe.1.quantita": "2",
      "righe.1.prezzoUnitario": "1.000",
      "righe.1.aliquotaIva": "22",
      "righe.1.unitaMisura": "pz",
    });
    expect(letto.errori).toEqual({});
    expect(letto.indici).toEqual([1]);
    expect(letto.dati).toMatchObject({
      direzione: "attiva",
      societa: "renovation",
      descrizione: "Lavori di prova",
      scadenza: undefined,
      numero: undefined,
      ritenuta: undefined,
      righe: [{ descrizione: "Opere finte", quantita: 2, unitaMisura: "pz", prezzoUnitario: 1000, aliquotaIva: 22 }],
    });
  });

  it("dice quale numero non è un numero, sulla riga del modulo", () => {
    const letto = datiDaModulo({
      ...base,
      "righe.0.descrizione": "Opere finte",
      "righe.0.quantita": "due",
      "righe.0.prezzoUnitario": "mille",
      "righe.0.aliquotaIva": "",
    });
    expect(Object.keys(letto.errori).sort()).toEqual(["righe.0.aliquotaIva", "righe.0.prezzoUnitario", "righe.0.quantita"]);
  });

  it("numero e ritenuta solo per le ricevute", () => {
    const attiva = datiDaModulo({ ...base, numero: "99", ritenuta: "100" });
    expect(attiva.dati.numero).toBeUndefined();
    expect(attiva.dati.ritenuta).toBeUndefined();
    const passiva = datiDaModulo({ ...base, direzione: "passiva", numero: " 12/A ", ritenuta: "200" });
    expect(passiva.dati.numero).toBe("12/A");
    expect(passiva.dati.ritenuta).toBe(200);
    expect(datiDaModulo({ ...base, direzione: "passiva", ritenuta: "boh" }).errori.ritenuta).toBeDefined();
  });

  it("un verso sconosciuto vale «emessa»", () => {
    expect(datiDaModulo({ ...base, direzione: "altro" }).dati.direzione).toBe("attiva");
  });
});

describe("errori del server sulla riga giusta", () => {
  it("riporta l'indice delle righe, lascia gli altri campi", () => {
    expect(rimappaErrori({ "righe.0.prezzoUnitario": "no", "righe.1.natura": "no", data: "no", righe: "no" }, [2, 5])).toEqual({
      "righe.2.prezzoUnitario": "no",
      "righe.5.natura": "no",
      data: "no",
      righe: "no",
    });
  });
});
