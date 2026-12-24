// Accesso della modalità dimostrativa: gli stessi passi di produzione (password, poi codice a
// tempo; inviti e recupero con un link), ma password e segreti TOTP stanno nello schema `demo`
// del PGlite locale (src/server/demo/avvio.ts) e la sessione è una riga di demo.sessioni con
// il suo id e l'ora dell'accesso in un cookie HttpOnly firmato (lo legge anche il proxy, per la
// scadenza: src/server/auth/scadenza.ts). Esiste solo con GESTIONALE_DEMO=1 in sviluppo.
import "server-only";
import { createHmac, randomUUID, timingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";
import { segreto } from "../ambiente";
import { come, servizio, sql } from "../db";
import { impronta, verifica } from "../demo/password";
import { adesso, COOKIE_DEMO, DURATA_MASSIMA_SECONDI, leggiCookieDemo, valoreCookieDemo } from "./scadenza";
import { codicePerPasso, indirizzoOtpauth, nuovoSegreto, passoAttuale, verificaCodice } from "./totp";
import type { AttivazioneMfa, ServizioAccesso, SessioneAccesso } from "./tipi";

const DURATA_LINK_ORE = 24;
const ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

const identitaServizio = servizio("accesso dimostrativo");

function firma(scopo: string, valore: string): string {
  return createHmac("sha256", segreto()).update(`${scopo}:${valore}`).digest("base64url");
}

function firmaValida(scopo: string, valore: string, ricevuta: string): boolean {
  const attesa = Buffer.from(firma(scopo, valore));
  const data = Buffer.from(ricevuta);
  return attesa.length === data.length && timingSafeEqual(attesa, data);
}

/** Id e ora dell'accesso della sessione, dal cookie firmato. */
async function cookieSessione(): Promise<{ id: string; accessoIl: number } | null> {
  return leggiCookieDemo(segreto(), (await cookies()).get(COOKIE_DEMO)?.value);
}

async function idSessione(): Promise<string | null> {
  return (await cookieSessione())?.id ?? null;
}

async function scriviCookie(id: string, accessoIl: number): Promise<void> {
  (await cookies()).set(COOKIE_DEMO, await valoreCookieDemo(segreto(), id, accessoIl), {
    httpOnly: true,
    sameSite: "lax",
    // Solo in sviluppo: anche via http dal telefono sulla rete di casa.
    secure: false,
    path: "/",
    maxAge: DURATA_MASSIMA_SECONDI,
  });
}

async function cancellaCookie(): Promise<void> {
  (await cookies()).delete(COOKIE_DEMO);
}

interface RigaSessione {
  [chiave: string]: unknown;
  utente_id: string;
  email: string;
  aal: "aal1" | "aal2";
  mfa_attiva: boolean;
  con_password: boolean;
}

async function sessioneValida(id: string): Promise<RigaSessione | null> {
  return come(identitaServizio, (tx) =>
    tx.una<RigaSessione>(sql`
      select s.utente_id, u.email, s.aal, (c.totp_segreto is not null) as mfa_attiva, s.con_password
      from demo.sessioni s
      join auth.users u on u.id = s.utente_id
      left join demo.credenziali c on c.utente_id = s.utente_id
      where s.id = ${id} and s.revocata_il is null and s.scade_il > now()
    `),
  );
}

/** Chiude una sessione nel database: da quel momento il suo cookie non vale più, ovunque sia. */
async function chiudiRiga(id: string): Promise<void> {
  await come(identitaServizio, (tx) =>
    tx.esegui(sql`update demo.sessioni set revocata_il = now() where id = ${id} and revocata_il is null`),
  );
}

/**
 * Apre una sessione per la persona e ne dà l'id (a cui si lega il permesso della password dopo un
 * link). `conPassword` dice com'è nata: dal modulo d'accesso, o dal link di un'email.
 */
async function apriSessione(utenteId: string, conPassword: boolean): Promise<string> {
  const id = randomUUID();
  // La stessa ora nella riga e nel cookie: la durata massima vale nel database e nel proxy.
  const accessoIl = adesso();
  await come(identitaServizio, (tx) =>
    tx.esegui(sql`
      insert into demo.sessioni (id, utente_id, con_password, creata_il, scade_il)
      values (${id}, ${utenteId}, ${conPassword}, to_timestamp(${accessoIl}), to_timestamp(${accessoIl + DURATA_MASSIMA_SECONDI}))
    `),
  );
  await scriviCookie(id, accessoIl);
  return id;
}

/**
 * Il token dei link (invito e recupero): utente, scadenza e tipo, firmati insieme allo stato
 * della password. Quando la password cambia il link smette di valere: si usa una volta sola.
 */
function tokenLink(utenteId: string, tipo: "invito" | "recupero", password: string | null): string {
  const scadenza = Date.now() + DURATA_LINK_ORE * 3600_000;
  const corpo = `${utenteId}.${scadenza}.${tipo}`;
  return `${corpo}.${firma("link", `${corpo}.${password ?? ""}`)}`;
}

async function leggiTokenLink(token: string, tipo: "invito" | "recupero"): Promise<string | null> {
  const [utenteId, scadenza, tipoToken, firmaRicevuta] = token.split(".");
  if (!utenteId || !scadenza || !firmaRicevuta || tipoToken !== tipo || !ID.test(utenteId)) return null;
  if (!/^\d+$/.test(scadenza) || Number(scadenza) < Date.now()) return null;
  const riga = await come(identitaServizio, (tx) =>
    tx.una<{ password: string | null }>(sql`select password from demo.credenziali where utente_id = ${utenteId}`),
  );
  if (!riga) return null;
  // L'invito vale solo finché la password non è stata scelta.
  if (tipo === "invito" && riga.password) return null;
  const corpo = `${utenteId}.${scadenza}.${tipoToken}`;
  return firmaValida("link", `${corpo}.${riga.password ?? ""}`, firmaRicevuta) ? utenteId : null;
}

export function accessoDemo(): ServizioAccesso {
  return {
    async leggiSessione(): Promise<SessioneAccesso | null> {
      const cookie = await cookieSessione();
      if (!cookie) return null;
      const riga = await sessioneValida(cookie.id);
      if (!riga) return null;
      return {
        utenteId: riga.utente_id,
        email: riga.email,
        aal: riga.aal,
        sessioneId: cookie.id,
        mfaAttiva: riga.mfa_attiva,
        accessoIl: cookie.accessoIl,
        conPassword: riga.con_password,
      };
    },

    async accedi(email, password) {
      const riga = await come(identitaServizio, (tx) =>
        tx.una<{ id: string; password: string | null; totp_segreto: string | null }>(sql`
          select u.id, c.password, c.totp_segreto
          from auth.users u left join demo.credenziali c on c.utente_id = u.id
          where lower(u.email) = ${email.trim().toLowerCase()}
        `),
      );
      // La verifica gira anche se l'utente non esiste: stessi tempi, nessun indizio.
      const giusta = await verifica(password, riga?.password);
      if (!riga || !giusta) return { ok: false };
      // Come con Supabase: dopo un accesso riuscito la sessione che il browser aveva prima si chiude.
      const prima = await idSessione();
      if (prima) await chiudiRiga(prima);
      await apriSessione(riga.id, true);
      return { ok: true, utenteId: riga.id, serveMfa: riga.totp_segreto !== null };
    },

    async verificaMfa(codice) {
      const id = await idSessione();
      if (!id) return false;
      return come(identitaServizio, async (tx) => {
        const riga = await tx.una<{ utente_id: string; totp_segreto: string | null; ultimo_passo: number }>(sql`
          select s.utente_id, c.totp_segreto, c.ultimo_passo::integer as ultimo_passo
          from demo.sessioni s join demo.credenziali c on c.utente_id = s.utente_id
          where s.id = ${id} and s.revocata_il is null and s.scade_il > now()
          for update of c
        `);
        if (!riga?.totp_segreto) return false;
        const passo = verificaCodice(riga.totp_segreto, codice);
        // Un codice già usato non vale una seconda volta.
        if (passo === null || passo <= riga.ultimo_passo) return false;
        await tx.esegui(sql`update demo.credenziali set ultimo_passo = ${passo} where utente_id = ${riga.utente_id}`);
        await tx.esegui(sql`update demo.sessioni set aal = 'aal2' where id = ${id}`);
        return true;
      });
    },

    async iniziaAttivazioneMfa(): Promise<AttivazioneMfa> {
      const id = await idSessione();
      const sessione = id ? await sessioneValida(id) : null;
      if (!sessione) throw new Error("Sessione scaduta.");
      // Cambiare app di autenticazione richiede la seconda verifica già fatta.
      if (sessione.mfa_attiva && sessione.aal !== "aal2") throw new Error("Serve la seconda verifica.");
      const segretoNuovo = nuovoSegreto();
      await come(identitaServizio, (tx) =>
        tx.esegui(sql`update demo.credenziali set totp_in_attesa = ${segretoNuovo} where utente_id = ${sessione.utente_id}`),
      );
      return {
        fattoreId: "totp-dimostrativo",
        segreto: segretoNuovo,
        indirizzo: indirizzoOtpauth(segretoNuovo, sessione.email, "Ragoni Gestionale (prova)"),
      };
    },

    async confermaAttivazioneMfa(_fattoreId, codice) {
      const id = await idSessione();
      if (!id) return false;
      return come(identitaServizio, async (tx) => {
        const riga = await tx.una<{ utente_id: string; totp_in_attesa: string | null }>(sql`
          select s.utente_id, c.totp_in_attesa
          from demo.sessioni s join demo.credenziali c on c.utente_id = s.utente_id
          where s.id = ${id} and s.revocata_il is null and s.scade_il > now()
          for update of c
        `);
        if (!riga?.totp_in_attesa) return false;
        const passo = verificaCodice(riga.totp_in_attesa, codice);
        if (passo === null) return false;
        await tx.esegui(sql`
          update demo.credenziali
          set totp_segreto = totp_in_attesa, totp_in_attesa = null, ultimo_passo = ${passo}
          where utente_id = ${riga.utente_id}
        `);
        await tx.esegui(sql`update demo.sessioni set aal = 'aal2' where id = ${id}`);
        return true;
      });
    },

    async esci() {
      const id = await idSessione();
      if (id) await chiudiRiga(id);
      await cancellaCookie();
    },

    async esciOvunque() {
      const id = await idSessione();
      if (id) {
        await come(identitaServizio, (tx) =>
          tx.esegui(sql`
            update demo.sessioni set revocata_il = now()
            where revocata_il is null and utente_id = (select utente_id from demo.sessioni where id = ${id})
          `),
        );
      }
      await cancellaCookie();
    },

    async esciAltrove() {
      const id = await idSessione();
      if (!id) return;
      await come(identitaServizio, (tx) =>
        tx.esegui(sql`
          update demo.sessioni set revocata_il = now()
          where revocata_il is null and id <> ${id}
            and utente_id = (select utente_id from demo.sessioni where id = ${id})
        `),
      );
    },

    async cambiaPassword(nuova, attuale) {
      const id = await idSessione();
      const sessione = id ? await sessioneValida(id) : null;
      if (!sessione) return false;
      // Come Supabase: con la seconda verifica attiva, la password si cambia solo in aal2.
      if (sessione.mfa_attiva && sessione.aal !== "aal2") return false;
      // Come Supabase con «Require current password when updating» acceso: chi è entrato con la
      // password la cambia solo scrivendo quella attuale; la sessione nata da un link no (per
      // Supabase è un recupero, e l'invitato non ha ancora una password).
      if (sessione.con_password) {
        const riga = await come(identitaServizio, (tx) =>
          tx.una<{ password: string | null }>(sql`select password from demo.credenziali where utente_id = ${sessione.utente_id}`),
        );
        if (!attuale || !(await verifica(attuale, riga?.password))) return false;
      }
      const nuovaImpronta = await impronta(nuova);
      await come(identitaServizio, (tx) =>
        tx.esegui(sql`update demo.credenziali set password = ${nuovaImpronta} where utente_id = ${sessione.utente_id}`),
      );
      return true;
    },

    async verificaPassword(email, password) {
      const riga = await come(identitaServizio, (tx) =>
        tx.una<{ password: string | null }>(sql`
          select c.password from auth.users u join demo.credenziali c on c.utente_id = u.id
          where lower(u.email) = ${email.trim().toLowerCase()}
        `),
      );
      return (await verifica(password, riga?.password)) && riga !== null;
    },

    async azzeraMfa(utenteId) {
      await come(identitaServizio, async (tx) => {
        await tx.esegui(sql`
          update demo.credenziali set totp_segreto = null, totp_in_attesa = null, ultimo_passo = 0
          where utente_id = ${utenteId}
        `);
        await tx.esegui(sql`update demo.sessioni set revocata_il = now() where utente_id = ${utenteId} and revocata_il is null`);
      });
    },

    async invita(email) {
      const utenteId = randomUUID();
      await come(identitaServizio, async (tx) => {
        const esiste = await tx.una(sql`select 1 from auth.users where lower(email) = ${email}`);
        if (esiste) throw new Error("Esiste già un accesso con questa email.");
        await tx.esegui(sql`insert into auth.users (id, email) values (${utenteId}, ${email})`);
        await tx.esegui(sql`insert into demo.credenziali (utente_id) values (${utenteId})`);
      });
      const token = tokenLink(utenteId, "invito", null);
      return { utenteId, link: `/accesso/invito?token_hash=${encodeURIComponent(token)}&type=invite` };
    },

    async confermaLink(token, tipo) {
      const utenteId = await leggiTokenLink(token, tipo);
      if (!utenteId) return null;
      return { utenteId, sessioneId: await apriSessione(utenteId, false) };
    },

    async recuperaPassword(email) {
      const riga = await come(identitaServizio, (tx) =>
        tx.una<{ id: string; password: string | null }>(sql`
          select u.id, c.password from auth.users u join demo.credenziali c on c.utente_id = u.id
          where lower(u.email) = ${email.trim().toLowerCase()}
        `),
      );
      if (!riga?.password) return {};
      const token = tokenLink(riga.id, "recupero", riga.password);
      return { link: `/accesso/nuova-password?token_hash=${encodeURIComponent(token)}&type=recovery` };
    },

    async eliminaUtente(utenteId) {
      await come(identitaServizio, (tx) => tx.esegui(sql`delete from auth.users where id = ${utenteId}`));
    },
  };
}

/**
 * Solo per la dimostrazione: il codice che l'app di autenticazione mostrerebbe adesso, per la
 * sessione aperta (o per l'attivazione in corso). Se quello di adesso è già stato usato, dà il
 * prossimo, che il controllo accetta: così si può rientrare subito senza aspettare 30 secondi.
 */
export async function codiceDimostrativo(): Promise<string | null> {
  const id = await idSessione();
  if (!id) return null;
  const riga = await come(identitaServizio, (tx) =>
    tx.una<{ totp_segreto: string | null; totp_in_attesa: string | null; ultimo_passo: string | number }>(sql`
      select c.totp_segreto, c.totp_in_attesa, c.ultimo_passo
      from demo.sessioni s join demo.credenziali c on c.utente_id = s.utente_id
      where s.id = ${id} and s.revocata_il is null and s.scade_il > now()
    `),
  );
  if (!riga) return null;
  if (riga.totp_in_attesa) return codicePerPasso(riga.totp_in_attesa, passoAttuale());
  if (!riga.totp_segreto) return null;
  const passo = Math.max(passoAttuale(), Number(riga.ultimo_passo) + 1);
  return passo <= passoAttuale() + 1 ? codicePerPasso(riga.totp_segreto, passo) : null;
}
