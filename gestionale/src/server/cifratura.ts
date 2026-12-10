// Cifratura applicativa dei dati sensibili (IBAN, codici fiscali, documenti d'identità):
// AES-256-GCM con chiave da variabile d'ambiente. Il database vede solo testo cifrato.
//
// Formato: «v<versione>:<iv>:<tag>:<dati>» (base64url). La versione dice con quale chiave
// è stato cifrato, così le chiavi si ruotano senza fermare nulla (SICUREZZA.md):
//   1. si aggiunge la chiave nuova con versione più alta (GESTIONALE_CHIAVI_CIFRATURA);
//   2. da quel momento si cifra con la nuova, e i dati vecchi si leggono ancora;
//   3. la procedura «ricifra» riscrive i dati vecchi con la chiave nuova;
//   4. quando nessun dato usa più la vecchia, la si toglie.
// Il «contesto» (per esempio «iban:<id del contatto>») entra nel calcolo come dato
// autenticato: un testo cifrato copiato su un'altra riga o colonna non si decifra.
import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";

export interface Cifratore {
  cifra(testo: string, contesto: string): string;
  decifra(cifrato: string, contesto: string): string;
  /** La versione della chiave usata per un testo cifrato. */
  versione(cifrato: string): number;
  /** La versione con cui si cifra oggi. */
  versioneAttuale: number;
  /** Le versioni delle chiavi che il server ha, dalla più nuova: dice quale si può togliere. */
  versioni: readonly number[];
  /** Ricifra con la chiave attuale (rotazione). */
  ricifra(cifrato: string, contesto: string): string;
}

export class ErroreCifratura extends Error {
  constructor(messaggio: string) {
    super(messaggio);
    this.name = "ErroreCifratura";
  }
}

/** Legge «1:BASE64,2:BASE64»: ogni chiave deve essere di 32 byte. */
export function leggiChiavi(testo: string): Map<number, Buffer> {
  const chiavi = new Map<number, Buffer>();
  for (const parte of testo.split(",").map((p) => p.trim()).filter(Boolean)) {
    const [versione, valore] = parte.split(":");
    const numero = Number(versione);
    if (!Number.isInteger(numero) || numero < 1 || !valore) {
      throw new ErroreCifratura("Chiavi di cifratura scritte male: serve «1:BASE64,2:BASE64».");
    }
    const chiave = Buffer.from(valore, "base64");
    if (chiave.length !== 32) {
      throw new ErroreCifratura(`La chiave di cifratura versione ${numero} non è di 32 byte.`);
    }
    chiavi.set(numero, chiave);
  }
  if (chiavi.size === 0) throw new ErroreCifratura("Nessuna chiave di cifratura.");
  return chiavi;
}

export function creaCifratore(chiavi: Map<number, Buffer>): Cifratore {
  const versioneAttuale = Math.max(...chiavi.keys());

  function chiave(versione: number): Buffer {
    const trovata = chiavi.get(versione);
    if (!trovata) throw new ErroreCifratura(`Manca la chiave di cifratura versione ${versione}.`);
    return trovata;
  }

  function parti(cifrato: string) {
    const pezzi = cifrato.split(":");
    const versione = Number(pezzi[0]?.replace(/^v/, ""));
    if (pezzi.length !== 4 || !/^v\d+$/.test(pezzi[0] ?? "") || !Number.isInteger(versione)) {
      throw new ErroreCifratura("Testo cifrato non riconosciuto.");
    }
    return {
      versione,
      iv: Buffer.from(pezzi[1] ?? "", "base64url"),
      tag: Buffer.from(pezzi[2] ?? "", "base64url"),
      dati: Buffer.from(pezzi[3] ?? "", "base64url"),
    };
  }

  const cifratore: Cifratore = {
    versioneAttuale,
    versioni: [...chiavi.keys()].sort((x, y) => y - x),
    cifra(testo, contesto) {
      const iv = randomBytes(12);
      const cipher = createCipheriv("aes-256-gcm", chiave(versioneAttuale), iv);
      cipher.setAAD(Buffer.from(contesto, "utf8"));
      const dati = Buffer.concat([cipher.update(testo, "utf8"), cipher.final()]);
      const tag = cipher.getAuthTag();
      return `v${versioneAttuale}:${iv.toString("base64url")}:${tag.toString("base64url")}:${dati.toString("base64url")}`;
    },
    decifra(cifrato, contesto) {
      const { versione, iv, tag, dati } = parti(cifrato);
      try {
        const decipher = createDecipheriv("aes-256-gcm", chiave(versione), iv);
        decipher.setAAD(Buffer.from(contesto, "utf8"));
        decipher.setAuthTag(tag);
        return Buffer.concat([decipher.update(dati), decipher.final()]).toString("utf8");
      } catch (errore) {
        if (errore instanceof ErroreCifratura) throw errore;
        // Chiave sbagliata, dato alterato o contesto diverso: stesso messaggio.
        throw new ErroreCifratura("Il dato cifrato non si apre: chiave o contesto non corrispondono.");
      }
    },
    versione(cifrato) {
      return parti(cifrato).versione;
    },
    ricifra(cifrato, contesto) {
      if (parti(cifrato).versione === versioneAttuale) return cifrato;
      return cifratore.cifra(cifratore.decifra(cifrato, contesto), contesto);
    },
  };
  return cifratore;
}

/** Chiave fissa e dichiarata della modalità dimostrativa: protegge solo dati inventati. */
export const CHIAVE_DEMO = "1:" + Buffer.alloc(32, 7).toString("base64");

/** Il contesto standard per un campo sensibile di un contatto. */
export function contestoContatto(campo: "codice_fiscale" | "iban" | "documento", contattoId: string): string {
  return `contatti_riservati.${campo}:${contattoId}`;
}
