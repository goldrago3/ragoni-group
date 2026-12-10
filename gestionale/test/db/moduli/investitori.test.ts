// Soci e investitori sul database di prova: che cosa legge e scrive ogni ruolo, le regole delle
// posizioni (formule, firma, stime sempre con peggiore e target, flussi), i rendiconti coerenti
// col motore dei conti e il riepilogo annuale in PDF.
//
// Le regole di riservatezza che contano di più: un investitore non vede mai posizioni, flussi,
// stime o rendiconti di un altro, nemmeno chiamando le funzioni con l'id dell'altro, e non vede le
// bozze; socio e amministratore senza seconda verifica non leggono niente; collaboratori, clienti,
// profili disattivati e utenti senza profilo neppure. Ogni blocco usa posizioni sue (una persona
// ha una sola posizione per operazione e formula), così le prove non dipendono dall'ordine.
import { inflateSync } from "node:zlib";
import type { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { pianoPrestito, rendimentoDaImporti, rendimentoPosizione } from "@/conti";
import { adesso, dataIso } from "@/lib/formato";
import type { Utente } from "@/server/contesto";
import {
  aggiornaStime,
  aggiungiFlusso,
  annullaFlussoFatto,
  calendario,
  cambiaStatoPosizione,
  creaPosizione,
  elencoOperazioni,
  elencoPersone,
  eliminaFlusso,
  eliminaPosizione,
  firmaPosizione,
  FORMULE,
  generaFlussiDalPiano,
  modificaFlusso,
  modificaPosizione,
  opzioniPosizione,
  PERIODICITA_INTERESSI,
  quadroScadenze,
  rendicontoOperazione,
  schedaFlusso,
  schedaPosizione,
  segnaFlussoFatto,
  segnaFlussoFattoOggi,
  STATI_POSIZIONE,
  stimePosizione,
  TIPI_FLUSSO,
  VOCI_STIMA,
  vistaDiGruppo,
  type DatiPosizione,
  type NuovaStima,
} from "@/server/moduli/investitori";
import {
  annoDa,
  datiRiepilogoAnnuale,
  nomeFileRiepilogo,
  pdfRiepilogoAnnuale,
  registraScaricamentoRiepilogo,
} from "@/server/moduli/riepilogo-annuale";
import { storicoDi } from "@/server/moduli/storico";
import { CONTATTI, OPERAZIONI, POSIZIONI, come, comeEConferma } from "../aiuto";
import { chiudiModuli, preparaModuli, utenteDiProva, valoriAmmessi } from "./aiuto-moduli";

let pg: PGlite;
beforeAll(async () => {
  ({ pg } = await preparaModuli());
});
afterAll(chiudiModuli);

const oggi = dataIso(adesso());
const annoScorso = Number(oggi.slice(0, 4)) - 1;

const socio = utenteDiProva("socio");
const admin = utenteDiProva("admin");
const investitore = utenteDiProva("investitore");
const investitrice = utenteDiProva("investitore2");
/** Chi non deve leggere niente del modulo. */
const ESCLUSI: readonly [string, Utente][] = [
  ["tecnico del cantiere A", utenteDiProva("tecnico")],
  ["impresa", utenteDiProva("impresa")],
  ["cliente", utenteDiProva("cliente")],
  ["socio senza seconda verifica", utenteDiProva("socio", { aal: "aal1" })],
  ["amministratore senza seconda verifica", utenteDiProva("admin", { aal: "aal1" })],
  ["socio disattivato", utenteDiProva("disattivato")],
  ["utente senza profilo", utenteDiProva("estraneo")],
];

/** SQL come amministratore, senza toccare niente: per controllare che cosa è stato scritto davvero. */
async function leggi<T>(testo: string, parametri: unknown[] = []): Promise<T[]> {
  const esito = await come<T>(pg, "admin", testo, parametri);
  if (esito.errore) throw new Error(esito.errore);
  return esito.righe;
}

function dati(parziali: Partial<DatiPosizione> & Pick<DatiPosizione, "operazioneId" | "contattoId" | "formula" | "capitale">): DatiPosizione {
  return {
    tassoAnnuo: null,
    periodicitaInteressi: null,
    quotaUtile: null,
    compensoPercentuale: null,
    compensoFisso: null,
    dataInizio: null,
    durataMesi: null,
    note: null,
    contrattoId: null,
    ...parziali,
  };
}

async function codiceOperazione(id: string): Promise<string> {
  const [riga] = await leggi<{ codice: string }>("select codice from public.operazioni where id = $1", [id]);
  if (!riga) throw new Error("operazione mancante");
  return riga.codice;
}

/**
 * Il testo di un PDF di pdf-lib: i flussi delle pagine si decomprimono, le stringhe esadecimali
 * (così pdf-lib scrive il testo con i caratteri standard) si leggono in latin1.
 */
function testoDelPdf(byte: Uint8Array): string {
  const tutto = Buffer.from(byte);
  const grezzo = tutto.toString("latin1");
  const flussi: string[] = [];
  let da = 0;
  for (;;) {
    const inizio = grezzo.indexOf("stream", da);
    if (inizio < 0) break;
    let corpo = inizio + "stream".length;
    if (grezzo[corpo] === "\r") corpo += 1;
    if (grezzo[corpo] === "\n") corpo += 1;
    const fine = grezzo.indexOf("endstream", corpo);
    if (fine < 0) break;
    let ultimo = fine;
    while (ultimo > corpo && (grezzo[ultimo - 1] === "\n" || grezzo[ultimo - 1] === "\r")) ultimo -= 1;
    try {
      flussi.push(inflateSync(tutto.subarray(corpo, ultimo)).toString("latin1"));
    } catch {
      flussi.push(grezzo.slice(corpo, ultimo));
    }
    da = fine + "endstream".length;
  }
  const stringhe = [...flussi.join("\n").matchAll(/<([0-9A-Fa-f]+)>/g)].map((m) => Buffer.from(m[1] ?? "", "hex").toString("latin1"));
  return stringhe.join("\n");
}

// ─── Valori del codice e del database ───────────────────────────────────────────────────────

describe("i valori del codice sono quelli dei vincoli del database", () => {
  it("formule, stati, tipi di flusso, voci delle stime, periodicità", async () => {
    expect(await valoriAmmessi(pg, "posizioni", "formula")).toEqual([...FORMULE].sort());
    expect(await valoriAmmessi(pg, "posizioni", "stato")).toEqual([...STATI_POSIZIONE].sort());
    expect(await valoriAmmessi(pg, "posizioni", "periodicita_interessi")).toEqual([...PERIODICITA_INTERESSI].sort());
    expect(await valoriAmmessi(pg, "flussi", "tipo")).toEqual([...TIPI_FLUSSO].sort());
    expect(await valoriAmmessi(pg, "stime_posizioni", "voce")).toEqual([...VOCI_STIMA].sort());
  });
});

// ─── Elenchi: solo per gli interni ───────────────────────────────────────────────────────────

describe("elenco di soci e investitori e capitale per operazione", () => {
  it("il socio vede soci e investitori, con le somme uguali a quelle della loro vista", async () => {
    const { righe, totale } = await elencoPersone(socio, { perPagina: 100 });
    expect(totale).toBe(righe.length);
    const ids = righe.map((r) => r.id);
    expect(ids).toEqual(expect.arrayContaining([CONTATTI.socio, CONTATTI.investitore, CONTATTI.investitore2]));
    expect(ids).not.toContain(CONTATTI.tecnico);
    for (const id of [CONTATTI.investitore, CONTATTI.investitore2]) {
      const riga = righe.find((r) => r.id === id);
      const vista = await vistaDiGruppo(socio, id);
      expect(riga && vista).toBeTruthy();
      expect(riga?.versato).toBe(vista?.totali.versato);
      expect(riga?.restituito).toBe(vista?.totali.restituito);
      expect(riga?.inCorso).toBe(vista?.totali.capitaleInCorso);
      // Le posizioni contate sono le firmate: le bozze stanno a parte, mai tolte due volte.
      expect(riga?.posizioni).toBe(vista?.firmate.length);
      expect(riga?.bozze).toBe(vista?.bozze.length);
    }
  });

  it("filtri: categoria, da firmare, ricerca a parole", async () => {
    const soci = await elencoPersone(socio, { categoria: "socio", perPagina: 100 });
    expect(soci.righe.map((r) => r.id)).toContain(CONTATTI.socio);
    expect(soci.righe.map((r) => r.id)).not.toContain(CONTATTI.investitore);
    const daFirmare = await elencoPersone(socio, { stato: "da_firmare", perPagina: 100 });
    expect(daFirmare.righe.map((r) => r.id)).toContain(CONTATTI.investitore);
    expect(daFirmare.righe.every((r) => r.bozze > 0)).toBe(true);
    const cercata = await elencoPersone(socio, { ricerca: "investitrice due" });
    expect(cercata.righe.map((r) => r.id)).toEqual([CONTATTI.investitore2]);
  });

  it("il quadro conta bozze e persone con capitale", async () => {
    const quadro = await quadroScadenze(socio, oggi);
    expect(quadro.daFirmare).toBeGreaterThanOrEqual(1);
    expect(quadro.personeConCapitale).toBeGreaterThanOrEqual(3);
  });

  it("per operazione: una riga per operazione, con le somme del suo rendiconto", async () => {
    const righe = await elencoOperazioni(socio, { stato: "tutte" });
    expect(righe.map((r) => r.id)).toEqual(expect.arrayContaining([OPERAZIONI.o1, OPERAZIONI.o2]));
    const o2 = righe.find((r) => r.id === OPERAZIONI.o2);
    const rendiconto = await rendicontoOperazione(socio, OPERAZIONI.o2);
    expect(o2?.versato).toBe(rendiconto?.totali.versato);
    expect(o2?.bozze).toBe(rendiconto?.posizioni.filter((p) => p.posizione.stato === "bozza").length);
    expect(o2?.codice).toBe(await codiceOperazione(OPERAZIONI.o2));
    const cercata = await elencoOperazioni(socio, { stato: "tutte", ricerca: o2?.codice ?? "" });
    expect(cercata.map((r) => r.id)).toEqual([OPERAZIONI.o2]);
  });

  it("investitori ed esclusi non hanno elenchi, quadro, calendario né opzioni", async () => {
    for (const [, chi] of [["investitore", investitore] as const, ["investitrice", investitrice] as const, ...ESCLUSI]) {
      expect((await elencoPersone(chi)).totale).toBe(0);
      expect(await elencoOperazioni(chi, { stato: "tutte" })).toEqual([]);
      expect((await calendario(chi, { stato: "tutti" })).righe).toEqual([]);
      expect((await quadroScadenze(chi, oggi)).daFirmare).toBe(0);
      expect(await opzioniPosizione(chi)).toEqual({ persone: [], operazioni: [] });
      expect(await rendicontoOperazione(chi, OPERAZIONI.o1)).toBeNull();
    }
  });

  it("le opzioni del modulo: soci e investitori, operazioni non chiuse", async () => {
    const opzioni = await opzioniPosizione(socio);
    expect(opzioni.persone.map((p) => p.id)).toEqual(expect.arrayContaining([CONTATTI.socio, CONTATTI.investitore, CONTATTI.investitore2]));
    expect(opzioni.persone.map((p) => p.id)).not.toContain(CONTATTI.impresa);
    expect(opzioni.operazioni.map((o) => o.id)).toEqual(expect.arrayContaining([OPERAZIONI.o1, OPERAZIONI.o2]));
  });
});

// ─── Vista di gruppo ─────────────────────────────────────────────────────────────────────────

describe("vista di gruppo: le operazioni di una persona, una per una", () => {
  beforeAll(async () => {
    // Le note interne stanno in tabelle loro, solo per gli interni (migrazione 0019).
    await comeEConferma(
      pg,
      "admin",
      "insert into public.posizioni_note (id, testo) values ($1, 'Nota interna finta') on conflict (id) do update set testo = excluded.testo",
      [POSIZIONI.investitoreO1],
    );
    await comeEConferma(
      pg,
      "admin",
      `insert into public.flussi_note (id, testo)
       select f.id, 'Sollecito finto' from public.flussi f where f.posizione_id = $1 and f.tipo = 'versamento'
       on conflict (id) do update set testo = excluded.testo`,
      [POSIZIONI.investitoreO1],
    );
  });

  it("il socio vede firmate e bozze; i totali sono la somma delle posizioni firmate", async () => {
    const vista = await vistaDiGruppo(socio, CONTATTI.investitore);
    expect(vista?.persona.nome).toBe("Investitore Uno Esempio");
    expect(vista?.persona.haAccesso).toBe(true);
    expect(vista?.firmate.map((p) => p.posizione.id)).toContain(POSIZIONI.investitoreO1);
    expect(vista?.bozze.map((p) => p.posizione.id)).toEqual([POSIZIONI.investitoreBozzaO2]);
    const firmate = vista?.firmate ?? [];
    const somma = (campo: "versato" | "restituito" | "ricevuto" | "capitaleInCorso") =>
      Math.round(firmate.reduce((t, p) => t + p.rendiconto[campo] * 100, 0)) / 100;
    expect(vista?.totali.versato).toBe(somma("versato"));
    expect(vista?.totali.ricevuto).toBe(somma("ricevuto"));
    expect(vista?.totali.capitaleInCorso).toBe(somma("capitaleInCorso"));
    const o1 = vista?.firmate.find((p) => p.posizione.id === POSIZIONI.investitoreO1);
    expect(o1?.posizione.note).toBe("Nota interna finta");
    expect(o1?.flussi.find((f) => f.tipo === "versamento")?.note).toBe("Sollecito finto");
  });

  it("l'investitore vede solo sé stesso, senza bozze e senza note interne", async () => {
    const vista = await vistaDiGruppo(investitore, CONTATTI.investitore);
    expect(vista?.persona.nome).toBe(investitore.nome);
    expect(vista?.bozze).toEqual([]);
    const ids = vista?.firmate.map((p) => p.posizione.id) ?? [];
    expect(ids).toContain(POSIZIONI.investitoreO1);
    expect(ids).not.toContain(POSIZIONI.investitoreBozzaO2);
    expect(ids).not.toContain(POSIZIONI.investitore2O2);
    const o1 = vista?.firmate.find((p) => p.posizione.id === POSIZIONI.investitoreO1);
    expect(o1?.posizione.note).toBeNull();
    expect(o1?.flussi.every((f) => f.note === null)).toBe(true);
    expect(o1?.posizione.operazioneCodice).toBe(await codiceOperazione(OPERAZIONI.o1));
  });

  it("lo storico della posizione comprende la sua nota interna, solo per gli interni", async () => {
    const voci = await storicoDi(socio, ["posizioni", "posizioni_note"], POSIZIONI.investitoreO1);
    const cambio = voci.flatMap((v) => v.cambi).find((c) => c.campo === "testo");
    // Il testo delle note parla della persona: nel registro è «***» (0024), resta che è cambiato.
    expect(cambio).toEqual({ campo: "testo", prima: "***", dopo: "***" });
    expect(await storicoDi(investitore, ["posizioni", "posizioni_note"], POSIZIONI.investitoreO1)).toEqual([]);
  });

  it("un investitore che chiede l'id di un altro non riceve niente", async () => {
    expect(await vistaDiGruppo(investitore, CONTATTI.investitore2)).toBeNull();
    expect(await vistaDiGruppo(investitrice, CONTATTI.investitore)).toBeNull();
    expect(await schedaPosizione(investitore, POSIZIONI.investitore2O2)).toBeNull();
    expect(await schedaPosizione(investitrice, POSIZIONI.investitoreO1)).toBeNull();
    expect(await schedaPosizione(investitore, POSIZIONI.investitoreBozzaO2)).toBeNull();
    expect((await stimePosizione(investitore, POSIZIONI.investitore2O2)).storico).toEqual([]);
  });

  it("gli esclusi non vedono nessuna persona né posizione", async () => {
    for (const [, chi] of ESCLUSI) {
      expect(await vistaDiGruppo(chi, CONTATTI.investitore)).toBeNull();
      expect(await schedaPosizione(chi, POSIZIONI.investitoreO1)).toBeNull();
    }
  });

  it("un id malformato non arriva al database", async () => {
    expect(await vistaDiGruppo(socio, "non-un-id")).toBeNull();
    expect(await schedaPosizione(socio, "1; drop table posizioni")).toBeNull();
  });
});

// ─── Posizioni: formule e permessi ───────────────────────────────────────────────────────────

describe("posizioni: tre formule, campi coerenti, chi scrive", () => {
  it("un prestito nuovo nasce in bozza, con scadenza e piano dal motore dei conti", async () => {
    const id = await creaPosizione(
      socio,
      dati({
        operazioneId: OPERAZIONI.o2,
        contattoId: CONTATTI.agente,
        formula: "prestito",
        capitale: 12000,
        tassoAnnuo: 0.05,
        periodicitaInteressi: "trimestrale",
        dataInizio: "2025-02-28",
        durataMesi: 6,
        quotaUtile: 0.3,
      }),
    );
    const scheda = await schedaPosizione(socio, id);
    expect(scheda?.posizione.stato).toBe("bozza");
    expect(scheda?.posizione.scadenza).toBe("2025-08-28");
    // La quota scritta per sbaglio su un prestito non si salva.
    expect(scheda?.posizione.quotaUtile).toBeNull();
    expect(scheda?.pianoPosizione.piano).toEqual(
      pianoPrestito({ capitale: 12000, tassoAnnuo: 0.05, dataInizio: "2025-02-28", mesi: 6, interessi: "trimestrale" }),
    );
    expect(scheda?.pianoPosizione.piano?.totaleInteressi).toBe(300);
  });

  it("quota dell'utile e per suo conto: servono quota o compenso, uno solo", async () => {
    const base = { operazioneId: OPERAZIONI.o1, contattoId: CONTATTI.partner, capitale: 10000 };
    await expect(creaPosizione(socio, dati({ ...base, formula: "quota_utile" }))).rejects.toMatchObject({ codice: "regola" });
    await expect(creaPosizione(socio, dati({ ...base, formula: "conto_investitore" }))).rejects.toMatchObject({ codice: "regola" });
    await expect(
      creaPosizione(socio, dati({ ...base, formula: "conto_investitore", compensoPercentuale: 0.2, compensoFisso: 1000 })),
    ).rejects.toMatchObject({ codice: "regola" });
    await expect(creaPosizione(socio, dati({ ...base, formula: "prestito" }))).rejects.toMatchObject({ codice: "regola" });
    await expect(creaPosizione(socio, dati({ ...base, formula: "quota_utile", quotaUtile: 0.1, durataMesi: 12 }))).rejects.toMatchObject({
      codice: "regola",
      message: expect.stringContaining("data di inizio"),
    });
    const id = await creaPosizione(socio, dati({ ...base, formula: "conto_investitore", compensoPercentuale: 0.2, tassoAnnuo: 0.07 }));
    const [riga] = await leggi<{ compenso: number; tasso: number | null; periodicita: string | null }>(
      "select compenso_percentuale::float8 as compenso, tasso_annuo::float8 as tasso, periodicita_interessi as periodicita from public.posizioni where id = $1",
      [id],
    );
    expect(riga).toEqual({ compenso: 0.2, tasso: null, periodicita: null });
  });

  it("una sola posizione per persona, operazione e formula: il doppione si dice in chiaro", async () => {
    const base = dati({ operazioneId: OPERAZIONI.o2, contattoId: CONTATTI.partner, formula: "quota_utile", capitale: 5000, quotaUtile: 0.1 });
    await creaPosizione(socio, base);
    await expect(creaPosizione(socio, base)).rejects.toMatchObject({ codice: "doppione", message: expect.stringContaining("già una posizione") });
  });

  it("cambiando formula, i campi dell'altra formula si svuotano", async () => {
    const id = await creaPosizione(
      admin,
      dati({ operazioneId: OPERAZIONI.o1, contattoId: CONTATTI.delegato, formula: "prestito", capitale: 8000, tassoAnnuo: 0.04, periodicitaInteressi: "annuale" }),
    );
    await modificaPosizione(admin, id, { ...dati({ operazioneId: "", contattoId: "", formula: "quota_utile", capitale: 9000, quotaUtile: 0.15 }) });
    const [riga] = await leggi<{ formula: string; capitale: number; tasso: number | null; periodicita: string | null; quota: number }>(
      "select formula, capitale::float8 as capitale, tasso_annuo::float8 as tasso, periodicita_interessi as periodicita, quota_utile::float8 as quota from public.posizioni where id = $1",
      [id],
    );
    expect(riga).toEqual({ formula: "quota_utile", capitale: 9000, tasso: null, periodicita: null, quota: 0.15 });
  });

  it("investitori ed esclusi non creano né modificano posizioni", async () => {
    const nuova = dati({ operazioneId: OPERAZIONI.o1, contattoId: CONTATTI.investitore, formula: "prestito", capitale: 1000, tassoAnnuo: 0.05 });
    await expect(creaPosizione(investitore, nuova)).rejects.toMatchObject({ codice: "permesso" });
    await expect(creaPosizione(utenteDiProva("socio", { aal: "aal1" }), nuova)).rejects.toMatchObject({ codice: "permesso" });
    await expect(creaPosizione(utenteDiProva("tecnico"), nuova)).rejects.toMatchObject({ codice: "permesso" });
    const modifica = dati({ operazioneId: "", contattoId: "", formula: "quota_utile", capitale: 1, quotaUtile: 1 });
    await expect(modificaPosizione(investitore, POSIZIONI.investitoreO1, modifica)).rejects.toMatchObject({ codice: "non_trovato" });
    await expect(modificaPosizione(utenteDiProva("admin", { aal: "aal1" }), POSIZIONI.investitoreO1, modifica)).rejects.toMatchObject({
      codice: "non_trovato",
    });
  });

  it("il database tiene i vincoli: periodicità solo nei prestiti, niente ritorno in bozza", async () => {
    const periodicita = await come(pg, "socio", "update public.posizioni set periodicita_interessi = 'annuale' where id = $1", [
      POSIZIONI.investitoreO1,
    ]);
    expect(periodicita.codice).toBe("23514");
    const bozza = await come(pg, "socio", "update public.posizioni set stato = 'bozza' where id = $1", [POSIZIONI.investitoreO1]);
    expect(bozza.codice).toBe("22023");
  });

  it("stato: rimborsata, chiusa, di nuovo attiva; una bozza no", async () => {
    const id = await creaPosizione(socio, dati({ operazioneId: OPERAZIONI.o1, contattoId: CONTATTI.agente, formula: "quota_utile", capitale: 3000, quotaUtile: 0.05 }));
    await expect(cambiaStatoPosizione(socio, id, "chiusa")).rejects.toMatchObject({ codice: "regola" });
    await expect(cambiaStatoPosizione(investitore, POSIZIONI.investitoreO1, "chiusa")).rejects.toMatchObject({ codice: "non_trovato" });
    await expect(cambiaStatoPosizione(investitrice, POSIZIONI.investitoreO1, "chiusa")).rejects.toMatchObject({ codice: "non_trovato" });
    await cambiaStatoPosizione(socio, POSIZIONI.investitoreO1, "rimborsata");
    expect((await schedaPosizione(socio, POSIZIONI.investitoreO1))?.posizione.stato).toBe("rimborsata");
    await cambiaStatoPosizione(socio, POSIZIONI.investitoreO1, "attiva");
    expect((await schedaPosizione(socio, POSIZIONI.investitoreO1))?.posizione.stato).toBe("attiva");
  });

  it("si cancella solo una bozza, anche con una stima all'avvio già scritta", async () => {
    const id = await creaPosizione(socio, dati({ operazioneId: OPERAZIONI.o2, contattoId: CONTATTI.delegato, formula: "prestito", capitale: 2000, tassoAnnuo: 0.05 }));
    await aggiungiFlusso(socio, id, { tipo: "versamento", dataPrevista: "2025-05-01", importoPrevisto: 2000 });
    await comeEConferma(
      pg,
      "socio",
      "insert into public.stime_posizioni (posizione_id, voce, valore_peggiore, valore_target, avvio) values ($1, 'rimborso', '2000.00', '2000.00', true)",
      [id],
    );
    await expect(eliminaPosizione(investitore, id)).rejects.toMatchObject({ codice: "non_trovato" });
    await eliminaPosizione(socio, id);
    expect(await leggi("select 1 from public.posizioni where id = $1", [id])).toEqual([]);
    expect(await leggi("select 1 from public.flussi where posizione_id = $1", [id])).toEqual([]);
    expect(await leggi("select 1 from public.stime_posizioni where posizione_id = $1", [id])).toEqual([]);
    await expect(eliminaPosizione(socio, POSIZIONI.investitoreO1)).rejects.toMatchObject({ codice: "regola" });
  });

  it("firmata, la formula resta quella del contratto; il contratto è un documento «contratto» della persona o dell'operazione", async () => {
    await expect(
      modificaPosizione(socio, POSIZIONI.investitoreO1, dati({ operazioneId: "", contattoId: "", formula: "prestito", capitale: 60000, tassoAnnuo: 0.05 })),
    ).rejects.toMatchObject({ codice: "regola", message: expect.stringContaining("formula") });
    expect((await schedaPosizione(socio, POSIZIONI.investitoreO1))?.posizione.formula).toBe("quota_utile");

    const documento = async (titolo: string, tipo: string, legame: { contatto?: string; operazione?: string }): Promise<string> => {
      const esito = await comeEConferma(
        pg,
        "servizio",
        `insert into public.documenti (titolo, tipo, percorso, nome_file, mime, dimensione, impronta, operazione_id, contatto_id)
         values ($1, $2, $3, 'prova.pdf', 'application/pdf', 1000, repeat('9', 64), $4, $5) returning id`,
        [titolo, tipo, `prove/investitori/${titolo.toLowerCase().replace(/[^a-z]+/g, "-")}.pdf`, legame.operazione ?? null, legame.contatto ?? null],
      );
      const [riga] = esito.rows as { id: string }[];
      if (!riga) throw new Error("documento non scritto");
      return riga.id;
    };
    const dellaPersona = await documento("Contratto Prova della persona", "contratto", { contatto: CONTATTI.agente });
    const dellOperazione = await documento("Contratto Prova dell'operazione", "contratto", { operazione: OPERAZIONI.o2 });
    const diUnAltro = await documento("Contratto Prova di un altro", "contratto", { contatto: CONTATTI.partner, operazione: OPERAZIONI.o1 });
    const ricevuta = await documento("Ricevuta Prova della persona", "ricevuta", { contatto: CONTATTI.agente });

    const base = dati({ operazioneId: OPERAZIONI.o2, contattoId: CONTATTI.agente, formula: "quota_utile", capitale: 7000, quotaUtile: 0.05 });
    await expect(creaPosizione(socio, { ...base, contrattoId: diUnAltro })).rejects.toMatchObject({
      codice: "regola",
      message: expect.stringContaining("contratto"),
    });
    await expect(creaPosizione(socio, { ...base, contrattoId: "non-un-id" })).rejects.toMatchObject({ codice: "regola" });
    const id = await creaPosizione(socio, { ...base, contrattoId: dellaPersona });
    await expect(modificaPosizione(socio, id, { ...base, contrattoId: ricevuta })).rejects.toMatchObject({ codice: "regola" });
    await expect(modificaPosizione(socio, id, { ...base, contrattoId: diUnAltro })).rejects.toMatchObject({ codice: "regola" });
    await modificaPosizione(socio, id, { ...base, contrattoId: dellOperazione });
    expect((await schedaPosizione(socio, id))?.posizione.contrattoId).toBe(dellOperazione);
    // In bozza la formula si può ancora cambiare; l'investitore non modifica nemmeno la sua.
    await modificaPosizione(socio, id, { ...base, formula: "conto_investitore", compensoPercentuale: 0.1, contrattoId: dellOperazione });
    await expect(
      modificaPosizione(investitore, POSIZIONI.investitoreO1, dati({ operazioneId: "", contattoId: "", formula: "prestito", capitale: 1, tassoAnnuo: 0.05 })),
    ).rejects.toMatchObject({ codice: "non_trovato" });
  });
});

// ─── Firma e stime ───────────────────────────────────────────────────────────────────────────

describe("firma e stime: sempre peggiore e target, all'avvio ferme", () => {
  let prestito: string;
  const STIME_PRESTITO: NuovaStima[] = [
    { voce: "interessi_da_ricevere", peggiore: "2400.00", target: "2400.00" },
    { voce: "rimborso", peggiore: "20000.00", target: "20000.00" },
    { voce: "rientro", peggiore: `${annoScorso + 2}-03`, target: `${annoScorso + 2}-03` },
    { voce: "durata", peggiore: "24", target: "24" },
  ];

  beforeAll(async () => {
    prestito = await creaPosizione(
      socio,
      dati({
        operazioneId: OPERAZIONI.o1,
        contattoId: CONTATTI.investitore2,
        formula: "prestito",
        capitale: 20000,
        tassoAnnuo: 0.06,
        periodicitaInteressi: "semestrale",
        dataInizio: `${annoScorso}-03-15`,
        durataMesi: 24,
      }),
    );
  });

  it("la bozza non la vede l'investitrice; le stime di una bozza neppure", async () => {
    expect(await schedaPosizione(investitrice, prestito)).toBeNull();
    await comeEConferma(
      pg,
      "socio",
      "insert into public.stime_posizioni (posizione_id, voce, valore_peggiore, valore_target, avvio) values ($1, 'rimborso', '10000.00', '10000.00', true)",
      [POSIZIONI.investitoreBozzaO2],
    );
    expect((await stimePosizione(socio, POSIZIONI.investitoreBozzaO2)).storico).toHaveLength(1);
    expect((await stimePosizione(investitore, POSIZIONI.investitoreBozzaO2)).storico).toEqual([]);
    const diretta = await come<{ n: number }>(pg, "investitore", "select count(*)::int as n from public.stime_posizioni where posizione_id = $1", [
      POSIZIONI.investitoreBozzaO2,
    ]);
    expect(diretta.righe[0]?.n).toBe(0);
  });

  it("il database non accetta una stima col solo target, di tipo sbagliato o con il peggiore migliore", async () => {
    const soloTarget = await come(pg, "socio", "insert into public.stime_posizioni (posizione_id, voce, valore_target) values ($1, 'utile', '1000')", [
      POSIZIONI.investitoreO1,
    ]);
    expect(soloTarget.codice).toBe("23502");
    const sbagliate: [string, string, string][] = [
      ["durata", "diciotto", "18"],
      ["rientro", "2027-13", "2027-06"],
      ["rientro", `2027-01`, "2027-06"],
      ["durata", "12", "18"],
      ["utile", "9000", "5000"],
      ["rimborso", "-1", "10"],
      ["interessi_da_ricevere", "10.123", "11"],
    ];
    for (const [voce, peggiore, target] of sbagliate) {
      const esito = await come(
        pg,
        "socio",
        "insert into public.stime_posizioni (posizione_id, voce, valore_peggiore, valore_target) values ($1, $2, $3, $4)",
        [POSIZIONI.investitoreO1, voce, peggiore, target],
      );
      expect(esito.codice, `${voce} ${peggiore} ${target}`).toBe("23514");
    }
    const perditaPossibile = await come(
      pg,
      "socio",
      "insert into public.stime_posizioni (posizione_id, voce, valore_peggiore, valore_target) values ($1, 'utile', '-2000', '3000')",
      [POSIZIONI.investitoreO1],
    );
    expect(perditaPossibile.errore).toBeNull();
  });

  it("alla firma servono tutte le voci della formula, e solo quelle", async () => {
    await expect(firmaPosizione(socio, prestito, { dataFirma: oggi, stime: STIME_PRESTITO.slice(0, 2), nota: null })).rejects.toMatchObject({
      codice: "regola",
      message: expect.stringContaining("mese del rientro del capitale"),
    });
    await expect(
      firmaPosizione(socio, prestito, { dataFirma: oggi, stime: [...STIME_PRESTITO, { voce: "utile", peggiore: "1", target: "2" }], nota: null }),
    ).rejects.toMatchObject({ codice: "regola" });
    await expect(
      firmaPosizione(socio, prestito, { dataFirma: "2999-01-01", stime: STIME_PRESTITO, nota: null }),
    ).rejects.toMatchObject({ codice: "regola" });
    await expect(firmaPosizione(investitrice, prestito, { dataFirma: oggi, stime: STIME_PRESTITO, nota: null })).rejects.toMatchObject({
      codice: "non_trovato",
    });
    expect((await schedaPosizione(socio, prestito))?.posizione.stato).toBe("bozza");
    expect((await stimePosizione(socio, prestito)).storico).toEqual([]);
  });

  it("la firma scrive la stima all'avvio e rende la posizione visibile all'investitrice", async () => {
    await firmaPosizione(socio, prestito, { dataFirma: `${annoScorso}-03-10`, stime: STIME_PRESTITO, nota: "Stima del contratto" });
    const scheda = await schedaPosizione(investitrice, prestito);
    expect(scheda?.posizione.stato).toBe("attiva");
    expect(scheda?.posizione.dataInizio).toBe(`${annoScorso}-03-15`);
    expect(Object.keys(scheda?.stimeAvvio ?? {}).sort()).toEqual(["durata", "interessi_da_ricevere", "rientro", "rimborso"]);
    expect(scheda?.stimeAvvio.interessi_da_ricevere?.peggiore).toBe("2400.00");
    expect(scheda?.stimeAvvio.interessi_da_ricevere?.nota).toBe("Stima del contratto");
    // Chi l'ha scritta lo vedono solo gli interni.
    expect(scheda?.stimeAvvio.rimborso?.scrittaDa).toBeNull();
    expect((await schedaPosizione(socio, prestito))?.stimeAvvio.rimborso?.scrittaDa).toBe("Socio Esempio");
    // L'altro investitore no.
    expect(await schedaPosizione(investitore, prestito)).toBeNull();
    expect((await stimePosizione(investitore, prestito)).storico).toEqual([]);
    await expect(firmaPosizione(socio, prestito, { dataFirma: oggi, stime: STIME_PRESTITO, nota: null })).rejects.toMatchObject({ codice: "regola" });
  });

  it("dopo la firma la stima all'avvio non si scrive più; nessuna stima si modifica o si cancella", async () => {
    const avvio = await come(
      pg,
      "socio",
      "insert into public.stime_posizioni (posizione_id, voce, valore_peggiore, valore_target, avvio) values ($1, 'durata', '30', '24', true)",
      [prestito],
    );
    expect(avvio.codice).toBe("22023");
    expect((await come(pg, "admin", "update public.stime_posizioni set valore_target = '1' where posizione_id = $1", [prestito])).codice).toBe("42501");
    expect((await come(pg, "admin", "delete from public.stime_posizioni where posizione_id = $1", [prestito])).codice).toBe("42501");
    const investitriceScrive = await come(
      pg,
      "investitore2",
      "insert into public.stime_posizioni (posizione_id, voce, valore_peggiore, valore_target) values ($1, 'durata', '30', '24')",
      [prestito],
    );
    expect(investitriceScrive.codice).toBe("42501");
  });

  it("aggiornare le stime aggiunge righe: quella in vigore è l'ultima, l'avvio resta, lo storico cresce", async () => {
    const voci = await aggiornaStime(socio, prestito, {
      validaDal: oggi,
      stime: [{ voce: "interessi_da_ricevere", peggiore: "1500.00", target: "1800.00" }],
      nota: "Rendiconto di prova",
    });
    expect(voci).toBe(1);
    const stime = await stimePosizione(investitrice, prestito);
    expect(stime.inVigore.interessi_da_ricevere?.peggiore).toBe("1500.00");
    expect(stime.inVigore.interessi_da_ricevere?.target).toBe("1800.00");
    expect(stime.inVigore.durata?.target).toBe("24");
    expect(stime.avvio.interessi_da_ricevere?.peggiore).toBe("2400.00");
    expect(stime.storico).toHaveLength(5);
    await expect(
      aggiornaStime(socio, prestito, { validaDal: oggi, stime: [{ voce: "utile", peggiore: "1", target: "2" }], nota: null }),
    ).rejects.toMatchObject({ codice: "regola" });
    await expect(aggiornaStime(socio, prestito, { validaDal: oggi, stime: [], nota: null })).rejects.toMatchObject({ codice: "regola" });
    await expect(
      aggiornaStime(socio, POSIZIONI.investitoreBozzaO2, { validaDal: oggi, stime: [{ voce: "rimborso", peggiore: "1", target: "1" }], nota: null }),
    ).rejects.toMatchObject({ codice: "regola" });
    await expect(
      aggiornaStime(investitrice, prestito, { validaDal: oggi, stime: [{ voce: "durata", peggiore: "30", target: "24" }], nota: null }),
    ).rejects.toMatchObject({ codice: "permesso" });
    await expect(
      aggiornaStime(utenteDiProva("socio", { aal: "aal1" }), prestito, {
        validaDal: oggi,
        stime: [{ voce: "durata", peggiore: "30", target: "24" }],
        nota: null,
      }),
    ).rejects.toMatchObject({ codice: "non_trovato" });
  });

  it("ogni stima scritta finisce nel registro", async () => {
    const righe = await leggi<{ n: number }>(
      "select count(*)::int as n from public.registro where tabella = 'stime_posizioni' and azione = 'inserimento' and dopo->>'posizione_id' = $1",
      [prestito],
    );
    expect(righe[0]?.n).toBe(5);
  });

  it("la previsione segue le stime; senza stime, il contratto del motore dei conti", async () => {
    const conStime = await schedaPosizione(socio, prestito);
    expect(conStime?.previsione?.fonte).toBe("stime");
    expect(conStime?.previsione?.peggiore?.guadagno).toBe(1500);
    expect(conStime?.previsione?.target?.rendimento).toEqual(rendimentoDaImporti(20000, 21800, 24));
    const senzaStime = await schedaPosizione(socio, POSIZIONI.investitore2O2);
    // Il prestito dei dati di prova non ha date: niente durata, niente previsione inventata.
    expect(senzaStime?.previsione).toBeNull();
  });
});

// ─── Flussi e calendario ─────────────────────────────────────────────────────────────────────

describe("flussi e calendario dei pagamenti", () => {
  let prestito: string;

  beforeAll(async () => {
    prestito = await creaPosizione(
      socio,
      dati({
        operazioneId: OPERAZIONI.o1,
        contattoId: CONTATTI.investitore,
        formula: "prestito",
        capitale: 10000,
        tassoAnnuo: 0.08,
        periodicitaInteressi: "annuale",
        dataInizio: `${annoScorso - 1}-06-01`,
        durataMesi: 24,
      }),
    );
  });

  it("su una bozza si preparano i flussi ma non si registrano pagamenti", async () => {
    expect(await generaFlussiDalPiano(socio, prestito)).toBe(4);
    await expect(generaFlussiDalPiano(socio, prestito)).rejects.toMatchObject({ codice: "regola" });
    const scheda = await schedaPosizione(socio, prestito);
    const tipi = scheda?.flussi.map((f) => [f.tipo, f.dataPrevista, f.importoPrevisto]);
    expect(tipi).toEqual([
      ["versamento", `${annoScorso - 1}-06-01`, 10000],
      ["interessi", `${annoScorso}-06-01`, 800],
      ["interessi", `${annoScorso + 1}-06-01`, 800],
      ["rimborso_capitale", `${annoScorso + 1}-06-01`, 10000],
    ]);
    const versamento = scheda?.flussi[0]?.id ?? "";
    await expect(segnaFlussoFatto(socio, versamento, { data: `${annoScorso - 1}-06-01`, importo: 10000 })).rejects.toMatchObject({
      codice: "regola",
      message: expect.stringContaining("Prima si firma"),
    });
    await expect(
      aggiungiFlusso(socio, prestito, { tipo: "interessi", dataPrevista: "2025-01-01", importoPrevisto: 10, fatto: { data: "2025-01-01", importo: 10 } }),
    ).rejects.toMatchObject({ codice: "regola" });
  });

  it("i tipi di flusso hanno senso per la formula", async () => {
    await expect(aggiungiFlusso(socio, prestito, { tipo: "distribuzione_utile", dataPrevista: "2025-01-01", importoPrevisto: 10 })).rejects.toMatchObject({
      codice: "regola",
    });
    await expect(aggiungiFlusso(socio, POSIZIONI.investitoreO1, { tipo: "interessi", dataPrevista: "2025-01-01", importoPrevisto: 10 })).rejects.toMatchObject({
      codice: "regola",
    });
  });

  it("dopo la firma si segnano i pagamenti: data vera, mai futura; si annullano e si correggono", async () => {
    await firmaPosizione(socio, prestito, {
      dataFirma: `${annoScorso - 1}-05-20`,
      stime: [
        { voce: "interessi_da_ricevere", peggiore: "1600.00", target: "1600.00" },
        { voce: "rimborso", peggiore: "10000.00", target: "10000.00" },
        { voce: "rientro", peggiore: `${annoScorso + 1}-06`, target: `${annoScorso + 1}-06` },
        { voce: "durata", peggiore: "24", target: "24" },
      ],
      nota: null,
    });
    const flussi = (await schedaPosizione(socio, prestito))?.flussi ?? [];
    const [versamento, primiInteressi, , rimborso] = flussi;
    expect(versamento && primiInteressi && rimborso).toBeTruthy();
    await expect(segnaFlussoFatto(socio, versamento?.id ?? "", { data: "2999-01-01", importo: 10000 })).rejects.toMatchObject({ codice: "regola" });
    expect(await segnaFlussoFatto(socio, versamento?.id ?? "", { data: `${annoScorso - 1}-06-03`, importo: 10000 })).toBe(prestito);
    expect(await segnaFlussoFattoOggi(admin, primiInteressi?.id ?? "")).toBe(prestito);
    await expect(segnaFlussoFattoOggi(admin, primiInteressi?.id ?? "")).rejects.toMatchObject({ codice: "regola" });

    let scheda = await schedaPosizione(socio, prestito);
    expect(scheda?.rendiconto.versato).toBe(10000);
    expect(scheda?.rendiconto.interessi).toBe(800);
    expect(scheda?.rendiconto.capitaleInCorso).toBe(10000);
    expect(scheda?.rendiconto.daRicevere).toBe(10800);
    expect(scheda?.flussi.find((f) => f.id === primiInteressi?.id)?.dataEffettiva).toBe(oggi);

    await expect(modificaFlusso(socio, primiInteressi?.id ?? "", { tipo: "interessi", dataPrevista: "2025-01-01", importoPrevisto: 1 })).rejects.toMatchObject({
      codice: "regola",
    });
    await expect(eliminaFlusso(socio, primiInteressi?.id ?? "")).rejects.toMatchObject({ codice: "regola" });
    expect(await annullaFlussoFatto(socio, primiInteressi?.id ?? "")).toBe(prestito);
    await expect(annullaFlussoFatto(socio, primiInteressi?.id ?? "")).rejects.toMatchObject({ codice: "regola" });
    expect(await modificaFlusso(socio, primiInteressi?.id ?? "", { tipo: "interessi", dataPrevista: `${annoScorso}-06-05`, importoPrevisto: 790, note: "Spostata" })).toBe(
      prestito,
    );
    scheda = await schedaPosizione(socio, prestito);
    const corretto = scheda?.flussi.find((f) => f.id === primiInteressi?.id);
    expect(corretto).toMatchObject({ dataPrevista: `${annoScorso}-06-05`, importoPrevisto: 790, dataEffettiva: null, note: "Spostata" });

    const extra = await aggiungiFlusso(socio, prestito, {
      tipo: "interessi",
      dataPrevista: `${annoScorso}-01-10`,
      importoPrevisto: 20,
      fatto: { data: `${annoScorso}-01-12`, importo: 20 },
    });
    expect((await schedaFlusso(socio, extra))?.flusso).toMatchObject({ dataEffettiva: `${annoScorso}-01-12`, importoEffettivo: 20 });
    expect(await eliminaFlusso(socio, rimborso?.id ?? "")).toBe(prestito);
  });

  it("un pagamento già segnato non si riscrive: prima si annulla", async () => {
    const versamento = (await schedaPosizione(socio, prestito))?.flussi.find((f) => f.tipo === "versamento");
    expect(versamento?.dataEffettiva).toBe(`${annoScorso - 1}-06-03`);
    const id = versamento?.id ?? "";
    // Una scheda aperta da prima o un doppio invio: il secondo «fatto» non tocca il primo.
    await expect(segnaFlussoFatto(socio, id, { data: `${annoScorso - 1}-07-01`, importo: 1 })).rejects.toMatchObject({
      codice: "regola",
      message: expect.stringContaining("prima annulla il pagamento"),
    });
    await expect(segnaFlussoFatto(admin, id, { data: `${annoScorso - 1}-07-01`, importo: 1 })).rejects.toMatchObject({ codice: "regola" });
    await expect(segnaFlussoFattoOggi(socio, id)).rejects.toMatchObject({ codice: "regola" });
    expect((await schedaFlusso(socio, id))?.flusso).toMatchObject({ dataEffettiva: `${annoScorso - 1}-06-03`, importoEffettivo: 10000 });
  });

  it("l'investitore legge i suoi flussi ma non li scrive; l'altra investitrice non li vede", async () => {
    const scheda = await schedaPosizione(investitore, prestito);
    expect(scheda?.flussi.length).toBeGreaterThan(0);
    const flusso = scheda?.flussi.find((f) => f.dataEffettiva === null);
    expect(flusso).toBeTruthy();
    await expect(segnaFlussoFatto(investitore, flusso?.id ?? "", { data: oggi, importo: 1 })).rejects.toMatchObject({ codice: "non_trovato" });
    await expect(eliminaFlusso(investitore, flusso?.id ?? "")).rejects.toMatchObject({ codice: "non_trovato" });
    await expect(aggiungiFlusso(investitore, prestito, { tipo: "interessi", dataPrevista: oggi, importoPrevisto: 1 })).rejects.toMatchObject({
      codice: "permesso",
    });
    expect(await schedaFlusso(investitrice, flusso?.id ?? "")).toBeNull();
    await expect(segnaFlussoFatto(investitrice, flusso?.id ?? "", { data: oggi, importo: 1 })).rejects.toMatchObject({ codice: "non_trovato" });
    for (const [, chi] of ESCLUSI) {
      expect(await schedaFlusso(chi, flusso?.id ?? "")).toBeNull();
      await expect(segnaFlussoFatto(chi, flusso?.id ?? "", { data: oggi, importo: 1 })).rejects.toMatchObject({ codice: "non_trovato" });
    }
  });

  it("il calendario: righe per data e somme per mese su tutto il filtro", async () => {
    const filtro = { contattoId: CONTATTI.investitore, operazioneId: OPERAZIONI.o1, oggi } as const;
    const daFare = await calendario(socio, { ...filtro, stato: "da_fare" });
    expect(daFare.righe.every((r) => r.flusso.dataEffettiva === null && r.contattoId === CONTATTI.investitore)).toBe(true);
    expect(daFare.righe.map((r) => r.data)).toEqual([...daFare.righe.map((r) => r.data)].sort());
    const tutti = await calendario(socio, { ...filtro, stato: "tutti" });
    const somma = (righe: typeof tutti.righe, tipi: string[]) =>
      Math.round(righe.filter((r) => tipi.includes(r.flusso.tipo)).reduce((t, r) => t + (r.flusso.importoEffettivo ?? r.flusso.importoPrevisto) * 100, 0)) / 100;
    for (const mese of tutti.mesi) {
      const delMese = tutti.righe.filter((r) => r.data.startsWith(mese.mese));
      expect(mese.numero).toBe(delMese.length);
      expect(mese.uscite).toBe(somma(delMese, ["rimborso_capitale", "interessi", "distribuzione_utile"]));
      expect(mese.entrate).toBe(somma(delMese, ["versamento"]));
      expect(mese.scaduti).toBe(delMese.filter((r) => r.flusso.dataEffettiva === null && r.flusso.dataPrevista < oggi).length);
    }
    const fatti = await calendario(socio, { ...filtro, stato: "fatti" });
    expect(fatti.righe.every((r) => r.flusso.dataEffettiva !== null)).toBe(true);
    expect(fatti.righe.map((r) => r.data)).toEqual([...fatti.righe.map((r) => r.data)].sort().reverse());
    const soloInteressi = await calendario(socio, { ...filtro, stato: "tutti", tipo: "interessi", dal: `${annoScorso}-01-01`, al: `${annoScorso}-12-31` });
    expect(soloInteressi.righe.every((r) => r.flusso.tipo === "interessi" && r.data.startsWith(String(annoScorso)))).toBe(true);
    expect(soloInteressi.totale).toBe(soloInteressi.righe.length);
  });

  it("la scheda di un flusso porta persona, operazione e formula", async () => {
    const [riga] = (await calendario(socio, { contattoId: CONTATTI.investitore, operazioneId: OPERAZIONI.o1, stato: "tutti" })).righe;
    const scheda = await schedaFlusso(socio, riga?.flusso.id ?? "");
    expect(scheda?.posizione.contattoNome).toBe("Investitore Uno Esempio");
    expect(scheda?.posizione.operazioneCodice).toBe(await codiceOperazione(OPERAZIONI.o1));
  });
});

// ─── Rendiconti coerenti col motore ──────────────────────────────────────────────────────────

describe("rendiconti per posizione, per persona e per operazione", () => {
  let quota: string;

  beforeAll(async () => {
    quota = await creaPosizione(
      socio,
      dati({ operazioneId: OPERAZIONI.o1, contattoId: CONTATTI.investitore2, formula: "quota_utile", capitale: 30000, quotaUtile: 0.2 }),
    );
    await firmaPosizione(socio, quota, {
      dataFirma: "2025-01-05",
      stime: [
        { voce: "utile", peggiore: "3000.00", target: "6000.00" },
        { voce: "rimborso", peggiore: "30000.00", target: "30000.00" },
        { voce: "rientro", peggiore: "2026-03", target: "2026-01" },
        { voce: "chiusura", peggiore: "2026-03", target: "2026-01" },
        { voce: "durata", peggiore: "14", target: "12" },
      ],
      nota: null,
    });
    await aggiungiFlusso(socio, quota, { tipo: "versamento", dataPrevista: "2025-01-10", importoPrevisto: 30000, fatto: { data: "2025-01-10", importo: 30000 } });
    await aggiungiFlusso(socio, quota, {
      tipo: "rimborso_capitale",
      dataPrevista: "2026-01-10",
      importoPrevisto: 30000,
      fatto: { data: "2026-01-10", importo: 30000 },
    });
    await aggiungiFlusso(socio, quota, {
      tipo: "distribuzione_utile",
      dataPrevista: "2026-01-10",
      importoPrevisto: 4000,
      fatto: { data: "2026-01-10", importo: 4500 },
    });
    await cambiaStatoPosizione(socio, quota, "chiusa");
  });

  it("una posizione chiusa: versato, restituito, utile, saldo e rendimento realizzato del motore", async () => {
    const scheda = await schedaPosizione(investitrice, quota);
    const r = scheda?.rendiconto;
    expect(r).toMatchObject({ versato: 30000, restituito: 30000, utile: 4500, interessi: 0, ricevuto: 34500, capitaleInCorso: 0, daRicevere: 0 });
    expect(r?.conclusa).toBe(true);
    expect(r?.mesi).toBe(12);
    expect(r?.rendimento).toEqual(rendimentoDaImporti(30000, 34500, 12));
    expect(r?.rendimento?.rendimento).toBeCloseTo(0.15, 10);
    expect(scheda?.stimeAvvio.utile?.target).toBe("6000.00");
  });

  it("un prestito senza stime: la previsione è quella del contratto (rendimentoPosizione)", async () => {
    const id = await creaPosizione(
      socio,
      dati({
        operazioneId: OPERAZIONI.o2,
        contattoId: CONTATTI.investitore2,
        formula: "conto_investitore",
        capitale: 40000,
        compensoPercentuale: 0.2,
      }),
    );
    expect((await schedaPosizione(socio, id))?.previsione).toBeNull();
    const prestito = await creaPosizione(
      socio,
      dati({
        operazioneId: OPERAZIONI.o2,
        contattoId: CONTATTI.partner,
        formula: "prestito",
        capitale: 15000,
        tassoAnnuo: 0.07,
        periodicitaInteressi: "scadenza",
        dataInizio: "2025-04-01",
        durataMesi: 18,
      }),
    );
    const previsione = (await schedaPosizione(socio, prestito))?.previsione;
    expect(previsione?.fonte).toBe("contratto");
    expect(previsione?.peggiore?.rendimento).toEqual(rendimentoPosizione({ formula: "prestito_fisso", capitale: 15000, tassoAnnuo: 0.07, mesi: 18 }));
    expect(previsione?.peggiore?.guadagno).toBe(1575);
  });

  it("la persona: i totali sono la somma delle sue posizioni, operazione per operazione", async () => {
    const vista = await vistaDiGruppo(investitrice, CONTATTI.investitore2);
    const firmate = vista?.firmate ?? [];
    expect(firmate.map((p) => p.posizione.id)).toContain(quota);
    expect(firmate.every((p) => p.posizione.contattoId === CONTATTI.investitore2)).toBe(true);
    const somma = (campo: "versato" | "restituito" | "utile" | "interessi") => Math.round(firmate.reduce((t, p) => t + p.rendiconto[campo] * 100, 0)) / 100;
    expect(vista?.totali).toMatchObject({ versato: somma("versato"), restituito: somma("restituito"), utile: somma("utile"), interessi: somma("interessi") });
    expect(vista?.totali.concluse).toBe(firmate.filter((p) => p.rendiconto.conclusa).length);
  });

  it("l'operazione: tutte le posizioni di quella operazione, con la somma delle firmate (solo interni)", async () => {
    const rendiconto = await rendicontoOperazione(socio, OPERAZIONI.o1);
    expect(rendiconto?.operazione.codice).toBe(await codiceOperazione(OPERAZIONI.o1));
    const ids = rendiconto?.posizioni.map((p) => p.posizione.id) ?? [];
    expect(ids).toEqual(expect.arrayContaining([POSIZIONI.socioO1, POSIZIONI.investitoreO1, quota]));
    expect(rendiconto?.posizioni.every((p) => p.posizione.operazioneId === OPERAZIONI.o1)).toBe(true);
    const firmate = rendiconto?.posizioni.filter((p) => p.posizione.stato !== "bozza") ?? [];
    expect(rendiconto?.totali.versato).toBe(Math.round(firmate.reduce((t, p) => t + p.rendiconto.versato * 100, 0)) / 100);
    expect(await rendicontoOperazione(investitrice, OPERAZIONI.o1)).toBeNull();
  });
});

// ─── Riepilogo annuale in PDF ────────────────────────────────────────────────────────────────

describe("riepilogo annuale in PDF", () => {
  let posizione: string;

  beforeAll(async () => {
    posizione = await creaPosizione(
      socio,
      dati({ operazioneId: OPERAZIONI.o2, contattoId: CONTATTI.investitore2, formula: "quota_utile", capitale: 25000, quotaUtile: 0.1 }),
    );
    await firmaPosizione(socio, posizione, {
      dataFirma: "2024-02-20",
      stime: [
        { voce: "utile", peggiore: "500.00", target: "1500.00" },
        { voce: "rimborso", peggiore: "25000.00", target: "25000.00" },
        { voce: "rientro", peggiore: "2025-06", target: "2025-02" },
        { voce: "chiusura", peggiore: "2025-06", target: "2025-02" },
        { voce: "durata", peggiore: "16", target: "12" },
      ],
      nota: null,
    });
    const fatto = (tipo: "versamento" | "rimborso_capitale" | "distribuzione_utile", data: string, importo: number) =>
      aggiungiFlusso(socio, posizione, { tipo, dataPrevista: data, importoPrevisto: importo, fatto: { data, importo } });
    await fatto("versamento", "2024-03-01", 25000);
    await fatto("distribuzione_utile", "2024-12-20", 1000);
    await fatto("rimborso_capitale", "2025-02-01", 25000);
  });

  it("i dati dell'anno: solo le posizioni della persona, dai flussi registrati", async () => {
    const dati2024 = await datiRiepilogoAnnuale(investitrice, CONTATTI.investitore2, 2024, oggi);
    expect(dati2024?.persona).toBe(investitrice.nome);
    expect(dati2024?.righe.map((r) => r.posizioneId)).toEqual([posizione]);
    expect(dati2024?.righe[0]).toMatchObject({ versato: 25000, utile: 1000, capitaleRientrato: 0, interessi: 0, capitaleInCorso: 25000 });
    expect(dati2024?.totali).toMatchObject({ versato: 25000, utile: 1000, capitaleInCorso: 25000 });
    expect(dati2024?.provvisorio).toBe(false);
    expect(dati2024?.finoAl).toBe("2024-12-31");
    const dati2025 = await datiRiepilogoAnnuale(socio, CONTATTI.investitore2, 2025, oggi);
    expect(dati2025?.righe.find((r) => r.posizioneId === posizione)).toMatchObject({ capitaleRientrato: 25000, capitaleInCorso: 0, versato: 0 });
    const somma = Math.round((dati2025?.righe ?? []).reduce((t, r) => t + r.versato * 100, 0)) / 100;
    expect(dati2025?.totali.versato).toBe(somma);
  });

  it("nessuno ottiene il riepilogo di un altro; le bozze non ci sono", async () => {
    expect(await datiRiepilogoAnnuale(investitore, CONTATTI.investitore2, 2024, oggi)).toBeNull();
    expect(await datiRiepilogoAnnuale(investitrice, CONTATTI.investitore, 2024, oggi)).toBeNull();
    for (const [, chi] of ESCLUSI) expect(await datiRiepilogoAnnuale(chi, CONTATTI.investitore2, 2024, oggi)).toBeNull();
    const mio = await datiRiepilogoAnnuale(investitore, CONTATTI.investitore, Number(oggi.slice(0, 4)), oggi);
    expect(mio?.provvisorio).toBe(true);
    expect(mio?.finoAl).toBe(oggi);
    const ids = mio?.righe.map((r) => r.posizioneId) ?? [];
    expect(ids).toContain(POSIZIONI.investitoreO1);
    expect(ids).not.toContain(POSIZIONI.investitoreBozzaO2);
    const proprietari = await leggi<{ contatto_id: string }>("select contatto_id from public.posizioni where id = any($1::uuid[])", [ids]);
    expect(proprietari.every((r) => r.contatto_id === CONTATTI.investitore)).toBe(true);
    expect(await datiRiepilogoAnnuale(investitrice, CONTATTI.investitore2, Number(oggi.slice(0, 4)) + 1, oggi)).toBeNull();
  });

  it("il PDF si genera, in italiano e in inglese, con le sole operazioni della persona", async () => {
    const codiceO1 = await codiceOperazione(OPERAZIONI.o1);
    const codiceO2 = await codiceOperazione(OPERAZIONI.o2);
    const dati2024 = await datiRiepilogoAnnuale(investitrice, CONTATTI.investitore2, 2024, oggi);
    if (!dati2024) throw new Error("riepilogo mancante");
    const pdf = await pdfRiepilogoAnnuale(dati2024, "it");
    expect(Buffer.from(pdf.subarray(0, 5)).toString("latin1")).toBe("%PDF-");
    const testo = testoDelPdf(pdf);
    expect(testo).toContain("Ragoni Group");
    expect(testo).toContain("Riepilogo annuale 2024");
    expect(testo).toContain(codiceO2);
    expect(testo).not.toContain(codiceO1);
    expect(testo).toContain("Documento informativo, non è una certificazione fiscale.");
    expect(testo).toContain("da validare col commercialista");
    expect(testo).toContain("Investitrice Due Esempio");
    expect(testo).not.toContain("Investitore Uno Esempio");

    const inglese = testoDelPdf(await pdfRiepilogoAnnuale(dati2024, "en"));
    expect(inglese).toContain("Annual summary 2024");
    expect(inglese).toContain("not a tax certificate");

    const mio = await datiRiepilogoAnnuale(investitore, CONTATTI.investitore, Number(oggi.slice(0, 4)), oggi);
    if (!mio) throw new Error("riepilogo mancante");
    const testoMio = testoDelPdf(await pdfRiepilogoAnnuale(mio, "it"));
    expect(testoMio).toContain(codiceO1);
    expect(testoMio).not.toContain("Investitrice Due Esempio");
  });

  it("un anno senza movimenti dà un PDF con la riga vuota", async () => {
    const vuoto = await datiRiepilogoAnnuale(investitrice, CONTATTI.investitore2, 2010, oggi);
    if (!vuoto) throw new Error("riepilogo mancante");
    expect(vuoto.righe).toEqual([]);
    const testo = testoDelPdf(await pdfRiepilogoAnnuale(vuoto, "it"));
    expect(testo).toContain("Nessun movimento e nessun capitale investito nel 2010.");
  });

  it("lo scaricamento finisce nel registro attività", async () => {
    await registraScaricamentoRiepilogo(investitrice, CONTATTI.investitore2, 2024);
    const righe = await leggi<{ dopo: { riepilogo_annuale: number } }>(
      "select dopo from public.registro where tabella = 'eventi' and evento = 'file_scaricato' and utente_id = $1",
      [investitrice.id],
    );
    expect(righe.map((r) => r.dopo.riepilogo_annuale)).toContain(2024);
  });

  it("l'anno dall'indirizzo e il nome del file", () => {
    expect(annoDa(undefined, "2026-12-09")).toBe(2025);
    expect(annoDa("2024", "2026-12-09")).toBe(2024);
    expect(annoDa("2027", "2026-12-09")).toBeNull();
    expect(annoDa("1999", "2026-12-09")).toBeNull();
    expect(annoDa("20x4", "2026-12-09")).toBeNull();
    expect(nomeFileRiepilogo(2024, "Investitrice Due Esempio")).toBe("riepilogo-2024-investitrice-due-esempio.pdf");
    expect(nomeFileRiepilogo(2024, "../../«Ò»")).toMatch(/^riepilogo-2024-[a-z0-9-]+\.pdf$/);
  });
});
