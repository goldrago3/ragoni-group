// Prove del Mercato libero (src/server/moduli/mercato.ts) sul database di prova: che cosa leggono
// e scrivono i ruoli, le regole della Pipeline (filtri, evidenza, ordinamento, doppioni per link
// e per indirizzo, stati, archivio con motivo, ritorno in Pipeline) e che chi non è
// amministratore o socio con la seconda verifica non vede niente. Ogni prova che scrive usa
// immobili suoi, in comuni inventati: l'ordine delle prove non conta.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { PGlite } from "@electric-sql/pglite";
import { CATEGORIE, MOTIVI, OCCUPAZIONI, STATI, STRUTTURE } from "@/app/(interno)/mercato/valori";
import { cercaContattoEsistente, trovaOCreaContatto, type NuovoAnnuncio } from "@/server/annunci";
import { comeUtente } from "@/server/contesto";
import {
  annuncioDaModificare,
  archiviaAnnuncio,
  cambiaStato,
  chiamate,
  contattiPerAnnuncio,
  creaAnnuncio,
  elencoArchivio,
  elencoPipeline,
  motiviArchivio,
  opzioniPipeline,
  riepilogoPipeline,
  rimettiInPipeline,
  salvaAnnuncio,
  type RichiestaPipeline,
} from "@/server/moduli/mercato";
import { BENI, CONTATTI, come, comeEConferma, OPERAZIONI } from "../aiuto";
import { chiudiModuli, preparaModuli, utenteDiProva, valoriAmmessi } from "./aiuto-moduli";

let pg: PGlite;
let oggi = "";

const socio = () => utenteDiProva("socio");
const admin = () => utenteDiProva("admin");

/** Un giorno di calendario a partire da oggi (AAAA-MM-GG). */
function traGiorni(giorni: number): string {
  const data = new Date(`${oggi}T12:00:00Z`);
  data.setUTCDate(data.getUTCDate() + giorni);
  return data.toISOString().slice(0, 10);
}

function richiesta(filtri: RichiestaPipeline["filtri"] = {}, altro: Partial<Omit<RichiestaPipeline, "filtri">> = {}): RichiestaPipeline {
  return { filtri, ordine: { chiave: "quando", verso: "asc" }, pagina: 1, perPagina: 200, oggi, ...altro };
}

/** Un annuncio nuovo del socio. Se è un doppione la prova si ferma: qui non deve succedere. */
async function nuovo(d: Partial<NuovoAnnuncio> & { comune: string }) {
  const esito = await creaAnnuncio(socio(), { struttura: "da_decidere", stato: "da_chiamare", ...d });
  if (!esito.creato) throw new Error(`Doppione inatteso: ${esito.doppione.codice}`);
  return esito;
}

async function annuncioNelDb(beneId: string) {
  const { righe } = await come<{ stato: string; motivo: string | null; stato_prima: string | null; archiviato: boolean; contatto_id: string | null; prezzo: number | null }>(
    pg,
    "admin",
    `select stato, motivo, stato_prima, archiviato_il is not null as archiviato, contatto_id, prezzo_richiesto::float8 as prezzo
     from public.annunci where bene_id = $1`,
    [beneId],
  );
  return righe[0];
}

async function quantiBeni(): Promise<number> {
  const { righe } = await come<{ n: number }>(pg, "admin", "select count(*)::int as n from public.beni");
  return righe[0]?.n ?? -1;
}

// Lo scenario della Pipeline, in un comune tutto suo.
const COMUNE = "Paese delle Prove";
let p1: { beneId: string; codice: string };
let p2: { beneId: string; codice: string };
let p3: { beneId: string; codice: string };
let p4: { beneId: string; codice: string };
let p5: { beneId: string; codice: string };
let agenzia = "";

beforeAll(async () => {
  ({ pg } = await preparaModuli());
  const { righe } = await come<{ oggi: string }>(pg, "admin", "select current_date::text as oggi");
  oggi = righe[0]?.oggi ?? "";

  p1 = await nuovo({
    comune: COMUNE,
    via: "Via Prova",
    civico: "1",
    zona: "Zona Alta",
    mq: 50,
    prezzoRichiesto: 100_000,
    occupazione: "libero",
    categoria: "occasione",
    struttura: "acquisto",
    nuovoContatto: { nome: "Agenzia Prova Finta", telefono: "+39 000 1111111", privato: false },
  });
  agenzia = (await annuncioNelDb(p1.beneId))?.contatto_id ?? "";
  p2 = await nuovo({
    comune: COMUNE,
    via: "Via Prova",
    civico: "2",
    zona: "Zona Bassa",
    prezzoRichiesto: 300_000,
    occupazione: "occupato",
    categoria: "fraz",
    struttura: "cessione_preliminare",
    contattoId: agenzia,
    quando: traGiorni(-3),
  });
  p3 = await nuovo({ comune: COMUNE, via: "Via Prova", civico: "3", zona: "Zona Alta", prezzoRichiesto: 200_000, occupazione: "locato", stato: "da_vedere", quando: traGiorni(30) });
  p4 = await nuovo({ comune: COMUNE, via: "Via Prova", civico: "4", stato: "trattativa", quando: traGiorni(10) });
  p5 = await nuovo({ comune: COMUNE, via: "Via Prova", civico: "5", quando: traGiorni(5) });
});
afterAll(chiudiModuli);

const codici = (righe: readonly { codice: string }[]) => righe.map((r) => r.codice);

