// I campi del taccuino del sopralluogo: le note, chi c'era e le voci della check list rapida.
// Stanno qui e non nel modulo del sopralluogo perché due parti devono riconoscere gli stessi: il
// taccuino, che scrive e recupera le bozze nel telefono (src/app/(interno)/sopralluogo), e il
// guscio, che prima di «Esci» le conta (src/lib/sul-telefono.ts). Una bozza con soli campi che il
// taccuino non conosce (scritta da una versione diversa dell'app) non si recupera, quindi non si
// conta: l'avviso all'uscita non parla di bozze che aprendo il sopralluogo non ci sono.

/** Le voci della check list rapida (nomi e valori in src/app/(interno)/sopralluogo/valori.ts). */
export const CHIAVI_VOCI = [
  "stato_generale",
  "impianto_elettrico",
  "impianto_idraulico",
  "infissi",
  "umidita",
  "tetto_facciata",
  "luce",
  "rumori",
  "parti_comuni",
  "occupazione",
] as const;
export type ChiaveVoce = (typeof CHIAVI_VOCI)[number];

/** Ogni pezzo che il taccuino salva da solo: le note, chi c'era, ogni voce della check list. */
export type CampoTaccuino = "note" | "presenti" | `voce:${ChiaveVoce}`;
export const TUTTI_I_CAMPI: readonly CampoTaccuino[] = ["note", "presenti", ...CHIAVI_VOCI.map((c) => `voce:${c}` as const)];

export function eCampoTaccuino(valore: string): valore is CampoTaccuino {
  return (TUTTI_I_CAMPI as readonly string[]).includes(valore);
}
