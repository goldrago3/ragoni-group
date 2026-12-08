// Il server MCP del gestionale: uno nuovo per ogni richiesta (modalità senza sessione), con gli
// strumenti che la persona del token può usare. Un token di sola lettura non vede proprio gli
// strumenti che scrivono; quelli di calcolo che salvano su richiesta controllano da sé.
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { CallToolResult } from "@modelcontextprotocol/sdk/types.js";
import { ErroreDati, traduciErrore } from "@/server/db/errori";
import type { Database } from "@/server/db/tipi";
import { ParametriMancanti } from "@/server/parametri";
import { STRUMENTI, type Strumento } from "./strumenti";
import type { ContestoMcp } from "./token";

const ISTRUZIONI = `Gestionale di Ragoni Group: immobili del mercato libero (Pipeline) e delle aste, operazioni, cassa e cantieri.
Ogni immobile ha un codice breve stabile (ML-031 mercato libero, AS-010 aste, RR-004 clienti Renovation) e un nome nella forma «Comune - Via civico (zona)»: usa il codice per riferirti a un immobile.
Prima di aggiungere un annuncio non serve cercarlo: aggiungi_annuncio controlla da solo i doppioni per link e indirizzo.
Le Note mie sono dell'amministratore e nessuno strumento le scrive: per lasciare un commento usa aggiungi_nota_ai, che lo mette in coda con data e autore.
Tutti i calcoli fiscali sono stime da validare col commercialista; se i parametri sono ancora quelli di esempio il risultato lo dice (parametriDiEsempio).`;

/** Il risultato di uno strumento: JSON leggibile, perché lo legge un modello. */
function risposta(dati: unknown): CallToolResult {
  return { content: [{ type: "text", text: JSON.stringify(dati, null, 2) }] };
}

/** Gli errori diventano messaggi uniformi: mai query, tabelle o dettagli interni. */
export function rispostaErrore(errore: unknown): CallToolResult {
  const messaggio =
    errore instanceof ParametriMancanti ? errore.message : traduciErrore(errore).message;
  if (!(errore instanceof ErroreDati) && !(errore instanceof ParametriMancanti)) {
    // Un errore inatteso si annota nei log del server (senza dati della richiesta).
    console.error("[mcp]", errore instanceof Error ? errore.name : "errore", traduciErrore(errore).codice);
  }
  return { isError: true, content: [{ type: "text", text: messaggio }] };
}

/** Gli strumenti che un token vede: chi ha la sola lettura non vede quelli che scrivono. */
export function strumentiPer(contesto: ContestoMcp): readonly Strumento[] {
  return STRUMENTI.filter((s) => !s.scrive || contesto.permesso === "scrittura");
}

/** Esegue uno strumento come farebbe il server, senza il trasporto: serve alle prove. */
export async function eseguiStrumento(
  nome: string,
  argomenti: unknown,
  ambiente: { db: Database; contesto: ContestoMcp },
): Promise<CallToolResult> {
  const strumento = strumentiPer(ambiente.contesto).find((s) => s.nome === nome);
  if (!strumento) return { isError: true, content: [{ type: "text", text: `Strumento ${nome} non disponibile.` }] };
  const lettura = (await import("zod")).z.object(strumento.input).strict().safeParse(argomenti ?? {});
  if (!lettura.success) {
    const dettagli = lettura.error.issues.map((i) => `${i.path.join(".") || "dati"}: ${i.message}`).join("; ");
    return { isError: true, content: [{ type: "text", text: `Dati non validi. ${dettagli}` }] };
  }
  try {
    return risposta(await strumento.esegui(lettura.data, ambiente));
  } catch (errore) {
    return rispostaErrore(errore);
  }
}

export function creaServerMcp(db: Database, contesto: ContestoMcp): McpServer {
  const server = new McpServer(
    { name: "ragoni-gestionale", title: "Gestionale Ragoni Group", version: "1.0.0" },
    { instructions: ISTRUZIONI },
  );
  for (const strumento of strumentiPer(contesto)) {
    server.registerTool(
      strumento.nome,
      {
        title: strumento.titolo,
        description: strumento.descrizione,
        inputSchema: strumento.input,
        annotations: {
          title: strumento.titolo,
          readOnlyHint: !strumento.scrive,
          destructiveHint: false,
          // Gli aggiornamenti si possono ripetere senza danni; aggiungere annunci, note e movimenti no.
          idempotentHint: strumento.nome === "aggiorna_immobile" || !strumento.scrive,
          openWorldHint: false,
        },
      },
      async (argomenti: Record<string, unknown>) => {
        try {
          return risposta(await strumento.esegui(argomenti as never, { db, contesto }));
        } catch (errore) {
          return rispostaErrore(errore);
        }
      },
    );
  }
  return server;
}
