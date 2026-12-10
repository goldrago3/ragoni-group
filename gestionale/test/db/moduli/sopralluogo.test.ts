// Prove della modalità sopralluogo (src/server/moduli/sopralluogo.ts) sul database di prova: la
// scelta dell'immobile (in corso, da vedere, ultimi visti, ricerca), un sopralluogo dall'inizio
// alla fine (check list rapida, note, chi c'era, ore), le foto legate al sopralluogo e i
// permessi: lo fanno gli interni con la seconda verifica; collaboratori (di quel cantiere e di
// altri), investitori, clienti, interni senza seconda verifica, il socio disattivato e chi non ha
// un profilo non vedono né scrivono niente, foto comprese, anche quando l'immobile lo vedono. Le prove che scrivono usano ognuna il suo sopralluogo: l'ordine conta
// solo dove lo dice la prova.
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { PGlite } from "@electric-sql/pglite";
import { GIUDIZI } from "@/app/(interno)/sopralluogo/valori";
import type { Utente } from "@/server/contesto";
import {
  GIA_IN_CORSO,
  RIAPERTO,
  chiudiSopralluogo,
  creaSopralluogo,
  documentoFoto,
  eliminaSopralluogo,
  fotoGiaSalvata,
  immobilePerSopralluogo,
  leggiSopralluogo,
  paginaScelta,
  riapriSopralluogo,
  ricevutaScaduta,
  salvaTaccuino,
} from "@/server/moduli/sopralluogo";
import { BENI, come, comeEConferma } from "../aiuto";
import { chiudiModuli, preparaModuli, utenteDiProva, valoriAmmessi } from "./aiuto-moduli";

let pg: PGlite;
const codici: Record<string, string> = {};
/** Il sopralluogo dei dati di prova (BENI.mercato), scritto a cose fatte: concluso, senza ora di fine. */
let sopralluogoDiProva = "";

const socio = () => utenteDiProva("socio");
const admin = () => utenteDiProva("admin");

/** Chi non deve vedere né fare sopralluoghi. */
const ESCLUSI: [string, () => Utente][] = [
  ["tecnico del cantiere A", () => utenteDiProva("tecnico")],
  ["direttore dei lavori del cantiere A", () => utenteDiProva("direttore")],
  ["impresa", () => utenteDiProva("impresa")],
  ["tecnico di un altro cantiere", () => utenteDiProva("tecnico_b")],
  ["investitore", () => utenteDiProva("investitore")],
  ["un altro investitore", () => utenteDiProva("investitore2")],
  ["cliente", () => utenteDiProva("cliente")],
  ["un altro cliente", () => utenteDiProva("cliente2")],
  ["socio disattivato", () => utenteDiProva("disattivato")],
  ["chi non ha un profilo nel gestionale", () => utenteDiProva("estraneo")],
  ["socio senza seconda verifica", () => utenteDiProva("socio", { aal: "aal1" })],
  ["amministratore senza seconda verifica", () => utenteDiProva("admin", { aal: "aal1" })],
];

/** Una foto caricata nel sopralluogo, con la scheda che prepara il modulo e i permessi di chi carica. */
async function caricaFotoDiProva(sopralluogoId: string, nomeFile: string): Promise<string> {
  const scheda = await documentoFoto(socio(), sopralluogoId);
  const percorso = `sopralluoghi/${sopralluogoId}/${randomUUID()}-${nomeFile}`;
  await comeEConferma(
    pg,
    "socio",
    `insert into public.documenti (titolo, tipo, percorso, nome_file, mime, dimensione, impronta, data_documento,
       bene_id, sopralluogo_id, visibile_cliente, visibile_investitori, visibile_collaboratori)
     values ($1, $2, $3, $4, 'image/jpeg', 1000, $5, $6, $7, $8, $9, $10, $11)`,
    [
      scheda.titolo,
      scheda.tipo,
      percorso,
      nomeFile,
      "a".repeat(64),
      scheda.dataDocumento ?? null,
      scheda.beneId ?? null,
      scheda.sopralluogoId ?? null,
      scheda.visibileCliente,
      scheda.visibileInvestitori,
      scheda.visibileCollaboratori,
    ],
  );
  return percorso;
}

