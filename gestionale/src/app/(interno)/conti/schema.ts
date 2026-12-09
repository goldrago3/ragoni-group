// Gli schemi Zod delle azioni del modulo conti: il controllo vero dei dati, sul server.
// I campi del modulo hanno i nomi del percorso dei dati («voci.opere.peggiore», «unitaFinali.2.prezzo»):
// daPiatto li ricompone in oggetti ed elenchi, e l'errore di ogni campo torna col suo nome.
import { z } from "zod";
import { CANALI, REGIMI_ACQUISTO, VOCI_ALTRI_COSTI, VOCI_SOVRASCRIVIBILI } from "@/conti";
import { campo } from "@/lib/moduli";
import { MASSIMO_RIGHE, MODI_DENARO, MODI_IMPORTO, TIPI_ROI, VOCI_SEMPLICI, type DatiModulo } from "./modulo";

// ── Dai nomi con i punti agli oggetti ───────────────────────────────────────────────────────────

const SEGMENTI_VIETATI = new Set(["__proto__", "prototype", "constructor"]);
const INDICE = /^\d{1,2}$/;

function eOggetto(valore: unknown): valore is Record<string, unknown> {
  return typeof valore === "object" && valore !== null && !Array.isArray(valore);
}

/** Un oggetto con sole chiavi numeriche diventa un elenco (i buchi diventano righe vuote). */
function comeElenchi(valore: unknown): unknown {
  if (!eOggetto(valore)) return valore;
  const chiavi = Object.keys(valore);
  if (chiavi.length > 0 && chiavi.every((chiave) => INDICE.test(chiave))) {
    const lunghezza = Math.max(...chiavi.map(Number)) + 1;
    return Array.from({ length: lunghezza }, (_, indice) => comeElenchi(valore[String(indice)] ?? {}));
  }
  return Object.fromEntries(Object.entries(valore).map(([chiave, figlio]) => [chiave, comeElenchi(figlio)]));
}

/**
 * I campi piatti del modulo ({ "voci.opere.tutti": "1.000" }) diventano oggetti annidati
 * ({ voci: { opere: { tutti: "1.000" } } }); gli indici numerici diventano elenchi. Nomi strani
 * (troppo profondi, vuoti, __proto__) si scartano: il modulo arriva dal browser.
 */
export function daPiatto(campi: Record<string, unknown>): Record<string, unknown> {
  const radice: Record<string, unknown> = {};
  for (const [nome, valore] of Object.entries(campi)) {
    const parti = nome.split(".");
    if (parti.length > 4 || parti.some((parte) => parte === "" || SEGMENTI_VIETATI.has(parte))) continue;
    let nodo = radice;
    parti.forEach((parte, indice) => {
      if (indice === parti.length - 1) {
        // Un campo e un gruppo con lo stesso nome: vince il gruppo.
        if (!eOggetto(nodo[parte])) nodo[parte] = valore;
        return;
      }
      if (!eOggetto(nodo[parte])) nodo[parte] = {};
      nodo = nodo[parte] as Record<string, unknown>;
    });
  }
  return comeElenchi(radice) as Record<string, unknown>;
}

// ── Pezzi ───────────────────────────────────────────────────────────────────────────────────────

const comeOggetto = (valore: unknown) => (eOggetto(valore) ? valore : {});

/**
 * I controlli tra più campi girano anche quando un altro campo è sbagliato: così il riepilogo dice
 * tutti gli errori in una volta, non uno per ogni invio. Per questo leggono i dati con prudenza (un
 * campo sbagliato può valere ancora il testo scritto).
 */
const sempre = (passaggio: { value: unknown }) => eOggetto(passaggio.value);
const comeElenco = (valore: unknown) => (Array.isArray(valore) ? valore : []);

const importo = () => campo.importo();
const mq = () => campo.numero({ minimo: 0, massimo: 1_000_000 }, 2);
const durata = () => campo.numero({ minimo: 1, massimo: 240 }, 2);
/** Punti percentuali («3,5») o importi, secondo la scelta accanto: lo decide inputDaDati. */
const importoOPunti = () => campo.numero({ minimo: 0, massimo: 1_000_000_000 }, 4);

/** Una scelta che, se manca, vale il predefinito (un campo non mostrato non è un errore). */
function sceltaOppure<const T extends readonly [string, ...string[]]>(valori: T, predefinito: T[number]) {
  return z.preprocess(
    (valore) => (valore === undefined || valore === "" ? predefinito : valore),
    z.enum(valori, { error: "Scegli uno dei valori dell'elenco." }),
  );
}

const voce = z.preprocess(
  comeOggetto,
  z.object({ diverse: campo.casella(), tutti: importo(), peggiore: importo(), target: importo(), migliore: importo() }),
);

function gruppoVoci<const K extends readonly string[]>(chiavi: K) {
  const forma = Object.fromEntries(chiavi.map((chiave) => [chiave, voce])) as { [P in K[number]]: typeof voce };
  return z.preprocess(comeOggetto, z.object(forma));
}

const troppe = `Al massimo ${MASSIMO_RIGHE} righe.`;

