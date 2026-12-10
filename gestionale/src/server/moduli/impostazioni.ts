// Impostazioni del gestionale: versioni dei parametri, persone e inviti, token MCP, registro
// attività. Ogni query gira con i permessi di chi chiede (comeUtente): le policy decidono
// comunque. Qui si aggiungono le regole che il database non può sapere (l'amministratore non
// sospende sé stesso) e si tengono insieme i passi che toccano anche l'accesso (inviti).
import "server-only";
import { headers } from "next/headers";
import { eDataIso } from "@/conti";
import { ambiente } from "@/server/ambiente";
import { servizioAccesso, type ServizioAccesso } from "@/server/auth";
import { azzeraSecondaVerifica } from "@/server/auth/accesso";
import { comeUtente, type Utente } from "@/server/contesto";
import { ErroreDati, sql, type Frammento, type Transazione } from "@/server/db";
import { eInterno, eRuolo, NOMI_RUOLI, type Ruolo } from "@/server/ruoli";
import { nuovoToken } from "../../../mcp/token";

type Oggetto = Record<string, unknown>;

const ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

async function evento(tx: Transazione, nome: string, dettagli: Oggetto): Promise<void> {
  await tx.esegui(sql`select public.registra_evento(${nome}, ${JSON.stringify(dettagli)}::jsonb)`);
}

/** L'indirizzo del gestionale (per link e istruzioni): quello configurato, altrimenti quello della richiesta. */
export async function indirizzoGestionale(): Promise<string> {
  const configurato = ambiente().GESTIONALE_URL;
  if (configurato) return new URL(configurato).origin;
  const intestazioni = await headers();
  const host = intestazioni.get("x-forwarded-host") ?? intestazioni.get("host") ?? "localhost:3000";
  const protocollo = intestazioni.get("x-forwarded-proto") ?? (host.startsWith("localhost") ? "http" : "https");
  return `${protocollo}://${host}`;
}

// ── Parametri ────────────────────────────────────────────────────────────────────────────────

export interface VersioneParametri {
  id: string;
  chiave: string;
  valore: Oggetto;
  /** AAAA-MM-GG */
  validoDal: string;
  esempio: boolean;
  nota: string | null;
  creatoIl: string;
  autore: string | null;
}

const CHIAVE_PARAMETRI = /^[a-z][a-z0-9_]{0,59}$/;

/**
 * Tutte le versioni (di un gruppo, o di tutti), dalla più recente, e la data di oggi per il
 * database: è la stessa che usa parametriInVigore, così pagina e conti dicono la stessa cosa.
 * I soci le leggono; chi non è interno riceve un elenco vuoto (policy parametri_lettura).
 */
export async function storicoParametri(utente: Utente, chiave?: string): Promise<{ oggi: string; versioni: VersioneParametri[] }> {
  if (chiave !== undefined && !CHIAVE_PARAMETRI.test(chiave)) return { oggi: "", versioni: [] };
  return comeUtente(utente, async (tx) => {
    const oggi = await tx.una<{ oggi: string }>(sql`select current_date::text as oggi`);
    const righe = await tx.righe<{
      id: string;
      chiave: string;
      valore: Oggetto;
      valido_dal: string;
      esempio: boolean;
      nota: string | null;
      creato_il: string;
      autore: string | null;
    }>(sql`
      select p.id, p.chiave, p.valore, p.valido_dal::text as valido_dal, p.esempio, p.nota,
        p.creato_il::text as creato_il, pr.nome as autore
      from public.parametri p
      left join public.profili pr on pr.id = p.creato_da
      where ${chiave === undefined ? sql`true` : sql`p.chiave = ${chiave}`}
      order by p.chiave, p.valido_dal desc, p.creato_il desc
      limit 2000
    `);
    return {
      oggi: oggi?.oggi ?? "",
      versioni: righe.map((r) => ({
        id: r.id,
        chiave: r.chiave,
        valore: r.valore,
        validoDal: r.valido_dal,
        esempio: r.esempio,
        nota: r.nota,
        creatoIl: r.creato_il,
        autore: r.autore,
      })),
    };
  });
}

export interface NuovaVersione {
  chiave: string;
  valore: Oggetto;
  validoDal: string;
  nota: string;
}

/**
 * Una versione nuova di un gruppo: non si sovrascrive mai niente, si aggiunge una riga con la
 * sua data di validità. Solo l'amministratore (policy parametri_nuova_versione_admin), sempre
 * con esempio = false: una versione scritta da una persona non è più un valore di esempio.
 */
export async function creaVersioneParametri(utente: Utente, versione: NuovaVersione): Promise<string> {
  if (!utente.eAdmin) throw new ErroreDati("permesso", "Solo l'amministratore crea versioni nuove dei parametri.");
  if (!CHIAVE_PARAMETRI.test(versione.chiave)) throw new ErroreDati("vincolo", "Gruppo di parametri non valido.");
  if (!eDataIso(versione.validoDal)) throw new ErroreDati("vincolo", "Data di validità non valida.");
  const nota = versione.nota.trim();
  if (nota.length === 0 || nota.length > 500) throw new ErroreDati("vincolo", "Scrivi una nota di al massimo 500 caratteri.");
  const riga = await comeUtente(utente, (tx) =>
    tx.una<{ id: string }>(sql`
      insert into public.parametri (chiave, valore, valido_dal, esempio, nota)
      values (${versione.chiave}, ${JSON.stringify(versione.valore)}::jsonb, ${versione.validoDal}::date, false, ${nota})
      returning id
    `),
  );
  if (!riga) throw new ErroreDati("permesso");
  return riga.id;
}