beforeAll(async () => {
  ({ pg } = await preparaModuli());
  // In testa alla scelta: l'annuncio da vedere (domani) e il lotto con la visita fissata (fra tre giorni).
  await comeEConferma(pg, "admin", "update public.annunci set stato = 'da_vedere', quando = current_date + 1 where bene_id = $1", [BENI.mercato]);
  await comeEConferma(pg, "admin", "update public.lotti set stato = 'visita_fissata', visita = now() + interval '3 days' where bene_id = $1", [BENI.asta]);
  const { righe } = await come<{ id: string; codice: string }>(pg, "admin", "select id, codice from public.beni");
  for (const r of righe) codici[r.id] = r.codice;
  const prova = await come<{ id: string }>(pg, "admin", "select id from public.sopralluoghi where bene_id = $1", [BENI.mercato]);
  sopralluogoDiProva = prova.righe[0]?.id ?? "";
});
afterAll(async () => chiudiModuli());

describe("scelta dell'immobile", () => {
  it("mette in testa la Pipeline «Da vedere» e le visite fissate all'asta, dalla più vicina", async () => {
    const pagina = await paginaScelta(socio());
    expect(pagina.risultati).toBeNull();
    expect(pagina.daVedere.map((b) => b.beneId)).toEqual([BENI.mercato, BENI.asta]);
    expect(pagina.daVedere[0]).toMatchObject({ codice: codici[BENI.mercato], statoAnnuncio: "da_vedere", prossimaMossa: "Mandare offerta" });
    expect(pagina.daVedere[1]).toMatchObject({ statoLotto: "visita_fissata", statoAnnuncio: null });
    expect(pagina.daVedere[1]?.visita).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/);
  });

  it("ricorda gli ultimi immobili visti, con l'ultimo sopralluogo", async () => {
    const { ultimi } = await paginaScelta(admin());
    const mercato = ultimi.find((b) => b.beneId === BENI.mercato);
    expect(mercato?.ultimoSopralluogo).toMatch(/Z$/);
    expect(mercato?.inCorsoId).toBeNull();
  });

  it("cerca per codice, anche scritto alla svelta, e per parole dell'indirizzo", async () => {
    const codiceAsta = codici[BENI.asta] ?? "";
    const perCodice = await paginaScelta(socio(), codiceAsta.replace("-", "").toLowerCase());
    expect(perCodice.risultati?.map((b) => b.beneId)).toEqual([BENI.asta]);
    expect(perCodice.daVedere).toEqual([]);
    const perVia = await paginaScelta(socio(), "prove via delle");
    expect(perVia.risultati?.map((b) => b.beneId)).toEqual([BENI.mercato]);
    expect((await paginaScelta(socio(), "Via Che Non Esiste Affatto")).risultati).toEqual([]);
  });

  it("all'immobile da visitare porta l'agente da chiamare e i nomi per «Chi c'era»", async () => {
    const immobile = await immobilePerSopralluogo(socio(), BENI.mercato);
    expect(immobile?.bene).toMatchObject({ id: BENI.mercato, codice: codici[BENI.mercato], mq: 90 });
    expect(immobile?.annuncio).toMatchObject({ stato: "da_vedere", agente: "Agente Immaginario", telefono: "+39 000 0000003" });
    expect(immobile?.lotto).toBeNull();
    expect(immobile?.persone).toContain("Agente Immaginario (agente)");
    expect(immobile?.inCorso).toBeNull();
    expect(immobile?.precedenti.map((s) => s.id)).toEqual([sopralluogoDiProva]);
    expect(immobile?.precedenti[0]).toMatchObject({ inCorso: false, fine: null });
    // La check list documentale resta nella scheda immobile: qui solo i conti.
    expect((await immobilePerSopralluogo(socio(), BENI.operazione))?.checklist).toEqual({ totale: 2, chiuse: 0, problemi: 0 });
    expect(await immobilePerSopralluogo(socio(), randomUUID())).toBeNull();
  });
});

