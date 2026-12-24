// L'area riservata dell'investitore sul database di prova (src/server/moduli/area.ts e la 0036):
// che cosa legge ognuno, i numeri della panoramica con le formule del paragrafo 3.2 della
// specifica, le stime sempre con due valori, gli avvisi che nascono dai fatti e si segnano come
// letti, il profilo senza dati riservati.
//
// Lo scenario, oltre ai dati di prova di aiuto.ts:
// - investitore uno: la quota in O1 (dati di prova) con le stime; una quota in O3, operazione
//   chiusa, con le stime all'avvio, versata, rimborsata e con l'utile pagato; un prestito in O4
//   con una rata di interessi pagata e le altre da pagare;
// - investitrice due: il prestito in O2 (dati di prova) con una rata pagata e senza stime; una
//   quota in O4 senza stime. O4 è quindi un'operazione dei due: ognuno vede solo la sua parte.
// Le regole che contano di più: l'uno non vede niente dell'altra (e viceversa) nemmeno passando
// l'id di un'operazione, di un documento o di un avviso dell'altra; chi lavora nel gestionale
// (amministratore, soci, collaboratori) e i clienti non ottengono dati «da investitore».
import type { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  esitoRispettoAvvio,
  guadagnoRealizzato,
  movimentiDi,
  numeriPanoramica,
  previstoAperte,
  prossimoIncasso,
  righeStima,
  serieGrafico,
  totaliMovimenti,
} from "@/app/area/_parti/calcoli";
import type { Utente } from "@/server/contesto";
import {
  apriAvviso,
  avvisiArea,
  avvisiEmailArea,
  contaAvvisiNonLetti,
  datiArea,
  documentiArea,
  nonCollegato,
  operazioniArea,
  partecipazioniArea,
  profiloArea,
  richiediMieiDati,
  salvaAvvisiEmail,
  salvaLinguaArea,
  schedaArea,
  segnaAvvisiLetti,
  TIPI_AVVISO,
  type DocumentoArea,
} from "@/server/moduli/area";
import { CANTIERI, CONTATTI, OPERAZIONI, POSIZIONI, UTENTI, come, type Chi } from "../aiuto";
import { chiudiModuli, preparaModuli, utenteDiProva, valoriAmmessi } from "./aiuto-moduli";

const K1 = CONTATTI.investitore;
const K2 = CONTATTI.investitore2;
const O1 = OPERAZIONI.o1;
const O2 = OPERAZIONI.o2;
const O3 = "30000000-0000-4000-8000-0000000000a3";
const O4 = "30000000-0000-4000-8000-0000000000a4";
const P1 = POSIZIONI.investitoreO1;
const P2 = POSIZIONI.investitore2O2;
const P3 = "50000000-0000-4000-8000-0000000000a3";
const P4 = "50000000-0000-4000-8000-0000000000a4";
const P5 = "50000000-0000-4000-8000-0000000000a5";

const uno = utenteDiProva("investitore");
const due = utenteDiProva("investitore2");
const socio = utenteDiProva("socio");
const admin = utenteDiProva("admin");
const cliente = utenteDiProva("cliente");
/** Un investitore senza contatto collegato: l'area gli dice di scriverci, senza cifre. */
const senzaContatto = utenteDiProva("estraneo");

/** Chi non è un investitore collegato al suo contatto: dall'area non riceve niente. */
const ESCLUSI: readonly [string, Utente][] = [
  ["amministratore", admin],
  ["socio", socio],
  ["amministratore senza seconda verifica", utenteDiProva("admin", { aal: "aal1" })],
  ["socio senza seconda verifica", utenteDiProva("socio", { aal: "aal1" })],
  ["tecnico del cantiere A", utenteDiProva("tecnico")],
  ["impresa", utenteDiProva("impresa")],
  ["cliente", cliente],
  ["socio disattivato", utenteDiProva("disattivato")],
  ["investitore senza contatto", senzaContatto],
];

/**
 * Lo scenario: lo scrive il proprietario del database, come i dati di prova. Le stime all'avvio
 * di O3 si scrivono finché la posizione è in bozza; gli incassi dopo la firma, così avvisano.
 * L'attività di O4 passa da 0 a 40 e poi a 60 nello stesso giorno: un avviso solo.
 */
