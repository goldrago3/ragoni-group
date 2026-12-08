// Le voci dell'area riservata. Investitori e clienti non vedono il gestionale: hanno questo
// menu corto, con «Operazioni» (investitore) o «Il mio progetto» (cliente di Ragoni Renovation).
import type { Lingua } from "@/lib/formato";
import type { NomeIcona } from "../icone";
import { paroleArea, type ChiaveArea } from "./dizionario";

export type RuoloArea = "investitore" | "cliente";

export const PERCORSI_AREA = {
  riepilogo: "/area",
  operazioni: "/area/operazioni",
  progetto: "/area/progetto",
  documenti: "/area/documenti",
  calendario: "/area/calendario",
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
    { chiave: "documenti", href: PERCORSI_AREA.documenti, icona: "documenti" },
    { chiave: "calendario", href: PERCORSI_AREA.calendario, icona: "calendario" },
  ],
  cliente: [
    { chiave: "riepilogo", href: PERCORSI_AREA.riepilogo, icona: "cruscotto" },
    { chiave: "progetto", href: PERCORSI_AREA.progetto, icona: "cantieri" },
    { chiave: "documenti", href: PERCORSI_AREA.documenti, icona: "documenti" },
    { chiave: "calendario", href: PERCORSI_AREA.calendario, icona: "calendario" },
  ],
};

/** Le voci del menu per chi entra, con le etichette nella sua lingua. */
export function vociArea(ruolo: RuoloArea, lingua: Lingua): VoceArea[] {
  const parole = paroleArea(lingua);
  return VOCI[ruolo].map((voce) => ({ ...voce, etichetta: parole[voce.chiave] }));
}