// ── Persone e inviti ─────────────────────────────────────────────────────────────────────────

/** Lo stato della seconda verifica, come risulta dal registro (attivazioni, verifiche, azzeramenti). */
export type StatoMfa = "attiva" | "azzerata" | "non_risulta";

export interface Persona {
  id: string;
  nome: string;
  email: string;
  ruolo: Ruolo;
  lingua: "it" | "en";
  attivo: boolean;
  admin: boolean;
  contattoId: string | null;
  contattoNome: string | null;
  creatoIl: string;
  ultimoAccesso: string | null;
  mfa: StatoMfa;
  mfaQuando: string | null;
}

/** Il registro dice se la seconda verifica è attiva: l'ultima attivazione o verifica dopo l'ultimo azzeramento. */
export function statoMfaDa(ultimaVerifica: string | null, ultimoAzzeramento: string | null): StatoMfa {
  const verifica = ultimaVerifica ? Date.parse(ultimaVerifica) : null;
  const azzeramento = ultimoAzzeramento ? Date.parse(ultimoAzzeramento) : null;
  if (verifica !== null && (azzeramento === null || verifica > azzeramento)) return "attiva";
  if (azzeramento !== null) return "azzerata";
  return "non_risulta";
}

function mfaDi(verifica: string | null, azzeramento: string | null): { mfa: StatoMfa; mfaQuando: string | null } {
  const mfa = statoMfaDa(verifica, azzeramento);
  return { mfa, mfaQuando: mfa === "attiva" ? verifica : mfa === "azzerata" ? azzeramento : null };
}

type RigaPersona = {
  id: string;
  nome: string;
  email: string;
  ruolo: string;
  lingua: string;
  attivo: boolean;
  admin: boolean;
  contatto_id: string | null;
  contatto_nome: string | null;
  creato_il: string;
  ultimo_accesso: string | null;
  mfa_verifica: string | null;
  mfa_azzerata: string | null;
};

async function leggiPersone(utente: Utente, filtro: Frammento): Promise<Persona[]> {
  const righe = await comeUtente(utente, (tx) =>
    tx.righe<RigaPersona>(sql`
      with eventi as (
        select case when r.evento = 'mfa_azzerata' then r.dopo ->> 'utente' else r.utente_id::text end as persona,
          r.evento, r.quando
        from public.registro r
        where r.tabella = 'eventi' and r.evento in ('accesso', 'mfa_attivata', 'mfa_verificata', 'mfa_azzerata')
      ),
      per_persona as (
        select persona,
          max(quando) filter (where evento = 'accesso') as ultimo_accesso,
          max(quando) filter (where evento in ('mfa_attivata', 'mfa_verificata')) as mfa_verifica,
          max(quando) filter (where evento = 'mfa_azzerata') as mfa_azzerata
        from eventi group by persona
      )
      select p.id, p.nome, p.email, p.ruolo, p.lingua, p.attivo,
        exists (select 1 from public.amministratori a where a.id = p.id) as admin,
        p.contatto_id, k.nome as contatto_nome, p.creato_il::text as creato_il,
        e.ultimo_accesso::text as ultimo_accesso, e.mfa_verifica::text as mfa_verifica, e.mfa_azzerata::text as mfa_azzerata
      from public.profili p
      left join public.contatti k on k.id = p.contatto_id
      left join per_persona e on e.persona = p.id::text
      where ${filtro}
      order by p.attivo desc, p.nome
      limit 500
    `),
  );
  return righe.flatMap((r) =>
    eRuolo(r.ruolo)
      ? [
          {
            id: r.id,
            nome: r.nome,
            email: r.email,
            ruolo: r.ruolo,
            lingua: r.lingua === "en" ? ("en" as const) : ("it" as const),
            attivo: r.attivo,
            admin: r.admin,
            contattoId: r.contatto_id,
            contattoNome: r.contatto_nome,
            creatoIl: r.creato_il,
            ultimoAccesso: r.ultimo_accesso,
            ...mfaDi(r.mfa_verifica, r.mfa_azzerata),
          },
        ]
      : [],
  );
}

/** Le persone con un accesso. Solo l'amministratore: per gli altri l'elenco è vuoto. */
export async function elencoPersone(utente: Utente): Promise<Persona[]> {
  if (!utente.eAdmin) return [];
  return leggiPersone(utente, sql`true`);
}

export async function personaDa(utente: Utente, id: string): Promise<Persona | null> {
  if (!utente.eAdmin || !ID.test(id)) return null;
  return (await leggiPersone(utente, sql`p.id = ${id}`))[0] ?? null;
}

export type StatoInvito = "in_attesa" | "accettato" | "revocato" | "scaduto";

