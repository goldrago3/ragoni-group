// La forma di ogni gruppo di parametri: quali valori contiene e come si scrivono nel modulo
// (percentuali come percentuali, importi in euro, soglie per zona come righe). Serve alla
// pagina che li mostra, al modulo della versione nuova e all'azione che la controlla.
//
// Un gruppo che il gestionale non conosce (o una chiave nuova dentro un gruppo noto) prende una
// forma ricavata dai valori in vigore: nessun valore si perde passando da una versione all'altra.
// Solo dati serializzabili: la forma passa dal server al modulo nel browser.
import { NOMI_REGIMI, REGIMI_ACQUISTO } from "@/conti";

interface Base {
  /** La chiave nel JSON del gruppo. */
  chiave: string;
  etichetta: string;
  aiuto?: string;
}

/** Percentuale: si scrive «3,5» e si salva come frazione (0,035). minimo e massimo in punti percentuali. */
export interface CampoPercentuale extends Base {
  tipo: "percentuale";
  minimo?: number;
  massimo?: number;
}

/** Importo in euro, mai negativo. `vuoto` = il campo si può lasciare vuoto (null) e vuol dire questo. */
export interface CampoImporto extends Base {
  tipo: "importo";
  vuoto?: string;
  /** Salvato come testo con due decimali («10000.00»), come lo vuole la fattura elettronica. */
  comeTesto?: boolean;
}

export interface CampoNumero extends Base {
  tipo: "numero";
  unita?: string;
  /** Decimali da tenere (di norma 6). */
  decimali?: number;
  minimo?: number;
  massimo?: number;
  /** Deve essere maggiore di zero (coefficienti). */
  positivo?: boolean;
  vuoto?: string;
}

export interface CampoIntero extends Base {
  tipo: "intero";
  unita?: string;
  minimo?: number;
  massimo?: number;
}

export interface CampoTesto extends Base {
  tipo: "testo";
  massimo?: number;
  facoltativo?: boolean;
  /** Espressione regolare (senza barre) e messaggio se il testo non la rispetta. */
  formato?: { regola: string; messaggio: string };
  /** Si salva in maiuscolo (sigle, codici). */
  maiuscolo?: boolean;
}

export interface CampoSiNo extends Base {
  tipo: "si_no";
}

export interface CampoScelta extends Base {
  tipo: "scelta";
  opzioni: readonly { valore: string; etichetta: string }[];
}

/** Un oggetto dentro il gruppo, con i suoi campi. */
export interface CampoGruppo extends Base {
  tipo: "gruppo";
  campi: readonly CampoForma[];
}

/** { tipo: "percentuale" | "importo", valore }: una percentuale o un importo fisso. */
export interface CampoImportoOPercentuale extends Base {
  tipo: "importo_o_percentuale";
}

/** Un elenco di righe con le stesse colonne (scaglioni, imposte fisse). */
export interface CampoRighe extends Base {
  tipo: "righe";
  colonne: readonly CampoSemplice[];
  /** Quante righe servono almeno. */
  minimo?: number;
  /** Il nome di una riga: «Scaglione», «Imposta». */
  nomeRiga: string;
}

/** Un elenco di numeri (le tranche della fee). */
export interface CampoElenco extends Base {
  tipo: "elenco";
  elemento: CampoNumerico;
  minimo?: number;
  nomeRiga: string;
}

/** Nome → numero, scritto come righe (le uscite per zona). */
export interface CampoMappa extends Base {
  tipo: "mappa";
  etichettaChiave: string;
  valore: CampoNumerico;
  minimo?: number;
  nomeRiga: string;
}

/** Un valore che il modulo non sa scrivere: resta com'è nella versione nuova. */
export interface CampoFisso extends Base {
  tipo: "fisso";
}

export type CampoNumerico = CampoPercentuale | CampoImporto | CampoNumero | CampoIntero;
export type CampoSemplice = CampoNumerico | CampoTesto | CampoSiNo | CampoScelta;
export type CampoForma = CampoSemplice | CampoGruppo | CampoImportoOPercentuale | CampoRighe | CampoElenco | CampoMappa | CampoFisso;

