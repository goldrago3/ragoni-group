// Le variabili d'ambiente del gestionale, controllate una volta sola. I nomi sono in
// .env.example; i valori veri stanno solo su Vercel (mai nel repository).
import "server-only";
import { z } from "zod";
import { SEGRETO_DIMOSTRATIVO } from "./auth/scadenza";

const schema = z.object({
  NODE_ENV: z.enum(["development", "production", "test"]).default("development"),
  /** Modalità dimostrativa: PGlite locale e accesso finto. Solo in sviluppo (next.config.ts blocca il build). */
  GESTIONALE_DEMO: z.enum(["0", "1"]).optional(),
  /** Indirizzo pubblico del gestionale, per esempio https://app.ragonigroup.com. */
  GESTIONALE_URL: z.url().optional(),
  /** Segreto per firmare cookie e link (almeno 32 caratteri casuali). */
  GESTIONALE_SEGRETO: z.string().min(32).optional(),
  /**
   * Chiavi di cifratura dei dati sensibili, in base64 (32 byte ciascuna), con la loro versione:
   * «1:BASE64,2:BASE64». Si cifra con la più alta, si decifra con quella scritta sul dato.
   */
  GESTIONALE_CHIAVI_CIFRATURA: z.string().optional(),
  DATABASE_URL: z.string().optional(),
  DATABASE_CA_CERT: z.string().optional(),
  NEXT_PUBLIC_SUPABASE_URL: z.url().optional(),
  NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: z.string().optional(),
  SUPABASE_SECRET_KEY: z.string().optional(),
  /**
   * Il Deploy Hook di Vercel del sito pubblico (Settings > Git > Deploy Hooks): il sito è statico
   * e legge la vetrina al build, quindi dopo un cambio il gestionale chiede un build nuovo.
   * Senza, la vetrina cambia sul sito solo al prossimo build.
   */
  SITO_DEPLOY_HOOK: z.url().refine((v) => v.startsWith("https://api.vercel.com/"), "Deve essere un Deploy Hook di Vercel.").optional(),
  /** Fornitore per l'invio delle fatture allo SDI: «finto» finché Luca non sceglie. */
  SDI_FORNITORE: z.string().optional(),
  /** La scrive Next durante `next build` («phase-production-build»); a server acceso non c'è. */
  NEXT_PHASE: z.string().optional(),
});

/**
 * In produzione le connessioni verso Supabase si verificano sempre (ASVS V12.3.1, V12.3.2,
 * V12.3.4): il database con il certificato della CA di Supabase, Auth e Storage in HTTPS. Senza,
 * il server non parte invece di collegarsi senza controllare con chi parla. Restano fuori la
 * modalità dimostrativa (che in produzione si ferma da sola, modalitaDemo) e `next build`, che
 * gira senza segreti (CI) e non si collega a niente: le pagine si disegnano solo a richiesta.
 */
const schemaVerificato = schema.superRefine((a, contesto) => {
  if (a.NODE_ENV !== "production" || a.GESTIONALE_DEMO === "1" || a.NEXT_PHASE === "phase-production-build") return;
  if (!a.DATABASE_CA_CERT?.includes("BEGIN CERTIFICATE")) {
    contesto.addIssue({ code: "custom", path: ["DATABASE_CA_CERT"], message: "In produzione serve il certificato della CA (PEM)." });
  }
  if (a.NEXT_PUBLIC_SUPABASE_URL && !a.NEXT_PUBLIC_SUPABASE_URL.startsWith("https://")) {
    contesto.addIssue({ code: "custom", path: ["NEXT_PUBLIC_SUPABASE_URL"], message: "In produzione l'indirizzo è in HTTPS." });
  }
});

export type Ambiente = z.infer<typeof schema>;

/**
 * Controlla le variabili. L'errore dice solo i nomi delle variabili sbagliate, mai i valori
 * (finirebbero nei log).
 */
export function controllaAmbiente(variabili: Record<string, string | undefined>): Ambiente {
  const esito = schemaVerificato.safeParse(variabili);
  if (!esito.success) {
    const nomi = [...new Set(esito.error.issues.map((i) => i.path.join(".")))].join(", ");
    throw new Error(`Configurazione non valida: controlla ${nomi}`);
  }
  return esito.data;
}

let letto: Ambiente | null = null;

export function ambiente(): Ambiente {
  letto ??= controllaAmbiente(process.env);
  return letto;
}

/** La modalità dimostrativa è attiva solo se chiesta esplicitamente e mai in produzione. */
export function modalitaDemo(): boolean {
  const a = ambiente();
  if (a.GESTIONALE_DEMO !== "1") return false;
  if (a.NODE_ENV === "production") {
    throw new Error("La modalità dimostrativa non può girare in produzione.");
  }
  return true;
}

/** Il segreto per firme e impronte. In modalità dimostrativa ne basta uno fisso e dichiarato. */
export function segreto(): string {
  const a = ambiente();
  if (a.GESTIONALE_SEGRETO) return a.GESTIONALE_SEGRETO;
  if (modalitaDemo()) return SEGRETO_DIMOSTRATIVO;
  throw new Error("Manca GESTIONALE_SEGRETO.");
}

/** Variabile obbligatoria fuori dalla modalità dimostrativa. */
export function richiesta<K extends keyof Ambiente>(nome: K): NonNullable<Ambiente[K]> {
  const valore = ambiente()[nome];
  if (valore === undefined || valore === null || valore === "") {
    throw new Error(`Manca la variabile d'ambiente ${String(nome)}.`);
  }
  return valore as NonNullable<Ambiente[K]>;
}
