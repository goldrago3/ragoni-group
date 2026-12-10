// Una persona con accesso (solo l'amministratore): i suoi dati, il ruolo, la sospensione,
// l'azzeramento della seconda verifica e i suoi token MCP. Sul proprio accesso i comandi non ci
// sono: l'amministratore non si toglie il ruolo né si chiude fuori da solo.
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { z } from "zod";
import { richiediAdmin } from "@/server/contesto";
import { elencoToken, personaDa, type TokenMcp } from "@/server/moduli/impostazioni";
import { NOMI_RUOLI, RUOLI } from "@/server/ruoli";
import {
  Assente,
  Avviso,
  Data,
  DataRelativa,
  Dato,
  Dialogo,
  ElencoDati,
  EtichettaStato,
  IntestazionePagina,
  Pila,
  Pulsante,
  Scelta,
  Sezione,
  Tabella,
  type Colonna,
  type Parametri,
} from "@/ui";
import { MessaggioFlash } from "@/ui/server";
import { NOMI_LINGUE_PROFILO, NOMI_PERMESSI, STATI_MFA, STATI_TOKEN } from "../../_parti/valori";
import { revocaTokenAzione } from "../../token/azioni";
import { azzeraMfaAzione, cambiaRuoloAzione, riattivaAzione, sospendiAzione } from "../azioni";
import { DESCRIZIONI_RUOLI, RUOLI_CON_SCHEDA } from "../tipi";
import stili from "../../impostazioni.module.css";

export const metadata: Metadata = { title: "Persona" };

