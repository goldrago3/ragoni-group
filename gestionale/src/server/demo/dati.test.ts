// Prove dei dati dimostrativi: si caricano su un database nuovo con tutte le migrazioni, una
// volta sola, riempiono ogni modulo, sono palesemente finti e i file hanno l'impronta salvata.
import { createHash } from "node:crypto";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import type { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { preparaPglite } from "../db/pglite";
import { preparaDemo, seminaFileDemo } from "./avvio";
import { fileDemo, ID_DEMO } from "./dati";

let pg: PGlite;

beforeAll(async () => {
  pg = await preparaPglite();
  await preparaDemo(pg);
}, 180_000);

afterAll(async () => {
  await pg.close();
});

async function conta(tabella: string, dove = "true"): Promise<number> {
  // Nomi di tabella scritti qui sotto, mai presi da fuori.
  const r = await pg.query<{ n: number }>(`select count(*)::int as n from public.${tabella} where ${dove}`);
  return r.rows[0]?.n ?? 0;
}

describe("dati dimostrativi", () => {
  it("riempiono ogni modulo", async () => {
    const tabelle = [
      "contatti", "beni", "annunci", "lotti", "esiti_asta", "calcoli", "checklist_voci",
      "operazioni", "operazioni_gate", "unita", "salvadanai", "movimenti", "quadrature",
      "posizioni", "flussi", "cantieri", "computo_voci", "preventivi", "prezziario", "sal",
      "pagamenti", "diario", "attivita", "clienti_renovation", "offerte_renovation", "incarichi",
      "fatture", "documenti", "beni_riservati", "posizioni_note", "flussi_note", "stime_posizioni", "avvisi",
    ];
    for (const tabella of tabelle) {
      expect(await conta(tabella), tabella).toBeGreaterThan(0);
    }
  });

  it("le tre operazioni di esempio ci sono, con il codice dato dai trigger", async () => {
    const operazioni = await pg.query<{ id: string; codice: string; nome: string }>(
      "select id, codice, nome from public.operazioni where id = any($1::uuid[]) order by codice",
      [[ID_DEMO.operazioni.asta, ID_DEMO.operazioni.frazionamento]],
    );
    expect(operazioni.rows).toHaveLength(2);
    for (const o of operazioni.rows) {
      expect(o.codice).toMatch(/^[A-Z]{2}-\d{3}$/);
      expect(o.nome).toMatch(/ - /);
    }
    const cantiere = await pg.query<{ cliente_id: string | null }>(
      "select cliente_id from public.cantieri where id = $1",
      [ID_DEMO.cantieri.renovation],
    );
    expect(cantiere.rows[0]?.cliente_id).toBeTruthy();
  });

  it("sono palesemente finti: email nel dominio riservato, niente persone vere", async () => {
    const email = await pg.query<{ email: string }>(
      "select email from public.contatti where email is not null union all select email from public.profili",
    );
    expect(email.rows.length).toBeGreaterThan(0);
    for (const { email: indirizzo } of email.rows) {
      expect(indirizzo, indirizzo).toMatch(/@esempio\.test$/);
    }
  });

  it("la cassa quadra: l'ultima quadratura ha differenza zero", async () => {
    const q = await pg.query<{ differenza: string }>(
      "select differenza::text from public.quadrature order by data desc, creato_il desc limit 1",
    );
    expect(Number(q.rows[0]?.differenza)).toBe(0);
  });

  it("si caricano una volta sola: una seconda chiamata non duplica niente", async () => {
    const prima = await conta("movimenti");
    await preparaDemo(pg);
    expect(await conta("movimenti")).toBe(prima);
  });

  it("i file dei documenti hanno l'impronta salvata nella scheda", async () => {
    const file = await fileDemo();
    expect(file.length).toBeGreaterThan(0);
    const righe = await pg.query<{ percorso: string; impronta: string }>(
      "select percorso, impronta from public.documenti",
    );
    const impronte = new Map(righe.rows.map((r) => [r.percorso, r.impronta]));
    for (const f of file) {
      const attesa = impronte.get(f.percorso);
      expect(attesa, f.percorso).toBeDefined();
      expect(createHash("sha256").update(f.contenuto).digest("hex"), f.percorso).toBe(attesa);
    }
    // Uguali byte per byte a ogni chiamata.
    const ancora = await fileDemo();
    expect(ancora.map((f) => createHash("sha256").update(f.contenuto).digest("hex"))).toEqual(
      file.map((f) => createHash("sha256").update(f.contenuto).digest("hex")),
    );
  });

  it("i file finiscono nell'archivio locale, una volta sola e senza sovrascrivere", async () => {
    const cartella = await mkdtemp(path.join(tmpdir(), "demo-archivio-"));
    vi.stubEnv("GESTIONALE_DEMO_CARTELLA", cartella);
    try {
      await seminaFileDemo();
      // La seconda volta trova i file e non li tocca.
      await seminaFileDemo();
      for (const f of await fileDemo()) {
        const scritto = await readFile(path.join(cartella, "archivio", f.percorso));
        expect(createHash("sha256").update(scritto).digest("hex"), f.percorso).toBe(
          createHash("sha256").update(f.contenuto).digest("hex"),
        );
      }
    } finally {
      vi.unstubAllEnvs();
      await rm(cartella, { recursive: true, force: true });
    }
  });
});
