// Impostazioni › Token MCP: le chiavi con cui Claude lavora nel gestionale a nome di chi le crea,
// con i suoi stessi permessi. Si creano qui (il token si vede una volta sola) e si revocano;
// l'amministratore vede e revoca anche quelli delle altre persone.
import type { Metadata } from "next";
import { richiediInterno } from "@/server/contesto";
import { elencoToken, type TokenMcp } from "@/server/moduli/impostazioni";
import {
  Data,
  DataRelativa,
  Dialogo,
  EtichettaStato,
  IntestazionePagina,
  Pulsante,
  Sezione,
  Tabella,
  Vuoto,
  type Colonna,
  type Parametri,
} from "@/ui";
import { MessaggioFlash } from "@/ui/server";
import { SchedeImpostazioni } from "../_parti/SchedeImpostazioni";
import { DURATE_TOKEN, NOMI_DURATE, NOMI_PERMESSI, PERMESSI_TOKEN, STATI_TOKEN } from "../_parti/valori";
import { revocaTokenAzione } from "./azioni";
import { ModuloToken } from "./ModuloToken";
import { DESCRIZIONI_PERMESSI } from "./tipi";
import stili from "../impostazioni.module.css";

export const metadata: Metadata = { title: "Token MCP" };

function colonne(conProprietario: boolean): Colonna<TokenMcp>[] {
  return [
    {
      chiave: "nome",
      titolo: "Token",
      principale: true,
      larghezza: "larga",
      cella: (t) => (
        <>
          {t.nome}
          <span className={`${stili.descrizione} ${stili.codiceRiga}`}>{t.inizio}…</span>
        </>
      ),
    },
    ...(conProprietario ? [{ chiave: "proprietario", titolo: "Di", cella: (t: TokenMcp) => t.proprietario ?? "Persona non più presente" }] : []),
    { chiave: "permesso", titolo: "Permesso", cella: (t) => NOMI_PERMESSI[t.permesso] },
    { chiave: "stato", titolo: "Stato", telefono: "testa", cella: (t) => <EtichettaStato tono={STATI_TOKEN[t.stato].tono}>{STATI_TOKEN[t.stato].nome}</EtichettaStato> },
    {
      chiave: "scadenza",
      titolo: "Scade o revocato",
      larghezza: "stretta",
      cella: (t) => (t.revocatoIl ? <Data valore={t.revocatoIl} /> : <DataRelativa valore={t.scadeIl} tipo="scadenza" />),
    },
    {
      chiave: "uso",
      titolo: "Ultimo uso",
      larghezza: "stretta",
      cella: (t) => (t.ultimoUsoIl ? <DataRelativa valore={t.ultimoUsoIl} /> : <span className="grigio">mai</span>),
    },
    { chiave: "creato", titolo: "Creato", larghezza: "stretta", telefono: "nascondi", cella: (t) => <Data valore={t.creatoIl} /> },
    {
      chiave: "azioni",
      titolo: <span className="solo-lettori">Comandi</span>,
      etichetta: "Comandi",
      tipo: "azioni",
      cella: (t) =>
        t.stato === "attivo" ? (
          <Dialogo
            titolo={`Revocare «${t.nome}»?`}
            apri={{ etichetta: "Revoca", variante: "secondario", dimensione: "piccolo" }}
            descrizione={
              t.mio
                ? "Claude non potrà più entrare con questo token. Non si torna indietro: se serve, se ne crea uno nuovo."
                : `Claude non potrà più entrare con il token di ${t.proprietario ?? "questa persona"}. Glielo dici tu: dovrà crearne uno nuovo.`
            }
            azioni={
              <Pulsante type="submit" form={`revoca-token-${t.id}`} variante="pericolo">
                Revoca il token
              </Pulsante>
            }
          >
            <form id={`revoca-token-${t.id}`} action={revocaTokenAzione}>
              <input type="hidden" name="token" value={t.id} />
              <input type="hidden" name="torna" value="/impostazioni/token" />
            </form>
          </Dialogo>
        ) : null,
    },
  ];
}

export default async function PaginaToken({ searchParams }: { searchParams: Promise<Parametri> }) {
  const utente = await richiediInterno();
  const parametri = await searchParams;
  const tutti = await elencoToken(utente);
  const miei = tutti.filter((t) => t.mio);
  const altri = utente.eAdmin ? tutti.filter((t) => !t.mio) : [];

  return (
    <>
      <IntestazionePagina
        titolo="Token MCP"
        sottotitolo="Le chiavi con cui Claude lavora nel gestionale a tuo nome, con i tuoi stessi permessi. Ogni cosa che fa resta nel registro attività con il canale «Claude (MCP)»."
      >
        <SchedeImpostazioni attiva="/impostazioni/token" eAdmin={utente.eAdmin} />
      </IntestazionePagina>
      <div className={stili.pagina}>
        <MessaggioFlash parametri={parametri} />
        <Sezione titolo="Nuovo token" descrizione="Il token si vede una volta sola, subito dopo averlo creato: copialo e mettilo in Claude. Se lo perdi, revocalo e creane un altro.">
          <ModuloToken
            permessi={PERMESSI_TOKEN.map((p) => ({ valore: p, etichetta: NOMI_PERMESSI[p], descrizione: DESCRIZIONI_PERMESSI[p] }))}
            durate={DURATE_TOKEN.map((d) => ({ valore: d, etichetta: NOMI_DURATE[d] }))}
          />
        </Sezione>
        <Sezione titolo="I tuoi token" descrizione="Revoca subito un token che non usi più o che potrebbe essere finito in mani sbagliate.">
          <Tabella
            larga
            didascalia="I tuoi token MCP"
            colonne={colonne(false)}
            righe={miei}
            chiave={(t) => t.id}
            vuoto={
              <Vuoto titolo="Nessun token" compatto livello={3}>
                Crea un token qui sopra per collegare Claude al gestionale.
              </Vuoto>
            }
          />
        </Sezione>
        {utente.eAdmin ? (
          <Sezione titolo="Token delle altre persone" descrizione="Li vedi perché sei l'amministratore: puoi revocarli, non vederli. Chi cambia ruolo verso l'esterno o viene sospeso li perde da solo.">
            <Tabella
              larga
              didascalia="Token MCP delle altre persone"
              colonne={colonne(true)}
              righe={altri}
              chiave={(t) => t.id}
              vuoto={<Vuoto titolo="Nessun token delle altre persone" compatto livello={3} />}
            />
          </Sezione>
        ) : null}
      </div>
    </>
  );
}