const SCENARIO = `
insert into public.beni (id, canale, comune, via, civico, zona) values
  ('20000000-0000-4000-8000-0000000000a3', 'mercato', 'Paese Finto', 'Via delle Prove', '7', null),
  ('20000000-0000-4000-8000-0000000000a4', 'asta', 'Borgo Prova', 'Corso Inventato', '9', 'Centro');
insert into public.operazioni (id, bene_id, stato, tipo, prezzo_acquisto, durata_prevista_mesi, data_acquisto, data_chiusura) values
  ('${O3}', '20000000-0000-4000-8000-0000000000a3', 'chiusa', 'frazionamento', 120000, 12, current_date - 400, current_date - 30),
  ('${O4}', '20000000-0000-4000-8000-0000000000a4', 'in_lavori', 'cambio_uso', 90000, 18, current_date - 210, null);

insert into public.posizioni (id, operazione_id, contatto_id, formula, capitale, quota_utile, stato) values
  ('${P3}', '${O3}', '${K1}', 'quota_utile', 30000, 0.5, 'bozza');
insert into public.stime_posizioni (posizione_id, voce, valore_peggiore, valore_target, avvio) values
  ('${P3}', 'utile', '1500', '5250', true),
  ('${P3}', 'durata', '18', '12', true);
update public.posizioni set stato = 'attiva' where id = '${P3}';
insert into public.flussi (posizione_id, tipo, data_prevista, importo_previsto, data_effettiva, importo_effettivo) values
  ('${P3}', 'versamento', current_date - 400, 30000, current_date - 400, 30000),
  ('${P3}', 'rimborso_capitale', current_date - 30, 30000, current_date - 30, 30000),
  ('${P3}', 'distribuzione_utile', current_date - 30, 4920, current_date - 30, 4920);
update public.posizioni set stato = 'chiusa' where id = '${P3}';

insert into public.posizioni (id, operazione_id, contatto_id, formula, capitale, tasso_annuo, periodicita_interessi, data_inizio, scadenza, stato) values
  ('${P4}', '${O4}', '${K1}', 'prestito', 40000, 0.07, 'semestrale', current_date - 200, (current_date - 200 + interval '18 months')::date, 'attiva');
insert into public.posizioni (id, operazione_id, contatto_id, formula, capitale, quota_utile, stato) values
  ('${P5}', '${O4}', '${K2}', 'quota_utile', 10000, 0.1, 'attiva');
insert into public.flussi (posizione_id, tipo, data_prevista, importo_previsto, data_effettiva, importo_effettivo) values
  ('${P4}', 'versamento', current_date - 200, 40000, current_date - 200, 40000),
  ('${P4}', 'interessi', current_date - 20, 1400, current_date - 20, 1400),
  ('${P4}', 'interessi', current_date + 160, 1400, null, null),
  ('${P4}', 'interessi', current_date + 340, 1400, null, null),
  ('${P4}', 'rimborso_capitale', current_date + 340, 40000, null, null),
  ('${P5}', 'versamento', current_date - 190, 10000, current_date - 190, 10000),
  ('${P2}', 'interessi', current_date - 10, 800, current_date - 10, 800);
insert into public.stime_posizioni (posizione_id, voce, valore_peggiore, valore_target, nota) values
  ('${P4}', 'interessi_da_ricevere', '2800', '2800', null),
  ('${P4}', 'rimborso', '40000', '40000', null),
  ('${P4}', 'rientro', to_char(current_date + 400, 'YYYY-MM'), to_char(current_date + 340, 'YYYY-MM'), null),
  ('${P4}', 'durata', '24', '18', null),
  ('${P1}', 'utile', '1200', '6300', 'Nello scenario peggiore le vendite slittano di sei mesi.'),
  ('${P1}', 'rimborso', '60000', '60000', null),
  ('${P1}', 'rientro', to_char(current_date + 420, 'YYYY-MM'), to_char(current_date + 300, 'YYYY-MM'), null),
  ('${P1}', 'chiusura', to_char(current_date + 420, 'YYYY-MM'), to_char(current_date + 300, 'YYYY-MM'), null),
  ('${P1}', 'durata', '24', '18', null);

insert into public.documenti (titolo, tipo, percorso, nome_file, mime, dimensione, impronta, data_documento,
    operazione_id, contatto_id, visibile_investitori, visibile_collaboratori) values
  ('Contratto di prestito Esempio', 'contratto', 'area/o4/contratto-uno.pdf', 'contratto.pdf', 'application/pdf', 1000, repeat('a', 64), current_date - 200, '${O4}', '${K1}', true, false),
  ('Contratto quota Prova', 'contratto', 'area/o4/contratto-due.pdf', 'contratto.pdf', 'application/pdf', 1000, repeat('b', 64), current_date - 190, '${O4}', '${K2}', true, false),
  ('Rendiconto O4 Finto', 'rendiconto', 'area/o4/rendiconto.pdf', 'rendiconto.pdf', 'application/pdf', 1000, repeat('c', 64), current_date - 15, '${O4}', null, true, false),
  ('Computo interno O4', 'computo', 'area/o4/computo.pdf', 'computo.pdf', 'application/pdf', 1000, repeat('d', 64), current_date - 15, '${O4}', null, false, false),
  ('Foto O4 prima dei lavori', 'foto', 'area/o4/foto.jpg', 'foto.jpg', 'image/jpeg', 1000, repeat('e', 64), current_date - 220, '${O4}', null, true, false),
  ('Ricevuta versamento Esempio', 'ricevuta', 'area/uno/ricevuta.pdf', 'ricevuta.pdf', 'application/pdf', 1000, repeat('f', 64), current_date - 200, null, '${K1}', true, false),
  ('Ricevuta interessi Prova', 'ricevuta', 'area/due/ricevuta.pdf', 'ricevuta.pdf', 'application/pdf', 1000, repeat('9', 64), current_date - 10, null, '${K2}', true, false),
  ('Documento identità finto', 'identita', 'area/uno/identita.pdf', 'identita.pdf', 'application/pdf', 1000, repeat('0', 64), null, null, '${K1}', true, false);

insert into public.diario (cantiere_id, data, testo, visibile_investitori) values
  ('${CANTIERI.c}', current_date - 3, 'Posati i massetti nelle due unità.', true),
  ('${CANTIERI.c}', current_date - 2, 'Nota interna finta: fornitore in ritardo.', false);

update public.unita set stato = 'venduta', prezzo_vendita = 165000, data_rogito = current_date - 5
  where operazione_id = '${O1}' and nome = 'Unità A';
update public.unita set stato = 'in_vendita', prezzo_listino = 185000
  where operazione_id = '${O1}' and nome = 'Unità B';

insert into public.attivita (operazione_id, titolo, inizio, fine, completamento, visibile_cliente) values
  ('${O4}', 'Verifica interna dei costi O4', current_date - 10, current_date + 5, 50, false),
  ('${O4}', 'Demolizioni interne', current_date - 10, current_date + 20, 0, true);
update public.attivita set completamento = 40 where operazione_id = '${O4}' and titolo = 'Demolizioni interne';
update public.attivita set completamento = 60 where operazione_id = '${O4}' and titolo = 'Demolizioni interne';
`;

let pg: PGlite;
let oggi = "";

/** Lettura diretta, come il proprietario del database: per i conti di controllo. */
async function leggi<T>(testo: string, parametri: unknown[] = []): Promise<T[]> {
  return (await pg.query<T>(testo, parametri)).rows;
}

/** Il giorno a n giorni da oggi, secondo il database ('AAAA-MM-GG'). */
async function giorno(n: number): Promise<string> {
  const [riga] = await leggi<{ d: string }>("select (current_date + $1::int)::text as d", [n]);
  if (!riga) throw new Error("Data non letta");
  return riga.d;
}

