// Gli schemi dei moduli del modulo Cantieri: leggono i valori come li scrive una persona
// («1.250,50», «40», «3,5») e dicono che cosa correggere, campo per campo. Le azioni (azioni.ts)
// li usano con leggiModulo; stanno qui per provarli senza server (schemi.test.ts).
//
// Le righe ripetute (voci di un preventivo, voci di un SAL) arrivano con lo stesso nome una
// volta per riga: si controllano una per una e l'errore torna con la posizione della riga
// («prezzoUnitario.3»), così il modulo lo mostra nella cella giusta.
import { z } from "zod";
import { campo } from "@/lib/moduli";
import { FONTI_PREZZO, RUOLI_CANTIERE, STATI_ATTIVITA, STATI_CANTIERE, STATI_PREVENTIVO } from "./nomi";

/** Un campo che può ripetersi: sempre un elenco di testi (vuoto se manca). */
const elenco = z.preprocess(
  (valore) => (valore === undefined || valore === null ? [] : Array.isArray(valore) ? valore : [valore]),
  z.array(z.string().max(2000)).max(300, "Troppe righe in una volta: al massimo 300."),
);

/**
 * Le righe di un modulo, controllate una per una. Le righe vuote (di norma quelle con tutti i
 * campi vuoti, lasciate per aggiungere) si saltano. Restituisce null se c'è almeno un errore
 * (già segnalato a `ctx`).
 */
export function leggiRighe<K extends string, S extends z.ZodType>(
  campi: Readonly<Record<K, readonly string[]>>,
  nomi: readonly K[],
  schemaRiga: S,
  ctx: z.RefinementCtx,
  vuota: (riga: Readonly<Record<K, string>>) => boolean = (riga) => nomi.every((nome) => riga[nome].trim() === ""),
): Array<z.output<S> & { indice: number }> | null {
  const quante = Math.max(0, ...nomi.map((nome) => campi[nome].length));
  const lette: Array<z.output<S> & { indice: number }> = [];
  let errori = false;
  for (let indice = 0; indice < quante; indice += 1) {
    const grezza = Object.fromEntries(nomi.map((nome) => [nome, campi[nome][indice] ?? ""])) as Record<K, string>;
    if (vuota(grezza)) continue;
    const esito = schemaRiga.safeParse(grezza);
    if (esito.success) {
      lette.push({ ...(esito.data as object), indice } as z.output<S> & { indice: number });
      continue;
    }
    errori = true;
    for (const problema of esito.error.issues) {
      ctx.addIssue({ code: "custom", message: problema.message, path: [String(problema.path[0] ?? nomi[0]), indice] });
    }
  }
  return errori ? null : lette;
}

const idCantiere = campo.id({ obbligatorio: "Cantiere non valido: ricarica la pagina." });

// ─── Cantiere ───────────────────────────────────────────────────────────────────────────

const datiCantiere = {
  stato: campo.scelta(STATI_CANTIERE, { obbligatorio: "Scegli lo stato del cantiere." }),
  inizioPrevisto: campo.data(),
  finePrevista: campo.data(),
  inizioEffettivo: campo.data(),
  fineEffettiva: campo.data(),
  budgetLavori: campo.importo(),
  descrizione: campo.testo({ massimo: 4000 }),
};

function controllaDate(
  d: { inizioPrevisto?: string | undefined; finePrevista?: string | undefined; inizioEffettivo?: string | undefined; fineEffettiva?: string | undefined },
  ctx: z.RefinementCtx,
) {
  if (d.inizioPrevisto && d.finePrevista && d.finePrevista < d.inizioPrevisto) {
    ctx.addIssue({ code: "custom", path: ["finePrevista"], message: "La fine prevista viene prima dell'inizio previsto." });
  }
  if (d.inizioEffettivo && d.fineEffettiva && d.fineEffettiva < d.inizioEffettivo) {
    ctx.addIssue({ code: "custom", path: ["fineEffettiva"], message: "La fine effettiva viene prima dell'inizio effettivo." });
  }
}

