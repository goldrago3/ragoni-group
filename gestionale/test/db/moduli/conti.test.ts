// Calcolo ROI e max veloce (src/server/moduli/conti.ts) sul database di prova: salvataggio con i
// conti rifatti dal server, versioni, «Salva come Definitivo», offerta max e prezzo limite
// dell'immobile (mai sopra i valori scritti a mano), eliminazione, filtri dell'elenco e permessi.
// Calcoli e parametri sono solo di amministratore e soci con la seconda verifica: collaboratori,
// investitori e clienti non vedono niente e non scrivono niente, nemmeno sugli immobili dei loro
// cantieri; e nemmeno un socio disattivato o chi non ha un profilo nel gestionale. Nomi, indirizzi
// e importi sono inventati; i parametri sono quelli di esempio della migrazione, gli stessi di
// PARAMETRI_ESEMPIO.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { PGlite } from "@electric-sql/pglite";
import {
  calcolaMaxVeloce,
  calcolaRoi,
  PARAMETRI_ESEMPIO,
  SCENARI,
  type InputCalcoloRoi,
  type InputCessionePreliminare,
  type ParametriCalcoloRoi,
} from "@/conti";
import esempio from "@/conti/prove/accettazione.esempio.json";
import {
  datiDaValori,
  inputDaDati,
  nomeCampo,
  SUPERFICI,
  valoriDaDatiSalvati,
  valoriIniziali,
  type GruppoVoci,
  type ValoriModulo,
  type ValoriVoce,
} from "@/app/(interno)/conti/modulo";
import { differenzeRoi, differenzeVeloce, prezzoColonna, rileggiRoi, rileggiVeloce, separaDati } from "@/app/(interno)/conti/risultato";
import { schemaCalcolo, schemaMaxVeloce } from "@/app/(interno)/conti/schema";
import type { Utente } from "@/server/contesto";
import { ErroreDati } from "@/server/db/errori";
import { leggiModulo } from "@/server/moduli/azioni";
import {
  beneDaId,
  beniConCalcoli,
  calcoloDaId,
  cercaBeni,
  eliminaCalcolo,
  elencoCalcoli,
  parametriConti,
  puoUsareIConti,
  salvaCalcoloRoi,
  salvaComeDefinitivo,
  salvaMaxVeloce,
  versioniDelBene,
} from "@/server/moduli/conti";
import { ParametriMancanti } from "@/server/parametri";
import { BENI, come, comeEConferma } from "../aiuto";
import { chiudiModuli, preparaModuli, utenteDiProva } from "./aiuto-moduli";

let pg: PGlite;

const admin = utenteDiProva("admin");
const socio = utenteDiProva("socio");

/** Il caso inventato del LEGGIMI dei conti, con i suoi risultati attesi. */
const INPUT = esempio.input as unknown as InputCalcoloRoi;
const ATTESI = esempio.attesi;
const PARAMETRI_ROI: ParametriCalcoloRoi = {
  calcolo: PARAMETRI_ESEMPIO.calcolo,
  vendite: PARAMETRI_ESEMPIO.vendite,
  imposte: PARAMETRI_ESEMPIO.imposte,
};

/** Gli scarti ammessi dal caso del LEGGIMI: un centesimo, un decimillesimo di punto percentuale. */
const TOLLERANZE = esempio.tolleranze;

/** Un numero calcolato contro quello atteso, con lo scarto ammesso. */
function circa(valore: number | null | undefined, atteso: number, tolleranza: number) {
  expect(valore ?? null).not.toBeNull();
  expect(Math.abs((valore ?? Number.NaN) - atteso)).toBeLessThanOrEqual(tolleranza + 1e-9);
}

/** Il seme dei dati di prova ha un calcolo sul bene del mercato (con dati finti, incompleti). */
let calcoloDelSeme = "";

/** Chi non deve vedere né scrivere niente del modulo. */
const ESCLUSI: [string, Utente][] = [
  ["l'amministratore senza la seconda verifica", utenteDiProva("admin", { aal: "aal1" })],
  ["il socio senza la seconda verifica", utenteDiProva("socio", { aal: "aal1" })],
  ["il tecnico", utenteDiProva("tecnico")],
  ["la direttrice dei lavori", utenteDiProva("direttore")],
  ["l'impresa", utenteDiProva("impresa")],
  ["il tecnico del cantiere B", utenteDiProva("tecnico_b")],
  ["l'investitore", utenteDiProva("investitore")],
  ["l'investitrice", utenteDiProva("investitore2")],
  ["il cliente", utenteDiProva("cliente")],
  ["la cliente del cantiere B", utenteDiProva("cliente2")],
  ["chi non ha un profilo nel gestionale", utenteDiProva("estraneo")],
];

/** Il codice di un errore del server: permesso, regola, non_trovato… */
async function codiceErrore(promessa: Promise<unknown>): Promise<string> {
  try {
    await promessa;
  } catch (errore) {
    return errore instanceof ErroreDati ? errore.codice : `non ErroreDati: ${String(errore)}`;
  }
  return "nessun errore";
}

let civico = 0;

