// Le immagini del sito, in un posto solo: quale file sta dove e il suo testo alternativo.
// Per cambiarne una si sostituisce il file in src/assets/immagini con lo stesso nome
// e qui si riscrive il testo alternativo nelle due lingue.
import type { ImageMetadata } from "astro";
import bagno from "../assets/immagini/bagno.jpg";
import camera from "../assets/immagini/camera.jpg";
import cantiere from "../assets/immagini/cantiere.jpg";
import carte from "../assets/immagini/carte.jpg";
import cucina from "../assets/immagini/cucina.jpg";
import facciata from "../assets/immagini/facciata.jpg";
import ingresso from "../assets/immagini/ingresso.jpg";
import prima from "../assets/immagini/prima.jpg";
import scala from "../assets/immagini/scala.jpg";
import soggiorno from "../assets/immagini/soggiorno.jpg";
import terrazza from "../assets/immagini/terrazza.jpg";
import tetti from "../assets/immagini/tetti.jpg";
import type { Lingua, Servizio } from "./percorsi";

export interface Immagine {
  src: ImageMetadata;
  alt: Record<Lingua, string>;
}

export const IMMAGINI = {
  soggiorno: {
    src: soggiorno,
    alt: {
      it: "Soggiorno ristrutturato con pavimento in cementine e due portefinestre aperte sulla città",
      en: "Renovated living room with patterned cement tiles and two French windows open onto the city",
    },
  },
  ingresso: {
    src: ingresso,
    alt: {
      it: "Ingresso di un appartamento ristrutturato, visto dalla porta in legno socchiusa",
      en: "Hallway of a renovated flat, seen through the half-open wooden door",
    },
  },
  cantiere: {
    src: cantiere,
    alt: {
      it: "Stanza in cantiere: tracce degli impianti a vista, muro in pietra e materiali a terra",
      en: "Room under renovation: open chases for the wiring, a stone wall and materials on the floor",
    },
  },
  carte: {
    src: carte,
    alt: {
      it: "Planimetrie, righello, matita e un mazzo di chiavi su un tavolo",
      en: "Floor plans, a ruler, a pencil and a set of keys on a table",
    },
  },
  facciata: {
    src: facciata,
    alt: {
      it: "Facciata di un palazzo d’epoca con persiane verdi e balconi in ferro",
      en: "Front of a period building with green shutters and iron balconies",
    },
  },
  prima: {
    src: prima,
    alt: {
      it: "Stanza vuota da ristrutturare, con intonaco scrostato e persiane chiuse",
      en: "Empty room to be renovated, with peeling plaster and closed shutters",
    },
  },
  cucina: {
    src: cucina,
    alt: {
      it: "Cucina in legno con tavolo davanti alla finestra aperta sul mare",
      en: "Timber kitchen with a table in front of a window open onto the sea",
    },
  },
  camera: {
    src: camera,
    alt: {
      it: "Camera da letto con pavimento originale e portafinestra con scuri in legno",
      en: "Bedroom with the original floor and a French window with wooden shutters",
    },
  },
  bagno: {
    src: bagno,
    alt: {
      it: "Bagno con lavabo in pietra, doccia a filo pavimento e finestra sulla città",
      en: "Bathroom with a stone basin, a walk-in shower and a window onto the city",
    },
  },
  terrazza: {
    src: terrazza,
    alt: {
      it: "Terrazza con tavolo, due sedie e un ulivo in vaso, affacciata sui tetti e sul mare",
      en: "Terrace with a table, two chairs and a potted olive tree, overlooking rooftops and the sea",
    },
  },
  tetti: {
    src: tetti,
    alt: {
      it: "Tetti di una città sul mare al tramonto",
      en: "Rooftops of a seaside city at sunset",
    },
  },
  scala: {
    src: scala,
    alt: {
      it: "Scala in marmo con ringhiera in ferro battuto in un palazzo d’epoca",
      en: "Marble staircase with a wrought-iron railing in a period building",
    },
  },
} satisfies Record<string, Immagine>;

export type NomeImmagine = keyof typeof IMMAGINI;

/** L'immagine che accompagna ogni servizio, in home e in testa alla sua pagina. */
export const IMMAGINE_SERVIZIO: Record<Servizio, NomeImmagine> = {
  casa: "ingresso",
  ristrutturazioni: "cantiere",
  aste: "carte",
  investimenti: "facciata",
};

/** Le immagini della galleria in home finché src/assets/galleria è vuota. */
export const GALLERIA_PREDEFINITA: NomeImmagine[] = ["cucina", "camera", "bagno", "terrazza"];
