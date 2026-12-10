// Sopralluogo: si sceglie l'immobile da visitare, dal telefono. In testa i sopralluoghi già in
// corso (si riprendono), poi gli immobili da vedere (in Pipeline «Da vedere» e lotti d'asta con
// la visita fissata, dal più vicino), poi gli ultimi visti. La ricerca per codice o indirizzo
// sta nell'indirizzo (?q=), come tutti i filtri: si torna indietro e la si ritrova.
import type { Metadata } from "next";
import Link from "next/link";
import type { ReactNode } from "react";
import { richiediInterno } from "@/server/contesto";
import { LIMITE_RISULTATI, paginaScelta, type ImmobileDaScegliere, type SopralluogoInCorso } from "@/server/moduli/sopralluogo";
import { Campo, Data, EtichettaStato, IntestazionePagina, parametro, Pila, Pulsante, Sezione, Vuoto, type Parametri } from "@/ui";
import { MessaggioFlash } from "@/ui/server";
import { NomeImmobile } from "../_parti/NomeImmobile";
import { NOMI_STATI_LOTTO } from "../immobili/valori";
import { nomeDi, NOMI_STATI } from "../mercato/valori";
import { FotoSulTelefono } from "./_parti/FotoSulTelefono";
import { Giudizio } from "./_parti/Precedenti";
import { quanteFoto } from "./valori";
import stili from "./sopralluogo.module.css";

export const metadata: Metadata = { title: "Sopralluogo" };

function SchedaInCorso({ sopralluogo: s }: { sopralluogo: SopralluogoInCorso }) {
  return (
    <li>
      <Link href={`/sopralluogo/${s.id}`} className={stili.scheda} data-in-corso="">
        <span className={stili.schedaTesta}>
          <NomeImmobile beneId={s.beneId} codice={s.codice} nome={s.nome} collegamento={false} />
          <EtichettaStato tono="attenzione">In corso</EtichettaStato>
        </span>
        <span className={stili.schedaRiga}>
          Iniziato <Data valore={s.quando} formato="data-ora" /> · {s.mio ? "da te" : s.autore ? `da ${s.autore}` : "autore non indicato"} · {quanteFoto(s.foto)}
        </span>
        <span className={stili.vai}>Riprendi</span>
      </Link>
    </li>
  );
}

/** Perché l'immobile è in elenco: la visita fissata dell'asta, lo stato in Pipeline, l'ultimo sopralluogo. */
function Motivi({ immobile: i }: { immobile: ImmobileDaScegliere }) {
  const righe: ReactNode[] = [];
  if (i.statoLotto) {
    righe.push(
      <span key="asta" className={stili.schedaRiga}>
        Asta: {nomeDi(NOMI_STATI_LOTTO, i.statoLotto)}
        {i.visita ? (
          <>
            {" · visita "}
            <Data valore={i.visita} formato="data-ora" />
          </>
        ) : null}
      </span>,
    );
  }
  if (i.statoAnnuncio) {
    righe.push(
      <span key="pipeline" className={stili.schedaRiga}>
        Pipeline: {nomeDi(NOMI_STATI, i.statoAnnuncio)}
        {i.prossimaMossa ? ` · ${i.prossimaMossa}` : null}
        {i.quandoMossa ? (
          <>
            {" · "}
            <Data valore={i.quandoMossa} />
          </>
        ) : null}
      </span>,
    );
  }
  righe.push(
    <span key="ultimo" className={stili.schedaRiga}>
      {i.ultimoSopralluogo ? (
        <>
          Ultimo sopralluogo <Data valore={i.ultimoSopralluogo} /> · <Giudizio giudizio={i.ultimoGiudizio} />
        </>
      ) : (
        "Mai visto"
      )}
    </span>,
  );
  return righe;
}

function SchedaImmobile({ immobile: i }: { immobile: ImmobileDaScegliere }) {
  const inCorso = i.inCorsoId !== null;
  return (
    <li>
      <Link href={inCorso ? `/sopralluogo/${i.inCorsoId}` : `/sopralluogo/nuovo?bene=${i.beneId}`} className={stili.scheda} data-in-corso={inCorso ? "" : undefined}>
        <span className={stili.schedaTesta}>
          <NomeImmobile beneId={i.beneId} codice={i.codice} nome={i.nome} collegamento={false} />
          {inCorso ? (
            <EtichettaStato tono="attenzione">In corso</EtichettaStato>
          ) : i.statoLotto === "visita_fissata" ? (
            <EtichettaStato>Visita fissata</EtichettaStato>
          ) : i.statoAnnuncio === "da_vedere" ? (
            <EtichettaStato>Da vedere</EtichettaStato>
          ) : null}
        </span>
        <Motivi immobile={i} />
        <span className={stili.vai}>{inCorso ? "Riprendi il sopralluogo" : "Inizia il sopralluogo"}</span>
      </Link>
    </li>
  );
}