/** Un immobile nuovo, inventato, per una prova sola: così le prove non dipendono dall'ordine. */
async function nuovoBene(
  campi: { canale?: "mercato" | "asta"; zona?: string; mq?: number; offerta?: number; limite?: number; fonte?: "manuale" | "calcolo" | "veloce" } = {},
): Promise<{ id: string; codice: string }> {
  civico += 1;
  const esito = await comeEConferma(
    pg,
    "admin",
    `insert into public.beni (canale, comune, via, civico, zona, mq_commerciali)
     values ($1, 'Comune Prova', 'Via Finta', $2, $3, $4)
     returning id::text as id, codice`,
    [campi.canale ?? "mercato", String(civico), campi.zona ?? "Centro", campi.mq ?? 100],
  );
  const riga = esito.rows[0] as { id: string; codice: string } | undefined;
  if (!riga) throw new Error("Immobile di prova non creato");
  // Offerta max, prezzo limite e fonte stanno nei dati riservati del bene (migrazione 0030).
  if (campi.offerta !== undefined || campi.limite !== undefined || campi.fonte !== undefined) {
    await comeEConferma(pg, "admin", "insert into public.beni_riservati (id, offerta_max, prezzo_limite, fonte_max) values ($1, $2, $3, $4)", [
      riga.id,
      campi.offerta ?? null,
      campi.limite ?? null,
      campi.fonte ?? null,
    ]);
  }
  return riga;
}

/** Quante righe di calcoli ha un immobile (letto come amministratore, senza le funzioni del modulo). */
async function quantiCalcoli(beneId: string): Promise<number> {
  const esito = await come<{ quanti: number }>(pg, "admin", "select count(*)::int as quanti from public.calcoli where bene_id = $1", [beneId]);
  return esito.righe[0]?.quanti ?? -1;
}

/** I campi che il modulo del browser manda per questi valori: stessi nomi, stesso testo all'italiana. */
function moduloInviato(valori: ValoriModulo, extra: Record<string, string> = {}): FormData {
  const modulo = new FormData();
  const metti = (nome: string, testo: string) => modulo.append(nome, testo);
  metti("beneId", valori.beneId);
  metti("immobile", valori.immobile);
  metti("tipo", valori.tipo);
  metti("titolo", valori.titolo);
  metti("link", valori.link);
  metti("canale", valori.canale);
  if (valori.vendutoDaPrivatoSenzaAgenzia) metti("vendutoDaPrivatoSenzaAgenzia", "1");
  metti("regime", valori.regime);
  metti("prezzoAcquisto", valori.prezzoAcquisto);
  metti("renditaCatastale", valori.renditaCatastale);
  for (const superficie of SUPERFICI) metti(nomeCampo("superfici", superficie), valori.superfici[superficie]);
  valori.unitaIniziali.forEach((riga, indice) => {
    metti(nomeCampo("unitaIniziali", indice, "nome"), riga.nome);
    metti(nomeCampo("unitaIniziali", indice, "mq"), riga.mq);
  });
  valori.unitaFinali.forEach((riga, indice) => {
    metti(nomeCampo("unitaFinali", indice, "nome"), riga.nome);
    metti(nomeCampo("unitaFinali", indice, "mq"), riga.mq);
    metti(nomeCampo("unitaFinali", indice, "prezzo"), riga.prezzo);
  });
  for (const scenario of SCENARI) metti(nomeCampo("durataMesi", scenario), valori.durataMesi[scenario]);
  const voci = (gruppo: GruppoVoci, elenco: Record<string, ValoriVoce>) => {
    for (const [chiave, voce] of Object.entries(elenco)) {
      if (voce.diverse) {
        metti(nomeCampo(gruppo, chiave, "diverse"), "1");
        for (const scenario of SCENARI) metti(nomeCampo(gruppo, chiave, scenario), voce[scenario]);
      } else {
        metti(nomeCampo(gruppo, chiave, "tutti"), voce.tutti);
      }
    }
  };
  voci("voci", valori.voci);
  voci("altriCosti", valori.altriCosti);
  voci("sovrascritture", valori.sovrascritture);
  if (valori.cessione.attiva) {
    metti("cessione.attiva", "1");
    for (const [chiave, testo] of Object.entries(valori.cessione)) {
      if (typeof testo === "string") metti(nomeCampo("cessione", chiave), testo);
    }
  }
  for (const [nome, testo] of Object.entries(extra)) metti(nome, testo);
  return modulo;
}

beforeAll(async () => {
  ({ pg } = await preparaModuli());
  const seme = await come<{ id: string }>(pg, "admin", "select id::text as id from public.calcoli where bene_id = $1", [BENI.mercato]);
  calcoloDelSeme = seme.righe[0]?.id ?? "";
});

afterAll(async () => chiudiModuli());