export interface Invito {
  id: string;
  email: string;
  nome: string;
  ruolo: Ruolo;
  lingua: "it" | "en";
  contattoId: string | null;
  contattoNome: string | null;
  invitatoDa: string | null;
  creatoIl: string;
  scadeIl: string;
  accettatoIl: string | null;
  revocatoIl: string | null;
  stato: StatoInvito;
}

type RigaInvito = {
  id: string;
  email: string;
  nome: string;
  ruolo: string;
  lingua: string;
  contatto_id: string | null;
  contatto_nome: string | null;
  invitato_da: string | null;
  creato_il: string;
  scade_il: string;
  accettato_il: string | null;
  revocato_il: string | null;
  stato: StatoInvito;
};

/** Gli inviti, prima quelli in attesa. Solo l'amministratore (policy inviti_admin). */
export async function elencoInviti(utente: Utente, limite = 100): Promise<Invito[]> {
  if (!utente.eAdmin) return [];
  const righe = await comeUtente(utente, (tx) =>
    tx.righe<RigaInvito>(sql`
      select i.id, i.email, i.nome, i.ruolo, i.lingua, i.contatto_id, k.nome as contatto_nome,
        p.nome as invitato_da, i.creato_il::text as creato_il, i.scade_il::text as scade_il,
        i.accettato_il::text as accettato_il, i.revocato_il::text as revocato_il,
        case
          when i.accettato_il is not null then 'accettato'
          when i.revocato_il is not null then 'revocato'
          when i.scade_il <= now() then 'scaduto'
          else 'in_attesa'
        end as stato
      from public.inviti i
      left join public.contatti k on k.id = i.contatto_id
      left join public.profili p on p.id = i.invitato_da
      order by (i.accettato_il is null and i.revocato_il is null and i.scade_il > now()) desc, i.creato_il desc
      limit ${Math.min(Math.max(Math.trunc(limite), 1), 500)}
    `),
  );
  return righe.flatMap((r) =>
    eRuolo(r.ruolo)
      ? [
          {
            id: r.id,
            email: r.email,
            nome: r.nome,
            ruolo: r.ruolo,
            lingua: r.lingua === "en" ? ("en" as const) : ("it" as const),
            contattoId: r.contatto_id,
            contattoNome: r.contatto_nome,
            invitatoDa: r.invitato_da,
            creatoIl: r.creato_il,
            scadeIl: r.scade_il,
            accettatoIl: r.accettato_il,
            revocatoIl: r.revocato_il,
            stato: r.stato,
          },
        ]
      : [],
  );
}

/** Un type, non un'interface: tx.righe<T> vuole T assegnabile a Riga. */
export type ContattoInvitabile = {
  id: string;
  nome: string;
  azienda: string | null;
  email: string | null;
  categorie: string[];
};

/**
 * Le schede della rubrica che si possono legare a un invito: non archiviate, non cancellate per
 * la privacy e non già collegate all'accesso di qualcuno.
 */
export async function contattiInvitabili(utente: Utente): Promise<ContattoInvitabile[]> {
  if (!utente.eAdmin) return [];
  return comeUtente(utente, (tx) =>
    tx.righe<ContattoInvitabile>(sql`
      select k.id, k.nome, k.azienda, k.email, k.categorie
      from public.contatti k
      where not k.archiviato and k.anonimizzato_il is null
        and not exists (select 1 from public.profili p where p.contatto_id = k.id)
      order by lower(k.nome)
      limit 1000
    `),
  );
}

export interface DatiInvito {
  email: string;
  nome: string;
  ruolo: Ruolo;
  lingua: "it" | "en";
  contattoId?: string | undefined;
}

/** I due passi dell'accesso che servono agli inviti: si possono sostituire nelle prove. */
export type AccessoInviti = Pick<ServizioAccesso, "invita" | "eliminaUtente">;

/**
 * Gli accessi creati per inviti mai accettati e ormai revocati o scaduti: si tolgono, così il
 * link vecchio non apre più niente e la stessa email si può invitare di nuovo.
 */
async function accessiNonUsati(utente: Utente, condizione: Frammento): Promise<string[]> {
  const righe = await comeUtente(utente, (tx) =>
    tx.righe<{ utente_id: string }>(sql`
      select distinct i.utente_id from public.inviti i
      where i.utente_id is not null and i.accettato_il is null
        and (i.revocato_il is not null or i.scade_il <= now())
        and not exists (select 1 from public.profili p where p.id = i.utente_id)
        and not exists (
          select 1 from public.inviti altro
          where altro.utente_id = i.utente_id and altro.accettato_il is null
            and altro.revocato_il is null and altro.scade_il > now())
        and ${condizione}
    `),
  );
  return righe.map((r) => r.utente_id);
}

async function eliminaAccessi(accesso: Pick<ServizioAccesso, "eliminaUtente">, utenti: readonly string[]): Promise<number> {
  let eliminati = 0;
  for (const id of utenti) {
    try {
      await accesso.eliminaUtente(id);
      eliminati += 1;
    } catch (errore) {
      console.error("[impostazioni] accesso non eliminato:", errore instanceof Error ? errore.name : typeof errore);
    }
  }
  return eliminati;
}

