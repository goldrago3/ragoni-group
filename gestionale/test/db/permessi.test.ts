// Matrice dei permessi: per ogni tabella e ogni ruolo, quante righe legge, quante ne può
// modificare e se può inserirne. I numeri vengono dai dati di prova (aiuto.ts): ogni ruolo
// ha qualcosa di suo e qualcosa che non deve vedere. «negato» = permesso negato da
// Postgres (codice 42501), prima ancora delle policy.
//
// Una prova finale controlla che ogni tabella dello schema public sia nella matrice: una
// tabella nuova senza la sua riga qui fa fallire le prove.
//
// I ruoli che finiscono in «_aal1» sono persone entrate con la sola password. Amministratore e
// soci così non hanno nessun ruolo (0004). Collaboratori, investitori e clienti ce l'hanno solo se
// il server dice che non hanno un'app di autenticazione (0048): con l'app attiva («_app_aal1»), o
// se il server non lo dice («_taciuta_aal1»), leggono soltanto il proprio profilo e quello che è
// pubblicato sul sito, come chi non ha nessun ruolo.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { PGlite } from "@electric-sql/pglite";
import {
  BENI, CANTIERI, CONTATTI, OPERAZIONI, POSIZIONI, SAL, UTENTI, come, creaDatabaseDiProva, type Chi, type Esito, type OpzioniCome,
} from "./aiuto";

type Ruolo =
  | "anon"
  | "estraneo"
  | "admin"
  | "admin_aal1"
  | "socio"
  | "socio_aal1"
  | "disattivato"
  | "tecnico"
  | "direttore"
  | "impresa"
  | "tecnico_b"
  | "investitore"
  | "investitore2"
  | "cliente"
  | "cliente2"
  // 0048, con la sola password. Senza un'app di autenticazione: come dopo il codice.
  | "tecnico_aal1"
  | "investitore2_aal1"
  | "cliente_aal1"
  // Con l'app attiva e il codice ancora da scrivere: nessun ruolo.
  | "tecnico_app_aal1"
  | "investitore_app_aal1"
  | "cliente_app_aal1"
  // Il server non dice niente sulla seconda verifica: nessun ruolo.
  | "tecnico_taciuta_aal1";

const RUOLI: Ruolo[] = [
  "anon", "estraneo", "admin", "admin_aal1", "socio", "socio_aal1", "disattivato", "tecnico",
  "direttore", "impresa", "tecnico_b", "investitore", "investitore2", "cliente", "cliente2",
  "tecnico_aal1", "investitore2_aal1", "cliente_aal1",
  "tecnico_app_aal1", "investitore_app_aal1", "cliente_app_aal1", "tecnico_taciuta_aal1",
];
const INTERNI: Ruolo[] = ["admin", "socio"];

/** Chi è la persona di prova di un ruolo della matrice, e con quali claims arriva dal server. */
const VARIANTI: Partial<Record<Ruolo, { chi: Chi; opzioni: OpzioniCome }>> = {
  admin_aal1: { chi: "admin", opzioni: { aal: "aal1" } },
  socio_aal1: { chi: "socio", opzioni: { aal: "aal1" } },
  tecnico_aal1: { chi: "tecnico", opzioni: { aal: "aal1", secondaVerifica: "assente" } },
  investitore2_aal1: { chi: "investitore2", opzioni: { aal: "aal1", secondaVerifica: "assente" } },
  cliente_aal1: { chi: "cliente", opzioni: { aal: "aal1", secondaVerifica: "assente" } },
  tecnico_app_aal1: { chi: "tecnico", opzioni: { aal: "aal1", secondaVerifica: "attiva" } },
  investitore_app_aal1: { chi: "investitore", opzioni: { aal: "aal1", secondaVerifica: "attiva" } },
  cliente_app_aal1: { chi: "cliente", opzioni: { aal: "aal1", secondaVerifica: "attiva" } },
  tecnico_taciuta_aal1: { chi: "tecnico", opzioni: { aal: "aal1", secondaVerifica: "taciuta" } },
};

function chiDi(ruolo: Ruolo): { chi: Chi; opzioni: OpzioniCome } {
  return VARIANTI[ruolo] ?? { chi: ruolo as Chi, opzioni: { aal: "aal2" } };
}

/**
 * Chi non ha un'app di autenticazione, con la sola password vede e fa quello che vede e fa dopo
 * il codice (0048): nella matrice vale la riga del ruolo di base.
 */
const COME_CON_IL_CODICE: Partial<Record<Ruolo, Ruolo>> = {
  tecnico_aal1: "tecnico",
  investitore2_aal1: "investitore2",
  cliente_aal1: "cliente",
};
/** Chi non ha nessun ruolo pur avendo un profilo attivo: legge solo la propria riga di profili. */
const SENZA_RUOLO: Ruolo[] = ["admin_aal1", "socio_aal1", "tecnico_app_aal1", "investitore_app_aal1", "cliente_app_aal1", "tecnico_taciuta_aal1"];

type Attesa = number | "negato" | "tutte";

interface RigaMatrice {
  /** Righe lette da ogni ruolo. Chi non è elencato legge 0 (anon: negato). */
  lettura: Partial<Record<Ruolo, Attesa>>;
  /** Righe modificabili. Chi non è elencato: 0 (anon: negato). */
  modifica?: Partial<Record<Ruolo, Attesa>>;
  /** Come si prova la modifica (di default: set id = id). */
  set?: string;
  /** Inserimento: interni e ruoli elencati possono; per gli altri si prova che è negato. */
  inserimento?: "solo_interni" | "nessuno" | "a_parte" | "solo_admin";
}

/** Gli interni leggono tutto; collaboratori, investitori e clienti quello che è elencato. */
function interniEPoi(altri: Partial<Record<Ruolo, Attesa>> = {}): Partial<Record<Ruolo, Attesa>> {
  return { admin: "tutte", socio: "tutte", ...altri };
}

const SOLO_INTERNI: RigaMatrice = { lettura: interniEPoi(), modifica: interniEPoi(), inserimento: "solo_interni" };
const NEGATO_A_TUTTI = Object.fromEntries(RUOLI.map((r) => [r, "negato"])) as Record<Ruolo, Attesa>;

