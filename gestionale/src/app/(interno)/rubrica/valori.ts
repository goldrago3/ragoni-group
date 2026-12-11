// Le regole pure della rubrica, senza server né JSX: categorie, tipi e ruoli (gli stessi valori
// dei vincoli del database, provati in test/db/moduli/rubrica.test.ts), i recapiti che diventano
// collegamenti (il telefono lo fa _parti/valori.ts per tutto il gestionale; qui email, WhatsApp
// e siti), la partita IVA, e i collegamenti che nascono dai dati degli altri moduli. Le usano le
// pagine, i moduli nel browser, il file server e le prove (valori.test.ts).

// ---------------------------------------------------------------------------------------------
// Categorie, tipi, ruoli

/** Le categorie, nell'ordine in cui si mostrano: prima quelle con cui si lavora ogni giorno. */
export const CATEGORIE = [
  "investitore",
  "agente",
  "impresa",
  "impiantista",
  "tecnico",
  "professionista",
  "cliente",
  "venditore",
  "delegato",
  "custode",
  "notaio",
  "fornitore",
  "partner",
  "socio",
  "altro",
] as const;
export type Categoria = (typeof CATEGORIE)[number];

export const NOMI_CATEGORIE: Record<Categoria, string> = {
  investitore: "Investitore",
  agente: "Agente immobiliare",
  impresa: "Impresa",
  impiantista: "Impiantista",
  tecnico: "Tecnico",
  professionista: "Professionista",
  cliente: "Cliente",
  venditore: "Venditore privato",
  delegato: "Delegato alla vendita",
  custode: "Custode giudiziario",
  notaio: "Notaio",
  fornitore: "Fornitore",
  partner: "Partner",
  socio: "Socio",
  altro: "Altro",
};

export const PLURALI_CATEGORIE: Record<Categoria, string> = {
  investitore: "Investitori",
  agente: "Agenti immobiliari",
  impresa: "Imprese",
  impiantista: "Impiantisti",
  tecnico: "Tecnici",
  professionista: "Professionisti",
  cliente: "Clienti",
  venditore: "Venditori privati",
  delegato: "Delegati alla vendita",
  custode: "Custodi giudiziari",
  notaio: "Notai",
  fornitore: "Fornitori",
  partner: "Partner",
  socio: "Soci",
  altro: "Altri",
};

/** Una riga sotto le categorie meno ovvie, nel modulo. */
export const AIUTI_CATEGORIE: Partial<Record<Categoria, string>> = {
  agente: "Agenzie e agenti degli annunci",
  tecnico: "Geometri, architetti, ingegneri",
  professionista: "Commercialisti, avvocati, consulenti",
  cliente: "Clienti di Ragoni Renovation",
  venditore: "Proprietari che vendono senza agenzia",
  delegato: "Professionisti delegati delle aste",
  custode: "Custodi degli immobili all'asta",
  partner: "Chi ci segnala clienti",
  socio: "Soci di Ragoni Group",
};

export function eCategoria(valore: string): valore is Categoria {
  return (CATEGORIE as readonly string[]).includes(valore);
}

/** Le categorie note di un contatto, nell'ordine della rubrica e senza ripetizioni. */
export function categorieInOrdine(categorie: readonly string[]): Categoria[] {
  return CATEGORIE.filter((c) => categorie.includes(c));
}

/** Le categorie in chiaro: «Agente immobiliare, Venditore privato». Vuoto se non ne ha. */
export function nomiCategorie(categorie: readonly string[]): string {
  return categorieInOrdine(categorie)
    .map((c) => NOMI_CATEGORIE[c])
    .join(", ");
}

export const TIPI_CONTATTO = ["persona", "societa"] as const;
export type TipoContatto = (typeof TIPI_CONTATTO)[number];
export const NOMI_TIPI_CONTATTO: Record<TipoContatto, string> = { persona: "Persona", societa: "Società" };

/** I contatti dello storico: le prime quattro sono quelle che si segnano dal telefono. */
export const TIPI_STORICO = ["chiamata", "messaggio", "email", "incontro", "sopralluogo", "nota"] as const;
export type TipoStorico = (typeof TIPI_STORICO)[number];
export const NOMI_TIPI_STORICO: Record<TipoStorico, string> = {
  chiamata: "Chiamata",
  messaggio: "Messaggio",
  email: "Email",
  incontro: "Incontro",
  sopralluogo: "Sopralluogo",
  nota: "Nota",
};