/**
 * Invita una persona: crea il suo accesso (in produzione Supabase manda l'email; nella
 * dimostrazione torna il link da copiare) e scrive l'invito con ruolo, lingua e scheda in rubrica.
 * Se la scrittura dell'invito non riesce, l'accesso appena creato si toglie.
 */
export async function invitaPersona(
  utente: Utente,
  dati: DatiInvito,
  accesso: AccessoInviti = servizioAccesso(),
): Promise<{ invitoId: string; email: string; link?: string }> {
  if (!utente.eAdmin) throw new ErroreDati("permesso", "Solo l'amministratore invita persone nel gestionale.");
  const email = dati.email.trim().toLowerCase();
  const contatto = dati.contattoId ?? null;

  const ostacolo = await comeUtente(utente, (tx) =>
    tx.una<{ profilo: boolean; invito: boolean; contatto: boolean | null; collegato: string | null }>(sql`
      select
        exists (select 1 from public.profili where email = ${email}) as profilo,
        exists (select 1 from public.inviti where email = ${email} and accettato_il is null
          and revocato_il is null and scade_il > now()) as invito,
        case when ${contatto}::uuid is null then null
          else exists (select 1 from public.contatti where id = ${contatto}::uuid and anonimizzato_il is null) end as contatto,
        (select nome from public.profili where contatto_id = ${contatto}::uuid limit 1) as collegato
    `),
  );
  if (!ostacolo) throw new ErroreDati("permesso");
  if (ostacolo.profilo) throw new ErroreDati("doppione", "Questa email ha già un accesso: cambia il ruolo della persona dall'elenco.");
  if (ostacolo.invito) throw new ErroreDati("doppione", "C'è già un invito in attesa per questa email: revocalo prima di mandarne un altro.");
  if (ostacolo.contatto === false) throw new ErroreDati("collegamento", "La scheda della rubrica scelta non esiste più.");
  if (ostacolo.collegato) throw new ErroreDati("doppione", `Questa scheda della rubrica è già collegata all'accesso di ${ostacolo.collegato}.`);

  // Inviti vecchi della stessa email, mai accettati: il loro accesso si toglie prima di crearne uno nuovo.
  await eliminaAccessi(accesso, await accessiNonUsati(utente, sql`i.email = ${email}`));

  let creato: { utenteId: string; link?: string };
  try {
    creato = await accesso.invita(email);
  } catch (errore) {
    console.error("[impostazioni] invito non creato:", errore instanceof Error ? errore.name : typeof errore);
    throw new ErroreDati(
      "regola",
      "Non è stato possibile creare l'accesso per questa email: forse esiste già un account con lo stesso indirizzo. Nessun invito è partito.",
    );
  }

  try {
    const invitoId = await comeUtente(utente, async (tx) => {
      const riga = await tx.una<{ id: string }>(sql`
        insert into public.inviti (email, nome, ruolo, lingua, contatto_id, utente_id)
        values (${email}, ${dati.nome.trim()}, ${dati.ruolo}, ${dati.lingua}, ${contatto}::uuid, ${creato.utenteId}::uuid)
        returning id
      `);
      if (!riga) throw new ErroreDati("permesso");
      // Nel registro né l'email né il nome: il registro non si cancella mai.
      await evento(tx, "invito_inviato", { invito: riga.id, ruolo: dati.ruolo });
      return riga.id;
    });
    return { invitoId, email, ...(creato.link ? { link: creato.link } : {}) };
  } catch (errore) {
    await eliminaAccessi(accesso, [creato.utenteId]);
    throw errore;
  }
}

/** Revoca un invito non ancora accettato: il link non apre più niente. */
export async function revocaInvito(
  utente: Utente,
  id: string,
  accesso: Pick<ServizioAccesso, "eliminaUtente"> = servizioAccesso(),
): Promise<{ email: string }> {
  if (!utente.eAdmin) throw new ErroreDati("permesso", "Solo l'amministratore revoca gli inviti.");
  if (!ID.test(id)) throw new ErroreDati("non_trovato", "Invito non trovato.");
  const revocato = await comeUtente(utente, async (tx) => {
    const riga = await tx.una<{ email: string }>(sql`
      update public.inviti set revocato_il = now()
      where id = ${id} and accettato_il is null and revocato_il is null
      returning email
    `);
    if (riga) return riga;
    const visto = await tx.una(sql`select 1 from public.inviti where id = ${id}`);
    throw visto ? new ErroreDati("regola", "Questo invito è già stato accettato o revocato.") : new ErroreDati("non_trovato", "Invito non trovato.");
  });
  await eliminaAccessi(accesso, await accessiNonUsati(utente, sql`i.id = ${id}`));
  return revocato;
}

function nonSuSeStesso(utente: Utente, id: string, messaggio: string): void {
  if (id === utente.id) throw new ErroreDati("regola", messaggio);
}

/** Revoca i token ancora validi di una persona, con un evento per ciascuno. */
async function revocaTokenDi(tx: Transazione, id: string, motivo: string): Promise<number> {
  const token = await tx.righe<{ id: string }>(sql`
    update public.token_mcp set revocato_il = now()
    where utente_id = ${id} and revocato_il is null
    returning id
  `);
  for (const t of token) await evento(tx, "token_revocato", { token: t.id, utente: id, motivo });
  return token.length;
}