// Ruoli che vedono il cantiere A (tecnico, direttore lavori, impresa) o il B (tecnico_b),
// e i due clienti.
const MATRICE: Record<string, RigaMatrice> = {
  // --- Migrazioni 0001-0003 (sito) ---
  amministratori: { lettura: { admin: 1, admin_aal1: 1 }, modifica: { ...NEGATO_A_TUTTI }, inserimento: "nessuno" },
  richieste: { lettura: interniEPoi(), modifica: interniEPoi(), set: "note = note", inserimento: "nessuno" },
  iscritti: { lettura: interniEPoi(), modifica: interniEPoi(), set: "note = note", inserimento: "nessuno" },
  immobili: {
    lettura: { ...Object.fromEntries(RUOLI.map((r) => [r, 1])), admin: "tutte", socio: "tutte" },
    modifica: interniEPoi(),
    inserimento: "solo_interni",
  },
  immobili_foto: {
    lettura: { ...Object.fromEntries(RUOLI.map((r) => [r, 1])), admin: "tutte", socio: "tutte" },
    modifica: interniEPoi(),
    inserimento: "solo_interni",
  },
  progetti: {
    lettura: { ...Object.fromEntries(RUOLI.map((r) => [r, 1])), admin: "tutte", socio: "tutte" },
    modifica: interniEPoi(),
    inserimento: "solo_interni",
  },
  progetti_foto: {
    lettura: { ...Object.fromEntries(RUOLI.map((r) => [r, 1])), admin: "tutte", socio: "tutte" },
    modifica: interniEPoi(),
    inserimento: "solo_interni",
  },

  // --- 0004 fondamenta ---
  _migrazioni: { lettura: { ...NEGATO_A_TUTTI }, modifica: { ...NEGATO_A_TUTTI }, set: "nome = nome", inserimento: "nessuno" },
  profili: {
    lettura: {
      admin: "tutte", socio: "tutte", disattivato: 1, tecnico: 1, direttore: 1,
      impresa: 1, tecnico_b: 1, investitore: 1, investitore2: 1, cliente: 1, cliente2: 1,
      ...Object.fromEntries(SENZA_RUOLO.map((r) => [r, 1])),
    },
    modifica: { admin: "tutte" },
    inserimento: "solo_admin",
  },
  inviti: { lettura: { admin: "tutte" }, modifica: { admin: "tutte" }, set: "revocato_il = revocato_il", inserimento: "solo_admin" },
  tentativi_accesso: { lettura: { ...NEGATO_A_TUTTI }, modifica: { ...NEGATO_A_TUTTI }, set: "riuscito = riuscito", inserimento: "nessuno" },
  contatori_frequenza: { lettura: { ...NEGATO_A_TUTTI }, modifica: { ...NEGATO_A_TUTTI }, set: "conteggio = conteggio", inserimento: "nessuno" },
  contatori_codici: { lettura: { ...NEGATO_A_TUTTI }, modifica: { ...NEGATO_A_TUTTI }, set: "ultimo = ultimo", inserimento: "nessuno" },
  registro: { lettura: interniEPoi(), modifica: { ...NEGATO_A_TUTTI }, set: "evento = evento", inserimento: "nessuno" },
  parametri: { lettura: interniEPoi(), modifica: { ...NEGATO_A_TUTTI }, inserimento: "solo_admin" },
  token_mcp: {
    lettura: { admin: "tutte", socio: 1 },
    modifica: { admin: "tutte", socio: 1 },
    set: "revocato_il = now()",
    inserimento: "solo_interni",
  },

  // --- 0005 anagrafiche ---
  // 0020: collaboratori e clienti non leggono più la rubrica (note, categorie, dati fiscali): le
  // persone dei loro cantieri arrivano da contatti_cantiere(), con nome, ruoli, telefono ed email.
  contatti: SOLO_INTERNI,
  contatti_riservati: { lettura: { admin: "tutte" }, modifica: { admin: "tutte" }, set: "iban_finale = iban_finale", inserimento: "solo_admin" },
  contatti_storico: SOLO_INTERNI,
  beni: {
    lettura: interniEPoi({ tecnico: 1, direttore: 1, impresa: 1, tecnico_b: 1, cliente: 1, cliente2: 1 }),
    modifica: interniEPoi(),
    inserimento: "solo_interni",
  },
  // 0030: offerta max, prezzo limite e Note mie solo per gli interni, anche dei beni che
  // collaboratori e clienti leggono (prova a parte qui sotto). Nessuno cancella a mano.
  beni_riservati: SOLO_INTERNI,
  operazioni: SOLO_INTERNI,
  // 0020: l'impresa non legge la riga (c'è il budget del committente): i suoi cantieri arrivano da
  // cantieri_impresa(), senza budget (prova in test/db/moduli/cantieri.test.ts).
  cantieri: {
    lettura: interniEPoi({ tecnico: 1, direttore: 1, tecnico_b: 1, cliente: 1, cliente2: 1 }),
    modifica: interniEPoi(),
    inserimento: "solo_interni",
  },
  cantieri_assegnazioni: {
    lettura: interniEPoi({ tecnico: 1, direttore: 1, impresa: 1, tecnico_b: 1 }),
    modifica: interniEPoi(),
    inserimento: "solo_interni",
  },
  // 0020: le note dei collegamenti restano agli interni; chi lavora nel cantiere lo dice contatti_cantiere().
  collegamenti: SOLO_INTERNI,
  // 0040: degli 8 documenti, quello d'identità lo legge e lo modifica solo l'amministratore.
  documenti: {
    lettura: interniEPoi({
      socio: 7, tecnico: 2, direttore: 2, impresa: 2, tecnico_b: 1, investitore: 1, investitore2: 1, cliente: 1, cliente2: 1,
    }),
    modifica: interniEPoi({ socio: 7 }),
    inserimento: "a_parte",
  },
  note_ai: { lettura: interniEPoi(), modifica: { ...NEGATO_A_TUTTI }, inserimento: "solo_interni" },
  // 0020: il cliente legge il suo cronoprogramma da cronoprogramma_cliente(), senza note né responsabile.
  attivita: {
    lettura: interniEPoi({ tecnico: 2, direttore: 2, impresa: 2, tecnico_b: 1 }),
    modifica: interniEPoi(),
    inserimento: "solo_interni",
  },

  // --- 0006 mercato e aste ---
  annunci: SOLO_INTERNI,
  lotti: SOLO_INTERNI,
  esiti_asta: SOLO_INTERNI,
  calcoli: { lettura: interniEPoi(), modifica: { ...NEGATO_A_TUTTI }, inserimento: "solo_interni" },
  checklist_voci: SOLO_INTERNI,
  sopralluoghi: SOLO_INTERNI,

  // --- 0007 operazioni e cassa ---
  operazioni_gate: { lettura: interniEPoi(), modifica: interniEPoi(), inserimento: "nessuno" },
  unita: SOLO_INTERNI,
  ripartizioni: SOLO_INTERNI,
  salvadanai: SOLO_INTERNI,
  movimenti: SOLO_INTERNI,
  quadrature: { lettura: interniEPoi(), modifica: { ...NEGATO_A_TUTTI }, inserimento: "solo_interni" },
  estratti_conto: SOLO_INTERNI,
  righe_estratto: SOLO_INTERNI,
  posizioni: { lettura: interniEPoi({ investitore: 1, investitore2: 1 }), modifica: interniEPoi(), inserimento: "solo_interni" },
  flussi: { lettura: interniEPoi({ investitore: 2, investitore2: 2 }), modifica: interniEPoi(), inserimento: "solo_interni" },
  // 0019: le stime si aggiungono e basta (nessun update né delete per nessuno).
  stime_posizioni: { lettura: interniEPoi(), modifica: { ...NEGATO_A_TUTTI }, inserimento: "solo_interni" },
  // 0019: le note interne di posizioni e flussi, solo per gli interni. L'investitore legge le sue
  // posizioni e i loro flussi, non le loro note (prova a parte qui sotto).
  posizioni_note: SOLO_INTERNI,
  flussi_note: SOLO_INTERNI,

  // --- 0008 Renovation e cantieri ---
  // 0039: la scheda di trattativa (profilo, budget, partner, note) resta agli interni; il cliente
  // legge le sue offerte e i suoi incarichi attraverso mio_cliente_renovation().
  clienti_renovation: SOLO_INTERNI,
  offerte_renovation: { lettura: interniEPoi({ cliente: 1 }), modifica: interniEPoi(), inserimento: "solo_interni" },
  offerte_righe: { lettura: interniEPoi({ cliente: 2 }), modifica: interniEPoi(), inserimento: "solo_interni" },
  incarichi: { lettura: interniEPoi({ cliente: 1 }), modifica: interniEPoi(), inserimento: "solo_interni" },
  incarichi_tranche: { lettura: interniEPoi({ cliente: 3 }), modifica: interniEPoi(), inserimento: "solo_interni" },
  // 0020: i prezzi di riferimento del computo non vanno alle imprese (lavorazioni_cantiere() senza prezzi).
  computo_voci: {
    lettura: interniEPoi({ tecnico: 2, direttore: 2, tecnico_b: 1, cliente: 2, cliente2: 1 }),
    modifica: interniEPoi(),
    inserimento: "solo_interni",
  },
  preventivi: {
    lettura: interniEPoi({ tecnico: 2, direttore: 2, impresa: 1, tecnico_b: 1, cliente: 1 }),
    modifica: interniEPoi(),
    inserimento: "solo_interni",
  },
  preventivi_voci: {
    lettura: interniEPoi({ tecnico: 2, direttore: 2, impresa: 1, tecnico_b: 1, cliente: 1 }),
    modifica: interniEPoi(),
    inserimento: "solo_interni",
  },
  prezziario: { lettura: interniEPoi(), modifica: { ...NEGATO_A_TUTTI }, inserimento: "solo_interni" },
  sal: {
    lettura: interniEPoi({ tecnico: 2, direttore: 2, impresa: 1, tecnico_b: 1, cliente: 1, cliente2: 1 }),
    modifica: interniEPoi(),
    inserimento: "solo_interni",
  },
  sal_voci: {
    lettura: interniEPoi({ tecnico: 2, direttore: 2, impresa: 1, tecnico_b: 1, cliente: 1, cliente2: 1 }),
    modifica: interniEPoi(),
    inserimento: "solo_interni",
  },
  varianti: {
    lettura: interniEPoi({ tecnico: 1, direttore: 1, impresa: 1, tecnico_b: 1, cliente: 1, cliente2: 1 }),
    modifica: interniEPoi(),
    inserimento: "solo_interni",
  },
  pagamenti: {
    lettura: interniEPoi({ tecnico: 2, direttore: 2, impresa: 1, tecnico_b: 1, cliente: 2, cliente2: 1 }),
    modifica: interniEPoi(),
    inserimento: "solo_interni",
  },
  diario: {
    lettura: interniEPoi({ tecnico: 2, direttore: 2, impresa: 2, tecnico_b: 1, cliente: 1, cliente2: 1 }),
    // Il tecnico modifica la sua nota interna (non visibile al cliente), nient'altro.
    modifica: interniEPoi({ tecnico: 1 }),
    inserimento: "a_parte",
  },

  // --- 0009 fatture ---
  fatture: { lettura: interniEPoi({ cliente: 1 }), modifica: interniEPoi(), inserimento: "solo_interni" },
  fatture_righe: { lettura: interniEPoi({ cliente: 1 }), modifica: interniEPoi(), inserimento: "solo_interni" },
  // 0040: la nota interna della fattura e l'ultimo messaggio dello SDI, che il cliente non legge con la riga.
  fatture_interne: SOLO_INTERNI,
  scadenze: SOLO_INTERNI,
  importazioni: { lettura: interniEPoi(), modifica: { ...NEGATO_A_TUTTI }, inserimento: "solo_interni" },

  // --- 0036 area riservata: gli avvisi nascono dai trigger; l'investitore segna letti i suoi ---
  avvisi: { lettura: interniEPoi(), modifica: {}, set: "letto_il = letto_il", inserimento: "nessuno" },
};

