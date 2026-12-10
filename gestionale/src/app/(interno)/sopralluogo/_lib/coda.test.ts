// Prove delle regole della coda delle foto: una alla volta, attese dopo gli errori di rete,
// conteggi e testi sotto le foto.
import { describe, expect, it } from "vitest";
import {
  MASSIMO_TENTATIVI,
  attesaPerTentativo,
  avanzamentoTotale,
  conteggi,
  dopoErroreDiRete,
  nuovaFoto,
  prossimaAttesa,
  prossimaDaCaricare,
  riepilogoCoda,
  rimettiInCoda,
  riprendiOra,
  testoStato,
  togli,
  type FotoInCoda,
} from "./coda";

const foto = (chiave: string, modifiche: Partial<FotoInCoda> = {}): FotoInCoda => ({ ...nuovaFoto(chiave, `${chiave}.jpg`, 1000), ...modifiche });

describe("coda delle foto", () => {
  it("ne carica una alla volta, nell'ordine, rispettando il turno dei tentativi", () => {
    const coda = [foto("a", { prossimoTentativo: 5_000 }), foto("b"), foto("c")];
    expect(prossimaDaCaricare(coda, 1_000)?.chiave).toBe("b");
    expect(prossimaDaCaricare(coda, 5_000)?.chiave).toBe("a");
    expect(prossimaDaCaricare([foto("a", { stato: "invio" }), foto("b")], 1_000)).toBeNull();
    expect(prossimaDaCaricare([foto("a", { stato: "errore" }), foto("b", { stato: "caricata" })], 1_000)).toBeNull();
  });

  it("sa quanto aspettare il prossimo tentativo", () => {
    expect(prossimaAttesa([foto("a", { prossimoTentativo: 8_000 }), foto("b", { prossimoTentativo: 4_000 })], 1_000)).toBe(3_000);
    expect(prossimaAttesa([foto("a", { prossimoTentativo: 500 })], 1_000)).toBe(0);
    expect(prossimaAttesa([foto("a", { stato: "errore" })], 1_000)).toBeNull();
    expect([0, 1, 2, 3, 4, 5, 9].map(attesaPerTentativo)).toEqual([0, 2_000, 5_000, 15_000, 30_000, 60_000, 60_000]);
  });

  it("dopo un errore di rete riprova più tardi; senza rete non conta il tentativo; poi si ferma", () => {
    const inviata = foto("a", { stato: "invio", avanzamento: 0.4 });
    const conRete = dopoErroreDiRete(inviata, 10_000, true);
    expect(conRete).toMatchObject({ stato: "in_attesa", tentativi: 1, prossimoTentativo: 12_000, avanzamento: 0, errore: "Connessione lenta: riprovo da sola." });
    expect(dopoErroreDiRete(inviata, 10_000, false)).toMatchObject({ stato: "in_attesa", tentativi: 0, errore: "Senza rete: parte appena torna." });
    expect(dopoErroreDiRete(foto("a", { tentativi: MASSIMO_TENTATIVI }), 10_000, true)).toMatchObject({ stato: "errore", errore: expect.any(String) });
  });

  it("riprova a mano e riparte subito quando torna la rete", () => {
    const ferma = [foto("a", { stato: "errore", errore: "Rifiutata", tentativi: 3 }), foto("b", { prossimoTentativo: 99_000, tentativi: 2 })];
    expect(rimettiInCoda(ferma, "a")[0]).toMatchObject({ stato: "in_attesa", errore: null, tentativi: 0, prossimoTentativo: 0 });
    expect(riprendiOra(ferma)[1]).toMatchObject({ prossimoTentativo: 0, tentativi: 2 });
    expect(riprendiOra(ferma)[0]).toBe(ferma[0]);
    expect(togli(ferma, "a").map((f) => f.chiave)).toEqual(["b"]);
  });

  it("conta, misura l'avanzamento e lo dice in due parole", () => {
    const coda = [foto("a", { stato: "caricata" }), foto("b", { stato: "invio", avanzamento: 0.5 }), foto("c"), foto("d", { stato: "errore" })];
    expect(conteggi(coda)).toEqual({ daCaricare: 2, inErrore: 1, caricate: 1, totale: 4 });
    expect(avanzamentoTotale(coda)).toBeCloseTo((1 + 0.49) / 3);
    expect(avanzamentoTotale([])).toBe(0);
    expect(riepilogoCoda(coda)).toBe("2 foto in caricamento, 1 non caricata");
    expect(riepilogoCoda([foto("a", { stato: "caricata" })])).toBe("");
    expect(testoStato(foto("b", { stato: "invio", avanzamento: 0.456 }))).toBe("Invio 46%");
    expect(testoStato(foto("c", { ripresa: true }))).toBe("Ripresa dal telefono: in coda");
    expect(testoStato(foto("c", { errore: "Senza rete: parte appena torna." }))).toBe("Senza rete: parte appena torna.");
    expect(testoStato(foto("d", { stato: "errore", errore: null }))).toBe("Non caricata");
  });
});