describe("chi può usare i conti", () => {
  it("solo amministratore e soci, e solo con la seconda verifica", () => {
    expect(puoUsareIConti(admin)).toBe(true);
    expect(puoUsareIConti(socio)).toBe(true);
    for (const [, utente] of ESCLUSI) expect(puoUsareIConti(utente)).toBe(false);
  });

  it("amministratore e soci leggono i calcoli salvati, anche quello del seme", async () => {
    expect(calcoloDelSeme).not.toBe("");
    for (const utente of [admin, socio]) {
      const elenco = await elencoCalcoli(utente, { beneId: BENI.mercato });
      expect(elenco.righe.map((r) => r.id)).toContain(calcoloDelSeme);
      expect(await calcoloDaId(utente, calcoloDelSeme)).not.toBeNull();
    }
  });

  it.each(ESCLUSI)("%s non legge niente: né calcoli, né immobili, né parametri", async (_chi, utente) => {
    const elenco = await elencoCalcoli(utente);
    expect(elenco.righe).toEqual([]);
    expect(elenco.totale).toBe(0);
    expect(Object.values(elenco.conteggi).every((quanti) => quanti === 0)).toBe(true);
    expect(await calcoloDaId(utente, calcoloDelSeme)).toBeNull();
    expect(await versioniDelBene(utente, BENI.mercato)).toEqual([]);
    expect(await beneDaId(utente, BENI.mercato)).toBeNull();
    expect(await beneDaId(utente, BENI.clienteA)).toBeNull();
    expect(await cercaBeni(utente, "")).toEqual([]);
    expect(await beniConCalcoli(utente)).toEqual([]);
    expect(await codiceErrore(parametriConti(utente))).toBe("permesso");
  });

  it.each(ESCLUSI)("%s non salva e non elimina niente", async (_chi, utente) => {
    const bene = await nuovoBene();
    expect(await codiceErrore(salvaCalcoloRoi(utente, { beneId: bene.id, tipo: "preventivo", titolo: null, input: INPUT, cessione: null }))).toBe(
      "permesso",
    );
    expect(await codiceErrore(salvaMaxVeloce(utente, { beneId: bene.id, input: { mq: 100, zona: "Centro", pratiche: 5000 } }))).toBe("permesso");
    expect(await codiceErrore(salvaComeDefinitivo(utente, calcoloDelSeme))).toBe("permesso");
    expect(await codiceErrore(eliminaCalcolo(utente, calcoloDelSeme))).toBe("permesso");
    expect(await quantiCalcoli(bene.id)).toBe(0);
    expect(await calcoloDaId(admin, calcoloDelSeme)).not.toBeNull();
  });

  it("il socio disattivato non legge e non scrive niente: lo ferma il database", async () => {
    // L'Utente di prova è un socio con la seconda verifica, quindi il modulo lo lascia passare: è il
    // database (profilo non attivo) a non dargli niente, nemmeno i parametri. Nel gestionale vero
    // non arriva nemmeno qui (richiediInterno lo ferma prima): questa è l'ultima difesa.
    const disattivato = utenteDiProva("disattivato");
    expect(puoUsareIConti(disattivato)).toBe(true);
    const elenco = await elencoCalcoli(disattivato);
    expect(elenco.righe).toEqual([]);
    expect(elenco.totale).toBe(0);
    expect(Object.values(elenco.conteggi).every((quanti) => quanti === 0)).toBe(true);
    expect(await calcoloDaId(disattivato, calcoloDelSeme)).toBeNull();
    expect(await versioniDelBene(disattivato, BENI.mercato)).toEqual([]);
    expect(await beneDaId(disattivato, BENI.mercato)).toBeNull();
    expect(await cercaBeni(disattivato, "")).toEqual([]);
    expect(await beniConCalcoli(disattivato)).toEqual([]);
    await expect(parametriConti(disattivato)).rejects.toBeInstanceOf(ParametriMancanti);

    const bene = await nuovoBene();
    const richiesta = { beneId: bene.id, tipo: "preventivo", titolo: null, input: INPUT, cessione: null } as const;
    expect(await codiceErrore(salvaCalcoloRoi(disattivato, richiesta))).toBe("non_trovato");
    expect(await codiceErrore(salvaMaxVeloce(disattivato, { beneId: bene.id, input: { mq: 100, zona: "Centro", pratiche: 5000 } }))).toBe(
      "non_trovato",
    );
    expect(await codiceErrore(salvaComeDefinitivo(disattivato, calcoloDelSeme))).toBe("non_trovato");
    expect(await codiceErrore(eliminaCalcolo(disattivato, calcoloDelSeme))).toBe("non_trovato");
    expect(await quantiCalcoli(bene.id)).toBe(0);
    expect(await calcoloDaId(admin, calcoloDelSeme)).not.toBeNull();
  });

  it("il cliente legge l'immobile del suo cantiere nel database, ma dal modulo conti no", async () => {
    const cliente = utenteDiProva("cliente");
    const diretto = await come(pg, "cliente", "select id from public.beni where id = $1", [BENI.clienteA]);
    expect(diretto.righe).toHaveLength(1);
    expect(await beneDaId(cliente, BENI.clienteA)).toBeNull();
  });

  it("il database stesso tiene fuori chi non è interno, anche scrivendo SQL a mano", async () => {
    for (const chi of ["tecnico", "investitore", "cliente"] as const) {
      const lettura = await come<{ quanti: number }>(pg, chi, "select count(*)::int as quanti from public.calcoli");
      expect(lettura.righe[0]?.quanti).toBe(0);
      const scrittura = await come(
        pg,
        chi,
        `insert into public.calcoli (bene_id, tipo, versione, dati, parametri, risultato)
         values ($1, 'veloce', 99, '{}'::jsonb, '{}'::jsonb, '{}'::jsonb)`,
        [BENI.clienteA],
      );
      expect(scrittura.codice).toBe("42501");
    }
    const senzaVerifica = await come<{ quanti: number }>(pg, "socio", "select count(*)::int as quanti from public.calcoli", [], { aal: "aal1" });
    expect(senzaVerifica.righe[0]?.quanti).toBe(0);
  });

  it("un calcolo salvato non si riscrive, nemmeno dall'amministratore: si salva una versione nuova", async () => {
    const riscrittura = await come(pg, "admin", "update public.calcoli set titolo = 'Ritoccato' where id = $1", [calcoloDelSeme]);
    expect(riscrittura.codice).toBe("42501");
  });
});

