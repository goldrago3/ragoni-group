// Impostazioni › Utenti e inviti (solo l'amministratore): chi ha un accesso, con ruolo, stato e
// seconda verifica, e gli inviti mandati, con la revoca di quelli in attesa.
import type { Metadata } from "next";
import { richiediAdmin } from "@/server/contesto";
import { elencoInviti, elencoPersone, type Invito, type Persona } from "@/server/moduli/impostazioni";
import { NOMI_RUOLI } from "@/server/ruoli";
import {
  Assente,
  Data,
  DataRelativa,
  Dialogo,
  EtichettaStato,
  GruppoKpi,
  IntestazionePagina,
  Kpi,
  Pulsante,
  Sezione,
  Tabella,
  Vuoto,
  type Colonna,
  type Parametri,
} from "@/ui";
import { MessaggioFlash } from "@/ui/server";
import { SchedeImpostazioni } from "../_parti/SchedeImpostazioni";
import { STATI_INVITO, STATI_MFA } from "../_parti/valori";
import { revocaInvitoAzione } from "./azioni";
import stili from "../impostazioni.module.css";

export const metadata: Metadata = { title: "Utenti e inviti" };

const COLONNE_PERSONE: Colonna<Persona>[] = [
  {
    chiave: "nome",
    titolo: "Persona",
    principale: true,
    larghezza: "larga",
    cella: (p) => (
      <>
        {p.nome}
        <span className={stili.descrizione}>{p.email}</span>
      </>
    ),
  },
  { chiave: "ruolo", titolo: "Ruolo", cella: (p) => NOMI_RUOLI[p.ruolo] },
  {
    chiave: "stato",
    titolo: "Accesso",
    telefono: "testa",
    cella: (p) => (p.attivo ? <EtichettaStato tono="positivo">Attivo</EtichettaStato> : <EtichettaStato tono="spento">Sospeso</EtichettaStato>),
  },
  {
    chiave: "mfa",
    titolo: "Seconda verifica",
    etichetta: "Seconda verifica",
    cella: (p) => <EtichettaStato tono={STATI_MFA[p.mfa].tono}>{STATI_MFA[p.mfa].nome}</EtichettaStato>,
  },
  {
    chiave: "accesso",
    titolo: "Ultimo accesso",
    larghezza: "stretta",
    cella: (p) => (p.ultimoAccesso ? <DataRelativa valore={p.ultimoAccesso} /> : <span className="grigio">mai</span>),
  },
];

function scadenzaInvito(i: Invito) {
  if (i.stato === "accettato") return <Data valore={i.accettatoIl} />;
  if (i.stato === "revocato") return <Data valore={i.revocatoIl} />;
  return <DataRelativa valore={i.scadeIl} tipo="scadenza" />;
}

const COLONNE_INVITI: Colonna<Invito>[] = [
  {
    chiave: "email",
    titolo: "Invito",
    principale: true,
    larghezza: "larga",
    cella: (i) => (
      <>
        {i.email}
        <span className={stili.descrizione}>
          {i.nome}
          {i.contattoNome ? ` · scheda: ${i.contattoNome}` : ""}
        </span>
      </>
    ),
  },
  { chiave: "ruolo", titolo: "Ruolo", cella: (i) => NOMI_RUOLI[i.ruolo] },
  {
    chiave: "stato",
    titolo: "Stato",
    telefono: "testa",
    cella: (i) => <EtichettaStato tono={STATI_INVITO[i.stato].tono}>{STATI_INVITO[i.stato].nome}</EtichettaStato>,
  },
  { chiave: "quando", titolo: "Scadenza o esito", larghezza: "stretta", cella: scadenzaInvito },
  { chiave: "da", titolo: "Mandato da", telefono: "nascondi", cella: (i) => i.invitatoDa ?? <Assente /> },
  {
    chiave: "azioni",
    titolo: <span className="solo-lettori">Comandi</span>,
    etichetta: "Comandi",
    tipo: "azioni",
    cella: (i) =>
      i.stato === "in_attesa" ? (
        <Dialogo
          titolo={`Revocare l'invito a ${i.email}?`}
          apri={{ etichetta: "Revoca", variante: "secondario" }}
          descrizione="Il link dell'invito non aprirà più niente. Se serve, potrai mandarne uno nuovo."
          azioni={
            <Pulsante type="submit" form={`revoca-${i.id}`} variante="pericolo">
              Revoca l&apos;invito
            </Pulsante>
          }
        >
          <form id={`revoca-${i.id}`} action={revocaInvitoAzione}>
            <input type="hidden" name="invito" value={i.id} />
          </form>
        </Dialogo>
      ) : null,
  },
];

export default async function PaginaUtenti({ searchParams }: { searchParams: Promise<Parametri> }) {
  const utente = await richiediAdmin();
  const parametri = await searchParams;
  const [persone, inviti] = await Promise.all([elencoPersone(utente), elencoInviti(utente)]);
  const attive = persone.filter((p) => p.attivo).length;
  const inAttesa = inviti.filter((i) => i.stato === "in_attesa").length;

  return (
    <>
      <IntestazionePagina
        titolo="Utenti e inviti"
        sottotitolo="Chi entra nel gestionale e nell'area riservata, con quale ruolo. Si entra solo su invito."
        azionePrincipale={
          <Pulsante href="/impostazioni/utenti/invita" icona="piu">
            Invita una persona
          </Pulsante>
        }
      >
        <SchedeImpostazioni attiva="/impostazioni/utenti" eAdmin={utente.eAdmin} />
      </IntestazionePagina>
      <div className={stili.pagina}>
        <MessaggioFlash parametri={parametri} />
        <GruppoKpi colonne={3} etichetta="In breve">
          <Kpi etichetta="Accessi attivi" valore={attive} />
          <Kpi etichetta="Sospesi" valore={persone.length - attive} />
          <Kpi etichetta="Inviti in attesa" valore={inAttesa} tono={inAttesa > 0 ? "attenzione" : "neutro"} />
        </GruppoKpi>
        <Sezione titolo="Persone" descrizione="Apri una persona per cambiare ruolo, sospendere l'accesso o azzerare la seconda verifica.">
          <Tabella
            didascalia="Persone con un accesso"
            colonne={COLONNE_PERSONE}
            righe={persone}
            chiave={(p) => p.id}
            collegamento={(p) => `/impostazioni/utenti/${p.id}`}
            evidenzia={(p) => (p.id === utente.id ? "sei tu" : false)}
            vuoto={<Vuoto titolo="Nessuna persona con un accesso" />}
          />
          <p className={stili.nota}>
            Seconda verifica: come risulta dal registro (attivazioni, verifiche e azzeramenti). Amministratore e soci non entrano senza.
          </p>
        </Sezione>
        <Sezione titolo="Inviti" descrizione="Un invito vale 7 giorni. Quelli in attesa sono in cima.">
          <Tabella
            didascalia="Inviti mandati"
            colonne={COLONNE_INVITI}
            righe={inviti}
            chiave={(i) => i.id}
            vuoto={
              <Vuoto
                titolo="Nessun invito"
                azione={
                  <Pulsante href="/impostazioni/utenti/invita" variante="secondario" icona="piu">
                    Invita una persona
                  </Pulsante>
                }
              />
            }
          />
        </Sezione>
      </div>
    </>
  );
}