describe("Pipeline: chi la vede", () => {
  it("amministratore e socio vedono gli annunci, con contatto, Note AI e numeri", async () => {
    for (const utente of [socio(), admin()]) {
      const { righe, totale } = await elencoPipeline(utente, richiesta({ comune: COMUNE }));
      expect(totale).toBe(5);
      expect(righe.find((r) => r.beneId === p1.beneId)).toMatchObject({
        codice: p1.codice,
        nome: "Paese delle Prove - Via Prova 1 (Zona Alta)",
        mq: 50,
        prezzo: 100_000,
        offertaMax: null,
        struttura: "acquisto",
        stato: "da_chiamare",
        categoria: "occasione",
        occupazione: "libero",
        quando: null,
        notaAi: null,
        contatto: { id: agenzia, nome: "Agenzia Prova Finta", telefono: "+39 000 1111111" },
      });
    }
    const esempio = (await elencoPipeline(socio(), richiesta({ comune: "Città Esempio" }))).righe.find((r) => r.beneId === BENI.mercato);
    expect(esempio).toMatchObject({ stato: "da_offrire", prezzo: 250_000, contatto: { id: CONTATTI.agente, nome: "Agente Immaginario" } });
    expect(esempio?.notaAi).toMatchObject({ testo: "Prezzo sopra il max del 12%: proporre una visita.", quante: 1 });
  });

  it("collaboratori, investitori, clienti e interni senza seconda verifica non vedono niente", async () => {
    const nessuno = [
      utenteDiProva("socio", { aal: "aal1" }),
      utenteDiProva("admin", { aal: "aal1" }),
      utenteDiProva("tecnico"),
      utenteDiProva("impresa"),
      utenteDiProva("investitore"),
      utenteDiProva("investitore2"),
      utenteDiProva("cliente"),
      utenteDiProva("disattivato"),
      utenteDiProva("estraneo"),
    ];
    for (const utente of nessuno) {
      expect((await elencoPipeline(utente, richiesta())).totale, utente.email).toBe(0);
      expect(await chiamate(utente), utente.email).toEqual([]);
      expect((await elencoArchivio(utente, { filtri: {}, pagina: 1, perPagina: 50 })).totale, utente.email).toBe(0);
      expect(await opzioniPipeline(utente), utente.email).toEqual({ comuni: [], zone: [] });
      expect(await motiviArchivio(utente), utente.email).toEqual([]);
      expect(Object.values(await riepilogoPipeline(utente, oggi)).every((n) => n === 0), utente.email).toBe(true);
    }
  });
});

describe("Pipeline: filtri, evidenza, ordinamento e pagine", () => {
  it("di norma i Quando più vicini prima, quelli senza data in fondo", async () => {
    expect(codici((await elencoPipeline(socio(), richiesta({ comune: COMUNE }))).righe)).toEqual([p2.codice, p5.codice, p4.codice, p3.codice, p1.codice]);
  });

  it("filtri per stato, struttura, categoria, occupazione e zona", async () => {
    const filtra = async (filtri: RichiestaPipeline["filtri"]) => codici((await elencoPipeline(socio(), richiesta({ comune: COMUNE, ...filtri }))).righe);
    expect(await filtra({ stato: "da_chiamare" })).toEqual([p2.codice, p5.codice, p1.codice]);
    expect(await filtra({ struttura: "acquisto" })).toEqual([p1.codice]);
    expect(await filtra({ struttura: "cessione_preliminare" })).toEqual([p2.codice]);
    expect(await filtra({ categoria: "fraz" })).toEqual([p2.codice]);
    expect(await filtra({ occupazione: "locato" })).toEqual([p3.codice]);
    expect(await filtra({ zona: "Zona Alta" })).toEqual([p3.codice, p1.codice]);
  });

  it("in evidenza: in valutazione, o con il Quando scaduto o entro 7 giorni", async () => {
    // p2 scaduto da 3 giorni, p5 tra 5 giorni, p4 in trattativa; p3 (tra 30 giorni) e p1 (senza data) no.
    expect(codici((await elencoPipeline(socio(), richiesta({ comune: COMUNE, soloEvidenza: true }))).righe)).toEqual([p2.codice, p5.codice, p4.codice]);
  });

  it("ordinamento per prezzo (i mancanti sempre in fondo) e per aggiornamento", async () => {
    const perPrezzo = async (verso: "asc" | "desc") =>
      codici((await elencoPipeline(socio(), richiesta({ comune: COMUNE }, { ordine: { chiave: "prezzo", verso } }))).righe);
    expect(await perPrezzo("asc")).toEqual([p1.codice, p3.codice, p2.codice, p4.codice, p5.codice]);
    expect(await perPrezzo("desc")).toEqual([p2.codice, p3.codice, p1.codice, p4.codice, p5.codice]);
    const recenti = (await elencoPipeline(socio(), richiesta({ comune: COMUNE }, { ordine: { chiave: "aggiornato", verso: "desc" } }))).righe;
    expect(recenti).toHaveLength(5);
    expect([...recenti.map((r) => r.aggiornatoIl)].sort().reverse()).toEqual(recenti.map((r) => r.aggiornatoIl));
  });

  it("le pagine: totale di tutte le righe, righe della pagina chiesta", async () => {
    const seconda = await elencoPipeline(socio(), richiesta({ comune: COMUNE }, { pagina: 2, perPagina: 2 }));
    expect(seconda.totale).toBe(5);
    expect(codici(seconda.righe)).toEqual([p4.codice, p3.codice]);
  });

  it("cerca a parole (anche nel contatto) o per codice", async () => {
    expect(codici((await elencoPipeline(socio(), richiesta({ comune: COMUNE, testo: "agenzia finta" }))).righe)).toEqual([p2.codice, p1.codice]);
    expect(codici((await elencoPipeline(socio(), richiesta({ testo: p3.codice }))).righe)).toEqual([p3.codice]);
  });

  it("comuni e zone per i filtri", async () => {
    const { comuni, zone } = await opzioniPipeline(socio());
    expect(comuni).toEqual(expect.arrayContaining([COMUNE, "Città Esempio"]));
    expect(zone).toEqual(expect.arrayContaining(["Zona Alta", "Zona Bassa", "Centro"]));
  });

  it("i numeri in testa seguono gli annunci", async () => {
    const prima = await riepilogoPipeline(socio(), oggi);
    const scaduto = await nuovo({ comune: "Paese del Riepilogo", via: "Via Conta", civico: "1", quando: traGiorni(-1) });
    const dopo = await riepilogoPipeline(socio(), oggi);
    expect(dopo).toMatchObject({
      inPipeline: prima.inPipeline + 1,
      daChiamare: prima.daChiamare + 1,
      scaduti: prima.scaduti + 1,
      inEvidenza: prima.inEvidenza + 1,
      archiviati: prima.archiviati,
    });
    await archiviaAnnuncio(socio(), scaduto.beneId, "in_pausa");
    // In archivio non conta più: né in Pipeline né tra le scadenze.
    expect(await riepilogoPipeline(socio(), oggi)).toMatchObject({ ...prima, archiviati: prima.archiviati + 1 });
  });

  it("il riepilogo conta in valutazione gli stessi stati dell'evidenza", async () => {
    const prima = await riepilogoPipeline(socio(), oggi);
    const offerta = await nuovo({ comune: "Paese del Riepilogo", via: "Via Valuta", civico: "1", stato: "offerta_fatta" });
    expect(await riepilogoPipeline(socio(), oggi)).toMatchObject({
      inValutazione: prima.inValutazione + 1,
      inEvidenza: prima.inEvidenza + 1,
      daChiamare: prima.daChiamare,
    });
    await cambiaStato(socio(), offerta.beneId, "da_vedere");
    expect(await riepilogoPipeline(socio(), oggi)).toMatchObject({ inValutazione: prima.inValutazione, inEvidenza: prima.inEvidenza });
  });
});