describe("accettazione: il caso del LEGGIMI salvato dal modulo", () => {
  it("il modulo inviato dà i numeri del motore dei conti e quelli attesi", async () => {
    const bene = await nuovoBene();
    // Il modulo compilato come lo scriverebbe una persona (cifre all'italiana), poi letto come fa l'azione.
    const valori = valoriDaDatiSalvati(INPUT, { beneId: bene.id, tipo: "preventivo", titolo: "Prova di accettazione" });
    const letto = leggiModulo(moduloInviato(valori), schemaCalcolo);
    if (!letto.ok) throw new Error(`Modulo non valido: ${JSON.stringify(letto.stato.errori)}`);
    const { input, cessione } = inputDaDati(letto.dati);
    expect(input).toEqual(INPUT);
    expect(cessione).toBeNull();

    const salvato = await salvaCalcoloRoi(socio, { beneId: letto.dati.beneId, tipo: letto.dati.tipo, titolo: letto.dati.titolo ?? null, input, cessione });
    const motore = calcolaRoi(INPUT, PARAMETRI_ROI);
    expect(salvato).toMatchObject({
      tipo: "preventivo",
      versione: 1,
      beneId: bene.id,
      codice: bene.codice,
      esito: ATTESI.esito,
      parametriEsempio: true,
      bene: "aggiornato",
      offertaMax: prezzoColonna(motore.offertaMax),
      prezzoLimite: prezzoColonna(motore.prezzoLimite),
    });
    circa(salvato.offertaMax, ATTESI.offertaMax, TOLLERANZE.euro);
    circa(salvato.prezzoLimite, ATTESI.prezzoLimite, TOLLERANZE.euro);

    // Le colonne salvate e il risultato completo, riletti dal database.
    const calcolo = await calcoloDaId(admin, salvato.id);
    if (!calcolo) throw new Error("Calcolo salvato non trovato");
    expect(calcolo.titolo).toBe("Prova di accettazione");
    expect(calcolo.esito).toBe(ATTESI.esito);
    // Le colonne dei rendimenti tengono sei decimali: mezzo milionesimo di scarto in più.
    const rendimento = TOLLERANZE.puntiPercentuali / 100 + 5e-7;
    circa(calcolo.roiPeggiore, ATTESI.roiPercentuale.peggiore / 100, rendimento);
    circa(calcolo.roiTarget, ATTESI.roiPercentuale.target / 100, rendimento);
    circa(calcolo.roeTarget, ATTESI.roeAnnuoPercentuale.target / 100, rendimento);
    expect(calcolo.parametri).toEqual(PARAMETRI_ROI);
    const risultato = calcolo.risultato as typeof motore;
    for (const scenario of SCENARI) {
      const s = risultato.scenari[scenario];
      circa(s.vendita, ATTESI.vendita[scenario], TOLLERANZE.euro);
      circa(s.speseTotali, ATTESI.speseTotali[scenario], TOLLERANZE.euro);
      circa(s.utile, ATTESI.utile[scenario], TOLLERANZE.euro);
      circa(s.cashOut, ATTESI.cashOut[scenario], TOLLERANZE.euro);
      circa(s.voci.oneriFinanziari, ATTESI.oneriFinanziari[scenario], TOLLERANZE.euro);
      circa(s.voci.provvigioneVendita, ATTESI.provvigioneVendita[scenario], TOLLERANZE.euro);
      circa(s.voci.imposte, ATTESI.imposte, TOLLERANZE.euro);
      circa(s.voci.provvigioneAcquisto, ATTESI.provvigioneAcquisto, TOLLERANZE.euro);
      circa(s.roi === null ? null : s.roi * 100, ATTESI.roiPercentuale[scenario], TOLLERANZE.puntiPercentuali);
      circa(s.roeAnnuo === null ? null : s.roeAnnuo * 100, ATTESI.roeAnnuoPercentuale[scenario], TOLLERANZE.puntiPercentuali);
    }
    expect(risultato.controlli).toEqual([]);

    // Rifatto con dati e parametri salvati torna uguale: la pagina del risultato non segnala differenze.
    const riletto = rileggiRoi(calcolo.dati, calcolo.parametri);
    expect(riletto.risultato).toEqual(motore);
    expect(differenzeRoi(calcolo, riletto.risultato)).toEqual([]);

    // L'immobile prende offerta max e prezzo limite del calcolo.
    const aggiornato = await beneDaId(admin, bene.id);
    expect(aggiornato).toMatchObject({ offertaMax: salvato.offertaMax, prezzoLimite: salvato.prezzoLimite, fonteMax: "calcolo" });
    expect(aggiornato?.maxAggiornatoIl).not.toBeNull();
  });

  it("i parametri in vigore nel database di prova sono quelli di esempio, e il modulo lo sa", async () => {
    const parametri = await parametriConti(admin);
    expect(parametri.calcoloRoi).toEqual(PARAMETRI_ROI);
    expect(parametri.maxVeloce).toEqual(PARAMETRI_ESEMPIO.maxVeloce);
    expect(parametri.esempio).toEqual({ calcoloRoi: true, maxVeloce: true });
  });

  it("i numeri scritti nel modulo dal browser non contano: il server li ignora e rifà i conti", async () => {
    const bene = await nuovoBene();
    const valori = valoriDaDatiSalvati(INPUT, { beneId: bene.id, tipo: "preventivo", titolo: null });
    const letto = leggiModulo(moduloInviato(valori, { offertaMax: "999.999", esito: "in_target", "risultato.offertaMax": "1" }), schemaCalcolo);
    if (!letto.ok) throw new Error("Modulo non valido");
    expect(letto.dati).not.toHaveProperty("offertaMax");
    expect(letto.dati).not.toHaveProperty("risultato");
    const { input, cessione } = inputDaDati(letto.dati);
    const salvato = await salvaCalcoloRoi(admin, { beneId: bene.id, tipo: "preventivo", titolo: null, input, cessione });
    expect(salvato.offertaMax).toBe(prezzoColonna(calcolaRoi(INPUT, PARAMETRI_ROI).offertaMax));
    expect(salvato.esito).toBe(ATTESI.esito);
  });

  it("un modulo con errori non arriva al database e dice quale campo correggere", async () => {
    const bene = await nuovoBene();
    const valori = valoriDaDatiSalvati(INPUT, { beneId: bene.id, tipo: "preventivo", titolo: null });
    valori.prezzoAcquisto = "centoventimila";
    valori.voci.opere = { diverse: true, tutti: "", peggiore: "-5", target: "90.000", migliore: "90.000" };
    const letto = leggiModulo(moduloInviato(valori), schemaCalcolo);
    expect(letto.ok).toBe(false);
    if (letto.ok) return;
    expect(Object.keys(letto.stato.errori ?? {})).toEqual(expect.arrayContaining(["prezzoAcquisto", "voci.opere.peggiore"]));
    expect(letto.stato.valori?.prezzoAcquisto).toBe("centoventimila");
    expect(await quantiCalcoli(bene.id)).toBe(0);
  });
});