/** I ruoli che vedono solo i dati della propria scheda in rubrica: senza scheda l'area riservata è vuota. */
const RUOLI_CON_SCHEDA: ReadonlySet<Ruolo> = new Set<Ruolo>(["investitore", "cliente"]);

/**
 * Cambia il ruolo di una persona. L'amministratore non cambia il proprio (resterebbe senza chi
 * amministra). Chi diventa esterno perde i token MCP: servono solo a chi lavora nel gestionale.
 * Investitore e cliente richiedono la scheda in rubrica collegata all'accesso, come nell'invito.
 */
export async function cambiaRuolo(utente: Utente, id: string, ruolo: Ruolo): Promise<{ nome: string; prima: Ruolo; tokenRevocati: number }> {
  if (!utente.eAdmin) throw new ErroreDati("permesso", "Solo l'amministratore cambia i ruoli.");
  if (!ID.test(id)) throw new ErroreDati("non_trovato", "Persona non trovata.");
  nonSuSeStesso(utente, id, "Non puoi cambiare il tuo ruolo: resteresti senza amministratore.");
  return comeUtente(utente, async (tx) => {
    const prima = await tx.una<{ nome: string; ruolo: string; contatto_id: string | null }>(
      sql`select nome, ruolo, contatto_id from public.profili where id = ${id} for update`,
    );
    if (!prima || !eRuolo(prima.ruolo)) throw new ErroreDati("non_trovato", "Persona non trovata.");
    if (prima.ruolo === ruolo) throw new ErroreDati("regola", "La persona ha già questo ruolo.");
    if (RUOLI_CON_SCHEDA.has(ruolo) && !prima.contatto_id) {
      throw new ErroreDati(
        "regola",
        `Per il ruolo ${NOMI_RUOLI[ruolo].toLowerCase()} serve la scheda in rubrica collegata all'accesso, e questa persona non ce l'ha: vedrebbe un'area riservata vuota.`,
      );
    }
    const riga = await tx.una<{ id: string }>(sql`update public.profili set ruolo = ${ruolo} where id = ${id} returning id`);
    if (!riga) throw new ErroreDati("non_trovato", "Persona non trovata.");
    const tokenRevocati = eInterno(ruolo) ? 0 : await revocaTokenDi(tx, id, "ruolo cambiato");
    return { nome: prima.nome, prima: prima.ruolo, tokenRevocati };
  });
}

/**
 * Sospende l'accesso: il profilo resta per lo storico ma non apre più niente, e i suoi token MCP
 * si revocano. L'amministratore non sospende sé stesso.
 */
export async function sospendiPersona(utente: Utente, id: string): Promise<{ nome: string; tokenRevocati: number }> {
  if (!utente.eAdmin) throw new ErroreDati("permesso", "Solo l'amministratore sospende gli accessi.");
  if (!ID.test(id)) throw new ErroreDati("non_trovato", "Persona non trovata.");
  nonSuSeStesso(utente, id, "Non puoi sospendere il tuo accesso.");
  return comeUtente(utente, async (tx) => {
    const riga = await tx.una<{ nome: string }>(sql`update public.profili set attivo = false where id = ${id} and attivo returning nome`);
    if (!riga) throw new ErroreDati("regola", "Questa persona è già sospesa o non esiste.");
    return { nome: riga.nome, tokenRevocati: await revocaTokenDi(tx, id, "accesso sospeso") };
  });
}

export async function riattivaPersona(utente: Utente, id: string): Promise<{ nome: string }> {
  if (!utente.eAdmin) throw new ErroreDati("permesso", "Solo l'amministratore riattiva gli accessi.");
  if (!ID.test(id)) throw new ErroreDati("non_trovato", "Persona non trovata.");
  const riga = await comeUtente(utente, (tx) => tx.una<{ nome: string }>(sql`update public.profili set attivo = true where id = ${id} and not attivo returning nome`));
  if (!riga) throw new ErroreDati("regola", "Questa persona è già attiva o non esiste.");
  return riga;
}

/**
 * Azzera la seconda verifica di chi ha perso o cambiato il telefono: tutte le sue sessioni si
 * chiudono e al prossimo accesso la riattiva. Non su sé stessi: si resterebbe fuori. `azzera`
 * si sostituisce nelle prove (quella vera parla con il servizio d'accesso).
 */
export async function azzeraSecondaVerificaDi(
  utente: Utente,
  id: string,
  azzera: (amministratore: Utente["identita"], utenteId: string) => Promise<void> = azzeraSecondaVerifica,
): Promise<{ nome: string }> {
  if (!utente.eAdmin) throw new ErroreDati("permesso", "Solo l'amministratore azzera la seconda verifica.");
  nonSuSeStesso(utente, id, "Non puoi azzerare la tua seconda verifica da qui: chiedilo a un altro amministratore.");
  const persona = await personaDa(utente, id);
  if (!persona) throw new ErroreDati("non_trovato", "Persona non trovata.");
  try {
    await azzera(utente.identita, id);
  } catch (errore) {
    if (errore instanceof ErroreDati) throw errore;
    console.error("[impostazioni] seconda verifica non azzerata:", errore instanceof Error ? errore.name : typeof errore);
    throw new ErroreDati("regola", "Non è stato possibile azzerare la seconda verifica. Riprova.");
  }
  return { nome: persona.nome };
}