/** I ruoli di un collegamento scritto a mano (tabella collegamenti). */
export const RUOLI_COLLEGAMENTO = [
  "agente",
  "venditore",
  "proprietario",
  "delegato",
  "custode",
  "notaio",
  "impresa",
  "impiantista",
  "tecnico",
  "direttore_lavori",
  "investitore",
  "acquirente",
  "cliente",
  "partner",
  "altro",
] as const;
export type RuoloCollegamento = (typeof RUOLI_COLLEGAMENTO)[number];
export const NOMI_RUOLI_COLLEGAMENTO: Record<RuoloCollegamento, string> = {
  agente: "Agente",
  venditore: "Venditore",
  proprietario: "Proprietario",
  delegato: "Delegato alla vendita",
  custode: "Custode",
  notaio: "Notaio",
  impresa: "Impresa",
  impiantista: "Impiantista",
  tecnico: "Tecnico",
  direttore_lavori: "Direttore dei lavori",
  investitore: "Investitore",
  acquirente: "Acquirente",
  cliente: "Cliente",
  partner: "Partner",
  altro: "Altro",
};

const RUOLO_DA_CATEGORIA: Partial<Record<Categoria, RuoloCollegamento>> = {
  investitore: "investitore",
  agente: "agente",
  impresa: "impresa",
  impiantista: "impiantista",
  tecnico: "tecnico",
  cliente: "cliente",
  venditore: "venditore",
  delegato: "delegato",
  custode: "custode",
  notaio: "notaio",
  partner: "partner",
  socio: "investitore",
};

/** Il ruolo da proporre per un collegamento nuovo: quello della prima categoria che ne ha uno. */
export function ruoloSuggerito(categorie: readonly string[]): RuoloCollegamento | undefined {
  for (const categoria of categorieInOrdine(categorie)) {
    const ruolo = RUOLO_DA_CATEGORIA[categoria];
    if (ruolo) return ruolo;
  }
  return undefined;
}

/** Che cosa si vede nell'elenco: la rubrica di lavoro, gli archiviati o tutti. */
export const STATI_ELENCO = ["attivi", "archiviati", "tutti"] as const;
export type StatoElenco = (typeof STATI_ELENCO)[number];
export const NOMI_STATI_ELENCO: Record<StatoElenco, string> = { attivi: "In rubrica", archiviati: "Archiviati", tutti: "Tutti" };

// ---------------------------------------------------------------------------------------------
// Immobili, operazioni e cantieri a cui si lega una persona (collegamenti, storico)

export const TIPI_RIFERIMENTO = ["bene", "operazione", "cantiere"] as const;
export type TipoRiferimento = (typeof TIPI_RIFERIMENTO)[number];
export const NOMI_RIFERIMENTI: Record<TipoRiferimento, string> = { bene: "Immobile", operazione: "Operazione", cantiere: "Cantiere" };
export const PLURALI_RIFERIMENTI: Record<TipoRiferimento, string> = { bene: "Immobili", operazione: "Operazioni", cantiere: "Cantieri" };