describe("versioni, definitivo e immobile", () => {
  it("ogni salvataggio è una versione nuova, per immobile e per tipo", async () => {
    const bene = await nuovoBene();
    const richiesta = { beneId: bene.id, titolo: null, input: INPUT, cessione: null };
    const p1 = await salvaCalcoloRoi(admin, { ...richiesta, tipo: "preventivo" });
    const p2 = await salvaCalcoloRoi(socio, { ...richiesta, tipo: "preventivo", titolo: "Con frazionamento in due" });
    const d1 = await salvaCalcoloRoi(admin, { ...richiesta, tipo: "definitivo" });
    expect([p1.versione, p2.versione, d1.versione]).toEqual([1, 2, 1]);

    const versioni = await versioniDelBene(admin, bene.id);
    expect(versioni.map((v) => `${v.tipo} v${v.versione}${v.ultima ? " (ultima)" : ""}`)).toEqual([
      "definitivo v1 (ultima)",
      "preventivo v2 (ultima)",
      "preventivo v1",
    ]);
    expect(versioni.find((v) => v.id === p2.id)).toMatchObject({ titolo: "Con frazionamento in due", autore: "Socio Esempio" });

    // Un altro immobile ricomincia da 1.
    const altro = await nuovoBene();
    expect((await salvaCalcoloRoi(admin, { ...richiesta, beneId: altro.id, tipo: "preventivo" })).versione).toBe(1);
  });

  it("«Salva come Definitivo» copia i dati nella versione successiva del definitivo, ricalcolata", async () => {
    const bene = await nuovoBene();
    const preventivo = await salvaCalcoloRoi(admin, { beneId: bene.id, tipo: "preventivo", titolo: "Prima offerta", input: INPUT, cessione: null });
    const primo = await salvaComeDefinitivo(socio, preventivo.id);
    const secondo = await salvaComeDefinitivo(admin, preventivo.id);
    expect(primo).toMatchObject({ tipo: "definitivo", versione: 1, offertaMax: preventivo.offertaMax, esito: preventivo.esito });
    expect(secondo.versione).toBe(2);
    const copia = await calcoloDaId(admin, primo.id);
    const originale = await calcoloDaId(admin, preventivo.id);
    expect(copia?.dati).toEqual(originale?.dati);
    expect(copia?.titolo).toBe("Prima offerta");
  });

  it("«Salva come Definitivo» non vale per un max veloce, né per un calcolo che non c'è", async () => {
    const bene = await nuovoBene();
    const veloce = await salvaMaxVeloce(admin, { beneId: bene.id, input: { mq: 100, zona: "Centro", pratiche: 5000 } });
    expect(await codiceErrore(salvaComeDefinitivo(admin, veloce.id))).toBe("regola");
    expect(await codiceErrore(salvaComeDefinitivo(admin, "20000000-0000-4000-8000-0000000000ff"))).toBe("non_trovato");
    expect(await codiceErrore(salvaComeDefinitivo(admin, "non-un-id"))).toBe("non_trovato");
  });

  it("offerta max e prezzo limite scritti a mano non si toccano, né dal Calcolo ROI né dal max veloce", async () => {
    const bene = await nuovoBene({ offerta: 99000, limite: 105000, fonte: "manuale" });
    const roi = await salvaCalcoloRoi(admin, { beneId: bene.id, tipo: "preventivo", titolo: null, input: INPUT, cessione: null });
    expect(roi.bene).toBe("manuale");
    const veloce = await salvaMaxVeloce(admin, { beneId: bene.id, input: { mq: 100, zona: "Centro", pratiche: 5000 } });
    expect(veloce.bene).toBe("fonte_diversa");
    expect(await beneDaId(admin, bene.id)).toMatchObject({ offertaMax: 99000, prezzoLimite: 105000, fonteMax: "manuale" });
    // I calcoli restano salvati lo stesso.
    expect(await quantiCalcoli(bene.id)).toBe(2);
  });

  it("un calcolo senza offerta max lascia l'immobile com'era ed è «incompleto»", async () => {
    const bene = await nuovoBene({ offerta: 80000, limite: 90000, fonte: "calcolo" });
    const incompleto: InputCalcoloRoi = { ...INPUT, prezzoAcquisto: null, unitaFinali: [] };
    const salvato = await salvaCalcoloRoi(admin, { beneId: bene.id, tipo: "preventivo", titolo: null, input: incompleto, cessione: null });
    expect(salvato).toMatchObject({ esito: "incompleto", offertaMax: null, prezzoLimite: null, bene: "senza_offerta" });
    expect(await beneDaId(admin, bene.id)).toMatchObject({ offertaMax: 80000, prezzoLimite: 90000, fonteMax: "calcolo" });
    const calcolo = await calcoloDaId(admin, salvato.id);
    expect(calcolo?.esito).toBeNull();
    // Il risultato riletto dice che cosa manca.
    const riletto = rileggiRoi(calcolo?.dati, calcolo?.parametri);
    expect(riletto.risultato.esito).toBe("incompleto");
    expect(riletto.risultato.controlli.length).toBeGreaterThan(0);
  });

  it("un calcolo nuovo dai soli dati dell'immobile si salva, con le voci mancanti e non zero", async () => {
    const bene = await nuovoBene({ mq: 85 });
    const datiBene = await beneDaId(admin, bene.id);
    if (!datiBene) throw new Error("Immobile non trovato");
    const { dati } = datiDaValori(valoriIniziali(datiBene));
    const { input } = inputDaDati(dati);
    expect(input.superfici?.commerciali).toBe(85);
    expect(input.opere).toBeNull();
    expect(input.altriCosti?.condominio).toBeNull();
    const salvato = await salvaCalcoloRoi(admin, { beneId: bene.id, tipo: "preventivo", titolo: null, input, cessione: null });
    expect(salvato.esito).toBe("incompleto");
  });

  it("un immobile che non c'è non si calcola", async () => {
    const richiesta = { tipo: "preventivo" as const, titolo: null, input: INPUT, cessione: null };
    expect(await codiceErrore(salvaCalcoloRoi(admin, { ...richiesta, beneId: "20000000-0000-4000-8000-0000000000fe" }))).toBe("non_trovato");
    expect(await codiceErrore(salvaCalcoloRoi(admin, { ...richiesta, beneId: "niente" }))).toBe("non_trovato");
  });

  it("la cessione del preliminare si salva con il calcolo e si rilegge", async () => {
    const bene = await nuovoBene();
    const cessione: InputCessionePreliminare = {
      prezzoPreliminare: 120000,
      caparra: 20000,
      notaioRegistrazione: 1000,
      utileMinimo: 10000,
      agenziaPreliminare: { tipo: "importo", valore: 3000 },
      lavori: 0,
      valoreCessione: 150000,
      provvigioneCessione: { tipo: "importo", valore: 2000 },
      costoDenaro: { tipo: "importo", valore: 500 },
    };
    const salvato = await salvaCalcoloRoi(admin, { beneId: bene.id, tipo: "preventivo", titolo: null, input: INPUT, cessione });
    const calcolo = await calcoloDaId(admin, salvato.id);
    expect(separaDati(calcolo?.dati).cessione).toEqual(cessione);
    expect(separaDati(calcolo?.dati).input).toEqual(INPUT);
    const riletto = rileggiRoi(calcolo?.dati, calcolo?.parametri);
    expect(riletto.cessione?.conto).not.toBeNull();
    expect(riletto.risultato.offertaMax).toBe(calcolaRoi(INPUT, PARAMETRI_ROI).offertaMax);
    // Una nuova versione dalla pagina «modifica» riparte con la cessione accesa.
    expect(valoriDaDatiSalvati(calcolo?.dati, { beneId: bene.id, tipo: "preventivo", titolo: null }).cessione.attiva).toBe(true);
  });
});