export const schemaNuovoCantiere = z
  .object({
    committente: campo.scelta(["cliente", "operazione"], { obbligatorio: "Scegli per chi sono i lavori." }),
    beneId: campo.id(),
    clienteId: campo.id(),
    operazioneId: campo.id(),
    ...datiCantiere,
  })
  .superRefine((d, ctx) => {
    if (d.committente === "cliente") {
      if (!d.beneId) ctx.addIssue({ code: "custom", path: ["beneId"], message: "Scegli l'immobile del cliente." });
      if (!d.clienteId) ctx.addIssue({ code: "custom", path: ["clienteId"], message: "Scegli il cliente." });
    }
    if (d.committente === "operazione" && !d.operazioneId) {
      ctx.addIssue({ code: "custom", path: ["operazioneId"], message: "Scegli l'operazione." });
    }
    controllaDate(d, ctx);
  });
export type DatiNuovoCantiere = z.output<typeof schemaNuovoCantiere>;

export const schemaModificaCantiere = z
  .object({ cantiereId: idCantiere, clienteId: campo.id(), ...datiCantiere })
  .superRefine((d, ctx) => controllaDate(d, ctx));
export type DatiModificaCantiere = z.output<typeof schemaModificaCantiere>;

export const schemaAssegnazione = z.object({
  cantiereId: idCantiere,
  utenteId: campo.id({ obbligatorio: "Scegli la persona." }),
  ruolo: campo.scelta(RUOLI_CANTIERE, { obbligatorio: "Scegli il ruolo nel cantiere." }),
});

export const schemaTogliAssegnazione = z.object({
  cantiereId: idCantiere,
  assegnazioneId: campo.id({ obbligatorio: "Assegnazione non valida." }),
});

// ─── Computo ────────────────────────────────────────────────────────────────────────────

export const schemaVoceComputo = z
  .object({
    cantiereId: idCantiere,
    voceId: campo.id(),
    /** Un prezzo del prezziario da cui prendere lavorazione, categoria, unità e prezzo. */
    prezziarioId: campo.id(),
    codice: campo.testo({ massimo: 40 }),
    categoria: campo.testo({ massimo: 80 }),
    descrizione: campo.testo({ massimo: 1000 }),
    unitaMisura: campo.testo({ massimo: 12 }),
    quantita: campo.numero({ obbligatorio: "Scrivi la quantità, per esempio 40 o 12,5.", minimo: 0, massimo: 999_999_999 }, 3),
    prezzoRiferimento: campo.importo(),
  })
  .superRefine((d, ctx) => {
    // Con un prezzo del prezziario i dati mancanti si prendono da lì.
    if (d.prezziarioId) return;
    if (!d.categoria) ctx.addIssue({ code: "custom", path: ["categoria"], message: "Scrivi la categoria, per esempio «Demolizioni»." });
    if (!d.descrizione) ctx.addIssue({ code: "custom", path: ["descrizione"], message: "Scrivi la lavorazione." });
    if (!d.unitaMisura) ctx.addIssue({ code: "custom", path: ["unitaMisura"], message: "Scrivi l'unità di misura, per esempio mq, ml, cad o a corpo." });
  });
export type DatiVoceComputo = z.output<typeof schemaVoceComputo>;

export const schemaEliminaVoceComputo = z.object({ cantiereId: idCantiere, voceId: campo.id({ obbligatorio: "Voce non valida." }) });

// ─── Preventivi ─────────────────────────────────────────────────────────────────────────

export const schemaPreventivo = z
  .object({
    cantiereId: idCantiere,
    preventivoId: campo.id(),
    impresaId: campo.id({ obbligatorio: "Scegli l'impresa." }),
    numero: campo.testo({ massimo: 40 }),
    data: campo.data(),
    importo: campo.importo(),
    stato: campo.scelta(STATI_PREVENTIVO, { obbligatorio: "Scegli lo stato del preventivo." }),
    visibileCliente: campo.casella(),
    note: campo.testo({ massimo: 2000 }),
  })
  .superRefine((d, ctx) => {
    if ((d.stato === "ricevuto" || d.stato === "scelto") && !d.importo) {
      ctx.addIssue({ code: "custom", path: ["importo"], message: "Scrivi il totale del preventivo, IVA esclusa." });
    }
  });
