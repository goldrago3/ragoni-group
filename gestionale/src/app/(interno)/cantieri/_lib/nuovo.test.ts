// Il modulo del cantiere nuovo parte già scelto quando si arriva da un'operazione, da un immobile
// o da un cliente di Ragoni Renovation («Apri un cantiere» nella sua scheda).
import { describe, expect, it } from "vitest";
import { inizialiNuovoCantiere } from "./nuovo";

const CLIENTE = "d5000000-0000-4000-8000-000000000021";
const ALTRO = "d5000000-0000-4000-8000-000000000099";
const OPERAZIONE = "d3000000-0000-4000-8000-000000000001";
const BENE = "d2000000-0000-4000-8000-000000000003";
const CLIENTI = [{ id: CLIENTE }];

describe("il cantiere nuovo, da dove si arriva", () => {
  it("dalla scheda di un cliente: committente il cliente, già scelto", () => {
    expect(inizialiNuovoCantiere({ cliente: CLIENTE }, CLIENTI)).toEqual({
      committente: "cliente", operazioneId: "", clienteId: CLIENTE, beneId: "", stato: "preparazione",
    });
  });

  it("un cliente che non è tra le scelte (archiviato, cancellato, inventato) o un id scritto male: niente scelto", () => {
    expect(inizialiNuovoCantiere({ cliente: ALTRO }, CLIENTI).clienteId).toBe("");
    expect(inizialiNuovoCantiere({ cliente: "non-un-id" }, CLIENTI).clienteId).toBe("");
  });

  it("da un'operazione: committente l'operazione, e il cliente non conta", () => {
    expect(inizialiNuovoCantiere({ operazione: OPERAZIONE, cliente: CLIENTE }, CLIENTI)).toMatchObject({
      committente: "operazione", operazioneId: OPERAZIONE, clienteId: "",
    });
  });

  it("da un immobile: l'immobile scelto, il cliente come prima", () => {
    expect(inizialiNuovoCantiere({ bene: BENE, cliente: CLIENTE }, CLIENTI)).toMatchObject({ beneId: BENE, clienteId: CLIENTE, committente: "cliente" });
    expect(inizialiNuovoCantiere({}, CLIENTI)).toMatchObject({ committente: "cliente", clienteId: "", beneId: "", operazioneId: "" });
  });
});
