// Le parole del guscio dell'area riservata, in italiano e in inglese. Le voci del menu sono
// quelle della specifica dell'area investitori (testi.json del ramo area-riservata, chiavi nav.*
// e cliente.nav.*), così l'integrazione del design non cambia le parole.
// Le pagine dell'area hanno i loro testi; qui c'è solo quello che sta intorno (menu, lingua, esci)
// e poche frasi comuni. Le due lingue hanno per forza le stesse chiavi (satisfies sotto).
import type { Lingua } from "@/lib/formato";

const IT = {
  areaRiservata: "Area riservata",
  vaiAlContenuto: "Vai al contenuto",
  menuArea: "Menu dell'area riservata",
  avvisi: "Avvisi",
  riepilogo: "Panoramica",
  operazioni: "Le mie operazioni",
  movimenti: "Movimenti",
  documenti: "Documenti",
  profilo: "Profilo e sicurezza",
  cantiere: "Il cantiere",
  pagamenti: "Pagamenti e documenti",
  esci: "Esci",
  lingua: "Lingua",
  cambiaLingua: "Scegli la lingua",
  investitore: "Investitore",
  cliente: "Cliente",
  stima: "Stima, da validare col commercialista",
  bozza: "BOZZA",
  nonDisponibile: "non disponibile",
  contatti: "Per domande scrivi a info@ragonigroup.com",
  // La pagina d'errore dell'area (app/area/error.tsx): gira nel browser, le servono poche parole.
  paginaNonAperta: "La pagina non si è aperta.",
  riprovaTraPoco: "Riprova tra poco.",
  riprova: "Riprova",
} as const;

export type ChiaveArea = keyof typeof IT;

export const DIZIONARIO_AREA = {
  it: IT,
  en: {
    areaRiservata: "Private area",
    vaiAlContenuto: "Skip to content",
    menuArea: "Private area menu",
    avvisi: "Notifications",
    riepilogo: "Overview",
    operazioni: "My deals",
    movimenti: "Transactions",
    documenti: "Documents",
    profilo: "Profile and security",
    cantiere: "Your works",
    pagamenti: "Payments and documents",
    esci: "Sign out",
    lingua: "Language",
    cambiaLingua: "Choose language",
    investitore: "Investor",
    cliente: "Client",
    stima: "Estimate, to be validated by the accountant",
    bozza: "DRAFT",
    nonDisponibile: "not available",
    contatti: "Questions? Write to info@ragonigroup.com",
    paginaNonAperta: "The page did not load.",
    riprovaTraPoco: "Please try again shortly.",
    riprova: "Try again",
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