describe("Pipeline: filtro per contatto (dalla rubrica)", () => {
  it("solo gli annunci di cui la persona è il contatto, anche insieme agli altri filtri", async () => {
    expect(codici((await elencoPipeline(socio(), richiesta({ contatto: agenzia }))).righe).sort()).toEqual([p1.codice, p2.codice].sort());
    expect(codici((await elencoPipeline(socio(), richiesta({ contatto: agenzia, categoria: "fraz" }))).righe)).toEqual([p2.codice]);
    // Il contatto dei dati di prova: il suo annuncio, nessuno della Pipeline di prova.
    const agente = codici((await elencoPipeline(socio(), richiesta({ contatto: CONTATTI.agente }))).righe);
    expect(agente.length).toBeGreaterThan(0);
    expect(agente).not.toContain(p1.codice);
    // Una persona senza annunci: niente (e nessun errore).
    expect((await elencoPipeline(socio(), richiesta({ contatto: CONTATTI.investitore }))).righe).toEqual([]);
  });
});

describe("Chiamate: i Da chiamare raggruppati per contatto", () => {
  it("una telefonata per contatto, chi ha più immobili prima, i senza contatto in fondo", async () => {
    const gruppi = await chiamate(socio());
    const indiceAgenzia = gruppi.findIndex((g) => g.contatto?.id === agenzia);
    const agenziaProva = gruppi[indiceAgenzia];
    expect(agenziaProva?.contatto).toMatchObject({ nome: "Agenzia Prova Finta", telefono: "+39 000 1111111" });
    // p2 ha il Quando, p1 no: prima p2.
    expect(codici(agenziaProva?.immobili ?? [])).toEqual([p2.codice, p1.codice]);
    const ultimo = gruppi.at(-1);
    expect(ultimo?.contatto).toBeNull();
    expect(codici(ultimo?.immobili ?? [])).toContain(p5.codice);
    expect(indiceAgenzia).toBeLessThan(gruppi.length - 1);
    // Solo i «Da chiamare»: niente da vedere, trattative, offerte o archivio.
    const tutti = gruppi.flatMap((g) => codici(g.immobili));
    expect(tutti).not.toContain(p3.codice);
    expect(tutti).not.toContain(p4.codice);
    for (let i = 1; i < gruppi.length - 1; i += 1) {
      expect(gruppi[i - 1]?.immobili.length ?? 0).toBeGreaterThanOrEqual(gruppi[i]?.immobili.length ?? 0);
    }
  });
});