let pg: PGlite;
const totali = new Map<string, number>();

beforeAll(async () => {
  pg = await creaDatabaseDiProva();
  for (const tabella of Object.keys(MATRICE)) {
    const r = await pg.query<{ n: number }>(`select count(*)::int as n from public.${tabella}`);
    totali.set(tabella, r.rows[0]?.n ?? 0);
  }
});

afterAll(async () => {
  await pg?.close();
});

/** Tutte le persone di prova, amministratore compreso: per il token di Supabase senza canale. */
const PERSONE = Object.keys(UTENTI) as (keyof typeof UTENTI)[];

/**
 * Un inserimento che copia una riga esistente della tabella (tranne le colonne generate): basta a
 * provare chi può aggiungere righe. null se la tabella è vuota.
 */
async function inserimentoDi(tabella: string): Promise<{ testo: string; parametri: unknown[] } | null> {
  const generate = await pg.query<{ column_name: string }>(
    `select column_name from information_schema.columns
     where table_schema = 'public' and table_name = $1 and (is_generated = 'ALWAYS' or identity_generation = 'ALWAYS')`,
    [tabella],
  );
  const escluse = new Set(generate.rows.map((c) => c.column_name));
  const tutte = await pg.query<{ column_name: string }>(
    `select column_name from information_schema.columns where table_schema = 'public' and table_name = $1 order by ordinal_position`,
    [tabella],
  );
  const colonne = tutte.rows.map((c) => c.column_name).filter((c) => !escluse.has(c));
  const esempio = await pg.query<{ riga: unknown }>(`select to_jsonb(t) as riga from public.${tabella} t limit 1`);
  const dati = esempio.rows[0]?.riga;
  if (!dati) return null;
  const elenco = colonne.map((c) => `"${c}"`).join(", ");
  return {
    testo: `insert into public.${tabella} (${elenco}) select ${elenco} from jsonb_populate_record(null::public.${tabella}, $1)`,
    parametri: [JSON.stringify(dati)],
  };
}

function attesaPer(riga: Partial<Record<Ruolo, Attesa>> | undefined, ruolo: Ruolo, tabella: string): number | "negato" {
  const valore = riga?.[COME_CON_IL_CODICE[ruolo] ?? ruolo] ?? (ruolo === "anon" ? "negato" : 0);
  if (valore === "tutte") return totali.get(tabella) ?? 0;
  return valore;
}

