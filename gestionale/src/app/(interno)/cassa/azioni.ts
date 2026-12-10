"use server";
// Le azioni della cassa: movimenti (con il documento e l'abbinamento alla riga della banca da cui
// nascono), salvadanai, controlli di quadratura, estratti conto (lettura, anteprima, importazione)
// e abbinamenti. Ognuna ricomincia da capo: chi è (solo interni), che cosa ha scritto (schema Zod),
// e scrive con i suoi permessi: le policy del database valgono sempre. I conti li fa il motore.
import { revalidatePath } from "next/cache";
import { redirect, RedirectType } from "next/navigation";
import { z } from "zod";
import { formatoData, formatoEuro } from "@/lib/formato";
import { campo, type StatoAzione } from "@/lib/moduli";
import { richiediInterno } from "@/server/contesto";
import { caricaDocumento } from "@/server/documenti";
import { leggiModulo, messaggioDa } from "@/server/moduli/azioni";
import {
  collegaDocumento,
  creaMovimento,
  creaSalvadanaio,
  eliminaMovimento,
  eliminaQuadratura,
  eliminaSalvadanaio,
  registraQuadratura,
  salvaMovimento,
  salvaSalvadanaio,
  type DatiMovimento,
  type EsitoMovimento,
} from "@/server/moduli/cassa";
import {
  abbinaRiga,
  confermaProposte,
  creaMovimentoDaRiga,
  decodificaCsv,
  eliminaEstratto,
  ignoraRiga,
  importaEstratto,
  improntePresenti,
  interpretaEstratto,
  ripristinaRiga,
  togliAbbinamento,
  type EstrattoLetto,
} from "@/server/moduli/estratti";
import { scriviFlash } from "@/ui/server";
import {
  CARATTERI_SEPARATORI,
  chiaveLettura,
  improntaLettura,
  SEPARATORI,
  type AnalisiEstratto,
  type Mappatura,
  type StatoImporta,
} from "./tipi";
import { DIMENSIONE_MASSIMA_FILE, PAGAMENTI, ritornoCassa, TIPI_DOCUMENTO_MOVIMENTO, TIPI_MOVIMENTO, TIPI_SALVADANAIO, VOCI } from "./valori";

/** Dopo un cambio, le pagine della cassa vanno ridisegnate. */
function aggiornaPagine() {
  revalidatePath("/cassa", "layout");
}

/** Un indirizzo con i parametri dati (quelli vuoti si saltano). */
function indirizzo(percorso: string, parametri: Record<string, string | undefined>): string {
  const ricerca = new URLSearchParams();
  for (const [nome, valore] of Object.entries(parametri)) if (valore) ricerca.set(nome, valore);
  const testo = ricerca.toString();
  return testo ? `${percorso}?${testo}` : percorso;
}

/** Il file scelto nel modulo, o null se non c'è (il browser manda un file vuoto senza nome). */
function fileDa(dati: FormData, nome = "file"): File | null {
  const valore = dati.get(nome);
  return valore instanceof File && valore.size > 0 ? valore : null;
}

const MASSIMO_TESTO = "al massimo 4 MB";

// ---------------------------------------------------------------------------------------------
// Movimenti

const schemaMovimento = z.object({
  id: campo.id(),
  tipo: campo.scelta(TIPI_MOVIMENTO, { obbligatorio: "Scegli il tipo di movimento." }),
  data: campo.data({ obbligatorio: "Scrivi la data del movimento." }),
  // Il segno lo dà il tipo: un importo negativo arriva al motore, che spiega perché non va.
  importo: campo.importo({ obbligatorio: "Scrivi l'importo, per esempio 1.250,50.", minimo: -1_000_000_000 }),
  salvadanaio: campo.id({ obbligatorio: "Scegli il salvadanaio." }),
  verso: campo.id(),
  voce: campo.scelta(VOCI),
  pagamento: campo.scelta(PAGAMENTI),
  persona: campo.id(),
  descrizione: campo.testo({ obbligatorio: "Scrivi che cosa è: «Bonifico del socio», «Fattura del notaio».", massimo: 300 }),
  note: campo.testo({ massimo: 2000 }),
  tipoDocumento: campo.scelta(TIPI_DOCUMENTO_MOVIMENTO),
  riga: campo.id(),
  torna: campo.testo({ massimo: 300 }),
  dopo: campo.scelta(["nuovo"] as const),
});

