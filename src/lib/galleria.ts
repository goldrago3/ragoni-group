// Le immagini della galleria in home: tutti i file di src/assets/galleria, in ordine di nome.
// Per aggiungerne una basta copiare il file nella cartella; il testo alternativo e
// l'etichetta «Render» si scrivono in src/assets/galleria/descrizioni.json.
// Finché la cartella è vuota la galleria mostra quattro immagini di src/lib/immagini.ts.
import type { ImageMetadata } from "astro";
import descrizioni from "../assets/galleria/descrizioni.json";
import type { Sorgente } from "./foto";
import { GALLERIA_PREDEFINITA, IMMAGINI } from "./immagini";
import type { Lingua } from "./percorsi";

interface Descrizione {
  alt_it?: string;
  alt_en?: string;
  /** true = l'immagine è un render e non una fotografia: compare l'etichetta «Render». */
  render?: boolean;
}

export interface ImmagineGalleria {
  /** Un file di src/assets o l'indirizzo di una foto del gestionale. */
  src: Sorgente;
  alt: string;
  render: boolean;
}

const file = import.meta.glob<{ default: ImageMetadata }>(
  "../assets/galleria/*.{jpg,jpeg,png,webp,avif}",
  { eager: true },
);

export function immaginiGalleria(lingua: Lingua): ImmagineGalleria[] {
  const nomi = Object.keys(file).sort();
  if (nomi.length === 0) {
    return GALLERIA_PREDEFINITA.map((nome) => ({
      src: IMMAGINI[nome].src,
      alt: IMMAGINI[nome].alt[lingua],
      render: false,
    }));
  }
  const note = descrizioni as Record<string, Descrizione>;
  return nomi.map((percorso) => {
    const nome = percorso.split("/").pop() ?? "";
    const nota = note[nome] ?? {};
    return {
      src: file[percorso].default,
      alt: (lingua === "en" ? nota.alt_en : nota.alt_it) ?? "",
      render: nota.render === true,
    };
  });
}