// ── Token MCP ────────────────────────────────────────────────────────────────────────────────

export type StatoToken = "attivo" | "scaduto" | "revocato";

export interface TokenMcp {
  id: string;
  nome: string;
  inizio: string;
  permesso: "lettura" | "scrittura";
  scadeIl: string;
  revocatoIl: string | null;
  ultimoUsoIl: string | null;
  creatoIl: string;
  utenteId: string;
  proprietario: string | null;
  mio: boolean;
  stato: StatoToken;
}

type RigaToken = {
  id: string;
  nome: string;
  inizio: string;
  permesso: "lettura" | "scrittura";
  scade_il: string;
  revocato_il: string | null;
  ultimo_uso_il: string | null;
  creato_il: string;
  utente_id: string;
  proprietario: string | null;
  stato: StatoToken;
};

/** I token visibili: i propri (amministratore e soci); l'amministratore vede anche quelli degli altri. */
export async function elencoToken(utente: Utente, di?: string): Promise<TokenMcp[]> {
  if (!eInterno(utente.ruolo)) return [];
  if (di !== undefined && !ID.test(di)) return [];
  const righe = await comeUtente(utente, (tx) =>
    tx.righe<RigaToken>(sql`
      select t.id, t.nome, t.inizio, t.permesso, t.scade_il::text as scade_il, t.revocato_il::text as revocato_il,
        t.ultimo_uso_il::text as ultimo_uso_il, t.creato_il::text as creato_il, t.utente_id, p.nome as proprietario,
        case when t.revocato_il is not null then 'revocato' when t.scade_il <= now() then 'scaduto' else 'attivo' end as stato
      from public.token_mcp t
      left join public.profili p on p.id = t.utente_id
      where ${di === undefined ? sql`true` : sql`t.utente_id = ${di}`}
      order by (t.utente_id = ${utente.id}) desc, (t.revocato_il is null and t.scade_il > now()) desc, t.creato_il desc
      limit 300
    `),
  );
  return righe.map((r) => ({
    id: r.id,
    nome: r.nome,
    inizio: r.inizio,
    permesso: r.permesso,
    scadeIl: r.scade_il,
    revocatoIl: r.revocato_il,
    ultimoUsoIl: r.ultimo_uso_il,
    creatoIl: r.creato_il,
    utenteId: r.utente_id,
    proprietario: r.proprietario,
    mio: r.utente_id === utente.id,
    stato: r.stato,
  }));
}

export interface DatiToken {
  nome: string;
  permesso: "lettura" | "scrittura";
  giorni: number;
}

/**
 * Un token nuovo per sé. Nel database va solo l'impronta: il token si restituisce qui una volta
 * sola e chi lo perde ne crea un altro (D-018). Serve la seconda verifica: senza, la policy
 * token_mcp_creazione non lascia scrivere.
 */
export async function creaToken(utente: Utente, dati: DatiToken): Promise<{ id: string; token: string; scadeIl: string }> {
  if (!eInterno(utente.ruolo)) throw new ErroreDati("permesso", "I token MCP sono per chi lavora nel gestionale.");
  if (!Number.isInteger(dati.giorni) || dati.giorni < 1 || dati.giorni > 366) throw new ErroreDati("vincolo", "Durata non valida: da 1 a 366 giorni.");
  const nome = dati.nome.trim();
  if (nome.length === 0 || nome.length > 80) throw new ErroreDati("vincolo", "Il nome del token va da 1 a 80 caratteri.");
  const { token, impronta, inizio } = nuovoToken();
  const creato = await comeUtente(utente, async (tx) => {
    const riga = await tx.una<{ id: string; scade_il: string }>(sql`
      insert into public.token_mcp (nome, impronta, inizio, permesso, scade_il)
      values (${nome}, ${impronta}, ${inizio}, ${dati.permesso}, now() + make_interval(days => ${dati.giorni}))
      returning id, scade_il::text as scade_il
    `);
    if (!riga) throw new ErroreDati("permesso");
    await evento(tx, "token_creato", { token: riga.id, permesso: dati.permesso, giorni: dati.giorni });
    return riga;
  });
  return { id: creato.id, token, scadeIl: creato.scade_il };
}

/** Revoca un token: il proprio, o (amministratore) quello di chiunque. */
export async function revocaToken(utente: Utente, id: string): Promise<{ nome: string }> {
  if (!eInterno(utente.ruolo)) throw new ErroreDati("permesso");
  if (!ID.test(id)) throw new ErroreDati("non_trovato", "Token non trovato.");
  return comeUtente(utente, async (tx) => {
    const riga = await tx.una<{ utente_id: string; nome: string }>(sql`
      update public.token_mcp set revocato_il = now()
      where id = ${id} and revocato_il is null
      returning utente_id, nome
    `);
    if (!riga) {
      const visto = await tx.una(sql`select 1 from public.token_mcp where id = ${id}`);
      throw visto ? new ErroreDati("regola", "Questo token era già revocato.") : new ErroreDati("non_trovato", "Token non trovato.");
    }
    await evento(tx, "token_revocato", riga.utente_id === utente.id ? { token: id } : { token: id, utente: riga.utente_id });
    return { nome: riga.nome };
  });
}