describe("un sopralluogo dal telefono", () => {
  const chiave = randomUUID();

  it("il socio lo inizia; un secondo invio dello stesso modulo non ne fa un altro", async () => {
    const rif = await creaSopralluogo(socio(), { id: chiave, beneId: BENI.operazione, presenti: "Socio Esempio" });
    expect(rif).toEqual({ id: chiave, beneId: BENI.operazione, codice: codici[BENI.operazione], nome: expect.any(String), ripreso: false });
    expect((await creaSopralluogo(socio(), { id: chiave, beneId: BENI.operazione })).id).toBe(chiave);
    const { righe } = await come(pg, "admin", "select id from public.sopralluoghi where id = $1", [chiave]);
    expect(righe).toHaveLength(1);
    // La stessa chiave su un altro immobile: il modulo è già stato usato.
    await expect(creaSopralluogo(socio(), { id: chiave, beneId: BENI.asta })).rejects.toMatchObject({ codice: "doppione" });
    await expect(creaSopralluogo(socio(), { id: randomUUID(), beneId: randomUUID() })).rejects.toMatchObject({ codice: "non_trovato" });
  });

  it("è in corso: in testa alla scelta, «mio» per chi l'ha iniziato, da riprendere sull'immobile", async () => {
    const perSocio = await paginaScelta(socio());
    expect(perSocio.inCorso.find((s) => s.id === chiave)).toMatchObject({ beneId: BENI.operazione, mio: true, foto: 0, autore: expect.any(String) });
    expect((await paginaScelta(admin())).inCorso.find((s) => s.id === chiave)?.mio).toBe(false);
    expect((await immobilePerSopralluogo(socio(), BENI.operazione))?.inCorso?.id).toBe(chiave);
    const letto = await leggiSopralluogo(socio(), chiave);
    expect(letto?.sopralluogo).toMatchObject({ inCorso: true, fine: null, presenti: "Socio Esempio", note: null, giudizio: null, verifiche: [] });
    expect(letto?.sopralluogo.quando).toMatch(/Z$/);
    expect(letto?.foto).toEqual([]);
  });

  it("si conclude con l'ora di fine e il giudizio; le ore si controllano", async () => {
    await expect(
      chiudiSopralluogo(socio(), chiave, { modo: "concludi", giudizio: "promosso", inizio: "2025-01-10T10:00", fine: "2025-01-10T09:00" }),
    ).rejects.toMatchObject({ codice: "regola", message: "L'ora di fine viene prima dell'inizio: correggi le ore." });
    await expect(chiudiSopralluogo(socio(), chiave, { modo: "concludi", giudizio: "promosso", fine: "2999-01-01T10:00" })).rejects.toMatchObject({
      codice: "regola",
      message: "L'ora di fine è nel futuro: correggila.",
    });
    expect((await leggiSopralluogo(socio(), chiave))?.sopralluogo.inCorso).toBe(true);

    expect(await chiudiSopralluogo(socio(), chiave, { modo: "concludi", giudizio: "dubbio" })).toMatchObject({ id: chiave, beneId: BENI.operazione });
    const chiuso = await leggiSopralluogo(socio(), chiave);
    expect(chiuso?.sopralluogo).toMatchObject({ inCorso: false, giudizio: "dubbio" });
    expect(chiuso?.sopralluogo.fine).toMatch(/Z$/);
    expect((await paginaScelta(socio())).inCorso.some((s) => s.id === chiave)).toBe(false);
  });

  it("si correggono ore (ora di Roma) e giudizio; senza fine resta quella che era", async () => {
    await chiudiSopralluogo(socio(), chiave, { modo: "correggi", giudizio: "promosso", inizio: "2025-01-10T10:00", fine: "2025-01-10T10:45" });
    expect((await leggiSopralluogo(socio(), chiave))?.sopralluogo).toMatchObject({
      quando: "2025-01-10T09:00:00Z",
      fine: "2025-01-10T09:45:00Z",
      giudizio: "promosso",
    });
    await chiudiSopralluogo(admin(), chiave, { modo: "correggi", giudizio: null });
    expect((await leggiSopralluogo(socio(), chiave))?.sopralluogo).toMatchObject({ fine: "2025-01-10T09:45:00Z", giudizio: null });
    await expect(
      chiudiSopralluogo(socio(), chiave, { modo: "correggi", giudizio: null, inizio: "2999-01-01T10:00", fine: "2999-01-01T11:00" }),
    ).rejects.toMatchObject({ codice: "regola", message: "L'ora di inizio è nel futuro: correggila." });
  });

  it("si riapre (in corso, senza fine) e si richiude", async () => {
    await riapriSopralluogo(admin(), chiave);
    expect((await leggiSopralluogo(socio(), chiave))?.sopralluogo).toMatchObject({ inCorso: true, fine: null, quando: "2025-01-10T09:00:00Z" });
    await chiudiSopralluogo(socio(), chiave, { modo: "concludi", giudizio: "bocciato" });
    expect((await leggiSopralluogo(socio(), chiave))?.sopralluogo).toMatchObject({ inCorso: false, giudizio: "bocciato" });
  });

  it("la correzione aperta prima di una riapertura non lo richiude mentre un altro ci lavora", async () => {
    await riapriSopralluogo(admin(), chiave);
    await expect(chiudiSopralluogo(socio(), chiave, { modo: "correggi", giudizio: "promosso", fine: "2025-01-10T11:00" })).rejects.toMatchObject({
      codice: "regola",
      message: RIAPERTO,
    });
    expect((await leggiSopralluogo(socio(), chiave))?.sopralluogo).toMatchObject({ inCorso: true, fine: null, giudizio: "bocciato" });
    // Concludendo di nuovo si può anche spostare l'inizio (riaperto un altro giorno).
    await chiudiSopralluogo(socio(), chiave, { modo: "concludi", giudizio: "bocciato", inizio: "2025-01-10T10:00", fine: "2025-01-10T11:30" });
    expect((await leggiSopralluogo(socio(), chiave))?.sopralluogo).toMatchObject({
      inCorso: false,
      quando: "2025-01-10T09:00:00Z",
      fine: "2025-01-10T10:30:00Z",
    });
  });
});