function Elenco({ immobili }: { immobili: readonly ImmobileDaScegliere[] }) {
  return (
    <ul className={stili.elenco}>
      {immobili.map((i) => (
        <SchedaImmobile key={i.beneId} immobile={i} />
      ))}
    </ul>
  );
}

export default async function PaginaSopralluogo({ searchParams }: { searchParams: Promise<Parametri> }) {
  const utente = await richiediInterno();
  const parametri = await searchParams;
  const testo = parametro(parametri, "q")?.slice(0, 100);
  const { inCorso, daVedere, ultimi, risultati } = await paginaScelta(utente, testo);
  const mio = inCorso.find((s) => s.mio);

  return (
    <>
      <IntestazionePagina
        titolo="Sopralluogo"
        sottotitolo="Scegli l'immobile: foto, check list e note dal telefono."
        azionePrincipale={
          mio ? (
            <Pulsante href={`/sopralluogo/${mio.id}`} icona="sopralluogo">
              {`Riprendi ${mio.codice}`}
            </Pulsante>
          ) : undefined
        }
      />
      <Pila spazio="sezioni">
        <MessaggioFlash parametri={parametri} />
        <FotoSulTelefono utenteId={utente.id} />

        <form role="search" action="/sopralluogo" method="get" className={stili.ricerca}>
          <Campo
            etichetta="Cerca l'immobile"
            nome="q"
            tipo="search"
            defaultValue={testo}
            placeholder="Codice o indirizzo: ml31, via delle prove"
            autoComplete="off"
            enterKeyHint="search"
            spellCheck={false}
          />
          <Pulsante type="submit" variante="secondario" icona="cerca">
            Cerca
          </Pulsante>
        </form>

        {inCorso.length > 0 ? (
          <Sezione titolo="In corso" descrizione="Iniziati e non ancora conclusi: si riprendono da qui.">
            <ul className={stili.elenco}>
              {inCorso.map((s) => (
                <SchedaInCorso key={s.id} sopralluogo={s} />
              ))}
            </ul>
          </Sezione>
        ) : null}

        {risultati ? (
          <Sezione
            titolo={`Risultati per «${testo}»`}
            azioni={
              <Pulsante href="/sopralluogo" variante="filo" dimensione="piccolo" icona="chiudi">
                Togli la ricerca
              </Pulsante>
            }
          >
            {risultati.length === 0 ? (
              <Vuoto
                titolo="Nessun immobile trovato"
                livello={3}
                azione={
                  <Pulsante href="/mercato/nuovo" variante="secondario" icona="piu">
                    Aggiungi in Pipeline
                  </Pulsante>
                }
              >
                Prova con il codice breve (ML-031 o ml31) o con meno parole: solo la via o il comune. Un immobile che non c&apos;è ancora
                si aggiunge dalla Pipeline.
              </Vuoto>
            ) : (
              <>
                <Elenco immobili={risultati} />
                {risultati.length >= LIMITE_RISULTATI ? (
                  <p className={stili.schedaRiga}>{`Sono i primi ${LIMITE_RISULTATI}: aggiungi una parola per trovare quello giusto.`}</p>
                ) : null}
              </>
            )}
          </Sezione>
        ) : (
          <>
            <Sezione titolo="Da vedere" descrizione="In Pipeline «Da vedere» e lotti d'asta con la visita fissata, dal più vicino.">
              {daVedere.length === 0 ? (
                <Vuoto
                  titolo="Niente da vedere in agenda"
                  livello={3}
                  compatto
                  azione={
                    <Pulsante href="/mercato" variante="secondario">
                      Apri la Pipeline
                    </Pulsante>
                  }
                >
                  Qui vanno gli immobili da vedere. Per un altro immobile cercalo per codice o indirizzo.
                </Vuoto>
              ) : (
                <Elenco immobili={daVedere} />
              )}
            </Sezione>
            <Sezione titolo="Ultimi visti">
              {ultimi.length === 0 ? (
                <Vuoto titolo="Nessun sopralluogo concluso" livello={3} compatto>
                  I sopralluoghi conclusi compaiono qui, dal più recente: un tocco e se ne inizia un altro.
                </Vuoto>
              ) : (
                <Elenco immobili={ultimi} />
              )}
            </Sezione>
          </>
        )}
      </Pila>
    </>
  );
}