describe("Nuovo annuncio: doppioni per link e per indirizzo", () => {
  it("lo stesso link, anche con www e parametri di tracciamento, è un doppione: non si crea niente", async () => {
    const prima = await quantiBeni();
    const esito = await creaAnnuncio(socio(), {
      link: "https://www.annunci.esempio.test/1?utm_source=prova",
      comune: "Comune Mai Visto",
      struttura: "da_decidere",
      stato: "da_chiamare",
    });
    expect(esito).toMatchObject({ creato: false, doppione: { beneId: BENI.mercato, per: "link", stato: "da_offrire" } });
    expect(await quantiBeni()).toBe(prima);
  });

  it("lo stesso indirizzo (lo stesso nome leggibile) è un doppione, anche con un altro link", async () => {
    const esito = await creaAnnuncio(socio(), {
      link: "https://annunci.esempio.test/un-altro-annuncio",
      comune: "Città Esempio",
      via: "Via delle Prove",
      civico: "1",
      zona: "Centro",
      struttura: "da_decidere",
      stato: "da_chiamare",
    });
    expect(esito).toMatchObject({ creato: false, doppione: { beneId: BENI.mercato, per: "indirizzo" } });
  });

  it("un doppione già in Archivio lo dice", async () => {
    const vecchio = await nuovo({ comune: "Paese dell'Archivio", via: "Via Lasciata", civico: "9" });
    await archiviaAnnuncio(socio(), vecchio.beneId, "venduto_ritirato");
    const esito = await creaAnnuncio(socio(), { comune: "Paese dell'Archivio", via: "Via Lasciata", civico: "9", struttura: "acquisto", stato: "da_vedere" });
    expect(esito).toMatchObject({ creato: false, doppione: { beneId: vecchio.beneId, codice: vecchio.codice, stato: "archiviato" } });
  });

  it("crea immobile e annuncio: codice ML, nome composto dal database, link pulito", async () => {
    const esito = await nuovo({
      comune: "Paese Nuovo",
      via: "Via Inventata",
      civico: "12",
      interno: "Scala B",
      zona: "Borgo",
      link: "annunci.esempio.test/nuovo-annuncio?fbclid=abc",
      tipologia: "appartamento",
      prezzoRichiesto: 150_000,
      fonte: "Portale di prova",
      prossimaMossa: "Chiamare per la visita",
      quando: traGiorni(1),
    });
    expect(esito.codice).toMatch(/^ML-\d{3,}$/);
    expect(esito.nome).toBe("Paese Nuovo - Via Inventata 12 Scala B (Borgo)");
    const { righe } = await come<{ link: string; canale: string; tipologia: string }>(pg, "admin", "select link, canale, tipologia from public.beni where id = $1", [
      esito.beneId,
    ]);
    expect(righe[0]).toEqual({ link: "https://annunci.esempio.test/nuovo-annuncio", canale: "mercato", tipologia: "appartamento" });
    expect(await annuncioNelDb(esito.beneId)).toMatchObject({ stato: "da_chiamare", prezzo: 150_000, contatto_id: null });
  });

  it("link non valido, o contatto scelto e nuovo insieme: errore e niente di creato", async () => {
    const prima = await quantiBeni();
    await expect(
      creaAnnuncio(socio(), { link: "non è un link", comune: "Paese Errato", struttura: "da_decidere", stato: "da_chiamare" }),
    ).rejects.toMatchObject({ codice: "vincolo" });
    await expect(
      creaAnnuncio(socio(), {
        comune: "Paese Errato",
        struttura: "da_decidere",
        stato: "da_chiamare",
        contattoId: CONTATTI.agente,
        nuovoContatto: { nome: "Altro Finto", privato: false },
      }),
    ).rejects.toMatchObject({ codice: "regola" });
    expect(await quantiBeni()).toBe(prima);
  });

  it("un contatto nuovo che c'è già in rubrica (stesso telefono) non si duplica", async () => {
    const esito = await nuovo({
      comune: "Paese dei Contatti",
      via: "Via Rubrica",
      civico: "1",
      nuovoContatto: { nome: "Nome Diverso Finto", telefono: "+390000000003", privato: false },
    });
    expect((await annuncioNelDb(esito.beneId))?.contatto_id).toBe(CONTATTI.agente);
    expect(esito.contatto).toMatchObject({ id: CONTATTI.agente, nome: "Agente Immaginario", trovatoPer: "telefono", aggiunti: [], nonSalvati: [] });
  });

  // Le prove sui contatti usano annunci «Da vedere»: le Chiamate restano quelle della prova sulle Chiamate.
  it("un omonimo con un altro telefono è un'altra persona (due filiali): si crea un contatto nuovo", async () => {
    const prima = await nuovo({
      comune: "Paese degli Omonimi",
      via: "Via Filiale",
      civico: "1",
      stato: "da_vedere",
      nuovoContatto: { nome: "Agenzia Omonima Finta", telefono: "+39 000 3333333", privato: false },
    });
    const seconda = await nuovo({
      comune: "Paese degli Omonimi",
      via: "Via Filiale",
      civico: "2",
      stato: "da_vedere",
      nuovoContatto: { nome: "agenzia omonima finta", telefono: "+39 000 4444444", privato: false },
    });
    expect(prima.contatto).toMatchObject({ trovatoPer: null });
    expect(seconda.contatto).toMatchObject({ trovatoPer: null, nome: "agenzia omonima finta" });
    expect(seconda.contatto?.id).not.toBe(prima.contatto?.id);
    const { righe } = await come<{ telefono: string }>(
      pg,
      "admin",
      "select k.telefono from public.annunci a join public.contatti k on k.id = a.contatto_id where a.bene_id = $1",
      [seconda.beneId],
    );
    expect(righe[0]?.telefono).toBe("+39 000 4444444");
    // Il solo nome, senza recapiti, non contraddice nessuno dei due: si usa uno dei contatti che ci sono.
    const terza = await nuovo({
      comune: "Paese degli Omonimi",
      via: "Via Filiale",
      civico: "3",
      stato: "da_vedere",
      nuovoContatto: { nome: "Agenzia Omonima Finta", privato: false },
    });
    expect(terza.contatto).toMatchObject({ trovatoPer: "nome", aggiunti: [], nonSalvati: [] });
    expect([prima.contatto?.id, seconda.contatto?.id]).toContain(terza.contatto?.id);
  });

  it("lo stesso nome senza recapiti in rubrica: si usa quel contatto e gli si aggiungono telefono ed email", async () => {
    const prima = await nuovo({
      comune: "Paese degli Omonimi",
      via: "Via Proprietario",
      civico: "1",
      stato: "da_vedere",
      nuovoContatto: { nome: "Proprietario Senza Numero Finto", privato: true },
    });
    const seconda = await nuovo({
      comune: "Paese degli Omonimi",
      via: "Via Proprietario",
      civico: "2",
      stato: "da_vedere",
      nuovoContatto: { nome: "Proprietario senza numero finto", telefono: "+39 000 5555555", email: "Proprietario.Finto@Esempio.test", privato: true },
    });
    expect(seconda.contatto).toMatchObject({
      id: prima.contatto?.id,
      nome: "Proprietario Senza Numero Finto",
      trovatoPer: "nome",
      aggiunti: ["telefono", "email"],
      nonSalvati: [],
    });
    const { righe } = await come<{ telefono: string; email: string }>(pg, "admin", "select telefono, email from public.contatti where id = $1", [
      prima.contatto?.id,
    ]);
    expect(righe[0]).toEqual({ telefono: "+39 000 5555555", email: "proprietario.finto@esempio.test" });
  });

  it("conta prima l'email, poi il telefono; un recapito che non coincide non si copia", async () => {
    const conEmail = await nuovo({
      comune: "Paese degli Omonimi",
      via: "Via Recapiti",
      civico: "1",
      stato: "da_vedere",
      nuovoContatto: { nome: "Contatto Email Finto", email: "email.finta@esempio.test", privato: false },
    });
    const conTelefono = await nuovo({
      comune: "Paese degli Omonimi",
      via: "Via Recapiti",
      civico: "2",
      stato: "da_vedere",
      nuovoContatto: { nome: "Contatto Telefono Finto", telefono: "+39 000 6666666", privato: false },
    });
    // Email di uno, telefono e nome dell'altro: vince l'email, e il telefono dell'altro non si copia.
    const misto = await nuovo({
      comune: "Paese degli Omonimi",
      via: "Via Recapiti",
      civico: "3",
      stato: "da_vedere",
      nuovoContatto: { nome: "Contatto Telefono Finto", telefono: "+39 000 6666666", email: "email.finta@esempio.test", privato: false },
    });
    expect(misto.contatto).toMatchObject({ id: conEmail.contatto?.id, trovatoPer: "email", aggiunti: [], nonSalvati: ["telefono"] });
    // Un telefono che non è di nessuno si aggiunge al contatto trovato per email.
    const nuovoNumero = await nuovo({
      comune: "Paese degli Omonimi",
      via: "Via Recapiti",
      civico: "4",
      stato: "da_vedere",
      nuovoContatto: { nome: "Nome Qualsiasi Finto", telefono: "+39 000 7777777", email: "email.finta@esempio.test", privato: false },
    });
    expect(nuovoNumero.contatto).toMatchObject({ id: conEmail.contatto?.id, trovatoPer: "email", aggiunti: ["telefono"], nonSalvati: [] });
    // Trovato per telefono, con un'altra email in rubrica: quella scritta non la sostituisce.
    const altraEmail = await nuovo({
      comune: "Paese degli Omonimi",
      via: "Via Recapiti",
      civico: "5",
      stato: "da_vedere",
      nuovoContatto: { nome: "Nome Qualsiasi Finto", telefono: "+390007777777", email: "altra.finta@esempio.test", privato: false },
    });
    expect(altraEmail.contatto).toMatchObject({ id: conEmail.contatto?.id, trovatoPer: "telefono", aggiunti: [], nonSalvati: ["email"] });
    const { righe } = await come<{ id: string; telefono: string | null; email: string | null }>(
      pg,
      "admin",
      "select id, telefono, email from public.contatti where id = any($1::uuid[]) order by nome",
      [[conEmail.contatto?.id, conTelefono.contatto?.id]],
    );
    expect(righe).toEqual([
      { id: conEmail.contatto?.id, telefono: "+39 000 7777777", email: "email.finta@esempio.test" },
      { id: conTelefono.contatto?.id, telefono: "+39 000 6666666", email: null },
    ]);
  });

  it("un proprietario nuovo entra in rubrica come venditore", async () => {
    const esito = await nuovo({ comune: "Paese dei Contatti", via: "Via Rubrica", civico: "2", nuovoContatto: { nome: "Proprietario Finto Nuovo", privato: true } });
    const { righe } = await come<{ nome: string; categorie: string[] }>(
      pg,
      "admin",
      "select k.nome, k.categorie from public.annunci a join public.contatti k on k.id = a.contatto_id where a.bene_id = $1",
      [esito.beneId],
    );
    expect(righe[0]).toEqual({ nome: "Proprietario Finto Nuovo", categorie: ["venditore"] });
  });

  it("le Note mie le scrive solo l'amministratore", async () => {
    await expect(
      creaAnnuncio(socio(), { comune: "Paese delle Note", via: "Via Mia", civico: "1", struttura: "da_decidere", stato: "da_chiamare", noteMie: "Scritta dal socio" }),
    ).rejects.toMatchObject({ codice: "permesso" });
    const esito = await creaAnnuncio(admin(), {
      comune: "Paese delle Note",
      via: "Via Mia",
      civico: "2",
      struttura: "da_decidere",
      stato: "da_chiamare",
      noteMie: "Nota finta dell'amministratore",
    });
    if (!esito.creato) throw new Error("doppione inatteso");
    const { righe } = await come<{ note_mie: string | null }>(pg, "admin", "select note_mie from public.beni_riservati where id = $1", [esito.beneId]);
    expect(righe[0]?.note_mie).toBe("Nota finta dell'amministratore");
  });

  it("chi non è interno, o non ha fatto la seconda verifica, non inserisce", async () => {
    for (const utente of [utenteDiProva("tecnico"), utenteDiProva("investitore"), utenteDiProva("socio", { aal: "aal1" })]) {
      await expect(
        creaAnnuncio(utente, { comune: "Paese Vietato", via: "Via Chiusa", civico: "1", struttura: "da_decidere", stato: "da_chiamare" }),
        utente.email,
      ).rejects.toMatchObject({ codice: "permesso" });
    }
  });
});