describe("max veloce", () => {
  const PARAMETRI_VELOCE = PARAMETRI_ESEMPIO.maxVeloce;

  it("si salva sull'immobile con l'estremo prudente (lavori al massimo) e aggiorna l'immobile senza fonte", async () => {
    const bene = await nuovoBene({ canale: "asta", zona: "Semicentro", mq: 80 });
    // La zona si riconosce anche scritta in minuscolo, come nello strumento MCP.
    const input = { mq: 80, zona: "semicentro", pratiche: 4000, senzaProvvigioneAcquisto: true };
    const salvato = await salvaMaxVeloce(admin, { beneId: bene.id, input });
    const atteso = calcolaMaxVeloce(input, PARAMETRI_VELOCE);
    expect(atteso.conLavoriMassimi).not.toBeNull();
    expect(salvato).toMatchObject({
      tipo: "veloce",
      versione: 1,
      esito: null,
      parametriEsempio: true,
      bene: "aggiornato",
      offertaMax: prezzoColonna(atteso.conLavoriMassimi?.prezzoMax ?? null),
      prezzoLimite: prezzoColonna(atteso.conLavoriMassimi?.prezzoLimite ?? null),
    });
    expect(await beneDaId(admin, bene.id)).toMatchObject({ offertaMax: salvato.offertaMax, fonteMax: "veloce" });

    const calcolo = await calcoloDaId(admin, salvato.id);
    if (!calcolo) throw new Error("Max veloce non trovato");
    expect(calcolo.parametri).toEqual(PARAMETRI_VELOCE);
    const riletto = rileggiVeloce(calcolo.dati, calcolo.parametri);
    expect(riletto.risultato).toEqual(atteso);
    expect(differenzeVeloce(calcolo, riletto.risultato)).toEqual([]);

    // Un secondo max veloce è la versione 2 e aggiorna ancora (la fonte è già «veloce»).
    const secondo = await salvaMaxVeloce(socio, { beneId: bene.id, input: { ...input, mq: 90 } });
    expect(secondo).toMatchObject({ versione: 2, bene: "aggiornato" });
    expect((await beneDaId(admin, bene.id))?.offertaMax).toBe(secondo.offertaMax);
  });

  it("dopo un Calcolo ROI il max veloce si salva ma non cambia l'immobile", async () => {
    const bene = await nuovoBene();
    const roi = await salvaCalcoloRoi(admin, { beneId: bene.id, tipo: "preventivo", titolo: null, input: INPUT, cessione: null });
    const veloce = await salvaMaxVeloce(admin, { beneId: bene.id, input: { mq: 100, zona: "Centro", pratiche: 5000 } });
    expect(veloce.bene).toBe("fonte_diversa");
    expect(await beneDaId(admin, bene.id)).toMatchObject({ offertaMax: roi.offertaMax, fonteMax: "calcolo" });
    expect(await quantiCalcoli(bene.id)).toBe(2);
  });

  it("con l'uscita €/mq scritta a mano non serve la zona", async () => {
    const bene = await nuovoBene();
    const input = { mq: 100, zona: null, uscitaEuroMq: 2000, pratiche: 3000 };
    const salvato = await salvaMaxVeloce(admin, { beneId: bene.id, input });
    expect(salvato.offertaMax).toBe(prezzoColonna(calcolaMaxVeloce(input, PARAMETRI_VELOCE).conLavoriMassimi?.prezzoMax ?? null));
  });

  it("una zona che non è nei parametri ferma il salvataggio, e non resta niente", async () => {
    const bene = await nuovoBene();
    expect(await codiceErrore(salvaMaxVeloce(admin, { beneId: bene.id, input: { mq: 100, zona: "Zona Inventata", pratiche: 5000 } }))).toBe("regola");
    expect(await codiceErrore(salvaMaxVeloce(admin, { beneId: bene.id, input: { mq: null, zona: "Centro" } }))).toBe("regola");
    expect(await quantiCalcoli(bene.id)).toBe(0);
    expect((await beneDaId(admin, bene.id))?.fonteMax).toBeNull();
  });

  it("lo schema del modulo vuole l'immobile, i mq e la zona (o l'uscita scritta a mano)", () => {
    const vuoto = schemaMaxVeloce.safeParse({ mq: "", zona: "" });
    expect(vuoto.success).toBe(false);
    const campi = vuoto.error?.issues.map((problema) => problema.path.join(".")) ?? [];
    expect(campi).toEqual(expect.arrayContaining(["bene", "mq", "zona"]));
    const aMano = schemaMaxVeloce.safeParse({ bene: BENI.asta, mq: "80", aMano: "1", uscita: "" });
    expect(aMano.error?.issues.map((problema) => problema.path.join("."))).toEqual(["uscita"]);
    const buono = schemaMaxVeloce.safeParse({ bene: BENI.asta, mq: "80,5", zona: "Centro", pratiche: "4.000", senza: "1" });
    expect(buono.data).toMatchObject({ bene: BENI.asta, mq: 80.5, zona: "Centro", pratiche: 4000, senza: true, aMano: false });
  });
});