const cessione = z.preprocess(
  comeOggetto,
  z
    .object({
      attiva: campo.casella(),
      prezzoPreliminare: importo(),
      caparra: importo(),
      notaioRegistrazione: importo(),
      utileMinimo: importo(),
      agenziaTipo: sceltaOppure(MODI_IMPORTO, "importo"),
      agenziaValore: importoOPunti(),
      lavori: importo(),
      valoreCessione: importo(),
      provvigioneTipo: sceltaOppure(MODI_IMPORTO, "importo"),
      provvigioneValore: importoOPunti(),
      denaroTipo: sceltaOppure(MODI_DENARO, "nessuno"),
      denaroTasso: campo.numero({ minimo: 0, massimo: 100 }, 4),
      denaroMesi: campo.numero({ minimo: 0, massimo: 240 }, 2),
      denaroEsposizione: importo(),
      denaroImporto: importo(),
    })
    .superRefine(
      (dati, contesto) => {
        const percentuale = "Una percentuale va da 0 a 100.";
        if (dati.agenziaTipo === "percentuale" && (dati.agenziaValore ?? 0) > 100) {
          contesto.addIssue({ code: "custom", path: ["agenziaValore"], message: percentuale });
        }
        if (dati.provvigioneTipo === "percentuale" && (dati.provvigioneValore ?? 0) > 100) {
          contesto.addIssue({ code: "custom", path: ["provvigioneValore"], message: percentuale });
        }
      },
      { when: sempre },
    ),
);

const calcolo = z.object({
  beneId: campo.id({ obbligatorio: "Manca l'immobile: riparti dalla sua scheda." }),
  tipo: campo.scelta(TIPI_ROI, { obbligatorio: "Scegli preventivo o definitivo." }),
  titolo: campo.testo({ massimo: 120 }),
  immobile: campo.testo({ massimo: 320 }),
  link: campo.link(),
  regime: campo.scelta(REGIMI_ACQUISTO, { obbligatorio: "Scegli il regime d'acquisto." }),
  canale: campo.scelta(CANALI, { obbligatorio: "Scegli il canale." }),
  vendutoDaPrivatoSenzaAgenzia: campo.casella(),
  renditaCatastale: importo(),
  superfici: z.preprocess(
    comeOggetto,
    z.object({ commerciali: mq(), netti: mq(), balconi: mq(), lordi: mq(), giardino: mq() }),
  ),
  unitaIniziali: z.preprocess(
    comeElenco,
    z.array(z.preprocess(comeOggetto, z.object({ nome: campo.testo({ massimo: 80 }), mq: mq() }))).max(MASSIMO_RIGHE, troppe),
  ),
  unitaFinali: z.preprocess(
    comeElenco,
    z
      .array(z.preprocess(comeOggetto, z.object({ nome: campo.testo({ massimo: 80 }), mq: mq(), prezzo: importo() })))
      .max(MASSIMO_RIGHE, troppe),
  ),
  prezzoAcquisto: importo(),
  durataMesi: z.preprocess(comeOggetto, z.object({ peggiore: durata(), target: durata(), migliore: durata() })),
  voci: gruppoVoci(VOCI_SEMPLICI),
  altriCosti: gruppoVoci(VOCI_ALTRI_COSTI),
  sovrascritture: gruppoVoci(VOCI_SOVRASCRIVIBILI),
  cessione,
});

/** Lo schema del modulo del Calcolo ROI: dai campi piatti del FormData ai dati letti. */
export const schemaCalcolo: z.ZodType<DatiModulo, unknown> = z.preprocess(
  (valore) => daPiatto(comeOggetto(valore)),
  calcolo,
);

/** Le azioni su un calcolo già salvato (definitivo, eliminazione): solo il suo identificativo. */
export const schemaIdCalcolo = z.object({ id: campo.id({ obbligatorio: "Calcolo non valido." }) });

/**
 * «Salva sull'immobile» del max veloce: l'immobile e i dati dell'annuncio, che il server ricalcola.
 * L'uscita del peggiore viene dalla zona dei parametri oppure, con «aMano», dal valore scritto: dei
 * due vale solo quello scelto, così un valore rimasto nell'altro campo non cambia il conto.
 */
export const schemaMaxVeloce = z
  .object({
    bene: campo.id({ obbligatorio: "Scegli l'immobile su cui salvare." }),
    mq: campo.numero({ obbligatorio: "Scrivi i mq commerciali dell'annuncio.", minimo: 1, massimo: 1_000_000 }, 2),
    aMano: campo.casella(),
    zona: campo.testo({ massimo: 60 }),
    uscita: campo.importo({ minimo: 1 }),
    pratiche: importo(),
    senza: campo.casella(),
  })
  .superRefine(
    (dati, contesto) => {
      if (dati.aMano === true && dati.uscita === undefined) {
        contesto.addIssue({ code: "custom", path: ["uscita"], message: "Scrivi l'uscita €/mq del peggiore, oppure togli la spunta e scegli la zona." });
      }
      if (dati.aMano !== true && dati.zona === undefined) {
        contesto.addIssue({ code: "custom", path: ["zona"], message: "Scegli la zona, oppure spunta «Scrivo io l'uscita €/mq»." });
      }
    },
    { when: sempre },
  );