/**
 * Registra o modifica un movimento. Il modulo mostra solo i campi del tipo scelto, ma qui si
 * controlla tutto da capo (motore e database). Il movimento che nasce da una riga della banca si
 * registra e si abbina alla riga insieme, o niente. Poi, se c'è, il documento va nell'archivio
 * (legato all'operazione o alla persona, visibile solo agli interni).
 */
export async function salvaMovimentoAzione(_prima: StatoAzione, dati: FormData): Promise<StatoAzione> {
  const utente = await richiediInterno();
  const letto = leggiModulo(dati, schemaMovimento);
  if (!letto.ok) return letto.stato;
  const d = letto.dati;
  const file = fileDa(dati);
  if (file && file.size > DIMENSIONE_MASSIMA_FILE) {
    return { messaggio: "Controlla i campi segnati.", errori: { file: `Il documento è troppo grande: ${MASSIMO_TESTO}.` }, valori: letto.valori };
  }
  const movimento: DatiMovimento = {
    data: d.data,
    tipo: d.tipo,
    salvadanaio: d.salvadanaio,
    verso: d.verso,
    voce: d.voce,
    persona: d.persona,
    descrizione: d.descrizione,
    importo: d.importo,
    fuoriBanca: d.pagamento === "tasca",
    previsto: d.pagamento === "previsto",
    note: d.note,
  };
  let esito: EsitoMovimento;
  let estratto: string | null = null;
  try {
    if (d.id) {
      esito = await salvaMovimento(utente, d.id, movimento);
    } else if (d.riga) {
      const creato = await creaMovimentoDaRiga(utente, d.riga, movimento);
      if (creato.ok) estratto = creato.estratto;
      esito = creato;
    } else {
      esito = await creaMovimento(utente, movimento);
    }
  } catch (errore) {
    return { messaggio: messaggioDa(errore), valori: letto.valori };
  }
  if (!esito.ok) {
    const nota = file ? " Il documento va scelto di nuovo." : "";
    return { messaggio: `Controlla i campi segnati.${nota}`, errori: esito.errori, valori: letto.valori };
  }

  const avvisi: string[] = esito.avviso ? [esito.avviso] : [];
  if (file) {
    if (!esito.legame) {
      avvisi.push("Il documento non è stato archiviato: si allega ai movimenti di un'operazione o di una persona.");
    } else {
      try {
        const documento = await caricaDocumento(utente, file, {
          titolo: esito.descrizione.slice(0, 200),
          tipo: d.tipoDocumento ?? "ricevuta",
          dataDocumento: d.data,
          ...esito.legame,
          // Le ricevute della cassa sono nostre: nessun esterno le vede nell'archivio.
          visibileCliente: false,
          visibileInvestitori: false,
          visibileCollaboratori: false,
        });
        await collegaDocumento(utente, esito.id, documento.id);
      } catch (errore) {
        avvisi.push(`Il documento non è stato archiviato: ${messaggioDa(errore)}`);
      }
    }
  }

  const torna = ritornoCassa(d.torna, estratto ? `/cassa/estratti/${estratto}` : "/cassa");
  aggiornaPagine();
  await scriviFlash({
    tipo: avvisi.length > 0 ? "attenzione" : "successo",
    testo: d.id ? "Movimento salvato." : estratto ? "Movimento registrato e abbinato alla riga della banca." : "Movimento registrato.",
    dettaglio: [esito.descrizione, ...avvisi].join(" · "),
  });
  if (d.dopo === "nuovo" && !d.id) {
    // «Salva e registra un altro»: stesso salvadanaio, tipo e data, per segnare in fila.
    redirect(indirizzo("/cassa/nuovo", { salvadanaio: esito.salvadanaio, tipo: d.tipo, data: d.data, torna: d.torna }));
  }
  redirect(torna);
}

const schemaElimina = z.object({
  id: campo.id({ obbligatorio: "Elemento mancante: riapri la pagina e riprova." }),
  torna: campo.testo({ massimo: 300 }),
});