describe("eliminare una versione", () => {
  it("l'immobile torna ai numeri dei calcoli rimasti, e senza calcoli si svuota", async () => {
    const bene = await nuovoBene();
    const veloce = await salvaMaxVeloce(admin, { beneId: bene.id, input: { mq: 100, zona: "Centro", pratiche: 5000 } });
    const roi = await salvaCalcoloRoi(admin, { beneId: bene.id, tipo: "preventivo", titolo: null, input: INPUT, cessione: null });
    expect((await beneDaId(admin, bene.id))?.fonteMax).toBe("calcolo");

    const tolto = await eliminaCalcolo(socio, roi.id);
    expect(tolto).toMatchObject({ beneId: bene.id, codice: bene.codice, tipo: "preventivo", versione: 1, beneRiallineato: true });
    expect(await calcoloDaId(admin, roi.id)).toBeNull();
    expect(await beneDaId(admin, bene.id)).toMatchObject({ offertaMax: veloce.offertaMax, prezzoLimite: veloce.prezzoLimite, fonteMax: "veloce" });

    const ultimo = await eliminaCalcolo(admin, veloce.id);
    expect(ultimo.beneRiallineato).toBe(true);
    expect(await beneDaId(admin, bene.id)).toMatchObject({ offertaMax: null, prezzoLimite: null, fonteMax: null });
  });

  it("i valori scritti a mano restano, e un calcolo che non c'è non si elimina", async () => {
    const bene = await nuovoBene({ offerta: 99000, limite: 105000, fonte: "manuale" });
    const roi = await salvaCalcoloRoi(admin, { beneId: bene.id, tipo: "preventivo", titolo: null, input: INPUT, cessione: null });
    expect((await eliminaCalcolo(admin, roi.id)).beneRiallineato).toBe(false);
    expect(await beneDaId(admin, bene.id)).toMatchObject({ offertaMax: 99000, fonteMax: "manuale" });
    expect(await codiceErrore(eliminaCalcolo(admin, roi.id))).toBe("non_trovato");
    expect(await codiceErrore(eliminaCalcolo(admin, "non-un-id"))).toBe("non_trovato");
  });

  it("tolta l'ultima versione, la precedente torna a essere l'ultima", async () => {
    const bene = await nuovoBene();
    const richiesta = { beneId: bene.id, tipo: "preventivo" as const, titolo: null, input: INPUT, cessione: null };
    const v1 = await salvaCalcoloRoi(admin, richiesta);
    const v2 = await salvaCalcoloRoi(admin, richiesta);
    await eliminaCalcolo(admin, v2.id);
    expect((await versioniDelBene(admin, bene.id)).map((v) => [v.id, v.ultima])).toEqual([[v1.id, true]]);
    // Il numero non si riusa male: la prossima è di nuovo la 2, unica.
    expect((await salvaCalcoloRoi(admin, richiesta)).versione).toBe(2);
  });
});

