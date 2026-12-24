// Gli strumenti del server MCP: quello che Claude può leggere e scrivere nel gestionale.
// Ogni strumento gira con l'identità della persona del token (canale «mcp»), quindi valgono
// le stesse policy del gestionale e il registro attività segna che la modifica viene da qui.
//
// Regole fisse:
// - nessuno strumento scrive le Note mie (e il database le rifiuta comunque dal canale mcp);
// - le note AI si aggiungono in coda, con data e autore, e non si modificano;
// - un token di sola lettura non scrive niente.
import { z } from "zod";
import { indirizzoVoce, type GruppoScadenzario } from "@/app/(interno)/scadenze/tipi";
import {
  calcolaCessionePreliminare,
  calcolaMaxVeloce,
  calcolaRoi,
  REGIMI_ACQUISTO,
  VOCI_ALTRI_COSTI,
  type InputCalcoloRoi,
  type InputCessionePreliminare,
  type InputMaxVeloce,
  type RisultatoCalcoloRoi,
  type RisultatoCessionePreliminare,
  type ScenarioRoi,
  type VoceAltriCosti,
} from "@/conti";
import { adesso, dataIso } from "@/lib/formato";
import { normalizzaLink } from "@/lib/link";
import { modelloLike, preparaRicerca } from "@/lib/ricerca";
import { inserisciAnnuncio, trovaOCreaContatto, type ContattoUsato } from "@/server/annunci";
import { CON_RISERVATI, scriviMax } from "@/server/beni-riservati";
import { ErroreDati } from "@/server/db/errori";
import { sql, type Frammento } from "@/server/db/sql";
import type { Database, Transazione } from "@/server/db/tipi";
import { parametriInVigore } from "@/server/parametri";
import { leggiScadenzario } from "@/server/scadenzario";
import type { ContestoMcp } from "./token";

export interface Strumento<Forma extends z.ZodRawShape = z.ZodRawShape> {
  nome: string;
  titolo: string;
  descrizione: string;
  /** true = modifica dati: serve un token con permesso di scrittura. */
  scrive: boolean;
  input: Forma;
  esegui(dati: z.infer<z.ZodObject<Forma>>, ambiente: { db: Database; contesto: ContestoMcp }): Promise<unknown>;
}

function strumento<Forma extends z.ZodRawShape>(definizione: Strumento<Forma>): Strumento<Forma> {
  return definizione;
}

// ─── Valori ammessi (gli stessi delle tabelle) ────────────────────────────────────────────

const STATI_ANNUNCIO = ["da_chiamare", "da_vedere", "da_offrire", "offerta_fatta", "trattativa"] as const;
const MOTIVI = [
  "prezzo_numeri", "venduto_ritirato", "occupato", "urbanistica", "luce_distribuzione", "zona",
  "capitale", "fuori_modello", "non_convince", "in_pausa", "chiuso_senza_esito", "altro",
] as const;
const OCCUPAZIONI = ["libero", "libero_al_rogito", "occupato", "locato", "da_chiedere"] as const;
const CATEGORIE = ["fraz", "cambio_uso", "occasione"] as const;
const STRUTTURE = ["acquisto", "cessione_preliminare", "da_decidere"] as const;
const TIPOLOGIE = [
  "appartamento", "casa", "villa", "locale_commerciale", "ufficio", "magazzino", "terreno", "box", "edificio", "altro",
] as const;
const STATI_LOTTO = [
  "da_studiare", "visita_da_chiedere", "visita_fissata", "visitato", "offerta_in_preparazione",
  "offerta_depositata", "aggiudicato", "non_aggiudicato", "rinviata", "abbandonato",
] as const;
const TIPI_MOVIMENTO = ["versamento", "restituzione", "spesa", "incasso", "spostamento"] as const;
const VOCI_MOVIMENTO = [
  "acquisto", "imposte", "provvigione_acquisto", "notaio", "oneri_asta", "opere", "imprevisti", "tecnico",
  "condominio", "comune_catasto", "mutuo", "utenze", "assicurazione", "avvocato", "staging",
  "provvigione_vendita", "interessi", "compenso_gestione", "caparra", "vendita", "cessione_preliminare",
  "rimborso", "altro",
] as const;

const codice = z
  .string()
  .trim()
  .transform((v) => v.toUpperCase().replace(/\s+/g, ""))
  .pipe(z.string().regex(/^[A-Z]{2}-\d{3,}(\/\d)?$/, "Il codice è nella forma ML-031, AS-010 o RR-004."));
const data = z.iso.date("Data nella forma AAAA-MM-GG.");
const euro = z.number().nonnegative().max(100_000_000);
const testoBreve = (massimo: number) => z.string().trim().min(1).max(massimo);

// ─── Aiuti ────────────────────────────────────────────────────────────────────────────────

function soloScrittura(contesto: ContestoMcp): void {
  if (contesto.permesso !== "scrittura") throw new ErroreDati("permesso", "Questo token è di sola lettura.");
}

async function beneDaCodice(tx: Transazione, valore: string) {
  const bene = await tx.una<{ id: string; codice: string; nome: string; canale: string }>(
    sql`select id, codice, nome, canale from public.beni where codice = ${valore}`,
  );
  if (!bene) throw new ErroreDati("non_trovato", `Nessun immobile con codice ${valore}.`);
  return bene;
}

