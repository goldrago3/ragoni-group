// I testi della privacy in BOZZA: il registro delle attività di trattamento (art. 30 del GDPR) e le
// informative per investitori e clienti Renovation (artt. 13 e 14). Sono proposte da far rivedere
// all'avvocato: nella pagina portano sempre il segno BOZZA e non vanno mandate a nessuno così come
// sono. Titolare e tempi di conservazione non sono scritti qui: vengono dai parametri in vigore
// (gruppi «societa» e «conservazione»), così un cambio dei parametri cambia anche i testi.
import { durata, type TempiConservazione } from "./valori";

type Oggetto = Record<string, unknown>;

function eOggetto(valore: unknown): valore is Oggetto {
  return typeof valore === "object" && valore !== null && !Array.isArray(valore);
}

function testo(valore: unknown): string | null {
  return typeof valore === "string" && valore.trim() !== "" ? valore.trim() : null;
}

export interface Titolare {
  denominazione: string | null;
  partitaIva: string | null;
  /** «Via dell'Esempio 1, 09100 Cagliari (CA)» */
  sede: string | null;
  email: string | null;
}

/** Il titolare del trattamento dai dati di una delle due società (parametro «societa»). */
export function titolareDa(valore: unknown, societa: "group" | "renovation"): Titolare {
  const dati = eOggetto(valore) && eOggetto(valore[societa]) ? valore[societa] : {};
  const sede = eOggetto(dati.sede) ? dati.sede : {};
  const contatti = eOggetto(dati.contatti) ? dati.contatti : {};
  const via = [testo(sede.indirizzo), testo(sede.numeroCivico)].filter(Boolean).join(" ");
  const luogo = [testo(sede.cap), testo(sede.comune)].filter(Boolean).join(" ");
  const provincia = testo(sede.provincia);
  const sedeLeggibile = [via, luogo ? `${luogo}${provincia ? ` (${provincia})` : ""}` : ""].filter(Boolean).join(", ");
  return {
    denominazione: testo(dati.denominazione),
    partitaIva: testo(dati.partitaIva),
    sede: sedeLeggibile || null,
    email: testo(contatti.email),
  };
}

/** Al posto di un dato che manca nei parametri: si vede subito che il testo non è finito. */
const DA_COMPLETARE = "[da completare nei parametri]";

function chiE(titolare: Titolare): string {
  const nome = titolare.denominazione ?? DA_COMPLETARE;
  const piva = titolare.partitaIva ? `, partita IVA ${titolare.partitaIva}` : "";
  const sede = titolare.sede ? `, con sede in ${titolare.sede}` : "";
  return `${nome}${piva}${sede}`;
}

export interface Trattamento {
  nome: string;
  titolare: "group" | "renovation" | "entrambe";
  finalita: string;
  base: string;
  interessati: string;
  dati: string;
  destinatari: string;
  conservazione: string;
  misure: string;
}

/** Le misure di sicurezza comuni a tutti i trattamenti del gestionale. */
const MISURE_GESTIONALE =
  "Accesso solo su invito, con password personale e seconda verifica per chi lavora nel gestionale; permessi per ruolo imposti dal database (ognuno vede solo ciò che gli spetta); codice fiscale, IBAN e documenti d'identità cifrati; registro attività in sola aggiunta, con la catena delle impronte.";

