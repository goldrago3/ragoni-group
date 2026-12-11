// Il menu interno del gestionale: sezioni, voci e chi vede che cosa.
// È solo l'interfaccia: i permessi veri li controllano il server e le policy del database.
// Investitori e clienti non usano il guscio interno: hanno l'area riservata (src/ui/area).
import type { NomeIcona } from "./icone";

export const RUOLI = ["amministratore", "socio", "collaboratore", "investitore", "cliente"] as const;
export type Ruolo = (typeof RUOLI)[number];

export const NOMI_RUOLI: Record<Ruolo, string> = {
  amministratore: "Amministratore",
  socio: "Socio",
  collaboratore: "Collaboratore",
  investitore: "Investitore",
  cliente: "Cliente",
};

/** Indirizzi fissi del guscio, fuori dal menu. */
export const PERCORSI_GUSCIO = {
  cerca: "/cerca",
  sicurezza: "/sicurezza",
  esci: "/esci",
} as const;

export interface VoceMenu {
  etichetta: string;
  /** Nome corto per la barra rapida del telefono. */
  breve?: string;
  href: string;
  /** Chi vede la voce. */
  ruoli: readonly Ruolo[];
  /** Chi la vede ma non può modificare (il socio sui Parametri). */
  soloLettura?: readonly Ruolo[];
  icona?: NomeIcona;
}

export interface SezioneMenu {
  titolo: string;
  voci: readonly VoceMenu[];
}

const SOCI = ["amministratore", "socio"] as const;
const CANTIERE = ["amministratore", "socio", "collaboratore"] as const;
const SOLO_AMMINISTRATORE = ["amministratore"] as const;

/** Tutte le sezioni nell'ordine del menu. Una sezione con una voce sola è un collegamento diretto. */
export const NAVIGAZIONE: readonly SezioneMenu[] = [
  { titolo: "Cruscotto", voci: [{ etichetta: "Cruscotto", href: "/", ruoli: SOCI, icona: "cruscotto" }] },
  {
    titolo: "Mercato libero",
    voci: [
      { etichetta: "Pipeline", href: "/mercato", ruoli: SOCI, icona: "mercato" },
      { etichetta: "Chiamate", href: "/mercato/chiamate", ruoli: SOCI },
      { etichetta: "Archivio", href: "/mercato/archivio", ruoli: SOCI },
    ],
  },
  {
    titolo: "Aste",
    voci: [
      { etichetta: "Lotti vivi", breve: "Aste", href: "/aste", ruoli: SOCI, icona: "aste" },
      { etichetta: "Censimento", href: "/aste/censimento", ruoli: SOCI },
      { etichetta: "Esiti", href: "/aste/esiti", ruoli: SOCI },
      { etichetta: "Calendario", href: "/aste/calendario", ruoli: SOCI, icona: "calendario" },
    ],
  },
  { titolo: "Operazioni", voci: [{ etichetta: "Operazioni", href: "/operazioni", ruoli: SOCI, icona: "operazioni" }] },
  {
    titolo: "Conti",
    voci: [
      { etichetta: "Calcolo ROI", href: "/conti", ruoli: SOCI },
      { etichetta: "Max veloce", href: "/conti/max-veloce", ruoli: SOCI },
    ],
  },
  {
    titolo: "Cassa",
    voci: [
      { etichetta: "Movimenti", href: "/cassa", ruoli: SOCI, icona: "cassa" },
      { etichetta: "Salvadanai", href: "/cassa/salvadanai", ruoli: SOCI },
      { etichetta: "Quadratura", href: "/cassa/quadratura", ruoli: SOCI },
      { etichetta: "Estratti conto", href: "/cassa/estratti", ruoli: SOCI },
    ],
  },
  {
    titolo: "Investitori",
    voci: [
      { etichetta: "Soci e investitori", href: "/investitori", ruoli: SOCI },
      { etichetta: "Calendario", href: "/investitori/calendario", ruoli: SOCI },
    ],
  },
  {
    titolo: "Ragoni Renovation",
    voci: [
      { etichetta: "Clienti", href: "/renovation", ruoli: SOCI },
      { etichetta: "Offerte", href: "/renovation/offerte", ruoli: SOCI },
      { etichetta: "Incarichi", href: "/renovation/incarichi", ruoli: SOCI },
      { etichetta: "Listino", href: "/renovation/listino", ruoli: SOCI },
    ],
  },
  {
    titolo: "Cantieri",
    voci: [
      { etichetta: "Cantieri", href: "/cantieri", ruoli: CANTIERE, icona: "cantieri" },
      // Solo interni: ha i prezzi di tutte le imprese, anche concorrenti (RLS prezziario_interni).
      { etichetta: "Prezziario", href: "/cantieri/prezziario", ruoli: SOCI, icona: "documenti" },
    ],
  },
  {
    titolo: "Documenti",
    voci: [
      // Anche ai collaboratori: la pagina (e la RLS) mostra loro solo i documenti dei loro cantieri.
      // Fatture e scadenze no: importi e controparti di tutta la società.
      { etichetta: "Archivio", href: "/documenti", ruoli: CANTIERE, icona: "documenti" },
      { etichetta: "Fatture", href: "/fatture", ruoli: SOCI },
      { etichetta: "Scadenze", href: "/scadenze", ruoli: SOCI, icona: "calendario" },
    ],
  },
  { titolo: "Rubrica", voci: [{ etichetta: "Rubrica", href: "/rubrica", ruoli: SOCI, icona: "utente" }] },
  { titolo: "Sopralluogo", voci: [{ etichetta: "Sopralluogo", href: "/sopralluogo", ruoli: SOCI, icona: "sopralluogo" }] },
  { titolo: "Importa", voci: [{ etichetta: "Importa", href: "/importa", ruoli: SOCI, icona: "carica" }] },
  {
    titolo: "Sito",
    voci: [
      { etichetta: "Richieste", href: "/sito/richieste", ruoli: SOCI },
      { etichetta: "Iscritti", href: "/sito/iscritti", ruoli: SOCI },
      { etichetta: "Immobili", href: "/sito/immobili", ruoli: SOCI },
      { etichetta: "Progetti", href: "/sito/progetti", ruoli: SOCI },
    ],
  },
  {
    titolo: "Impostazioni",
    voci: [
      { etichetta: "Parametri", href: "/impostazioni/parametri", ruoli: SOCI, soloLettura: ["socio"] },
      { etichetta: "Utenti e inviti", href: "/impostazioni/utenti", ruoli: SOLO_AMMINISTRATORE },
      { etichetta: "Token MCP", href: "/impostazioni/token", ruoli: SOCI },
      { etichetta: "Registro attività", href: "/impostazioni/registro", ruoli: SOCI },
      { etichetta: "Privacy", href: "/impostazioni/privacy", ruoli: SOCI },
      { etichetta: "Chiavi di cifratura", href: "/impostazioni/chiavi", ruoli: SOLO_AMMINISTRATORE },
    ],
  },
];