/**
 * Il contatto finito su un annuncio, come lo legge Claude: chi è, se c'era già in rubrica (e per
 * che cosa), quali recapiti scritti sono stati aggiunti e quali no perché diversi da quelli in
 * rubrica. La regola è quella del gestionale (trovaOCreaContatto, src/server/annunci.ts).
 */
function contattoUsato(c: ContattoUsato) {
  return { nome: c.nome, trovatoPer: c.trovatoPer, aggiunti: c.aggiunti, nonSalvati: c.nonSalvati };
}

/** I ROI e ROE chiave vanno in colonne numeric(9,6): fuori scala (dati assurdi) restano solo nel JSON. */
function limita(valore: number | null): number | null {
  return valore !== null && Number.isFinite(valore) && Math.abs(valore) < 999 ? valore : null;
}

/** Il Calcolo ROI in breve: i due scenari del foglio, TARGET e BEST (qui «migliore»). L'esito e le soglie stanno sul target. */
function riassuntoRoi(r: RisultatoCalcoloRoi) {
  const scenario = (s: ScenarioRoi) => ({
    prezzoAcquisto: r.scenari[s].voci.prezzoAcquisto,
    vendita: r.scenari[s].vendita,
    speseTotali: r.scenari[s].speseTotali,
    utile: r.scenari[s].utile,
    roi: r.scenari[s].roi,
    cashOut: r.scenari[s].cashOut,
    roeAnnuo: r.scenari[s].roeAnnuo,
    roeNettoAnnuo: r.scenari[s].roeNettoAnnuo,
  });
  return {
    esito: r.esito,
    offertaMax: r.offertaMax,
    prezzoLimite: r.prezzoLimite,
    target: scenario("target"),
    migliore: scenario("migliore"),
    controlli: r.controlli.map((c) => `${c.livello}: ${c.messaggio}`),
    nota: r.etichettaFiscale,
  };
}

/** La cessione del preliminare in breve, come il blocco del foglio. Null senza caparra: il blocco resta vuoto. */
function riassuntoCessione(c: RisultatoCessionePreliminare) {
  if (!c.attiva) return null;
  const scenario = (s: ScenarioRoi) => {
    const { scenario: _nome, seSalta, ...numeri } = c.scenari[s];
    return { ...numeri, seSaltaECompriamo: seSalta };
  };
  return {
    caparra: c.caparra,
    notaioRegistrazione: c.notaioRegistrazione,
    utileMinimo: c.utileMinimo,
    target: scenario("target"),
    migliore: scenario("migliore"),
    controlli: c.controlli.map((controllo) => `${controllo.livello}: ${controllo.messaggio}`),
  };
}

// ─── Strumenti ────────────────────────────────────────────────────────────────────────────

const cercaImmobile = strumento({
  nome: "cerca_immobile",
  titolo: "Cerca immobile",
  descrizione:
    "Cerca immobili (mercato libero, aste, clienti) per parole in qualsiasi ordine (indirizzo, comune, zona), per codice breve (ML-031, AS-010) o per link dell'annuncio. Restituisce codice, nome, stato in pipeline o all'asta, prezzi, offerta max e prezzo limite.",
  scrive: false,
  input: { testo: testoBreve(300), limite: z.number().int().min(1).max(50).default(15) },
  async esegui({ testo, limite }, { db, contesto }) {
    const link = /^https?:\/\/|^www\./i.test(testo) ? normalizzaLink(testo) : null;
    const { termini, codice: perCodice } = preparaRicerca(testo);
    const condizioni: Frammento[] = [];
    if (link) condizioni.push(sql`b.link = ${link}`);
    if (perCodice) condizioni.push(sql`b.codice = ${perCodice}`);
    if (!link && termini.length > 0) {
      condizioni.push(sql`(${sql.unisci(termini.map((t) => sql`b.testo_ricerca like ${modelloLike(t)}`), " and ")})`);
    }
    if (condizioni.length === 0) return { risultati: [] };
    const righe = await db.come(contesto.identita, (tx) =>
      tx.righe(sql`
        select b.codice, b.nome, b.canale, b.link, b.mq_commerciali, b.occupazione,
          br.offerta_max, br.prezzo_limite, br.fonte_max,
          a.stato as stato_pipeline, a.prezzo_richiesto, a.motivo, a.prossima_mossa, a.quando, a.categoria,
          l.stato as stato_asta, l.censimento, l.offerta_minima, l.termine_offerte, l.data_asta,
          o.stato as stato_operazione
        from public.beni b
        ${CON_RISERVATI}
        left join public.annunci a on a.bene_id = b.id
        left join public.lotti l on l.bene_id = b.id
        left join public.operazioni o on o.bene_id = b.id
        where ${sql.unisci(condizioni, " or ")}
        order by b.aggiornato_il desc
        limit ${limite}
      `),
    );
    return { risultati: righe };
  },
});

