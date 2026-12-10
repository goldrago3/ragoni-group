// I token personali del server MCP: «rg_» più 32 byte casuali. Nel database va solo
// l'impronta SHA-256 (e l'inizio, per riconoscerlo nell'elenco): il token si mostra una
// volta sola, alla creazione, e chi lo perde ne crea un altro.
import { createHash, randomBytes } from "node:crypto";
import { sql } from "@/server/db/sql";
import type { Database, IdentitaUtente, Transazione } from "@/server/db/tipi";

export const PREFISSO_TOKEN = "rg_";

export function improntaToken(token: string): string {
  return createHash("sha256").update(token, "utf8").digest("hex");
}

export function nuovoToken(): { token: string; impronta: string; inizio: string } {
  const token = `${PREFISSO_TOKEN}${randomBytes(32).toString("base64url")}`;
  return { token, impronta: improntaToken(token), inizio: token.slice(0, 10) };
}

/** Chi sta usando il server MCP: la persona del token, con i suoi permessi. */
export interface ContestoMcp {
  tokenId: string;
  nomeToken: string;
  utenteId: string;
  nomeUtente: string;
  ruolo: "amministratore" | "socio";
  permesso: "lettura" | "scrittura";
  /** Le query girano come la persona, dal canale «mcp»: valgono le stesse policy e il registro lo segna. */
  identita: IdentitaUtente;
}

export type EsitoAutenticazione =
  | { ok: true; contesto: ContestoMcp }
  | { ok: false; stato: 401 | 429; messaggio: string };

const NEGATO = { ok: false, stato: 401, messaggio: "Token mancante, scaduto o revocato." } as const;
const RICHIESTE_AL_MINUTO = 120;
/** Eventi «token_rifiutato» al massimo per ora, in tutto: chiunque può provare token a caso. */
const RIFIUTI_NEL_REGISTRO_ORA = 20;

/**
 * Un token scritto bene ma rifiutato resta nel registro (ASVS V16.3.2), come sistema: con il suo
 * inizio, che si confronta con l'elenco in Impostazioni > Token MCP, e il motivo. Il registro non
 * si cancella, quindi un tetto per ora; oltre, il token è rifiutato lo stesso ma non si scrive.
 * Le intestazioni malformate non contano: sono rumore, non un token che qualcuno ha in mano.
 */
async function segnaRifiuto(tx: Transazione, token: string, impronta: string, motivo: string | null): Promise<void> {
  const entro = await tx.una<{ ok: boolean }>(
    sql`select public.consuma_frequenza('registro:token_rifiutato', ${RIFIUTI_NEL_REGISTRO_ORA}, 3600) as ok`,
  );
  if (!entro?.ok) return;
  const noto = motivo
    ? null
    : await tx.una<{ revocato: boolean; scaduto: boolean }>(
        sql`select revocato_il is not null as revocato, scade_il <= now() as scaduto from public.token_mcp where impronta = ${impronta}`,
      );
  const perche = motivo ?? (noto?.revocato ? "revocato" : noto?.scaduto ? "scaduto" : "sconosciuto");
  await tx.esegui(
    sql`select public.registra_evento('token_rifiutato', ${JSON.stringify({ inizio: token.slice(0, 10), motivo: perche })}::jsonb)`,
  );
}

/**
 * Riconosce il token dall'intestazione Authorization. Il token vale come una sessione con la
 * seconda verifica: lo può creare solo chi l'ha fatta (policy token_mcp_creazione), dura al
 * massimo un anno e si revoca da Impostazioni > Token MCP.
 */
export async function autentica(db: Database, intestazione: string | null): Promise<EsitoAutenticazione> {
  const token = /^Bearer\s+(rg_[A-Za-z0-9_-]{43})$/.exec(intestazione?.trim() ?? "")?.[1];
  if (!token) return NEGATO;
  const impronta = improntaToken(token);

  return db.come({ tipo: "servizio", motivo: "autenticazione del server MCP" }, async (tx) => {
    const riga = await tx.una<{
      id: string;
      nome: string;
      permesso: "lettura" | "scrittura";
      utente_id: string;
      ruolo: string;
      attivo: boolean;
      nome_utente: string;
    }>(sql`
      select t.id, t.nome, t.permesso, t.utente_id, p.ruolo, p.attivo, p.nome as nome_utente
      from public.token_mcp t join public.profili p on p.id = t.utente_id
      where t.impronta = ${impronta} and t.revocato_il is null and t.scade_il > now()
    `);
    if (!riga || !riga.attivo || (riga.ruolo !== "amministratore" && riga.ruolo !== "socio")) {
      await segnaRifiuto(tx, token, impronta, riga ? "persona non attiva o senza accesso a MCP" : null);
      return NEGATO;
    }

    const entro = await tx.una<{ ok: boolean }>(
      sql`select public.consuma_frequenza(${`mcp:${riga.id}`}, ${RICHIESTE_AL_MINUTO}, 60) as ok`,
    );
    if (!entro?.ok) return { ok: false, stato: 429, messaggio: "Troppe richieste: riprova tra un minuto." } as const;
    // Al massimo una volta l'ora: ogni modifica finisce nel registro, che non deve riempirsi di questo.
    await tx.esegui(sql`
      update public.token_mcp set ultimo_uso_il = now()
      where id = ${riga.id} and (ultimo_uso_il is null or ultimo_uso_il < now() - interval '1 hour')
    `);

    return {
      ok: true,
      contesto: {
        tokenId: riga.id,
        nomeToken: riga.nome,
        utenteId: riga.utente_id,
        nomeUtente: riga.nome_utente,
        ruolo: riga.ruolo,
        permesso: riga.permesso,
        identita: { tipo: "utente", utenteId: riga.utente_id, aal: "aal2", canale: "mcp" },
      },
    } as const;
  });
}
