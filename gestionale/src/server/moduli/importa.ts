import "server-only";
// L'importazione dai fogli di oggi (Google Sheets, Excel, CSV) alle tabelle del gestionale.
//
// Il file non resta sul server: a ogni passo («Prova senza scrivere», poi «Importa») si rimanda
// e si rilegge, come per gli estratti conto. La prova fa esattamente quello che farebbe
// l'importazione, nella stessa transazione e con le stesse regole, e poi annulla tutto: i
// doppioni, i vincoli del database e i permessi sono quelli veri, e i codici (ML-…) non si
// consumano, perché il contatore sta in una tabella che torna indietro con la transazione.
//
// Ogni riga ha il suo savepoint: una riga che il database rifiuta si annulla da sola e le altre
// entrano. Gli annunci passano da inserisciAnnuncio (src/server/annunci.ts), la stessa funzione
// di «Nuovo annuncio» e dello strumento MCP: un immobile già presente (stesso link o stesso
// indirizzo) non si crea due volte, e reimportare lo stesso foglio non cambia niente.
import readXlsxFile from "read-excel-file/node";
import {
  leggiFoglio,
  PRESET_IMPORT,
  SCHEDE_RUBRICA,
  testoCella,
  type FoglioLetto,
  type Preset,
  type RigaContatto,
  normalizzaIntestazione,
  type RigaLotto,
  type RigaMovimentoFoglio,
  type RigaPrezzo,
  type RigaPronta,
} from "@/app/(interno)/importa/_lib/preset";
import { nomeSalvadanaio } from "@/app/(interno)/cassa/valori";
import { NOMI_CATEGORIE } from "@/app/(interno)/rubrica/valori";
import { cercaContattoEsistente, inserisciAnnuncio } from "@/server/annunci";
import { scriviNoteMie } from "@/server/beni-riservati";
import { comeUtente, type Utente } from "@/server/contesto";
import { ErroreDati, sql, type Transazione } from "@/server/db";
import { decodificaCsv, indovinaSeparatore, leggiCsv } from "./estratti";
import { creaLottoIn } from "./aste";
import { inserisciMovimento, leggiSalvadanai } from "./cassa";
import { messaggioDa } from "./azioni";

/** Il nome dell'autore delle note dell'importazione, nelle Note AI della scheda. */
export const AUTORE_IMPORTAZIONE = "Importazione dal foglio";

// ---------------------------------------------------------------------------------------------
// Il file

/** Un file xlsx è uno zip: comincia con «PK». */
function eXlsx(byte: Uint8Array): boolean {
  return byte.length > 4 && byte[0] === 0x50 && byte[1] === 0x4b && byte[2] === 0x03 && byte[3] === 0x04;
}

export interface FileLetto {
  righe: string[][];
  /** La scheda letta, per un file Excel. */
  scheda: string | null;
  formato: "excel" | "testo";
}

/**
 * Le celle di un file Excel (la scheda del preset, se c'è, se no la prima) o di un testo: un CSV
 * scaricato da Google Sheets o le righe incollate dal foglio, che arrivano separate da
 * tabulazioni. Il separatore si indovina come per gli estratti conto.
 */
export async function leggiFile(byte: Uint8Array, preset: Preset): Promise<FileLetto> {
  if (eXlsx(byte)) {
    let schede;
    try {
      schede = await readXlsxFile(Buffer.from(byte));
    } catch {
      throw new ErroreDati("regola", "Il file Excel non si legge: aprilo e salvalo di nuovo come .xlsx, oppure scaricalo come CSV.");
    }
    if (preset === "rubrica") {
      // La Rubrica contatti si legge tutta: le schede di persone di fila, ognuna preceduta dal
      // suo nome (dà la categoria); lo Storico e il Prezziario no.
      const nomi = new Map(schede.map((s) => [s.sheet.trim().toLowerCase(), s]));
      const lette = SCHEDE_RUBRICA.flatMap((nome) => {
        const s = nomi.get(nome.toLowerCase());
        return s ? [{ nome, righe: s.data.map((r) => r.map(testoCella)) }] : [];
      });
      if (lette.length > 0) {
        return { righe: lette.flatMap((s) => [[s.nome], ...s.righe, []]), scheda: lette.map((s) => s.nome).join(", "), formato: "excel" };
      }
    }
    const voluta = PRESET_IMPORT[preset].scheda.toLowerCase();
    const scelta = schede.find((s) => s.sheet.trim().toLowerCase() === voluta) ?? schede[0];
    if (!scelta) throw new ErroreDati("regola", "Il file Excel non ha schede.");
    return { righe: scelta.data.map((r) => r.map(testoCella)), scheda: scelta.sheet, formato: "excel" };
  }
  return { righe: leggiTesto(decodificaCsv(byte)), scheda: null, formato: "testo" };
}