const schedaImmobile = strumento({
  nome: "scheda_immobile",
  titolo: "Scheda immobile",
  descrizione:
    "Tutto su un immobile dato il codice: dati, annuncio o lotto, ultimo calcolo, check list documentale, ultime note AI, operazione collegata. Le Note mie non sono incluse.",
  scrive: false,
  input: { codice },
  async esegui({ codice: valore }, { db, contesto }) {
    return db.come(contesto.identita, async (tx) => {
      const bene = await tx.una(sql`
        select b.id, b.codice, b.nome, b.canale, b.comune, b.via, b.civico, b.interno, b.zona, b.tipologia, b.piano,
          b.mq_commerciali, b.mq_netti, b.mq_balconi, b.mq_lordi, b.mq_giardino, b.unita_iniziali,
          b.foglio, b.particella, b.subalterno, b.categoria_catastale, b.rendita, b.occupazione, b.link,
          br.offerta_max, br.prezzo_limite, br.fonte_max, br.max_aggiornato_il
        from public.beni b ${CON_RISERVATI} where b.codice = ${valore}
      `);
      if (!bene) throw new ErroreDati("non_trovato", `Nessun immobile con codice ${valore}.`);
      const id = bene.id as string;
      const [annuncio, lotto, calcolo, checklist, noteAi, operazione] = await Promise.all([
        tx.una(sql`
          select a.stato, a.motivo, a.prezzo_richiesto, a.struttura, a.categoria, a.prossima_mossa, a.quando, a.fonte,
            k.nome as contatto, k.telefono as telefono_contatto
          from public.annunci a left join public.contatti k on k.id = a.contatto_id where a.bene_id = ${id}
        `),
        tx.una(sql`
          select tribunale, rge, numero_lotto, esperimento, prezzo_base, offerta_minima, termine_offerte, data_asta,
            visita_entro, visita, censimento, stato, prossima_mossa, quando
          from public.lotti where bene_id = ${id}
        `),
        tx.una(sql`
          select tipo, versione, esito, offerta_max, prezzo_limite, creato_il
          from public.calcoli where bene_id = ${id} order by creato_il desc limit 1
        `),
        tx.righe(sql`
          select sezione, stato, count(*)::int as voci from public.checklist_voci
          where bene_id = ${id} group by sezione, stato order by sezione, stato
        `),
        tx.righe(sql`
          select creato_il, autore, testo from public.note_ai where bene_id = ${id} order by creato_il desc limit 10
        `),
        tx.una(sql`select codice, nome, stato from public.operazioni where bene_id = ${id}`),
      ]);
      return { immobile: bene, annuncio, lotto, ultimoCalcolo: calcolo, checklist, noteAi, operazione };
    });
  },
});

const contattoInput = z
  .object({
    nome: testoBreve(160),
    telefono: z.string().trim().max(40).optional(),
    email: z.email().optional(),
    privato: z.boolean().default(false).describe("true se è il proprietario e non un'agenzia"),
  })
  .optional();

const aggiungiAnnuncio = strumento({
  nome: "aggiungi_annuncio",
  titolo: "Aggiungi annuncio da link",
  descrizione:
    "Aggiunge un immobile del mercato libero alla Pipeline (stato «Da chiamare» se non indicato), con il link dell'annuncio. Controlla i doppioni per link e per indirizzo, come il gestionale: se esiste già, non crea niente e restituisce il codice esistente. Il contatto si cerca in rubrica come nel gestionale (stessa email, poi stesso telefono, poi stesso nome se telefono ed email non lo contraddicono) e si crea solo se non c'è: il risultato dice quale contatto è stato usato e quali recapiti scritti non sono stati salvati perché diversi da quelli in rubrica.",
  scrive: true,
  input: {
    link: z.string().trim().min(4).max(600),
    comune: testoBreve(80),
    via: z.string().trim().max(120).optional(),
    civico: z.string().trim().max(20).optional(),
    interno: z.string().trim().max(40).optional(),
    zona: z.string().trim().max(60).optional(),
    tipologia: z.enum(TIPOLOGIE).optional(),
    mq: z.number().positive().max(100_000).optional(),
    prezzoRichiesto: euro.positive().optional(),
    stato: z.enum(STATI_ANNUNCIO).default("da_chiamare"),
    categoria: z.enum(CATEGORIE).optional(),
    struttura: z.enum(STRUTTURE).default("da_decidere"),
    occupazione: z.enum(OCCUPAZIONI).optional(),
    fonte: z.string().trim().max(80).optional().describe("Portale o agenzia da cui arriva"),
    prossimaMossa: z.string().trim().max(300).optional(),
    quando: data.optional(),
    contatto: contattoInput,
    notaAi: z.string().trim().max(4000).optional().describe("Una prima nota AI, in coda con data"),
  },
  async esegui(d, { db, contesto }) {
    soloScrittura(contesto);
    return db.come(contesto.identita, async (tx) => {
      // Lo stesso inserimento del gestionale (src/server/annunci.ts): link pulito, doppioni e
      // contatto si decidono allo stesso modo dai due canali. Le Note mie da qui non passano mai.
      const esito = await inserisciAnnuncio(tx, {
        link: d.link,
        comune: d.comune,
        via: d.via,
        civico: d.civico,
        interno: d.interno,
        zona: d.zona,
        tipologia: d.tipologia,
        mq: d.mq,
        occupazione: d.occupazione,
        prezzoRichiesto: d.prezzoRichiesto,
        struttura: d.struttura,
        stato: d.stato,
        categoria: d.categoria,
        prossimaMossa: d.prossimaMossa,
        quando: d.quando,
        fonte: d.fonte,
        nuovoContatto: d.contatto,
      });
      if (!esito.creato) {
        const { doppione } = esito;
        return {
          creato: false,
          doppione: true,
          codice: doppione.codice,
          nome: doppione.nome,
          trovatoPer: doppione.per,
          statoPipeline: doppione.stato,
        };
      }
      if (d.notaAi) {
        await tx.esegui(sql`
          insert into public.note_ai (bene_id, testo, autore) values (${esito.beneId}, ${d.notaAi}, ${contesto.nomeToken})
        `);
      }
      return { creato: true, codice: esito.codice, nome: esito.nome, contatto: esito.contatto ? contattoUsato(esito.contatto) : null };
    });
  },
});

