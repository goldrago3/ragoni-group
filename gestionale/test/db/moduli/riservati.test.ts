// Rotazione delle chiavi di cifratura con i permessi veri del database (Impostazioni › Chiavi di
// cifratura): quante righe dei dati riservati usano ciascuna chiave, la ricifratura tutta in una
// transazione, l'evento nel registro e i rifiuti (non amministratore, chiave attiva cambiata nel
// frattempo, chiave vecchia già tolta). Chiavi e dati sono di prova: byte ripetuti e testi finti.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { PGlite } from "@electric-sql/pglite";
import { contestoContatto, creaCifratore, ErroreCifratura } from "@/server/cifratura";
import { ErroreDati } from "@/server/db";
import { ricifraTutto, statoChiavi } from "@/server/riservati";
import { CONTATTI, UTENTI } from "../aiuto";
import { chiudiModuli, preparaModuli, utenteDiProva } from "./aiuto-moduli";

let pg: PGlite;

beforeAll(async () => ({ pg } = await preparaModuli()));
afterAll(chiudiModuli);

const admin = () => utenteDiProva("admin");
const vecchia = creaCifratore(new Map([[1, Buffer.alloc(32, 1)]]));
const ruotato = creaCifratore(new Map([[1, Buffer.alloc(32, 1)], [2, Buffer.alloc(32, 2)]]));
const soloNuova = creaCifratore(new Map([[2, Buffer.alloc(32, 2)]]));

/** Le due persone di prova con dati riservati (aiuto.ts); la prima viene prima nell'ordine. */
const PRIMA = CONTATTI.investitore;
const SECONDA = CONTATTI.investitore2;
const DATI: Record<string, { cf: string; iban: string }> = {
  [PRIMA]: { cf: "CF-FINTO-UNO", iban: "IBAN-FINTO-UNO" },
  [SECONDA]: { cf: "CF-FINTO-DUE", iban: "IBAN-FINTO-DUE" },
};

interface Riga {
  codice_fiscale_cifrato: string | null;
  iban_cifrato: string | null;
  chiave_versione: number;
}

/** Riscrive la riga di una persona (dal proprietario del database): cifrata con la chiave 1, o rotta. */
async function prepara(contatto: string, come: "chiave 1" | "rotta"): Promise<void> {
  const d = DATI[contatto]!;
  const cf = come === "rotta" ? "v1:finto:finto:finto" : vecchia.cifra(d.cf, contestoContatto("codice_fiscale", contatto));
  const iban = come === "rotta" ? "v1:finto:finto:finto" : vecchia.cifra(d.iban, contestoContatto("iban", contatto));
  await pg.query(
    "update public.contatti_riservati set codice_fiscale_cifrato = $2, iban_cifrato = $3, documento_cifrato = null, chiave_versione = 1 where contatto_id = $1",
    [contatto, cf, iban],
  );
}

async function riga(contatto: string): Promise<Riga> {
  const { rows } = await pg.query<Riga>(
    "select codice_fiscale_cifrato, iban_cifrato, chiave_versione from public.contatti_riservati where contatto_id = $1",
    [contatto],
  );
  return rows[0]!;
}

async function totaleRighe(): Promise<number> {
  const { rows } = await pg.query<{ quante: number }>("select count(*)::integer as quante from public.contatti_riservati");
  return rows[0]!.quante;
}

async function eventi(): Promise<{ dopo: unknown; utente_id: string | null; canale: string }[]> {
  const { rows } = await pg.query<{ dopo: unknown; utente_id: string | null; canale: string }>(
    "select dopo, utente_id, canale from public.registro where evento = 'chiavi_ricifrate' order by id",
  );
  return rows;
}