/** Quale controllo del motore dei conti vale per il gruppo. */
export type ControlloGruppo = "calcolo" | "vendite" | "imposte" | "max_veloce" | "renovation" | "aste";

export interface FormaGruppo {
  chiave: string;
  nome: string;
  descrizione: string;
  campi: readonly CampoForma[];
  /** Contiene aliquote o imposte: si mostra «stima, da validare col commercialista». */
  fiscale?: boolean;
  controllo?: ControlloGruppo;
  /** La forma è ricavata dai valori in vigore (gruppo che il gestionale non conosce). */
  dedotta?: boolean;
}

// ── Aiuti per scrivere le forme ──────────────────────────────────────────────────────────────

const pct = (chiave: string, etichetta: string, aiuto?: string, limiti: { minimo?: number; massimo?: number } = {}): CampoPercentuale => ({
  tipo: "percentuale",
  chiave,
  etichetta,
  ...(aiuto ? { aiuto } : {}),
  ...limiti,
});

/** Un rendimento (ROI, ROE): può essere negativo o superare il 100%. */
const rendimento = (chiave: string, etichetta: string, aiuto?: string) => pct(chiave, etichetta, aiuto, { minimo: -99, massimo: 1000 });

const euro = (chiave: string, etichetta: string, aiuto?: string, altro: Partial<Omit<CampoImporto, "tipo" | "chiave" | "etichetta">> = {}): CampoImporto => ({
  tipo: "importo",
  chiave,
  etichetta,
  ...(aiuto ? { aiuto } : {}),
  ...altro,
});

const euroMq = (chiave: string, etichetta: string, aiuto?: string): CampoNumero => ({
  tipo: "numero",
  chiave,
  etichetta,
  unita: "€/m²",
  decimali: 2,
  minimo: 0,
  ...(aiuto ? { aiuto } : {}),
});

const testo = (chiave: string, etichetta: string, altro: Partial<Omit<CampoTesto, "tipo" | "chiave" | "etichetta">> = {}): CampoTesto => ({
  tipo: "testo",
  chiave,
  etichetta,
  massimo: 200,
  ...altro,
});

const SIGLA_PROVINCIA = { regola: "^[A-Z]{2}$", messaggio: "Scrivi la sigla di due lettere, per esempio CA." };

/** I dati di una delle due società, per le fatture elettroniche. */
function datiSocieta(chiave: string, etichetta: string): CampoGruppo {
  return {
    tipo: "gruppo",
    chiave,
    etichetta,
    campi: [
      testo("denominazione", "Denominazione", { massimo: 80 }),
      testo("partitaIva", "Partita IVA", { formato: { regola: "^[0-9]{11}$", messaggio: "La partita IVA italiana ha 11 cifre." } }),
      testo("regimeFiscale", "Regime fiscale", {
        maiuscolo: true,
        aiuto: "Il codice della fattura elettronica: RF01 è il regime ordinario.",
        formato: { regola: "^RF[0-9]{2}$", messaggio: "Scrivi il codice del regime, per esempio RF01." },
      }),
      {
        tipo: "gruppo",
        chiave: "sede",
        etichetta: "Sede",
        campi: [
          testo("indirizzo", "Indirizzo", { massimo: 60 }),
          testo("numeroCivico", "Numero civico", { massimo: 8, facoltativo: true }),
          testo("cap", "CAP", { formato: { regola: "^[0-9]{5}$", messaggio: "Il CAP ha 5 cifre." } }),
          testo("comune", "Comune", { massimo: 60 }),
          testo("provincia", "Provincia", { maiuscolo: true, formato: SIGLA_PROVINCIA }),
          testo("nazione", "Nazione", { maiuscolo: true, formato: { regola: "^[A-Z]{2}$", messaggio: "Scrivi il codice di due lettere, per esempio IT." } }),
        ],
      },
      {
        tipo: "gruppo",
        chiave: "rea",
        etichetta: "Iscrizione al REA",
        campi: [
          testo("ufficio", "Ufficio", { maiuscolo: true, aiuto: "La provincia della Camera di commercio.", formato: SIGLA_PROVINCIA }),
          testo("numero", "Numero REA", { massimo: 20 }),
          euro("capitaleSociale", "Capitale sociale", undefined, { comeTesto: true }),
          { tipo: "si_no", chiave: "socioUnico", etichetta: "Socio unico" },
          { tipo: "si_no", chiave: "inLiquidazione", etichetta: "In liquidazione" },
        ],
      },
      {
        tipo: "gruppo",
        chiave: "contatti",
        etichetta: "Contatti",
        campi: [
          testo("email", "Email dell'amministrazione", {
            massimo: 254,
            formato: { regola: "^[^\\s@]+@[^\\s@]+\\.[^\\s@]+$", messaggio: "Scrivi un'email valida." },
          }),
        ],
      },
      {
        tipo: "gruppo",
        chiave: "pagamento",
        etichetta: "Pagamento",
        campi: [
          testo("iban", "IBAN", {
            maiuscolo: true,
            massimo: 34,
            formato: { regola: "^[A-Z]{2}[0-9]{2}[A-Z0-9]{11,30}$", messaggio: "Scrivi l'IBAN senza spazi, per esempio IT60X0542811101000000123456." },
          }),
          testo("istitutoFinanziario", "Banca", { massimo: 80 }),
        ],
      },
      testo("prefissoNumero", "Prefisso dei numeri di fattura", {
        maiuscolo: true,
        aiuto: "Distingue le fatture delle due società: per esempio G e R.",
        formato: { regola: "^[A-Z]{1,3}$", messaggio: "Da una a tre lettere, per esempio G." },
      }),
    ],
  };
}

