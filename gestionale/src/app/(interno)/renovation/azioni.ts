"use server";
// Le azioni di Ragoni Renovation: clienti (nuovo, modifica, stato, cancellazione), offerte (nuova
// dal listino, testa, voci, ricalcolo del project management, stati, cancellazione), incarichi
// (dall'offerta accettata, modifica, firma e stati, cancellazione) e tranche (nuova, modifica,
// stati, ricalcolo, cancellazione). Ognuna ricomincia da capo: chi è (solo interni), che cosa ha
// scritto (schema Zod) e scrive con i suoi permessi; poi il messaggio e una pagina interna.
import { revalidatePath } from "next/cache";
import { redirect, RedirectType } from "next/navigation";
import { z } from "zod";
import { adesso, dataIso } from "@/lib/formato";
import { campo, type StatoAzione } from "@/lib/moduli";
import { richiediInterno } from "@/server/contesto";
import { leggiModulo, messaggioDa } from "@/server/moduli/azioni";
import {
  aggiungiVoce,
  cambiaStatoClienteDi,
  cambiaStatoIncaricoDi,
  cambiaStatoOffertaDi,
  cambiaStatoTrancheDi,
  creaCliente,
  creaIncaricoDaOfferta,
  creaOfferta,
  eliminaCliente,
  eliminaIncarico,
  eliminaOfferta,
  eliminaTranche,
  modificaCliente,
  modificaIncarico,
  modificaOfferta,
  ricalcolaProjectManagement,
  ricalcolaTranche,
  salvaTranche,
  togliVoce,
  type CampiCliente,
  type NuovaVoce,
} from "@/server/moduli/renovation";
import { scriviFlash } from "@/ui/server";
import {
  eUuid,
  NOMI_STATI_CLIENTE,
  NOMI_STATI_INCARICO,
  NOMI_STATI_OFFERTA,
  NOMI_STATI_TRANCHE,
  SERVIZI_CLIENTE,
  SERVIZI_RIGA,
  STATI_CLIENTE,
  STATI_INCARICO,
  STATI_OFFERTA,
  STATI_TRANCHE,
  VOCI_OFFERTA,
} from "./valori";

/** Le pagine del modulo mostrano gli stessi numeri: dopo una scrittura si ridisegnano tutte. */
function aggiornaPagine() {
  revalidatePath("/renovation", "layout");
}

function oggi(): string {
  return dataIso(adesso());
}

/** Le pagine a cui si torna: solo con un id valido, mai un indirizzo che arriva dal modulo. */
function paginaCliente(id: unknown): string {
  return typeof id === "string" && eUuid(id) ? `/renovation/clienti/${id}` : "/renovation";
}

function paginaOfferta(id: unknown): string {
  return typeof id === "string" && eUuid(id) ? `/renovation/offerte/${id}` : "/renovation/offerte";
}

function paginaIncarico(id: unknown, ancora?: string): string {
  if (typeof id !== "string" || !eUuid(id)) return "/renovation/incarichi";
  return ancora ? `/renovation/incarichi/${id}#${ancora}` : `/renovation/incarichi/${id}`;
}

type Esito = string | { testo: string; dettaglio?: string };

/**
 * Un comando da un pulsante (stato, cancellazione, ricalcolo): controlla i campi, esegue, scrive il
 * messaggio e torna alla pagina. L'errore arriva come messaggio in cima alla pagina, mai come eccezione.
 */
async function comando<S extends z.ZodType>(dati: FormData, schema: S, torna: string, lavoro: (d: z.output<S>) => Promise<Esito>, dopo?: (d: z.output<S>) => string): Promise<never> {
  const letto = leggiModulo(dati, schema);
  let destinazione = torna;
  if (!letto.ok) {
    // Dopo il redirect nessun campo è segnato: prima l'errore del campo («La data della firma non
    // può essere nel futuro.»), poi il messaggio generale di leggiModulo.
    const delCampo = Object.values(letto.stato.errori ?? {})[0];
    await scriviFlash({ tipo: "errore", testo: delCampo ?? letto.stato.messaggio ?? "Comando non valido: riapri la pagina e riprova." });
  } else {
    try {
      const esito = await lavoro(letto.dati);
      await scriviFlash(typeof esito === "string" ? { tipo: "successo", testo: esito } : { tipo: "successo", ...esito });
      if (dopo) destinazione = dopo(letto.dati);
    } catch (errore) {
      await scriviFlash({ tipo: "errore", testo: messaggioDa(errore) });
    }
  }
  aggiornaPagine();
  redirect(destinazione, RedirectType.replace);
}

