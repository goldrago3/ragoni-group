// Prove di fatture, FatturaPA, invio allo SDI (simulato) e scadenzario (src/server/moduli/fatture.ts)
// sul database di prova: righe e totali (con i decimali che il database tiene), numerazione
// all'emissione, file valido per lo schema ufficiale, invio finto che aggiorna lo stato e archivia il
// file, scarto e nuovo invio, un invio alla volta, ricevute che non arrivano, pagamenti, nota interna
// che il cliente non legge, scadenzario per settimana con le somme. Nessun invio vero: lo SDI è creaSdiFinto con un
// orologio fermo. Solo dati palesemente finti.
import { existsSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import type { PGlite } from "@electric-sql/pglite";
import { STATI } from "@/app/(interno)/fatture/tipi";
import { STATI_SCADENZA, TIPI_SCADENZA } from "@/app/(interno)/scadenze/tipi";
import { codiceFiscaleValido, validaFatturaPA } from "@/server/fatturapa";
import {
  annullaFattura,
  aggiornaEsitoSdi,
  controlloFatturaPA,
  creaFattura,
  creaScadenza,
  eliminaFattura,
  eliminaScadenza,
  elencoFatture,
  emettiFattura,
  fileFatturaPA,
  inviaFatturaSdi,
  preparaProgressivo,
  riportaInBozza,
  salvaFattura,
  salvaNotaFattura,
  salvaScadenza,
  scadenzario,
  scadenzeChiuse,
  schedaFattura,
  schedaScadenza,
  segnaPagata,
  SEGNAPOSTO_CODICE_FISCALE,
  statoScadenza,
  togliPagamento,
  type DatiFattura,
  type FiltriFatture,
} from "@/server/moduli/fatture";
import { creaSdiFinto, ErroreSdi, type InvioSdi } from "@/server/sdi";
import { CANTIERI, CONTATTI, OPERAZIONI, come } from "../aiuto";
import { chiudiModuli, preparaModuli, utenteDiProva, valoriAmmessi } from "./aiuto-moduli";

vi.hoisted(() => {
  process.env.GESTIONALE_DEMO = "1";
});

let pg: PGlite;
let cartella = "";
/** Un cliente società finto, con partita IVA (cifra di controllo giusta) e codice destinatario. */
const CLIENTE_PROVA = "60000000-0000-4000-8000-000000000001";
/** Oggi per le prove: le fatture hanno date fisse, l'orologio è fermo. */
const OGGI = "2026-12-11";
let tempo = new Date("2026-12-11T10:00:00Z");
const orologio = () => tempo;

const socio = () => utenteDiProva("socio");
const BASE: FiltriFatture = { ordina: "data", verso: "desc", pagina: 1, perPagina: 50, oggi: OGGI };

function fattura(extra: Partial<DatiFattura> = {}): DatiFattura {
  return {
    direzione: "attiva",
    societa: "renovation",
    tipoDocumento: "TD01",
    data: "2026-12-01",
    controparteId: CLIENTE_PROVA,
    cantiereId: CANTIERI.a,
    descrizione: "Lavori di ristrutturazione finti",
    scadenza: "2026-12-31",
    righe: [
      { descrizione: "Opere murarie finte", quantita: 2, unitaMisura: "pz", prezzoUnitario: 1000, aliquotaIva: 22 },
      { descrizione: "Direzione lavori finta", quantita: 1, prezzoUnitario: 300, aliquotaIva: 10 },
      { descrizione: "Servizio esente finto", quantita: 1, prezzoUnitario: 200, aliquotaIva: 0, natura: "N4", riferimentoNormativo: "Esente art. 10 DPR 633/72" },
    ],
    ...extra,
  };
}

async function crea(extra: Partial<DatiFattura> = {}): Promise<string> {
  const esito = await creaFattura(socio(), fattura(extra));
  if (!esito.ok) throw new Error(`Fattura non creata: ${JSON.stringify(esito.errori)}`);
  return esito.id;
}

async function riga<T>(testo: string, parametri: unknown[] = []): Promise<T> {
  const { righe, errore } = await come<T & Record<string, unknown>>(pg, "admin", testo, parametri);
  if (errore) throw new Error(errore);
  return righe[0] as T;
}

beforeAll(async () => {
  cartella = mkdtempSync(path.join(tmpdir(), "ragoni-fatture-"));
  vi.stubEnv("GESTIONALE_DEMO_CARTELLA", cartella);
  ({ pg } = await preparaModuli());
  await pg.query(
    `insert into public.contatti (id, tipo, nome, categorie, partita_iva, codice_destinatario, indirizzo, cap, comune, provincia, nazione)
     values ($1, 'societa', 'Esempio Prova Srl', '{cliente}', '98765432103', 'ESEMPIO', 'Via dell''Esempio 10', '09100', 'Cagliari', 'CA', 'IT')`,
    [CLIENTE_PROVA],
  );
});
afterAll(async () => {
  vi.unstubAllEnvs();
  await chiudiModuli();
});

describe("costanti e vincoli", () => {
  it("stati e tipi del codice sono quelli dei vincoli del database", async () => {
    expect(await valoriAmmessi(pg, "fatture", "stato")).toEqual([...STATI].sort());
    expect(await valoriAmmessi(pg, "scadenze", "tipo")).toEqual([...TIPI_SCADENZA].sort());
    expect(await valoriAmmessi(pg, "scadenze", "stato")).toEqual([...STATI_SCADENZA].sort());
  });

  it("il codice fiscale segnaposto dei controlli in pagina è ben formato", () => {
    expect(codiceFiscaleValido(SEGNAPOSTO_CODICE_FISCALE)).toBe(true);
  });
});

describe("righe e totali", () => {
  it("una bozza nuova: numero provvisorio, imponibile e IVA calcolati dalle righe", async () => {
    const esito = await creaFattura(socio(), fattura());
    expect(esito.ok).toBe(true);
    if (!esito.ok) return;
    expect(esito.numero).toMatch(/^BOZZA-[0-9A-F]{8}$/);
    expect(esito.totali).toMatchObject({ imponibile: 2500, iva: 470, totale: 2970 });
    const f = await schedaFattura(socio(), esito.id);
    expect(f).toMatchObject({ stato: "bozza", imponibile: 2500, iva: 470, totale: 2970, ritenuta: 0, cantiere_codice: expect.any(String) });
    expect(f?.righe.map((r) => [r.numero_linea, r.importo, r.natura, r.riferimento_normativo])).toEqual([
      [1, 2000, null, null],
      [2, 300, null, null],
      [3, 200, "N4", "Esente art. 10 DPR 633/72"],
    ]);
    expect(f?.riepiloghi.map((r) => [r.aliquota, r.imposta])).toEqual([
      [22, 440],
      [10, 30],
      [0, 0],
    ]);
  });

  it("le regole: natura solo senza IVA, almeno una riga, niente ritenuta sulle emesse, scadenza dopo la data", async () => {
    const sbagliata = await creaFattura(
      socio(),
      fattura({
        ritenuta: 100,
        scadenza: "2026-11-01",
        righe: [
          { descrizione: "Senza natura", quantita: 1, prezzoUnitario: 100, aliquotaIva: 0 },
          { descrizione: "Natura con IVA", quantita: 1, prezzoUnitario: 100, aliquotaIva: 22, natura: "N4" },
          { descrizione: "", quantita: 0, prezzoUnitario: 100, aliquotaIva: 22 },
        ],
      }),
    );
    expect(sbagliata.ok).toBe(false);
    if (sbagliata.ok) return;
    expect(Object.keys(sbagliata.errori).sort()).toEqual(
      ["ritenuta", "scadenza", "righe.0.natura", "righe.1.natura", "righe.2.descrizione", "righe.2.quantita"].sort(),
    );
    const vuota = await creaFattura(socio(), fattura({ righe: [] }));
    expect(vuota.ok ? {} : vuota.errori).toHaveProperty("righe");
  });

  it("prezzi oltre i centesimi, quantità oltre i millesimi e aliquote oltre i centesimi di punto non passano", async () => {
    const sbagliata = await creaFattura(
      socio(),
      fattura({
        righe: [
          { descrizione: "Prezzo finto a tre decimali", quantita: 1, prezzoUnitario: 1.255, aliquotaIva: 22 },
          { descrizione: "Altro prezzo finto a tre decimali", quantita: 1, prezzoUnitario: 1.005, aliquotaIva: 22 },
          { descrizione: "Prezzo finto al milionesimo", quantita: 1000, prezzoUnitario: 0.123456, aliquotaIva: 22 },
          { descrizione: "Quantità finta a quattro decimali", quantita: 1.2345, prezzoUnitario: 10, aliquotaIva: 22 },
          { descrizione: "Aliquota finta a tre decimali", quantita: 1, prezzoUnitario: 10, aliquotaIva: 22.555 },
        ],
      }),
    );
    expect(sbagliata.ok ? {} : sbagliata.errori).toEqual({
      "righe.0.prezzoUnitario": expect.stringContaining("2 decimali"),
      "righe.1.prezzoUnitario": expect.stringContaining("2 decimali"),
      "righe.2.prezzoUnitario": expect.stringContaining("2 decimali"),
      "righe.3.quantita": expect.stringContaining("3 decimali"),
      "righe.4.aliquotaIva": expect.stringContaining("2 decimali"),
    });
    // Al centesimo e al millesimo va bene: le righe salvate e la testata tornano con i conti del server.
    const giusta = await creaFattura(
      socio(),
      fattura({
        righe: [
          { descrizione: "Prezzo finto al centesimo", quantita: 3, prezzoUnitario: 1.26, aliquotaIva: 22 },
          { descrizione: "Quantità finta al millesimo", quantita: 2.125, prezzoUnitario: 0.29, aliquotaIva: 10 },
        ],
      }),
    );
    expect(giusta.ok).toBe(true);
    if (!giusta.ok) return;
    const f = await schedaFattura(socio(), giusta.id);
    expect(f?.righe.map((r) => r.importo)).toEqual(giusta.totali.importi);
    expect(f?.righe.map((r) => r.importo)).toEqual([3.78, 0.62]);
    expect(f).toMatchObject({ imponibile: 4.4, iva: 0.89, totale: 5.29 });
    await eliminaFattura(socio(), giusta.id);
  });

  it("una fattura ricevuta: numero del fornitore, ritenuta tolta dal netto, niente doppioni", async () => {
    const dati = fattura({
      direzione: "passiva",
      societa: "group",
      numero: "F-100",
      controparteId: CONTATTI.impresa2,
      ritenuta: 200,
      righe: [{ descrizione: "Consulenza finta", quantita: 1, prezzoUnitario: 1000, aliquotaIva: 22 }],
    });
    const esito = await creaFattura(socio(), dati);
    expect(esito.ok).toBe(true);
    if (!esito.ok) return;
    expect(esito.totali).toMatchObject({ totale: 1220, ritenuta: 200, nettoAPagare: 1020 });
    expect(await schedaFattura(socio(), esito.id)).toMatchObject({ stato: "ricevuta", numero: "F-100", ritenuta: 200 });
    const doppione = await creaFattura(socio(), dati);
    expect(doppione.ok ? {} : doppione.errori).toHaveProperty("numero");
    // Senza numero non si registra.
    const senza = await creaFattura(socio(), { ...dati, numero: " " });
    expect(senza.ok ? {} : senza.errori).toHaveProperty("numero");
  });

  it("una bozza si corregge; una emessa no", async () => {
    const id = await crea();
    const corretta = await salvaFattura(socio(), id, fattura({ righe: [{ descrizione: "Una riga sola finta", quantita: 3, prezzoUnitario: 100, aliquotaIva: 22 }] }));
    expect(corretta.ok && corretta.totali.totale).toBe(366);
    expect((await schedaFattura(socio(), id))?.righe).toHaveLength(1);
    await pg.query("update public.fatture set stato = 'emessa' where id = $1", [id]);
    await expect(salvaFattura(socio(), id, fattura())).rejects.toMatchObject({ codice: "regola" });
    await pg.query("update public.fatture set stato = 'annullata' where id = $1", [id]);
  });
});

describe("emissione, file FatturaPA e invio allo SDI", () => {
  let emessa = "";

  it("l'emissione dà il numero della serie della società e il progressivo d'invio", async () => {
    emessa = await crea();
    const { numero } = await emettiFattura(socio(), emessa, { oggi: OGGI, orologio });
    expect(numero).toBe("R1/2026");
    const f = await schedaFattura(socio(), emessa);
    expect(f).toMatchObject({ stato: "emessa", numero: "R1/2026" });
    expect(f?.sdi_progressivo).toMatch(/^[0-9A-F]{5}$/);
    // Una bozza con la data prima dell'ultima emessa della serie, o nel futuro, non si emette.
    const prima = await crea({ data: "2026-11-15", scadenza: undefined });
    await expect(emettiFattura(socio(), prima, { oggi: OGGI, orologio })).rejects.toThrow(/data precedente/);
    const futura = await crea({ data: "2026-12-20", scadenza: undefined });
    await expect(emettiFattura(socio(), futura, { oggi: OGGI, orologio })).rejects.toThrow(/futuro/);
    // La serie dell'altra società è separata.
    const group = await crea({ societa: "group" });
    expect((await emettiFattura(socio(), group, { oggi: OGGI, orologio })).numero).toBe("G1/2026");
  });

  it("riportata in bozza, l'ultima della serie libera il numero; riemessa lo riprende", async () => {
    const id = await crea({ data: "2026-12-05", scadenza: undefined });
    expect((await emettiFattura(socio(), id, { oggi: OGGI, orologio })).numero).toBe("R2/2026");
    await riportaInBozza(socio(), id);
    expect((await schedaFattura(socio(), id))?.stato).toBe("bozza");
    expect((await emettiFattura(socio(), id, { oggi: OGGI, orologio })).numero).toBe("R2/2026");
    // R1 non è l'ultima: tornare in bozza lascerebbe un buco.
    await expect(riportaInBozza(socio(), emessa)).rejects.toThrow(/buco/);
    // Emessa e mai partita: si può annullare (il numero resta, annullato).
    expect((await annullaFattura(socio(), id)).numero).toBe("R2/2026");
  });

  it("il controllo in pagina e il file scaricabile sono validi per lo schema ufficiale", async () => {
    const controllo = await controlloFatturaPA(socio(), emessa, { orologio, schema: true });
    expect(controllo?.errori).toEqual([]);
    expect(controllo?.societaDiEsempio).toBe(true);
    expect(controllo?.schema).toMatchObject({ valida: true, ufficiale: true });
    const file = await fileFatturaPA(socio(), emessa, { orologio });
    expect(file.ok).toBe(true);
    if (!file.ok) return;
    expect(file.nomeFile).toMatch(/^IT22222228904_[0-9A-F]{5}\.xml$/);
    expect(file.xml).toContain("<Numero>R1/2026</Numero>");
    expect(file.xml).toContain("<CodiceDestinatario>ESEMPIO</CodiceDestinatario>");
    expect(file.xml).toContain("<ImportoTotaleDocumento>2970.00</ImportoTotaleDocumento>");
    expect(file.xml).toContain("<Natura>N4</Natura>");
    const validazione = await validaFatturaPA(file.xml);
    expect(validazione).toMatchObject({ valida: true, schemaUfficiale: true });
  });

  it("l'invio simulato aggiorna lo stato, salva l'esito e archivia il file; la consegna arriva dopo", async () => {
    const sdi = creaSdiFinto({ orologio });
    const esito = await inviaFatturaSdi(socio(), emessa, { sdi, orologio });
    expect(esito).toMatchObject({ stato: "inviata", sdiStato: "inviata", identificativo: "FINTO-000001", simulato: true, archiviato: true });
    const f = await schedaFattura(socio(), emessa);
    expect(f).toMatchObject({ stato: "inviata", sdi_stato: "inviata", sdi_identificativo: "FINTO-000001" });
    expect(f?.xml_documento_id).toEqual(expect.any(String));
    const documento = await riga<{ tipo: string; percorso: string; visibile_cliente: boolean; visibile_collaboratori: boolean; cantiere_id: string }>(
      "select tipo, percorso, visibile_cliente, visibile_collaboratori, cantiere_id from public.documenti where id = $1",
      [f?.xml_documento_id],
    );
    expect(documento).toMatchObject({ tipo: "fattura", visibile_cliente: false, visibile_collaboratori: false, cantiere_id: CANTIERI.a });
    expect(existsSync(path.join(cartella, "archivio", documento.percorso))).toBe(true);
    // Partita una volta, non si rimanda.
    await expect(inviaFatturaSdi(socio(), emessa, { sdi, orologio })).rejects.toMatchObject({ codice: "regola" });

    // Prima dell'attesa niente di nuovo; dopo, la ricevuta di consegna.
    expect((await aggiornaEsitoSdi(socio(), emessa, { sdi })).stato).toBe("inviata");
    tempo = new Date(tempo.getTime() + 120_000);
    const dopo = await aggiornaEsitoSdi(socio(), emessa, { sdi });
    expect(dopo).toMatchObject({ stato: "consegnata", sdiStato: "consegnata", cambiato: true });
    expect(dopo.messaggio).toContain("[Simulazione] Consegnata al cliente (codice destinatario ESEMPIO)");
    expect((await schedaFattura(socio(), emessa))?.sdi_messaggio).toContain("Ricevuta di consegna");
    // Consegnata: non si annulla più (serve una nota di credito).
    await expect(annullaFattura(socio(), emessa)).rejects.toThrow(/nota di credito/);
  });

  it("incassata e, per errore, di nuovo da incassare: torna com'era dopo l'invio", async () => {
    await segnaPagata(socio(), emessa, "2026-12-11");
    expect(await schedaFattura(socio(), emessa)).toMatchObject({ stato: "pagata", pagata_il: "2026-12-11" });
    await togliPagamento(socio(), emessa);
    expect(await schedaFattura(socio(), emessa)).toMatchObject({ stato: "consegnata", pagata_il: null });
  });

  it("un privato senza partita IVA: il codice fiscale lo legge solo l'amministratore, gli errori sono in parole", async () => {
    const privata = await riga<{ id: string }>("select id from public.fatture where numero = '1' and controparte_id = $1", [CONTATTI.cliente]);
    await preparaProgressivo(socio(), privata.id);
    await expect(fileFatturaPA(socio(), privata.id, { orologio })).rejects.toMatchObject({ codice: "permesso" });
    // L'amministratore sì (qui con un lettore finto al posto dei dati riservati): il cliente di prova
    // non ha l'indirizzo, e il file non parte, con il motivo scritto.
    const file = await fileFatturaPA(utenteDiProva("admin"), privata.id, { orologio, codiceFiscale: async () => SEGNAPOSTO_CODICE_FISCALE });
    expect(file.ok).toBe(false);
    if (file.ok) return;
    expect(file.errori.join(" ")).toMatch(/indirizzo|CAP|sede/i);
    // Il controllo in pagina divide nome e cognome come andranno nel file.
    const controllo = await controlloFatturaPA(socio(), privata.id, { orologio });
    expect(controllo?.cliente).toMatchObject({ nome: "Cliente Uno", cognome: "Esempio" });
    expect(controllo?.errori.length).toBeGreaterThan(0);
    // Senza codice fiscale né indirizzo una bozza non si emette.
    const bozza = await crea({ controparteId: CONTATTI.cliente2, cantiereId: CANTIERI.b });
    await expect(emettiFattura(socio(), bozza, { oggi: OGGI, orologio })).rejects.toMatchObject({ codice: "regola" });
  });
});

describe("chi vede le fatture", () => {
  it("la nota interna la scrivono gli interni; il cliente legge la sua fattura, non la nota", async () => {
    const sua = await riga<{ id: string }>("select id from public.fatture where numero = '1' and controparte_id = $1", [CONTATTI.cliente]);
    await salvaNotaFattura(socio(), sua.id, "Nota finta: sollecitare a fine mese.");
    expect((await schedaFattura(socio(), sua.id))?.note).toBe("Nota finta: sollecitare a fine mese.");
    const delCliente = await schedaFattura(utenteDiProva("cliente"), sua.id);
    expect(delCliente?.note ?? null).toBeNull();
    // La riga della fattura il cliente la legge (le sue pagine sono nell'area), la nota no.
    expect((await come<{ id: string }>(pg, "cliente", "select id from public.fatture")).righe.map((r) => r.id)).toEqual([sua.id]);
    expect((await come(pg, "cliente", "select note from public.fatture_interne")).righe).toEqual([]);
    // L'elenco delle pagine interne gli dà al massimo la sua (senza la rubrica, nemmeno quella).
    const elencoCliente = await elencoFatture(utenteDiProva("cliente"), BASE);
    expect(elencoCliente.righe.every((r) => r.id === sua.id)).toBe(true);
    // Il cliente non scrive note e non tocca le fatture.
    await expect(salvaNotaFattura(utenteDiProva("cliente"), sua.id, "Tentativo")).rejects.toThrow();
    await salvaNotaFattura(socio(), sua.id, "");
    expect((await schedaFattura(socio(), sua.id))?.note).toBeNull();
  });

  it("investitori e collaboratori non vedono fatture; amministratore e soci senza seconda verifica nemmeno", async () => {
    for (const chi of ["investitore", "tecnico", "impresa"] as const) {
      expect((await elencoFatture(utenteDiProva(chi), BASE)).somme.totale, chi).toBe(0);
    }
    expect((await elencoFatture(utenteDiProva("socio", { aal: "aal1" }), BASE)).somme.totale).toBe(0);
    await expect(creaFattura(utenteDiProva("tecnico"), fattura())).rejects.toThrow();
  });

  it("elenco, filtri e somme", async () => {
    const ricevute = await elencoFatture(socio(), { ...BASE, direzione: "passiva" });
    expect(ricevute.righe.map((r) => r.numero).sort()).toEqual(["A-15", "F-100"]);
    expect(ricevute.somme.daPagare).toBe(1500 + 15000 + 1020);
    expect(ricevute.somme.daIncassare).toBe(0);
    const perTesto = await elencoFatture(socio(), { ...BASE, testo: "R1/2026" });
    expect(perTesto.righe.map((r) => r.numero)).toEqual(["R1/2026"]);
    const perControparte = await elencoFatture(socio(), { ...BASE, controparteId: CONTATTI.impresa2 });
    expect(perControparte.righe.map((r) => r.numero)).toEqual(["F-100"]);
    const bozze = await elencoFatture(socio(), { ...BASE, stato: "bozza", societa: "renovation" });
    expect(bozze.righe.every((r) => r.stato === "bozza" && r.societa === "renovation")).toBe(true);
    const anno = await elencoFatture(socio(), { ...BASE, anno: 1999 });
    expect(anno.somme.totale).toBe(0);
  });

  it("si cancellano le bozze, non le emesse", async () => {
    const id = await crea();
    expect((await eliminaFattura(socio(), id)).direzione).toBe("attiva");
    expect(await schedaFattura(socio(), id)).toBeNull();
    const emessa = await riga<{ id: string }>("select id from public.fatture where numero = 'R1/2026'");
    await expect(eliminaFattura(socio(), emessa.id)).rejects.toMatchObject({ codice: "regola" });
  });
});

describe("scadenzario", () => {
  it("per settimana: la fattura da incassare, la scadenza scritta a mano e niente di quello che non si vede", async () => {
    const oggi = (await riga<{ oggi: string }>("select current_date::text as oggi")).oggi;
    const tra3 = (await riga<{ data: string }>("select (current_date + 3)::text as data")).data;
    const { id } = await creaScadenza(socio(), { titolo: "Versamento finto F24", data: tra3, tipo: "fiscale", importo: 1000, operazioneId: OPERAZIONI.o1 });
    const { voci, fine } = await scadenzario(socio(), { settimane: 8, oggi });
    expect(fine > oggi).toBe(true);
    const fonti = voci.map((v) => `${v.fonte}:${v.titolo}`);
    expect(fonti).toContain("scadenze:Versamento finto F24");
    expect(fonti).toContain("scadenze:IMU O1");
    expect(fonti.some((f) => f.startsWith("fatture:Fattura A-15"))).toBe(true);
    const manuale = voci.find((v) => v.fonte_id === id);
    expect(manuale).toMatchObject({ tipo: "fiscale", importo: 1000, riferimento: "operazione", riferimento_id: OPERAZIONI.o1 });
    // Con il codice arriva anche il nome dell'operazione: il codice da solo non si riconosce.
    const operazione = await riga<{ codice: string; nome: string }>("select codice, nome from public.operazioni where id = $1", [OPERAZIONI.o1]);
    expect(manuale).toMatchObject({ codice: operazione.codice, nome: operazione.nome });
    // Il gruppo «aste» non ha voci di soldi.
    const aste = await scadenzario(socio(), { settimane: 8, oggi, gruppo: "aste" });
    expect(aste.voci.every((v) => ["asta_termine", "asta_gara", "visita"].includes(v.tipo))).toBe(true);
    // Fatta, esce dallo scadenzario; riaperta, torna.
    await statoScadenza(socio(), id, "fatta");
    expect((await scadenzario(socio(), { settimane: 8, oggi })).voci.some((v) => v.fonte_id === id)).toBe(false);
    await statoScadenza(socio(), id, "aperta");
    // Il cliente e l'investitore non vedono le scadenze scritte a mano.
    for (const chi of ["cliente", "investitore", "tecnico"] as const) {
      const loro = await scadenzario(utenteDiProva(chi), { settimane: 8, oggi });
      expect(loro.voci.some((v) => v.fonte === "scadenze"), chi).toBe(false);
    }
  });

  it("le scadute restano in cima finché non si chiudono", async () => {
    const oggi = (await riga<{ oggi: string }>("select current_date::text as oggi")).oggi;
    const ieri = (await riga<{ data: string }>("select (current_date - 1)::text as data")).data;
    const { id } = await creaScadenza(socio(), { titolo: "Documento finto da consegnare", data: ieri, tipo: "documento" });
    const prima = await scadenzario(socio(), { settimane: 4, oggi });
    expect(prima.scadute).toBeGreaterThanOrEqual(1);
    expect(prima.voci.find((v) => v.fonte_id === id)?.data).toBe(ieri);
    await statoScadenza(socio(), id, "fatta");
    const dopo = await scadenzario(socio(), { settimane: 4, oggi });
    expect(dopo.scadute).toBe(prima.scadute - 1);
    // Chiusa, si ritrova tra le ultime fatte (per riaprirla se era uno sbaglio); il tecnico non le vede.
    expect((await scadenzeChiuse(socio()))[0]).toMatchObject({ id, stato: "fatta", titolo: "Documento finto da consegnare" });
    expect(await scadenzeChiuse(utenteDiProva("tecnico"))).toEqual([]);
  });

  it("le somme le fa il database: tutte le scadute, il fisco tra i pagamenti, le voci senza importo a parte", async () => {
    const oggi = (await riga<{ oggi: string }>("select current_date::text as oggi")).oggi;
    const tra2 = (await riga<{ data: string }>("select (current_date + 2)::text as data")).data;
    const f24 = await creaScadenza(socio(), { titolo: "F24 finto da versare", data: tra2, tipo: "fiscale", importo: 700 });
    const senza = await creaScadenza(socio(), { titolo: "Pagamento finto senza importo", data: tra2, tipo: "pagamento" });
    const { voci, scadute, somme } = await scadenzario(socio(), { settimane: 8, oggi });
    // Qui le scadute sono poche: l'agenda le ha tutte, e le somme del database tornano con le voci.
    expect(scadute).toBeLessThan(200);
    const PAGARE = ["pagamento", "fiscale"];
    const somma = (tipi: readonly string[]) =>
      voci.reduce((totale, v) => (tipi.includes(v.tipo) && v.importo !== null ? totale + Math.round(v.importo * 100) : totale), 0) / 100;
    expect(somme.daPagare.importo).toBeCloseTo(somma(PAGARE), 2);
    expect(somme.daIncassare.importo).toBeCloseTo(somma(["incasso"]), 2);
    expect(somme.daPagare.conImporto).toBe(voci.filter((v) => PAGARE.includes(v.tipo) && v.importo !== null).length);
    expect(somme.daPagare.senzaImporto).toBe(voci.filter((v) => PAGARE.includes(v.tipo) && v.importo === null).length);
    expect(somme.daPagare.senzaImporto).toBeGreaterThanOrEqual(1);
    // L'F24 è nella somma da pagare: il fisco è un pagamento.
    expect(voci.some((v) => v.fonte_id === f24.id && v.tipo === "fiscale" && v.importo === 700)).toBe(true);
    // Il gruppo «aste» non ha soldi da sommare.
    const aste = await scadenzario(socio(), { settimane: 8, oggi, gruppo: "aste" });
    expect(aste.somme.daPagare).toEqual({ importo: 0, conImporto: 0, senzaImporto: 0 });
    await eliminaScadenza(socio(), f24.id);
    await eliminaScadenza(socio(), senza.id);
  });

  it("una scadenza scritta a mano si modifica e si cancella; il collaboratore non le scrive", async () => {
    const { id } = await creaScadenza(socio(), { titolo: "Appuntamento finto", data: "2027-01-15", tipo: "appuntamento" });
    await salvaScadenza(socio(), id, { titolo: "Appuntamento finto spostato", data: "2027-01-20", tipo: "appuntamento", cantiereId: CANTIERI.a, note: "Nota finta" });
    expect(await schedaScadenza(socio(), id)).toMatchObject({ titolo: "Appuntamento finto spostato", data: "2027-01-20", cantiere_id: CANTIERI.a, note: "Nota finta" });
    expect(await schedaScadenza(utenteDiProva("tecnico"), id)).toBeNull();
    await expect(creaScadenza(utenteDiProva("tecnico"), { titolo: "Tentativo", data: "2027-01-01", tipo: "altro" })).rejects.toThrow();
    await expect(eliminaScadenza(utenteDiProva("tecnico"), id)).rejects.toMatchObject({ codice: "non_trovato" });
    expect((await eliminaScadenza(socio(), id)).titolo).toBe("Appuntamento finto spostato");
    expect(await schedaScadenza(socio(), id)).toBeNull();
  });
});

describe("invio allo SDI: scarto, un invio alla volta, ricevute che non arrivano", () => {
  /** Una fattura nuova emessa oggi (la data più recente della serie), pronta da inviare. */
  async function emessaOggi(extra: Partial<DatiFattura> = {}): Promise<string> {
    const id = await crea({ data: OGGI, scadenza: undefined, ...extra });
    await emettiFattura(socio(), id, { oggi: OGGI, orologio });
    return id;
  }

  async function segno(id: string): Promise<{ stato: string; segno: string | null }> {
    return riga<{ stato: string; segno: string | null }>("select stato, sdi_invio_dal::text as segno from public.fatture where id = $1", [id]);
  }

  it("scartata: progressivo nuovo subito, anche nel file da scaricare; società e data ferme; rimandata con lo stesso numero", async () => {
    const sdi = creaSdiFinto({ orologio });
    const id = await emessaOggi();
    const emessa = await schedaFattura(socio(), id);
    // Il nome del file è già arrivato allo SDI (per esempio caricato a mano sul portale): lo scarta.
    const giaMandato = await fileFatturaPA(socio(), id, { orologio });
    if (!giaMandato.ok) throw new Error(giaMandato.errori.join(" "));
    await sdi.invia({ xml: giaMandato.xml, nomeFile: giaMandato.nomeFile });
    const scarto = await inviaFatturaSdi(socio(), id, { sdi, orologio });
    expect(scarto).toMatchObject({ stato: "scartata", sdiStato: "scartata", ricevuteLette: true });
    expect(scarto.messaggio).toContain("Nome file duplicato");
    const scartata = await schedaFattura(socio(), id);
    expect(scartata).toMatchObject({ stato: "scartata", numero: emessa?.numero, data: OGGI, societa: "renovation" });
    expect(scartata?.sdi_progressivo).toMatch(/^[0-9A-F]{5}$/);
    expect(scartata?.sdi_progressivo).not.toBe(emessa?.sdi_progressivo);
    expect(scartata?.sdi_messaggio).toContain("Notifica di scarto");
    // Il file che si scarica per correggerla ha già il nome nuovo, mai usato.
    const scaricato = await fileFatturaPA(socio(), id, { orologio });
    expect(scaricato.ok && scaricato.nomeFile).toBe(`IT22222228904_${scartata?.sdi_progressivo ?? ""}.xml`);
    // Società e data non cambiano: il numero è della serie di Renovation, e lo SDI vuole la stessa data.
    const altraSocieta = await salvaFattura(socio(), id, fattura({ data: OGGI, scadenza: undefined, societa: "group" }));
    expect(altraSocieta.ok ? {} : altraSocieta.errori).toHaveProperty("societa");
    const altraData = await salvaFattura(socio(), id, fattura({ data: "2025-06-01", scadenza: undefined }));
    expect(altraData.ok ? {} : altraData.errori).toHaveProperty("data");
    expect(await schedaFattura(socio(), id)).toMatchObject({ societa: "renovation", data: OGGI });
    // Il resto sì: si corregge e si rimanda, con lo stesso numero e il progressivo nuovo.
    const corretta = await salvaFattura(socio(), id, fattura({ data: OGGI, scadenza: undefined, descrizione: "Lavori finti, causale corretta" }));
    expect(corretta).toMatchObject({ ok: true, numero: emessa?.numero });
    const rimandata = await inviaFatturaSdi(socio(), id, { sdi, orologio });
    expect(rimandata).toMatchObject({ stato: "inviata", sdiStato: "inviata", ricevuteLette: true });
    expect(rimandata.identificativo).not.toBe(scarto.identificativo);
    expect(await schedaFattura(socio(), id)).toMatchObject({
      stato: "inviata",
      numero: emessa?.numero,
      data: OGGI,
      societa: "renovation",
      descrizione: "Lavori finti, causale corretta",
      sdi_progressivo: scartata?.sdi_progressivo,
      sdi_identificativo: rimandata.identificativo,
      sdi_messaggio: null,
    });
  });

  it("se l'intermediario non dà subito le ricevute, l'invio resta salvato: niente secondo invio, le ricevute si chiedono dopo", async () => {
    let adesso = new Date("2026-12-11T10:00:00Z");
    const base = creaSdiFinto({ orologio: () => adesso, attesaConsegnaMs: 60_000 });
    let rotto = true;
    const sdi: InvioSdi = {
      nome: base.nome,
      simulato: true,
      invia: (file) => base.invia(file),
      stato: (identificativo) => {
        if (rotto) {
          rotto = false;
          return Promise.reject(new ErroreSdi("Intermediario finto che non risponde."));
        }
        return base.stato(identificativo);
      },
    };
    const id = await emessaOggi();
    const esito = await inviaFatturaSdi(socio(), id, { sdi, orologio });
    expect(esito).toMatchObject({ stato: "inviata", sdiStato: "inviata", ricevuteLette: false, messaggio: null });
    expect(await schedaFattura(socio(), id)).toMatchObject({ stato: "inviata", sdi_stato: "inviata", sdi_identificativo: esito.identificativo });
    expect((await segno(id)).segno).toBeNull();
    // È partita: un secondo invio non parte (il cliente la riceverebbe due volte).
    await expect(inviaFatturaSdi(socio(), id, { sdi, orologio })).rejects.toMatchObject({ codice: "regola" });
    adesso = new Date(adesso.getTime() + 120_000);
    expect(await aggiornaEsitoSdi(socio(), id, { sdi })).toMatchObject({ stato: "consegnata", sdiStato: "consegnata", cambiato: true });
  });

  it("due invii insieme della stessa fattura: ne parte uno solo, e intanto non si annulla né torna in bozza", async () => {
    const base = creaSdiFinto({ orologio });
    let invii = 0;
    let apri: () => void = () => undefined;
    const cancello = new Promise<void>((risolvi) => {
      apri = () => risolvi();
    });
    let arrivato: () => void = () => undefined;
    const allaPorta = new Promise<void>((risolvi) => {
      arrivato = () => risolvi();
    });
    const sdi: InvioSdi = {
      nome: base.nome,
      simulato: true,
      invia: async (file) => {
        invii += 1;
        arrivato();
        await cancello;
        return base.invia(file);
      },
      stato: (identificativo) => base.stato(identificativo),
    };
    const id = await emessaOggi();
    const primo = inviaFatturaSdi(socio(), id, { sdi, orologio });
    await allaPorta;
    // Il primo è dall'intermediario: il secondo non parte, e la fattura non si tocca.
    await expect(inviaFatturaSdi(socio(), id, { sdi, orologio })).rejects.toThrow(/sta partendo/);
    await expect(annullaFattura(socio(), id)).rejects.toThrow(/sta partendo/);
    await expect(riportaInBozza(socio(), id)).rejects.toThrow(/sta partendo/);
    apri();
    expect(await primo).toMatchObject({ stato: "inviata", ricevuteLette: true });
    expect(invii).toBe(1);
    expect(await segno(id)).toEqual({ stato: "inviata", segno: null });
  });

  it("un invio che non parte lascia la fattura libera; un segno rimasto da un server caduto scade dopo dieci minuti", async () => {
    const spento: InvioSdi = {
      nome: "finto",
      simulato: true,
      invia: () => Promise.reject(new ErroreSdi("Intermediario finto spento.")),
      stato: () => Promise.reject(new ErroreSdi("Intermediario finto spento.")),
    };
    const id = await emessaOggi();
    await expect(inviaFatturaSdi(socio(), id, { sdi: spento, orologio })).rejects.toMatchObject({ codice: "non_disponibile" });
    expect(await segno(id)).toEqual({ stato: "emessa", segno: null });
    // Un segno di cinque minuti fa vale ancora; uno di undici minuti fa no.
    await pg.query("update public.fatture set sdi_invio_dal = now() - interval '5 minutes' where id = $1", [id]);
    await expect(inviaFatturaSdi(socio(), id, { sdi: creaSdiFinto({ orologio }), orologio })).rejects.toThrow(/sta partendo/);
    await pg.query("update public.fatture set sdi_invio_dal = now() - interval '11 minutes' where id = $1", [id]);
    expect((await inviaFatturaSdi(socio(), id, { sdi: creaSdiFinto({ orologio }), orologio })).stato).toBe("inviata");
  });

  it("un cliente privato: invia solo l'amministratore, e il file con il codice fiscale non va tra i documenti", async () => {
    const privato = "60000000-0000-4000-8000-000000000002";
    await pg.query(
      `insert into public.contatti (id, tipo, nome, categorie, indirizzo, cap, comune, provincia, nazione)
       values ($1, 'persona', 'Mario Finto Esempio', '{cliente}', 'Via della Prova 3', '09100', 'Cagliari', 'CA', 'IT')`,
      [privato],
    );
    // Solo la presenza conta (il codice vero lo dà il lettore finto qui sotto).
    await pg.query("insert into public.contatti_riservati (contatto_id, codice_fiscale_cifrato) values ($1, 'v1:prova:prova:prova')", [privato]);
    const id = await emessaOggi({ controparteId: privato });
    const sdi = creaSdiFinto({ orologio });
    // Il socio non legge il codice fiscale: l'invio non parte e la fattura resta libera.
    await expect(inviaFatturaSdi(socio(), id, { sdi, orologio })).rejects.toMatchObject({ codice: "permesso" });
    expect(await segno(id)).toEqual({ stato: "emessa", segno: null });
    const esito = await inviaFatturaSdi(utenteDiProva("admin"), id, { sdi, orologio, codiceFiscale: async () => SEGNAPOSTO_CODICE_FISCALE });
    expect(esito).toMatchObject({ stato: "inviata", archiviato: false });
    expect(esito.avvisoArchivio).toContain("codice fiscale");
    expect((await schedaFattura(socio(), id))?.xml_documento_id).toBeNull();
  });
});