const aggiornaImmobile = strumento({
  nome: "aggiorna_immobile",
  titolo: "Aggiorna immobile",
  descrizione:
    "Aggiorna un immobile dato il codice: dati dell'immobile, campi della Pipeline (prezzo richiesto, stato, prossima mossa, quando, categoria, struttura, contatto) o del lotto d'asta (stato, prossima mossa, quando). Il contatto si cerca in rubrica come in aggiungi_annuncio. Per archiviare usa archivia_immobile. Le Note mie non si possono scrivere.",
  scrive: true,
  input: {
    codice,
    tipologia: z.enum(TIPOLOGIE).optional(),
    mq: z.number().positive().max(100_000).optional(),
    occupazione: z.enum(OCCUPAZIONI).optional(),
    zona: z.string().trim().max(60).optional(),
    rendita: euro.optional(),
    prezzoRichiesto: euro.positive().optional(),
    stato: z.enum(STATI_ANNUNCIO).optional().describe("Stato in Pipeline (mercato libero)"),
    categoria: z.enum(CATEGORIE).optional(),
    struttura: z.enum(STRUTTURE).optional(),
    statoAsta: z.enum(STATI_LOTTO).optional(),
    prossimaMossa: z.string().trim().max(300).optional(),
    quando: data.nullable().optional().describe("null per togliere la data"),
    contatto: contattoInput,
  },
  async esegui(d, { db, contesto }) {
    soloScrittura(contesto);
    return db.come(contesto.identita, async (tx) => {
      const bene = await beneDaCodice(tx, d.codice);
      const cambiati: string[] = [];
      let contatto: ContattoUsato | null = null;

      const campiBene: Frammento[] = [];
      if (d.tipologia !== undefined) campiBene.push(sql`tipologia = ${d.tipologia}`);
      if (d.mq !== undefined) campiBene.push(sql`mq_commerciali = ${d.mq}`);
      if (d.occupazione !== undefined) campiBene.push(sql`occupazione = ${d.occupazione}`);
      if (d.zona !== undefined) campiBene.push(sql`zona = ${d.zona}`);
      if (d.rendita !== undefined) campiBene.push(sql`rendita = ${d.rendita}`);
      if (campiBene.length > 0) {
        await tx.esegui(sql`update public.beni set ${sql.unisci(campiBene, ", ")} where id = ${bene.id}`);
        cambiati.push("immobile");
      }

      const annuncio = await tx.una<{ id: string; stato: string }>(sql`select id, stato from public.annunci where bene_id = ${bene.id}`);
      const lotto = await tx.una<{ id: string }>(sql`select id from public.lotti where bene_id = ${bene.id}`);
      if ((d.stato || d.prezzoRichiesto || d.categoria || d.struttura || d.contatto) && !annuncio) {
        throw new ErroreDati("regola", `${bene.codice} non è in Pipeline: i campi dell'annuncio non si applicano.`);
      }
      if (d.statoAsta && !lotto) throw new ErroreDati("regola", `${bene.codice} non è un lotto d'asta.`);
      if (annuncio?.stato === "archiviato" && d.stato) {
        // Rimettere in Pipeline un archiviato toglie il motivo (lo fa il trigger).
        cambiati.push("rimesso in pipeline");
      }

      if (annuncio) {
        const campi: Frammento[] = [];
        if (d.prezzoRichiesto !== undefined) campi.push(sql`prezzo_richiesto = ${d.prezzoRichiesto}`);
        if (d.stato !== undefined) campi.push(sql`stato = ${d.stato}, motivo = null`);
        if (d.categoria !== undefined) campi.push(sql`categoria = ${d.categoria}`);
        if (d.struttura !== undefined) campi.push(sql`struttura = ${d.struttura}`);
        if (d.prossimaMossa !== undefined) campi.push(sql`prossima_mossa = ${d.prossimaMossa}`);
        if (d.quando !== undefined) campi.push(sql`quando = ${d.quando}`);
        if (d.contatto) {
          contatto = await trovaOCreaContatto(tx, d.contatto);
          campi.push(sql`contatto_id = ${contatto.id}`);
        }
        if (campi.length > 0) {
          await tx.esegui(sql`update public.annunci set ${sql.unisci(campi, ", ")} where id = ${annuncio.id}`);
          cambiati.push("pipeline");
        }
      } else if (lotto) {
        const campi: Frammento[] = [];
        if (d.statoAsta !== undefined) campi.push(sql`stato = ${d.statoAsta}`);
        if (d.prossimaMossa !== undefined) campi.push(sql`prossima_mossa = ${d.prossimaMossa}`);
        if (d.quando !== undefined) campi.push(sql`quando = ${d.quando}`);
        if (campi.length > 0) {
          await tx.esegui(sql`update public.lotti set ${sql.unisci(campi, ", ")} where id = ${lotto.id}`);
          cambiati.push("asta");
        }
      }
      return { codice: bene.codice, nome: bene.nome, aggiornati: cambiati, contatto: contatto ? contattoUsato(contatto) : null };
    });
  },
});