describe("il taccuino: check list rapida, note, chi c'era", () => {
  it("salva una voce alla volta, anche da due persone, senza perdere le verifiche scritte prima", async () => {
    await salvaTaccuino(socio(), sopralluogoDiProva, { voci: [{ chiave: "impianto_elettrico", esito: "ko", nota: "Quadro senza salvavita" }] });
    await salvaTaccuino(admin(), sopralluogoDiProva, { voci: [{ chiave: "occupazione", esito: null, nota: "Libero al rogito" }] });
    const letto = await leggiSopralluogo(socio(), sopralluogoDiProva);
    expect(letto?.sopralluogo.verifiche).toEqual([
      { voce: "Umidità", esito: "ok" },
      { voce: "Impianto elettrico", chiave: "impianto_elettrico", esito: "ko", valore: "Da rifare", nota: "Quadro senza salvavita" },
      { voce: "Occupazione", chiave: "occupazione", nota: "Libero al rogito" },
    ]);
    expect(letto?.sopralluogo.note).toBe("Luce buona, bagno da rifare.");
  });

  it("cambia, toglie una voce e lascia le altre", async () => {
    await salvaTaccuino(socio(), sopralluogoDiProva, {
      voci: [
        { chiave: "occupazione", esito: "ok", nota: "Libero al rogito" },
        { chiave: "impianto_elettrico", esito: null, nota: "" },
      ],
    });
    expect((await leggiSopralluogo(socio(), sopralluogoDiProva))?.sopralluogo.verifiche).toEqual([
      { voce: "Umidità", esito: "ok" },
      { voce: "Occupazione", chiave: "occupazione", esito: "ok", valore: "Libero", nota: "Libero al rogito" },
    ]);
  });

  it("salva note e chi c'era solo se arrivano; vuoti li cancella", async () => {
    const primo = await salvaTaccuino(socio(), sopralluogoDiProva, { note: "Cucina abitabile.\nBagno cieco, da rifare.", presenti: "Socio Esempio, Agente Immaginario (agente)" });
    expect(primo.aggiornatoIl).toMatch(/Z$/);
    expect(await salvaTaccuino(socio(), sopralluogoDiProva, {})).toEqual(primo);
    await salvaTaccuino(socio(), sopralluogoDiProva, { voci: [{ chiave: "luce", esito: "da_verificare", nota: null }] });
    let letto = await leggiSopralluogo(socio(), sopralluogoDiProva);
    expect(letto?.sopralluogo).toMatchObject({ note: "Cucina abitabile.\nBagno cieco, da rifare.", presenti: "Socio Esempio, Agente Immaginario (agente)" });
    await salvaTaccuino(admin(), sopralluogoDiProva, { note: null });
    letto = await leggiSopralluogo(socio(), sopralluogoDiProva);
    expect(letto?.sopralluogo).toMatchObject({ note: null, presenti: "Socio Esempio, Agente Immaginario (agente)" });
    expect(letto?.sopralluogo.verifiche.map((v) => v.chiave ?? v.voce)).toEqual(["Umidità", "occupazione", "luce"]);
  });

  it("nel registro «Chi c'era» non si legge: è un dato personale", async () => {
    const { righe } = await come<{ prima: string | null; dopo: string | null }>(
      pg,
      "admin",
      `select prima ->> 'presenti' as prima, dopo ->> 'presenti' as dopo from public.registro
       where tabella = 'sopralluoghi' and riga_id = $1 and (prima ->> 'presenti' is not null or dopo ->> 'presenti' is not null)
       order by id`,
      [sopralluogoDiProva],
    );
    expect(righe.length).toBeGreaterThan(0);
    for (const riga of righe) {
      for (const valore of [riga.prima, riga.dopo]) if (valore !== null) expect(valore).toBe("***");
    }
    const { righe: tracce } = await come(
      pg,
      "admin",
      "select id from public.registro where tabella = 'sopralluoghi' and concat(prima::text, dopo::text) like '%Agente Immaginario%'",
    );
    expect(tracce).toEqual([]);
  });
});