describe("elenco dei calcoli", () => {
  it("filtra per immobile, tipo, esito, testo e ultime versioni, con i conteggi per esito", async () => {
    const bene = await nuovoBene({ zona: "Semicentro" });
    const richiesta = { beneId: bene.id, titolo: null, input: INPUT, cessione: null };
    await salvaCalcoloRoi(admin, { ...richiesta, tipo: "preventivo" });
    const p2 = await salvaCalcoloRoi(admin, { ...richiesta, tipo: "preventivo" });
    const incompleto = await salvaCalcoloRoi(admin, { ...richiesta, tipo: "definitivo", input: { ...INPUT, unitaFinali: [], prezzoAcquisto: null } });
    const veloce = await salvaMaxVeloce(admin, { beneId: bene.id, input: { mq: 100, zona: "Semicentro", pratiche: 5000 } });

    const tutte = await elencoCalcoli(admin, { beneId: bene.id });
    expect(tutte.totale).toBe(4);
    expect(tutte.conteggi).toEqual({ in_target: 0, borderline: 2, sotto_target: 0, incompleto: 1, veloce: 1 });

    const ultime = await elencoCalcoli(admin, { beneId: bene.id, soloUltime: true });
    expect(ultime.righe.map((r) => r.id).sort()).toEqual([p2.id, incompleto.id, veloce.id].sort());

    expect((await elencoCalcoli(admin, { beneId: bene.id, tipo: "veloce" })).righe.map((r) => r.id)).toEqual([veloce.id]);
    expect((await elencoCalcoli(admin, { beneId: bene.id, esito: "incompleto" })).righe.map((r) => r.id)).toEqual([incompleto.id]);
    const borderline = await elencoCalcoli(admin, { beneId: bene.id, esito: "borderline" });
    expect(borderline.totale).toBe(2);
    // I conteggi non tengono conto del filtro sull'esito: servono a scegliere.
    expect(borderline.conteggi.incompleto).toBe(1);

    const perCodice = await elencoCalcoli(admin, { testo: bene.codice });
    expect(perCodice.totale).toBe(4);
    expect(perCodice.righe.every((r) => r.beneId === bene.id)).toBe(true);
    expect((await elencoCalcoli(admin, { beneId: "non-un-id" })).totale).toBe(0);
  });

  it("ordina e divide in pagine", async () => {
    const bene = await nuovoBene();
    const richiesta = { beneId: bene.id, tipo: "preventivo" as const, titolo: null, cessione: null };
    await salvaCalcoloRoi(admin, { ...richiesta, input: INPUT });
    await salvaCalcoloRoi(admin, { ...richiesta, input: { ...INPUT, opere: 60000 } });
    await salvaCalcoloRoi(admin, { ...richiesta, input: { ...INPUT, opere: 120000 } });

    const crescente = await elencoCalcoli(admin, { beneId: bene.id, ordina: "roi", verso: "asc" });
    const roi = crescente.righe.map((r) => r.roiPeggiore ?? 0);
    expect(roi).toEqual([...roi].sort((a, b) => a - b));

    const prima = await elencoCalcoli(admin, { beneId: bene.id, ordina: "data", verso: "desc", perPagina: 2, pagina: 1 });
    const seconda = await elencoCalcoli(admin, { beneId: bene.id, ordina: "data", verso: "desc", perPagina: 2, pagina: 2 });
    expect(prima.righe).toHaveLength(2);
    expect(seconda.righe).toHaveLength(1);
    expect(prima.totale).toBe(3);
    expect(new Set([...prima.righe, ...seconda.righe].map((r) => r.id)).size).toBe(3);
  });

  it("gli immobili per il filtro e per la scelta: con calcoli, e cercati per codice", async () => {
    const bene = await nuovoBene();
    expect((await beniConCalcoli(admin)).some((b) => b.id === bene.id)).toBe(false);
    await salvaMaxVeloce(admin, { beneId: bene.id, input: { mq: 100, zona: "Centro", pratiche: 5000 } });
    expect((await beniConCalcoli(socio)).find((b) => b.id === bene.id)).toMatchObject({ codice: bene.codice, calcoli: 1 });
    expect((await cercaBeni(admin, bene.codice)).map((b) => b.id)).toEqual([bene.id]);
  });

  it("il calcolo del seme, con dati finti e incompleti, si rilegge senza errori", async () => {
    const calcolo = await calcoloDaId(admin, calcoloDelSeme);
    if (!calcolo) throw new Error("Calcolo del seme non trovato");
    const riletto = rileggiRoi(calcolo.dati, calcolo.parametri);
    expect(riletto.risultato.esito).toBe("incompleto");
    expect(riletto.risultato.controlli.some((controllo) => controllo.livello === "errore")).toBe(true);
    // Salvato «borderline» con numeri scritti a mano: la pagina dice che rifatti non tornano.
    expect(differenzeRoi(calcolo, riletto.risultato)).toContain("esito");
  });
});