/** Il mese a n giorni da oggi ('AAAA-MM'), come lo scrivono le stime. */
async function mese(n: number): Promise<string> {
  return (await giorno(n)).slice(0, 7);
}

function trovato<T>(valore: T | null | undefined, cosa: string): T {
  if (valore === null || valore === undefined) throw new Error(`Manca ${cosa}`);
  return valore;
}

function titoli(documenti: readonly Pick<DocumentoArea, "titolo">[] | undefined): string[] {
  return (documenti ?? []).map((d) => d.titolo).sort();
}

beforeAll(async () => {
  ({ pg } = await preparaModuli());
  await pg.exec(SCENARIO);
  oggi = await giorno(0);
});
afterAll(chiudiModuli);

// ─── Panoramica ─────────────────────────────────────────────────────────────────────────────

describe("panoramica: le cifre del paragrafo 3.2", () => {
  it("investitore uno: versato, rientrato, incassati e investito oggi tornano con i movimenti registrati", async () => {
    const partecipazioni = trovato(await datiArea(uno), "i dati dell'area").partecipazioni;
    expect(partecipazioni.map((p) => p.posizione.id).sort()).toEqual([P1, P3, P4].sort());

    const numeri = numeriPanoramica(partecipazioni);
    expect(numeri).toEqual({
      versato: 130000,
      rientrato: 30000,
      incassati: 6320,
      investitoOggi: 100000,
      aperte: 2,
      chiuse: 1,
      verifica: { daMovimenti: 100000, daContratti: 100000, torna: true },
    });

    // La verifica incrociata anche contro il database: le somme dei flussi registrati e il
    // capitale dei contratti ancora attivi, letti direttamente dalle tabelle.
    const [somme] = await leggi<{ versato: number; rientrato: number; incassati: number }>(
      `select coalesce(sum(f.importo_effettivo) filter (where f.tipo = 'versamento'), 0)::float8 as versato,
         coalesce(sum(f.importo_effettivo) filter (where f.tipo = 'rimborso_capitale'), 0)::float8 as rientrato,
         coalesce(sum(f.importo_effettivo) filter (where f.tipo in ('interessi', 'distribuzione_utile')), 0)::float8 as incassati
       from public.flussi f join public.posizioni p on p.id = f.posizione_id
       where p.contatto_id = $1 and p.stato <> 'bozza' and f.data_effettiva is not null`,
      [K1],
    );
    expect(somme).toEqual({ versato: numeri.versato, rientrato: numeri.rientrato, incassati: numeri.incassati });
    const [contratti] = await leggi<{ capitale: number }>(
      "select coalesce(sum(capitale), 0)::float8 as capitale from public.posizioni where contatto_id = $1 and stato = 'attiva'",
      [K1],
    );
    expect(contratti?.capitale).toBe(numeri.investitoOggi);
    expect(numeri.investitoOggi).toBe(numeri.versato - numeri.rientrato);
  });

  it("investitore uno: risultato previsto con i due scenari e prossimo incasso dal contratto", async () => {
    const partecipazioni = await partecipazioniArea(uno);
    const previsto = previstoAperte(partecipazioni);
    // Utile stimato di O1 (1.200 / 6.300) più interessi ancora da ricevere di O4 (2.800 / 2.800).
    expect(previsto.scenari).toEqual({ peggiore: 4000, target: 9100 });
    expect(previsto.senzaStima).toEqual([]);
    expect(previsto.daContratto).toBe(false);

    // La seconda delle tre rate di O4 viene prima del rientro stimato di O1.
    const prossimo = trovato(prossimoIncasso(partecipazioni, oggi), "il prossimo incasso");
    expect(prossimo.partecipazione.posizione.id).toBe(P4);
    expect(prossimo.cosa).toEqual({ tipo: "rata", n: 2, di: 3 });
    expect(prossimo.certo).toBe(true);
    expect(prossimo.target).toEqual({ data: await giorno(160), mese: false, importo: 1400 });
    expect(prossimo.peggiore).toEqual(prossimo.target);
    expect(prossimo.scaduto).toBe(false);
  });

  it("investitore uno: movimenti e grafico solo dai movimenti registrati", async () => {
    const partecipazioni = await partecipazioniArea(uno);
    const movimenti = movimentiDi(partecipazioni);
    // O1: versamento; O3: versamento, rimborso, utile; O4: versamento, una rata. Le rate da pagare no.
    expect(movimenti).toHaveLength(6);
    expect(totaliMovimenti(movimenti)).toEqual({ versato: 130000, ricevuto: 36320 });

    const serie = serieGrafico(partecipazioni, oggi);
    expect(serie[0]?.mese).toBe(await mese(-400));
    expect(serie.at(-1)).toMatchObject({ mese: oggi.slice(0, 7), versato: 130000, rientrato: 36320 });
  });

  it("investitrice due: il prestito senza stime conta gli interessi del contratto, la quota senza stima lo dice", async () => {
    const partecipazioni = trovato(await datiArea(due), "i dati dell'area").partecipazioni;
    expect(partecipazioni.map((p) => p.posizione.id).sort()).toEqual([P2, P5].sort());
    expect(numeriPanoramica(partecipazioni)).toEqual({
      versato: 50000,
      rientrato: 0,
      incassati: 800,
      investitoOggi: 50000,
      aperte: 2,
      chiuse: 0,
      verifica: { daMovimenti: 50000, daContratti: 50000, torna: true },
    });

    const previsto = previstoAperte(partecipazioni);
    expect(previsto.scenari).toEqual({ peggiore: 3200, target: 3200 });
    expect(previsto.daContratto).toBe(true);
    expect(previsto.senzaStima.map((p) => p.posizione.id)).toEqual([P5]);

    const prossimo = trovato(prossimoIncasso(partecipazioni, oggi), "il prossimo incasso");
    expect(prossimo.partecipazione.posizione.id).toBe(P2);
    expect(prossimo.cosa).toEqual({ tipo: "rata", n: 2, di: 2 });
    expect(prossimo.target).toEqual({ data: await giorno(200), mese: false, importo: 3200 });
  });
});