/** Cancella un movimento (dopo il dialogo di conferma). Uno abbinato alla banca no. */
export async function eliminaMovimentoAzione(dati: FormData): Promise<void> {
  const utente = await richiediInterno();
  const letto = leggiModulo(dati, schemaElimina);
  if (!letto.ok) {
    await scriviFlash({ tipo: "errore", testo: letto.stato.messaggio ?? "Comando non valido." });
    redirect("/cassa", RedirectType.replace);
  }
  const { id, torna } = letto.dati;
  try {
    const esito = await eliminaMovimento(utente, id);
    await scriviFlash({ tipo: "successo", testo: "Movimento cancellato.", dettaglio: esito.descrizione });
  } catch (errore) {
    await scriviFlash({ tipo: "errore", testo: messaggioDa(errore) });
    redirect(`/cassa/${id}`, RedirectType.replace);
  }
  aggiornaPagine();
  redirect(ritornoCassa(torna, "/cassa"), RedirectType.replace);
}

// ---------------------------------------------------------------------------------------------
// Salvadanai

const schemaNuovoSalvadanaio = z.object({
  tipo: campo.scelta(TIPI_SALVADANAIO, { obbligatorio: "Scegli di chi è il salvadanaio." }),
  persona: campo.id(),
  operazione: campo.id(),
  nome: campo.testo({ massimo: 120 }),
  budget: campo.importo(),
  note: campo.testo({ massimo: 2000 }),
});

export async function creaSalvadanaioAzione(_prima: StatoAzione, dati: FormData): Promise<StatoAzione> {
  const utente = await richiediInterno();
  const letto = leggiModulo(dati, schemaNuovoSalvadanaio);
  if (!letto.ok) return letto.stato;
  const d = letto.dati;
  let esito;
  try {
    esito = await creaSalvadanaio(utente, {
      tipo: d.tipo,
      persona: d.tipo === "persona" ? d.persona : undefined,
      operazione: d.tipo === "operazione" ? d.operazione : undefined,
      nome: d.nome,
      budget: d.tipo === "operazione" ? d.budget : undefined,
      note: d.note,
    });
  } catch (errore) {
    return { messaggio: messaggioDa(errore), valori: letto.valori };
  }
  if (!esito.ok) return { messaggio: "Controlla i campi segnati.", errori: esito.errori, valori: letto.valori };
  aggiornaPagine();
  await scriviFlash({ tipo: "successo", testo: `Salvadanaio «${esito.nome}» creato.`, dettaglio: "Ora puoi registrare i suoi movimenti." });
  redirect(`/cassa/salvadanai/${esito.id}`);
}

const schemaSalvadanaio = z.object({
  id: campo.id({ obbligatorio: "Salvadanaio mancante: riapri la pagina e riprova." }),
  nome: campo.testo({ obbligatorio: "Scrivi il nome del salvadanaio.", massimo: 120 }),
  budget: campo.importo(),
  attivo: campo.casella(),
  note: campo.testo({ massimo: 2000 }),
});

export async function salvaSalvadanaioAzione(_prima: StatoAzione, dati: FormData): Promise<StatoAzione> {
  const utente = await richiediInterno();
  const letto = leggiModulo(dati, schemaSalvadanaio);
  if (!letto.ok) return letto.stato;
  const d = letto.dati;
  let esito;
  try {
    esito = await salvaSalvadanaio(utente, d.id, { nome: d.nome, budget: d.budget, attivo: d.attivo, note: d.note });
  } catch (errore) {
    return { messaggio: messaggioDa(errore), valori: letto.valori };
  }
  if (!esito.ok) return { messaggio: "Controlla i campi segnati.", errori: esito.errori, valori: letto.valori };
  aggiornaPagine();
  await scriviFlash({
    tipo: "successo",
    testo: `Salvadanaio «${esito.nome}» salvato.`,
    dettaglio: d.attivo ? undefined : "È chiuso: resta nello storico e non accetta movimenti nuovi.",
  });
  redirect(`/cassa/salvadanai/${esito.id}`);
}