/** Le righe di un testo incollato o di un CSV. */
export function leggiTesto(testo: string): string[][] {
  if (!testo.trim()) return [];
  // Le righe incollate da Google Sheets sono separate da tabulazioni: se ce n'è una, vale quella.
  const separatore = testo.includes("\t") ? "\t" : indovinaSeparatore(testo);
  return leggiCsv(testo, separatore).map((r) => r.campi);
}

// ---------------------------------------------------------------------------------------------
// L'importazione

export type EsitoRiga =
  | { numero: number; etichetta: string; esito: "creato"; codice: string; nome: string; avvisi: string[] }
  | { numero: number; etichetta: string; esito: "doppione"; codice: string; nome: string; beneId: string; per: "link" | "indirizzo" }
  /** Un lotto già nel censimento: il messaggio dice quale (stesso link, indirizzo o procedura). */
  | { numero: number; etichetta: string; esito: "doppione"; messaggio: string }
  | { numero: number; etichetta: string; esito: "scartato"; errore: string };

export interface EsitoImportazione {
  prova: boolean;
  preset: Preset;
  letto: Pick<FoglioLetto, "intestazione" | "vuote" | "oltre">;
  righe: EsitoRiga[];
  conteggi: { creati: number; doppioni: number; scartati: number; conAvvisi: number };
}

/** Lanciata alla fine della prova per annullare la transazione; non esce mai da qui. */
class AnnullaProva extends Error {}

async function importaRiga(utente: Utente, tx: Transazione, r: RigaPronta): Promise<EsitoRiga> {
  const { agenzia, ...annuncio } = r.annuncio;
  const avvisi = [...r.avvisi];
  const esito = await inserisciAnnuncio(tx, {
    ...annuncio,
    ...(agenzia ? { nuovoContatto: { nome: agenzia, privato: /\b(privato|proprietari[oa])\b/i.test(agenzia) } } : {}),
  });
  if (!esito.creato) {
    const d = esito.doppione;
    return { numero: r.numero, etichetta: r.etichetta, esito: "doppione", codice: d.codice, nome: d.nome, beneId: d.beneId, per: d.per };
  }
  // Le Note mie le scrive solo l'amministratore (lo controlla anche il database): per gli altri
  // restano fuori, e lo si dice.
  if (r.noteMie) {
    if (utente.eAdmin) await scriviNoteMie(tx, esito.beneId, r.noteMie);
    else avvisi.push("Note mie non importate: le scrive solo l'amministratore.");
  }
  await tx.esegui(sql`insert into public.note_ai (bene_id, testo, autore) values (${esito.beneId}, ${r.nota}, ${AUTORE_IMPORTAZIONE})`);
  if (r.archivio) {
    // Il trigger segna lo stato di prima (fin dove eravamo arrivati) e la data di oggi; poi la data
    // vera del foglio, se c'è, a mezzogiorno di Roma.
    await tx.esegui(sql`update public.annunci set stato = 'archiviato', motivo = ${r.archivio.motivo} where bene_id = ${esito.beneId}`);
    if (r.archivio.data) {
      await tx.esegui(sql`
        update public.annunci set archiviato_il = (${r.archivio.data}::date + time '12:00') at time zone 'Europe/Rome'
        where bene_id = ${esito.beneId}
      `);
    }
  }
  return { numero: r.numero, etichetta: r.etichetta, esito: "creato", codice: esito.codice, nome: esito.nome, avvisi };
}