// ─── Stime ──────────────────────────────────────────────────────────────────────────────────

describe("stime: sempre con lo scenario peggiore e il target", () => {
  it("ogni stima che arriva all'area ha i due valori, anche quelle all'avvio", async () => {
    let contate = 0;
    for (const utente of [uno, due]) {
      for (const p of await partecipazioniArea(utente)) {
        for (const s of p.stime) {
          expect(s.peggiore.trim(), s.voce).not.toBe("");
          expect(s.target.trim(), s.voce).not.toBe("");
          contate += 1;
        }
        for (const r of righeStima(p.posizione.formula, p.stimeInVigore)) {
          expect([r.peggiore, r.target].every((v) => v.trim() !== ""), r.voce).toBe(true);
        }
      }
    }
    // O1: cinque voci; O3: due all'avvio; O4: quattro. L'investitrice due non ha stime.
    expect(contate).toBe(11);

    const quotaO1 = trovato((await partecipazioniArea(uno)).find((p) => p.posizione.id === P1), "la quota in O1");
    expect(righeStima("quota_utile", quotaO1.stimeInVigore).map((r) => [r.voce, r.peggiore, r.target])).toEqual([
      ["utile", "1200", "6300"],
      ["rimborso", "60000", "60000"],
      ["rientro", await mese(420), await mese(300)],
      ["chiusura", await mese(420), await mese(300)],
      ["durata", "24", "18"],
    ]);

    // L'operazione chiusa: l'utile pagato (4.920 €) cade tra i due scenari scritti all'avvio.
    const quotaO3 = trovato((await partecipazioniArea(uno)).find((p) => p.posizione.id === P3), "la quota in O3");
    expect(quotaO3.stimeAvvio.utile).toMatchObject({ peggiore: "1500", target: "5250", avvio: true });
    expect(esitoRispettoAvvio(guadagnoRealizzato(quotaO3), { peggiore: 1500, target: 5250 })).toBe("tra");
  });

  it("il database non accetta una stima con un valore solo o con il peggiore migliore del target", async () => {
    const senzaPeggiore = await come(pg, "admin", "insert into public.stime_posizioni (posizione_id, voce, valore_target) values ($1, 'utile', '100')", [P1]);
    expect(senzaPeggiore.codice).toBe("23502");
    const senzaTarget = await come(pg, "admin", "insert into public.stime_posizioni (posizione_id, voce, valore_peggiore) values ($1, 'utile', '100')", [P1]);
    expect(senzaTarget.codice).toBe("23502");
    const rovesciata = await come(
      pg,
      "admin",
      "insert into public.stime_posizioni (posizione_id, voce, valore_peggiore, valore_target) values ($1, 'utile', '9000', '1000')",
      [P1],
    );
    expect(rovesciata.codice).toBe("23514");
  });
});

// ─── Nessuno vede i dati dell'altro ─────────────────────────────────────────────────────────

describe("isolamento: l'uno non vede niente dell'altra, nemmeno passando i suoi id", () => {
  it("operazioni: ognuno le sue; l'id di un'operazione che non è sua non restituisce niente", async () => {
    const codici = await leggi<{ id: string }>("select id from public.operazioni where id = any($1::uuid[]) order by codice", [[O1, O2, O3, O4]]);
    const inOrdine = (ids: readonly string[]) => codici.map((c) => c.id).filter((id) => ids.includes(id));
    expect((await operazioniArea(uno)).map((o) => o.id)).toEqual(inOrdine([O1, O3, O4]));
    expect((await operazioniArea(due)).map((o) => o.id)).toEqual(inOrdine([O2, O4]));

    // In O2 l'investitore uno ha solo una bozza: per lui l'operazione non esiste.
    expect(await operazioniArea(uno, O2)).toEqual([]);
    expect(await operazioniArea(due, O1)).toEqual([]);
    expect(await operazioniArea(due, O3)).toEqual([]);
    expect(await operazioniArea(uno, "non-un-id")).toEqual([]);
    expect(await schedaArea(uno, O2)).toBeNull();
    expect(await schedaArea(due, O1)).toBeNull();
    expect(await schedaArea(due, O3)).toBeNull();
    expect(await schedaArea(uno, "30000000-0000-4000-8000-000000000999")).toBeNull();
  });

  it("la scheda di un'operazione dei due: ognuno la sua partecipazione e il suo contratto", async () => {
    const schedaUno = trovato(await schedaArea(uno, O4), "la scheda di O4 per l'investitore uno");
    expect(schedaUno.partecipazioni.map((p) => p.posizione.id)).toEqual([P4]);
    expect(titoli(schedaUno.documenti)).toEqual(["Contratto di prestito Esempio", "Rendiconto O4 Finto"]);
    expect(schedaUno.foto.map((f) => f.titolo)).toEqual(["Foto O4 prima dei lavori"]);

    const schedaDue = trovato(await schedaArea(due, O4), "la scheda di O4 per l'investitrice due");
    expect(schedaDue.partecipazioni.map((p) => p.posizione.id)).toEqual([P5]);
    expect(titoli(schedaDue.documenti)).toEqual(["Contratto quota Prova", "Rendiconto O4 Finto"]);

    expect(JSON.stringify(schedaUno)).not.toContain(K2);
    expect(JSON.stringify(schedaUno)).not.toContain(P5);
    expect(JSON.stringify(schedaDue)).not.toContain(K1);
    expect(JSON.stringify(schedaDue)).not.toContain(P4);
  });

  it("documenti: i suoi e quelli delle sue operazioni; mai quelli dell'altra, delle bozze, interni o d'identità", async () => {
    const diUno = await documentiArea(uno);
    expect(titoli(diUno)).toEqual(["Contratto di prestito Esempio", "Rendiconto O1 per investitori", "Rendiconto O4 Finto", "Ricevuta versamento Esempio"]);
    const perGruppo = (documenti: readonly DocumentoArea[], gruppo: DocumentoArea["gruppo"]) => titoli(documenti.filter((d) => d.gruppo === gruppo));
    expect(perGruppo(diUno, "contratti")).toEqual(["Contratto di prestito Esempio"]);
    expect(perGruppo(diUno, "rendiconti")).toEqual(["Rendiconto O1 per investitori", "Rendiconto O4 Finto"]);
    expect(perGruppo(diUno, "ricevute")).toEqual(["Ricevuta versamento Esempio"]);

    const diDue = await documentiArea(due);
    expect(titoli(diDue)).toEqual(["Contratto quota Prova", "Rendiconto O2 per investitori", "Rendiconto O4 Finto", "Ricevuta interessi Prova"]);

    expect(await documentiArea(uno, { operazioneId: O2 })).toEqual([]);
    expect(await documentiArea(due, { operazioneId: O1 })).toEqual([]);
    expect(await documentiArea(uno, { operazioneId: "non-un-id" })).toEqual([]);
    expect(titoli(await documentiArea(due, { operazioneId: O4 }))).toEqual(["Contratto quota Prova", "Rendiconto O4 Finto"]);

    // Anche leggendo la tabella con i permessi dell'investitrice, senza passare dal modulo.
    const diretta = await come<{ titolo: string }>(pg, "investitore2", "select titolo from public.documenti");
    const viste = diretta.righe.map((r) => r.titolo);
    expect(viste).toEqual(expect.arrayContaining(["Contratto quota Prova", "Rendiconto O2 per investitori", "Rendiconto O4 Finto", "Ricevuta interessi Prova"]));
    for (const altrui of ["Contratto di prestito Esempio", "Ricevuta versamento Esempio", "Rendiconto O1 per investitori", "Computo interno O4", "Documento identità finto"]) {
      expect(viste).not.toContain(altrui);
    }
    const dirUno = await come<{ titolo: string }>(pg, "investitore", "select titolo from public.documenti");
    for (const nascosto of ["Documento identità finto", "Documento identità investitore", "Rendiconto O2 per investitori", "Contratto quota Prova"]) {
      expect(dirUno.righe.map((r) => r.titolo)).not.toContain(nascosto);
    }
  });

  it("partecipazioni e movimenti: nessun dato dell'altra, nessuna bozza, nessuna nota interna", async () => {
    const tuttoUno = JSON.stringify(await datiArea(uno));
    for (const altrui of [K2, P2, P5, POSIZIONI.investitoreBozzaO2, "Investitrice", "Nota interna", "Sollecito"]) {
      expect(tuttoUno).not.toContain(altrui);
    }
    const tuttoDue = JSON.stringify(await datiArea(due));
    for (const altrui of [K1, P1, P3, P4, "Investitore Uno", "Nota interna", "Sollecito"]) {
      expect(tuttoDue).not.toContain(altrui);
    }
  });
});