describe("Stati, Archivio con motivo e ritorno in Pipeline", () => {
  it("cambio rapido di stato dalla riga", async () => {
    const annuncio = await nuovo({ comune: "Paese degli Stati", via: "Via Uno", civico: "1" });
    expect(await cambiaStato(socio(), annuncio.beneId, "da_vedere")).toMatchObject({ codice: annuncio.codice, prima: "da_chiamare", stato: "da_vedere" });
    expect(await annuncioNelDb(annuncio.beneId)).toMatchObject({ stato: "da_vedere", motivo: null });
  });

  it("archiviare vuole il motivo: data, motivo e fin dove eravamo arrivati", async () => {
    const annuncio = await nuovo({ comune: "Paese degli Stati", via: "Via Due", civico: "2", stato: "offerta_fatta", prezzoRichiesto: 180_000 });
    expect(await archiviaAnnuncio(socio(), annuncio.beneId, "prezzo_numeri")).toMatchObject({ prima: "offerta_fatta", stato: "archiviato" });
    expect(await annuncioNelDb(annuncio.beneId)).toMatchObject({ stato: "archiviato", motivo: "prezzo_numeri", stato_prima: "offerta_fatta", archiviato: true });

    // Esce dalla Pipeline ed entra nell'Archivio.
    expect(codici((await elencoPipeline(socio(), richiesta({ comune: "Paese degli Stati" }))).righe)).not.toContain(annuncio.codice);
    expect(codici((await elencoPipeline(socio(), richiesta({ comune: "Paese degli Stati", stato: "archiviato" }))).righe)).toContain(annuncio.codice);
    const archivio = await elencoArchivio(socio(), { filtri: { motivo: "prezzo_numeri", testo: "Paese degli Stati" }, pagina: 1, perPagina: 50 });
    const riga = archivio.righe.find((r) => r.beneId === annuncio.beneId);
    expect(riga).toMatchObject({ codice: annuncio.codice, motivo: "prezzo_numeri", statoPrima: "offerta_fatta", prezzo: 180_000 });
    expect(riga?.archiviatoIl).toBeTruthy();
    expect(await motiviArchivio(socio())).toEqual(expect.arrayContaining([expect.objectContaining({ motivo: "prezzo_numeri" })]));

    await expect(archiviaAnnuncio(socio(), annuncio.beneId, "zona")).rejects.toMatchObject({ codice: "regola" });
  });

  it("«Rimetti in Pipeline» riporta allo stato di prima e toglie motivo e data", async () => {
    const annuncio = await nuovo({ comune: "Paese degli Stati", via: "Via Tre", civico: "3", stato: "trattativa" });
    await archiviaAnnuncio(socio(), annuncio.beneId, "in_pausa");
    expect(await rimettiInPipeline(socio(), annuncio.beneId)).toMatchObject({ prima: "archiviato", stato: "trattativa" });
    expect(await annuncioNelDb(annuncio.beneId)).toMatchObject({ stato: "trattativa", motivo: null, archiviato: false });
    await expect(rimettiInPipeline(socio(), annuncio.beneId)).rejects.toMatchObject({ codice: "regola" });
  });

  it("dall'Archivio si torna anche scegliendo un altro stato", async () => {
    const annuncio = await nuovo({ comune: "Paese degli Stati", via: "Via Quattro", civico: "4" });
    await archiviaAnnuncio(socio(), annuncio.beneId, "zona");
    expect(await cambiaStato(socio(), annuncio.beneId, "da_offrire")).toMatchObject({ prima: "archiviato", stato: "da_offrire" });
    expect(await annuncioNelDb(annuncio.beneId)).toMatchObject({ stato: "da_offrire", motivo: null, archiviato: false });
  });

  it("il database rifiuta un archiviato senza motivo", async () => {
    const annuncio = await nuovo({ comune: "Paese degli Stati", via: "Via Cinque", civico: "5" });
    const esito = await come(pg, "socio", "update public.annunci set stato = 'archiviato' where bene_id = $1", [annuncio.beneId]);
    expect(esito.codice).toBe("23514");
  });

  it("chi non può vedere l'annuncio non lo cambia", async () => {
    const annuncio = await nuovo({ comune: "Paese degli Stati", via: "Via Sei", civico: "6" });
    for (const utente of [utenteDiProva("tecnico"), utenteDiProva("cliente"), utenteDiProva("admin", { aal: "aal1" })]) {
      await expect(cambiaStato(utente, annuncio.beneId, "da_vedere"), utente.email).rejects.toMatchObject({ codice: "non_trovato" });
      await expect(archiviaAnnuncio(utente, annuncio.beneId, "zona"), utente.email).rejects.toMatchObject({ codice: "non_trovato" });
      await expect(rimettiInPipeline(utente, annuncio.beneId), utente.email).rejects.toMatchObject({ codice: "non_trovato" });
    }
    expect(await annuncioNelDb(annuncio.beneId)).toMatchObject({ stato: "da_chiamare" });
  });
});

