// Quello che una pagina dice ai motori di ricerca e a chi riceve il link (WhatsApp, Facebook, LinkedIn):
// l'immagine dell'anteprima e i dati strutturati di schema.org. Niente di questo si vede nella pagina.
import { getImage } from "astro:assets";
import { CONTATTI, NOME, SITE_URL } from "./config";
import { prezzoDi, type Immobile } from "./dati";
import { misureDi, ritaglio, type Sorgente } from "./foto";
import type { Lingua } from "./percorsi";

export type Dato = Record<string, unknown>;

/** Sopra questa lunghezza il titolo della scheda del browser non ripete il nome del sito. */
export const TITOLO_MASSIMO = 62;
const DESCRIZIONE_MASSIMA = 158;

const ORGANIZZAZIONE = `${SITE_URL}/#organizzazione`;
const SARDEGNA: Record<Lingua, string> = { it: "Sardegna", en: "Sardinia" };

export function assoluto(percorso: string): string {
  return new URL(percorso, SITE_URL).href;
}

/** Il testo tagliato alla fine di una parola, per le descrizioni lette dai motori di ricerca. */
export function accorcia(testo: string, massimo = DESCRIZIONE_MASSIMA): string {
  const pulito = testo.replace(/\s+/g, " ").trim();
  if (pulito.length <= massimo) return pulito;
  const tagliato = pulito.slice(0, massimo - 1);
  return `${tagliato.slice(0, Math.max(tagliato.lastIndexOf(" "), 1)).replace(/[\s,;:.]+$/, "")}…`;
}

export interface Anteprima {
  src: string;
  larghezza: number;
  altezza: number;
}

/**
 * Una fotografia nel formato delle anteprime dei link: JPEG, 1200 × 630. Se il file è più piccolo
 * (una fotografia verticale, per esempio) le proporzioni restano quelle e le misure scendono.
 */
export async function immagineSociale(src: Sorgente): Promise<Anteprima> {
  const misure = ritaglio(await misureDi(src), 1200 / 630, 1200);
  const immagine = await getImage({ src, ...misure, fit: "cover", format: "jpg", quality: 80 });
  return { src: assoluto(immagine.src), larghezza: misure.width, altezza: misure.height };
}

/** I dati strutturati di una pagina, in un solo blocco. `<` è scritto in codice: un testo non può chiudere lo script. */
export function blocco(dati: Dato[]): string {
  return JSON.stringify({ "@context": "https://schema.org", "@graph": dati }).replace(/</g, "\\u003c");
}

/** Chi siamo, per intero: sta nella home. Le altre pagine ne riportano il nome e l'indirizzo. */
export function organizzazione(lingua: Lingua, descrizione?: string): Dato {
  return {
    "@type": "Organization",
    "@id": ORGANIZZAZIONE,
    name: NOME,
    url: SITE_URL,
    logo: assoluto("/icona-512.png"),
    ...(descrizione && {
      description: descrizione,
      areaServed: { "@type": "AdministrativeArea", name: SARDEGNA[lingua] },
      address: { "@type": "PostalAddress", addressLocality: "Cagliari", addressRegion: SARDEGNA[lingua], addressCountry: "IT" },
      ...(CONTATTI.telefono && { telephone: CONTATTI.telefono }),
      ...(CONTATTI.email && { email: CONTATTI.email }),
    }),
  };
}

export function sito(): Dato {
  return { "@type": "WebSite", "@id": `${SITE_URL}/#sito`, url: SITE_URL, name: NOME, inLanguage: ["it", "en"], publisher: { "@id": ORGANIZZAZIONE } };
}

export function domandeFrequenti(voci: readonly { domanda: string; risposta: string }[]): Dato {
  return {
    "@type": "FAQPage",
    mainEntity: voci.map((voce) => ({ "@type": "Question", name: voce.domanda, acceptedAnswer: { "@type": "Answer", text: voce.risposta } })),
  };
}

/** Il percorso dalla home alla pagina: Google lo mostra al posto dell'indirizzo. */
export function briciole(voci: { nome: string; percorso: string }[]): Dato {
  return {
    "@type": "BreadcrumbList",
    itemListElement: voci.map((voce, indice) => ({ "@type": "ListItem", position: indice + 1, name: voce.nome, item: assoluto(voce.percorso) })),
  };
}