describe("matrice dei permessi", () => {
  for (const [tabella, riga] of Object.entries(MATRICE)) {
    describe(tabella, () => {
      it("lettura per ruolo", async () => {
        const visto: Record<string, number | "negato" | string> = {};
        const atteso: Record<string, number | "negato"> = {};
        for (const ruolo of RUOLI) {
          const { chi, opzioni } = chiDi(ruolo);
          const r = await come<{ n: number }>(pg, chi, `select count(*)::int as n from public.${tabella}`, [], opzioni);
          visto[ruolo] = r.codice === "42501" ? "negato" : r.errore ? `errore: ${r.errore}` : (r.righe[0]?.n ?? 0);
          atteso[ruolo] = attesaPer(riga.lettura, ruolo, tabella);
        }
        expect(visto).toEqual(atteso);
      });

      it("modifica per ruolo", async () => {
        const visto: Record<string, number | "negato" | string> = {};
        const atteso: Record<string, number | "negato"> = {};
        for (const ruolo of RUOLI) {
          const { chi, opzioni } = chiDi(ruolo);
          const r = await come(pg, chi, `update public.${tabella} set ${riga.set ?? "id = id"}`, [], opzioni);
          visto[ruolo] = r.codice === "42501" ? "negato" : r.errore ? `errore: ${r.errore}` : r.toccate;
          atteso[ruolo] = attesaPer(riga.modifica, ruolo, tabella);
        }
        expect(visto).toEqual(atteso);
      });

      it("cancellazione: nessuno fuori dagli interni (e il tecnico solo ciò che può modificare)", async () => {
        for (const ruolo of RUOLI) {
          if (INTERNI.includes(ruolo)) continue;
          const { chi, opzioni } = chiDi(ruolo);
          const r = await come(pg, chi, `delete from public.${tabella}`, [], opzioni);
          const esito = r.codice === "42501" ? "negato" : r.errore ? `errore: ${r.errore}` : r.toccate;
          expect([0, "negato"], `${ruolo} cancella da ${tabella}: ${String(esito)}`).toContain(esito);
        }
      });

      if (riga.inserimento !== "a_parte") {
        it("inserimento negato a chi non è autorizzato", async () => {
          const inserimento = await inserimentoDi(tabella);
          if (!inserimento) return;
          for (const ruolo of RUOLI) {
            const autorizzato =
              (riga.inserimento === "solo_interni" && INTERNI.includes(ruolo)) ||
              (riga.inserimento === "solo_admin" && ruolo === "admin");
            if (autorizzato) continue;
            const { chi, opzioni } = chiDi(ruolo);
            const r = await come(pg, chi, inserimento.testo, inserimento.parametri, opzioni);
            expect(r.codice, `${ruolo} inserisce in ${tabella}: ${r.errore ?? "riuscito"}`).toBe("42501");
          }
        });
      }

      // La Data API e GraphQL di Supabase ricevono dal browser il token della persona, senza il
      // canale che mette solo il server: con quello nessuno, amministratore compreso, legge o
      // scrive una riga (policy solo_dal_server e funzioni dei ruoli, migrazione 0031).
      it("token di Supabase senza canale: niente da leggere né da scrivere, per nessuno", async () => {
        const inserimento = await inserimentoDi(tabella);
        const opzioni = { tokenSupabase: true };
        const negatoOErrore = (r: Esito) => (r.codice === "42501" ? "negato" : r.errore ? `errore: ${r.errore}` : null);
        for (const persona of PERSONE) {
          const lettura = await come<{ n: number }>(pg, persona, `select count(*)::int as n from public.${tabella}`, [], opzioni);
          const modifica = await come(pg, persona, `update public.${tabella} set ${riga.set ?? "id = id"}`, [], opzioni);
          const cancellazione = await come(pg, persona, `delete from public.${tabella}`, [], opzioni);
          const visto = {
            lettura: negatoOErrore(lettura) ?? lettura.righe[0]?.n,
            modifica: negatoOErrore(modifica) ?? modifica.toccate,
            cancellazione: negatoOErrore(cancellazione) ?? cancellazione.toccate,
            // Nessun inserimento passa: sempre 42501 (permesso o policy), mai un altro errore.
            inserimento: inserimento ? ((await come(pg, persona, inserimento.testo, inserimento.parametri, opzioni)).codice ?? "riuscito") : "42501",
          };
          expect(visto, `${persona} su ${tabella}`).toEqual({
            lettura: visto.lettura === "negato" ? "negato" : 0,
            modifica: visto.modifica === "negato" ? "negato" : 0,
            cancellazione: visto.cancellazione === "negato" ? "negato" : 0,
            inserimento: "42501",
          });
        }
      });
    });
  }

  it("ogni tabella di public con la RLS ha la policy restrittiva solo_dal_server (0031)", async () => {
    const r = await pg.query<{ nome: string; policy: { permissive: string; cmd: string; roles: string[]; qual: string; with_check: string } | null }>(
      `select c.relname as nome,
         (select to_jsonb(p) from pg_policies p
          where p.schemaname = 'public' and p.tablename = c.relname and p.policyname = 'solo_dal_server') as policy
       from pg_class c join pg_namespace n on n.oid = c.relnamespace
       where n.nspname = 'public' and c.relkind in ('r', 'p') and c.relrowsecurity order by 1`,
    );
    expect(r.rows.length).toBeGreaterThan(50);
    const sbagliate = r.rows
      .filter(({ policy: p }) =>
        !p || p.permissive !== "RESTRICTIVE" || p.cmd !== "ALL" || p.roles.join(",") !== "authenticated" ||
        !/canale_valido\(\)/.test(p.qual ?? "") || !/canale_valido\(\)/.test(p.with_check ?? ""),
      )
      .map((t) => t.nome);
    expect(sbagliate, "tabelle senza la policy solo_dal_server (vedi la migrazione 0031 per aggiungerla)").toEqual([]);
  });

  it("ogni tabella dello schema public è nella matrice e ha la RLS attiva", async () => {
    const r = await pg.query<{ nome: string; rls: boolean }>(
      `select c.relname as nome, c.relrowsecurity as rls from pg_class c
       join pg_namespace n on n.oid = c.relnamespace
       where n.nspname = 'public' and c.relkind = 'r' order by 1`,
    );
    const mancanti = r.rows.filter((t) => !(t.nome in MATRICE)).map((t) => t.nome);
    expect(mancanti, "tabelle senza riga nella matrice").toEqual([]);
    const senzaRls = r.rows.filter((t) => !t.rls).map((t) => t.nome);
    expect(senzaRls, "tabelle senza RLS").toEqual([]);
  });

  it("le viste girano con i permessi di chi chiede", async () => {
    const r = await pg.query<{ nome: string; opzioni: string[] | null }>(
      `select c.relname as nome, c.reloptions as opzioni from pg_class c
       join pg_namespace n on n.oid = c.relnamespace
       where n.nspname = 'public' and c.relkind = 'v'`,
    );
    for (const vista of r.rows) {
      expect(vista.opzioni ?? [], `vista ${vista.nome}`).toContain("security_invoker=true");
    }
  });
});

