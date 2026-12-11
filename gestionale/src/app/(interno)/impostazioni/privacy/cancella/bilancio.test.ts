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
    incarichiAperti: 0,
    cantieriAperti: 0,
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

  it("completa: il vecchio nome non trova più le fatture; via le note per il cliente di offerte e incarichi Renovation (0041)", () => {
    const { siCancella, resta } = bilancio(persona({ clienteRenovation: true, fatture: 1 }));
    expect(siCancella).toContain(
      "Nome (la scheda diventa «Persona cancellata …» e il vecchio nome non trova più nemmeno le sue fatture), recapiti, azienda e ruolo, indirizzo, nazionalità e note.",
    );
    expect(siCancella).toContain("Le note per il cliente delle sue offerte e dei suoi incarichi Renovation.");
    expect(resta).toContain(
      "Le righe che servono ai conti (movimenti, fatture più vecchie di 10 anni, posizioni chiuse, offerte e incarichi Renovation), legate alla scheda senza più i dati della persona; la scheda si archivia.",
    );
    // Nel registro quelle note sono nascoste, e non stanno tra i campi che restano leggibili.
    const [nascosti, leggibili] = resta.slice(-2);
    expect(nascosti).toContain("le note per il cliente delle sue offerte e dei suoi incarichi");
    expect(leggibili).not.toContain("note");
    // Chi non è cliente Renovation non ne sente parlare.
    expect([...bilancio(persona()).siCancella, ...bilancio(persona()).resta].join(" ")).not.toContain("offerte");
  });

  it("parziale (per esempio un incarico ancora in corso): offerte e incarichi restano con le note per il cliente", () => {
    const { siCancella, resta } = bilancio(
      persona({ clienteRenovation: true, incarichiAperti: 1, obblighi: ["C'è un incarico Renovation in corso o con tranche ancora da incassare: il contratto non è chiuso."] }),
    );
    expect(siCancella.join(" ")).not.toContain("note per il cliente");
    expect(resta).toContain("Fatture, posizioni, movimenti e documenti collegati; offerte e incarichi Renovation, con le note per il cliente.");
    expect(bilancio(persona({ obblighi: ["C'è una fattura degli ultimi 10 anni."] })).resta).toContain("Fatture, posizioni, movimenti e documenti collegati.");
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
