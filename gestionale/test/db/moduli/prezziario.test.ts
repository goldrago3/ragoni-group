// Prove del prezziario dei cantieri (src/server/moduli/prezziario.ts) sul database di prova: un
// prezzo nuovo è sempre una riga nuova (non si sovrascrive mai, nemmeno potendo), lo storico e
// l'andamento per lavorazione e impresa, il Prezzario regionale come riferimento, i filtri, i
// prezzi presi dalle voci di un preventivo (senza doppioni), e che lo leggono e lo scrivono solo
// amministratore e soci con la seconda verifica. Ogni prova usa lavorazioni sue.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { PGlite } from "@electric-sql/pglite";
import { FONTI_PREZZO } from "@/app/(interno)/cantieri/_lib/nomi";
import { raggruppaPrezzi } from "@/app/(interno)/cantieri/_lib/prezzi";
import { creaCantiere, salvaPreventivo, salvaVoceComputo, salvaVociPreventivo } from "@/server/moduli/cantieri";
import {
  elencoPrezziario,
  eliminaPrezzo,
  leggiPrezzo,
  opzioniPrezziario,
  prezziRecenti,
  registraPrezziDaPreventivo,
  registraPrezzo,
  storicoLavorazione,
  type DatiPrezzoDb,
} from "@/server/moduli/prezziario";
import { BENI, CONTATTI, come } from "../aiuto";
import { chiudiModuli, preparaModuli, utenteDiProva, valoriAmmessi } from "./aiuto-moduli";

let pg: PGlite;
let oggi = "";

const socio = () => utenteDiProva("socio");

function traGiorni(giorni: number): string {
  const data = new Date(`${oggi}T12:00:00Z`);
  data.setUTCDate(data.getUTCDate() + giorni);
  return data.toISOString().slice(0, 10);
}

function prezzo(d: Partial<DatiPrezzoDb> & { lavorazione: string }): DatiPrezzoDb {
  return { categoria: "Prove", unitaMisura: "mq", prezzoUnitario: 10, fonte: "preventivo", impresaId: CONTATTI.impresa, data: oggi, ...d };
}

beforeAll(async () => {
  ({ pg } = await preparaModuli());
  const { righe } = await come<{ oggi: string }>(pg, "admin", "select current_date::text as oggi");
  oggi = righe[0]?.oggi ?? "";
});
afterAll(async () => chiudiModuli());

