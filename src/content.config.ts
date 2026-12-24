// Immobili, progetti e articoli sono file Markdown dentro src/content.
// I file che cominciano con «_» vengono ignorati: servono da modello.
// Immobili e progetti arrivano anche dal gestionale: al build si aggiungono quelli pubblicati nel
// database (src/lib/vetrina.ts), con gli stessi campi; le foto sono indirizzi del bucket «foto».
import { defineCollection } from "astro:content";
import { glob } from "astro/loaders";
import { z } from "astro/zod";
import { vetrina } from "./lib/vetrina";

const immobili = defineCollection({
  loader: vetrina("immobili", glob({ pattern: "**/[^_]*.md", base: "./src/content/immobili" })),
  schema: ({ image }) =>
    z.object({
      titolo: z.string(),
      titolo_en: z.string().optional(),
      contratto: z.enum(["vendita", "affitto"]),
      stato: z.enum(["disponibile", "in_trattativa", "venduto", "affittato"]).default("disponibile"),
      citta: z.string(),
      zona: z.string().optional(),
      indirizzo: z.string().optional(),
      tipo: z.enum(["appartamento", "casa", "villa", "locale_commerciale", "ufficio", "terreno", "box"]),
      mq: z.number().positive(),
      locali: z.number().int().positive().optional(),
      bagni: z.number().int().positive().optional(),
      piano: z.string().optional(),
      classe_energetica: z.string().optional(),
      /** In euro. Per l'affitto è il canone mensile. Senza prezzo: «Prezzo su richiesta». */
      prezzo: z.number().positive().optional(),
      sintesi: z.string(),
      sintesi_en: z.string().optional(),
      /** Testo inglese della scheda. Se manca, la pagina inglese mostra quello italiano. */
      testo_en: z.string().optional(),
      copertina: image().optional(),
      foto: z
        .array(z.object({ src: image(), alt: z.string(), alt_en: z.string().optional() }))
        .default([]),
      /** Quando la stessa casa si vende in più modi (unità di un frazionamento, pacchetti di finitura):
       *  la scheda mostra «da …» e fa scegliere. Senza prezzo la soluzione è «su richiesta». */
      soluzioni: z
        .array(
          z.object({
            nome: z.string(),
            nome_en: z.string().optional(),
            nota: z.string().optional(),
            nota_en: z.string().optional(),
            prezzo: z.number().positive().optional(),
            stato: z.enum(["disponibile", "in_trattativa", "venduto", "affittato"]).default("disponibile"),
          }),
        )
        .default([]),
      /** Che cosa è compreso nel prezzo: una riga per voce. */
      compreso: z.array(z.string()).default([]),
      compreso_en: z.array(z.string()).optional(),
      /** Per esempio «Primavera 2027». Senza, la riga non compare. */
      consegna: z.string().optional(),
      consegna_en: z.string().optional(),
      planimetria: image().optional(),
      pubblicato_il: z.coerce.date(),
      /** true = le immagini sono render e non fotografie: compare l'etichetta «Render». */
      render: z.boolean().default(false),
      /** true = si vede solo in locale e nelle anteprime, mai nel sito pubblicato. */
      bozza: z.boolean().default(false),
      /** true = scheda di esempio: solo in locale e nelle anteprime, con l'etichetta «Esempio». */
      esempio: z.boolean().default(false),
    }),
});

const progetti = defineCollection({
  loader: vetrina("progetti", glob({ pattern: "**/[^_]*.md", base: "./src/content/progetti" })),
  schema: ({ image }) =>
    z.object({
      titolo: z.string(),
      titolo_en: z.string().optional(),
      citta: z.string(),
      intervento: z.enum([
        "frazionamento",
        "cambio_destinazione_uso",
        "ristrutturazione_completa",
        "ristrutturazione_parziale",
      ]),
      mq: z.number().positive(),
      durata_mesi: z.number().positive(),
      anno: z.number().int(),
      unita_prima: z.number().int().positive().optional(),
      unita_dopo: z.number().int().positive().optional(),
      sintesi: z.string(),
      sintesi_en: z.string().optional(),
      testo_en: z.string().optional(),
      foto_prima: image().optional(),
      foto_dopo: image().optional(),
      foto: z
        .array(z.object({ src: image(), alt: z.string(), alt_en: z.string().optional() }))
        .default([]),
      /** true = le immagini sono render e non fotografie: compare l'etichetta «Render». */
      render: z.boolean().default(false),
      bozza: z.boolean().default(false),
      esempio: z.boolean().default(false),
    }),
});

// Un articolo per file, nella cartella della sua lingua: journal/it/… e journal/en/…
const journal = defineCollection({
  loader: glob({ pattern: "{it,en}/[^_]*.md", base: "./src/content/journal" }),
  schema: z.object({
    titolo: z.string(),
    descrizione: z.string(),
    data: z.coerce.date(),
    /** Lo stesso valore nei due file collega la versione italiana a quella inglese. */
    chiave: z.string().optional(),
    bozza: z.boolean().default(false),
    /** Che cosa va fatto controllare prima di pubblicare. Si legge in cima alla bozza, mai nell'articolo pubblicato. */
    da_controllare: z.string().optional(),
  }),
});

export const collections = { immobili, progetti, journal };
