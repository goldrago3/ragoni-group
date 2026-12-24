// I parametri in vigore a una data, letti da public.parametri e ricomposti nella forma che il
// motore dei conti si aspetta (con la data di validità di ogni gruppo). Se un gruppo manca o
// è scritto male, il calcolo si ferma con un messaggio: mai un valore inventato nel codice.
import "server-only";
import { completaParametriImposte, type ParametriConti, type ParametriImposte } from "@/conti";
import { sql, type Transazione } from "./db";

export interface ParametriAste {
  validiDal: string;
  /** Offerta minima come frazione del prezzo base (0,75). */
  offertaMinima: number;
  /** Ribasso massimo a ogni esperimento deserto (0,25). */
  ribasso: number;
}

export interface ParametriInVigore {
  conti: ParametriConti;
  aste: ParametriAste;
  /** I gruppi in vigore che sono ancora valori di esempio: il gestionale lo mostra in un avviso. */
  diEsempio: string[];
  /** Tutti i gruppi, così come sono nel database (per conservazione, società e simili). */
  grezzi: Record<string, { valore: Record<string, unknown>; validoDal: string; esempio: boolean }>;
}

const NOMI_GRUPPI: Record<string, string> = {
  calcolo: "calcolo",
  vendite: "prezzi di vendita",
  imposte: "imposte",
  max_veloce: "max veloce",
  renovation: "listino Renovation",
  aste: "aste",
  conservazione: "conservazione dei dati",
  societa: "dati delle società",
};

export function nomeGruppo(chiave: string): string {
  return NOMI_GRUPPI[chiave] ?? chiave;
}

export class ParametriMancanti extends Error {
  constructor(gruppi: string[]) {
    super(`Mancano i parametri: ${gruppi.map(nomeGruppo).join(", ")}. L'amministratore li imposta in Impostazioni > Parametri.`);
    this.name = "ParametriMancanti";
  }
}

/** I parametri in vigore a `data` (AAAA-MM-GG; oggi se manca), con i permessi di chi chiede. */
export async function parametriInVigore(tx: Transazione, data?: string): Promise<ParametriInVigore> {
  const righe = await tx.righe<{ chiave: string; valore: Record<string, unknown>; valido_dal: string; esempio: boolean }>(sql`
    select distinct on (chiave) chiave, valore, valido_dal::text as valido_dal, esempio
    from public.parametri
    where valido_dal <= coalesce(${data ?? null}::date, current_date)
    order by chiave, valido_dal desc, creato_il desc
  `);
  const grezzi: ParametriInVigore["grezzi"] = {};
  for (const r of righe) grezzi[r.chiave] = { valore: r.valore, validoDal: r.valido_dal, esempio: r.esempio };

  const servono = ["calcolo", "vendite", "imposte", "max_veloce", "renovation", "aste"];
  const mancanti = servono.filter((k) => !grezzi[k]);
  if (mancanti.length > 0) throw new ParametriMancanti(mancanti);

  const gruppo = <T>(chiave: string): T => {
    const g = grezzi[chiave] as { valore: Record<string, unknown>; validoDal: string };
    return { ...g.valore, validiDal: g.validoDal } as T;
  };
  return {
    conti: {
      calcolo: gruppo("calcolo"),
      vendite: gruppo("vendite"),
      // Il regime «Impresa IVA 4%» è arrivato dopo i parametri iniziali: nel database lo aggiunge la
      // migrazione 0047. Dove manca ancora (una versione più vecchia, letta a una data passata) il
      // motore lo ricava da «Impresa IVA 10%». Qui si legge sempre completo, così chi mostra i
      // parametri e chi li salva con un calcolo ha tutti i regimi.
      imposte: completaParametriImposte(gruppo<ParametriImposte>("imposte")),
      maxVeloce: gruppo("max_veloce"),
      renovation: gruppo("renovation"),
    },
    aste: gruppo("aste"),
    diEsempio: righe.filter((r) => r.esempio).map((r) => r.chiave),
    grezzi,
  };
}

/**
 * I gruppi in vigore oggi che hanno ancora i valori di esempio della migrazione (nomi leggibili).
 * Per l'avviso in testa alle pagine interne: chi non legge i parametri ottiene un elenco vuoto.
 */
export async function gruppiDiEsempio(tx: Transazione): Promise<string[]> {
  const righe = await tx.righe<{ chiave: string }>(sql`
    select p.chiave from (
      select distinct on (chiave) chiave, esempio
      from public.parametri
      where valido_dal <= current_date
      order by chiave, valido_dal desc, creato_il desc
    ) p
    where p.esempio
    order by p.chiave
  `);
  return righe.map((r) => nomeGruppo(r.chiave));
}