export async function eliminaSalvadanaioAzione(dati: FormData): Promise<void> {
  const utente = await richiediInterno();
  const letto = leggiModulo(dati, schemaElimina);
  if (!letto.ok) {
    await scriviFlash({ tipo: "errore", testo: letto.stato.messaggio ?? "Comando non valido." });
    redirect("/cassa/salvadanai", RedirectType.replace);
  }
  try {
    const esito = await eliminaSalvadanaio(utente, letto.dati.id);
    await scriviFlash({ tipo: "successo", testo: `Salvadanaio «${esito.nome}» cancellato.` });
  } catch (errore) {
    await scriviFlash({ tipo: "errore", testo: messaggioDa(errore) });
    redirect(`/cassa/salvadanai/${letto.dati.id}/modifica`, RedirectType.replace);
  }
  aggiornaPagine();
  redirect("/cassa/salvadanai", RedirectType.replace);
}

// ---------------------------------------------------------------------------------------------
// Quadratura

const schemaQuadratura = z.object({
  data: campo.data({ obbligatorio: "Scrivi la data del saldo." }),
  // Un conto può andare sotto zero: il saldo della banca può essere negativo.
  saldoBanca: campo.importo({ obbligatorio: "Scrivi il saldo della banca, come nell'home banking.", minimo: -1_000_000_000 }),
  note: campo.testo({ massimo: 2000 }),
});

export async function registraQuadraturaAzione(_prima: StatoAzione, dati: FormData): Promise<StatoAzione> {
  const utente = await richiediInterno();
  const letto = leggiModulo(dati, schemaQuadratura);
  if (!letto.ok) return letto.stato;
  let esito;
  try {
    esito = await registraQuadratura(utente, letto.dati);
  } catch (errore) {
    return { messaggio: messaggioDa(errore), valori: letto.valori };
  }
  aggiornaPagine();
  const quadra = esito.differenza === 0;
  await scriviFlash({
    tipo: quadra && esito.avvisi.length === 0 ? "successo" : "attenzione",
    testo: quadra
      ? `La cassa quadra al ${formatoData(esito.data)}.`
      : `Differenza di ${formatoEuro(esito.differenza, { segno: true })} al ${formatoData(esito.data)}.`,
    dettaglio:
      [
        quadra ? null : "È il saldo della banca meno la somma dei salvadanai: di solito manca un movimento, o ce n'è uno di troppo. Guarda le righe della banca da abbinare.",
        ...esito.avvisi,
      ]
        .filter((testo): testo is string => Boolean(testo))
        .join(" ") || undefined,
  });
  redirect("/cassa/quadratura", RedirectType.replace);
}

export async function eliminaQuadraturaAzione(dati: FormData): Promise<void> {
  const utente = await richiediInterno();
  const letto = leggiModulo(dati, schemaElimina);
  if (!letto.ok) {
    await scriviFlash({ tipo: "errore", testo: letto.stato.messaggio ?? "Comando non valido." });
    redirect("/cassa/quadratura", RedirectType.replace);
  }
  try {
    const esito = await eliminaQuadratura(utente, letto.dati.id);
    await scriviFlash({ tipo: "successo", testo: `Controllo del ${formatoData(esito.data)} tolto dallo storico.` });
  } catch (errore) {
    await scriviFlash({ tipo: "errore", testo: messaggioDa(errore) });
  }
  aggiornaPagine();
  redirect("/cassa/quadratura", RedirectType.replace);
}

// ---------------------------------------------------------------------------------------------
// Estratti conto: lettura, anteprima e importazione

const colonna = () => campo.intero({ minimo: 0, massimo: 1000 });

const schemaImporta = z.object({
  passo: campo.scelta(["analizza", "importa"] as const),
  banca: campo.testo({ massimo: 80 }),
  separatore: campo.scelta(SEPARATORI),
  intestazione: campo.intero({ minimo: -1, massimo: 1_000_000 }),
  chiave: campo.testo({ massimo: 100 }),
  // L'impronta della lettura mostrata in anteprima: si importa solo quella.
  mostrata: campo.testo({ massimo: 200 }),
  saldoFinale: campo.importo({ minimo: -1_000_000_000 }),
  colData: colonna(),
  colValuta: colonna(),
  colDescrizione: colonna(),
  colDettagli: colonna(),
  colImporto: colonna(),
  colDare: colonna(),
  colAvere: colonna(),
  colSaldo: colonna(),
});

