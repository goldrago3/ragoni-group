// Prove dell'archivio dei documenti (src/server/moduli/archivio-documenti.ts) sul database di prova:
// ognuno vede solo quello che le policy gli danno (il collaboratore i documenti dei suoi cantieri
// segnati per i collaboratori, il socio tutto tranne i documenti d'identità, l'amministratore
// tutto), i filtri, la scheda, la modifica e la cancellazione, che toglie anche il file e resta nel
// registro. Archivio locale della modalità dimostrativa in una cartella temporanea.
import { existsSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import type { PGlite } from "@electric-sql/pglite";
import {
  eliminaDocumenti,
  elencoDocumenti,
  modificaDocumento,
  opzioniArchivio,
  scelteCaricamento,
  schedaDocumento,
  type FiltriArchivio,
} from "@/server/moduli/archivio-documenti";
import { caricaDocumento } from "@/server/documenti";
import { BENI, CANTIERI, CONTATTI, OPERAZIONI, come } from "../aiuto";
import { chiudiModuli, preparaModuli, utenteDiProva } from "./aiuto-moduli";

vi.hoisted(() => {
  process.env.GESTIONALE_DEMO = "1";
});

let pg: PGlite;
let cartella = "";

const BASE: FiltriArchivio = { ordina: "titolo", verso: "asc", pagina: 1, perPagina: 50 };
const titoli = async (chi: Parameters<typeof utenteDiProva>[0], filtri: Partial<FiltriArchivio> = {}, opzioni: { aal?: "aal1" | "aal2" } = {}) =>
  (await elencoDocumenti(utenteDiProva(chi, opzioni), { ...BASE, ...filtri })).righe.map((r) => r.titolo);

async function idDi(titolo: string): Promise<string> {
  const { righe } = await come<{ id: string }>(pg, "admin", "select id from public.documenti where titolo = $1", [titolo]);
  const id = righe[0]?.id;
  if (!id) throw new Error(`Documento di prova mancante: ${titolo}`);
  return id;
}

/** Un PDF minimo: per il riconoscimento del tipo bastano i primi byte. */
function pdf(nome: string): File {
  return new File([new TextEncoder().encode("%PDF-1.4\n% Documento finto per le prove\n%%EOF\n")], nome, { type: "application/pdf" });
}

beforeAll(async () => {
  cartella = mkdtempSync(path.join(tmpdir(), "ragoni-archivio-"));
  vi.stubEnv("GESTIONALE_DEMO_CARTELLA", cartella);
  ({ pg } = await preparaModuli());
});
afterAll(async () => {
  vi.unstubAllEnvs();
  await chiudiModuli();
});

describe("chi vede che cosa nell'archivio", () => {
  it("il socio vede tutto tranne il documento d'identità; l'amministratore anche quello", async () => {
    const socio = await titoli("socio");
    expect(socio).toHaveLength(7);
    expect(socio).not.toContain("Documento identità investitore");
    const admin = await titoli("admin");
    expect(admin).toHaveLength(8);
    expect(admin).toContain("Documento identità investitore");
    // Anche cercandolo apposta.
    expect(await titoli("socio", { tipo: "identita" })).toEqual([]);
    expect(await titoli("socio", { contattoId: CONTATTI.investitore })).toEqual([]);
  });

  it("il collaboratore vede solo i documenti dei suoi cantieri segnati per i collaboratori", async () => {
    expect(await titoli("tecnico")).toEqual(["Computo interno cantiere A", "Planimetria cantiere A"]);
    expect(await titoli("tecnico_b")).toEqual(["Foto cantiere B"]);
    // L'impresa non legge la riga del cantiere: codice e nome arrivano da cantieri_impresa().
    const impresa = await elencoDocumenti(utenteDiProva("impresa"), BASE);
    expect(impresa.righe.map((r) => r.titolo)).toEqual(["Computo interno cantiere A", "Planimetria cantiere A"]);
    expect(impresa.righe.every((r) => r.cantiere_id === CANTIERI.a && r.cantiere_codice !== null)).toBe(true);
  });

  it("investitori e clienti non usano l'archivio, ma anche dal server avrebbero solo le loro righe", async () => {
    expect(await titoli("investitore")).toEqual(["Rendiconto O1 per investitori"]);
    expect(await titoli("cliente")).toEqual(["Planimetria cantiere A"]);
    expect(await titoli("cliente2")).toEqual(["Foto cantiere B"]);
  });

  it("amministratore e soci senza la seconda verifica non leggono niente", async () => {
    expect(await titoli("socio", {}, { aal: "aal1" })).toEqual([]);
    expect(await titoli("admin", {}, { aal: "aal1" })).toEqual([]);
  });
});

describe("filtri e ordine", () => {
  it("per legame, tipo, visibilità, testo e codice", async () => {
    expect(await titoli("socio", { cantiereId: CANTIERI.a })).toEqual(["Computo interno cantiere A", "Planimetria cantiere A"]);
    expect(await titoli("socio", { operazioneId: OPERAZIONI.o1 })).toEqual(["Preliminare O1 (interno)", "Rendiconto O1 per investitori"]);
    expect(await titoli("socio", { beneId: BENI.mercato })).toEqual(["Visura bene di mercato"]);
    expect(await titoli("socio", { tipo: "visura" })).toEqual(["Visura bene di mercato"]);
    expect(await titoli("socio", { visibilita: "investitori" })).toEqual(["Rendiconto O1 per investitori", "Rendiconto O2 per investitori"]);
    expect(await titoli("socio", { visibilita: "cliente" })).toEqual(["Foto cantiere B", "Planimetria cantiere A"]);
    expect(await titoli("socio", { testo: "planimetria" })).toEqual(["Planimetria cantiere A"]);
    // Un id scritto male nell'indirizzo non allarga la ricerca: si ignora.
    expect(await titoli("socio", { cantiereId: "non-un-id" })).toHaveLength(7);
  });

  it("per periodo, sulla data del documento o del caricamento, e ordinati per peso o data", async () => {
    const oggi = (await come<{ oggi: string }>(pg, "admin", "select current_date::text as oggi")).righe[0]?.oggi ?? "";
    expect(await titoli("socio", { dal: oggi, al: oggi })).toHaveLength(7);
    expect(await titoli("socio", { al: "2000-01-01" })).toEqual([]);
    const perData = await elencoDocumenti(utenteDiProva("socio"), { ...BASE, ordina: "data", verso: "desc" });
    expect(perData.totale).toBe(7);
    expect(perData.peso).toBeGreaterThan(0);
  });

  it("paginazione: il totale resta quello di tutte le pagine", async () => {
    const prima = await elencoDocumenti(utenteDiProva("socio"), { ...BASE, perPagina: 3, pagina: 1 });
    const terza = await elencoDocumenti(utenteDiProva("socio"), { ...BASE, perPagina: 3, pagina: 3 });
    expect(prima.righe).toHaveLength(3);
    expect(terza.righe).toHaveLength(1);
    expect(prima.totale).toBe(7);
  });

  it("le opzioni dei filtri: solo le cose con documenti visibili a chi guarda", async () => {
    const socio = await opzioniArchivio(utenteDiProva("socio"));
    expect(socio.cantieri.map((c) => [c.id, c.documenti])).toEqual([
      [CANTIERI.a, 2],
      [CANTIERI.b, 1],
    ]);
    expect(socio.persone).toEqual([]);
    expect(socio.tipi.map((t) => t.tipo)).not.toContain("identita");
    const admin = await opzioniArchivio(utenteDiProva("admin"));
    expect(admin.persone.map((p) => p.id)).toEqual([CONTATTI.investitore]);
    const tecnico = await opzioniArchivio(utenteDiProva("tecnico"));
    expect(tecnico.cantieri.map((c) => c.id)).toEqual([CANTIERI.a]);
    expect(tecnico.operazioni).toEqual([]);
  });

  it("dove si può caricare: il collaboratore solo nei suoi cantieri", async () => {
    const tecnico = await scelteCaricamento(utenteDiProva("tecnico"));
    expect(tecnico.cantieri.map((c) => c.id)).toEqual([CANTIERI.a]);
    expect([tecnico.beni, tecnico.operazioni, tecnico.persone]).toEqual([[], [], []]);
    const impresa = await scelteCaricamento(utenteDiProva("impresa"));
    expect(impresa.cantieri.map((c) => c.id)).toEqual([CANTIERI.a]);
    const socio = await scelteCaricamento(utenteDiProva("socio"));
    expect(socio.operazioni.map((o) => o.id).sort()).toEqual([OPERAZIONI.o1, OPERAZIONI.o2].sort());
    expect(socio.persone.length).toBeGreaterThan(5);
  });
});

describe("scheda e modifica", () => {
  it("la scheda: chi non vede il documento non sa che c'è", async () => {
    const identita = await idDi("Documento identità investitore");
    expect(await schedaDocumento(utenteDiProva("socio"), identita)).toBeNull();
    expect((await schedaDocumento(utenteDiProva("admin"), identita))?.contatto_id).toBe(CONTATTI.investitore);
    const visura = await idDi("Visura bene di mercato");
    expect(await schedaDocumento(utenteDiProva("tecnico"), visura)).toBeNull();
    const planimetria = await schedaDocumento(utenteDiProva("tecnico"), await idDi("Planimetria cantiere A"));
    expect(planimetria?.cantiere_id).toBe(CANTIERI.a);
    expect(planimetria?.fatture).toEqual([]);
    expect(await schedaDocumento(utenteDiProva("socio"), "non-un-id")).toBeNull();
  });

  it("gli interni cambiano titolo, tipo, legami e visibilità; i collaboratori no", async () => {
    const visura = await idDi("Visura bene di mercato");
    const fatto = await modificaDocumento(utenteDiProva("socio"), visura, {
      titolo: "Visura bene di mercato",
      tipo: "visura",
      dataDocumento: "2026-11-30",
      beneId: BENI.mercato,
      visibileCliente: false,
      visibileInvestitori: false,
      visibileCollaboratori: false,
    });
    expect(fatto.id).toBe(visura);
    const dopo = await schedaDocumento(utenteDiProva("socio"), visura);
    expect(dopo?.data_documento).toBe("2026-11-30");
    expect(dopo?.visibile_collaboratori).toBe(false);

    const planimetria = await idDi("Planimetria cantiere A");
    const tentativo = {
      titolo: "Cambiata dal tecnico",
      tipo: "planimetria" as const,
      cantiereId: CANTIERI.a,
      visibileCliente: true,
      visibileInvestitori: false,
      visibileCollaboratori: true,
    };
    await expect(modificaDocumento(utenteDiProva("tecnico"), planimetria, tentativo)).rejects.toMatchObject({ codice: "non_trovato" });
    // Un socio non trasforma un documento in documento d'identità.
    await expect(modificaDocumento(utenteDiProva("socio"), planimetria, { ...tentativo, tipo: "identita" })).rejects.toMatchObject({ codice: "permesso" });
    // Senza nessun legame il documento non starebbe da nessuna parte.
    await expect(modificaDocumento(utenteDiProva("socio"), planimetria, { ...tentativo, cantiereId: undefined })).rejects.toThrow();
    expect((await schedaDocumento(utenteDiProva("socio"), planimetria))?.titolo).toBe("Planimetria cantiere A");
  });
});

describe("cancellazione", () => {
  it("solo l'amministratore; toglie la scheda e il file e lascia la traccia nel registro", async () => {
    const { id } = await caricaDocumento(utenteDiProva("socio"), pdf("contratto-finto.pdf"), {
      titolo: "Contratto finto da cancellare",
      tipo: "contratto",
      contattoId: CONTATTI.agente,
      visibileCollaboratori: false,
    });
    const scheda = await schedaDocumento(utenteDiProva("admin"), id);
    const file = path.join(cartella, "archivio", scheda?.percorso ?? "");
    expect(existsSync(file)).toBe(true);

    await expect(eliminaDocumenti(utenteDiProva("socio"), [id])).rejects.toMatchObject({ codice: "permesso" });
    expect(existsSync(file)).toBe(true);

    const tolti = await eliminaDocumenti(utenteDiProva("admin"), [id]);
    expect(tolti.map((t) => t.titolo)).toEqual(["Contratto finto da cancellare"]);
    expect(await schedaDocumento(utenteDiProva("admin"), id)).toBeNull();
    expect(existsSync(file)).toBe(false);
    const registro = await come<{ azione: string }>(pg, "admin", "select azione from public.registro where tabella = 'documenti' and riga_id = $1 order by id", [id]);
    expect(registro.righe.map((r) => r.azione)).toEqual(["inserimento", "cancellazione"]);
  });

  it("i documenti di una persona, scelti dall'archivio filtrato per lei, se ne vanno tutti insieme", async () => {
    const uno = await caricaDocumento(utenteDiProva("admin"), pdf("identita-finta.pdf"), {
      titolo: "Carta d'identità finta",
      tipo: "identita",
      contattoId: CONTATTI.partner,
      visibileCollaboratori: false,
    });
    const due = await caricaDocumento(utenteDiProva("admin"), pdf("codice-fiscale-finto.pdf"), {
      titolo: "Tessera sanitaria finta",
      tipo: "altro",
      contattoId: CONTATTI.partner,
      visibileCollaboratori: false,
    });
    const filtrati = await elencoDocumenti(utenteDiProva("admin"), { ...BASE, contattoId: CONTATTI.partner });
    expect(filtrati.righe.map((r) => r.id).sort()).toEqual([uno.id, due.id].sort());
    // Il socio, filtrando per la stessa persona, non vede nemmeno il documento d'identità.
    expect(await titoli("socio", { contattoId: CONTATTI.partner })).toEqual(["Tessera sanitaria finta"]);

    const tolti = await eliminaDocumenti(utenteDiProva("admin"), filtrati.righe.map((r) => r.id));
    expect(tolti).toHaveLength(2);
    expect((await elencoDocumenti(utenteDiProva("admin"), { ...BASE, contattoId: CONTATTI.partner })).totale).toBe(0);
    await expect(eliminaDocumenti(utenteDiProva("admin"), ["non-un-id"])).rejects.toMatchObject({ codice: "non_trovato" });
  });
});