export type DatiPreventivo = z.output<typeof schemaPreventivo>;

export const schemaStatoPreventivo = z.object({
  cantiereId: idCantiere,
  preventivoId: campo.id({ obbligatorio: "Preventivo non valido." }),
  stato: campo.scelta(STATI_PREVENTIVO, { obbligatorio: "Stato non valido." }),
});

export const schemaPreventivoSemplice = z.object({ cantiereId: idCantiere, preventivoId: campo.id({ obbligatorio: "Preventivo non valido." }) });

const NOMI_RIGA_PREVENTIVO = ["id", "computoVoceId", "descrizione", "unitaMisura", "quantita", "prezzoUnitario", "importo"] as const;

const rigaPreventivo = z
  .object({
    id: campo.id(),
    computoVoceId: campo.id(),
    descrizione: campo.testo({ obbligatorio: "Scrivi la descrizione della voce.", massimo: 1000 }),
    unitaMisura: campo.testo({ massimo: 12 }),
    quantita: campo.numero({ minimo: 0, massimo: 999_999_999 }, 3),
    prezzoUnitario: campo.importo(),
    importo: campo.importo(),
  })
  .transform((riga, ctx) => {
    // L'importo si può scrivere o lasciar calcolare da quantità e prezzo.
    const calcolato = riga.quantita !== undefined && riga.prezzoUnitario !== undefined ? Math.round(riga.quantita * riga.prezzoUnitario * 100) / 100 : undefined;
    const importo = riga.importo ?? calcolato;
    if (importo === undefined) {
      ctx.addIssue({ code: "custom", path: ["importo"], message: "Scrivi l'importo, oppure quantità e prezzo unitario." });
      return z.NEVER;
    }
    return { ...riga, importo };
  });

export const schemaVociPreventivo = z
  .object({
    cantiereId: idCantiere,
    preventivoId: campo.id({ obbligatorio: "Preventivo non valido." }),
    aggiornaTotale: campo.casella(),
    togli: elenco,
    ...Object.fromEntries(NOMI_RIGA_PREVENTIVO.map((nome) => [nome, elenco])) as Record<(typeof NOMI_RIGA_PREVENTIVO)[number], typeof elenco>,
  })
  .transform((d, ctx) => {
    const togli = d.togli.filter((id) => z.uuid().safeParse(id).success);
    const daTogliere = new Set(togli);
    // Si saltano le voci segnate da togliere e le righe del computo che l'impresa non ha
    // prezzato (arrivano con descrizione e quantità del computo, senza prezzo né importo).
    const righe = leggiRighe(d, NOMI_RIGA_PREVENTIVO, rigaPreventivo, ctx, (r) => {
      const id = r.id.trim();
      if (id !== "") return daTogliere.has(id);
      const senzaPrezzo = r.prezzoUnitario.trim() === "" && r.importo.trim() === "";
      return senzaPrezzo && (r.computoVoceId.trim() !== "" || r.descrizione.trim() === "");
    });
    if (!righe) return z.NEVER;
    return { cantiereId: d.cantiereId, preventivoId: d.preventivoId, aggiornaTotale: d.aggiornaTotale, togli, righe };
  });
export type DatiVociPreventivo = z.output<typeof schemaVociPreventivo>;
export type RigaVocePreventivo = DatiVociPreventivo["righe"][number];

// ─── SAL ────────────────────────────────────────────────────────────────────────────────

const NOMI_RIGA_SAL = ["computoVoceId", "descrizione", "percentuale", "importoVoce"] as const;

const rigaSal = z.object({
  computoVoceId: campo.id(),
  descrizione: campo.testo({ obbligatorio: "Scrivi la descrizione della voce.", massimo: 1000 }),
  /** Avanzamento cumulato, da 0 a 100 (resta in punti percentuali, come nel database). */
  percentuale: campo.numero({ minimo: 0, massimo: 100 }, 2),
  importoVoce: campo.importo(),
});