describe("Chiavi di cifratura", () => {
  it("conta le righe per versione e dice quale è attiva e quali chiavi mancano", async () => {
    await prepara(PRIMA, "chiave 1");
    await prepara(SECONDA, "chiave 1");
    const totale = await totaleRighe();
    expect(totale).toBeGreaterThanOrEqual(2);

    expect(await statoChiavi(admin(), { cifratore: vecchia })).toEqual({
      attiva: 1,
      versioni: [{ versione: 1, righe: totale, configurata: true }],
      daRicifrare: 0,
    });
    // Aggiunta la chiave 2: è l'attiva, e tutte le righe sono da ricifrare.
    expect(await statoChiavi(admin(), { cifratore: ruotato })).toEqual({
      attiva: 2,
      versioni: [
        { versione: 2, righe: 0, configurata: true },
        { versione: 1, righe: totale, configurata: true },
      ],
      daRicifrare: totale,
    });
    // Tolta la chiave 1 troppo presto: la pagina vede righe che il server non sa più leggere.
    expect((await statoChiavi(admin(), { cifratore: soloNuova })).versioni).toEqual([
      { versione: 2, righe: 0, configurata: true },
      { versione: 1, righe: totale, configurata: false },
    ]);
  });

  it("ricifra tutto con la chiave attiva, lascia l'evento con il numero di righe, e la seconda volta non c'è niente da fare", async () => {
    await prepara(PRIMA, "chiave 1");
    await prepara(SECONDA, "chiave 1");
    const totale = await totaleRighe();
    const eventiPrima = (await eventi()).length;

    expect(await ricifraTutto(admin(), { versioneAttesa: 2, cifratore: ruotato })).toEqual({ righe: totale, versione: 2 });

    for (const contatto of [PRIMA, SECONDA]) {
      const r = await riga(contatto);
      expect(r.chiave_versione).toBe(2);
      expect(r.codice_fiscale_cifrato).toMatch(/^v2:/);
      // Si legge con la sola chiave nuova: la vecchia si può togliere.
      expect(soloNuova.decifra(r.codice_fiscale_cifrato!, contestoContatto("codice_fiscale", contatto))).toBe(DATI[contatto]!.cf);
      expect(soloNuova.decifra(r.iban_cifrato!, contestoContatto("iban", contatto))).toBe(DATI[contatto]!.iban);
    }
    const scritti = (await eventi()).slice(eventiPrima);
    expect(scritti).toEqual([{ dopo: { righe: totale, versione: 2 }, utente_id: UTENTI.admin, canale: "web" }]);
    expect(await statoChiavi(admin(), { cifratore: ruotato })).toMatchObject({
      daRicifrare: 0,
      versioni: [
        { versione: 2, righe: totale, configurata: true },
        { versione: 1, righe: 0, configurata: true },
      ],
    });

    expect(await ricifraTutto(admin(), { versioneAttesa: 2, cifratore: ruotato })).toEqual({ righe: 0, versione: 2 });
    expect((await eventi()).length).toBe(eventiPrima + 2);
  });

  it("se una riga non si apre non cambia niente, nemmeno le righe già riscritte", async () => {
    await prepara(PRIMA, "chiave 1");
    await prepara(SECONDA, "rotta");
    const primaPrima = await riga(PRIMA);
    const eventiPrima = (await eventi()).length;

    await expect(ricifraTutto(admin(), { versioneAttesa: 2, cifratore: ruotato })).rejects.toThrow(ErroreCifratura);
    expect(await riga(PRIMA)).toEqual(primaPrima);
    expect((await riga(SECONDA)).chiave_versione).toBe(1);
    expect((await eventi()).length).toBe(eventiPrima);
  });

  it("senza la chiave vecchia sul server si ferma e lo dice", async () => {
    await prepara(PRIMA, "chiave 1");
    await prepara(SECONDA, "chiave 1");
    const primaPrima = await riga(PRIMA);

    await expect(ricifraTutto(admin(), { cifratore: soloNuova })).rejects.toThrow(/Manca la chiave di cifratura versione 1/);
    expect(await riga(PRIMA)).toEqual(primaPrima);
  });

  it("se la chiave attiva è cambiata dopo la conferma non ricifra con un'altra", async () => {
    await prepara(PRIMA, "chiave 1");
    const eventiPrima = (await eventi()).length;

    const errore = await ricifraTutto(admin(), { versioneAttesa: 1, cifratore: ruotato }).catch((e: unknown) => e);
    expect(errore).toBeInstanceOf(ErroreDati);
    expect(errore).toMatchObject({ codice: "regola", message: expect.stringContaining("ora è la versione 2") });
    expect((await riga(PRIMA)).chiave_versione).toBe(1);
    expect((await eventi()).length).toBe(eventiPrima);
  });

  it("solo l'amministratore con la seconda verifica vede le chiavi e ricifra", async () => {
    await prepara(PRIMA, "chiave 1");
    for (const utente of [utenteDiProva("socio"), utenteDiProva("admin", { aal: "aal1" }), utenteDiProva("investitore")]) {
      await expect(statoChiavi(utente, { cifratore: ruotato })).rejects.toMatchObject({ codice: "permesso" });
      await expect(ricifraTutto(utente, { cifratore: ruotato })).rejects.toMatchObject({ codice: "permesso" });
    }
    expect((await riga(PRIMA)).chiave_versione).toBe(1);
  });
});