const telefono = campo
  .testo({ massimo: 40 })
  .refine((v) => v === undefined || /\d/.test(v), "Scrivi un numero di telefono, per esempio +39 000 000 0000.");

/** LinkedIn: «linkedin.com/in/nome» va bene come «https://linkedin.com/in/nome». */
const linkedin = z
  .preprocess((v) => (typeof v === "string" && v.trim() !== "" && !/^[a-z][a-z0-9+.-]*:/i.test(v.trim()) ? `https://${v.trim()}` : v), campo.link())
  .refine((v) => typeof v !== "string" || v.length <= 300, "Al massimo 300 caratteri.") as z.ZodType<string | undefined>;

// ─── Clienti ──────────────────────────────────────────────────────────────────────────────────

const MODI = ["esistente", "nuova"] as const;

const schemaCliente = z
  .object({
    id: campo.id(),
    modo: campo.scelta(MODI),
    contattoId: campo.id(),
    nome: campo.testo({ massimo: 160 }),
    nazionalita: campo.testo({ massimo: 60 }),
    telefono,
    email: campo.email(),
    linkedin,
    primoContatto: campo.data({ obbligatorio: "Scrivi la data del primo contatto." }),
    comeCiHaConosciuti: campo.testo({ massimo: 120 }),
    partnerId: campo.id(),
    profilo: campo.testo({ massimo: 1000 }),
    cosaCerca: campo.testo({ massimo: 1000 }),
    zona: campo.testo({ massimo: 120 }),
    budget: campo.importo(),
    servizio: campo.scelta(SERVIZI_CLIENTE),
    stato: campo.scelta(STATI_CLIENTE, { obbligatorio: "Scegli lo stato della trattativa." }),
    prossimoPasso: campo.testo({ massimo: 300 }),
    quando: campo.data(),
    note: campo.testo({ massimo: 8000 }),
  })
  .superRefine((d, ctx) => {
    const segna = (nome: string, message: string) => ctx.addIssue({ code: "custom", path: [nome], message });
    if (!d.id) {
      if (!d.modo) segna("modo", "Scegli se la persona è già in rubrica o se è nuova.");
      if (d.modo === "esistente" && !d.contattoId) segna("contattoId", "Scegli la persona dalla rubrica.");
      if (d.modo === "nuova") {
        if (!d.nome) segna("nome", "Scrivi nome e cognome.");
        // Senza un recapito una persona nuova non si ritrova (e non si riconosce un doppione).
        if (!d.telefono && !d.email && !d.linkedin) segna("telefono", "Scrivi almeno un recapito: telefono, email o LinkedIn.");
      }
    }
    if (d.primoContatto > oggi()) segna("primoContatto", "Il primo contatto non può essere nel futuro.");
    if (d.quando && !d.prossimoPasso) segna("prossimoPasso", "Scrivi qual è il prossimo passo per quella data.");
    if (d.partnerId && d.partnerId === d.contattoId) segna("partnerId", "Il partner che segnala non può essere il cliente stesso.");
  });

