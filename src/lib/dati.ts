// Lettura di immobili, progetti e articoli dai file di src/content.
// Bozze ed esempi si vedono solo in locale e nelle anteprime: nel sito pubblicato non esistono.
import { getCollection, type CollectionEntry } from "astro:content";
import { MOSTRA_ESEMPI } from "./config";
import type { Lingua } from "./percorsi";

export type Immobile = CollectionEntry<"immobili">;
export type Progetto = CollectionEntry<"progetti">;
export type Articolo = CollectionEntry<"journal">;

const IN_LOCALE = MOSTRA_ESEMPI;

function visibile(voce: { data: { bozza: boolean; esempio?: boolean } }): boolean {
  return IN_LOCALE || (!voce.data.bozza && !voce.data.esempio);
}

export async function immobiliVisibili(): Promise<Immobile[]> {
  const tutti = await getCollection("immobili");
  return tutti
    .filter(visibile)
    .sort((a, b) => b.data.pubblicato_il.valueOf() - a.data.pubblicato_il.valueOf());
}

/** Il prezzo da mostrare: quello della scheda, oppure il più basso tra le soluzioni ancora libere. */
export function prezzoDi(dati: Immobile["data"]): { valore?: number; daPartire: boolean } {
  const libere = dati.soluzioni.filter((soluzione) => soluzione.stato === "disponibile");
  const prezzi = (libere.length > 0 ? libere : dati.soluzioni).flatMap(({ prezzo }) => (prezzo ? [prezzo] : []));
  if (prezzi.length === 0) return { valore: dati.prezzo, daPartire: false };
  return { valore: Math.min(...prezzi), daPartire: new Set(prezzi).size > 1 };
}

/** «Venduto» e «affittato» non sono più sul mercato: stanno in fondo agli elenchi. */
export function sulMercato(immobile: Immobile): boolean {
  return immobile.data.stato === "disponibile" || immobile.data.stato === "in_trattativa";
}

export async function progettiVisibili(): Promise<Progetto[]> {
  const tutti = await getCollection("progetti");
  return tutti.filter(visibile).sort((a, b) => b.data.anno - a.data.anno);
}

/** Gli articoli di una lingua, dal più recente. */
export async function articoliVisibili(lingua: Lingua): Promise<Articolo[]> {
  const tutti = await getCollection("journal");
  return tutti
    .filter((articolo) => articolo.id.startsWith(`${lingua}/`) && visibile(articolo))
    .sort((a, b) => b.data.data.valueOf() - a.data.data.valueOf());
}

/** `it/come-funziona-un-asta` → `come-funziona-un-asta`. */
export function slugArticolo(articolo: Articolo): string {
  return articolo.id.replace(/^(it|en)\//, "");
}

export function daMostrareComeLocale(voce: { data: { bozza: boolean; esempio?: boolean } }): boolean {
  return voce.data.bozza || Boolean(voce.data.esempio);
}

/** 135000 → «135.000 €» (it) o «€135,000» (en). */
export function euro(valore: number, lingua: Lingua): string {
  return new Intl.NumberFormat(lingua === "it" ? "it-IT" : "en-GB", {
    style: "currency",
    currency: "EUR",
    maximumFractionDigits: 0,
  }).format(valore);
}

export function numero(valore: number, lingua: Lingua): string {
  return new Intl.NumberFormat(lingua === "it" ? "it-IT" : "en-GB").format(valore);
}

export function dataLunga(data: Date, lingua: Lingua): string {
  return new Intl.DateTimeFormat(lingua === "it" ? "it-IT" : "en-GB", {
    day: "numeric",
    month: "long",
    year: "numeric",
  }).format(data);
}