describe("Annuncio dalla scheda", () => {
  it("si modificano i campi della Pipeline e il link (pulito) del bene", async () => {
    const annuncio = await nuovo({ comune: "Paese della Scheda", via: "Via Salva", civico: "1" });
    const esito = await salvaAnnuncio(socio(), annuncio.beneId, {
      link: "https://annunci.esempio.test/scheda?utm_medium=prova",
      prezzoRichiesto: 150_000,
      struttura: "acquisto",
      stato: "da_offrire",
      categoria: "cambio_uso",
      prossimaMossa: "Richiamare l'agenzia",
      quando: traGiorni(1),
      contattoId: CONTATTI.agente,
    });
    expect(esito).toEqual({ codice: annuncio.codice, nome: "Paese della Scheda - Via Salva 1", creato: false, contatto: null });
    expect(await annuncioNelDb(annuncio.beneId)).toMatchObject({ stato: "da_offrire", prezzo: 150_000, contatto_id: CONTATTI.agente });
    const dati = await annuncioDaModificare(socio(), annuncio.beneId);
    expect(dati).toMatchObject({
      link: "https://annunci.esempio.test/scheda",
      esclusione: null,
      annuncio: { struttura: "acquisto", categoria: "cambio_uso", prossimaMossa: "Richiamare l'agenzia", quando: traGiorni(1) },
    });
  });

  it("i campi lasciati vuoti si svuotano", async () => {
    const annuncio = await nuovo({ comune: "Paese della Scheda", via: "Via Svuota", civico: "1", prezzoRichiesto: 90_000, fonte: "Passaparola", contattoId: CONTATTI.agente });
    await salvaAnnuncio(socio(), annuncio.beneId, { struttura: "da_decidere" });
    expect(await annuncioDaModificare(socio(), annuncio.beneId)).toMatchObject({
      annuncio: { prezzoRichiesto: null, fonte: null, contattoId: null, stato: "da_chiamare" },
    });
  });

  it("un link già di un altro immobile è un doppione", async () => {
    const annuncio = await nuovo({ comune: "Paese della Scheda", via: "Via Doppia", civico: "1" });
    await expect(salvaAnnuncio(socio(), annuncio.beneId, { link: "https://annunci.esempio.test/1", struttura: "da_decidere" })).rejects.toMatchObject({
      codice: "doppione",
    });
  });

  it("un immobile fuori Pipeline ci entra; un lotto d'asta no", async () => {
    const creato = await comeEConferma(pg, "admin", "insert into public.beni (canale, comune, via, civico) values ('altro', 'Paese Fuori', 'Via Sola', '1') returning id");
    const id = (creato.rows[0] as { id: string }).id;
    expect(await annuncioDaModificare(socio(), id)).toMatchObject({ annuncio: null, esclusione: null, operazioneId: null, lottoId: null });
    expect(await salvaAnnuncio(socio(), id, { struttura: "da_decidere", prezzoRichiesto: 120_000 })).toMatchObject({ creato: true });
    expect(await annuncioNelDb(id)).toMatchObject({ stato: "da_chiamare", prezzo: 120_000 });

    // La pagina manda al lotto chi voleva mettere l'immobile in Pipeline.
    const { righe: lotti } = await come<{ id: string }>(pg, "admin", "select id from public.lotti where bene_id = $1", [BENI.asta]);
    expect(await annuncioDaModificare(socio(), BENI.asta)).toMatchObject({ annuncio: null, esclusione: "lotto", lottoId: lotti[0]?.id });
    await expect(salvaAnnuncio(socio(), BENI.asta, { struttura: "da_decidere" })).rejects.toMatchObject({ codice: "regola" });
  });

  it("un immobile con l'operazione o di un cliente non entra in Pipeline, nemmeno scrivendo l'indirizzo a mano", async () => {
    expect(await annuncioDaModificare(socio(), BENI.operazione)).toMatchObject({ annuncio: null, esclusione: "operazione", operazioneId: OPERAZIONI.o1 });
    await expect(salvaAnnuncio(socio(), BENI.operazione, { struttura: "da_decidere" })).rejects.toMatchObject({
      codice: "regola",
      message: expect.stringContaining("ha già un'operazione") as unknown,
    });
    expect(await annuncioDaModificare(admin(), BENI.clienteA)).toMatchObject({ annuncio: null, esclusione: "cliente", operazioneId: null });
    await expect(
      salvaAnnuncio(admin(), BENI.clienteA, { struttura: "da_decidere", link: "https://annunci.esempio.test/cliente-finto" }),
    ).rejects.toMatchObject({ codice: "regola", message: expect.stringContaining("immobile di un cliente") as unknown });
    // Un lotto che è diventato operazione resta un lotto: si segue dalle Aste.
    expect(await annuncioDaModificare(socio(), BENI.operazione2)).toMatchObject({ annuncio: null, esclusione: "lotto", operazioneId: OPERAZIONI.o2 });
    // Niente di scritto: né l'annuncio né il link sul bene.
    expect(await annuncioNelDb(BENI.operazione)).toBeUndefined();
    expect(await annuncioNelDb(BENI.clienteA)).toBeUndefined();
    const { righe } = await come<{ link: string | null }>(pg, "admin", "select link from public.beni where id = $1", [BENI.clienteA]);
    expect(righe[0]?.link).toBeNull();
  });

  it("un contatto scritto dalla scheda: il risultato dice quale contatto della rubrica è finito sull'annuncio", async () => {
    const annuncio = await nuovo({ comune: "Paese della Scheda", via: "Via Contatto", civico: "1", stato: "da_vedere" });
    const esito = await salvaAnnuncio(socio(), annuncio.beneId, { struttura: "da_decidere", nuovoContatto: { nome: "Agenzia Prova Finta", privato: false } });
    expect(esito.contatto).toMatchObject({ id: agenzia, trovatoPer: "nome", aggiunti: [], nonSalvati: [] });
    expect((await annuncioNelDb(annuncio.beneId))?.contatto_id).toBe(agenzia);
  });

  it("in Archivio si correggono i campi ma lo stato resta archiviato", async () => {
    const annuncio = await nuovo({ comune: "Paese della Scheda", via: "Via Archiviata", civico: "1" });
    await archiviaAnnuncio(socio(), annuncio.beneId, "capitale");
    await salvaAnnuncio(socio(), annuncio.beneId, { struttura: "acquisto", stato: "da_vedere", prezzoRichiesto: 99_000 });
    expect(await annuncioNelDb(annuncio.beneId)).toMatchObject({ stato: "archiviato", motivo: "capitale", prezzo: 99_000 });
  });

  it("i collaboratori non leggono né scrivono annunci, nemmeno sull'immobile del loro cantiere", async () => {
    const tecnico = utenteDiProva("tecnico");
    expect(await annuncioDaModificare(tecnico, BENI.clienteA)).toBeNull();
    expect(await annuncioDaModificare(tecnico, BENI.mercato)).toBeNull();
    expect(await annuncioDaModificare(utenteDiProva("socio", { aal: "aal1" }), BENI.mercato)).toBeNull();
    await expect(salvaAnnuncio(tecnico, BENI.clienteA, { struttura: "da_decidere" })).rejects.toMatchObject({ codice: "permesso" });
  });

  it("contatti proposti: agenti e venditori della rubrica, più quello già scelto", async () => {
    const proposti = (await contattiPerAnnuncio(socio())).map((c) => c.id);
    expect(proposti).toContain(CONTATTI.agente);
    expect(proposti).not.toContain(CONTATTI.impresa);
    expect((await contattiPerAnnuncio(socio(), CONTATTI.impresa)).map((c) => c.id)).toContain(CONTATTI.impresa);
    expect(await contattiPerAnnuncio(utenteDiProva("tecnico"))).toEqual([]);
    expect(await contattiPerAnnuncio(utenteDiProva("investitore"))).toEqual([]);
  });
});