describe("prezziario", () => {
  it("le fonti del codice sono quelle del database", async () => {
    expect(await valoriAmmessi(pg, "prezziario", "fonte")).toEqual([...FONTI_PREZZO].sort());
  });

  it("un prezzo nuovo è una riga nuova: il vecchio resta, e si vede l'andamento", async () => {
    const s = socio();
    const vecchio = await registraPrezzo(s, prezzo({ lavorazione: "Intonaco finto civile", prezzoUnitario: 20, data: traGiorni(-60) }));
    const nuovo = await registraPrezzo(s, prezzo({ lavorazione: "intonaco  finto civile", prezzoUnitario: 24, data: traGiorni(-5) }));
    // Stessa lavorazione (il testo si normalizza), due righe.
    expect(nuovo.chiave).toBe(vecchio.chiave);
    expect(nuovo.id).not.toBe(vecchio.id);
    expect((await leggiPrezzo(s, vecchio.id))?.prezzoUnitario).toBe(20);

    const storico = await storicoLavorazione(s, vecchio.chiave);
    expect(storico.map((p) => [p.prezzoUnitario, p.data])).toEqual([
      [20, traGiorni(-60)],
      [24, traGiorni(-5)],
    ]);
    const [gruppo] = raggruppaPrezzi(storico);
    expect(gruppo?.imprese).toHaveLength(1);
    expect(gruppo?.imprese[0]?.ultimo.prezzoUnitario).toBe(24);
    expect(gruppo?.imprese[0]?.variazione).toBeCloseTo(0.2);

    // Sovrascrivere non si può nemmeno chiedendolo al database: niente permesso di modifica.
    const modifica = await come(pg, "socio", "update public.prezziario set prezzo_unitario = 1 where id = $1", [vecchio.id]);
    expect(modifica.codice).toBe("42501");
    expect((await leggiPrezzo(s, vecchio.id))?.prezzoUnitario).toBe(20);
  });

  it("il Prezzario regionale è un riferimento senza impresa; le imprese si confrontano con lui", async () => {
    const s = socio();
    await expect(
      registraPrezzo(s, prezzo({ lavorazione: "Massetto di prova", fonte: "prezzario_regionale", codiceRegionale: "A.01.001" })),
    ).rejects.toMatchObject({ codice: "regola" });
    await expect(
      registraPrezzo(s, prezzo({ lavorazione: "Massetto di prova", fonte: "fattura", impresaId: undefined })),
    ).rejects.toMatchObject({ codice: "regola" });
    const riferimento = await registraPrezzo(
      s,
      prezzo({ lavorazione: "Massetto di prova", fonte: "prezzario_regionale", impresaId: undefined, codiceRegionale: "A.01.001", prezzoUnitario: 18 }),
    );
    await registraPrezzo(s, prezzo({ lavorazione: "Massetto di prova", impresaId: CONTATTI.impresa, prezzoUnitario: 20 }));
    await registraPrezzo(s, prezzo({ lavorazione: "Massetto di prova", impresaId: CONTATTI.impresa2, prezzoUnitario: 17 }));
    const [gruppo] = raggruppaPrezzi(await storicoLavorazione(s, riferimento.chiave));
    expect(gruppo?.riferimento?.ultimo.prezzoUnitario).toBe(18);
    expect(gruppo?.riferimento?.ultimo.codiceRegionale).toBe("A.01.001");
    expect(gruppo?.imprese.map((i) => i.impresaId)).toEqual([CONTATTI.impresa2, CONTATTI.impresa]);
    expect(gruppo?.minimo).toBe(17);
    // Si cerca anche per codice del Prezzario regionale.
    const { prezzi } = await elencoPrezziario(s, { testo: "A.01.001", pagina: 1, perPagina: 50 });
    expect(new Set(prezzi.map((p) => p.chiave))).toEqual(new Set([riferimento.chiave]));
    expect(prezzi).toHaveLength(3);
  });

  it("i filtri scelgono le lavorazioni; di ognuna arrivano tutti i prezzi, per confrontarli", async () => {
    const s = socio();
    const posa = await registraPrezzo(s, prezzo({ lavorazione: "Posa finta di parquet", categoria: "Pavimenti finti", impresaId: CONTATTI.impresa, prezzoUnitario: 35 }));
    await registraPrezzo(s, prezzo({ lavorazione: "Posa finta di parquet", categoria: "Pavimenti finti", impresaId: CONTATTI.impresa2, prezzoUnitario: 32 }));
    await registraPrezzo(s, prezzo({ lavorazione: "Battiscopa finto", categoria: "Pavimenti finti", impresaId: CONTATTI.impresa, unitaMisura: "ml", prezzoUnitario: 8 }));

    const perImpresa = await elencoPrezziario(s, { impresaId: CONTATTI.impresa2, categoria: "Pavimenti finti", pagina: 1, perPagina: 50 });
    // La posa ha un prezzo di impresa2: entra con anche il prezzo dell'altra impresa. Il battiscopa no.
    expect(perImpresa.lavorazioni).toBe(1);
    expect(perImpresa.prezzi.map((p) => p.prezzoUnitario).sort()).toEqual([32, 35]);

    const perCategoria = await elencoPrezziario(s, { categoria: "Pavimenti finti", pagina: 1, perPagina: 50 });
    expect(perCategoria.lavorazioni).toBe(2);
    // In ordine di lavorazione: prima il battiscopa, poi la posa.
    expect([...new Set(perCategoria.prezzi.map((p) => p.lavorazione))]).toEqual(["Battiscopa finto", "Posa finta di parquet"]);

    const perTesto = await elencoPrezziario(s, { testo: "parquet", pagina: 1, perPagina: 50 });
    expect(new Set(perTesto.prezzi.map((p) => p.chiave))).toEqual(new Set([posa.chiave]));
    const perNomeImpresa = await elencoPrezziario(s, { testo: "zzz nessuna lavorazione", pagina: 1, perPagina: 50 });
    expect(perNomeImpresa).toEqual({ prezzi: [], lavorazioni: 0 });

    const aPagine = await elencoPrezziario(s, { categoria: "Pavimenti finti", pagina: 2, perPagina: 1 });
    expect([...new Set(aPagine.prezzi.map((p) => p.lavorazione))]).toEqual(["Posa finta di parquet"]);

    const opzioni = await opzioniPrezziario(s);
    expect(opzioni.categorie).toContain("Pavimenti finti");
    expect(opzioni.imprese.map((i) => i.id)).toEqual(expect.arrayContaining([CONTATTI.impresa, CONTATTI.impresa2]));
    // Per il computo: l'ultimo prezzo di ogni lavorazione per impresa.
    const recenti = (await prezziRecenti(s)).filter((p) => p.chiave === posa.chiave);
    expect(recenti.map((p) => p.prezzoUnitario).sort()).toEqual([32, 35]);
  });

  it("i prezzi delle voci di un preventivo arrivato entrano una volta sola, con la data del preventivo", async () => {
    const s = socio();
    const cantiere = await creaCantiere(s, { beneId: BENI.clienteB, clienteId: CONTATTI.cliente2 }, { stato: "preparazione" });
    const voce = await salvaVoceComputo(s, cantiere, undefined, {
      categoria: "Cartongesso finto",
      descrizione: "Controparete finta in cartongesso",
      unitaMisura: "mq",
      quantita: 30,
      prezzoRiferimento: 40,
    });
    const preventivo = await salvaPreventivo(s, cantiere, undefined, {
      impresaId: CONTATTI.impresa2,
      stato: "richiesto",
      visibileCliente: false,
      data: traGiorni(-3),
    });
    await salvaVociPreventivo(
      s,
      cantiere,
      preventivo,
      [
        { computoVoceId: voce, descrizione: "Controparete", importo: 1350 },
        { descrizione: "Smaltimento finto", importo: 200 },
      ],
      [],
      true,
    );
    // Un preventivo solo richiesto non ha ancora prezzi da registrare.
    await expect(registraPrezziDaPreventivo(s, cantiere, preventivo)).rejects.toMatchObject({ codice: "regola" });
    await salvaPreventivo(s, cantiere, preventivo, { impresaId: CONTATTI.impresa2, stato: "ricevuto", visibileCliente: false, importo: 1550, data: traGiorni(-3) });

    // La controparete (prezzo dalla quantità del computo: 1350 / 30 = 45); lo smaltimento senza unità si salta.
    expect(await registraPrezziDaPreventivo(s, cantiere, preventivo)).toEqual({ registrati: 1, saltati: 1 });
    expect(await registraPrezziDaPreventivo(s, cantiere, preventivo)).toEqual({ registrati: 0, saltati: 2 });
    const { prezzi } = await elencoPrezziario(s, { testo: "controparete finta", pagina: 1, perPagina: 10 });
    expect(prezzi).toHaveLength(1);
    expect(prezzi[0]).toMatchObject({
      lavorazione: "Controparete finta in cartongesso",
      categoria: "Cartongesso finto",
      unitaMisura: "mq",
      prezzoUnitario: 45,
      impresaId: CONTATTI.impresa2,
      fonte: "preventivo",
      data: traGiorni(-3),
      preventivoId: preventivo,
      cantiereId: cantiere,
    });
  });

  it("solo amministratore e soci con la seconda verifica leggono e scrivono; togliere una riga sbagliata si può", async () => {
    const s = socio();
    const riga = await registraPrezzo(s, prezzo({ lavorazione: "Prezzo finto da togliere" }));
    for (const chi of ["tecnico", "direttore", "impresa", "cliente", "investitore"] as const) {
      const u = utenteDiProva(chi);
      expect((await elencoPrezziario(u, { pagina: 1, perPagina: 50 })).prezzi, chi).toEqual([]);
      expect(await leggiPrezzo(u, riga.id), chi).toBeNull();
      await expect(registraPrezzo(u, prezzo({ lavorazione: "Prezzo finto non mio" })), chi).rejects.toMatchObject({ codice: "permesso" });
      await expect(eliminaPrezzo(u, riga.id), chi).rejects.toMatchObject({ codice: "non_trovato" });
    }
    // Socio e amministratore senza la seconda verifica: niente, come gli esterni.
    for (const chi of ["socio", "admin"] as const) {
      const senzaVerifica = utenteDiProva(chi, { aal: "aal1" });
      expect((await elencoPrezziario(senzaVerifica, { pagina: 1, perPagina: 50 })).prezzi, chi).toEqual([]);
      expect(await leggiPrezzo(senzaVerifica, riga.id), chi).toBeNull();
      await expect(registraPrezzo(senzaVerifica, prezzo({ lavorazione: "Prezzo finto senza verifica" })), chi).rejects.toMatchObject({ codice: "permesso" });
      await expect(eliminaPrezzo(senzaVerifica, riga.id), chi).rejects.toMatchObject({ codice: "non_trovato" });
    }

    expect(await eliminaPrezzo(s, riga.id)).toEqual({ lavorazione: "Prezzo finto da togliere", chiave: riga.chiave });
    expect(await leggiPrezzo(s, riga.id)).toBeNull();
  });
});
