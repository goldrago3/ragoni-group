// La bozza del taccuino nel telefono (localStorage): le modifiche non ancora salvate, per non
// perderle se la pagina si chiude senza rete. Si scrive a ogni modifica e si cancella quando
// tutto è salvato; alla riapertura la pagina chiede se recuperarla. Solo le modifiche di chi usa
// il telefono, per quel sopralluogo, e solo i campi non salvati (soloCampi): nel browser resta
// il minimo. Dopo una settimana non vale più e si toglie (pulisciBozze).
import {
  CHIAVI_VOCI,
  MASSIMO_NOTA_VOCE,
  MASSIMO_NOTE,
  MASSIMO_PRESENTI,
  eCampoTaccuino,
  eEsito,
  statiVuoti,
  type CampoTaccuino,
  type ChiaveVoce,
  type ValoriTaccuino,
} from "../valori";

export interface Bozza {
  /** I campi cambiati e non salvati. */
  campi: CampoTaccuino[];
  valori: ValoriTaccuino;
  /** Quando è stata scritta (ms). */
  scrittaIl: number;
}

export const DURATA_BOZZA = 7 * 24 * 60 * 60 * 1000;

const PREFISSO = "ragoni:sopralluogo:";

export function chiaveBozza(utenteId: string, sopralluogoId: string): string {
  return `${PREFISSO}${utenteId}:${sopralluogoId}`;
}

function testo(valore: unknown, massimo: number): string {
  return typeof valore === "string" ? valore.slice(0, massimo) : "";
}

/** La bozza letta dal telefono, controllata pezzo per pezzo; null se manca, è rovinata, vuota o vecchia. */
export function leggiBozza(scritta: string | null, adesso: number): Bozza | null {
  if (!scritta) return null;
  let dati: unknown;
  try {
    dati = JSON.parse(scritta);
  } catch {
    return null;
  }
  if (!dati || typeof dati !== "object") return null;
  const { campi, valori, scrittaIl } = dati as Record<string, unknown>;
  if (typeof scrittaIl !== "number" || adesso - scrittaIl > DURATA_BOZZA || scrittaIl - adesso > 60_000) return null;
  if (!Array.isArray(campi) || !valori || typeof valori !== "object") return null;
  const validi = [...new Set(campi.filter((c): c is string => typeof c === "string").filter(eCampoTaccuino))];
  if (validi.length === 0) return null;
  const { note, presenti, voci } = valori as Record<string, unknown>;
  const stati = statiVuoti();
  if (voci && typeof voci === "object") {
    for (const chiave of CHIAVI_VOCI) {
      const voce = (voci as Record<string, unknown>)[chiave];
      if (!voce || typeof voce !== "object") continue;
      const { esito, nota } = voce as Record<string, unknown>;
      stati[chiave] = { esito: eEsito(esito) ? esito : null, nota: testo(nota, MASSIMO_NOTA_VOCE) };
    }
  }
  return {
    campi: validi,
    valori: { note: testo(note, MASSIMO_NOTE), presenti: testo(presenti, MASSIMO_PRESENTI), voci: stati },
    scrittaIl,
  };
}

/** I valori attuali con sopra i campi della bozza (solo quelli non salvati). */
export function applicaBozza(attuali: ValoriTaccuino, bozza: Bozza): ValoriTaccuino {
  const voci = { ...attuali.voci };
  let { note, presenti } = attuali;
  for (const campo of bozza.campi) {
    if (campo === "note") note = bozza.valori.note;
    else if (campo === "presenti") presenti = bozza.valori.presenti;
    else {
      const chiave = campo.slice("voce:".length) as ChiaveVoce;
      voci[chiave] = bozza.valori.voci[chiave];
    }
  }
  return { note, presenti, voci };
}

/** Solo i valori dei campi da salvare, gli altri vuoti: nel telefono non resta niente di già salvato. */
export function soloCampi(valori: ValoriTaccuino, campi: readonly CampoTaccuino[]): ValoriTaccuino {
  const voci = statiVuoti();
  for (const campo of campi) {
    if (!campo.startsWith("voce:")) continue;
    const chiave = campo.slice("voce:".length) as ChiaveVoce;
    voci[chiave] = valori.voci[chiave];
  }
  return { note: campi.includes("note") ? valori.note : "", presenti: campi.includes("presenti") ? valori.presenti : "", voci };
}

// ─── Nel browser ─────────────────────────────────────────────────────────────────────────────

export function scriviBozza(chiave: string, bozza: Bozza): void {
  try {
    localStorage.setItem(chiave, JSON.stringify(bozza));
  } catch {
    // Memoria piena o negata: si va avanti senza bozza.
  }
}

export function togliBozza(chiave: string): void {
  try {
    localStorage.removeItem(chiave);
  } catch {
    // Niente da fare.
  }
}

export function bozzaDelTelefono(chiave: string, adesso: number): Bozza | null {
  try {
    return leggiBozza(localStorage.getItem(chiave), adesso);
  } catch {
    return null;
  }
}

/** Toglie dal telefono le bozze scadute o rovinate, di chiunque: oltre la settimana non servono a nessuno. */
export function pulisciBozze(adesso: number): void {
  try {
    const via: string[] = [];
    for (let i = 0; i < localStorage.length; i++) {
      const chiave = localStorage.key(i);
      if (chiave?.startsWith(PREFISSO) && !leggiBozza(localStorage.getItem(chiave), adesso)) via.push(chiave);
    }
    for (const chiave of via) localStorage.removeItem(chiave);
  } catch {
    // Memoria negata: niente da togliere.
  }
}