// La RLS sceglie le righe, non le colonne: quello che un esterno non deve leggere sta in una
// tabella accanto, solo per gli interni. Qui la prova che con le sue righe non arriva anche il resto.
describe("colonne riservate: le righe sì, le note e le valutazioni no", () => {
  it("l'investitore legge le sue posizioni e i loro flussi, non le loro note interne", async () => {
    const posizioni = await come<{ id: string }>(pg, "investitore2", "select id from public.posizioni");
    expect(posizioni.righe.map((r) => r.id)).toEqual([POSIZIONI.investitore2O2]);
    const flussi = await come<{ id: string }>(pg, "investitore2", "select id from public.flussi");
    expect(flussi.righe).toHaveLength(2);
    const notaPosizione = "select testo from public.posizioni_note where id = $1";
    const noteFlussi = "select n.testo from public.flussi_note n join public.flussi f on f.id = n.id where f.posizione_id = $1";
    // Le note di quella posizione e dei suoi flussi ci sono: l'amministratore le legge…
    expect((await come(pg, "admin", notaPosizione, [POSIZIONI.investitore2O2])).righe).toHaveLength(1);
    expect((await come(pg, "admin", noteFlussi, [POSIZIONI.investitore2O2])).righe).toHaveLength(2);
    // …per l'investitore della posizione non esistono, e non c'è errore che lo tradisca.
    for (const testo of [notaPosizione, noteFlussi]) {
      const r = await come(pg, "investitore2", testo, [POSIZIONI.investitore2O2]);
      expect(r.errore).toBeNull();
      expect(r.righe).toEqual([]);
    }
    // Nelle righe che legge, la colonna delle note non c'è più.
    for (const tabella of ["posizioni", "flussi"]) {
      expect((await come(pg, "investitore2", `select note from public.${tabella}`)).codice, tabella).toBe("42703");
    }
  });

  it("il cliente legge la fattura che gli abbiamo emesso, non la sua nota interna (0040)", async () => {
    const fattura = await pg.query<{ id: string }>(
      "select id from public.fatture where direzione = 'attiva' and controparte_id = $1 and stato = 'emessa'",
      [CONTATTI.cliente],
    );
    const id = fattura.rows[0]?.id ?? "";
    await pg.query(
      "insert into public.fatture_interne (id, note, sdi_messaggio) values ($1, 'Nota finta: sollecitare il pagamento.', '[Simulazione] Consegnata.')",
      [id],
    );
    try {
      expect((await come<{ id: string }>(pg, "cliente", "select id from public.fatture")).righe.map((r) => r.id)).toEqual([id]);
      const nota = "select note, sdi_messaggio from public.fatture_interne where id = $1";
      expect((await come(pg, "admin", nota, [id])).righe).toHaveLength(1);
      const r = await come(pg, "cliente", nota, [id]);
      expect(r.errore).toBeNull();
      expect(r.righe).toEqual([]);
      // Nella riga che legge, la colonna delle note non c'è più.
      expect((await come(pg, "cliente", "select note from public.fatture")).codice).toBe("42703");
    } finally {
      await pg.query("delete from public.fatture_interne where id = $1", [id]);
    }
  });

  it("i documenti d'identità li legge, carica e cancella solo l'amministratore; un documento lo cancella solo lui (0040)", async () => {
    const identita = "select id from public.documenti where tipo = 'identita'";
    expect((await come(pg, "admin", identita)).righe).toHaveLength(1);
    for (const chi of ["socio", "tecnico", "investitore", "cliente"] as const) {
      const r = await come(pg, chi, identita);
      expect(r.errore, chi).toBeNull();
      expect(r.righe, chi).toEqual([]);
    }
    // Il socio non ne carica e non trasforma in documento d'identità un altro documento.
    const nuovo = `insert into public.documenti (titolo, tipo, percorso, nome_file, mime, dimensione, impronta, contatto_id)
      values ('Carta d''identità finta', 'identita', 'contatti/prova/identita.pdf', 'identita.pdf', 'application/pdf', 100, repeat('9', 64), $1)`;
    expect((await come(pg, "socio", nuovo, [CONTATTI.investitore2])).codice).toBe("42501");
    expect((await come(pg, "admin", nuovo, [CONTATTI.investitore2])).errore).toBeNull();
    expect((await come(pg, "socio", "update public.documenti set tipo = 'identita' where tipo = 'visura'")).codice).toBe("42501");
    // Cancellare: il socio non tocca nessuna riga, l'amministratore sì (come() annulla tutto dopo).
    expect((await come(pg, "socio", "delete from public.documenti where tipo = 'visura'")).toccate).toBe(0);
    expect((await come(pg, "admin", "delete from public.documenti where tipo = 'visura'")).toccate).toBe(1);
  });

  it("collaboratori e cliente leggono il bene del loro cantiere, non offerta max, prezzo limite e Note mie", async () => {
    for (const chi of ["tecnico", "direttore", "impresa", "cliente"] as const) {
      const bene = await come(pg, chi, "select id from public.beni where id = $1", [BENI.clienteA]);
      expect(bene.righe, chi).toHaveLength(1);
      const riservati = await come(pg, chi, "select * from public.beni_riservati where id = $1", [BENI.clienteA]);
      expect(riservati.errore, chi).toBeNull();
      expect(riservati.righe, chi).toEqual([]);
      for (const colonna of ["offerta_max", "prezzo_limite", "note_mie"]) {
        expect((await come(pg, chi, `select ${colonna} from public.beni where id = $1`, [BENI.clienteA])).codice, `${chi}: ${colonna}`).toBe("42703");
      }
    }
    expect((await come(pg, "admin", "select offerta_max from public.beni_riservati where id = $1", [BENI.clienteA])).righe).toHaveLength(1);
  });

  it("collaboratori e cliente leggono le persone del loro cantiere senza note, categorie e dati fiscali (0020)", async () => {
    const funzione = "select * from public.contatti_cantiere($1)";
    for (const chi of ["tecnico", "direttore", "impresa", "cliente"] as const) {
      // La tabella non la leggono più, nemmeno la propria riga, e senza errori che lo tradiscano.
      const diretta = await come(pg, chi, "select * from public.contatti");
      expect(diretta.errore, chi).toBeNull();
      expect(diretta.righe, chi).toEqual([]);
      expect((await come(pg, chi, "select * from public.collegamenti")).righe, chi).toEqual([]);
      // Dalla funzione arrivano le persone del cantiere, solo con nome, ruoli, telefono ed email.
      const persone = await come<Record<string, unknown>>(pg, chi, funzione, [CANTIERI.a]);
      expect(persone.errore, chi).toBeNull();
      expect(persone.righe.length, chi).toBeGreaterThan(0);
      for (const riga of persone.righe) expect(Object.keys(riga).sort(), chi).toEqual(["contatto_id", "email", "nome", "ruoli", "telefono"]);
    }
    // L'impresa non vede l'impresa concorrente, che ha un preventivo in gara e un SAL in bozza sul cantiere A…
    const daImpresa = await come<{ contatto_id: string }>(pg, "impresa", funzione, [CANTIERI.a]);
    expect(daImpresa.righe.map((r) => r.contatto_id)).not.toContain(CONTATTI.impresa2);
    // …il direttore dei lavori sì; chi non lavora nel cantiere non vede nessuno.
    const daDirettore = await come<{ contatto_id: string }>(pg, "direttore", funzione, [CANTIERI.a]);
    expect(daDirettore.righe.map((r) => r.contatto_id)).toContain(CONTATTI.impresa2);
    for (const chi of ["tecnico_b", "cliente2", "investitore", "socio_aal1"] as const) {
      const { chi: chiVero, opzioni } = chiDi(chi);
      expect((await come(pg, chiVero, funzione, [CANTIERI.a], opzioni)).righe, chi).toEqual([]);
    }
  });

  it("l'impresa legge le lavorazioni del computo senza i prezzi di riferimento (0020)", async () => {
    const funzione = "select * from public.lavorazioni_cantiere($1)";
    const diretta = await come(pg, "impresa", "select * from public.computo_voci");
    expect(diretta.errore).toBeNull();
    expect(diretta.righe).toEqual([]);
    const lavorazioni = await come<Record<string, unknown>>(pg, "impresa", funzione, [CANTIERI.a]);
    expect(lavorazioni.righe).toHaveLength(2);
    for (const riga of lavorazioni.righe) {
      expect(Object.keys(riga).sort()).toEqual(["categoria", "codice", "descrizione", "id", "posizione", "quantita", "unita_misura"]);
    }
    // Tecnico e direttore dei lavori leggono ancora i prezzi; fuori dal cantiere niente.
    expect((await come(pg, "direttore", "select prezzo_riferimento from public.computo_voci where cantiere_id = $1", [CANTIERI.a])).righe).toHaveLength(2);
    for (const chi of ["tecnico_b", "cliente2", "investitore", "socio_aal1"] as const) {
      const { chi: chiVero, opzioni } = chiDi(chi);
      expect((await come(pg, chiVero, funzione, [CANTIERI.a], opzioni)).righe, chi).toEqual([]);
    }
  });

  it("il cliente legge il suo cronoprogramma senza note né responsabile (0020)", async () => {
    const diretta = await come(pg, "cliente", "select * from public.attivita");
    expect(diretta.errore).toBeNull();
    expect(diretta.righe).toEqual([]);
    const suo = await come<Record<string, unknown>>(pg, "cliente", "select * from public.cronoprogramma_cliente($1)", [CANTIERI.a]);
    expect(suo.righe.map((r) => r.titolo)).toEqual(["Demolizioni"]);
    expect(Object.keys(suo.righe[0] ?? {})).not.toContain("note");
    expect(Object.keys(suo.righe[0] ?? {})).not.toContain("responsabile_id");
    expect((await come(pg, "cliente2", "select * from public.cronoprogramma_cliente($1)", [CANTIERI.a])).righe).toEqual([]);
    // I collaboratori del cantiere le leggono tutte, note comprese: le scrivono anche loro.
    expect((await come(pg, "impresa", "select note from public.attivita where cantiere_id = $1", [CANTIERI.a])).righe).toHaveLength(2);
  });

  it("il cliente legge le sue offerte e i suoi incarichi, non la sua scheda di trattativa (0039)", async () => {
    const scheda = "select profilo, cosa_cerca, note, come_ci_ha_conosciuti, budget, partner_id from public.clienti_renovation";
    expect((await come(pg, "admin", scheda)).righe).toHaveLength(2);
    for (const chi of ["cliente", "cliente2"] as const) {
      const r = await come(pg, chi, scheda);
      expect(r.errore, chi).toBeNull();
      expect(r.righe, chi).toEqual([]);
    }
    // Le sue offerte non in bozza e il suo incarico sì; quelle dell'altro cliente (in bozza) no.
    const offerte = await come<{ numero: string }>(pg, "cliente", "select numero from public.offerte_renovation");
    expect(offerte.righe.map((r) => r.numero)).toEqual(["2026-001"]);
    expect((await come(pg, "cliente", "select id from public.incarichi")).righe).toHaveLength(1);
    expect((await come(pg, "cliente2", "select id from public.offerte_renovation")).righe).toEqual([]);
    expect((await come(pg, "cliente2", "select id from public.incarichi")).righe).toEqual([]);
  });
});

