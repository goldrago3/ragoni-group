// Controllo dei dati che arrivano dai moduli. È l'unico controllo che conta:
// quello nel browser (src/scripts/moduli.ts) serve solo a risparmiare un viaggio.
import { z } from "zod";

export const TIPI = ["richiamata", "contatto", "vendita", "lista"] as const;
export type Tipo = (typeof TIPI)[number];

/** Una riga della tabella `richieste`. */
export interface NuovaRichiesta {
  tipo: Exclude<Tipo, "lista">;
  nome: string;
  telefono: string | null;
  email: string | null;
  messaggio: string | null;
  interesse: string | null;
  immobile_slug: string | null;
  indirizzo: string | null;
  stato_immobile: string | null;
  mq: number | null;
  lingua: "it" | "en";
  pagina: string | null;
  informativa_versione: string | null;
  ip_impronta: string | null;
  user_agent: string | null;
  sospetta: boolean;
}

/** Una riga della tabella `iscritti`. */
export interface NuovoIscritto {
  email: string;
  cerco: "entrambi" | "vendita" | "affitto";
  lingua: "it" | "en";
  informativa_versione: string | null;
  ip_impronta: string | null;
}

export type Esito =
  | { ok: true; tipo: Exclude<Tipo, "lista">; richiesta: Omit<NuovaRichiesta, "ip_impronta" | "user_agent" | "sospetta"> }
  | { ok: true; tipo: "lista"; iscritto: Omit<NuovoIscritto, "ip_impronta"> }
  | { ok: false; campi: Record<string, string> };

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

/** Una stringa vuota vale come campo non compilato. */
const facoltativo = <T extends z.ZodType>(schema: T) =>
  z.preprocess((valore) => (typeof valore === "string" && valore.trim() === "" ? undefined : valore), schema.optional());

// Il messaggio di ogni regola è la chiave dell'errore in contenuti/*.ts (moduli.errori).
const nome = z.string("nome").trim().min(2, "nome").max(120, "nome");
const telefono = z
  .string("telefono")
  .trim()
  .max(30, "telefono")
  .refine((valore) => {
    const cifre = valore.replace(/\D/g, "");
    return cifre.length >= 6 && cifre.length <= 15;
  }, "telefono");
const email = z
  .string("email")
  .trim()
  .max(254, "email")
  .regex(EMAIL, "email")
  .transform((valore) => valore.toLowerCase());

const comune = {
  lingua: z.enum(["it", "en"]).catch("it"),
  pagina: facoltativo(z.string().trim().max(300)).catch(undefined),
  informativa: facoltativo(z.string().trim().max(60)).catch(undefined),
  interesse: facoltativo(z.string().trim().max(40)).catch(undefined),
  immobile: facoltativo(z.string().trim().regex(/^[a-z0-9-]{1,120}$/)).catch(undefined),
};

const schemi = {
  richiamata: z.object({ ...comune, nome, telefono }),
  contatto: z
    .object({
      ...comune,
      nome,
      email: facoltativo(email),
      telefono: facoltativo(telefono),
      messaggio: z.string("messaggio").trim().min(2, "messaggio").max(4000, "messaggio"),
    })
    .refine((dati) => Boolean(dati.email || dati.telefono), { message: "recapito", path: ["email"] }),
  vendita: z.object({
    ...comune,
    nome,
    telefono,
    indirizzo: z.string("indirizzo").trim().min(4, "indirizzo").max(200, "indirizzo"),
    stato_immobile: z.enum(["da_ristrutturare", "abitabile", "ristrutturato", "altro"]).catch("altro"),
    mq: z.preprocess(
      (valore) => {
        const numero = Number(String(valore ?? "").replace(",", ".").trim());
        return Number.isFinite(numero) ? numero : -1;
      },
      z.number().positive("mq").max(100000, "mq"),
    ),
  }),
  lista: z.object({
    ...comune,
    email,
    cerco: z.enum(["entrambi", "vendita", "affitto"]).catch("entrambi"),
    consenso: z
      .preprocess((valore) => valore === "si" || valore === "on" || valore === true, z.boolean())
      .refine((valore) => valore === true, "consenso"),
  }),
};

const ERRORI_NOTI = new Set(["nome", "telefono", "email", "recapito", "indirizzo", "mq", "messaggio", "consenso"]);

function erroriPerCampo(problemi: readonly { path: PropertyKey[]; message: string }[]): Record<string, string> {
  const campi: Record<string, string> = {};
  for (const problema of problemi) {
    const campo = String(problema.path[0] ?? "");
    if (!campo || campi[campo]) continue;
    campi[campo] = ERRORI_NOTI.has(problema.message) ? problema.message : campo;
  }
  return campi;
}

export function eTipo(valore: unknown): valore is Tipo {
  return typeof valore === "string" && (TIPI as readonly string[]).includes(valore);
}

/** Controlla e ripulisce i dati di un modulo. */
export function controlla(tipo: Tipo, dati: Record<string, unknown>): Esito {
  if (tipo === "lista") {
    const esito = schemi.lista.safeParse(dati);
    if (!esito.success) return { ok: false, campi: erroriPerCampo(esito.error.issues) };
    const d = esito.data;
    return {
      ok: true,
      tipo,
      iscritto: { email: d.email, cerco: d.cerco, lingua: d.lingua, informativa_versione: d.informativa ?? null },
    };
  }

  const esito = schemi[tipo].safeParse(dati);
  if (!esito.success) return { ok: false, campi: erroriPerCampo(esito.error.issues) };
  const d = esito.data as z.infer<typeof schemi.richiamata> &
    Partial<z.infer<typeof schemi.contatto>> &
    Partial<z.infer<typeof schemi.vendita>>;
  return {
    ok: true,
    tipo,
    richiesta: {
      tipo,
      nome: d.nome,
      telefono: d.telefono ?? null,
      email: d.email ?? null,
      messaggio: d.messaggio ?? null,
      interesse: d.interesse ?? null,
      immobile_slug: d.immobile ?? null,
      indirizzo: d.indirizzo ?? null,
      stato_immobile: d.stato_immobile ?? null,
      mq: d.mq ?? null,
      lingua: d.lingua,
      pagina: d.pagina ?? null,
      informativa_versione: d.informativa ?? null,
    },
  };
}