export interface Riferimento {
  tipo: TipoRiferimento;
  id: string;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** L'id di una riga (uuid), per gli indirizzi /rubrica/[id] e i parametri ?contatto=. */
export function eId(valore: string | null | undefined): valore is string {
  return typeof valore === "string" && UUID.test(valore);
}

/** Il valore di un'opzione del modulo: «bene:<id>», «operazione:<id>», «cantiere:<id>». */
export function scriviRiferimento(tipo: TipoRiferimento, id: string): string {
  return `${tipo}:${id}`;
}

/** Il contrario di scriviRiferimento; null se il valore non è uno dei tre tipi con un id valido. */
export function leggiRiferimento(valore: string | null | undefined): Riferimento | null {
  if (!valore) return null;
  const parti = valore.trim().split(":");
  if (parti.length !== 2) return null;
  const [tipo, id] = parti;
  const trovato = TIPI_RIFERIMENTO.find((t) => t === tipo);
  if (!trovato || !id || !UUID.test(id)) return null;
  return { tipo: trovato, id: id.toLowerCase() };
}

// ---------------------------------------------------------------------------------------------
// Recapiti che diventano collegamenti

/**
 * WhatsApp (wa.me) solo per un numero che lo può avere: un cellulare italiano (anche scritto senza
 * +39) o un numero con il prefisso internazionale. Un fisso italiano, un numero con lettere
 * («int. 2») o due numeri nello stesso campo non danno il link: meglio nessun link che una chat
 * con la persona sbagliata.
 */
export function collegamentoWhatsApp(telefono: string | null | undefined): string | null {
  if (!telefono) return null;
  const compatto = telefono.trim().replace(/[\s().\-/]/g, "");
  if (!/^\+?\d+$/.test(compatto)) return null;
  let cifre: string;
  if (compatto.startsWith("+")) cifre = compatto.slice(1);
  else if (compatto.startsWith("00")) cifre = compatto.slice(2);
  else if (/^3\d{8,9}$/.test(compatto)) cifre = `39${compatto}`;
  else return null;
  if (cifre.length < 8 || cifre.length > 15 || cifre.startsWith("0")) return null;
  // Con il +39 solo i cellulari (3…): i fissi italiani non hanno WhatsApp.
  if (cifre.startsWith("39") && !/^393\d{8,9}$/.test(cifre)) return null;
  return `https://wa.me/${cifre}`;
}

const EMAIL = /^[a-z0-9._+'-]+@[a-z0-9-]+(\.[a-z0-9-]+)*\.[a-z]{2,}$/i;

/** L'email come collegamento mailto:, null se non sembra un'email (niente «?» o «&» che cambiano il link). */
export function collegamentoEmail(email: string | null | undefined): string | null {
  const pulita = email?.trim();
  if (!pulita || !EMAIL.test(pulita)) return null;
  return `mailto:${pulita}`;
}

/**
 * Un sito o un profilo (sito, LinkedIn) come collegamento esterno: solo http e https. «www.esempio.it»
 * diventa «https://www.esempio.it»; un testo che non è un indirizzo (un nome utente, due parole)
 * resta testo.
 */
export function collegamentoWeb(testo: string | null | undefined): string | null {
  const pulito = testo?.trim();
  if (!pulito || /\s/.test(pulito)) return null;
  let indirizzo: string;
  if (/^https?:\/\//i.test(pulito)) indirizzo = pulito;
  else if (/^[a-z0-9-]+(\.[a-z0-9-]+)+(:\d+)?([/?#]\S*)?$/i.test(pulito)) indirizzo = `https://${pulito}`;
  else return null;
  try {
    const url = new URL(indirizzo);
    return url.protocol === "http:" || url.protocol === "https:" ? url.href : null;
  } catch {
    return null;
  }
}

/** Il sito da leggere: senza https://, www. e la barra finale («esempio.it/chi-siamo»). */
export function sitoDaLeggere(testo: string): string {
  return testo
    .trim()
    .replace(/^https?:\/\//i, "")
    .replace(/^www\./i, "")
    .replace(/\/$/, "");
}

/** Prima di salvare: un sito scritto senza https:// lo prende (il campo vuole un indirizzo completo). */
export function normalizzaSito(testo: string): string {
  const pulito = testo.trim();
  if (pulito === "" || /^[a-z][a-z0-9+.-]*:/i.test(pulito)) return pulito;
  return `https://${pulito}`;
}

// ---------------------------------------------------------------------------------------------
// Dati fiscali e indirizzo

/** La partita IVA come la scrive una persona («IT 012 345 678 90») ridotta alle 11 cifre. */
export function pulisciPartitaIva(testo: string): string {
  return testo.replace(/[\s.\-]/g, "").replace(/^IT/i, "");
}

/** Partita IVA italiana: 11 cifre e la cifra di controllo giusta (la regola dell'Agenzia delle Entrate). */
export function partitaIvaValida(partitaIva: string): boolean {
  if (!/^\d{11}$/.test(partitaIva)) return false;
  let somma = 0;
  for (let i = 0; i < 11; i++) {
    let cifra = Number(partitaIva[i]);
    if (i % 2 === 1) {
      cifra *= 2;
      if (cifra > 9) cifra -= 9;
    }
    somma += cifra;
  }
  return somma % 10 === 0;
}

/** L'IBAN a gruppi di quattro, come sulla carta: «IT60 X054 2811 1010 0000 0123 456». */
export function ibanAGruppi(iban: string): string {
  return (
    iban
      .replace(/\s+/g, "")
      .toUpperCase()
      .match(/.{1,4}/g)
      ?.join(" ") ?? ""
  );
}

/** I puntini al posto di un dato riservato che c'è ma non si mostra. */
export const MASCHERA = "••••••••";

/** L'IBAN mascherato: si riconosce dalle ultime quattro cifre, quando chi guarda le può vedere. */
export function mascheraIban(finale: string | null | undefined): string {
  return finale ? `•••• •••• ${finale}` : MASCHERA;
}

export interface Indirizzo {
  indirizzo: string | null;
  cap: string | null;
  comune: string | null;
  provincia: string | null;
  nazione: string | null;
}

/** «Via delle Prove 1, 09100 Città Esempio (CA)», con la nazione se non è l'Italia; null se manca tutto. */
export function indirizzoCompleto(d: Indirizzo): string | null {
  const provincia = d.provincia?.trim() ? `(${d.provincia.trim()})` : null;
  const luogo = [d.cap?.trim(), d.comune?.trim(), provincia].filter(Boolean).join(" ");
  const nazione = d.nazione && d.nazione !== "IT" ? d.nazione : null;
  const parti = [d.indirizzo?.trim(), luogo, nazione].filter((p): p is string => Boolean(p));
  return parti.length > 0 ? parti.join(", ") : null;
}

/** Un valore del database da leggere: «da_chiamare» → «Da chiamare». */
export function umano(valore: string): string {
  const testo = valore.replaceAll("_", " ").trim();
  return testo.charAt(0).toUpperCase() + testo.slice(1);
}

// ---------------------------------------------------------------------------------------------
// Collegamenti che nascono dai dati degli altri moduli

export const ORIGINI = [
  "annuncio",
  "lotto_delegato",
  "lotto_custode",
  "posizione",
  "cantiere_cliente",
  "cantiere_assegnato",
  "cliente_renovation",
  "partner_renovation",
  "incarico",
  "preventivo",
  "sal",
  "pagamento",
  "unita",
  "gate",
  "attivita",
  "checklist",
  "movimento",
  "salvadanaio",
  "variante",
  "prezzo",
] as const;
export type Origine = (typeof ORIGINI)[number];

/** Come la persona compare in quel dato, detto da chi legge la scheda. */
export const NOMI_ORIGINI: Record<Origine, string> = {
  annuncio: "Contatto dell'annuncio",
  lotto_delegato: "Delegato alla vendita del lotto",
  lotto_custode: "Custode del lotto",
  posizione: "Capitale nell'operazione",
  cantiere_cliente: "Committente del cantiere",
  cantiere_assegnato: "Lavora nel cantiere",
  cliente_renovation: "Cliente di Ragoni Renovation",
  partner_renovation: "Ha segnalato un cliente Renovation",
  incarico: "Incarico Renovation",
  preventivo: "Preventivo",
  sal: "Stati di avanzamento (SAL)",
  pagamento: "Pagamenti",
  unita: "Acquirente di un'unità",
  gate: "Responsabile di un passaggio",
  attivita: "Responsabile di un'attività",
  checklist: "Fornisce un documento della check list",
  movimento: "Movimenti di cassa",
  salvadanaio: "Salvadanaio",
  variante: "Variante",
  prezzo: "Prezzi praticati",
};

export interface Derivato {
  origine: Origine;
  rif_tipo: TipoRiferimento | "contatto" | null;
  rif_id: string | null;
  riga_id: string | null;
  dettaglio: string | null;
  quanti: number;
}

/** La riga in parole: «Lavora nel cantiere come direttore lavori», «3 SAL», «Preventivo n. 12». */
export function descriviDerivato(d: Pick<Derivato, "origine" | "dettaglio" | "quanti">): string {
  const nome = NOMI_ORIGINI[d.origine];
  switch (d.origine) {
    case "sal":
      return `${d.quanti} SAL`;
    case "pagamento":
      return d.quanti === 1 ? "1 pagamento" : `${d.quanti} pagamenti`;
    case "movimento": {
      // Il nome del salvadanaio c'è solo quando non è quello di un'operazione (che sta in «Dove»).
      const quanti = d.quanti === 1 ? "1 movimento di cassa" : `${d.quanti} movimenti di cassa`;
      return d.dettaglio ? `${quanti} nel salvadanaio ${d.dettaglio}` : quanti;
    }
    case "prezzo":
      return d.quanti === 1 ? "1 prezzo praticato" : `${d.quanti} prezzi praticati`;
    case "salvadanaio":
      return d.dettaglio ? `${nome}: ${d.dettaglio}` : nome;
    case "cantiere_assegnato":
      return d.dettaglio ? `${nome} come ${umano(d.dettaglio).toLowerCase()}` : nome;
    case "preventivo":
    case "variante":
      return d.dettaglio ? `${nome} n. ${d.dettaglio}` : nome;
    case "posizione":
    case "cliente_renovation":
    case "partner_renovation":
    case "incarico":
      return d.dettaglio ? `${nome}: ${umano(d.dettaglio).toLowerCase()}` : nome;
    case "unita":
    case "gate":
    case "attivita":
    case "checklist":
      return d.dettaglio ? `${nome}: ${umano(d.dettaglio)}` : nome;
    default:
      return nome;
  }
}

/**
 * Dove porta una riga derivata quando la pagina giusta non è la scheda dell'immobile,
 * dell'operazione o del cantiere: il lotto all'asta, la posizione dell'investitore, la parte del
 * cantiere (preventivi, SAL, pagamenti, varianti), la cassa dell'operazione o il salvadanaio, il
 * prezziario filtrato sull'impresa (`contattoId`, la persona della scheda), la scheda del cliente di
 * Ragoni Renovation (anche dal partner che l'ha segnalato) e quella dell'incarico. null = la scheda
 * del riferimento (indirizzoDi), se c'è.
 */
export function percorsoDerivato(d: Pick<Derivato, "origine" | "rif_tipo" | "rif_id" | "riga_id">, contattoId?: string): string | null {
  switch (d.origine) {
    case "lotto_delegato":
    case "lotto_custode":
      return d.riga_id ? `/aste/${d.riga_id}` : null;
    case "posizione":
      return d.riga_id ? `/investitori/posizioni/${d.riga_id}` : null;
    case "preventivo":
      return d.rif_tipo === "cantiere" && d.rif_id ? `/cantieri/${d.rif_id}/preventivi` : null;
    case "sal":
      return d.rif_tipo === "cantiere" && d.rif_id ? `/cantieri/${d.rif_id}/sal` : null;
    case "pagamento":
      return d.rif_tipo === "cantiere" && d.rif_id ? `/cantieri/${d.rif_id}/pagamenti` : null;
    case "variante":
      return d.rif_tipo === "cantiere" && d.rif_id && d.riga_id ? `/cantieri/${d.rif_id}/varianti/${d.riga_id}` : null;
    case "movimento":
      if (d.rif_tipo === "operazione" && d.rif_id) return `/operazioni/${d.rif_id}/cassa`;
      return d.riga_id ? `/cassa/salvadanai/${d.riga_id}` : null;
    case "salvadanaio":
      return d.riga_id ? `/cassa/salvadanai/${d.riga_id}` : null;
    case "prezzo":
      return contattoId ? `/cantieri/prezziario?impresa=${encodeURIComponent(contattoId)}` : "/cantieri/prezziario";
    // riga_id è la scheda del cliente (clienti_renovation.id) in tutte e due: per il partner è il
    // cliente che ha segnalato, non la sua scheda in rubrica (che è rif_id).
    case "cliente_renovation":
    case "partner_renovation":
      return d.riga_id ? `/renovation/clienti/${d.riga_id}` : null;
    // Non il cantiere (rif_id): la riga è l'incarico, con fee e tranche.
    case "incarico":
      return d.riga_id ? `/renovation/incarichi/${d.riga_id}` : null;
    default:
      return null;
  }
}

// ---------------------------------------------------------------------------------------------
// Storico

/** «AAAA-MM-GGTHH:MM» del campo data e ora (ora di Roma, come la scrive chi usa il gestionale). */
export const DATA_ORA = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2})?$/;

/** Che cosa scrivere nel messaggio dopo aver aggiunto una voce: «Chiamata aggiunta allo storico.» */
export function confermaVoce(tipo: TipoStorico): string {
  const femminile = tipo === "chiamata" || tipo === "email" || tipo === "nota";
  return `${NOMI_TIPI_STORICO[tipo]} ${femminile ? "aggiunta" : "aggiunto"} allo storico.`;
}