// ─── Operazioni come le vede l'area ─────────────────────────────────────────────────────────

describe("operazioni: quello che l'area mostra", () => {
  it("unità con il prezzo di vendita o quello richiesto, mai il prezzo atteso; dal cantiere solo gli aggiornamenti per gli investitori", async () => {
    const o1 = trovato((await operazioniArea(uno, O1))[0], "O1");
    expect(o1).toMatchObject({
      id: O1,
      stato: "in_lavori",
      tipo: "frazionamento",
      canale: "mercato",
      comune: "Borgo Finto",
      lavoriRealizzato: null,
      lavoriPrevisto: null,
      prossimaTappa: null,
    });
    expect(o1.unita).toEqual([
      { nome: "Unità A", mq: 70, stato: "venduta", prezzo: 165000, data: await giorno(-5) },
      { nome: "Unità B", mq: 80, stato: "in_vendita", prezzo: 185000, data: null },
    ]);
    expect(o1.aggiornamenti).toEqual([{ data: await giorno(-3), testo: "Posati i massetti nelle due unità." }]);
    expect(JSON.stringify(o1)).not.toMatch(/atteso|acquirente|Nota interna|Consegna materiali/);
  });

  it("lavori: fatto e previsto a oggi dalle sole attività visibili, con la prossima tappa", async () => {
    // Dieci giorni fatti su trentuno di cronoprogramma (più oggi): previsto 35%, fatto 60%.
    const o4 = trovato((await operazioniArea(due, O4))[0], "O4");
    expect(o4).toMatchObject({
      stato: "in_lavori",
      lavoriRealizzato: 60,
      lavoriPrevisto: 35,
      prossimaTappa: "Demolizioni interne",
      prossimaData: await giorno(20),
      unita: [],
      aggiornamenti: [],
    });
    const o3 = trovato((await operazioniArea(uno, O3))[0], "O3");
    expect(o3).toMatchObject({ stato: "chiusa", dataAcquisto: await giorno(-400), dataChiusura: await giorno(-30) });
  });

  it("che cosa vede l'investitore dal diario lo decide chi lavora nel gestionale, non il collaboratore", async () => {
    const perInvestitori = await come(pg, "tecnico", "insert into public.diario (cantiere_id, testo, visibile_investitori) values ($1, 'Prova', true)", [CANTIERI.a]);
    expect(perInvestitori.codice).toBe("42501");
    const interna = await come(pg, "tecnico", "insert into public.diario (cantiere_id, testo) values ($1, 'Prova')", [CANTIERI.a]);
    expect(interna.errore).toBeNull();
  });
});

// ─── Avvisi ─────────────────────────────────────────────────────────────────────────────────