// ── Registro attività ────────────────────────────────────────────────────────────────────────

export const CANALI_REGISTRO = ["web", "mcp", "sistema"] as const;
export const AZIONI_REGISTRO = ["inserimento", "modifica", "cancellazione", "evento"] as const;
export type CanaleRegistro = (typeof CANALI_REGISTRO)[number];
export type AzioneRegistro = (typeof AZIONI_REGISTRO)[number];

export interface FiltriRegistro {
  tabella?: string | undefined;
  utenteId?: string | undefined;
  canale?: CanaleRegistro | undefined;
  azione?: AzioneRegistro | undefined;
  evento?: string | undefined;
  /** La storia di una riga sola (con la tabella): l'id come lo scrive il registro. */
  rigaId?: string | undefined;
  /** AAAA-MM-GG, compreso (ora di Roma). */
  da?: string | undefined;
  a?: string | undefined;
}

export interface VoceRegistro {
  id: string;
  quando: string;
  utenteId: string | null;
  chi: string | null;
  ruolo: string | null;
  canale: CanaleRegistro;
  tabella: string;
  rigaId: string | null;
  azione: AzioneRegistro;
  evento: string | null;
  /** Il nome leggibile della riga, per immobili, operazioni, cantieri e persone. */
  nomeRiga: string | null;
  codiceRiga: string | null;
  /** Il tipo di scheda della riga, per il collegamento (bene, operazione, cantiere, contatto). */
  tipoRiga: "bene" | "operazione" | "cantiere" | "contatto" | null;
  /** Quanti campi cambiati (modifiche). */
  campiCambiati: number | null;
}

export interface DettaglioRegistro extends VoceRegistro {
  prima: Oggetto | null;
  dopo: Oggetto | null;
  impronta: string;
}

/** Le condizioni dei filtri; quelli malformati si ignorano, anche una data che non esiste (2026-02-31). */
function condizioniRegistro(filtri: FiltriRegistro): Frammento {
  const condizioni: Frammento[] = [sql`true`];
  if (filtri.tabella && /^[a-z_]{1,63}$/.test(filtri.tabella)) condizioni.push(sql`r.tabella = ${filtri.tabella}`);
  if (filtri.utenteId && ID.test(filtri.utenteId)) condizioni.push(sql`r.utente_id = ${filtri.utenteId}::uuid`);
  if (filtri.canale) condizioni.push(sql`r.canale = ${filtri.canale}`);
  if (filtri.azione) condizioni.push(sql`r.azione = ${filtri.azione}`);
  if (filtri.evento && /^[a-z_]{1,60}$/.test(filtri.evento)) condizioni.push(sql`r.evento = ${filtri.evento}`);
  if (filtri.rigaId && /^[0-9A-Za-z_-]{1,64}$/.test(filtri.rigaId)) condizioni.push(sql`r.riga_id = ${filtri.rigaId}`);
  if (eDataIso(filtri.da)) condizioni.push(sql`r.quando >= (${filtri.da}::date)::timestamp at time zone 'Europe/Rome'`);
  if (eDataIso(filtri.a)) condizioni.push(sql`r.quando < ((${filtri.a}::date + 1)::timestamp at time zone 'Europe/Rome')`);
  return sql.unisci(condizioni, " and ");
}

/**
 * Le colonne che servono a elenco e dettaglio, con il nome leggibile della riga dove c'è. Il
 * riga_id è testo: diventa uuid solo se lo è davvero (il case evita l'errore di conversione),
 * così i collegamenti usano le chiavi primarie.
 */
const SELEZIONE_REGISTRO = sql`
  r.id::text as id, r.quando::text as quando, r.utente_id, p.nome as chi, r.ruolo, r.canale, r.tabella,
  r.riga_id, r.azione, r.evento,
  coalesce(b.nome, o.nome, c.nome, k.nome) as nome_riga,
  coalesce(b.codice, o.codice, c.codice) as codice_riga,
  case when b.id is not null then 'bene' when o.id is not null then 'operazione'
    when c.id is not null then 'cantiere' when k.id is not null then 'contatto' end as tipo_riga,
  -- In una modifica il registro tiene solo i campi cambiati (anche quelli personali, scritti «***»).
  case when r.azione = 'modifica' then (
    select count(*)::integer from jsonb_object_keys(coalesce(r.dopo, '{}'::jsonb)) as chiave
    where chiave not in ('aggiornato_il', 'testo_ricerca')
  ) end as campi_cambiati
`;

const COLLEGAMENTI_REGISTRO = sql`
  left join public.profili p on p.id = r.utente_id
  left join public.beni b on r.tabella in ('beni', 'beni_riservati') and b.id = r.riga_uuid
  left join public.operazioni o on r.tabella = 'operazioni' and o.id = r.riga_uuid
  left join public.cantieri c on r.tabella = 'cantieri' and c.id = r.riga_uuid
  left join public.contatti k on r.tabella = 'contatti' and k.id = r.riga_uuid
`;