/** Il registro delle attività di trattamento (art. 30 del GDPR), in bozza. */
export function registroTrattamenti(tempi: TempiConservazione): Trattamento[] {
  const fatture = durata(tempi.fattureAnni, "anni");
  const documenti = tempi.documentiOperazioneAnni ? durata(tempi.documentiOperazioneAnni, "anni") : null;
  return [
    {
      nome: "Investitori e soci",
      titolare: "group",
      finalita: "Gestire gli investimenti nelle operazioni immobiliari: contratti, versamenti, interessi e utili, rendiconti, area riservata.",
      base: "Esecuzione del contratto (art. 6.1.b); obblighi di legge contabili, fiscali e antiriciclaggio (art. 6.1.c).",
      interessati: "Investitori, soci e loro referenti.",
      dati: "Anagrafici e di contatto, codice fiscale, documento d'identità, IBAN, importi investiti, movimenti e documenti delle operazioni.",
      destinatari: "Commercialista e consulenti, banche, notai, autorità quando la legge lo chiede; fornitori dell'infrastruttura informatica come responsabili del trattamento.",
      conservazione: `Per la durata dell'investimento; poi le scritture contabili per ${fatture}${documenti ? `, i documenti delle operazioni per ${documenti}` : ""}.`,
      misure: MISURE_GESTIONALE,
    },
    {
      nome: "Clienti Ragoni Renovation",
      titolare: "renovation",
      finalita: "Preparare le offerte, gestire incarichi e cantieri, fatturare, dare al cliente l'area riservata del suo cantiere.",
      base: "Misure precontrattuali ed esecuzione del contratto (art. 6.1.b); obblighi di legge, fatturazione elettronica compresa (art. 6.1.c).",
      interessati: "Clienti e potenziali clienti di Ragoni Renovation.",
      dati: "Anagrafici e di contatto, dati fiscali, indirizzo e dati dell'immobile, richieste e preferenze, documenti del cantiere (preventivi, SAL, foto).",
      destinatari:
        "Tecnici, direttore dei lavori e imprese assegnati al cantiere, solo per i dati che servono al lavoro; commercialista; Agenzia delle Entrate tramite il Sistema di Interscambio; fornitori dell'infrastruttura informatica.",
      conservazione: `Per la durata dell'incarico; poi le fatture per ${fatture}${documenti ? `, i documenti del cantiere per ${documenti}` : ""}.`,
      misure: MISURE_GESTIONALE,
    },
    {
      nome: "Fornitori, imprese e professionisti",
      titolare: "entrambe",
      finalita: "Gestire forniture, preventivi, lavori, SAL e pagamenti; assegnare le persone ai cantieri.",
      base: "Esecuzione del contratto (art. 6.1.b); obblighi di legge contabili e fiscali (art. 6.1.c).",
      interessati: "Imprese, tecnici, direttori dei lavori, professionisti e loro referenti.",
      dati: "Anagrafici e di contatto, dati fiscali, IBAN, documenti di lavoro (preventivi, SAL, diario di cantiere).",
      destinatari: "Commercialista, banche, clienti del cantiere per i documenti che li riguardano; fornitori dell'infrastruttura informatica.",
      conservazione: `Per la durata del rapporto; poi le scritture contabili per ${fatture}.`,
      misure: MISURE_GESTIONALE,
    },
    {
      nome: "Rubrica e contatti di lavoro",
      titolare: "entrambe",
      finalita: "Tenere i contatti utili alle operazioni: agenti immobiliari, partner che segnalano immobili, avvocati delegati alle aste, venditori.",
      base: "Legittimo interesse a gestire i rapporti professionali (art. 6.1.f).",
      interessati: "Agenti, partner, delegati, venditori e altri contatti professionali.",
      dati: "Nome, recapiti, azienda e ruolo, storico dei contatti e note di lavoro.",
      destinatari: "Solo chi lavora nel gestionale; fornitori dell'infrastruttura informatica.",
      conservazione: "Finché il contatto serve al lavoro; su richiesta si cancella (Impostazioni › Privacy).",
      misure: MISURE_GESTIONALE,
    },
    {
      nome: "Richieste dal sito e avvisi sugli immobili",
      titolare: "entrambe",
      finalita: "Rispondere a chi scrive dal sito (richiamata, informazioni, proposta di vendita) e mandare gli avvisi sugli immobili a chi si iscrive.",
      base: "Misure precontrattuali chieste dalla persona (art. 6.1.b); consenso per gli avvisi (art. 6.1.a), revocabile in ogni momento.",
      interessati: "Visitatori del sito che scrivono o si iscrivono.",
      dati: "Nome, telefono, email, messaggio, immobile di interesse; impronta non reversibile dell'indirizzo IP contro gli invii automatici.",
      destinatari: "Solo chi lavora nel gestionale; fornitori dell'infrastruttura informatica.",
      conservazione: `Richieste chiuse o spam: ${durata(tempi.richiesteMesi, "mesi")} dall'ultimo aggiornamento; iscritti: ${durata(tempi.iscrittiDisiscrittiMesi, "mesi")} dopo la disiscrizione. Le cancella la pulizia di conservazione del gestionale.`,
      misure: "Moduli protetti contro gli invii automatici; dati leggibili solo da chi lavora nel gestionale; cancellazione alla scadenza con la pulizia di conservazione.",
    },
    {
      nome: "Sicurezza degli accessi e registro attività",
      titolare: "entrambe",
      finalita: "Proteggere gli accessi al gestionale e all'area riservata, fermare i tentativi ripetuti, sapere chi ha cambiato che cosa.",
      base: "Legittimo interesse alla sicurezza dei dati (art. 6.1.f) e obbligo di misure adeguate (art. 32).",
      interessati: "Persone con un accesso al gestionale o all'area riservata.",
      dati: "Email, ruolo, data degli accessi; impronte non reversibili di email e indirizzo IP dei tentativi; registro di modifiche ed eventi.",
      destinatari: "Solo chi lavora nel gestionale; fornitori dell'infrastruttura informatica.",
      conservazione: `Tentativi di accesso: ${durata(tempi.tentativiGiorni, "giorni")}. Registro attività: senza scadenza e senza modifiche possibili; nomi, recapiti, azienda e ruolo, indirizzi, note e dati cifrati delle persone ci sono scritti come «nascosto», gli altri campi (per esempio categorie, partita IVA, date) restano leggibili anche dopo una cancellazione: punto da valutare con l'avvocato.`,
      misure: MISURE_GESTIONALE,
    },
  ];
}