describe("I valori del codice sono quelli dei vincoli del database", () => {
  it("annunci: stato, struttura, motivo, categoria; beni: occupazione", async () => {
    expect(await valoriAmmessi(pg, "annunci", "stato")).toEqual([...STATI].sort());
    expect(await valoriAmmessi(pg, "annunci", "struttura")).toEqual([...STRUTTURE].sort());
    expect(await valoriAmmessi(pg, "annunci", "motivo")).toEqual([...MOTIVI].sort());
    expect(await valoriAmmessi(pg, "annunci", "categoria")).toEqual([...CATEGORIE].sort());
    expect(await valoriAmmessi(pg, "beni", "occupazione")).toEqual([...OCCUPAZIONI].sort());
  });
});

describe("cercaContattoEsistente: la regola dei doppioni, senza scrivere", () => {
  async function contatto(nome: string, recapiti: { telefono?: string; email?: string } = {}): Promise<string> {
    const esito = await comeEConferma(pg, "socio", "insert into public.contatti (tipo, nome, telefono, email) values ('persona', $1, $2, $3) returning id", [
      nome,
      recapiti.telefono ?? null,
      recapiti.email ?? null,
    ]);
    return (esito.rows[0] as { id: string }).id;
  }
  const cerca = (dati: { nome: string; telefono?: string; email?: string }) => comeUtente(socio(), (tx) => cercaContattoEsistente(tx, dati));
  async function quanti(): Promise<number> {
    const { righe } = await come<{ n: number }>(pg, "admin", "select count(*)::int as n from public.contatti");
    return righe[0]?.n ?? -1;
  }

  it("prima l'email, poi il telefono (le cifre), poi il nome non smentito; e non scrive niente", async () => {
    const perEmail = await contatto("Ricerca Email Finta", { email: "ricerca.email@esempio.test" });
    const perTelefono = await contatto("Ricerca Telefono Finto", { telefono: "+39 000 717-1717" });
    const perNome = await contatto("Ricerca Nome Finto");
    const prima = await quanti();

    // L'email vince anche se il telefono scritto è di un'altra persona.
    expect(await cerca({ nome: "Chiunque", email: " RICERCA.EMAIL@esempio.test ", telefono: "+39 0007171717" })).toEqual({
      id: perEmail,
      nome: "Ricerca Email Finta",
      telefono: null,
      email: "ricerca.email@esempio.test",
      trovatoPer: "email",
    });
    expect(await cerca({ nome: "Chiunque", telefono: "+39 000 7171717" })).toMatchObject({ id: perTelefono, trovatoPer: "telefono" });
    expect(await cerca({ nome: "ricerca  NOME finto" })).toMatchObject({ id: perNome, trovatoPer: "nome" });
    // Lo stesso nome con un'email diversa da quella in rubrica è un'altra persona.
    expect(await cerca({ nome: "Ricerca Email Finta", email: "altra.email@esempio.test" })).toBeNull();
    expect(await cerca({ nome: "Nessuno Così Finto" })).toBeNull();

    // Niente di scritto: nessun contatto nuovo e nessun recapito aggiunto (trovaOCreaContatto lo farebbe).
    expect(await quanti()).toBe(prima);
    const { righe } = await come<{ telefono: string | null }>(pg, "admin", "select telefono from public.contatti where id = $1", [perEmail]);
    expect(righe[0]?.telefono).toBeNull();
  });

  it("trova la stessa persona che userebbe trovaOCreaContatto", async () => {
    await contatto("Ricerca Uguale Finta", { telefono: "+39 000 8181818" });
    const dati = { nome: "Ricerca Uguale Finta", telefono: "+39 0008181818" };
    const trovato = await cerca(dati);
    const usato = await comeUtente(socio(), (tx) => trovaOCreaContatto(tx, { ...dati, privato: false }));
    expect(usato).toMatchObject({ id: trovato?.id, trovatoPer: trovato?.trovatoPer });
  });
});
