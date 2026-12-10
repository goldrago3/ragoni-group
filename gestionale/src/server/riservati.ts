// I dati sensibili delle persone (codice fiscale, IBAN, documento d'identità): cifrati qui,
// prima di arrivare al database, con AES-256-GCM. Li legge e li scrive solo l'amministratore
// (la policy di contatti_riservati lo impone anche nel database); ogni lettura in chiaro
// finisce nel registro attività.
import "server-only";
import { z } from "zod";
import { ambiente, modalitaDemo } from "./ambiente";
import { CHIAVE_DEMO, contestoContatto, creaCifratore, ErroreCifratura, leggiChiavi, type Cifratore } from "./cifratura";
import { comeUtente, type Utente } from "./contesto";
import { ErroreDati, sql } from "./db";

let memorizzato: Cifratore | null = null;

/** Il cifratore con le chiavi dell'ambiente; in modalità dimostrativa una chiave fissa e dichiarata. */
export function cifratore(): Cifratore {
  if (memorizzato) return memorizzato;
  const chiavi = ambiente().GESTIONALE_CHIAVI_CIFRATURA ?? (modalitaDemo() ? CHIAVE_DEMO : undefined);
  if (!chiavi) throw new ErroreCifratura("Manca GESTIONALE_CHIAVI_CIFRATURA: senza chiavi i dati riservati non si cifrano e non si leggono.");
  memorizzato = creaCifratore(leggiChiavi(chiavi));
  return memorizzato;
}

export interface DatiRiservati {
  codiceFiscale: string | null;
  iban: string | null;
  documento: string | null;
}

/** Codice fiscale: 16 caratteri per le persone, 11 cifre per le società. */
const codiceFiscale = z
  .string()
  .trim()
  .toUpperCase()
  .regex(/^([A-Z0-9]{16}|\d{11})$/, "Codice fiscale non valido.");

/** IBAN: lettere e cifre, senza spazi, controllo del modulo 97. */
const iban = z
  .string()
  .transform((v) => v.replace(/\s+/g, "").toUpperCase())
  .refine((v) => /^[A-Z]{2}\d{2}[A-Z0-9]{11,30}$/.test(v) && ibanValido(v), "IBAN non valido.");

export const schemaRiservati = z.object({
  codiceFiscale: codiceFiscale.nullable(),
  iban: iban.nullable(),
  /** Tipo, numero, scadenza del documento d'identità, in testo libero. */
  documento: z.string().trim().max(500).nullable(),
});

function ibanValido(valore: string): boolean {
  const spostato = valore.slice(4) + valore.slice(0, 4);
  let resto = 0;
  for (const carattere of spostato) {
    const numero = /[A-Z]/.test(carattere) ? String(carattere.charCodeAt(0) - 55) : carattere;
    for (const cifra of numero) resto = (resto * 10 + Number(cifra)) % 97;
  }
  return resto === 1;
}

/** Legge e decifra (solo amministratore). null se non c'è niente o se non può vederli. */
export async function leggiRiservati(utente: Utente, contattoId: string): Promise<DatiRiservati | null> {
  if (!utente.eAdmin) return null;
  return comeUtente(utente, async (tx) => {
    const riga = await tx.una<{ codice_fiscale_cifrato: string | null; iban_cifrato: string | null; documento_cifrato: string | null }>(sql`
      select codice_fiscale_cifrato, iban_cifrato, documento_cifrato
      from public.contatti_riservati where contatto_id = ${contattoId}
    `);
    if (!riga) return null;
    const c = cifratore();
    await tx.esegui(sql`select public.registra_evento('esportazione_dati', ${JSON.stringify({ contatto: contattoId, motivo: "lettura dati riservati" })}::jsonb)`);
    return {
      codiceFiscale: riga.codice_fiscale_cifrato ? c.decifra(riga.codice_fiscale_cifrato, contestoContatto("codice_fiscale", contattoId)) : null,
      iban: riga.iban_cifrato ? c.decifra(riga.iban_cifrato, contestoContatto("iban", contattoId)) : null,
      documento: riga.documento_cifrato ? c.decifra(riga.documento_cifrato, contestoContatto("documento", contattoId)) : null,
    };
  });
}

/** Cifra e salva (solo amministratore). Un campo null cancella il dato. */
export async function salvaRiservati(utente: Utente, contattoId: string, dati: z.input<typeof schemaRiservati>): Promise<void> {
  if (!utente.eAdmin) throw new ErroreDati("permesso");
  const d = schemaRiservati.parse(dati);
  const c = cifratore();
  const cifra = (valore: string | null, campo: "codice_fiscale" | "iban" | "documento") =>
    valore ? c.cifra(valore, contestoContatto(campo, contattoId)) : null;
  await comeUtente(utente, (tx) =>
    tx.esegui(sql`
      insert into public.contatti_riservati
        (contatto_id, codice_fiscale_cifrato, iban_cifrato, documento_cifrato, iban_finale, chiave_versione)
      values (
        ${contattoId}, ${cifra(d.codiceFiscale, "codice_fiscale")}, ${cifra(d.iban, "iban")},
        ${cifra(d.documento, "documento")}, ${d.iban ? d.iban.slice(-4) : null}, ${c.versioneAttuale}
      )
      on conflict (contatto_id) do update set
        codice_fiscale_cifrato = excluded.codice_fiscale_cifrato,
        iban_cifrato = excluded.iban_cifrato,
        documento_cifrato = excluded.documento_cifrato,
        iban_finale = excluded.iban_finale,
        chiave_versione = excluded.chiave_versione,
        aggiornato_il = now()
    `),
  );
}