/** Una riga del SAL conta se dice almeno l'avanzamento o l'importo. */
export const schemaSal = z
  .object({
    cantiereId: idCantiere,
    salId: campo.id(),
    impresaId: campo.id(),
    numero: campo.intero({ obbligatorio: "Scrivi il numero del SAL.", minimo: 1, massimo: 99 }),
    data: campo.data({ obbligatorio: "Scrivi la data del SAL." }),
    periodoDal: campo.data(),
    periodoAl: campo.data(),
    importo: campo.importo(),
    ritenuta: campo.importo(),
    note: campo.testo({ massimo: 2000 }),
    invio: campo.scelta(["bozza", "presenta"], { obbligatorio: "Scegli se salvare in bozza o presentare." }),
    ...Object.fromEntries(NOMI_RIGA_SAL.map((nome) => [nome, elenco])) as Record<(typeof NOMI_RIGA_SAL)[number], typeof elenco>,
  })
  .transform((d, ctx) => {
    if (d.periodoDal && d.periodoAl && d.periodoAl < d.periodoDal) {
      ctx.addIssue({ code: "custom", path: ["periodoAl"], message: "La fine del periodo viene prima dell'inizio." });
    }
    const lette = leggiRighe(d, NOMI_RIGA_SAL, rigaSal, ctx);
    if (!lette) return z.NEVER;
    // Le righe del computo arrivano tutte, anche senza avanzamento: contano solo quelle compilate.
    const righe = lette.filter((r) => r.percentuale !== undefined || r.importoVoce !== undefined);
    return {
      cantiereId: d.cantiereId,
      salId: d.salId,
      impresaId: d.impresaId,
      numero: d.numero,
      data: d.data,
      periodoDal: d.periodoDal,
      periodoAl: d.periodoAl,
      importo: d.importo,
      ritenuta: d.ritenuta,
      note: d.note,
      presenta: d.invio === "presenta",
      righe,
    };
  });
export type DatiSal = z.output<typeof schemaSal>;
export type RigaSal = DatiSal["righe"][number];

export const schemaApprovaSal = z
  .object({
    cantiereId: idCantiere,
    salId: campo.id({ obbligatorio: "SAL non valido." }),
    esito: campo.scelta(["approva", "rimanda"], { obbligatorio: "Scegli se approvare o rimandare il SAL." }),
    nota: campo.testo({ massimo: 2000 }),
  })
  .superRefine((d, ctx) => {
    if (d.esito === "rimanda" && !d.nota) {
      ctx.addIssue({ code: "custom", path: ["nota"], message: "Scrivi perché lo rimandi: l'impresa lo legge e lo corregge." });
    }
  });

export const schemaSalSemplice = z.object({ cantiereId: idCantiere, salId: campo.id({ obbligatorio: "SAL non valido." }) });

export const schemaRitenutaSal = z.object({
  cantiereId: idCantiere,
  salId: campo.id({ obbligatorio: "SAL non valido." }),
  ritenuta: campo.importo({ obbligatorio: "Scrivi la ritenuta di garanzia, anche 0." }),
  note: campo.testo({ massimo: 2000 }),
});

// ─── Varianti ───────────────────────────────────────────────────────────────────────────

export const schemaVariante = z.object({
  cantiereId: idCantiere,
  varianteId: campo.id(),
  numero: campo.intero({ obbligatorio: "Scrivi il numero della variante.", minimo: 1, massimo: 99 }),
  data: campo.data({ obbligatorio: "Scrivi la data della variante." }),
  descrizione: campo.testo({ obbligatorio: "Scrivi che cosa cambia.", massimo: 2000 }),
  impresaId: campo.id(),
  importo: campo.importo({ obbligatorio: "Scrivi quanto cambia il costo: negativo se si risparmia.", minimo: -1_000_000_000 }),
  giorni: campo.intero({ minimo: -999, massimo: 999 }),
  note: campo.testo({ massimo: 2000 }),
});
export type DatiVariante = z.output<typeof schemaVariante>;