describe("le foto del sopralluogo", () => {
  const id = randomUUID();
  let percorso = "";

  it("sono documenti dell'immobile legati al sopralluogo, invisibili agli esterni", async () => {
    await creaSopralluogo(socio(), { id, beneId: BENI.clienteA });
    const scheda = await documentoFoto(socio(), id);
    expect(scheda).toMatchObject({
      tipo: "foto",
      beneId: BENI.clienteA,
      sopralluogoId: id,
      visibileCliente: false,
      visibileInvestitori: false,
      visibileCollaboratori: false,
    });
    expect(scheda.titolo).toMatch(/^Sopralluogo del \d{2}\/\d{2}\/\d{4}, foto 1$/);
    expect(scheda.cantiereId).toBeUndefined();
    expect(scheda.operazioneId).toBeUndefined();
    percorso = await caricaFotoDiProva(id, "cucina.jpg");
    expect((await documentoFoto(socio(), id)).titolo).toMatch(/, foto 2$/);
    expect((await leggiSopralluogo(admin(), id))?.foto.map((f) => f.nome_file)).toEqual(["cucina.jpg"]);
    expect((await paginaScelta(socio())).inCorso.find((s) => s.id === id)?.foto).toBe(1);
  });

  it("una conferma ripetuta riconosce la foto già salvata (solo per chi la vede)", async () => {
    const { righe } = await come<{ id: string }>(pg, "admin", "select id from public.documenti where percorso = $1", [percorso]);
    // Anche scaduta da un pezzo: la foto salvata non riparte da capo.
    const ricevutaDi = (documento: unknown) => `${Buffer.from(JSON.stringify({ id: documento, scade: Date.now() - 86_400_000 })).toString("base64url")}.firma`;
    expect(await fotoGiaSalvata(socio(), ricevutaDi(righe[0]?.id))).toBe(true);
    expect(await fotoGiaSalvata(utenteDiProva("tecnico"), ricevutaDi(righe[0]?.id))).toBe(false);
    expect(await fotoGiaSalvata(socio(), ricevutaDi(randomUUID()))).toBe(false);
    expect(await fotoGiaSalvata(socio(), ricevutaDi("'; drop table documenti; --"))).toBe(false);
    expect(await fotoGiaSalvata(socio(), "non-una-ricevuta")).toBe(false);
  });

  it("una ricevuta rimasta troppo a lungo senza conferma fa ripartire la foto da capo", () => {
    const ricevuta = (scade: unknown) => `${Buffer.from(JSON.stringify({ id: randomUUID(), scade })).toString("base64url")}.firma`;
    const adesso = Date.UTC(2026, 11, 10, 9, 0);
    // La conferma concede dieci minuti dopo la scadenza del link: si riparte mezzo minuto prima.
    expect(ricevutaScaduta(ricevuta(adesso - 5 * 60_000), adesso)).toBe(false);
    expect(ricevutaScaduta(ricevuta(adesso - 9 * 60_000 - 31_000), adesso)).toBe(true);
    expect(ricevutaScaduta(ricevuta("domani"), adesso)).toBe(false);
    expect(ricevutaScaduta("non-una-ricevuta", adesso)).toBe(false);
  });

  it("le vede solo chi è interno, anche se l'immobile lo vedono il tecnico e il cliente del cantiere", async () => {
    // L'immobile del cantiere A lo vedono anche il suo tecnico e il suo cliente…
    for (const chi of ["tecnico", "cliente"] as const) {
      const bene = await come(pg, chi, "select id from public.beni where id = $1", [BENI.clienteA]);
      expect(bene.righe, chi).toHaveLength(1);
    }
    // …ma né il sopralluogo né le sue foto.
    for (const chi of ["tecnico", "direttore", "impresa", "investitore", "cliente"] as const) {
      const foto = await come(pg, chi, "select id from public.documenti where sopralluogo_id = $1 or percorso = $2", [id, percorso]);
      expect(foto.righe, chi).toEqual([]);
      const sopralluogo = await come(pg, chi, "select id from public.sopralluoghi where id = $1", [id]);
      expect(sopralluogo.righe, chi).toEqual([]);
    }
    const senzaVerifica = await come(pg, "socio", "select id from public.documenti where sopralluogo_id = $1", [id], { aal: "aal1" });
    expect(senzaVerifica.righe).toEqual([]);
    expect((await come(pg, "socio", "select id from public.documenti where sopralluogo_id = $1", [id])).righe).toHaveLength(1);
  });

  it("cancellando il sopralluogo le foto restano tra i documenti dell'immobile", async () => {
    expect(await eliminaSopralluogo(socio(), id)).toMatchObject({ id, beneId: BENI.clienteA, foto: 1 });
    expect(await leggiSopralluogo(socio(), id)).toBeNull();
    const { righe } = await come(pg, "admin", "select bene_id, sopralluogo_id from public.documenti where percorso = $1", [percorso]);
    expect(righe).toEqual([{ bene_id: BENI.clienteA, sopralluogo_id: null }]);
    await expect(documentoFoto(socio(), id)).rejects.toMatchObject({ codice: "non_trovato" });
  });
});