export interface Paragrafo {
  titolo: string;
  testi: string[];
}

function dirittiEContatti(titolare: Titolare): Paragrafo[] {
  const email = titolare.email ?? DA_COMPLETARE;
  return [
    {
      titolo: "I tuoi diritti",
      testi: [
        "Puoi chiedere in ogni momento di vedere i tuoi dati e averne una copia in un formato leggibile da un computer, di correggerli, di cancellarli, di limitarne l'uso o di opporti a un trattamento (artt. 15-22 del GDPR).",
        `Per farlo scrivi a ${email}: rispondiamo entro un mese. Alcuni dati restano finché la legge ci obbliga a tenerli (per esempio le fatture); in quel caso ti diciamo quali e fino a quando.`,
        "Se pensi che trattiamo i tuoi dati in modo non corretto puoi fare reclamo al Garante per la protezione dei dati personali (www.garanteprivacy.it).",
      ],
    },
  ];
}

/** L'informativa per gli investitori (artt. 13 e 14 del GDPR), in bozza. */
export function informativaInvestitori(titolare: Titolare, tempi: TempiConservazione): Paragrafo[] {
  const documenti = tempi.documentiOperazioneAnni ? `, i documenti delle operazioni per ${durata(tempi.documentiOperazioneAnni, "anni")}` : "";
  return [
    {
      titolo: "Chi tratta i tuoi dati",
      testi: [`Il titolare del trattamento è ${chiE(titolare)}. Per ogni domanda sui tuoi dati: ${titolare.email ?? DA_COMPLETARE}.`],
    },
    {
      titolo: "Quali dati",
      testi: [
        "Nome e dati di contatto, codice fiscale, documento d'identità, IBAN, gli importi che investi, i versamenti e i rendimenti, i documenti delle operazioni a cui partecipi.",
      ],
    },
    {
      titolo: "Perché li usiamo",
      testi: [
        "Per gestire il tuo investimento: contratto, versamenti, interessi o utili, rendiconti e area riservata. La base è il contratto che firmi con noi.",
        "Per gli obblighi di legge: contabilità, fisco e antiriciclaggio. La base è l'obbligo di legge.",
        "Senza questi dati non possiamo gestire l'investimento. Non li usiamo per pubblicità e non li vendiamo a nessuno.",
      ],
    },
    {
      titolo: "A chi li comunichiamo",
      testi: [
        "Al commercialista e ai consulenti, alle banche e ai notai quando servono all'operazione, alle autorità quando la legge lo chiede. I fornitori dei servizi informatici che usiamo trattano i dati per nostro conto, con un contratto che li obbliga a proteggerli.",
      ],
    },
    {
      titolo: "Per quanto tempo",
      testi: [`Per tutta la durata dell'investimento. Dopo, le scritture contabili restano per ${durata(tempi.fattureAnni, "anni")}${documenti}, come chiede la legge; il resto si cancella.`],
    },
    {
      titolo: "Come li proteggiamo",
      testi: [
        "Nell'area riservata entri con la tua password e vedi solo le tue posizioni. Codice fiscale, IBAN e documento d'identità sono cifrati; ogni accesso e ogni modifica restano in un registro che nessuno può cambiare.",
      ],
    },
    ...dirittiEContatti(titolare),
  ];
}

