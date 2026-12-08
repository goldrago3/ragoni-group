"use server";
// Le azioni della pagina Sicurezza. I controlli (password attuale, blocco dopo i tentativi
// falliti, registro) sono in src/server/auth/accesso.ts.
import { redirect } from "next/navigation";
import { cambiaPasswordDaDentro } from "@/server/auth/accesso";
import { richiediUtente } from "@/server/contesto";
import type { StatoModulo } from "@/app/accesso/tipi";

const testo = (dati: FormData, nome: string) => String(dati.get(nome) ?? "").slice(0, 200);

export async function cambiaPasswordAzione(_prima: StatoModulo, dati: FormData): Promise<StatoModulo> {
  await richiediUtente({}, "/sicurezza");
  const nuova = testo(dati, "password");
  if (nuova !== testo(dati, "conferma")) return { messaggio: "Le due password nuove non coincidono." };
  const esito = await cambiaPasswordDaDentro(testo(dati, "attuale"), nuova);
  if (!esito.ok) return { messaggio: esito.messaggio };
  redirect(esito.destinazione);
}