function regime(regime: (typeof REGIMI_ACQUISTO)[number]): CampoGruppo {
  return {
    tipo: "gruppo",
    chiave: regime,
    etichetta: NOMI_REGIMI[regime],
    campi: [
      testo("descrizione", "Descrizione", { massimo: 300, aiuto: "Come si calcola, in una riga: la legge chi legge il calcolo." }),
      {
        tipo: "scelta",
        chiave: "base",
        etichetta: "Base dell'imposta proporzionale",
        opzioni: [
          { valore: "valore_catastale", etichetta: "Valore catastale (prezzo-valore)" },
          { valore: "prezzo", etichetta: "Prezzo" },
        ],
      },
      pct("aliquota", "Aliquota"),
      {
        tipo: "numero",
        chiave: "coefficienteCatastale",
        etichetta: "Coefficiente catastale",
        aiuto: "Moltiplica la rendita (per esempio 126). Vuoto se la base è il prezzo.",
        decimali: 2,
        positivo: true,
        vuoto: "non serve",
      },
      euro("minimo", "Minimo della parte proporzionale"),
      {
        tipo: "righe",
        chiave: "fisse",
        etichetta: "Imposte fisse",
        aiuto: "Ipotecaria, catastale e simili. Per togliere una riga, svuotala.",
        nomeRiga: "Imposta",
        colonne: [testo("nome", "Nome", { massimo: 80 }), euro("importo", "Importo")],
      },
      pct("iva", "IVA sul prezzo", "0 se l'acquisto non è soggetto a IVA."),
    ],
  };
}

// ── Le forme dei gruppi noti ─────────────────────────────────────────────────────────────────