describe("avvisi: nascono dai fatti e si segnano come letti", () => {
  it("pagamenti registrati, unità vendute e lavori che avanzano; i versamenti no", async () => {
    const avvisi = await avvisiArea(uno);
    const quanti = (tipo: string) => avvisi.filter((a) => a.tipo === tipo).length;
    expect([quanti("pagamento"), quanti("venduta"), quanti("lavori")]).toEqual([3, 1, 1]);

    const pagamenti = avvisi
      .filter((a) => a.tipo === "pagamento")
      .map((a) => [a.operazioneId, a.dettagli.movimento, a.dettagli.importo, a.data])
      .sort((a, b) => JSON.stringify(a).localeCompare(JSON.stringify(b)));
    const ordina = (righe: unknown[][]) => righe.sort((a, b) => JSON.stringify(a).localeCompare(JSON.stringify(b)));
    expect(pagamenti).toEqual(
      ordina([
        [O3, "rimborso_capitale", 30000, await giorno(-30)],
        [O3, "distribuzione_utile", 4920, await giorno(-30)],
        [O4, "interessi", 1400, await giorno(-20)],
      ]),
    );
    expect(avvisi.find((a) => a.tipo === "venduta")).toMatchObject({
      operazioneId: O1,
      data: await giorno(-5),
      dettagli: { unita: "Unità A", mq: 70, prezzo: 165000 },
    });
    // Due aggiornamenti nello stesso giorno (40% e poi 60%): un avviso solo, con l'ultimo numero.
    expect(avvisi.find((a) => a.tipo === "lavori")).toMatchObject({ operazioneId: O4, data: oggi, dettagli: { realizzato: 60, previsto: 35 } });
    expect(avvisi.some((a) => a.dettagli.movimento === "versamento")).toBe(false);
    expect(avvisi.every((a) => a.codice !== null && a.nome !== null)).toBe(true);
    expect(JSON.stringify(avvisi)).not.toMatch(/Investitrice|acquirente|Nota interna/);

    const diDue = await avvisiArea(due);
    expect(diDue.map((a) => a.tipo).sort()).toEqual(["lavori", "pagamento"]);
    expect(diDue.find((a) => a.tipo === "pagamento")).toMatchObject({ operazioneId: O2, dettagli: { movimento: "interessi", importo: 800 } });
    const diUno = new Set(avvisi.map((a) => a.id));
    expect(diDue.some((a) => diUno.has(a.id))).toBe(false);
  });

  it("aprire la pagina non li segna; si segnano uno per uno o tutti insieme, e solo i propri", async () => {
    // Si parte da tutti da leggere, qualunque cosa abbiano fatto le prove prima.
    await pg.exec("update public.avvisi set letto_il = null");
    const avvisi = await avvisiArea(uno);
    expect(avvisi.every((a) => !a.letto)).toBe(true);
    expect(await contaAvvisiNonLetti(uno)).toBe(avvisi.length);
    await avvisiArea(uno);
    expect(await contaAvvisiNonLetti(uno)).toBe(avvisi.length);

    const diDue = await avvisiArea(due);
    const altrui = trovato(diDue[0], "un avviso dell'investitrice due");
    expect(await apriAvviso(uno, altrui.id)).toBeNull();
    expect(await contaAvvisiNonLetti(due)).toBe(diDue.length);

    const lavori = trovato(avvisi.find((a) => a.tipo === "lavori"), "l'avviso dei lavori");
    expect(await apriAvviso(uno, lavori.id)).toBe(O4);
    expect((await avvisiArea(uno)).find((a) => a.id === lavori.id)?.letto).toBe(true);
    expect(await contaAvvisiNonLetti(uno)).toBe(avvisi.length - 1);

    expect(await segnaAvvisiLetti(uno)).toBe(avvisi.length - 1);
    expect(await contaAvvisiNonLetti(uno)).toBe(0);
    expect(await segnaAvvisiLetti(uno)).toBe(0);
    expect(await contaAvvisiNonLetti(due)).toBe(diDue.length);
    expect(await apriAvviso(uno, "non-un-id")).toBeNull();
  });

  it("un pagamento registrato avvisa; se cambia torna da leggere; se si annulla l'avviso sparisce", async () => {
    const [rata] = await leggi<{ id: string }>(
      "select id from public.flussi where posizione_id = $1 and tipo = 'interessi' and data_prevista = current_date + 160",
      [P4],
    );
    const flusso = trovato(rata, "la seconda rata di O4").id;
    const prima = new Set((await avvisiArea(uno)).map((a) => a.id));
    const nonLettiPrima = await contaAvvisiNonLetti(uno);

    await pg.query("update public.flussi set data_effettiva = current_date, importo_effettivo = 1400 where id = $1", [flusso]);
    try {
      const nuovo = trovato((await avvisiArea(uno)).find((a) => !prima.has(a.id)), "l'avviso del pagamento");
      expect(nuovo).toMatchObject({ tipo: "pagamento", operazioneId: O4, data: oggi, letto: false, dettagli: { movimento: "interessi", importo: 1400 } });
      expect(await contaAvvisiNonLetti(uno)).toBe(nonLettiPrima + 1);
      expect(await contaAvvisiNonLetti(due)).toBe((await avvisiArea(due)).filter((a) => !a.letto).length);

      await apriAvviso(uno, nuovo.id);
      await pg.query("update public.flussi set importo_effettivo = 1450 where id = $1", [flusso]);
      expect((await avvisiArea(uno)).find((a) => a.id === nuovo.id)).toMatchObject({ letto: false, dettagli: { importo: 1450 } });
    } finally {
      await pg.query("update public.flussi set data_effettiva = null, importo_effettivo = null where id = $1", [flusso]);
    }
    expect((await avvisiArea(uno)).map((a) => a.id).sort()).toEqual([...prima].sort());
    expect(await contaAvvisiNonLetti(uno)).toBe(nonLettiPrima);
  });

  it("un'unità venduta avvisa chi ha una posizione attiva nell'operazione; se la vendita salta, l'avviso sparisce", async () => {
    await pg.query("update public.unita set stato = 'preliminare' where operazione_id = $1 and nome = 'Unità A'", [O1]);
    try {
      expect((await avvisiArea(uno)).some((a) => a.tipo === "venduta")).toBe(false);
    } finally {
      await pg.query("update public.unita set stato = 'venduta' where operazione_id = $1 and nome = 'Unità A'", [O1]);
    }
    expect((await avvisiArea(uno)).filter((a) => a.tipo === "venduta")).toHaveLength(1);
    // L'investitrice due non è in O1.
    expect((await avvisiArea(due)).some((a) => a.tipo === "venduta")).toBe(false);
  });

  it("dall'area non si scrivono: niente inserimenti né cancellazioni, solo la data di lettura dei propri", async () => {
    const inserito = await come(
      pg,
      "investitore",
      "insert into public.avvisi (contatto_id, operazione_id, tipo, data, dettagli) values ($1, $2, 'lavori', current_date, '{}')",
      [K1, O1],
    );
    expect(inserito.codice).toBe("42501");
    const altrui = await come(pg, "investitore", "update public.avvisi set letto_il = now() where contatto_id = $1", [K2]);
    expect(altrui.errore).toBeNull();
    expect(altrui.toccate).toBe(0);
    const dettagli = await come(pg, "investitore", "update public.avvisi set dettagli = '{}'::jsonb where contatto_id = $1", [K1]);
    expect(dettagli.codice).toBe("42501");
    const cancellati = await come(pg, "investitore", "delete from public.avvisi where contatto_id = $1", [K1]);
    expect(cancellati.codice).toBe("42501");
    // Dal browser, con il token di Supabase e senza il canale del server, non si legge niente.
    const dalBrowser = await come<{ n: number }>(pg, "investitore", "select count(*)::int as n from public.avvisi", [], { tokenSupabase: true });
    expect(dalBrowser.righe).toEqual([{ n: 0 }]);
  });

  it("leggendo la tabella: l'investitore solo i suoi avvisi; collaboratori, clienti e profili senza contatto nessuno", async () => {
    // La policy di lettura da sola: le funzioni dell'area filtrano già per contatto nella query,
    // quindi è questa la prova che diventa rossa se la policy si allarga.
    const contatti = async (chi: Chi, aal: "aal1" | "aal2" = "aal2") => {
      const esito = await come<{ contatto_id: string }>(pg, chi, "select distinct contatto_id from public.avvisi order by contatto_id", [], { aal });
      expect(esito.errore).toBeNull();
      return esito.righe.map((riga) => riga.contatto_id);
    };
    expect(await contatti("investitore")).toEqual([K1]);
    expect(await contatti("investitore2")).toEqual([K2]);
    for (const chi of ["cliente", "cliente2", "tecnico", "direttore", "impresa", "estraneo", "disattivato"] as const) {
      expect(await contatti(chi)).toEqual([]);
    }
    // Chi lavora nel gestionale li vede tutti (sono fatti delle operazioni: c'è anche quello del
    // contatto del socio, che ha una posizione nei dati di prova), ma solo dopo la seconda verifica.
    const tutti = (await leggi<{ contatto_id: string }>("select distinct contatto_id from public.avvisi order by contatto_id")).map((r) => r.contatto_id);
    expect(tutti).toEqual(expect.arrayContaining([K1, K2]));
    expect(await contatti("admin")).toEqual(tutti);
    expect(await contatti("socio")).toEqual(tutti);
    expect(await contatti("admin", "aal1")).toEqual([]);
    expect(await contatti("socio", "aal1")).toEqual([]);
  });

  it("i tipi di avviso del codice sono quelli del database", async () => {
    expect(await valoriAmmessi(pg, "avvisi", "tipo")).toEqual([...TIPI_AVVISO].sort());
  });

  it("le email degli avvisi: la scelta resta salvata, solo per sé (le email non partono ancora)", async () => {
    expect(await avvisiEmailArea(uno)).toEqual([]);
    await salvaAvvisiEmail(uno, ["pagamento", "lavori"]);
    expect(await avvisiEmailArea(uno)).toEqual(["lavori", "pagamento"]);
    expect(await avvisiEmailArea(due)).toEqual([]);
    await salvaAvvisiEmail(uno, []);
    expect(await avvisiEmailArea(uno)).toEqual([]);

    await expect(salvaAvvisiEmail(socio, ["lavori"])).rejects.toMatchObject({ codice: "permesso" });
    const daSocio = await come(pg, "socio", "select public.imposta_miei_avvisi_email(array['lavori'])");
    expect(daSocio.codice).toBe("42501");
    const sconosciuto = await come(pg, "investitore", "select public.imposta_miei_avvisi_email(array['pubblicita'])");
    expect(sconosciuto.codice).toBe("22023");
  });
});

