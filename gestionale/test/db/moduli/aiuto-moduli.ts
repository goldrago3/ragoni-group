// Aiuti per le prove delle query dei moduli (src/server/moduli/*.ts): il database di prova di
// aiuto.ts messo al posto di quello del gestionale, così le funzioni che usano comeUtente()
// girano davvero con le policy RLS, e un Utente di prova per ogni persona.
//
//   let pg: PGlite;
//   beforeAll(async () => ({ pg } = await preparaModuli()));
//   afterAll(async () => chiudiModuli());
//
//   it("l'investitore vede solo le sue operazioni", async () => {
//     const righe = await elencoOperazioni(utenteDiProva("investitore"));
//     expect(righe.map((r) => r.id)).toEqual([OPERAZIONI.o1]);
//   });
//
// Ogni file di prova ha il suo database (Vitest gira i file in processi separati). Le funzioni
// che scrivono lasciano i dati: le prove di uno stesso file non devono dipendere dall'ordine,
// oppure si prepara lo scenario con comeEConferma e si controlla dopo. valoriAmmessi confronta le
// costanti del codice con i vincoli check delle migrazioni.
import type { PGlite } from "@electric-sql/pglite";
import type { Utente } from "@/server/contesto";
import { databasePglite } from "@/server/db/pglite";
import type { Database } from "@/server/db/tipi";
import { eRuolo } from "@/server/ruoli";
import { CONTATTI, UTENTI, come, creaDatabaseDiProva } from "../aiuto";

const CHIAVE = Symbol.for("ragoni.gestionale.database");
type ConDatabase = typeof globalThis & { [CHIAVE]?: Promise<Database> };

let attuale: { pg: PGlite; database: Database } | null = null;

/** Un database di prova nuovo, usato da db() e quindi da tutte le funzioni del server. */
export async function preparaModuli(): Promise<{ pg: PGlite; database: Database }> {
  const pg = await creaDatabaseDiProva();
  const database = databasePglite(pg);
  (globalThis as ConDatabase)[CHIAVE] = Promise.resolve(database);
  attuale = { pg, database };
  return attuale;
}

export async function chiudiModuli(): Promise<void> {
  delete (globalThis as ConDatabase)[CHIAVE];
  await attuale?.database.chiudi();
  attuale = null;
}

const PERSONE: Record<keyof typeof UTENTI, { nome: string; ruolo: string; contatto: string | null; lingua: "it" | "en"; mfa: boolean }> = {
  admin: { nome: "Admin Esempio", ruolo: "amministratore", contatto: null, lingua: "it", mfa: true },
  socio: { nome: "Socio Esempio", ruolo: "socio", contatto: CONTATTI.socio, lingua: "it", mfa: true },
  tecnico: { nome: "Geometra Finto", ruolo: "collaboratore", contatto: CONTATTI.tecnico, lingua: "it", mfa: false },
  direttore: { nome: "Architetta Inventata", ruolo: "collaboratore", contatto: CONTATTI.direttore, lingua: "it", mfa: false },
  impresa: { nome: "Impresa Esempio Srl", ruolo: "collaboratore", contatto: CONTATTI.impresa, lingua: "it", mfa: false },
  tecnico_b: { nome: "Tecnico B Esempio", ruolo: "collaboratore", contatto: null, lingua: "it", mfa: false },
  investitore: { nome: "Investitore Uno Esempio", ruolo: "investitore", contatto: CONTATTI.investitore, lingua: "en", mfa: true },
  investitore2: { nome: "Investitrice Due Esempio", ruolo: "investitore", contatto: CONTATTI.investitore2, lingua: "it", mfa: false },
  cliente: { nome: "Cliente Uno Esempio", ruolo: "cliente", contatto: CONTATTI.cliente, lingua: "en", mfa: false },
  cliente2: { nome: "Cliente Due Esempio", ruolo: "cliente", contatto: CONTATTI.cliente2, lingua: "it", mfa: false },
  disattivato: { nome: "Socio Uscito Esempio", ruolo: "socio", contatto: null, lingua: "it", mfa: true },
  estraneo: { nome: "Estraneo", ruolo: "investitore", contatto: null, lingua: "it", mfa: false },
};

/**
 * L'Utente che il gestionale costruirebbe per una persona di prova (come utenteCorrente()), ad
 * accesso finito, com'è davvero: chi ha un'app di autenticazione (`mfa` qui sopra) con il codice
 * già scritto (aal2), chi non ce l'ha con la sola password (aal1). Così le prove dei moduli
 * passano dalla stessa regola del database che vale in produzione (migrazione 0048).
 * { aal: "aal1" } su chi ha l'app prova il momento tra la password e il codice: nessun ruolo.
 */
export function utenteDiProva(chi: keyof typeof UTENTI, opzioni: { aal?: "aal1" | "aal2"; canale?: "web" | "mcp" } = {}): Utente {
  const persona = PERSONE[chi];
  if (!eRuolo(persona.ruolo)) throw new Error(`Ruolo non valido per ${chi}`);
  const aal = opzioni.aal ?? (persona.mfa ? "aal2" : "aal1");
  return {
    id: UTENTI[chi],
    email: `${chi}@esempio.test`,
    nome: persona.nome,
    ruolo: persona.ruolo,
    lingua: persona.lingua,
    contattoId: persona.contatto,
    aal,
    mfaAttiva: persona.mfa,
    sessioneId: `sessione-${chi}`,
    identita: { tipo: "utente", utenteId: UTENTI[chi], aal, mfaAttiva: persona.mfa, canale: opzioni.canale ?? "web" },
    eAdmin: chi === "admin",
  };
}

/**
 * I valori ammessi dal vincolo check di una colonna (`colonna = ANY (ARRAY[...])`), letti da
 * pg_constraint e messi in ordine. Serve alla prova «i valori del codice sono quelli dei vincoli
 * del database»: se una migrazione aggiunge uno stato e il codice no (o il contrario), lo dice la
 * prova invece di un errore 23514 davanti a chi usa il gestionale. Una funzione sola per tutti i
 * moduli, così la lettura del catalogo non si copia (e non si sbaglia) file per file.
 *
 *   expect(await valoriAmmessi(pg, "annunci", "stato")).toEqual([...STATI].sort());
 */
export async function valoriAmmessi(pg: PGlite, tabella: string, colonna: string): Promise<string[]> {
  const { righe, errore } = await come<{ definizione: string }>(
    pg,
    "admin",
    "select pg_get_constraintdef(c.oid) as definizione from pg_constraint c where c.conrelid = $1::regclass and c.contype = 'c'",
    [`public.${tabella}`],
  );
  // Prima il vincolo che è solo l'elenco dei valori; un vincolo che lega la colonna ad altre
  // (per esempio «approvato solo con la data») contiene lo stesso pezzo ma non l'elenco intero.
  const definizioni = righe.map((r) => r.definizione);
  const soloElenco = new RegExp(`^CHECK \\(\\(${colonna} = ANY \\(ARRAY\\[[^\\]]*\\]\\)\\)\\)$`);
  const vincolo = definizioni.find((d) => soloElenco.test(d)) ?? definizioni.find((d) => d.includes(`(${colonna} = ANY`));
  if (!vincolo) throw new Error(`Nessun vincolo sui valori di ${tabella}.${colonna}${errore ? ` (${errore})` : ""}`);
  return [...vincolo.matchAll(/'([^']+)'::text/g)].map((m) => m[1] ?? "").sort();
}