const FORME: Readonly<Record<string, FormaGruppo>> = {
  calcolo: {
    chiave: "calcolo",
    nome: "calcolo",
    descrizione: "Provvigioni, costo del denaro, acconto delle opere, soglie e obiettivi del Calcolo ROI.",
    controllo: "calcolo",
    fiscale: true,
    campi: [
      pct("provvigioneAcquisto", "Provvigione d'acquisto", "IVA inclusa, sul prezzo. Alle aste vale 0."),
      pct("provvigioneVendita", "Provvigione di vendita", "IVA inclusa, sul ricavo di ogni scenario."),
      pct("tassoDenaroAnnuo", "Costo annuo del denaro", "Con 0 gli oneri finanziari valgono 0."),
      { tipo: "importo_o_percentuale", chiave: "accontoOpere", etichetta: "Acconto delle opere", aiuto: "Quanto dei lavori si paga prima di vendere: una percentuale dei lavori o un importo fisso." },
      rendimento("roiOffertaMax", "ROI per l'offerta massima", "Il ROI del target a cui si calcola l'offerta massima."),
      rendimento("roiPrezzoLimite", "ROI per il prezzo limite", "Il ROI del target a cui si calcola il prezzo limite: più basso di quello dell'offerta massima."),
      pct("impostaUtile", "Imposta sull'utile", "Per l'utile netto e il ROE netto."),
      euroMq("sogliaLavoriEuroMq", "Soglia dei lavori", "Sotto questo costo al m² il computo va verificato."),
      rendimento("obiettivoRoi", "Obiettivo di ROI"),
      rendimento("obiettivoRoeAnnuo", "Obiettivo di ROE annuo"),
    ],
  },
  vendite: {
    chiave: "vendite",
    nome: "prezzi di vendita",
    descrizione: "Come dal prezzo target di un'unità si ricava il best. I due valori del peggiore restano dai conti a tre scenari: il Calcolo ROI non li usa più.",
    controllo: "vendite",
    campi: [
      { tipo: "numero", chiave: "coefficientePeggiore", etichetta: "Coefficiente del peggiore", aiuto: "Prezzo target × coefficiente, per esempio 0,93.", decimali: 4, positivo: true },
      euro("arrotondamentoPeggiore", "Arrotondamento del peggiore", "Al multiplo di questo importo, per difetto."),
      { tipo: "numero", chiave: "coefficienteListino", etichetta: "Coefficiente del best", aiuto: "Prezzo target × coefficiente, per esempio 1,03: vale dove il best non è scritto a mano.", decimali: 4, positivo: true },
      euro("arrotondamentoListino", "Arrotondamento del best", "Al multiplo di questo importo, per eccesso."),
    ],
  },
  imposte: {
    chiave: "imposte",
    nome: "imposte",
    descrizione: "Le imposte d'acquisto di ogni regime: aliquota, base, minimo, imposte fisse e IVA.",
    controllo: "imposte",
    fiscale: true,
    campi: [{ tipo: "gruppo", chiave: "regimi", etichetta: "Regimi d'acquisto", campi: REGIMI_ACQUISTO.map(regime) }],
  },
  max_veloce: {
    chiave: "max_veloce",
    nome: "max veloce",
    descrizione: "Le costanti del prezzo massimo calcolato da un annuncio, con le uscite per zona.",
    controllo: "max_veloce",
    fiscale: true,
    campi: [
      rendimento("roiMax", "ROI max"),
      rendimento("roiLimite", "ROI limite", "Non più alto del ROI max."),
      pct("imprevisti", "Imprevisti", "Sui lavori."),
      euro("forfait", "Altri costi a forfait"),
      pct("provvigioneVendita", "Provvigione di vendita"),
      pct("imposte", "Imposte d'acquisto", "Stimate sul prezzo."),
      pct("provvigioneAcquisto", "Provvigione d'acquisto"),
      {
        tipo: "gruppo",
        chiave: "lavoriEuroMq",
        etichetta: "Lavori di riferimento",
        aiuto: "Il max si calcola per tutti e due gli estremi.",
        campi: [euroMq("minimo", "Minimo"), euroMq("massimo", "Massimo")],
      },
      {
        tipo: "mappa",
        chiave: "uscitePerZona",
        etichetta: "Uscite per zona",
        aiuto: "Prezzo di uscita target al m², zona per zona. Per togliere una zona, svuota la riga.",
        etichettaChiave: "Zona",
        nomeRiga: "Zona",
        minimo: 1,
        valore: { tipo: "numero", chiave: "valore", etichetta: "Uscita", unita: "€/m²", decimali: 2, positivo: true },
      },
    ],
  },
  renovation: {
    chiave: "renovation",
    nome: "listino Renovation",
    descrizione: "Il listino di Ragoni Renovation: servizi, scaglioni del project management, tranche e partner.",
    controllo: "renovation",
    fiscale: true,
    campi: [
      pct("iva", "IVA sui servizi"),
      euro("advisoryPreliminare", "Advisory preliminare", "Imponibile. Si scala dalla fee se il cliente firma."),
      euro("pacchettoPreventiviComputo", "Pacchetto preventivi e computo", "Imponibile. Si scala dalla fee se il cliente firma."),
      {
        tipo: "gruppo",
        chiave: "projectManagement",
        etichetta: "Project management",
        campi: [
          {
            tipo: "righe",
            chiave: "scaglioni",
            etichetta: "Scaglioni",
            aiuto: "Aliquota marginale fino al limite del budget lavori. L'ultimo scaglione resta senza limite («oltre»).",
            nomeRiga: "Scaglione",
            minimo: 1,
            colonne: [euro("fino", "Fino a", "Vuoto = oltre.", { vuoto: "oltre" }), pct("aliquota", "Aliquota")],
          },
          euro("minimo", "Fee minima"),
        ],
      },
      {
        tipo: "elenco",
        chiave: "tranche",
        etichetta: "Tranche della fee",
        aiuto: "Le quote devono sommare a 100%. Per togliere una tranche, svuotala.",
        nomeRiga: "Tranche",
        minimo: 1,
        elemento: pct("quota", "Quota"),
      },
      pct("programmaInvestitori", "Programma investitori", "Sul prezzo di vendita finale."),
      {
        tipo: "gruppo",
        chiave: "partner",
        etichetta: "Partner che segnalano",
        campi: [
          pct("percentuale", "Quota della nostra fee"),
          { tipo: "intero", chiave: "mesi", etichetta: "Per quanti mesi", unita: "mesi", minimo: 1, massimo: 120, aiuto: "Dalla segnalazione." },
        ],
      },
    ],
  },
  aste: {
    chiave: "aste",
    nome: "aste",
    descrizione: "Offerta minima e ribasso degli esperimenti d'asta.",
    controllo: "aste",
    campi: [
      pct("offertaMinima", "Offerta minima", "Sul prezzo base: per legge il 75%.", { minimo: 1, massimo: 100 }),
      pct("ribasso", "Ribasso a ogni esperimento deserto", "Fino a un quarto: 25%.", { minimo: 0, massimo: 99 }),
    ],
  },
  conservazione: {
    chiave: "conservazione",
    nome: "conservazione dei dati",
    descrizione: "Per quanto tempo si tengono i dati prima di cancellarli (Impostazioni > Privacy).",
    campi: [
      { tipo: "intero", chiave: "richiesteMesi", etichetta: "Richieste dal sito chiuse o spam", unita: "mesi", minimo: 1, massimo: 120 },
      { tipo: "intero", chiave: "iscrittiDisiscrittiMesi", etichetta: "Iscritti che si sono disiscritti", unita: "mesi", minimo: 1, massimo: 120 },
      { tipo: "intero", chiave: "tentativiGiorni", etichetta: "Tentativi di accesso", unita: "giorni", minimo: 1, massimo: 3650 },
      {
        tipo: "intero",
        chiave: "fattureAnni",
        etichetta: "Fatture e scritture contabili",
        unita: "anni",
        minimo: 10,
        massimo: 30,
        aiuto: "Per legge almeno 10 anni.",
      },
      { tipo: "intero", chiave: "documentiOperazioneAnni", etichetta: "Documenti delle operazioni", unita: "anni", minimo: 1, massimo: 30 },
    ],
  },
  societa: {
    chiave: "societa",
    nome: "dati delle società",
    descrizione: "I dati delle due società che emettono fatture elettroniche.",
    campi: [datiSocieta("group", "Ragoni Group"), datiSocieta("renovation", "Ragoni Renovation")],
  },
};