// ─── Profilo ────────────────────────────────────────────────────────────────────────────────

describe("profilo e sicurezza", () => {
  it("i dati personali si leggono; codice fiscale e IBAN solo come «registrato», con le ultime tre cifre", async () => {
    const profilo = trovato(await profiloArea(uno), "il profilo dell'investitore uno");
    expect(profilo).toMatchObject({
      nome: "Investitore Uno Esempio",
      email: "investitore@esempio.test",
      codiceFiscale: true,
      iban: true,
      ibanUltime: "001",
    });
    expect(JSON.stringify(profilo)).not.toMatch(/finto|v1:|0001/);
    expect((await profiloArea(due))?.ibanUltime).toBe("002");
    // Il profilo vale anche per il cliente, che non ha dati riservati registrati.
    expect(await profiloArea(cliente)).toMatchObject({ nome: "Cliente Uno Esempio", codiceFiscale: false, iban: false, ibanUltime: null });

    for (const utente of [admin, socio, utenteDiProva("tecnico"), senzaContatto]) {
      expect(await profiloArea(utente)).toBeNull();
    }
    expect((await come(pg, "socio", "select * from public.area_mio_profilo()")).righe).toEqual([]);
    expect((await come(pg, "admin", "select * from public.area_mio_profilo()")).righe).toEqual([]);
    expect((await come(pg, "investitore", "select * from public.area_mio_profilo()", [], { tokenSupabase: true })).righe).toEqual([]);
  });

  it("la lingua la sceglie la persona per sé", async () => {
    const lingua = async () => (await leggi<{ lingua: string }>("select lingua from public.profili where id = $1", [UTENTI.investitore2]))[0]?.lingua;
    await salvaLinguaArea(due, "en");
    try {
      expect(await lingua()).toBe("en");
    } finally {
      await salvaLinguaArea(due, "it");
    }
    expect(await lingua()).toBe("it");
    await expect(salvaLinguaArea(socio, "en")).rejects.toMatchObject({ codice: "permesso" });
  });

  it("la richiesta dei propri dati resta nel registro come evento, senza email; una al giorno per persona", async () => {
    const richieste = async () =>
      (await leggi<{ n: number }>("select count(*)::int as n from public.registro where tabella = 'eventi' and evento = 'richiesta_dati'"))[0]?.n ?? 0;
    const prima = await richieste();
    expect(await richiediMieiDati(uno)).toBe(true);
    const [evento] = await leggi<{ utente_id: string; ruolo: string; canale: string; dopo: unknown }>(
      "select utente_id, ruolo, canale, dopo from public.registro where tabella = 'eventi' and evento = 'richiesta_dati' order by id desc limit 1",
    );
    expect(evento).toEqual({ utente_id: UTENTI.investitore, ruolo: "investitore", canale: "web", dopo: { contatto: K1 } });
    // Un doppio clic o uno script: la prima è già nel registro, le altre non lo riempiono.
    expect(await richiediMieiDati(uno)).toBe(false);
    expect(await richiediMieiDati(uno)).toBe(false);
    expect(await richieste()).toBe(prima + 1);
    // Il limite è per persona: la richiesta dell'investitrice due passa.
    expect(await richiediMieiDati(due)).toBe(true);
    expect(await richieste()).toBe(prima + 2);
    await expect(richiediMieiDati(socio)).rejects.toMatchObject({ codice: "permesso" });
    await expect(richiediMieiDati(senzaContatto)).rejects.toMatchObject({ codice: "permesso" });
  });
});