describe("un solo sopralluogo in corso per immobile", () => {
  const primo = randomUUID();
  const terzo = randomUUID();

  it("chi arriva dopo riprende quello già iniziato invece di aprirne un altro", async () => {
    expect(await creaSopralluogo(socio(), { id: primo, beneId: BENI.operazione2, presenti: "Socio Esempio" })).toMatchObject({ id: primo, ripreso: false });
    const secondo = randomUUID();
    expect(await creaSopralluogo(admin(), { id: secondo, beneId: BENI.operazione2, presenti: "Amministratore Finto" })).toMatchObject({
      id: primo,
      ripreso: true,
    });
    // Lo stesso modulo mandato di nuovo porta ancora al primo, senza scriverne un secondo.
    expect(await creaSopralluogo(admin(), { id: secondo, beneId: BENI.operazione2 })).toMatchObject({ id: primo, ripreso: true });
    const { righe } = await come<{ id: string; presenti: string | null }>(pg, "admin", "select id, presenti from public.sopralluoghi where bene_id = $1", [
      BENI.operazione2,
    ]);
    expect(righe).toEqual([{ id: primo, presenti: "Socio Esempio" }]);
  });

  it("concluso due volte (risposta persa e nuovo invio) tiene la fine della prima volta", async () => {
    await chiudiSopralluogo(socio(), primo, { modo: "concludi", giudizio: "promosso" });
    // La prima conclusione, spostata indietro: il secondo invio non deve portarla ad adesso.
    await comeEConferma(pg, "admin", "update public.sopralluoghi set quando = now() - interval '3 hours', fine = now() - interval '2 hours' where id = $1", [
      primo,
    ]);
    const prima = (await leggiSopralluogo(socio(), primo))?.sopralluogo.fine;
    expect(prima).toMatch(/Z$/);
    await chiudiSopralluogo(socio(), primo, { modo: "concludi", giudizio: "promosso" });
    expect((await leggiSopralluogo(socio(), primo))?.sopralluogo).toMatchObject({ inCorso: false, fine: prima, giudizio: "promosso" });
  });

  it("un concluso si riapre solo se sull'immobile non ce n'è un altro in corso", async () => {
    expect(await creaSopralluogo(socio(), { id: terzo, beneId: BENI.operazione2 })).toMatchObject({ id: terzo, ripreso: false });
    await expect(riapriSopralluogo(socio(), primo)).rejects.toMatchObject({ codice: "regola", message: GIA_IN_CORSO });
    // Anche scrivendo a mano, il database ne tiene uno solo.
    const doppio = await come(pg, "socio", "update public.sopralluoghi set in_corso = true, fine = null where id = $1", [primo]);
    expect(doppio.codice).toBe("23505");
    await chiudiSopralluogo(socio(), terzo, { modo: "concludi", giudizio: null });
    expect(await riapriSopralluogo(socio(), primo)).toMatchObject({ id: primo, beneId: BENI.operazione2 });
    await eliminaSopralluogo(socio(), primo);
    await eliminaSopralluogo(socio(), terzo);
  });
});