export default async function PaginaPersona({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Parametri> }) {
  const utente = await richiediAdmin();
  const { id } = await params;
  const parametri = await searchParams;
  const persona = z.uuid().safeParse(id).success ? await personaDa(utente, id) : null;
  if (!persona) notFound();
  const token = await elencoToken(utente, persona.id);
  const seStesso = persona.id === utente.id;
  const torna = `/impostazioni/utenti/${persona.id}`;
  const senzaScheda = RUOLI_CON_SCHEDA.includes(persona.ruolo) && !persona.contattoId;
  // La stessa regola di cambiaRuolo: chi non ha la scheda non diventa investitore né cliente.
  const notaScheda = persona.contattoId ? "" : " Investitore e cliente richiedono la scheda in rubrica, che questo accesso non ha.";

  const colonneToken: Colonna<TokenMcp>[] = [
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
    { chiave: "permesso", titolo: "Permesso", cella: (t) => NOMI_PERMESSI[t.permesso] },
    { chiave: "stato", titolo: "Stato", telefono: "testa", cella: (t) => <EtichettaStato tono={STATI_TOKEN[t.stato].tono}>{STATI_TOKEN[t.stato].nome}</EtichettaStato> },
    { chiave: "uso", titolo: "Ultimo uso", cella: (t) => (t.ultimoUsoIl ? <DataRelativa valore={t.ultimoUsoIl} /> : <span className="grigio">mai</span>) },
    {
      chiave: "azioni",
      titolo: <span className="solo-lettori">Comandi</span>,
      etichetta: "Comandi",
      tipo: "azioni",
      cella: (t) =>
        t.stato === "attivo" ? (
          <Dialogo
            titolo={`Revocare «${t.nome}»?`}
            apri={{ etichetta: "Revoca", variante: "secondario" }}
            descrizione="Claude non potrà più usare questo token. Non si torna indietro: serve un token nuovo."
            azioni={
              <Pulsante type="submit" form={`revoca-token-${t.id}`} variante="pericolo">
                Revoca il token
              </Pulsante>
            }
          >
            <form id={`revoca-token-${t.id}`} action={revocaTokenAzione}>
              <input type="hidden" name="token" value={t.id} />
              <input type="hidden" name="torna" value={torna} />
            </form>
          </Dialogo>
        ) : null,
    },
  ];

  return (
    <>
      <IntestazionePagina
        briciole={[{ etichetta: "Utenti e inviti", href: "/impostazioni/utenti" }]}
        sopratitolo={NOMI_RUOLI[persona.ruolo]}
        titolo={persona.nome}
        sottotitolo={persona.email}
        azioni={
          <Pulsante href={`/impostazioni/registro?persona=${persona.id}`} variante="secondario">
            Attività nel registro
          </Pulsante>
        }
      />
      <Pila spazio="sezioni">
        <MessaggioFlash parametri={parametri} />
        {seStesso ? (
          <Avviso tipo="info">È il tuo accesso: ruolo, sospensione e seconda verifica li cambia un altro amministratore.</Avviso>
        ) : null}
        {!persona.attivo ? <Avviso tipo="attenzione">Accesso sospeso: questa persona non apre niente finché non lo riattivi.</Avviso> : null}
        {senzaScheda ? (
          <Avviso tipo="attenzione" titolo="Manca la scheda in rubrica">
            Come {NOMI_RUOLI[persona.ruolo].toLowerCase()} vede solo i dati legati alla sua scheda: senza, l&apos;area riservata resta vuota. Il gestionale
            non collega ancora una scheda a un accesso già creato: serve l&apos;assistenza tecnica. Intanto puoi sospendere l&apos;accesso.
          </Avviso>
        ) : null}

        <Sezione titolo="Dati">
          <ElencoDati colonne={2}>
            <Dato termine="Ruolo">{NOMI_RUOLI[persona.ruolo]}</Dato>
            <Dato termine="Accesso">
              {persona.attivo ? <EtichettaStato tono="positivo">Attivo</EtichettaStato> : <EtichettaStato tono="spento">Sospeso</EtichettaStato>}
            </Dato>
            <Dato termine="Seconda verifica">
              <EtichettaStato tono={STATI_MFA[persona.mfa].tono}>{STATI_MFA[persona.mfa].nome}</EtichettaStato>
              {persona.mfaQuando ? (
                <>
                  {" "}
                  dal <Data valore={persona.mfaQuando} />
                </>
              ) : null}
            </Dato>
            <Dato termine="Ultimo accesso">{persona.ultimoAccesso ? <Data valore={persona.ultimoAccesso} formato="data-ora" /> : <span className="grigio">mai</span>}</Dato>
            <Dato termine="Lingua">{NOMI_LINGUE_PROFILO[persona.lingua]}</Dato>
            <Dato termine="Scheda in rubrica">
              {persona.contattoId ? <Link href={`/rubrica/${persona.contattoId}`}>{persona.contattoNome ?? "Apri la scheda"}</Link> : <Assente />}
            </Dato>
            <Dato termine="Nel gestionale dal">
              <Data valore={persona.creatoIl} />
            </Dato>
          </ElencoDati>
        </Sezione>

        {seStesso ? null : (
          <Sezione titolo="Ruolo e accesso" descrizione="Ogni cambio finisce nel registro attività.">
            <div className={stili.comandi}>
              <Dialogo
                titolo={`Cambiare il ruolo di ${persona.nome}?`}
                apri={{ etichetta: "Cambia ruolo", variante: "secondario" }}
                descrizione={`Il ruolo decide che cosa vede e che cosa può fare. Chi diventa esterno perde i token MCP.${notaScheda}`}
                larghezza="larga"
                azioni={
                  <Pulsante type="submit" form="cambia-ruolo">
                    Cambia ruolo
                  </Pulsante>
                }
              >
                <form id="cambia-ruolo" action={cambiaRuoloAzione}>
                  <input type="hidden" name="persona" value={persona.id} />
                  <Scelta
                    legenda="Nuovo ruolo"
                    nome="ruolo"
                    valore={persona.ruolo}
                    opzioni={RUOLI.map((ruolo) => ({ valore: ruolo, etichetta: NOMI_RUOLI[ruolo], descrizione: DESCRIZIONI_RUOLI[ruolo] }))}
                    obbligatorio
                  />
                </form>
              </Dialogo>
              {persona.attivo ? (
                <Dialogo
                  titolo={`Sospendere l'accesso di ${persona.nome}?`}
                  apri={{ etichetta: "Sospendi l'accesso", variante: "pericolo" }}
                  descrizione="Non potrà più entrare né usare i token MCP, che si revocano. Il profilo e lo storico restano; puoi riattivarlo quando vuoi."
                  azioni={
                    <Pulsante type="submit" form="sospendi" variante="pericolo">
                      Sospendi
                    </Pulsante>
                  }
                >
                  <form id="sospendi" action={sospendiAzione}>
                    <input type="hidden" name="persona" value={persona.id} />
                  </form>
                </Dialogo>
              ) : (
                <form action={riattivaAzione}>
                  <input type="hidden" name="persona" value={persona.id} />
                  <Pulsante type="submit">Riattiva l&apos;accesso</Pulsante>
                </form>
              )}
            </div>
          </Sezione>
        )}

        {seStesso ? null : (
          <Sezione
            titolo="Seconda verifica"
            descrizione="Per chi ha perso o cambiato il telefono: si azzera l'app di autenticazione, le sue sessioni si chiudono e al prossimo accesso la attiva di nuovo."
          >
            <div className={stili.comandi}>
              <Dialogo
                titolo={`Azzerare la seconda verifica di ${persona.nome}?`}
                apri={{ etichetta: "Azzera seconda verifica", variante: "secondario" }}
                descrizione="Fallo solo dopo aver sentito la persona (per telefono o di persona): chi entra con la sua password potrà attivare la seconda verifica su un altro telefono."
                azioni={
                  <Pulsante type="submit" form="azzera-mfa" variante="pericolo">
                    Azzera
                  </Pulsante>
                }
              >
                <form id="azzera-mfa" action={azzeraMfaAzione}>
                  <input type="hidden" name="persona" value={persona.id} />
                </form>
              </Dialogo>
            </div>
          </Sezione>
        )}

        <Sezione titolo="Token MCP" descrizione="I token con cui Claude lavora a nome di questa persona.">
          <Tabella didascalia={`Token MCP di ${persona.nome}`} colonne={colonneToken} righe={token} chiave={(t) => t.id} vuoto="Nessun token." />
        </Sezione>
      </Pila>
    </>
  );
}