/** Una voce come la vede un ruolo: niente elenco dei ruoli, solo ciò che serve per disegnarla. */
export interface VoceVisibile {
  etichetta: string;
  breve: string;
  href: string;
  icona?: NomeIcona;
  /** Vista sì, modifica no. */
  soloLettura: boolean;
}

export interface SezioneVisibile {
  titolo: string;
  voci: VoceVisibile[];
}

/** Le sezioni e le voci che un ruolo vede nel guscio interno. Investitori e clienti: nessuna. */
export function vociPerRuolo(ruolo: Ruolo): SezioneVisibile[] {
  return NAVIGAZIONE.map((sezione) => ({
    titolo: sezione.titolo,
    voci: sezione.voci
      .filter((voce) => voce.ruoli.includes(ruolo))
      .map((voce) => ({
        etichetta: voce.etichetta,
        breve: voce.breve ?? voce.etichetta,
        href: voce.href,
        ...(voce.icona ? { icona: voce.icona } : {}),
        soloLettura: voce.soloLettura?.includes(ruolo) ?? false,
      })),
  })).filter((sezione) => sezione.voci.length > 0);
}

/** Le voci della barra in basso sul telefono, in quest'ordine, se il ruolo le vede (al massimo 4). */
const PREFERITE_TELEFONO = ["/", "/mercato", "/aste", "/sopralluogo", "/cantieri", "/cantieri/prezziario"];

export function vociRapide(ruolo: Ruolo): VoceVisibile[] {
  const visibili = vociPerRuolo(ruolo).flatMap((sezione) => sezione.voci);
  return PREFERITE_TELEFONO.flatMap((href) => visibili.filter((voce) => voce.href === href)).slice(0, 4);
}

/**
 * La voce del menu da segnare come aperta per un indirizzo: quella con l'inizio più lungo in comune.
 * «/mercato/ML-031» accende Pipeline (/mercato), «/mercato/chiamate» accende Chiamate.
 * La home «/» si accende solo da sola.
 */
export function voceAttiva(percorso: string, sezioni: readonly { voci: readonly { href: string }[] }[]): string | null {
  const pulito = percorso.length > 1 ? percorso.replace(/\/+$/, "") : percorso;
  let migliore: string | null = null;
  for (const sezione of sezioni) {
    for (const { href } of sezione.voci) {
      const corrisponde = href === "/" ? pulito === "/" : pulito === href || pulito.startsWith(`${href}/`);
      if (corrisponde && (migliore === null || href.length > migliore.length)) migliore = href;
    }
  }
  return migliore;
}

/** Le iniziali per il riquadro dell'utente: «Luca Ragoni» → «LR». */
export function iniziali(nome: string): string {
  const parole = nome.trim().split(/\s+/).filter(Boolean);
  const prima = parole[0]?.charAt(0) ?? "";
  const ultima = parole.length > 1 ? (parole[parole.length - 1]?.charAt(0) ?? "") : "";
  return (prima + ultima).toLocaleUpperCase("it-IT");
}