const archiviaImmobile = strumento({
  nome: "archivia_immobile",
  titolo: "Archivia con motivo",
  descrizione:
    "Archivia un immobile della Pipeline con il motivo (resta in Archivio con data, motivo e fin dove eravamo arrivati, e si può rimettere in Pipeline), oppure scarta un lotto d'asta dal censimento.",
  scrive: true,
  input: {
    codice,
    motivo: z.enum(MOTIVI),
    nota: z.string().trim().max(4000).optional().describe("Spiegazione: va nelle note AI, in coda con data"),
  },
  async esegui(d, { db, contesto }) {
    soloScrittura(contesto);
    return db.come(contesto.identita, async (tx) => {
      const bene = await beneDaCodice(tx, d.codice);
      const annunci = await tx.esegui(sql`
        update public.annunci set stato = 'archiviato', motivo = ${d.motivo}
        where bene_id = ${bene.id} and stato <> 'archiviato'
      `);
      let lotti = 0;
      if (annunci === 0) {
        lotti = await tx.esegui(sql`
          update public.lotti set censimento = 'scartato', stato = 'abbandonato',
            motivo_scarto = ${d.nota ? d.nota.slice(0, 300) : d.motivo}
          where bene_id = ${bene.id} and censimento <> 'scartato'
        `);
      }
      if (annunci === 0 && lotti === 0) {
        throw new ErroreDati("regola", `${bene.codice} è già archiviato o non è né in Pipeline né tra le aste.`);
      }
      if (d.nota) {
        await tx.esegui(sql`insert into public.note_ai (bene_id, testo, autore) values (${bene.id}, ${d.nota}, ${contesto.nomeToken})`);
      }
      return { codice: bene.codice, nome: bene.nome, archiviato: true, motivo: d.motivo };
    });
  },
});

const aggiungiNotaAi = strumento({
  nome: "aggiungi_nota_ai",
  titolo: "Aggiungi nota AI",
  descrizione:
    "Aggiunge una nota AI in coda, con data e autore, a un immobile, un'operazione o un cantiere (dato il codice). Le note AI non si modificano né si cancellano. Non tocca mai le Note mie.",
  scrive: true,
  input: {
    codice,
    su: z.enum(["immobile", "operazione", "cantiere"]).default("immobile"),
    testo: testoBreve(4000),
  },
  async esegui(d, { db, contesto }) {
    soloScrittura(contesto);
    return db.come(contesto.identita, async (tx) => {
      const tabella = d.su === "immobile" ? "beni" : d.su === "operazione" ? "operazioni" : "cantieri";
      const colonna = d.su === "immobile" ? "bene_id" : d.su === "operazione" ? "operazione_id" : "cantiere_id";
      const riga = await tx.una<{ id: string; nome: string }>(
        sql`select id, nome from ${sql.grezzo(`public.${tabella}`)} where codice = ${d.codice}`,
      );
      if (!riga) throw new ErroreDati("non_trovato", `Nessun ${d.su} con codice ${d.codice}.`);
      const nota = await tx.una<{ creato_il: string }>(sql`
        insert into public.note_ai (${sql.grezzo(colonna)}, testo, autore)
        values (${riga.id}, ${d.testo}, ${contesto.nomeToken})
        returning creato_il
      `);
      return { codice: d.codice, nome: riga.nome, aggiunta: true, data: nota?.creato_il };
    });
  },
});