/** Le chiavi dei gruppi che il gestionale conosce, nell'ordine in cui si mostrano. */
export const GRUPPI_NOTI = Object.keys(FORME);

export function eGruppoNoto(chiave: string): boolean {
  return Object.hasOwn(FORME, chiave);
}

/** Il nome leggibile di un gruppo (lo stesso di nomeGruppo sul server). */
export function nomeDelGruppo(chiave: string): string {
  return FORME[chiave]?.nome ?? chiave;
}

/** Una chiave del JSON come la legge una persona: «coefficienteCatastale» → «Coefficiente catastale». */
export function etichettaDa(chiave: string): string {
  const parole = chiave
    .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
    .replace(/[_-]+/g, " ")
    .trim()
    .toLowerCase();
  return parole ? parole.charAt(0).toUpperCase() + parole.slice(1) : chiave;
}

function eOggetto(valore: unknown): valore is Record<string, unknown> {
  return typeof valore === "object" && valore !== null && !Array.isArray(valore);
}

const eScalare = (v: unknown) => v === null || typeof v === "number" || typeof v === "string" || typeof v === "boolean";

const CHIAVE_SEMPLICE = /^[A-Za-z][A-Za-z0-9_]{0,59}$/;

/** Il campo per un valore di cui non si conosce la forma. */
export function deduciCampo(chiave: string, valore: unknown): CampoForma {
  const etichetta = etichettaDa(chiave);
  // Nei nomi dei campi del modulo il punto separa i livelli: una chiave strana resta com'è.
  if (!CHIAVE_SEMPLICE.test(chiave)) return { tipo: "fisso", chiave, etichetta };
  if (typeof valore === "boolean") return { tipo: "si_no", chiave, etichetta };
  if (typeof valore === "number") return { tipo: "numero", chiave, etichetta, decimali: 6 };
  if (typeof valore === "string") return { tipo: "testo", chiave, etichetta, massimo: 500, facoltativo: valore === "" };
  if (valore === null) return { tipo: "numero", chiave, etichetta, decimali: 6, vuoto: "non impostato" };
  if (Array.isArray(valore)) {
    if (valore.length > 0 && valore.every((v) => typeof v === "number")) {
      return { tipo: "elenco", chiave, etichetta, nomeRiga: "Valore", elemento: { tipo: "numero", chiave: "valore", etichetta: "Valore", decimali: 6 } };
    }
    if (valore.length > 0 && valore.every((v) => eOggetto(v) && Object.values(v).every(eScalare))) {
      const colonne = new Map<string, CampoSemplice>();
      for (const riga of valore as Record<string, unknown>[]) {
        for (const [nome, v] of Object.entries(riga)) {
          if (colonne.has(nome)) continue;
          const campo = deduciCampo(nome, v);
          if (campo.tipo === "numero" || campo.tipo === "testo" || campo.tipo === "si_no") {
            // In una riga ogni cella si può lasciare vuota: diventa null.
            colonne.set(nome, campo.tipo === "numero" ? { ...campo, vuoto: campo.vuoto ?? "non impostato" } : campo.tipo === "testo" ? { ...campo, facoltativo: true } : campo);
          }
        }
      }
      return { tipo: "righe", chiave, etichetta, nomeRiga: "Riga", colonne: [...colonne.values()] };
    }
    return { tipo: "fisso", chiave, etichetta };
  }
  if (eOggetto(valore)) return { tipo: "gruppo", chiave, etichetta, campi: deduciCampi(valore) };
  return { tipo: "fisso", chiave, etichetta };
}