/** Crea un cliente (persona già in rubrica o nuova) o salva la sua scheda di trattativa. */
export async function salvaClienteAzione(_prima: StatoAzione, dati: FormData): Promise<StatoAzione> {
  const utente = await richiediInterno();
  const letto = leggiModulo(dati, schemaCliente);
  if (!letto.ok) return letto.stato;
  const d = letto.dati;
  const campi: CampiCliente = {
    primoContatto: d.primoContatto,
    comeCiHaConosciuti: d.comeCiHaConosciuti ?? null,
    partnerId: d.partnerId ?? null,
    profilo: d.profilo ?? null,
    cosaCerca: d.cosaCerca ?? null,
    zona: d.zona ?? null,
    budget: d.budget ?? null,
    servizio: d.servizio ?? null,
    stato: d.stato,
    prossimoPasso: d.prossimoPasso ?? null,
    quando: d.quando ?? null,
    note: d.note ?? null,
  };
  let id: string;
  let nome: string;
  try {
    if (d.id) {
      ({ nome } = await modificaCliente(utente, d.id, campi));
      id = d.id;
    } else {
      const persona =
        d.modo === "esistente"
          ? { contattoId: d.contattoId ?? "" }
          : {
              nuova: {
                nome: d.nome ?? "",
                nazionalita: d.nazionalita ?? null,
                telefono: d.telefono ?? null,
                email: d.email ?? null,
                linkedin: d.linkedin ?? null,
              },
            };
      ({ id, nome } = await creaCliente(utente, persona, campi));
    }
  } catch (errore) {
    return { messaggio: messaggioDa(errore), valori: letto.valori };
  }
  aggiornaPagine();
  revalidatePath("/rubrica", "layout");
  await scriviFlash(
    d.id
      ? { tipo: "successo", testo: `Scheda di ${nome} salvata.` }
      : {
          tipo: "successo",
          testo: `${nome} è tra i clienti Renovation.`,
          dettaglio: d.modo === "nuova" ? "È anche in rubrica, con la categoria «cliente»." : "In rubrica ha ora anche la categoria «cliente».",
        },
  );
  redirect(paginaCliente(id));
}

const schemaStatoCliente = z.object({
  id: campo.id({ obbligatorio: "Cliente mancante: riapri la scheda e riprova." }),
  stato: campo.scelta(STATI_CLIENTE, { obbligatorio: "Scegli il nuovo stato." }),
});

/** Il comando rapido della scheda: lo stato della trattativa. */
export async function cambiaStatoClienteAzione(dati: FormData): Promise<void> {
  const utente = await richiediInterno();
  await comando(dati, schemaStatoCliente, paginaCliente(dati.get("id")), async (d) => {
    const { nome } = await cambiaStatoClienteDi(utente, d.id, d.stato);
    return `La trattativa di ${nome} ora è «${NOMI_STATI_CLIENTE[d.stato]}».`;
  });
}

const schemaId = z.object({ id: campo.id({ obbligatorio: "Elemento mancante: riapri la pagina e riprova." }) });

/** Cancella la scheda di un cliente senza offerte né incarichi (la persona resta in rubrica). */
export async function eliminaClienteAzione(dati: FormData): Promise<void> {
  const utente = await richiediInterno();
  await comando(
    dati,
    schemaId,
    paginaCliente(dati.get("id")),
    async (d) => {
      const { nome } = await eliminaCliente(utente, d.id);
      return { testo: `Scheda di ${nome} cancellata.`, dettaglio: "La persona resta in rubrica." };
    },
    () => "/renovation",
  );
}

// ─── Offerte ──────────────────────────────────────────────────────────────────────────────────

/** Le caselle con lo stesso nome arrivano come elenco; una sola come testo; nessuna come assente. */
const vociScelte = z.preprocess(
  (v) => (v === undefined || v === "" ? [] : Array.isArray(v) ? v : [v]),
  z.array(z.enum(VOCI_OFFERTA, { error: "Voce non valida: scegli tra quelle del listino." })),
);

const schemaNuovaOfferta = z
  .object({
    clienteId: campo.id({ obbligatorio: "Scegli il cliente." }),
    data: campo.data({ obbligatorio: "Scrivi la data dell'offerta." }),
    validaFino: campo.data(),
    budgetLavori: campo.importo(),
    prezzoVendita: campo.importo(),
    voci: vociScelte,
    note: campo.testo({ massimo: 4000 }),
  })
  .superRefine((d, ctx) => {
    const segna = (nome: string, message: string) => ctx.addIssue({ code: "custom", path: [nome], message });
    if (d.validaFino && d.validaFino < d.data) segna("validaFino", "La validità finisce dopo la data dell'offerta.");
    if (d.voci.includes("project_management") && d.budgetLavori === undefined) {
      segna("budgetLavori", "Per il project management scrivi il budget lavori: la fee si calcola da lì.");
    }
    if (d.voci.includes("programma_investitori") && d.prezzoVendita === undefined) {
      segna("prezzoVendita", "Per il programma investitori scrivi il prezzo di vendita previsto.");
    }
  });

