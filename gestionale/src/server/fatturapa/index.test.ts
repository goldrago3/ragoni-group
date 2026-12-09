import { describe, expect, it } from "vitest";
import { OROLOGIO_DI_PROVA, SOCIETA_DI_PROVA, fatturaDiProva } from "./dati-di-prova";
import { FatturaNonValida, NATURE, generaFatturaPA, partitaIvaValida, validaFatturaPA } from "./index";

describe("modulo fatturapa", () => {
  it("espone generazione, validazione, controlli e tipi", async () => {
    const { xml, nomeFile } = generaFatturaPA(fatturaDiProva(), SOCIETA_DI_PROVA, { orologio: OROLOGIO_DI_PROVA });
    expect(nomeFile).toBe("IT12345678903_00001.xml");
    expect((await validaFatturaPA(xml)).valida).toBe(true);
    expect(partitaIvaValida(SOCIETA_DI_PROVA.partitaIva)).toBe(true);
    expect(Object.keys(NATURE)).toContain("N2.2");
    expect(new FatturaNonValida([{ campo: "numero", messaggio: "Manca il numero della fattura." }]).message).toBe(
      "La fattura non si può generare (1 errore):\n- Manca il numero della fattura.",
    );
  });
});