export const schemaDecisioneVariante = z.object({
  cantiereId: idCantiere,
  varianteId: campo.id({ obbligatorio: "Variante non valida." }),
  decisione: campo.scelta(["approvata", "respinta", "proposta"], { obbligatorio: "Scegli la decisione." }),
  data: campo.data(),
});

export const schemaVarianteSemplice = z.object({ cantiereId: idCantiere, varianteId: campo.id({ obbligatorio: "Variante non valida." }) });

// ─── Pagamenti ──────────────────────────────────────────────────────────────────────────

export const schemaPagamento = z
  .object({
    cantiereId: idCantiere,
    pagamentoId: campo.id(),
    beneficiarioId: campo.id({ obbligatorio: "Scegli chi riceve il pagamento." }),
    salId: campo.id(),
    descrizione: campo.testo({ obbligatorio: "Scrivi la descrizione, per esempio «SAL 2» o «Acconto direzione lavori».", massimo: 300 }),
    importo: campo.importo({ obbligatorio: "Scrivi l'importo.", minimo: 0.01 }),
    dataPrevista: campo.data(),
    stato: campo.scelta(["previsto", "pagato"], { obbligatorio: "Scegli se è previsto o già pagato." }),
    dataPagamento: campo.data(),
    note: campo.testo({ massimo: 1000 }),
  })
  .superRefine((d, ctx) => {
    if (d.stato === "pagato" && !d.dataPagamento) {
      ctx.addIssue({ code: "custom", path: ["dataPagamento"], message: "Scrivi quando è stato pagato." });
    }
    if (d.stato === "previsto" && !d.dataPrevista) {
      ctx.addIssue({ code: "custom", path: ["dataPrevista"], message: "Scrivi quando è previsto il pagamento." });
    }
  });
export type DatiPagamento = z.output<typeof schemaPagamento>;

export const schemaSegnaPagato = z.object({
  cantiereId: idCantiere,
  pagamentoId: campo.id({ obbligatorio: "Pagamento non valido." }),
  dataPagamento: campo.data({ obbligatorio: "Scrivi quando è stato pagato." }),
});

export const schemaPagamentoSemplice = z.object({ cantiereId: idCantiere, pagamentoId: campo.id({ obbligatorio: "Pagamento non valido." }) });

// ─── Diario ─────────────────────────────────────────────────────────────────────────────

export const schemaVoceDiario = z.object({
  cantiereId: idCantiere,
  diarioId: campo.id(),
  data: campo.data({ obbligatorio: "Scrivi il giorno." }),
  testo: campo.testo({ obbligatorio: "Scrivi che cosa è successo in cantiere.", massimo: 8000 }),
  meteo: campo.testo({ massimo: 60 }),
  presenze: campo.testo({ massimo: 500 }),
  visibileCliente: campo.casella(),
  visibileInvestitori: campo.casella(),
});
export type DatiVoceDiario = z.output<typeof schemaVoceDiario>;

export const schemaDiarioSemplice = z.object({ cantiereId: idCantiere, diarioId: campo.id({ obbligatorio: "Voce del diario non valida." }) });

/** Dopo il salvataggio di una voce e il caricamento delle sue foto: quante sono entrate e quante no. */
export const schemaFineDiario = z.object({
  cantiereId: idCantiere,
  diarioId: campo.id({ obbligatorio: "Voce del diario non valida." }),
  nuova: campo.casella(),
  caricate: campo.intero({ minimo: 0, massimo: 300 }),
  scartate: campo.intero({ minimo: 0, massimo: 300 }),
});

// ─── Cronoprogramma ─────────────────────────────────────────────────────────────────────

