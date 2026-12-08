// Quale accesso usare: Supabase Auth in produzione, quello finto in modalità dimostrativa.
import "server-only";
import { modalitaDemo } from "../ambiente";
import { accessoDemo } from "./demo";
import { accessoSupabase } from "./supabase";
import type { ServizioAccesso } from "./tipi";

export type { AttivazioneMfa, ServizioAccesso, SessioneAccesso } from "./tipi";

export function servizioAccesso(): ServizioAccesso {
  return modalitaDemo() ? accessoDemo() : accessoSupabase();
}