const RIGA_UUID = sql`
  case when r.riga_id ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then r.riga_id::uuid end as riga_uuid
`;

type RigaRegistro = {
  id: string;
  quando: string;
  utente_id: string | null;
  chi: string | null;
  ruolo: string | null;
  canale: CanaleRegistro;
  tabella: string;
  riga_id: string | null;
  azione: AzioneRegistro;
  evento: string | null;
  nome_riga: string | null;
  codice_riga: string | null;
  tipo_riga: VoceRegistro["tipoRiga"];
  campi_cambiati: number | null;
};

function voceDa(r: RigaRegistro): VoceRegistro {
  return {
    id: r.id,
    quando: r.quando,
    utenteId: r.utente_id,
    chi: r.chi,
    ruolo: r.ruolo,
    canale: r.canale,
    tabella: r.tabella,
    rigaId: r.riga_id,
    azione: r.azione,
    evento: r.evento,
    nomeRiga: r.nome_riga,
    codiceRiga: r.codice_riga,
    tipoRiga: r.tipo_riga,
    campiCambiati: r.campi_cambiati,
  };
}

/** Una pagina del registro, dalla voce più recente, con il totale per la paginazione. */
export async function cercaRegistro(
  utente: Utente,
  filtri: FiltriRegistro,
  pagina: number,
  perPagina: number,
): Promise<{ voci: VoceRegistro[]; totale: number }> {
  if (!eInterno(utente.ruolo)) return { voci: [], totale: 0 };
  const dove = condizioniRegistro(filtri);
  const limite = Math.min(Math.max(Math.trunc(perPagina), 1), 200);
  const salto = (Math.max(Math.trunc(pagina), 1) - 1) * limite;
  return comeUtente(utente, async (tx) => {
    const conteggio = await tx.una<{ totale: number }>(sql`select count(*)::integer as totale from public.registro r where ${dove}`);
    const righe = await tx.righe<RigaRegistro>(sql`
      with pagina as (
        select r.*, ${RIGA_UUID} from public.registro r where ${dove} order by r.id desc limit ${limite} offset ${salto}
      )
      select ${SELEZIONE_REGISTRO}
      from pagina r
      ${COLLEGAMENTI_REGISTRO}
      order by r.id desc
    `);
    return { voci: righe.map(voceDa), totale: conteggio?.totale ?? 0 };
  });
}

/** Una voce del registro con i valori prima e dopo. */
export async function voceRegistro(utente: Utente, id: string): Promise<DettaglioRegistro | null> {
  if (!eInterno(utente.ruolo) || !/^\d{1,18}$/.test(id)) return null;
  const riga = await comeUtente(utente, (tx) =>
    tx.una<RigaRegistro & { prima: Oggetto | null; dopo: Oggetto | null; impronta: string }>(sql`
      with voce as (select r.*, ${RIGA_UUID} from public.registro r where r.id = ${id}::bigint)
      select ${SELEZIONE_REGISTRO}, r.prima, r.dopo, r.impronta
      from voce r
      ${COLLEGAMENTI_REGISTRO}
    `),
  );
  if (!riga) return null;
  return { ...voceDa(riga), prima: riga.prima, dopo: riga.dopo, impronta: riga.impronta };
}

/** Le persone che compaiono nei filtri del registro (anche quelle sospese). */
export async function personeDelRegistro(utente: Utente): Promise<{ id: string; nome: string }[]> {
  if (!eInterno(utente.ruolo)) return [];
  return comeUtente(utente, (tx) => tx.righe<{ id: string; nome: string }>(sql`select id, nome from public.profili order by nome limit 500`));
}

/**
 * Le tabelle che compaiono nel registro, per il filtro. Una scansione «a salti» sull'indice
 * (tabella, riga_id, id): una lettura per tabella invece di tutto il registro.
 */
export async function tabelleDelRegistro(utente: Utente): Promise<string[]> {
  if (!eInterno(utente.ruolo)) return [];
  const righe = await comeUtente(utente, (tx) =>
    tx.righe<{ tabella: string }>(sql`
      with recursive t as (
        (select r.tabella from public.registro r order by r.tabella limit 1)
        union all
        select (select r.tabella from public.registro r where r.tabella > t.tabella order by r.tabella limit 1)
        from t where t.tabella is not null
      )
      select tabella from t where tabella is not null limit 200
    `),
  );
  return righe.map((r) => r.tabella);
}

export interface EsitoVerifica {
  righe: number;
  /** La prima riga la cui impronta non torna: null = catena integra. */
  primaRotta: string | null;
}

/** Ricalcola la catena delle impronte del registro (solo l'amministratore). */
export async function verificaRegistro(utente: Utente): Promise<EsitoVerifica> {
  if (!utente.eAdmin) throw new ErroreDati("permesso", "Solo l'amministratore verifica il registro.");
  const riga = await comeUtente(utente, (tx) =>
    tx.una<{ righe: number; prima_rotta: string | null }>(sql`
      select righe::integer as righe, prima_rotta::text as prima_rotta from public.verifica_registro()
    `),
  );
  return { righe: riga?.righe ?? 0, primaRotta: riga?.prima_rotta ?? null };
}