export function servizio(dati: { lingua: Lingua; nome: string; descrizione: string; percorso: string }): Dato {
  return {
    "@type": "Service",
    name: dati.nome,
    serviceType: dati.nome,
    description: dati.descrizione,
    url: assoluto(dati.percorso),
    inLanguage: dati.lingua,
    areaServed: { "@type": "AdministrativeArea", name: SARDEGNA[dati.lingua] },
    provider: { "@id": ORGANIZZAZIONE },
  };
}

export function articolo(dati: { lingua: Lingua; titolo: string; descrizione: string; percorso: string; data: Date; immagine: string }): Dato {
  return {
    "@type": "BlogPosting",
    headline: accorcia(dati.titolo, 110),
    description: dati.descrizione,
    datePublished: dati.data.toISOString(),
    inLanguage: dati.lingua,
    image: dati.immagine,
    mainEntityOfPage: assoluto(dati.percorso),
    author: { "@id": ORGANIZZAZIONE },
    publisher: { "@id": ORGANIZZAZIONE },
  };
}

/** Le abitazioni hanno metri quadri, locali e bagni; per locali, uffici, terreni e box si dichiara solo il luogo. */
const ABITAZIONE: Partial<Record<Immobile["data"]["tipo"], string>> = {
  appartamento: "Apartment",
  casa: "House",
  villa: "House",
};

const DISPONIBILITA: Record<Immobile["data"]["stato"], string> = {
  disponibile: "https://schema.org/InStock",
  in_trattativa: "https://schema.org/LimitedAvailability",
  venduto: "https://schema.org/SoldOut",
  affittato: "https://schema.org/SoldOut",
};

/** Il prezzo come lo dichiara la scheda: uno solo, oppure da… a… quando ci sono più soluzioni. Senza prezzo, niente. */
function offerta(dati: Immobile["data"]): Dato | undefined {
  const prezzi = dati.soluzioni.flatMap(({ prezzo }) => (prezzo ? [prezzo] : []));
  const { valore } = prezzoDi(dati);
  if (!valore) return undefined;
  const comune = {
    priceCurrency: "EUR",
    availability: DISPONIBILITA[dati.stato],
    businessFunction: dati.contratto === "affitto" ? "http://purl.org/goodrelations/v1#LeaseOut" : "http://purl.org/goodrelations/v1#Sell",
    seller: { "@id": ORGANIZZAZIONE },
  };
  if (new Set(prezzi).size > 1) {
    return { "@type": "AggregateOffer", lowPrice: Math.min(...prezzi), highPrice: Math.max(...prezzi), offerCount: prezzi.length, ...comune };
  }
  if (dati.contratto === "affitto") {
    // Il canone è al mese: lo dice l'unità di misura, MON.
    return { "@type": "Offer", priceSpecification: { "@type": "UnitPriceSpecification", price: valore, priceCurrency: "EUR", unitCode: "MON" }, ...comune };
  }
  return { "@type": "Offer", price: valore, ...comune };
}

/** L'annuncio di una casa: che cos'è, dov'è, quanto è grande, quanto costa. */
export function annuncio(pagina: { lingua: Lingua; immobile: Immobile; titolo: string; descrizione: string; percorso: string; immagini: string[] }): Dato {
  const dati = pagina.immobile.data;
  const prezzo = offerta(dati);
  const abitazione = ABITAZIONE[dati.tipo];
  return {
    "@type": "RealEstateListing",
    "@id": `${assoluto(pagina.percorso)}#annuncio`,
    url: assoluto(pagina.percorso),
    name: pagina.titolo,
    description: pagina.descrizione,
    inLanguage: pagina.lingua,
    datePosted: dati.pubblicato_il.toISOString().slice(0, 10),
    ...(pagina.immagini.length > 0 && { image: pagina.immagini }),
    mainEntity: {
      "@type": abitazione ?? "Place",
      name: pagina.titolo,
      ...(abitazione && {
        floorSize: { "@type": "QuantitativeValue", value: dati.mq, unitCode: "MTK" },
        ...(dati.locali && { numberOfRooms: dati.locali }),
        ...(dati.bagni && { numberOfBathroomsTotal: dati.bagni }),
      }),
      // Solo il comune: la via non è scritta nella pagina e non si scrive nemmeno qui.
      address: { "@type": "PostalAddress", addressLocality: dati.citta, addressRegion: SARDEGNA[pagina.lingua], addressCountry: "IT" },
    },
    ...(prezzo && { offers: prezzo }),
  };
}