/** Non è un CSV: un PDF, un foglio Excel o un file binario. Meglio dirlo subito che leggere righe a caso. */
function nonETesto(byte: Uint8Array, testo: string): string | null {
  const inizio = String.fromCharCode(...byte.subarray(0, 4));
  if (inizio === "%PDF") return "È un PDF: dall'home banking scarica l'estratto in formato CSV.";
  if (inizio.startsWith("PK")) return "È un file Excel o compresso: salvalo come CSV (Excel: File, Salva con nome, CSV) e riprova.";
  const controlli = testo.slice(0, 4096).match(/[^\P{Cc}\t\n\r]/gu)?.length ?? 0;
  return controlli > 2 ? "Non sembra un file di testo: serve il CSV scaricato dall'home banking." : null;
}

function analisiDa(letto: EstrattoLetto, nomeFile: string, doppioni: ReadonlySet<string>): AnalisiEstratto {
  const nuove = letto.righe.filter((r) => !doppioni.has(r.impronta)).length;
  return {
    nomeFile,
    separatore: letto.separatore,
    intestazione: letto.intestazione,
    righeIniziali: letto.righeIniziali,
    colonne: letto.colonne,
    mappatura: letto.mappatura,
    anteprima: letto.righe.slice(0, 50).map((r) => ({
      numero: r.numero,
      data: r.data,
      valuta: r.valuta,
      descrizione: r.descrizione,
      importo: r.importo,
      saldo: r.saldo,
      doppione: doppioni.has(r.impronta),
    })),
    scartate: letto.scartate.slice(0, 20),
    conteggi: {
      lette: letto.righe.length,
      nuove,
      doppioni: letto.righe.length - nuove,
      scartate: letto.totaleScartate,
      entrate: letto.entrate,
      uscite: letto.uscite,
      dal: letto.dal,
      al: letto.al,
      saldoFinale: letto.saldoFinale,
    },
  };
}

/**
 * Legge il file dell'estratto e mostra che cosa ha capito (passo «analizza»: niente si salva),
 * oppure lo importa (passo «importa»). Il file si rimanda a ogni passo e si rilegge da capo: il
 * server non tiene niente tra un passo e l'altro. Se separatore e riga delle intestazioni sono
 * quelli della lettura mostrata, vale la mappatura scelta a mano; altrimenti si propone di nuovo.
 * Si importa solo una lettura uguale a quella vista in anteprima (la sua impronta, «mostrata»).
 */
