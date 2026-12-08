// Prove di accettazione: ogni file prove/*.json è un caso { descrizione, parametri, input, attesi }.
// I file *.locale.json hanno i numeri veri: restano sul computer di chi lo usa (.gitignore) e qui girano
// solo se ci sono. Se un caso vero non torna, il motore è sbagliato: si corregge il motore, mai gli attesi.
//
// Le prove (non il motore) possono usare Node per leggere la cartella.
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  calcolaRoi,
  SCENARI,
  type Esito,
  type InputCalcoloRoi,
  type ParametriCalcoloRoi,
  type PerScenario,
  type RisultatoScenario,
} from "./index";

type ValoriPerScenario = Partial<PerScenario<number>>;

/** Gli attesi. Le percentuali sono in punti, come nel foglio: 12.5 vuol dire 12,5%. */
interface AttesiCalcoloRoi {
  vendita?: ValoriPerScenario;
  imposte?: number;
  provvigioneAcquisto?: number;
  oneriFinanziari?: ValoriPerScenario;
  provvigioneVendita?: ValoriPerScenario;
  speseTotali?: ValoriPerScenario;
  utile?: ValoriPerScenario;
  roiPercentuale?: ValoriPerScenario;
  cashOut?: ValoriPerScenario;
  roeAnnuoPercentuale?: ValoriPerScenario;
  utileNetto?: ValoriPerScenario;
  roeNettoAnnuoPercentuale?: ValoriPerScenario;
  offertaMax?: number | null;
  prezzoLimite?: number | null;
  esito?: Esito;
  /** I codici dei controlli attesi, in qualsiasi ordine. */
  codiciControlli?: string[];
}

interface CasoAccettazione {
  descrizione: string;
  tipo?: "calcolo_roi";
  /** Predefinite: 1 € e 0,005 punti percentuali (la metà dell'ultima cifra del foglio). */
  tolleranze?: { euro?: number; puntiPercentuali?: number };
  parametri: ParametriCalcoloRoi;
  input: InputCalcoloRoi;
  attesi: AttesiCalcoloRoi;
}

const CARTELLA = path.join(import.meta.dirname, "prove");
const FILE = readdirSync(CARTELLA)
  .filter((nome) => nome.endsWith(".json"))
  .sort();

// Un margine minimo sopra la tolleranza, perché il confronto non dipenda dall'ultima cifra del binario.
const MARGINE = 1e-9;

function controllaValore(etichetta: string, calcolato: number | null | undefined, atteso: number, tolleranza: number): void {
  expect(calcolato, `${etichetta}: il motore non dà un valore (atteso ${atteso})`).not.toBeNull();
  expect(calcolato, `${etichetta}: il motore non dà un valore (atteso ${atteso})`).not.toBeUndefined();
  const scarto = Math.abs((calcolato ?? Number.NaN) - atteso);
  expect(scarto, `${etichetta}: calcolato ${calcolato}, atteso ${atteso} (tolleranza ${tolleranza})`).toBeLessThanOrEqual(
    tolleranza + MARGINE,
  );
}

function controllaPerScenario(
  etichetta: string,
  attesi: ValoriPerScenario | undefined,
  scenari: PerScenario<RisultatoScenario>,
  leggi: (scenario: RisultatoScenario) => number | null,
  tolleranza: number,
): void {
  if (attesi === undefined) return;
  for (const scenario of SCENARI) {
    const atteso = attesi[scenario];
    if (atteso === undefined) continue;
    controllaValore(`${etichetta} (${scenario})`, leggi(scenari[scenario]), atteso, tolleranza);
  }
}

const inPunti = (valore: number | null): number | null => (valore === null ? null : valore * 100);

describe("prove di accettazione del Calcolo ROI", () => {
  it("c'è almeno il caso di esempio, che sta nel repository", () => {
    expect(FILE).toContain("accettazione.esempio.json");
  });

  for (const nome of FILE) {
    const caso = JSON.parse(readFileSync(path.join(CARTELLA, nome), "utf8")) as CasoAccettazione;

    describe(nome, () => {
      it("ha la forma { descrizione, parametri, input, attesi }", () => {
        expect(typeof caso.descrizione).toBe("string");
        expect(caso.tipo ?? "calcolo_roi").toBe("calcolo_roi");
        expect(caso.parametri).toBeTypeOf("object");
        expect(caso.input).toBeTypeOf("object");
        expect(caso.attesi).toBeTypeOf("object");
      });

      it("il motore riproduce gli attesi", () => {
        const euro = caso.tolleranze?.euro ?? 1;
        const punti = caso.tolleranze?.puntiPercentuali ?? 0.005;
        const { attesi } = caso;
        const risultato = calcolaRoi(caso.input, caso.parametri);
        const { scenari } = risultato;

        controllaPerScenario("vendita", attesi.vendita, scenari, (s) => s.vendita, euro);
        if (attesi.imposte !== undefined) {
          for (const scenario of SCENARI) {
            controllaValore(`imposte (${scenario})`, scenari[scenario].voci.imposte, attesi.imposte, euro);
          }
        }
        if (attesi.provvigioneAcquisto !== undefined) {
          for (const scenario of SCENARI) {
            controllaValore(
              `provvigione d'acquisto (${scenario})`,
              scenari[scenario].voci.provvigioneAcquisto,
              attesi.provvigioneAcquisto,
              euro,
            );
          }
        }
        controllaPerScenario("oneri finanziari", attesi.oneriFinanziari, scenari, (s) => s.voci.oneriFinanziari, euro);
        controllaPerScenario("provvigione di vendita", attesi.provvigioneVendita, scenari, (s) => s.voci.provvigioneVendita, euro);
        controllaPerScenario("spese totali", attesi.speseTotali, scenari, (s) => s.speseTotali, euro);
        controllaPerScenario("utile", attesi.utile, scenari, (s) => s.utile, euro);
        controllaPerScenario("ROI %", attesi.roiPercentuale, scenari, (s) => inPunti(s.roi), punti);
        controllaPerScenario("cash out", attesi.cashOut, scenari, (s) => s.cashOut, euro);
        controllaPerScenario("ROE annuo %", attesi.roeAnnuoPercentuale, scenari, (s) => inPunti(s.roeAnnuo), punti);
        controllaPerScenario("utile netto", attesi.utileNetto, scenari, (s) => s.utileNetto, euro);
        controllaPerScenario("ROE netto annuo %", attesi.roeNettoAnnuoPercentuale, scenari, (s) => inPunti(s.roeNettoAnnuo), punti);

        if (attesi.offertaMax !== undefined) {
          if (attesi.offertaMax === null) expect(risultato.offertaMax, "offerta max").toBeNull();
          else controllaValore("offerta max", risultato.offertaMax, attesi.offertaMax, euro);
        }
        if (attesi.prezzoLimite !== undefined) {
          if (attesi.prezzoLimite === null) expect(risultato.prezzoLimite, "prezzo limite").toBeNull();
          else controllaValore("prezzo limite", risultato.prezzoLimite, attesi.prezzoLimite, euro);
        }
        if (attesi.esito !== undefined) expect(risultato.esito, "esito").toBe(attesi.esito);
        if (attesi.codiciControlli !== undefined) {
          const codici = risultato.controlli.map((controllo) => controllo.codice).sort();
          expect(codici, "codici dei controlli").toEqual([...attesi.codiciControlli].sort());
        }
      });
    });
  }
});