/** Un lotto d'asta, con la stessa funzione di «Nuovo lotto» (doppioni per link, indirizzo e procedura). */
async function importaLotto(utente: Utente, tx: Transazione, r: RigaLotto): Promise<EsitoRiga> {
  const avvisi = [...r.avvisi];
  let salvato;
  try {
    salvato = await creaLottoIn(tx, r.lotto, { maxVeloce: false, ...(r.noteMie && utente.eAdmin ? { noteMie: r.noteMie } : {}) });
  } catch (errore) {
    if (errore instanceof ErroreDati && errore.codice === "doppione") {
      return { numero: r.numero, etichetta: r.etichetta, esito: "doppione", messaggio: errore.message };
    }
    throw errore;
  }
  if (r.noteMie && !utente.eAdmin) avvisi.push("Note mie non importate: le scrive solo l'amministratore.");
  const c = r.chiusura;
  if (c) {
    await tx.esegui(sql`
      update public.lotti set censimento = ${c.censimento}, stato = ${c.stato}, motivo_scarto = ${c.motivoScarto ?? null},
        prossima_mossa = null, quando = null
      where id = ${salvato.id}
    `);
    const e = c.esito;
    if (e) {
      await tx.esegui(sql`
        insert into public.esiti_asta (lotto_id, esperimento, data_asta, prezzo_base, offerta_minima, nostro_max,
          cosa_abbiamo_fatto, esito, prezzo_aggiudicazione, mq)
        values (${salvato.id}, ${e.esperimento}, ${e.dataAsta}::date, ${e.prezzoBase ?? null}, ${e.offertaMinima ?? null},
          ${e.nostroMax ?? null}, ${e.cosaAbbiamoFatto}, ${e.esito}, ${e.prezzoAggiudicazione ?? null}, ${e.mq ?? null})
      `);
    }
  }
  const bene = await tx.una<{ id: string }>(sql`select bene_id as id from public.lotti where id = ${salvato.id}`);
  if (bene) await tx.esegui(sql`insert into public.note_ai (bene_id, testo, autore) values (${bene.id}, ${r.nota}, ${AUTORE_IMPORTAZIONE})`);
  return { numero: r.numero, etichetta: r.etichetta, esito: "creato", codice: salvato.codice, nome: salvato.nome, avvisi };
}

/**
 * Una persona della Rubrica contatti. Chi c'è già (stessa email, stesso telefono o stesso nome,
 * con la regola di cercaContattoEsistente) non si crea due volte: prende la categoria nuova e i
 * recapiti che gli mancavano, e l'esito lo dice. Le note non si toccano.
 */
async function importaContatto(tx: Transazione, r: RigaContatto): Promise<EsitoRiga> {
  const c = r.contatto;
  const trovato = await cercaContattoEsistente(tx, { nome: c.nome, telefono: c.telefono ?? null, email: c.email ?? null });
  if (trovato) {
    const prima = await tx.una<{ categorie: string[] }>(sql`select categorie from public.contatti where id = ${trovato.id}`);
    const nuove = r.categorie.filter((k) => !prima?.categorie.includes(k));
    const telefono = !trovato.telefono?.trim() && c.telefono ? c.telefono : null;
    const email = !trovato.email && c.email ? c.email : null;
    if (nuove.length > 0 || telefono || email) {
      await tx.esegui(sql`
        update public.contatti set
          categorie = categorie || ${nuove}::text[],
          telefono = coalesce(${telefono}::text, telefono),
          email = coalesce(${email}::text, email)
        where id = ${trovato.id}
      `);
    }
    const aggiunto = [
      ...nuove.map((k) => `la categoria ${NOMI_CATEGORIE[k].toLowerCase()}`),
      ...(telefono ? ["il telefono"] : []),
      ...(email ? ["l'email"] : []),
    ];
    const per = trovato.trovatoPer === "nome" ? "stesso nome" : trovato.trovatoPer === "email" ? "stessa email" : "stesso telefono";
    return {
      numero: r.numero,
      etichetta: r.etichetta,
      esito: "doppione",
      messaggio: `C'è già in rubrica come ${trovato.nome} (${per})${aggiunto.length > 0 ? `: si aggiunge ${aggiunto.join(", ")}` : ""}.`,
    };
  }
  const nuovo = await tx.una<{ id: string; nome: string }>(sql`
    insert into public.contatti (tipo, nome, categorie, telefono, email, azienda, ruolo_aziendale, indirizzo, comune, note)
    values (${c.tipo}, ${c.nome}, ${r.categorie}::text[], ${c.telefono ?? null}, ${c.email ?? null}, ${c.azienda ?? null},
      ${c.ruoloAziendale ?? null}, ${c.indirizzo ?? null}, ${c.comune ?? null}, ${c.note ?? null})
    returning id, nome
  `);
  if (!nuovo) throw new ErroreDati("sconosciuto");
  const categoria = r.categorie[0];
  return { numero: r.numero, etichetta: r.etichetta, esito: "creato", codice: categoria ? NOMI_CATEGORIE[categoria] : "Contatto", nome: nuovo.nome, avvisi: r.avvisi };
}