export async function importaEstrattoAzione(_prima: StatoImporta, dati: FormData): Promise<StatoImporta> {
  const utente = await richiediInterno();
  const file = fileDa(dati);
  if (!file) return { messaggio: "Scegli il file dell'estratto conto.", errori: { file: "Scegli il file CSV scaricato dall'home banking." } };
  if (file.size > DIMENSIONE_MASSIMA_FILE) {
    return { messaggio: "Il file è troppo grande.", errori: { file: `Il file supera i 4 MB: esporta un periodo più corto (${MASSIMO_TESTO}).` } };
  }
  const letto = leggiModulo(dati, schemaImporta);
  if (!letto.ok) return letto.stato;
  const d = letto.dati;
  const byte = new Uint8Array(await file.arrayBuffer());
  const testo = decodificaCsv(byte);
  const nonTesto = nonETesto(byte, testo);
  if (nonTesto) return { messaggio: nonTesto, errori: { file: nonTesto }, valori: letto.valori };
  if (!testo.trim()) return { messaggio: "Il file è vuoto.", errori: { file: "Il file è vuoto." }, valori: letto.valori };

  const separatore = d.separatore ? CARATTERI_SEPARATORI[d.separatore] : undefined;
  const separatorePrima = d.chiave?.split("|")[0];
  // Cambiato il separatore, le righe si dividono in un altro modo: la riga delle intestazioni si ritrova.
  const stessoSeparatore = !d.separatore || d.separatore === separatorePrima;
  const base = interpretaEstratto(testo, { separatore, intestazione: stessoSeparatore ? d.intestazione : undefined });
  const colonne: Mappatura = {
    data: d.colData ?? null,
    valuta: d.colValuta ?? null,
    descrizione: d.colDescrizione ?? null,
    dettagli: d.colDettagli ?? null,
    importo: d.colImporto ?? null,
    dare: d.colDare ?? null,
    avere: d.colAvere ?? null,
    saldo: d.colSaldo ?? null,
  };
  const scelta = d.chiave && d.chiave === chiaveLettura(base.separatore, base.intestazione) ? colonne : undefined;
  const lettura = scelta ? interpretaEstratto(testo, { separatore: base.separatore, intestazione: base.intestazione, mappatura: scelta }) : base;

  let doppioni: Set<string>;
  try {
    doppioni = await improntePresenti(
      utente,
      lettura.righe.map((r) => r.impronta),
    );
  } catch (errore) {
    return { messaggio: messaggioDa(errore), valori: letto.valori };
  }
  const analisi = analisiDa(lettura, file.name, doppioni);
  const errori = lettura.errori;
  if (Object.keys(errori).length > 0) {
    return { messaggio: "Dimmi dove sono le colonne segnate.", errori, valori: letto.valori, analisi };
  }
  if (d.passo !== "importa") return { valori: letto.valori, analisi };
  // Cambiati separatore, intestazioni o colonne dopo l'ultima lettura: prima la nuova anteprima.
  if (d.mostrata !== improntaLettura(lettura)) {
    return { messaggio: "Hai cambiato le scelte dopo l'ultima lettura: controlla la nuova anteprima, poi importa.", valori: letto.valori, analisi };
  }

  const nuove = lettura.righe.filter((r) => !doppioni.has(r.impronta));
  if (nuove.length === 0) {
    return {
      messaggio: lettura.righe.length === 0 ? "Nel file non c'è nessuna riga da importare: controlla le colonne." : "Tutte le righe sono già state importate.",
      valori: letto.valori,
      analisi,
    };
  }
  let esito;
  try {
    esito = await importaEstratto(utente, {
      nomeFile: file.name || "estratto.csv",
      banca: d.banca,
      saldoFinale: d.saldoFinale ?? lettura.saldoFinale,
      dal: lettura.dal,
      al: lettura.al,
      righe: nuove,
    });
  } catch (errore) {
    return { messaggio: messaggioDa(errore), valori: letto.valori, analisi };
  }
  aggiornaPagine();
  const dettagli = [
    esito.doppioni + analisi.conteggi.doppioni > 0 ? `${esito.doppioni + analisi.conteggi.doppioni} già importate e saltate.` : null,
    lettura.totaleScartate > 0 ? `${lettura.totaleScartate} righe del file non erano movimenti e sono state scartate.` : null,
    "Ora conferma le proposte o abbina le righe a mano.",
  ].filter((testo): testo is string => testo !== null);
  await scriviFlash({ tipo: "successo", testo: `${esito.nuove === 1 ? "1 riga importata" : `${esito.nuove} righe importate`}.`, dettaglio: dettagli.join(" ") });
  redirect(`/cassa/estratti/${esito.id}?stato=da_abbinare`);
}

// ---------------------------------------------------------------------------------------------
// Estratti conto: abbinamenti e righe

const schemaAbbina = z.object({
  riga: campo.id({ obbligatorio: "Riga dell'estratto mancante." }),
  movimento: campo.id({ obbligatorio: "Scegli il movimento." }),
  torna: campo.testo({ massimo: 300 }),
});

/** Abbina una riga a un movimento: la proposta confermata o quello scelto a mano. */
export async function abbinaAzione(dati: FormData): Promise<void> {
  const utente = await richiediInterno();
  const letto = leggiModulo(dati, schemaAbbina);
  if (!letto.ok) {
    await scriviFlash({ tipo: "errore", testo: letto.stato.messaggio ?? "Comando non valido." });
    redirect(ritornoCassa(String(dati.get("torna") ?? ""), "/cassa/estratti"), RedirectType.replace);
  }
  try {
    const esito = await abbinaRiga(utente, letto.dati.riga, letto.dati.movimento);
    await scriviFlash({
      tipo: esito.avviso ? "attenzione" : "successo",
      testo: "Riga abbinata.",
      dettaglio: [esito.descrizione, esito.avviso].filter((testo): testo is string => Boolean(testo)).join(" · "),
    });
  } catch (errore) {
    await scriviFlash({ tipo: "errore", testo: messaggioDa(errore) });
  }
  aggiornaPagine();
  redirect(ritornoCassa(letto.dati.torna, "/cassa/estratti"), RedirectType.replace);
}

const schemaEstratto = z.object({
  estratto: campo.id({ obbligatorio: "Estratto conto mancante." }),
  torna: campo.testo({ massimo: 300 }),
});

