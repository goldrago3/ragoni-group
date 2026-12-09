// Le voci dell'area riservata. Investitori e clienti non vedono il gestionale: hanno questo
// menu corto. Le rotte seguono la specifica dell'area investitori (ramo area-riservata,
// design/area-investitori/SPEC.md §4), sotto /area perché /operazioni e /documenti sono già
// pagine interne del gestionale: «/operazioni» della specifica è qui «/area/operazioni».
import type { Lingua } from "@/lib/formato";
import type { NomeIcona } from "../icone";
import { paroleArea, type ChiaveArea } from "./dizionario";

export type RuoloArea = "investitore" | "cliente";

export const PERCORSI_AREA = {
  /** Panoramica dell'investitore; il cliente viene mandato al suo cantiere. */
  riepilogo: "/area",
  operazioni: "/area/operazioni",
  movimenti: "/area/movimenti",
  documenti: "/area/documenti",
  avvisi: "/area/avvisi",
  profilo: "/area/profilo",
  /** Area del cliente di Ragoni Renovation. */
  cantiere: "/area/cantiere",
  pagamenti: "/area/cantiere/pagamenti",
  /** Riepilogo annuale in PDF (modulo investitori): ?anno=AAAA. */
  riepilogoAnnuale: "/area/riepilogo",
  /** Cambio lingua: {lingua} e {torna} vengono riempiti dal selettore. */
  lingua: "/area/lingua?lingua={lingua}&torna={torna}",
  esci: "/esci",
} as const;

export interface VoceArea {
  chiave: ChiaveArea;
  etichetta: string;
  href: string;
  icona: NomeIcona;
}

const VOCI: Record<RuoloArea, readonly { chiave: ChiaveArea; href: string; icona: NomeIcona }[]> = {
  investitore: [
    { chiave: "riepilogo", href: PERCORSI_AREA.riepilogo, icona: "cruscotto" },
    { chiave: "operazioni", href: PERCORSI_AREA.operazioni, icona: "operazioni" },
    { chiave: "movimenti", href: PERCORSI_AREA.movimenti, icona: "cassa" },
    { chiave: "documenti", href: PERCORSI_AREA.documenti, icona: "documenti" },
    { chiave: "avvisi", href: PERCORSI_AREA.avvisi, icona: "calendario" },
    { chiave: "profilo", href: PERCORSI_AREA.profilo, icona: "utente" },
  ],
  cliente: [
    { chiave: "cantiere", href: PERCORSI_AREA.cantiere, icona: "cantieri" },
    { chiave: "pagamenti", href: PERCORSI_AREA.pagamenti, icona: "documenti" },
    { chiave: "profilo", href: PERCORSI_AREA.profilo, icona: "utente" },
  ],
};

/** Le voci del menu per chi entra, con le etichette nella sua lingua. */
export function vociArea(ruolo: RuoloArea, lingua: Lingua): VoceArea[] {
  const parole = paroleArea(lingua);
  return VOCI[ruolo].map((voce) => ({ ...voce, etichetta: parole[voce.chiave] }));
}