export function deduciCampi(valore: Record<string, unknown>): CampoForma[] {
  return Object.entries(valore)
    .filter(([chiave]) => chiave !== "validiDal")
    .map(([chiave, v]) => deduciCampo(chiave, v));
}

/** I campi noti, più quelli che il valore in vigore ha e la forma non prevede (ricavati dal valore). */
function completaCampi(campi: readonly CampoForma[], valore: Record<string, unknown>): CampoForma[] {
  const noti = new Set(campi.map((campo) => campo.chiave));
  const completati = campi.map((campo) => {
    const dentro = valore[campo.chiave];
    return campo.tipo === "gruppo" && eOggetto(dentro) ? { ...campo, campi: completaCampi(campo.campi, dentro) } : campo;
  });
  const extra = Object.keys(valore)
    .filter((chiave) => !noti.has(chiave) && chiave !== "validiDal")
    .map((chiave) => deduciCampo(chiave, valore[chiave]));
  return [...completati, ...extra];
}

/** La forma di un gruppo, completata con i valori della versione in vigore (se c'è). */
export function formaDi(chiave: string, valore: Record<string, unknown> | null | undefined): FormaGruppo {
  const nota = FORME[chiave];
  if (!nota) {
    return {
      chiave,
      nome: chiave,
      descrizione: "Un gruppo che il gestionale non conosce ancora: i campi sono ricavati dai valori in vigore.",
      campi: valore ? deduciCampi(valore) : [],
      dedotta: true,
    };
  }
  return valore ? { ...nota, campi: completaCampi(nota.campi, valore) } : nota;
}