type SalvadanaiPerNome = Map<string, { id: string; nome: string }>;

/** I salvadanai per nome, come si scrivono nel foglio: il nome, o quello che si vede in Cassa. */
async function salvadanaiPerNome(tx: Transazione): Promise<SalvadanaiPerNome> {
  const mappa: SalvadanaiPerNome = new Map();
  for (const s of await leggiSalvadanai(tx)) {
    const visibile = nomeSalvadanaio(s);
    for (const nome of [s.nome, visibile, s.operazione_nome, s.contatto_nome]) {
      const chiave = normalizzaIntestazione(nome ?? "");
      if (chiave && !mappa.has(chiave)) mappa.set(chiave, { id: s.id, nome: visibile });
    }
  }
  return mappa;
}

/**
 * Un movimento della scheda MOVIMENTI, con le regole di «Nuovo movimento» (inserisciMovimento).
 * Il salvadanaio si cerca per nome e deve esserci già in Cassa; lo stesso movimento (data,
 * salvadanaio, tipo, importo e descrizione) non entra due volte.
 */
async function importaMovimento(tx: Transazione, r: RigaMovimentoFoglio, salvadanai: SalvadanaiPerNome): Promise<EsitoRiga> {
  const partenza = salvadanai.get(normalizzaIntestazione(r.salvadanaio));
  if (!partenza) throw new ErroreDati("regola", `Il salvadanaio «${r.salvadanaio}» non c'è in Cassa: crealo con lo stesso nome, poi rifai la prova.`);
  const arrivo = r.verso ? salvadanai.get(normalizzaIntestazione(r.verso)) : undefined;
  if (r.verso && !arrivo) throw new ErroreDati("regola", `Il salvadanaio «${r.verso}» non c'è in Cassa: crealo con lo stesso nome, poi rifai la prova.`);
  const gia = await tx.una<{ id: string }>(sql`
    select id from public.movimenti
    where data = ${r.data}::date and salvadanaio_id = ${partenza.id}::uuid and tipo = ${r.tipo}
      and importo = ${r.importo} and descrizione = ${r.descrizione}
    limit 1
  `);
  if (gia) return { numero: r.numero, etichetta: r.etichetta, esito: "doppione", messaggio: `C'è già in ${partenza.nome}, con la stessa data, tipo e importo.` };
  const esito = await inserisciMovimento(tx, {
    data: r.data,
    tipo: r.tipo,
    salvadanaio: partenza.id,
    verso: arrivo?.id,
    voce: r.voce,
    descrizione: r.descrizione,
    importo: r.importo,
    fuoriBanca: false,
    previsto: false,
    note: r.note,
  });
  if (!esito.ok) throw new ErroreDati("regola", [...new Set(Object.values(esito.errori))].join(" "));
  return { numero: r.numero, etichetta: r.etichetta, esito: "creato", codice: partenza.nome, nome: r.descrizione, avvisi: r.avvisi };
}

/**
 * Un prezzo della scheda Prezziario. L'impresa si cerca in rubrica per nome o per azienda (prima
 * tra imprese e impiantisti); lo stesso prezzo non entra due volte.
 */