/** L'informativa per i clienti di Ragoni Renovation (artt. 13 e 14 del GDPR), in bozza. */
export function informativaClienti(titolare: Titolare, tempi: TempiConservazione): Paragrafo[] {
  const documenti = tempi.documentiOperazioneAnni ? `; i documenti del cantiere per ${durata(tempi.documentiOperazioneAnni, "anni")}` : "";
  return [
    {
      titolo: "Chi tratta i tuoi dati",
      testi: [`Il titolare del trattamento è ${chiE(titolare)}. Per ogni domanda sui tuoi dati: ${titolare.email ?? DA_COMPLETARE}.`],
    },
    {
      titolo: "Quali dati",
      testi: [
        "Nome e dati di contatto, dati fiscali per le fatture, indirizzo e dati della casa, quello che ci chiedi per i lavori, i documenti del cantiere (offerte, preventivi, avanzamento dei lavori, foto).",
      ],
    },
    {
      titolo: "Perché li usiamo",
      testi: [
        "Per prepararti l'offerta che chiedi e, se ci dai l'incarico, per seguire il cantiere, tenerti aggiornato nell'area riservata e fatturare. La base è il contratto, o la tua richiesta prima del contratto.",
        "Per gli obblighi di legge, come la fattura elettronica. La base è l'obbligo di legge.",
        "Senza questi dati non possiamo prepararti l'offerta né seguire i lavori. Non li usiamo per pubblicità senza il tuo consenso.",
      ],
    },
    {
      titolo: "A chi li comunichiamo",
      testi: [
        "Ai tecnici, al direttore dei lavori e alle imprese del tuo cantiere, solo per ciò che serve al lavoro; al commercialista; all'Agenzia delle Entrate attraverso il Sistema di Interscambio delle fatture elettroniche. I fornitori dei servizi informatici che usiamo trattano i dati per nostro conto, con un contratto che li obbliga a proteggerli.",
      ],
    },
    {
      titolo: "Per quanto tempo",
      testi: [`Per la durata dell'incarico. Dopo, le fatture restano per ${durata(tempi.fattureAnni, "anni")}${documenti}, come chiede la legge; il resto si cancella.`],
    },
    {
      titolo: "Come li proteggiamo",
      testi: [
        "Nell'area riservata entri con la tua password e vedi solo il tuo cantiere. Le persone che lavorano al cantiere vedono solo i documenti che servono a loro; ogni accesso e ogni modifica restano in un registro che nessuno può cambiare.",
      ],
    },
    ...dirittiEContatti(titolare),
  ];
}