describe("permessi", () => {
  it.each(ESCLUSI)("%s: non vede sopralluoghi, immobili da vedere né foto", async (_chi, utente) => {
    const pagina = await paginaScelta(utente());
    expect(pagina).toEqual({ inCorso: [], daVedere: [], ultimi: [], risultati: null });
    expect(await leggiSopralluogo(utente(), sopralluogoDiProva)).toBeNull();
    const immobile = await immobilePerSopralluogo(utente(), BENI.mercato);
    expect(immobile).toBeNull();
    // Chi vede l'immobile del suo cantiere non ne vede comunque i sopralluoghi.
    const delCantiere = await immobilePerSopralluogo(utente(), BENI.clienteA);
    expect(delCantiere?.inCorso ?? null).toBeNull();
    expect(delCantiere?.precedenti ?? []).toEqual([]);
    expect(delCantiere?.annuncio ?? null).toBeNull();
  });

  it.each(ESCLUSI)("%s: non inizia, non scrive, non conclude, non cancella", async (_chi, utente) => {
    const nuovo = randomUUID();
    await expect(creaSopralluogo(utente(), { id: nuovo, beneId: BENI.clienteA })).rejects.toMatchObject({
      codice: expect.stringMatching(/^(permesso|non_trovato)$/),
    });
    expect((await come(pg, "admin", "select id from public.sopralluoghi where id = $1", [nuovo])).righe).toEqual([]);
    await expect(salvaTaccuino(utente(), sopralluogoDiProva, { note: "Scritto da chi non deve" })).rejects.toMatchObject({ codice: "non_trovato" });
    await expect(chiudiSopralluogo(utente(), sopralluogoDiProva, { modo: "concludi", giudizio: "bocciato" })).rejects.toMatchObject({ codice: "non_trovato" });
    await expect(riapriSopralluogo(utente(), sopralluogoDiProva)).rejects.toMatchObject({ codice: "non_trovato" });
    await expect(eliminaSopralluogo(utente(), sopralluogoDiProva)).rejects.toMatchObject({ codice: "non_trovato" });
    await expect(documentoFoto(utente(), sopralluogoDiProva)).rejects.toMatchObject({ codice: "non_trovato" });
    const { righe } = await come<{ note: string | null; in_corso: boolean }>(pg, "admin", "select note, in_corso from public.sopralluoghi where id = $1", [sopralluogoDiProva]);
    expect(righe[0]?.note).not.toBe("Scritto da chi non deve");
    expect(righe[0]?.in_corso).toBe(false);
  });

  it("il tecnico che vede l'immobile del cantiere non può comunque iniziarvi un sopralluogo", async () => {
    await expect(creaSopralluogo(utenteDiProva("tecnico"), { id: randomUUID(), beneId: BENI.clienteA })).rejects.toMatchObject({ codice: "permesso" });
  });
});

describe("vincoli del database", () => {
  it("i giudizi del codice sono quelli del vincolo", async () => {
    expect(await valoriAmmessi(pg, "sopralluoghi", "giudizio")).toEqual([...GIUDIZI].sort());
  });

  it("un sopralluogo in corso non ha la fine, e la fine non viene prima dell'inizio", async () => {
    const id = randomUUID();
    await creaSopralluogo(socio(), { id, beneId: BENI.asta });
    const inCorsoConFine = await come(pg, "socio", "update public.sopralluoghi set fine = now() where id = $1", [id]);
    expect(inCorsoConFine.codice).toBe("23514");
    const fineDavanti = await come(pg, "socio", "update public.sopralluoghi set in_corso = false, fine = quando - interval '1 hour' where id = $1", [id]);
    expect(fineDavanti.codice).toBe("23514");
    const troppiPresenti = await come(pg, "socio", "update public.sopralluoghi set presenti = repeat('x', 501) where id = $1", [id]);
    expect(troppiPresenti.codice).toBe("23514");
    await eliminaSopralluogo(socio(), id);
  });
});
