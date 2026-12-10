// Matrice dei permessi: per ogni tabella e ogni ruolo, quante righe legge, quante ne può
// modificare e se può inserirne. I numeri vengono dai dati di prova (aiuto.ts): ogni ruolo
// ha qualcosa di suo e qualcosa che non deve vedere. «negato» = permesso negato da
// Postgres (codice 42501), prima ancora delle policy.
//
// Una prova finale controlla che ogni tabella dello schema public sia nella matrice: una
// tabella nuova senza la sua riga qui fa fallire le prove.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { PGlite } from "@electric-sql/pglite";
import { BENI, CANTIERI, CONTATTI, POSIZIONI, come, creaDatabaseDiProva, type Chi } from "./aiuto";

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
  | "cliente2";

const RUOLI: Ruolo[] = [
  "anon", "estraneo", "admin", "admin_aal1", "socio", "socio_aal1", "disattivato", "tecnico",
  "direttore", "impresa", "tecnico_b", "investitore", "investitore2", "cliente", "cliente2",
];
const INTERNI: Ruolo[] = ["admin", "socio"];

function chiDi(ruolo: Ruolo): { chi: Chi; aal: "aal1" | "aal2" } {
  if (ruolo === "admin_aal1") return { chi: "admin", aal: "aal1" };
  if (ruolo === "socio_aal1") return { chi: "socio", aal: "aal1" };
  return { chi: ruolo, aal: "aal2" };
}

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
      admin: "tutte", socio: "tutte", admin_aal1: 1, socio_aal1: 1, disattivato: 1, tecnico: 1, direttore: 1,
      impresa: 1, tecnico_b: 1, investitore: 1, investitore2: 1, cliente: 1, cliente2: 1,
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
  documenti: {
    lettura: interniEPoi({
      tecnico: 2, direttore: 2, impresa: 2, tecnico_b: 1, investitore: 1, investitore2: 1, cliente: 1, cliente2: 1,
    }),
    modifica: interniEPoi(),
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
  clienti_renovation: { lettura: interniEPoi({ cliente: 1, cliente2: 1 }), modifica: interniEPoi(), inserimento: "solo_interni" },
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
  scadenze: SOLO_INTERNI,
  importazioni: { lettura: interniEPoi(), modifica: { ...NEGATO_A_TUTTI }, inserimento: "solo_interni" },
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

function attesaPer(riga: Partial<Record<Ruolo, Attesa>> | undefined, ruolo: Ruolo, tabella: string): number | "negato" {
  const valore = riga?.[ruolo] ?? (ruolo === "anon" ? "negato" : 0);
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
          const { chi, aal } = chiDi(ruolo);
          const r = await come<{ n: number }>(pg, chi, `select count(*)::int as n from public.${tabella}`, [], { aal });
          visto[ruolo] = r.codice === "42501" ? "negato" : r.errore ? `errore: ${r.errore}` : (r.righe[0]?.n ?? 0);
          atteso[ruolo] = attesaPer(riga.lettura, ruolo, tabella);
        }
        expect(visto).toEqual(atteso);
      });

      it("modifica per ruolo", async () => {
        const visto: Record<string, number | "negato" | string> = {};
        const atteso: Record<string, number | "negato"> = {};
        for (const ruolo of RUOLI) {
          const { chi, aal } = chiDi(ruolo);
          const r = await come(pg, chi, `update public.${tabella} set ${riga.set ?? "id = id"}`, [], { aal });
          visto[ruolo] = r.codice === "42501" ? "negato" : r.errore ? `errore: ${r.errore}` : r.toccate;
          atteso[ruolo] = attesaPer(riga.modifica, ruolo, tabella);
        }
        expect(visto).toEqual(atteso);
      });

      it("cancellazione: nessuno fuori dagli interni (e il tecnico solo ciò che può modificare)", async () => {
        for (const ruolo of RUOLI) {
          if (INTERNI.includes(ruolo)) continue;
          const { chi, aal } = chiDi(ruolo);
          const r = await come(pg, chi, `delete from public.${tabella}`, [], { aal });
          const esito = r.codice === "42501" ? "negato" : r.errore ? `errore: ${r.errore}` : r.toccate;
          expect([0, "negato"], `${ruolo} cancella da ${tabella}: ${String(esito)}`).toContain(esito);
        }
      });

      if (riga.inserimento !== "a_parte") {
        it("inserimento negato a chi non è autorizzato", async () => {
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
          if (!dati) return;
          const elenco = colonne.map((c) => `"${c}"`).join(", ");
          const testo = `insert into public.${tabella} (${elenco}) select ${elenco} from jsonb_populate_record(null::public.${tabella}, $1)`;
          for (const ruolo of RUOLI) {
            const autorizzato =
              (riga.inserimento === "solo_interni" && INTERNI.includes(ruolo)) ||
              (riga.inserimento === "solo_admin" && ruolo === "admin");
            if (autorizzato) continue;
            const { chi, aal } = chiDi(ruolo);
            const r = await come(pg, chi, testo, [JSON.stringify(dati)], { aal });
            expect(r.codice, `${ruolo} inserisce in ${tabella}: ${r.errore ?? "riuscito"}`).toBe("42501");
          }
        });
      }
    });
  }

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
      const { chi: chiVero, aal } = chiDi(chi);
      expect((await come(pg, chiVero, funzione, [CANTIERI.a], { aal })).righe, chi).toEqual([]);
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
      const { chi: chiVero, aal } = chiDi(chi);
      expect((await come(pg, chiVero, funzione, [CANTIERI.a], { aal })).righe, chi).toEqual([]);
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
});