/** Una versione di chiave: usata da qualche riga, presente sul server, o tutte e due. */
export interface VersioneChiave {
  versione: number;
  /** Righe di contatti_riservati cifrate con questa versione. */
  righe: number;
  /** La chiave è nella configurazione del server: senza, quelle righe non si leggono. */
  configurata: boolean;
}

export interface StatoChiavi {
  /** La versione con cui il server cifra oggi: la più alta configurata. */
  attiva: number;
  /** Le versioni configurate o usate da almeno una riga, dalla più nuova. */
  versioni: VersioneChiave[];
  /** Righe cifrate con una versione più vecchia dell'attiva: quelle che «ricifra» riscrive. */
  daRicifrare: number;
}

export interface EsitoRicifra {
  /** Righe riscritte con la chiave attiva. */
  righe: number;
  /** La versione della chiave attiva, quella usata. */
  versione: number;
}

/**
 * Le chiavi toccano tutti i dati riservati: solo l'amministratore con la seconda verifica. Il
 * database lo ricontrolla (la policy di contatti_riservati usa e_admin(), che vuole aal2).
 */
function soloAdminVerificato(utente: Utente): void {
  if (!utente.eAdmin || utente.aal !== "aal2") throw new ErroreDati("permesso");
}

/**
 * Quante righe usano ciascuna versione di chiave e quale è l'attiva (Impostazioni › Chiavi di
 * cifratura). Conta la colonna chiave_versione, che salvaRiservati e ricifraTutto scrivono
 * insieme ai dati. `opzioni.cifratore` serve alle prove; di norma è quello dell'ambiente.
 */
export async function statoChiavi(utente: Utente, opzioni: { cifratore?: Cifratore } = {}): Promise<StatoChiavi> {
  soloAdminVerificato(utente);
  const c = opzioni.cifratore ?? cifratore();
  const usate = await comeUtente(utente, (tx) =>
    tx.righe<{ versione: number; righe: number }>(sql`
      select chiave_versione as versione, count(*)::integer as righe
      from public.contatti_riservati group by chiave_versione
    `),
  );
  const conteggi = new Map(usate.map((r) => [Number(r.versione), Number(r.righe)]));
  const versioni = [...new Set([...c.versioni, ...conteggi.keys()])]
    .sort((a, b) => b - a)
    .map((versione) => ({ versione, righe: conteggi.get(versione) ?? 0, configurata: c.versioni.includes(versione) }));
  return {
    attiva: c.versioneAttuale,
    versioni,
    daRicifrare: versioni.filter((v) => v.versione < c.versioneAttuale).reduce((somma, v) => somma + v.righe, 0),
  };
}

/**
 * Rotazione delle chiavi: riscrive con la chiave attiva i dati cifrati con una più vecchia. Tutto
 * in una transazione: se una riga non si apre (chiave vecchia già tolta, dato rovinato) non cambia
 * niente e l'errore lo dice. L'evento «chiavi_ricifrate» resta nel registro con il numero di righe.
 * Si lancia da Impostazioni › Chiavi di cifratura dopo aver aggiunto la chiave nuova (SICUREZZA.md).
 * `versioneAttesa` è la chiave attiva che l'amministratore ha visto quando ha confermato: se nel
 * frattempo è cambiata (un rilascio con una chiave in più) si ferma, invece di usarne un'altra.
 */
export async function ricifraTutto(
  utente: Utente,
  opzioni: { versioneAttesa?: number; cifratore?: Cifratore } = {},
): Promise<EsitoRicifra> {
  soloAdminVerificato(utente);
  const c = opzioni.cifratore ?? cifratore();
  if (opzioni.versioneAttesa !== undefined && opzioni.versioneAttesa !== c.versioneAttuale) {
    throw new ErroreDati(
      "regola",
      `La chiave attiva è cambiata: ora è la versione ${c.versioneAttuale}. Ricarica la pagina e controlla prima di ricifrare.`,
    );
  }
  return comeUtente(utente, async (tx) => {
    const righe = await tx.righe<{
      contatto_id: string;
      codice_fiscale_cifrato: string | null;
      iban_cifrato: string | null;
      documento_cifrato: string | null;
    }>(sql`
      select contatto_id, codice_fiscale_cifrato, iban_cifrato, documento_cifrato
      from public.contatti_riservati where chiave_versione < ${c.versioneAttuale}
      order by contatto_id
      for update
    `);
    for (const r of righe) {
      const ricifra = (valore: string | null, campo: "codice_fiscale" | "iban" | "documento") =>
        valore ? c.ricifra(valore, contestoContatto(campo, r.contatto_id)) : null;
      await tx.esegui(sql`
        update public.contatti_riservati set
          codice_fiscale_cifrato = ${ricifra(r.codice_fiscale_cifrato, "codice_fiscale")},
          iban_cifrato = ${ricifra(r.iban_cifrato, "iban")},
          documento_cifrato = ${ricifra(r.documento_cifrato, "documento")},
          chiave_versione = ${c.versioneAttuale}
        where contatto_id = ${r.contatto_id}
      `);
    }
    const esito = { righe: righe.length, versione: c.versioneAttuale };
    await tx.esegui(sql`select public.registra_evento('chiavi_ricifrate', ${JSON.stringify(esito)}::jsonb)`);
    return esito;
  });
}