async function importaPrezzo(tx: Transazione, r: RigaPrezzo): Promise<EsitoRiga> {
  const impresa = await tx.una<{ id: string; nome: string }>(sql`
    select id, nome from public.contatti
    where anonimizzato_il is null
      and (public.normalizza(nome) = public.normalizza(${r.impresa}) or public.normalizza(coalesce(azienda, '')) = public.normalizza(${r.impresa}))
    order by (categorie && array['impresa', 'impiantista']::text[]) desc, archiviato, creato_il, id
    limit 1
  `);
  if (!impresa) throw new ErroreDati("regola", `L'impresa «${r.impresa}» non c'è in rubrica: importa prima la Rubrica contatti (o aggiungila), poi rifai la prova.`);
  const gia = await tx.una<{ id: string }>(sql`
    select id from public.prezziario
    where public.normalizza(lavorazione) = public.normalizza(${r.lavorazione}) and lower(unita_misura) = lower(${r.unitaMisura})
      and prezzo_unitario = ${r.prezzoUnitario} and impresa_id = ${impresa.id}::uuid and data = ${r.data}::date
    limit 1
  `);
  if (gia) return { numero: r.numero, etichetta: r.etichetta, esito: "doppione", messaggio: `C'è già: ${impresa.nome}, stesso prezzo e stessa data.` };
  await tx.esegui(sql`
    insert into public.prezziario (lavorazione, categoria, unita_misura, prezzo_unitario, impresa_id, fonte, data, note)
    values (${r.lavorazione}, ${r.categoria}, ${r.unitaMisura}, ${r.prezzoUnitario}, ${impresa.id}::uuid, 'preventivo', ${r.data}::date, ${r.note ?? null})
  `);
  return { numero: r.numero, etichetta: r.etichetta, esito: "creato", codice: impresa.nome, nome: r.lavorazione, avvisi: r.avvisi };
}

/**
 * Legge le righe con il preset e le scrive, una per una. Con `prova` tutto si annulla alla fine e
 * l'esito dice che cosa sarebbe successo.
 */
export async function importaFoglio(utente: Utente, preset: Preset, righe: readonly (readonly string[])[], prova: boolean): Promise<EsitoImportazione> {
  const foglio = leggiFoglio(righe, preset);
  if (foglio.intestazione.indice < 0) {
    throw new ErroreDati(
      "regola",
      `Non trovo la riga delle intestazioni: servono almeno tre colonne del foglio, tra cui ${preset === "rubrica" ? "Nome" : preset === "movimenti" ? "Salvadanaio e Importo" : preset === "prezziario" ? "Lavorazione e Prezzo" : "Immobile o Comune"}.`,
    );
  }
  const esiti: EsitoRiga[] = foglio.scartate.map((s) => ({ numero: s.numero, etichetta: s.etichetta, esito: "scartato", errore: s.errore }));
  const lavoro = async (tx: Transazione) => {
    const lavori: { r: { numero: number; etichetta: string }; fai: () => Promise<EsitoRiga> }[] = [
      ...foglio.pronte.map((r) => ({ r, fai: () => importaRiga(utente, tx, r) })),
      ...foglio.lotti.map((r) => ({ r, fai: () => importaLotto(utente, tx, r) })),
      ...foglio.contatti.map((r) => ({ r, fai: () => importaContatto(tx, r) })),
      ...foglio.prezzi.map((r) => ({ r, fai: () => importaPrezzo(tx, r) })),
    ];
    if (foglio.movimenti.length > 0) {
      const salvadanai = await salvadanaiPerNome(tx);
      lavori.push(...foglio.movimenti.map((r) => ({ r, fai: () => importaMovimento(tx, r, salvadanai) })));
    }
    for (const { r, fai } of lavori) {
      await tx.esegui(sql`savepoint riga_importata`);
      try {
        esiti.push(await fai());
        await tx.esegui(sql`release savepoint riga_importata`);
      } catch (errore) {
        await tx.esegui(sql`rollback to savepoint riga_importata`);
        esiti.push({ numero: r.numero, etichetta: r.etichetta, esito: "scartato", errore: messaggioDa(errore) });
      }
    }
    if (prova) throw new AnnullaProva();
  };
  try {
    await comeUtente(utente, lavoro);
  } catch (errore) {
    if (!(errore instanceof AnnullaProva)) throw errore;
  }
  esiti.sort((a, b) => a.numero - b.numero);
  return {
    prova,
    preset,
    letto: { intestazione: foglio.intestazione, vuote: foglio.vuote, oltre: foglio.oltre },
    righe: esiti,
    conteggi: {
      creati: esiti.filter((e) => e.esito === "creato").length,
      doppioni: esiti.filter((e) => e.esito === "doppione").length,
      scartati: esiti.filter((e) => e.esito === "scartato").length,
      conAvvisi: esiti.filter((e) => e.esito === "creato" && e.avvisi.length > 0).length,
    },
  };
}