// Le funzioni che authenticated può eseguire si chiamano anche direttamente, con il token di
// Supabase (Data API: /rest/v1/rpc/…). Quelle security definer non passano dalla RLS: senza il
// canale del server devono rifiutare (42501) o non restituire niente. Per ognuna c'è anche la
// controprova: la stessa persona, dal server, qualcosa ottiene (la prova non è vuota per caso).
// Una funzione nuova eseguibile da authenticated senza la sua riga qui fa fallire le prove.
describe("funzioni eseguibili da authenticated: niente senza il canale del server (0031)", () => {
  type Persona = keyof typeof UTENTI;
  type ProvaFunzione =
    /** Un valore: dal server non vuoto (né false); senza canale null o false. */
    | { tipo: "valore"; chi: Persona; sql: string; parametri?: unknown[] }
    /** Righe: dal server almeno una; senza canale nessuna. */
    | { tipo: "righe"; chi: Persona; sql: string; parametri?: unknown[] }
    /** Scrive o legge dati: dal server passa il controllo di chi chiama; senza canale 42501. */
    | { tipo: "rifiuto"; chi: Persona; sql: string; parametri?: unknown[] }
    /** Calcola dai soli argomenti, con i permessi di chi chiama (security invoker): nessun dato. */
    | { tipo: "pura" }
    /** Funzione di un trigger: non si chiama direttamente. */
    | { tipo: "trigger" };

  // Un'attività del cantiere A, che il tecnico può aggiornare: la cerca il proprietario del database.
  let attivitaA = "";
  beforeAll(async () => {
    const r = await pg.query<{ id: string }>("select id from public.attivita where cantiere_id = $1 order by titolo limit 1", [CANTIERI.a]);
    attivitaA = r.rows[0]?.id ?? "";
  });

  const FUNZIONI: Record<string, ProvaFunzione> = {
    // --- chi è la persona (le usano policy e funzioni security definer) ---
    canale_valido: { tipo: "valore", chi: "admin", sql: "select public.canale_valido() as valore" },
    ruolo_attivo: { tipo: "valore", chi: "admin", sql: "select public.ruolo_attivo() as valore" },
    e_admin: { tipo: "valore", chi: "admin", sql: "select public.e_admin() as valore" },
    e_interno: { tipo: "valore", chi: "socio", sql: "select public.e_interno() as valore" },
    e_collaboratore: { tipo: "valore", chi: "tecnico", sql: "select public.e_collaboratore() as valore" },
    e_investitore: { tipo: "valore", chi: "investitore", sql: "select public.e_investitore() as valore" },
    e_cliente: { tipo: "valore", chi: "cliente", sql: "select public.e_cliente() as valore" },
    mio_contatto: { tipo: "valore", chi: "investitore", sql: "select public.mio_contatto() as valore" },
    vede_cantiere: { tipo: "valore", chi: "tecnico", sql: "select public.vede_cantiere($1) as valore", parametri: [CANTIERI.a] },
    assegnato_cantiere: { tipo: "valore", chi: "tecnico", sql: "select public.assegnato_cantiere($1) as valore", parametri: [CANTIERI.a] },
    cliente_cantiere: { tipo: "valore", chi: "cliente", sql: "select public.cliente_cantiere($1) as valore", parametri: [CANTIERI.a] },
    vede_contatto: { tipo: "valore", chi: "admin", sql: "select public.vede_contatto($1) as valore", parametri: [CONTATTI.investitore] },
    mia_operazione: { tipo: "valore", chi: "investitore", sql: "select public.mia_operazione($1) as valore", parametri: [OPERAZIONI.o1] },
    mia_posizione: { tipo: "valore", chi: "investitore", sql: "select public.mia_posizione($1) as valore", parametri: [POSIZIONI.investitoreO1] },
    bene_dei_miei_cantieri: { tipo: "valore", chi: "tecnico", sql: "select public.bene_dei_miei_cantieri($1) as valore", parametri: [BENI.clienteA] },
    mio_cliente_renovation: { tipo: "valore", chi: "cliente", sql: "select public.mio_cliente_renovation() as valore" },
    // Security invoker: legge con la RLS di chi chiama.
    parametro: { tipo: "valore", chi: "admin", sql: "select public.parametro('prova') as valore" },

    // --- letture ---
    area_mie_operazioni: { tipo: "righe", chi: "investitore", sql: "select * from public.area_mie_operazioni()" },
    area_operazioni: { tipo: "righe", chi: "investitore", sql: "select * from public.area_operazioni()" },
    area_mio_profilo: { tipo: "righe", chi: "investitore", sql: "select * from public.area_mio_profilo()" },
    cantieri_impresa: { tipo: "righe", chi: "impresa", sql: "select * from public.cantieri_impresa()" },
    contatti_cantiere: { tipo: "righe", chi: "tecnico", sql: "select * from public.contatti_cantiere($1)", parametri: [CANTIERI.a] },
    cronoprogramma_cliente: { tipo: "righe", chi: "cliente", sql: "select * from public.cronoprogramma_cliente($1)", parametri: [CANTIERI.a] },
    lavorazioni_cantiere: { tipo: "righe", chi: "impresa", sql: "select * from public.lavorazioni_cantiere($1)", parametri: [CANTIERI.a] },
    persone_cantiere: { tipo: "righe", chi: "tecnico", sql: "select * from public.persone_cantiere($1)", parametri: [CANTIERI.a] },
    // Solo sì o no per ciascun dato riservato (0035): il socio lo sa, il dato resta all'amministratore.
    riservati_presenti: { tipo: "righe", chi: "socio", sql: "select * from public.riservati_presenti($1)", parametri: [CONTATTI.investitore] },
    // Security invoker: legge con la RLS di chi chiama.
    saldi_salvadanai: { tipo: "righe", chi: "admin", sql: "select * from public.saldi_salvadanai(current_date)" },
    verifica_registro: { tipo: "rifiuto", chi: "admin", sql: "select * from public.verifica_registro()" },
    esporta_dati_contatto: { tipo: "rifiuto", chi: "admin", sql: "select public.esporta_dati_contatto($1)", parametri: [CONTATTI.investitore] },

    // --- scritture ---
    registra_evento: { tipo: "rifiuto", chi: "admin", sql: "select public.registra_evento('accesso', null)" },
    imposta_mia_lingua: { tipo: "rifiuto", chi: "admin", sql: "select public.imposta_mia_lingua('en')" },
    imposta_miei_avvisi_email: { tipo: "rifiuto", chi: "investitore", sql: "select public.imposta_miei_avvisi_email(array['lavori'])" },
    // Il parametro (l'attività) arriva dal beforeAll qui sopra.
    aggiorna_attivita_cantiere: { tipo: "rifiuto", chi: "tecnico", sql: "select public.aggiorna_attivita_cantiere($1::uuid, 'in_corso', 50::smallint, null)" },
    presenta_sal: {
      tipo: "rifiuto",
      chi: "impresa",
      sql: "select public.presenta_sal($1, 2::smallint, current_date, null::date, null::date, 1000, '[]'::jsonb, false)",
      parametri: [CANTIERI.a],
    },
    approva_sal: { tipo: "rifiuto", chi: "admin", sql: "select public.approva_sal($1, true, null)", parametri: [SAL.bImpresa2] },
    // Dal server l'amministratore passa il controllo e si ferma dopo (il SAL non è respinto: 22023).
    riapri_sal: { tipo: "rifiuto", chi: "admin", sql: "select public.riapri_sal($1)", parametri: [SAL.aImpresa] },
    cancella_dati_contatto: { tipo: "rifiuto", chi: "admin", sql: "select public.cancella_dati_contatto($1)", parametri: [CONTATTI.agente] },
    cancella_dati_sito: { tipo: "rifiuto", chi: "admin", sql: "select public.cancella_dati_sito('iscritto@esempio.test')" },
    // 0040: il progressivo del file FatturaPA, dalla sequenza; solo interni.
    prossimo_progressivo_sdi: { tipo: "rifiuto", chi: "socio", sql: "select public.prossimo_progressivo_sdi() as valore" },
    applica_conservazione: { tipo: "rifiuto", chi: "admin", sql: "select public.applica_conservazione()" },

    // --- calcoli sui soli argomenti ---
    contenuto_registro: { tipo: "pura" },
    effetto_salvadanaio: { tipo: "pura" },
    nome_bene: { tipo: "pura" },
    normalizza: { tipo: "pura" },
    stima_coerente: { tipo: "pura" },

    // --- trigger ---
    prepara_annuncio: { tipo: "trigger" },
    prepara_gate: { tipo: "trigger" },
    prepara_prezzo: { tipo: "trigger" },
    registro_immutabile: { tipo: "trigger" },
    tocca_aggiornato_il: { tipo: "trigger" },
  };

  it("ogni funzione eseguibile da authenticated ha la sua prova, del tipo giusto", async () => {
    const r = await pg.query<{ nome: string; definer: boolean; volatilita: string; trigger: boolean }>(
      `select p.proname as nome, p.prosecdef as definer, p.provolatile as volatilita,
         p.prorettype = 'trigger'::regtype as trigger
       from pg_proc p join pg_namespace n on n.oid = p.pronamespace
       where n.nspname = 'public' and has_function_privilege('authenticated', p.oid, 'EXECUTE')
       order by 1`,
    );
    const nomi = r.rows.map((f) => f.nome);
    expect(nomi.filter((nome) => !(nome in FUNZIONI)), "funzioni senza prova: aggiungile a FUNZIONI").toEqual([]);
    expect(Object.keys(FUNZIONI).filter((nome) => !nomi.includes(nome)), "prove di funzioni che non ci sono più").toEqual([]);
    for (const funzione of r.rows) {
      const prova = FUNZIONI[funzione.nome];
      // Una funzione «pura» non può scavalcare la RLS: security invoker e immutabile.
      if (prova?.tipo === "pura") {
        expect({ definer: funzione.definer, volatilita: funzione.volatilita }, funzione.nome).toEqual({ definer: false, volatilita: "i" });
      }
      expect(prova?.tipo === "trigger", `${funzione.nome}: funzione di trigger?`).toBe(funzione.trigger);
    }
  });

  for (const [nome, prova] of Object.entries(FUNZIONI)) {
    if (prova.tipo === "pura") continue;
    if (prova.tipo === "trigger") {
      it(`${nome}: una funzione di trigger non si chiama direttamente`, async () => {
        const r = await come(pg, "admin", `select public.${nome}()`, [], { tokenSupabase: true });
        expect(r.errore, nome).not.toBeNull();
      });
      continue;
    }
    it(`${nome}: dal server ${prova.chi} ottiene qualcosa, con il token di Supabase niente`, async () => {
      const parametri = nome === "aggiorna_attivita_cantiere" ? [attivitaA] : (prova.parametri ?? []);
      const dalServer = await come<{ valore?: unknown }>(pg, prova.chi, prova.sql, parametri);
      if (prova.tipo === "valore") expect([null, false], `${nome} dal server`).not.toContain(dalServer.righe[0]?.valore ?? null);
      if (prova.tipo === "righe") expect(dalServer.righe.length, `${nome} dal server: ${dalServer.errore ?? ""}`).toBeGreaterThan(0);
      if (prova.tipo === "rifiuto") expect(dalServer.codice, `${nome} dal server: ${dalServer.errore ?? ""}`).not.toBe("42501");
      else expect(dalServer.errore, `${nome} dal server`).toBeNull();

      // Senza canale: la stessa persona e l'amministratore, entrambi con la seconda verifica.
      for (const chi of new Set<Persona>([prova.chi, "admin"])) {
        const diretta = await come<{ valore?: unknown }>(pg, chi, prova.sql, parametri, { tokenSupabase: true });
        const etichetta = `${nome} con il token di ${chi}: ${diretta.errore ?? "nessun errore"}`;
        if (prova.tipo === "rifiuto") {
          expect(diretta.codice, etichetta).toBe("42501");
        } else if (diretta.codice !== "42501") {
          expect(diretta.errore, etichetta).toBeNull();
          if (prova.tipo === "valore") expect([null, false], etichetta).toContain(diretta.righe[0]?.valore ?? null);
          else expect(diretta.righe, etichetta).toEqual([]);
        }
      }
    });
  }

  // 0048. Chi è entrato con la sola password e ha un'app di autenticazione attiva non ha nessun
  // ruolo finché non scrive il codice, e nemmeno se il server non dice niente sulla seconda
  // verifica: dalle funzioni non ottiene niente, come dalle tabelle (la matrice qui sopra). Per
  // amministratore e soci vale già dalla 0004, qualunque cosa dica il server. La controprova: chi
  // non ha un'app, con la sola password ottiene quello che ottiene dopo il codice.
  const ESTERNI: Persona[] = ["tecnico", "direttore", "impresa", "tecnico_b", "investitore", "investitore2", "cliente", "cliente2"];
  /** Le funzioni che rispondono anche a chi non ha ancora un ruolo, e perché. */
  const ANCHE_SENZA_RUOLO: Record<string, string> = {
    canale_valido: "dice solo se la richiesta arriva dal server",
    registra_evento: "l'accesso e i codici sbagliati si scrivono prima della seconda verifica",
  };

  it("le funzioni che rispondono anche senza ruolo sono quelle dell'elenco, e ci sono ancora", () => {
    expect(Object.keys(ANCHE_SENZA_RUOLO).filter((nome) => !(nome in FUNZIONI))).toEqual([]);
  });

  for (const [nome, prova] of Object.entries(FUNZIONI)) {
    if (prova.tipo === "pura" || prova.tipo === "trigger") continue;
    const esterno = ESTERNI.includes(prova.chi);
    it(`${nome}: con la sola password ${prova.chi} non ottiene niente se ha l'app attiva o se il server non lo dice (0048)`, async () => {
      const parametri = nome === "aggiorna_attivita_cantiere" ? [attivitaA] : (prova.parametri ?? []);
      const chiuse = esterno ? (["attiva", "taciuta"] as const) : (["attiva", "taciuta", "assente"] as const);
      for (const secondaVerifica of chiuse) {
        const r = await come<{ valore?: unknown }>(pg, prova.chi, prova.sql, parametri, { aal: "aal1", secondaVerifica });
        const etichetta = `${nome}, ${prova.chi} con aal1 e seconda verifica ${secondaVerifica}: ${r.errore ?? "nessun errore"}`;
        if (nome in ANCHE_SENZA_RUOLO) {
          // L'eccezione è voluta e resta provata: se un giorno si chiude, l'elenco va aggiornato.
          expect(r.errore, etichetta).toBeNull();
        } else if (prova.tipo === "rifiuto") {
          expect(r.codice, etichetta).toBe("42501");
        } else if (r.codice !== "42501") {
          expect(r.errore, etichetta).toBeNull();
          if (prova.tipo === "valore") expect([null, false], etichetta).toContain(r.righe[0]?.valore ?? null);
          else expect(r.righe, etichetta).toEqual([]);
        }
      }
      if (!esterno) return;
      const senzaApp = await come<{ valore?: unknown }>(pg, prova.chi, prova.sql, parametri, { aal: "aal1", secondaVerifica: "assente" });
      const etichetta = `${nome}, ${prova.chi} senza app con la sola password: ${senzaApp.errore ?? "nessun errore"}`;
      if (prova.tipo === "valore") expect([null, false], etichetta).not.toContain(senzaApp.righe[0]?.valore ?? null);
      if (prova.tipo === "righe") expect(senzaApp.righe.length, etichetta).toBeGreaterThan(0);
      if (prova.tipo === "rifiuto") expect(senzaApp.codice, etichetta).not.toBe("42501");
      else expect(senzaApp.errore, etichetta).toBeNull();
    });
  }

  it("registra_evento: senza canale nessun evento, nemmeno per scoprire quali esistono; dal server e dal servizio sì", async () => {
    // Il controllo viene prima del nome dell'evento: la risposta non dice quali eventi sono ammessi.
    for (const evento of ["cancellazione_dati", "evento_inventato"]) {
      const diretta = await come(pg, "admin", "select public.registra_evento($1, '{\"finto\": true}')", [evento], { tokenSupabase: true });
      expect(diretta.codice, evento).toBe("42501");
    }
    // Il token ha un «canale» tra i dati che la persona scrive da sé (user_metadata): non conta.
    expect((await come(pg, "socio", "select public.registra_evento('accesso', null)", [], { tokenSupabase: true })).codice).toBe("42501");
    expect((await come(pg, "socio", "select public.registra_evento('accesso', null)", [], { canale: "mcp" })).errore).toBeNull();
    expect((await come(pg, "servizio", "select public.registra_evento('accesso_negato', '{\"email\": \"abc\"}')")).errore).toBeNull();
  });
});