/** Un'offerta nuova, in bozza, con le voci scelte dal listino in vigore alla sua data. */
export async function creaOffertaAzione(_prima: StatoAzione, dati: FormData): Promise<StatoAzione> {
  const utente = await richiediInterno();
  const letto = leggiModulo(dati, schemaNuovaOfferta);
  if (!letto.ok) return letto.stato;
  const d = letto.dati;
  let creata: { id: string; numero: string };
  try {
    creata = await creaOfferta(utente, {
      clienteId: d.clienteId,
      data: d.data,
      validaFino: d.validaFino ?? null,
      budgetLavori: d.budgetLavori ?? null,
      prezzoVendita: d.prezzoVendita ?? null,
      note: d.note ?? null,
      voci: d.voci,
    });
  } catch (errore) {
    return { messaggio: messaggioDa(errore), valori: letto.valori };
  }
  aggiornaPagine();
  await scriviFlash({
    tipo: "successo",
    testo: `Offerta ${creata.numero} creata in bozza.`,
    dettaglio: "Controlla le voci, stampala e mandala; poi segnala come inviata.",
  });
  redirect(paginaOfferta(creata.id));
}

const schemaOfferta = z
  .object({
    id: campo.id({ obbligatorio: "Offerta mancante: riapri la scheda e riprova." }),
    data: campo.data({ obbligatorio: "Scrivi la data dell'offerta." }),
    validaFino: campo.data(),
    budgetLavori: campo.importo(),
    note: campo.testo({ massimo: 4000 }),
  })
  .superRefine((d, ctx) => {
    if (d.validaFino && d.validaFino < d.data) ctx.addIssue({ code: "custom", path: ["validaFino"], message: "La validità finisce dopo la data dell'offerta." });
  });

/** Data, validità, budget e note di un'offerta in bozza. */
export async function salvaOffertaAzione(_prima: StatoAzione, dati: FormData): Promise<StatoAzione> {
  const utente = await richiediInterno();
  const letto = leggiModulo(dati, schemaOfferta);
  if (!letto.ok) return letto.stato;
  const d = letto.dati;
  let numero: string;
  try {
    ({ numero } = await modificaOfferta(utente, d.id, { data: d.data, validaFino: d.validaFino ?? null, budgetLavori: d.budgetLavori ?? null, note: d.note ?? null }));
  } catch (errore) {
    return { messaggio: messaggioDa(errore), valori: letto.valori };
  }
  aggiornaPagine();
  await scriviFlash({
    tipo: "successo",
    testo: `Offerta ${numero} salvata.`,
    dettaglio: "Se hai cambiato il budget, controlla la voce di project management: la scheda dice se va ricalcolata.",
  });
  redirect(paginaOfferta(d.id));
}

const TIPI_VOCE = ["listino", "libera"] as const;

const schemaVoce = z
  .object({
    offertaId: campo.id({ obbligatorio: "Offerta mancante: riapri la scheda e riprova." }),
    tipo: campo.scelta(TIPI_VOCE, { obbligatorio: "Scegli se la voce viene dal listino o la scrivi tu." }),
    voce: campo.scelta(VOCI_OFFERTA),
    prezzoVendita: campo.importo(),
    servizio: campo.scelta(SERVIZI_RIGA),
    descrizione: campo.testo({ massimo: 500 }),
    importo: campo.importo(),
    scalabile: campo.casella(),
  })
  .superRefine((d, ctx) => {
    const segna = (nome: string, message: string) => ctx.addIssue({ code: "custom", path: [nome], message });
    if (d.tipo === "listino") {
      if (!d.voce) segna("voce", "Scegli la voce del listino.");
      if (d.voce === "programma_investitori" && d.prezzoVendita === undefined) segna("prezzoVendita", "Scrivi il prezzo di vendita previsto.");
    }
    if (d.tipo === "libera") {
      if (!d.servizio) segna("servizio", "Scegli il servizio della voce.");
      if (!d.descrizione) segna("descrizione", "Scrivi che cosa comprende la voce.");
      if (d.importo === undefined) segna("importo", "Scrivi l'importo, IVA esclusa (0 se è compresa).");
    }
  });

