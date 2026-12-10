// Next carica una copia dei moduli per rotta (e una nuova a ogni ricarica in sviluppo), mentre il
// database resta uno per processo (index.ts): frammenti SQL ed errori devono funzionare anche tra
// copie diverse di sql.ts ed errori.ts. Con un Symbol() locale la Pipeline falliva con un errore di
// sintassi e i doppioni diventavano «Qualcosa non ha funzionato».
import { describe, expect, it, vi } from "vitest";

async function copia() {
  vi.resetModules();
  const sql = await import("./sql");
  const errori = await import("./errori");
  return { ...sql, ...errori };
}

describe("copie diverse dei moduli del database", () => {
  it("compila riconosce i frammenti fatti da un'altra copia di sql.ts", async () => {
    const a = await copia();
    const b = await copia();
    expect(a.sql).not.toBe(b.sql);

    const condizione = b.sql`a.stato = ${"da_chiamare"}`;
    const q = a.compila(a.sql`select a.id from public.annunci a where ${condizione} and a.prezzo_richiesto > ${50}`);
    expect(q.testo).toBe("select a.id from public.annunci a where a.stato = $1 and a.prezzo_richiesto > $2");
    expect(q.valori).toEqual(["da_chiamare", 50]);

    const filtri = b.sql.unisci([b.sql`b.comune = ${"Comune Esempio"}`, b.sql`b.mq_commerciali > ${80}`], " and ");
    const q2 = a.compila(a.sql`select b.id ${b.sql.grezzo("from public.beni b")} where ${filtri}`);
    expect(q2.testo).toBe("select b.id from public.beni b where b.comune = $1 and b.mq_commerciali > $2");
    expect(q2.valori).toEqual(["Comune Esempio", 80]);
  });

  it("un ErroreDati di un'altra copia resta un ErroreDati, con il suo messaggio", async () => {
    const a = await copia();
    const b = await copia();
    expect(a.ErroreDati).not.toBe(b.ErroreDati);

    const nostro = new b.ErroreDati("regola", "Per archiviare serve il motivo.");
    expect(nostro instanceof a.ErroreDati).toBe(true);
    expect(a.traduciErrore(nostro)).toBe(nostro);
    expect(() => a.rilancia(nostro)).toThrow(nostro);

    const doppione = a.traduciErrore({ code: "23505", constraint: "beni_link_unico" });
    expect(doppione instanceof b.ErroreDati).toBe(true);
    expect(doppione.codice).toBe("doppione");
  });

  it("le sottoclassi restano al controllo normale, e il resto non è un ErroreDati", async () => {
    const a = await copia();
    class Speciale extends a.ErroreDati {}
    expect(new Speciale("regola") instanceof a.ErroreDati).toBe(true);
    expect(new Speciale("regola") instanceof Speciale).toBe(true);
    expect(new a.ErroreDati("regola") instanceof Speciale).toBe(false);
    expect(new Error("altro") instanceof a.ErroreDati).toBe(false);
    expect({ codice: "regola" } instanceof a.ErroreDati).toBe(false);
  });
});
