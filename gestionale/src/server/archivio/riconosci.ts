// Che file è davvero: si guarda il contenuto (i primi byte), non il nome né il tipo dichiarato
// dal browser, che chiunque può falsificare. Solo i tipi ammessi dalla tabella documenti e
// dal bucket «archivio»; il nome del file si ripulisce prima di entrare in un percorso.

export const MIME_AMMESSI = [
  "application/pdf",
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/heic",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  "application/xml",
  "text/xml",
  "text/csv",
  "text/plain",
] as const;
export type MimeAmmesso = (typeof MIME_AMMESSI)[number];

/** Il limite del bucket e della tabella documenti: 50 MB. */
export const DIMENSIONE_MASSIMA = 50 * 1024 * 1024;
/** Oltre questa dimensione il file non passa dal server ma va diretto all'archivio con un link firmato. */
export const DIMENSIONE_DIRETTA = 4 * 1024 * 1024;

const ESTENSIONI: Record<MimeAmmesso, readonly string[]> = {
  "application/pdf": ["pdf"],
  "image/jpeg": ["jpg", "jpeg"],
  "image/png": ["png"],
  "image/webp": ["webp"],
  "image/heic": ["heic", "heif"],
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document": ["docx"],
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet": ["xlsx"],
  "application/xml": ["xml"],
  "text/xml": ["xml"],
  "text/csv": ["csv"],
  "text/plain": ["txt"],
};

export function eMimeAmmesso(valore: string): valore is MimeAmmesso {
  return (MIME_AMMESSI as readonly string[]).includes(valore);
}

function inizia(dati: Uint8Array, firma: readonly number[], da = 0): boolean {
  if (dati.length < da + firma.length) return false;
  return firma.every((byte, i) => dati[da + i] === byte);
}

function ascii(dati: Uint8Array, da: number, lunghezza: number): string {
  return String.fromCharCode(...dati.subarray(da, da + lunghezza));
}

/** Testo semplice: niente byte zero e quasi tutti caratteri stampabili (UTF-8 o Windows-1252). */
function sembraTesto(dati: Uint8Array): boolean {
  const campione = dati.subarray(0, 64 * 1024);
  if (campione.length === 0) return false;
  let strani = 0;
  for (const byte of campione) {
    if (byte === 0) return false;
    if (byte < 9 || (byte > 13 && byte < 32)) strani++;
  }
  return strani / campione.length < 0.01;
}

/** Un documento Office è uno ZIP: la cartella interna dice se è Word o Excel. */
function tipoZip(dati: Uint8Array): MimeAmmesso | null {
  const testa = new TextDecoder("latin1").decode(dati.subarray(0, Math.min(dati.length, 256 * 1024)));
  if (testa.includes("word/")) return "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
  if (testa.includes("xl/")) return "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
  return null;
}

/** Il tipo vero del file dal suo contenuto, oppure null se non è tra quelli ammessi. */
export function riconosciTipo(dati: Uint8Array, nomeFile: string): MimeAmmesso | null {
  if (inizia(dati, [0x25, 0x50, 0x44, 0x46, 0x2d])) return "application/pdf";
  if (inizia(dati, [0xff, 0xd8, 0xff])) return "image/jpeg";
  if (inizia(dati, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) return "image/png";
  if (ascii(dati, 0, 4) === "RIFF" && ascii(dati, 8, 4) === "WEBP") return "image/webp";
  if (ascii(dati, 4, 4) === "ftyp" && ["heic", "heix", "hevc", "hevx", "mif1", "msf1", "heim", "heis"].includes(ascii(dati, 8, 4))) {
    return "image/heic";
  }
  if (inizia(dati, [0x50, 0x4b, 0x03, 0x04])) return tipoZip(dati);
  if (!sembraTesto(dati)) return null;
  // Testo: XML se lo dice il contenuto, altrimenti CSV o testo secondo l'estensione.
  const inizio = new TextDecoder("utf-8").decode(dati.subarray(0, 512)).replace(/^﻿/, "").trimStart();
  if (inizio.startsWith("<?xml") || /^<[A-Za-z]/.test(inizio)) return "application/xml";
  return estensione(nomeFile) === "csv" ? "text/csv" : "text/plain";
}

export function estensione(nomeFile: string): string {
  const punto = nomeFile.lastIndexOf(".");
  return punto >= 0 ? nomeFile.slice(punto + 1).toLowerCase() : "";
}

/** L'estensione del nome è coerente con il contenuto? (un PDF chiamato foto.jpg no) */
export function estensioneCoerente(nomeFile: string, mime: MimeAmmesso): boolean {
  const ext = estensione(nomeFile);
  if (mime === "text/plain") return ext === "" || ext === "txt" || ext === "csv";
  return ESTENSIONI[mime].includes(ext);
}

/**
 * Un nome di file innocuo: niente percorsi, caratteri di controllo o simboli che i sistemi
 * interpretano; lettere accentate sì. Massimo 120 caratteri, estensione compresa.
 */
export function nomeFileSicuro(nome: string): string {
  const base = nome.normalize("NFC").split(/[\\/]/).pop() ?? "";
  let pulito = base
    // (caratteri di controllo cercati apposta)
    .replace(/[\u0000-\u001f\u007f<>:"|?*%#&{}$!'@+`=]/g, "_")
    .replace(/\s+/g, " ")
    .replace(/^[.\s]+|[.\s]+$/g, "")
    .trim();
  if (!pulito) pulito = "file";
  if (pulito.length > 120) {
    const ext = estensione(pulito);
    pulito = ext && ext.length <= 8 ? `${pulito.slice(0, 119 - ext.length)}.${ext}` : pulito.slice(0, 120);
  }
  return pulito;
}

/** Le immagini e i PDF si possono mostrare nel browser; il resto si scarica sempre. */
export function siMostra(mime: string): boolean {
  return mime === "application/pdf" || mime === "image/jpeg" || mime === "image/png" || mime === "image/webp";
}