// ─── Chi non è un investitore ───────────────────────────────────────────────────────────────

describe("chi non è un investitore collegato non ottiene dati dell'area", () => {
  it("le funzioni dell'area rispondono vuoto a interni, collaboratori, clienti e profili non validi", async () => {
    const [avviso] = await leggi<{ id: string }>("select id from public.avvisi where contatto_id = $1 limit 1", [K1]);
    const avvisoDiUno = trovato(avviso, "un avviso dell'investitore uno").id;
    for (const [nome, utente] of ESCLUSI) {
      expect(await datiArea(utente), nome).toBeNull();
      expect(await partecipazioniArea(utente), nome).toEqual([]);
      expect(await operazioniArea(utente), nome).toEqual([]);
      expect(await operazioniArea(utente, O1), nome).toEqual([]);
      expect(await documentiArea(utente), nome).toEqual([]);
      expect(await schedaArea(utente, O1), nome).toBeNull();
      expect(await avvisiArea(utente), nome).toEqual([]);
      expect(await contaAvvisiNonLetti(utente), nome).toBe(0);
      expect(await avvisiEmailArea(utente), nome).toEqual([]);
      expect(await apriAvviso(utente, avvisoDiUno), nome).toBeNull();
      await expect(segnaAvvisiLetti(utente), nome).rejects.toMatchObject({ codice: "permesso" });
    }
    expect(nonCollegato(senzaContatto)).toBe(true);
    expect(nonCollegato(uno)).toBe(false);
    expect(nonCollegato(socio)).toBe(false);
  });

  it("anche chiamando direttamente le funzioni del database non ci sono righe «da investitore»", async () => {
    for (const chi of ["admin", "socio", "tecnico", "cliente"] as const) {
      expect((await come(pg, chi, "select * from public.area_operazioni()")).righe, chi).toEqual([]);
      expect((await come(pg, chi, "select * from public.area_operazioni($1)", [O1])).righe, chi).toEqual([]);
    }
    const dalBrowser = await come(pg, "investitore", "select * from public.area_operazioni()", [], { tokenSupabase: true });
    expect(dalBrowser.righe).toEqual([]);
    // Con il canale del server, l'investitore uno ha le sue tre operazioni.
    expect((await come(pg, "investitore", "select operazione_id from public.area_operazioni()")).righe).toHaveLength(3);
  });

  // 0048: l'investitore uno ha un'app di autenticazione. Tra la password e il codice il database
  // non gli dà nessun ruolo, e l'area resta vuota anche se una pagina arrivasse a chiedere (le
  // pagine lo mandano prima a scrivere il codice: richiediUtente in src/server/contesto.ts).
  it("l'investitore con l'app attiva, prima del codice, non riceve nessuna cifra", async () => {
    const primaDelCodice = utenteDiProva("investitore", { aal: "aal1" });
    expect(await datiArea(primaDelCodice)).toEqual({ partecipazioni: [], operazioni: {} });
    expect(await partecipazioniArea(primaDelCodice)).toEqual([]);
    expect(await operazioniArea(primaDelCodice)).toEqual([]);
    expect(await documentiArea(primaDelCodice)).toEqual([]);
    expect(await schedaArea(primaDelCodice, O1)).toBeNull();
    expect(await avvisiArea(primaDelCodice)).toEqual([]);
    expect(await contaAvvisiNonLetti(primaDelCodice)).toBe(0);
    // Nemmeno scrive: segnare gli avvisi come letti non tocca nessuna riga.
    const nonLetti = await contaAvvisiNonLetti(uno);
    expect(await segnaAvvisiLetti(primaDelCodice)).toBe(0);
    expect(await contaAvvisiNonLetti(uno)).toBe(nonLetti);
    const diretta = await come(pg, "investitore", "select operazione_id from public.area_operazioni()", [], { aal: "aal1", secondaVerifica: "attiva" });
    expect(diretta.righe).toEqual([]);
    // La stessa persona, scritto il codice, ha le sue cifre.
    expect((await datiArea(uno))?.partecipazioni.length).toBeGreaterThan(0);
  });
});