export const schemaAttivita = z
  .object({
    cantiereId: idCantiere,
    attivitaId: campo.id(),
    titolo: campo.testo({ obbligatorio: "Scrivi il nome dell'attività.", massimo: 160 }),
    fase: campo.testo({ massimo: 80 }),
    inizio: campo.data(),
    fine: campo.data(),
    completamento: campo.intero({ minimo: 0, massimo: 100 }),
    stato: campo.scelta(STATI_ATTIVITA, { obbligatorio: "Scegli lo stato." }),
    responsabileId: campo.id(),
    dipendeDa: campo.id(),
    visibileCliente: campo.casella(),
    note: campo.testo({ massimo: 2000 }),
  })
  .superRefine((d, ctx) => {
    if (d.inizio && d.fine && d.fine < d.inizio) ctx.addIssue({ code: "custom", path: ["fine"], message: "La fine viene prima dell'inizio." });
    if (d.dipendeDa && d.dipendeDa === d.attivitaId) ctx.addIssue({ code: "custom", path: ["dipendeDa"], message: "Un'attività non può dipendere da sé stessa." });
  });
export type DatiAttivita = z.output<typeof schemaAttivita>;

export const schemaAvanzamento = z.object({
  cantiereId: idCantiere,
  attivitaId: campo.id({ obbligatorio: "Attività non valida." }),
  stato: campo.scelta(STATI_ATTIVITA, { obbligatorio: "Scegli lo stato." }),
  completamento: campo.intero({ obbligatorio: "Scrivi l'avanzamento, da 0 a 100.", minimo: 0, massimo: 100 }),
  note: campo.testo({ massimo: 2000 }),
});
export type DatiAvanzamento = z.output<typeof schemaAvanzamento>;

export const schemaAttivitaSemplice = z.object({ cantiereId: idCantiere, attivitaId: campo.id({ obbligatorio: "Attività non valida." }) });

/**
 * Stato e avanzamento devono dirsi la stessa cosa: «fatta» vuol dire 100%, e un'attività al
 * 100% è fatta; un'attività iniziata non è più «da fare».
 */
export function statoCoerente(stato: (typeof STATI_ATTIVITA)[number], completamento: number): { stato: (typeof STATI_ATTIVITA)[number]; completamento: number } {
  if (stato === "fatta") return { stato, completamento: 100 };
  if (completamento >= 100 && stato !== "bloccata") return { stato: "fatta", completamento: 100 };
  if (completamento > 0 && stato === "da_fare") return { stato: "in_corso", completamento };
  return { stato, completamento };
}

// ─── Prezziario ─────────────────────────────────────────────────────────────────────────

export const schemaPrezzo = z
  .object({
    lavorazione: campo.testo({ obbligatorio: "Scrivi la lavorazione, per esempio «Demolizione tramezzi».", massimo: 300 }),
    categoria: campo.testo({ obbligatorio: "Scrivi la categoria, per esempio «Demolizioni».", massimo: 80 }),
    unitaMisura: campo.testo({ obbligatorio: "Scrivi l'unità di misura, per esempio mq.", massimo: 12 }),
    prezzoUnitario: campo.importo({ obbligatorio: "Scrivi il prezzo unitario, IVA esclusa." }),
    fonte: campo.scelta(FONTI_PREZZO, { obbligatorio: "Scegli da dove viene il prezzo." }),
    impresaId: campo.id(),
    codiceRegionale: campo.testo({ massimo: 40 }),
    data: campo.data({ obbligatorio: "Scrivi la data del prezzo." }),
    cantiereId: campo.id(),
    note: campo.testo({ massimo: 500 }),
  })
  .superRefine((d, ctx) => {
    if (d.fonte === "prezzario_regionale" && d.impresaId) {
      ctx.addIssue({ code: "custom", path: ["impresaId"], message: "Un prezzo del Prezzario regionale non ha impresa: lascia vuoto." });
    }
    if (d.fonte !== "prezzario_regionale" && !d.impresaId) {
      ctx.addIssue({ code: "custom", path: ["impresaId"], message: "Scegli l'impresa che ha fatto il prezzo." });
    }
  });
export type DatiPrezzo = z.output<typeof schemaPrezzo>;

export const schemaEliminaPrezzo = z.object({ prezzoId: campo.id({ obbligatorio: "Prezzo non valido." }) });