/** Aggiunge una voce a un'offerta in bozza: dal listino o scritta a mano. */
export async function aggiungiVoceAzione(_prima: StatoAzione, dati: FormData): Promise<StatoAzione> {
  const utente = await richiediInterno();
  const letto = leggiModulo(dati, schemaVoce);
  if (!letto.ok) return letto.stato;
  const d = letto.dati;
  const voce: NuovaVoce =
    d.tipo === "listino"
      ? { tipo: "listino", voce: d.voce ?? "call", prezzoVendita: d.prezzoVendita ?? null }
      : { tipo: "libera", servizio: d.servizio ?? "altro", descrizione: d.descrizione ?? "", importo: d.importo ?? 0, scalabile: d.scalabile };
  let esito: { numero: string; descrizione: string };
  try {
    esito = await aggiungiVoce(utente, d.offertaId, voce);
  } catch (errore) {
    return { messaggio: messaggioDa(errore), valori: letto.valori };
  }
  aggiornaPagine();
  await scriviFlash({
    tipo: "successo",
    testo: `Voce aggiunta all'offerta ${esito.numero}.`,
    dettaglio:
      voce.tipo === "listino" && (voce.voce === "advisory" || voce.voce === "pacchetto")
        ? "Se l'offerta ha il project management, ricalcolalo: la nuova voce si scala dalla fee."
        : undefined,
  });
  redirect(`${paginaOfferta(d.offertaId)}#voci`);
}

const schemaTogliVoce = z.object({
  id: campo.id({ obbligatorio: "Voce mancante: riapri la scheda e riprova." }),
  offertaId: campo.id({ obbligatorio: "Offerta mancante." }),
});

export async function togliVoceAzione(dati: FormData): Promise<void> {
  const utente = await richiediInterno();
  await comando(dati, schemaTogliVoce, `${paginaOfferta(dati.get("offertaId"))}#voci`, async (d) => {
    const { numero } = await togliVoce(utente, d.id);
    return `Voce tolta dall'offerta ${numero}.`;
  });
}

/** Riporta la voce di project management al listino (budget e voci scalate di adesso). */
export async function ricalcolaProjectManagementAzione(dati: FormData): Promise<void> {
  const utente = await richiediInterno();
  await comando(dati, schemaId, `${paginaOfferta(dati.get("id"))}#voci`, async (d) => {
    const { numero } = await ricalcolaProjectManagement(utente, d.id);
    return `Offerta ${numero}: project management ricalcolato dal listino.`;
  });
}

const schemaStatoOfferta = z.object({
  id: campo.id({ obbligatorio: "Offerta mancante: riapri la scheda e riprova." }),
  stato: campo.scelta(STATI_OFFERTA, { obbligatorio: "Scegli il nuovo stato." }),
});

export async function cambiaStatoOffertaAzione(dati: FormData): Promise<void> {
  const utente = await richiediInterno();
  await comando(dati, schemaStatoOfferta, paginaOfferta(dati.get("id")), async (d) => {
    const { numero, cliente } = await cambiaStatoOffertaDi(utente, d.id, d.stato);
    const dettagli = [
      cliente ? `La trattativa del cliente passa a «${NOMI_STATI_CLIENTE[cliente]}».` : null,
      d.stato === "accettata" ? "Ora dalla scheda dell'offerta si crea l'incarico." : null,
    ].filter(Boolean);
    return { testo: `L'offerta ${numero} ora è «${NOMI_STATI_OFFERTA[d.stato]}».`, dettaglio: dettagli.join(" ") || undefined };
  });
}

/** Cancella un'offerta in bozza con le sue voci, e torna al cliente. */
export async function eliminaOffertaAzione(dati: FormData): Promise<void> {
  const utente = await richiediInterno();
  let cliente: string | null = null;
  await comando(
    dati,
    schemaId,
    paginaOfferta(dati.get("id")),
    async (d) => {
      const esito = await eliminaOfferta(utente, d.id);
      cliente = esito.clienteId;
      return `Offerta ${esito.numero} cancellata.`;
    },
    () => paginaCliente(cliente),
  );
}

// ─── Incarichi ────────────────────────────────────────────────────────────────────────────────