const calcolaMaxVeloceStrumento = strumento({
  nome: "calcola_max_veloce",
  titolo: "Calcola max veloce",
  descrizione:
    "Offerta massima e prezzo limite veloci da annuncio, con i parametri in vigore: uscita target da zona (o €/mq a mano), lavori di riferimento al mq, pratiche. Con salvaSu (codice) scrive il risultato sull'immobile, se non ha già un calcolo completo. Stima, da validare col commercialista.",
  scrive: false,
  input: {
    mq: z.number().positive().max(100_000).optional(),
    zona: z.string().trim().max(60).optional(),
    uscitaEuroMq: euro.positive().optional(),
    pratiche: euro.optional(),
    senzaProvvigioneAcquisto: z.boolean().default(false).describe("true per aste e privati senza agenzia"),
    salvaSu: codice.optional(),
  },
  async esegui(d, { db, contesto }) {
    if (d.salvaSu) soloScrittura(contesto);
    return db.come(contesto.identita, async (tx) => {
      const parametri = await parametriInVigore(tx);
      let mq = d.mq ?? null;
      let zona = d.zona ?? null;
      const bene = d.salvaSu ? await beneDaCodice(tx, d.salvaSu) : null;
      if (bene && (mq === null || zona === null)) {
        const dati = await tx.una<{ mq_commerciali: string | null; zona: string | null }>(
          sql`select mq_commerciali, zona from public.beni where id = ${bene.id}`,
        );
        mq ??= dati?.mq_commerciali ? Number(dati.mq_commerciali) : null;
        zona ??= dati?.zona ?? null;
      }
      // L'input intero del motore: si calcola e si salva questo, nella forma della pagina
      // /conti/max-veloce, così /conti/[id] rifà lo stesso conto (provvigione d'acquisto compresa).
      const input: InputMaxVeloce = {
        mq,
        zona,
        uscitaEuroMq: d.uscitaEuroMq ?? null,
        pratiche: d.pratiche ?? null,
        senzaProvvigioneAcquisto: d.senzaProvvigioneAcquisto,
      };
      const risultato = calcolaMaxVeloce(input, parametri.conti.maxVeloce);
      let salvato = false;
      // Si salva l'estremo prudente: lavori al massimo di riferimento.
      const prudente = risultato.conLavoriMassimi;
      if (bene && prudente?.prezzoMax != null) {
        // Il max veloce non scavalca un Calcolo ROI né un max scritto a mano (dati riservati, 0030).
        const scritto = await scriviMax(tx, bene.id, { offertaMax: prudente.prezzoMax, prezzoLimite: prudente.prezzoLimite, fonte: "veloce" });
        await tx.esegui(sql`
          insert into public.calcoli (bene_id, tipo, versione, dati, parametri, risultato, parametri_esempio, offerta_max, prezzo_limite)
          values (${bene.id}, 'veloce',
            coalesce((select max(versione) from public.calcoli where bene_id = ${bene.id} and tipo = 'veloce'), 0) + 1,
            ${JSON.stringify(input)}::jsonb,
            ${JSON.stringify(parametri.conti.maxVeloce)}::jsonb, ${JSON.stringify(risultato)}::jsonb,
            ${parametri.diEsempio.includes("max_veloce")}, ${prudente.prezzoMax}, ${prudente.prezzoLimite})
        `);
        salvato = scritto;
      }
      return {
        ...risultato,
        controlli: risultato.controlli.map((c) => `${c.livello}: ${c.messaggio}`),
        salvatoSu: salvato ? bene?.codice : null,
        parametriDiEsempio: parametri.diEsempio.includes("max_veloce"),
      };
    });
  },
});

/** Un valore che vale nei due scenari, oppure uno per scenario: TARGET e BEST (qui «migliore»). */
const perScenario = <T extends z.ZodType>(tipo: T) => z.union([tipo, z.object({ target: tipo, migliore: tipo })]);
const importoScenari = perScenario(euro.nullable());
const frazione = (massimo: number) => z.number().min(0).max(massimo).nullable().optional();