/** Conferma in un colpo tutte le proposte: ricalcolate adesso, non quelle viste sulla pagina. */
export async function confermaProposteAzione(dati: FormData): Promise<void> {
  const utente = await richiediInterno();
  const letto = leggiModulo(dati, schemaEstratto);
  if (!letto.ok) {
    await scriviFlash({ tipo: "errore", testo: letto.stato.messaggio ?? "Comando non valido." });
    redirect("/cassa/estratti", RedirectType.replace);
  }
  const torna = ritornoCassa(letto.dati.torna, `/cassa/estratti/${letto.dati.estratto}`);
  try {
    const quante = await confermaProposte(utente, letto.dati.estratto);
    await scriviFlash(
      quante > 0
        ? { tipo: "successo", testo: quante === 1 ? "1 riga abbinata." : `${quante} righe abbinate.` }
        : { tipo: "info", testo: "Nessuna proposta da confermare.", dettaglio: "Le righe rimaste si abbinano a mano o diventano movimenti nuovi." },
    );
  } catch (errore) {
    await scriviFlash({ tipo: "errore", testo: messaggioDa(errore) });
  }
  aggiornaPagine();
  redirect(torna, RedirectType.replace);
}

const schemaRiga = z.object({
  riga: campo.id({ obbligatorio: "Riga dell'estratto mancante." }),
  note: campo.testo({ massimo: 500 }),
  torna: campo.testo({ massimo: 300 }),
});

async function comandoRiga(
  dati: FormData,
  comando: (riga: string, note: string | undefined) => Promise<{ estratto: string }>,
  fatto: string,
): Promise<void> {
  const letto = leggiModulo(dati, schemaRiga);
  if (!letto.ok) {
    await scriviFlash({ tipo: "errore", testo: letto.stato.messaggio ?? "Comando non valido." });
    redirect(ritornoCassa(String(dati.get("torna") ?? ""), "/cassa/estratti"), RedirectType.replace);
  }
  let ripiego = "/cassa/estratti";
  try {
    const esito = await comando(letto.dati.riga, letto.dati.note);
    ripiego = `/cassa/estratti/${esito.estratto}`;
    await scriviFlash({ tipo: "successo", testo: fatto });
  } catch (errore) {
    await scriviFlash({ tipo: "errore", testo: messaggioDa(errore) });
  }
  aggiornaPagine();
  redirect(ritornoCassa(letto.dati.torna, ripiego), RedirectType.replace);
}

/** Mette da parte una riga che non è un movimento della cassa (con il motivo, se c'è). */
export async function ignoraRigaAzione(dati: FormData): Promise<void> {
  const utente = await richiediInterno();
  await comandoRiga(dati, (riga, note) => ignoraRiga(utente, riga, note), "Riga ignorata: non conta tra quelle da abbinare.");
}

export async function ripristinaRigaAzione(dati: FormData): Promise<void> {
  const utente = await richiediInterno();
  await comandoRiga(dati, (riga) => ripristinaRiga(utente, riga), "Riga di nuovo da abbinare.");
}

export async function togliAbbinamentoAzione(dati: FormData): Promise<void> {
  const utente = await richiediInterno();
  await comandoRiga(dati, (riga) => togliAbbinamento(utente, riga), "Abbinamento tolto: la riga è di nuovo da abbinare.");
}

export async function eliminaEstrattoAzione(dati: FormData): Promise<void> {
  const utente = await richiediInterno();
  const letto = leggiModulo(dati, schemaEstratto);
  if (!letto.ok) {
    await scriviFlash({ tipo: "errore", testo: letto.stato.messaggio ?? "Comando non valido." });
    redirect("/cassa/estratti", RedirectType.replace);
  }
  try {
    const esito = await eliminaEstratto(utente, letto.dati.estratto);
    await scriviFlash({ tipo: "successo", testo: `Estratto «${esito.nome}» cancellato.`, dettaglio: "I movimenti restano: si toglie solo il legame con le righe della banca." });
  } catch (errore) {
    await scriviFlash({ tipo: "errore", testo: messaggioDa(errore) });
    redirect(`/cassa/estratti/${letto.dati.estratto}`, RedirectType.replace);
  }
  aggiornaPagine();
  redirect("/cassa/estratti", RedirectType.replace);
}