/** L'incarico dall'offerta accettata: nasce in bozza, con fee e tranche del listino. */
export async function creaIncaricoAzione(dati: FormData): Promise<void> {
  const utente = await richiediInterno();
  let incarico: string | null = null;
  await comando(
    dati,
    schemaId,
    paginaOfferta(dati.get("id")),
    async (d) => {
      ({ id: incarico } = await creaIncaricoDaOfferta(utente, d.id));
      return {
        testo: "Incarico creato in bozza, con le tranche del listino.",
        dettaglio: "Controlla fee, tranche e cantiere; quando il contratto è firmato, segnalo come firmato.",
      };
    },
    () => paginaIncarico(incarico),
  );
}

const schemaIncarico = z
  .object({
    id: campo.id({ obbligatorio: "Incarico mancante: riapri la scheda e riprova." }),
    dataFirma: campo.data(),
    budgetLavori: campo.importo(),
    prezzoVendita: campo.importo(),
    scomputo: campo.importo(),
    feeConcordata: campo.importo(),
    feePrima: campo.importo(),
    cantiereId: campo.id(),
    contrattoId: campo.id(),
    note: campo.testo({ massimo: 4000 }),
  })
  .superRefine((d, ctx) => {
    if (d.dataFirma && d.dataFirma > oggi()) ctx.addIssue({ code: "custom", path: ["dataFirma"], message: "La data della firma non può essere nel futuro." });
  });

/** I dati dell'incarico; la fee di listino la ricalcola il server. */
export async function salvaIncaricoAzione(_prima: StatoAzione, dati: FormData): Promise<StatoAzione> {
  const utente = await richiediInterno();
  const letto = leggiModulo(dati, schemaIncarico);
  if (!letto.ok) return letto.stato;
  const d = letto.dati;
  let avviso: string | null;
  try {
    ({ avviso } = await modificaIncarico(utente, d.id, {
      dataFirma: d.dataFirma ?? null,
      budgetLavori: d.budgetLavori ?? null,
      prezzoVendita: d.prezzoVendita ?? null,
      scomputo: d.scomputo ?? 0,
      feeConcordata: d.feeConcordata ?? null,
      cantiereId: d.cantiereId ?? null,
      contrattoId: d.contrattoId ?? null,
      note: d.note ?? null,
    }));
  } catch (errore) {
    return { messaggio: messaggioDa(errore), valori: letto.valori };
  }
  aggiornaPagine();
  const feeCambiata = (d.feeConcordata ?? null) !== (d.feePrima ?? null);
  await scriviFlash({
    tipo: "successo",
    testo: "Incarico salvato.",
    dettaglio: [avviso, feeCambiata ? "La fee concordata è cambiata: le tranche non cambiano da sole, rifalle dalla scheda." : null].filter(Boolean).join(" ") || undefined,
  });
  redirect(paginaIncarico(d.id));
}

const schemaFirma = z
  .object({
    id: campo.id({ obbligatorio: "Incarico mancante: riapri la scheda e riprova." }),
    dataFirma: campo.data({ obbligatorio: "Scrivi la data della firma." }),
  })
  .superRefine((d, ctx) => {
    if (d.dataFirma > oggi()) ctx.addIssue({ code: "custom", path: ["dataFirma"], message: "La data della firma non può essere nel futuro." });
  });

/** Firmato: l'incarico diventa attivo (da qui il cliente lo vede) e la trattativa va avanti. */
export async function firmaIncaricoAzione(dati: FormData): Promise<void> {
  const utente = await richiediInterno();
  await comando(dati, schemaFirma, paginaIncarico(dati.get("id")), async (d) => {
    const { cliente } = await cambiaStatoIncaricoDi(utente, d.id, "attivo", d.dataFirma);
    return {
      testo: "Incarico firmato: ora è attivo.",
      dettaglio: cliente ? `La trattativa del cliente passa a «${NOMI_STATI_CLIENTE[cliente]}».` : undefined,
    };
  });
}

const schemaStatoIncarico = z.object({
  id: campo.id({ obbligatorio: "Incarico mancante: riapri la scheda e riprova." }),
  stato: campo.scelta(STATI_INCARICO, { obbligatorio: "Scegli il nuovo stato." }),
});

