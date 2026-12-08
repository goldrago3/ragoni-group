// Le parole del guscio dell'area riservata, in italiano e in inglese.
// Le pagine dell'area hanno i loro testi; qui c'è solo quello che sta intorno (menu, lingua, esci)
// e poche frasi comuni. Le due lingue hanno per forza le stesse chiavi (satisfies sotto).
import type { Lingua } from "@/lib/formato";

const IT = {
  areaRiservata: "Area riservata",
  vaiAlContenuto: "Vai al contenuto",
  menuArea: "Menu dell'area riservata",
  riepilogo: "Riepilogo",
  operazioni: "Operazioni",
  progetto: "Il mio progetto",
  documenti: "Documenti",
  calendario: "Calendario",
  esci: "Esci",
  lingua: "Lingua",
  cambiaLingua: "Scegli la lingua",
  investitore: "Investitore",
  cliente: "Cliente",
  stima: "Stima, da validare col commercialista",
  bozza: "BOZZA",
  nonDisponibile: "non disponibile",
  contatti: "Per domande scrivi a info@ragonigroup.com",
} as const;

export type ChiaveArea = keyof typeof IT;

export const DIZIONARIO_AREA = {
  it: IT,
  en: {
    areaRiservata: "Private area",
    vaiAlContenuto: "Skip to content",
    menuArea: "Private area menu",
    riepilogo: "Overview",
    operazioni: "Investments",
    progetto: "My project",
    documenti: "Documents",
    calendario: "Calendar",
    esci: "Sign out",
    lingua: "Language",
    cambiaLingua: "Choose language",
    investitore: "Investor",
    cliente: "Client",
    stima: "Estimate, to be validated by the accountant",
    bozza: "DRAFT",
    nonDisponibile: "not available",
    contatti: "Questions? Write to info@ragonigroup.com",
  },
} as const satisfies Record<Lingua, Record<ChiaveArea, string>>;

/** Le parole del guscio nella lingua data. */
export function paroleArea(lingua: Lingua): Record<ChiaveArea, string> {
  return DIZIONARIO_AREA[lingua];
}

/** Il nome di ogni lingua scritto nella lingua stessa, per il selettore. */
export const NOMI_LINGUE: Record<Lingua, { breve: string; nome: string }> = {
  it: { breve: "IT", nome: "Italiano" },
  en: { breve: "EN", nome: "English" },
};