const calcolaRoiStrumento = strumento({
  nome: "calcola_roi",
  titolo: "Calcola ROI",
  descrizione:
    "Il Calcolo ROI completo come il foglio, con i due scenari TARGET e BEST (qui «migliore») e i parametri in vigore: spese, utile, ROI, cash out, ROE annuo, offerta max e prezzo limite (soglie sul ROI del target), esito e controlli. Prezzo d'acquisto, durata e voci di costo possono essere un numero (vale nei due scenari) o un oggetto {target, migliore}; il prezzo di ogni unità è il target, prezzoMigliore il best scritto a mano. Una voce non indicata vale «mancante», non zero. Con cessione (caparra scritta) calcola anche la cessione del preliminare. Con salvaSu (codice) lo salva come preventivo dell'immobile. Stima, da validare col commercialista.",
  scrive: false,
  input: {
    prezzoAcquisto: importoScenari,
    unitaFinali: z
      .array(
        z.object({
          nome: testoBreve(80),
          mq: z.number().positive().nullable().optional(),
          prezzo: euro.nullable(),
          prezzoMigliore: euro.nullable().optional(),
        }),
      )
      .min(1)
      .max(50),
    durataMesi: perScenario(z.number().positive().max(240).nullable()),
    canale: z.enum(["mercato_libero", "asta"]).default("mercato_libero"),
    regime: z.enum(REGIMI_ACQUISTO).default("privato_seconda_casa"),
    renditaCatastale: euro.nullable().optional(),
    mqCommerciali: z.number().positive().nullable().optional(),
    notaioOneriAsta: importoScenari.optional(),
    opere: importoScenari.optional(),
    imprevisti: importoScenari.optional(),
    tecnicoPratiche: importoScenari.optional(),
    altriCosti: z
      .object(
        Object.fromEntries(VOCI_ALTRI_COSTI.map((v) => [v, euro.nullable().optional()])) as Record<
          VoceAltriCosti,
          z.ZodOptional<z.ZodNullable<typeof euro>>
        >,
      )
      .strict()
      .optional()
      .describe(`Uguali nei due scenari. Voci: ${VOCI_ALTRI_COSTI.join(", ")}. Una voce non indicata vale «mancante».`),
    parametri: z
      .object({
        provvigioneAcquisto: frazione(1),
        provvigioneVendita: frazione(1),
        tassoDenaroAnnuo: frazione(1),
        accontoOperePercentuale: frazione(1),
        accontoOpereEuro: euro.nullable().optional(),
        roiOffertaMax: frazione(10),
        roiPrezzoLimite: frazione(10),
        impostaUtile: frazione(1),
        sogliaLavoriEuroMq: z.number().min(0).max(1_000_000).nullable().optional(),
      })
      .strict()
      .optional()
      .describe("I parametri di questo calcolo, in frazioni (0.03 = 3%): quello che manca si prende dai predefiniti in vigore. Le soglie le cambia solo Luca."),
    cessione: z
      .object({
        prezzoAcquisto: importoScenari.optional().describe("Prezzo scritto nel preliminare. Se manca vale quello dell'acquisto."),
        caparra: euro.nullable(),
        notaioRegistrazione: euro.nullable().optional(),
        utileMinimo: euro.nullable().optional(),
      })
      .strict()
      .optional()
      .describe("Cessione del preliminare: senza caparra non si calcola."),
    salvaSu: codice.optional(),
  },
  async esegui(d, { db, contesto }) {
    if (d.salvaSu) soloScrittura(contesto);
    return db.come(contesto.identita, async (tx) => {
      const parametri = await parametriInVigore(tx);
      const scritti = Object.entries(d.parametri ?? {}).filter(([, valore]) => valore !== null && valore !== undefined);
      const input: InputCalcoloRoi = {
        prezzoAcquisto: d.prezzoAcquisto,
        unitaFinali: d.unitaFinali.map((u) => ({ nome: u.nome, mq: u.mq ?? null, prezzo: u.prezzo, prezzoMigliore: u.prezzoMigliore ?? null })),
        durataMesi: d.durataMesi,
        canale: d.canale,
        regime: d.regime,
        renditaCatastale: d.renditaCatastale ?? null,
        superfici: { commerciali: d.mqCommerciali ?? null },
        notaioOneriAsta: d.notaioOneriAsta,
        opere: d.opere,
        imprevisti: d.imprevisti,
        tecnicoPratiche: d.tecnicoPratiche,
        altriCosti: d.altriCosti,
        parametri: scritti.length > 0 ? Object.fromEntries(scritti) : null,
      };
      const cessioneInput: InputCessionePreliminare | null = d.cessione
        ? {
            prezzoAcquisto: d.cessione.prezzoAcquisto ?? null,
            caparra: d.cessione.caparra,
            notaioRegistrazione: d.cessione.notaioRegistrazione ?? null,
            utileMinimo: d.cessione.utileMinimo ?? null,
          }
        : null;
      const risultato = calcolaRoi(input, parametri.conti);
      const cessione = cessioneInput ? calcolaCessionePreliminare(input, cessioneInput, parametri.conti) : null;
      let salvatoSu: string | null = null;
      if (d.salvaSu) {
        const bene = await beneDaCodice(tx, d.salvaSu);
        // Stessa forma del gestionale (src/server/moduli/conti.ts): la cessione sta dentro i dati e il risultato.
        const dati = cessioneInput ? { ...input, cessione: cessioneInput } : input;
        await tx.esegui(sql`
          insert into public.calcoli (bene_id, tipo, versione, titolo, dati, parametri, risultato, parametri_esempio,
            offerta_max, prezzo_limite, roi_target, roe_target, esito)
          values (${bene.id}, 'preventivo',
            coalesce((select max(versione) from public.calcoli where bene_id = ${bene.id} and tipo = 'preventivo'), 0) + 1,
            ${`Da ${contesto.nomeToken}`.slice(0, 120)},
            ${JSON.stringify(dati)}::jsonb, ${JSON.stringify(parametri.conti)}::jsonb, ${JSON.stringify({ ...risultato, cessione })}::jsonb,
            ${parametri.diEsempio.some((g) => ["calcolo", "vendite", "imposte"].includes(g))},
            ${risultato.offertaMax}, ${risultato.prezzoLimite},
            ${limita(risultato.scenari.target.roi)}, ${limita(risultato.scenari.target.roeAnnuo)},
            ${risultato.esito === "incompleto" ? null : risultato.esito})
        `);
        if (risultato.offertaMax !== null) {
          await scriviMax(tx, bene.id, { offertaMax: risultato.offertaMax, prezzoLimite: risultato.prezzoLimite, fonte: "calcolo" });
        }
        salvatoSu = bene.codice;
      }
      return {
        ...riassuntoRoi(risultato),
        cessione: cessione ? riassuntoCessione(cessione) : null,
        salvatoSu,
        parametriDiEsempio: parametri.diEsempio,
      };
    });
  },
});

