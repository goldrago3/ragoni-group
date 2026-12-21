// La scheda di una richiesta del sito: chi è, come si richiama, che cosa ha scritto e da quale
// pagina; poi lo stato e le note per lavorarla, e la persona in rubrica (quella che c'è già o una
// nuova, con un tocco). In fondo lo storico delle modifiche.
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { richiediInterno } from "@/server/contesto";
import { schedaRichiesta } from "@/server/moduli/sito";
import { Assente, Avviso, Data, Dato, ElencoDati, EtichettaStato, IntestazionePagina, Pulsante, Sezione, type Parametri } from "@/ui";
import { MessaggioFlash } from "@/ui/server";
import { Storico } from "../../../_parti/Storico";
import { Telefono } from "../../../_parti/Telefono";
import { EmailCollegata } from "../../../rubrica/_parti/parti";
import { lavoraRichiestaAzione, richiestaInRubricaAzione } from "../../azioni";
import { ModuloLavora } from "../../ModuloLavora";
import {
  NOMI_LINGUE,
  NOMI_STATI_IMMOBILE_RICHIESTA,
  NOMI_STATI_RICHIESTA,
  NOMI_TIPI_RICHIESTA,
  STATI_RICHIESTA,
  TONI_STATI_RICHIESTA,
} from "../../valori";
import stili from "../../sito.module.css";

export const metadata: Metadata = { title: "Richiesta dal sito" };

const BRICIOLE = [{ etichetta: "Sito" }, { etichetta: "Richieste", href: "/sito/richieste" }];
const NOMI_STORICO: Readonly<Record<string, string>> = { stato: "Stato", note: "Note" };

export default async function PaginaRichiesta({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Parametri> }) {
  const utente = await richiediInterno();
  const [{ id }, parametri] = await Promise.all([params, searchParams]);
  const r = await schedaRichiesta(utente, id);
  if (!r) notFound();

  return (
    <>
      <IntestazionePagina
        titolo={r.nome}
        sopratitolo={`Richiesta dal sito · ${NOMI_TIPI_RICHIESTA[r.tipo] ?? r.tipo}`}
        briciole={BRICIOLE}
        azionePrincipale={
          r.contatto ? (
            <Pulsante href={`/rubrica/${r.contatto.id}`} variante="secondario" icona="utente">
              In rubrica
            </Pulsante>
          ) : (
            <form action={richiestaInRubricaAzione}>
              <input type="hidden" name="id" value={r.id} />
              <Pulsante type="submit" icona="piu">
                Aggiungi in rubrica
              </Pulsante>
            </form>
          )
        }
      />
      <div className={stili.pagina}>
        <MessaggioFlash parametri={parametri} />
        {r.sospetta ? (
          <Avviso tipo="attenzione" titolo="Forse è spam">
            Il modulo è stato inviato meno di un secondo e mezzo dopo essere apparso: di solito lo fa un programma. Se è così, mettila in «Spam».
          </Avviso>
        ) : null}

        <ElencoDati colonne={2} etichetta="Dati della richiesta">
          <Dato termine="Stato">
            <EtichettaStato tono={TONI_STATI_RICHIESTA[r.stato]}>{NOMI_STATI_RICHIESTA[r.stato]}</EtichettaStato>
          </Dato>
          <Dato termine="Arrivata">
            <Data valore={r.creato_il} formato="data-ora" />
          </Dato>
          <Dato termine="Telefono">{r.telefono ? <Telefono numero={r.telefono} /> : <Assente />}</Dato>
          <Dato termine="Email">
            <EmailCollegata indirizzo={r.email} />
          </Dato>
          <Dato termine="Messaggio" largo>
            {r.messaggio ? <p className={stili.testo}>{r.messaggio}</p> : <Assente />}
          </Dato>
          {r.tipo === "vendita" ? (
            <>
              <Dato termine="Indirizzo dell'immobile" largo>
                {r.indirizzo ?? <Assente />}
              </Dato>
              <Dato termine="Com'è">{r.stato_immobile ? (NOMI_STATI_IMMOBILE_RICHIESTA[r.stato_immobile] ?? r.stato_immobile) : <Assente />}</Dato>
              <Dato termine="Superficie" numero>
                {r.mq === null ? <Assente /> : `${r.mq.toLocaleString("it-IT")} mq`}
              </Dato>
            </>
          ) : null}
          <Dato termine="Interesse">{r.interesse ?? <Assente />}</Dato>
          <Dato termine="Dall'annuncio">{r.immobile_slug ?? <Assente />}</Dato>
          <Dato termine="Pagina del sito" largo>
            {r.pagina ?? <Assente />}
          </Dato>
          <Dato termine="Lingua">{NOMI_LINGUE[r.lingua] ?? r.lingua}</Dato>
          <Dato termine="Informativa">{r.informativa_versione ?? <Assente />}</Dato>
          <Dato termine="In rubrica" largo>
            {r.contatto ? <Link href={`/rubrica/${r.contatto.id}`}>{r.contatto.nome}</Link> : <Assente />}
          </Dato>
        </ElencoDati>

        <Sezione titolo="Lavorala" descrizione="Lo stato dice a che punto siamo; le note restano qui, solo per noi.">
          <ModuloLavora
            id={r.id}
            stato={r.stato}
            note={r.note ?? ""}
            stati={STATI_RICHIESTA.map((s) => ({ valore: s, etichetta: NOMI_STATI_RICHIESTA[s] }))}
            azione={lavoraRichiestaAzione}
          />
        </Sezione>

        <Storico utente={utente} tabella="richieste" rigaId={r.id} nomi={NOMI_STORICO} />
      </div>
    </>
  );
}
