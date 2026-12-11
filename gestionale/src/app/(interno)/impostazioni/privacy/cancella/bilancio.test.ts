// Che cosa la pagina di cancellazione dice all'amministratore: le stesse regole della funzione
// del database (cancella_dati_contatto, 0041), con i numeri della persona.
import { describe, expect, it } from "vitest";
import type { PersonaPrivacy } from "@/server/moduli/privacy";
import { bilancio } from "./bilancio";

function persona(p: Partial<PersonaPrivacy> = {}): PersonaPrivacy {
  return {
    id: "00000000-0000-4000-8000-0000000000aa",
    nome: "Persona Finta Esempio",
    tipo: "persona",
    categorie: ["cliente"],
    azienda: null,
    email: "finta@esempio.test",
    telefono: null,
    archiviato: false,
    anonimizzatoIl: null,
    accessi: [],
    posizioni: 0,
    posizioniAperte: 0,
    fatture: 0,
    fattureDaConservare: 0,
    ultimaFattura: null,
    movimenti: 0,
    documenti: 0,
    collegamenti: 0,
    storico: 0,
    clienteRenovation: false,
    riservati: false,
    anniFatture: 10,
    obblighi: [],
    ...p,
  };
}

describe("che cosa si cancella e che cosa resta", () => {
  it("con le fatture: via la loro nota interna, nascosta nel registro; le fatture restano", () => {
    const parziale = bilancio(persona({ fatture: 2, fattureDaConservare: 1, obblighi: ["C'è una fattura degli ultimi 10 anni."] }));
    expect(parziale.siCancella).toContain("La nota interna delle sue fatture (solleciti, accordi): le fatture restano.");
    expect(parziale.resta.join(" ")).toContain("il testo delle note interne delle sue fatture");
    const completa = bilancio(persona({ fatture: 1 }));
    expect(completa.siCancella).toContain("La nota interna delle sue fatture (solleciti, accordi): le fatture restano.");
  });

  it("senza fatture la nota delle fatture non si nomina", () => {
    const { siCancella, resta } = bilancio(persona());
    expect(siCancella.join(" ")).not.toContain("fatture");
    expect(resta.join(" ")).not.toContain("note interne delle sue fatture");
  });

  it("i documenti restano con i file, e dice dove toglierli (l'archivio, non più «a mano»)", () => {
    const { resta } = bilancio(persona({ documenti: 3 }));
    const voce = resta.find((r) => r.startsWith("3 documenti collegati"));
    expect(voce).toBe(
      "3 documenti collegati, con i file: la cancellazione dei dati non li tocca. Quelli che non servono per legge si tolgono dall'archivio («Scegli i documenti da togliere», qui sotto).",
    );
    expect(bilancio(persona({ documenti: 1 })).resta.join(" ")).toContain("Un documento collegato, con i file");
    expect(bilancio(persona()).resta.join(" ")).not.toContain("documenti collegati");
  });

  it("avvisi, email degli avvisi e note AI si cancellano sempre; nel registro il testo delle note AI è nascosto", () => {
    for (const p of [persona(), persona({ obblighi: ["C'è un investimento in corso."] })]) {
      const { siCancella, resta } = bilancio(p);
      expect(siCancella).toContain("Gli avvisi della sua area riservata, la scelta degli avvisi via email e le note AI scritte su di lei, se ci sono.");
      const [nascosti, leggibili] = resta.slice(-2);
      expect(nascosti).toContain("il testo delle note AI scritte su di lei");
      expect(leggibili).not.toContain("note AI");
    }
  });
});