const registraMovimento = strumento({
  nome: "registra_movimento",
  titolo: "Registra movimento di cassa",
  descrizione:
    "Registra un movimento di cassa: versamento, restituzione, spesa, incasso o spostamento tra salvadanai. Il salvadanaio si indica col suo nome o col codice dell'operazione; l'importo è sempre positivo (il verso lo dà il tipo). Spese e incassi vogliono la voce; gli spostamenti il salvadanaio di destinazione.",
  scrive: true,
  input: {
    data: data.optional().describe("Predefinita: oggi"),
    salvadanaio: testoBreve(120),
    tipo: z.enum(TIPI_MOVIMENTO),
    importo: euro.positive(),
    descrizione: testoBreve(300),
    voce: z.enum(VOCI_MOVIMENTO).optional(),
    verso: z.string().trim().max(120).optional().describe("Solo per gli spostamenti: il salvadanaio che riceve"),
    persona: z.string().trim().max(160).optional().describe("Chi versa o riceve, o chi ha pagato di tasca"),
    fuoriBanca: z.boolean().default(false),
    previsto: z.boolean().default(false),
    note: z.string().trim().max(2000).optional(),
  },
  async esegui(d, { db, contesto }) {
    soloScrittura(contesto);
    return db.come(contesto.identita, async (tx) => {
      const trova = async (testo: string) => {
        const s = await tx.una<{ id: string; nome: string }>(sql`
          select s.id, s.nome from public.salvadanai s
          left join public.operazioni o on o.id = s.operazione_id
          left join public.contatti k on k.id = s.contatto_id
          where s.attivo and (lower(s.nome) = lower(${testo}) or o.codice = upper(${testo})
            or public.normalizza(k.nome) = public.normalizza(${testo}))
          limit 1
        `);
        if (!s) throw new ErroreDati("non_trovato", `Nessun salvadanaio «${testo}».`);
        return s;
      };
      const da = await trova(d.salvadanaio);
      const verso = d.verso ? await trova(d.verso) : null;
      const persona = d.persona
        ? await tx.una<{ id: string }>(sql`
            select id from public.contatti where anonimizzato_il is null and public.normalizza(nome) = public.normalizza(${d.persona}) limit 1
          `)
        : null;
      if (d.persona && !persona) throw new ErroreDati("non_trovato", `Nessuna persona «${d.persona}» in rubrica.`);
      const movimento = await tx.una<{ id: string; effetto_banca: string }>(sql`
        insert into public.movimenti (data, salvadanaio_id, tipo, verso_salvadanaio_id, voce, descrizione, importo,
          contatto_id, fuori_banca, previsto, note)
        values (coalesce(${d.data ?? null}::date, current_date), ${da.id}, ${d.tipo}, ${verso?.id ?? null}, ${d.voce ?? null},
          ${d.descrizione}, ${d.importo}, ${persona?.id ?? null}, ${d.fuoriBanca}, ${d.previsto}, ${d.note ?? null})
        returning id, effetto_banca
      `);
      return {
        registrato: true,
        salvadanaio: da.nome,
        verso: verso?.nome ?? null,
        tipo: d.tipo,
        importo: d.importo,
        effettoBanca: Number(movimento?.effetto_banca ?? 0),
      };
    });
  },
});

// Gli stessi gruppi della pagina Scadenze (?mostra=): soldi, aste, lavori.
const GRUPPI_SCADENZE = ["soldi", "aste", "lavori"] as const satisfies readonly GruppoScadenzario[];

const scadenzeSettimana = strumento({
  nome: "scadenze_settimana",
  titolo: "Scadenze della settimana",
  descrizione:
    "Le scadenze di questa settimana, da oggi a domenica, da tutti i moduli: termini delle offerte e aste, visite, Quando della Pipeline, fatture da incassare o pagare, tranche e prossimi passi di Renovation, rimborsi e distribuzioni agli investitori, attività dei cantieri, scadenze scritte a mano. Sono le stesse voci della pagina Scadenze del gestionale: prima le scadute ancora aperte (tutte, dalla più vecchia), poi quelle della settimana. Con «settimane» guarda più avanti, fino alla domenica di quella settimana; con «gruppo» solo soldi (pagamenti, incassi e fisco), aste (aste e visite) o lavori.",
  scrive: false,
  input: {
    settimane: z.number().int().min(1).max(26).default(1),
    gruppo: z.enum(GRUPPI_SCADENZE).optional(),
    conScadute: z.boolean().default(true),
  },
  async esegui({ settimane, gruppo, conScadute }, { db, contesto }) {
    // Oggi a Roma, come la pagina: la settimana va da lunedì a domenica, non «oggi più sette giorni».
    const oggi = dataIso(adesso());
    const elenco = await db.come(contesto.identita, (tx) => leggiScadenzario(tx, { oggi, settimane, gruppo }));
    const voci = conScadute ? elenco.voci : elenco.voci.filter((v) => v.data >= oggi);
    return {
      oggi,
      fino: elenco.fine,
      scaduteAperte: elenco.scadute,
      daPagare: elenco.somme.daPagare,
      daIncassare: elenco.somme.daIncassare,
      scadenze: voci.map((v) => ({
        data: v.data,
        ora: v.ora,
        tipo: v.tipo,
        titolo: v.titolo,
        importo: v.importo,
        codice: v.codice,
        nome: v.nome,
        riferimento: v.riferimento,
        scaduta: v.data < oggi,
        // La pagina del gestionale dove la voce si guarda o si chiude, come nello scadenzario.
        pagina: indirizzoVoce(v),
      })),
    };
  },
});

export const STRUMENTI: readonly Strumento[] = [
  cercaImmobile,
  schedaImmobile,
  aggiungiAnnuncio,
  aggiornaImmobile,
  archiviaImmobile,
  aggiungiNotaAi,
  calcolaMaxVeloceStrumento,
  calcolaRoiStrumento,
  registraMovimento,
  scadenzeSettimana,
] as unknown as readonly Strumento[];