export async function cambiaStatoIncaricoAzione(dati: FormData): Promise<void> {
  const utente = await richiediInterno();
  await comando(dati, schemaStatoIncarico, paginaIncarico(dati.get("id")), async (d) => {
    await cambiaStatoIncaricoDi(utente, d.id, d.stato);
    return `L'incarico ora è «${NOMI_STATI_INCARICO[d.stato]}».`;
  });
}

/** Cancella un incarico in bozza: l'offerta accettata torna senza incarico. */
export async function eliminaIncaricoAzione(dati: FormData): Promise<void> {
  const utente = await richiediInterno();
  let dopo = "/renovation/incarichi";
  await comando(
    dati,
    schemaId,
    paginaIncarico(dati.get("id")),
    async (d) => {
      const esito = await eliminaIncarico(utente, d.id);
      dopo = esito.offertaId ? paginaOfferta(esito.offertaId) : paginaCliente(esito.clienteId);
      return { testo: "Incarico cancellato.", dettaglio: esito.offertaId ? "L'offerta accettata è di nuovo senza incarico." : undefined };
    },
    () => dopo,
  );
}

/** Rifà le tranche dalla fee concordata con le frazioni del listino. */
export async function ricalcolaTrancheAzione(dati: FormData): Promise<void> {
  const utente = await richiediInterno();
  await comando(dati, schemaId, paginaIncarico(dati.get("id"), "tranche"), async (d) => {
    const { quante } = await ricalcolaTranche(utente, d.id);
    return quante === 1 ? "Tranche rifatta dalla fee concordata." : `Tranche rifatte dalla fee concordata: ${quante}.`;
  });
}

// ─── Tranche ──────────────────────────────────────────────────────────────────────────────────

const schemaTranche = z.object({
  incaricoId: campo.id({ obbligatorio: "Incarico mancante: riapri la scheda e riprova." }),
  trancheId: campo.id(),
  descrizione: campo.testo({ obbligatorio: "Scrivi quando si paga, per esempio «Alla firma».", massimo: 200 }),
  importo: campo.importo({ obbligatorio: "Scrivi l'importo della tranche, IVA esclusa.", minimo: 0.01 }),
  scadenza: campo.data(),
});

/** Una tranche nuova (la prossima per numero) o la modifica di una che c'è. */
export async function salvaTrancheAzione(_prima: StatoAzione, dati: FormData): Promise<StatoAzione> {
  const utente = await richiediInterno();
  const letto = leggiModulo(dati, schemaTranche);
  if (!letto.ok) return letto.stato;
  const d = letto.dati;
  let numero: number;
  try {
    ({ numero } = await salvaTranche(utente, d.incaricoId, d.trancheId ?? null, { descrizione: d.descrizione, importo: d.importo, scadenza: d.scadenza ?? null }));
  } catch (errore) {
    return { messaggio: messaggioDa(errore), valori: letto.valori };
  }
  aggiornaPagine();
  await scriviFlash({ tipo: "successo", testo: d.trancheId ? `Tranche ${numero} salvata.` : `Tranche ${numero} aggiunta.` });
  redirect(paginaIncarico(d.incaricoId, "tranche"));
}

const schemaStatoTranche = z.object({
  id: campo.id({ obbligatorio: "Tranche mancante: riapri la scheda e riprova." }),
  stato: campo.scelta(STATI_TRANCHE, { obbligatorio: "Scegli il nuovo stato." }),
});

export async function cambiaStatoTrancheAzione(dati: FormData): Promise<void> {
  const utente = await richiediInterno();
  await comando(dati, schemaStatoTranche, paginaIncarico(dati.get("incaricoId"), "tranche"), async (d) => {
    const { numero } = await cambiaStatoTrancheDi(utente, d.id, d.stato);
    return `Tranche ${numero}: «${NOMI_STATI_TRANCHE[d.stato]}».`;
  });
}

export async function eliminaTrancheAzione(dati: FormData): Promise<void> {
  const utente = await richiediInterno();
  await comando(dati, schemaId, paginaIncarico(dati.get("incaricoId"), "tranche"), async (d) => {
    const { numero } = await eliminaTranche(utente, d.id);
    return { testo: `Tranche ${numero} cancellata.`, dettaglio: "Le altre tengono il loro numero; controlla che sommino alla fee concordata." };
  });
}
