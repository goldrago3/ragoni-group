// Panoramica dell'investitore: quanto ha oggi nelle sue operazioni aperte, quanto gli è rientrato,
// che cosa è previsto (sempre come stima, con scenario peggiore e target), il grafico versato e
// rientrato e le sue operazioni. Tutte le cifre vengono dai movimenti registrati (calcoli.ts).
// Il cliente di Ragoni Renovation ha la sua area: va al suo cantiere.
// Nessun invito a investire, nemmeno senza operazioni (specifica §1, regola 3).
// Gli stati della specifica (§6.5): mentre i dati arrivano, gli scheletri (dopo 300 ms); se non si
// leggono, l'errore nella lingua della persona, senza cifre vecchie.
import type { Metadata } from "next";
import Link from "next/link";
import { redirect, unstable_rethrow } from "next/navigation";
import { Suspense } from "react";
import { anniDelRiepilogo } from "@/app/(interno)/investitori/valori";
import { adesso, dataIso } from "@/lib/formato";
import { richiediUtente, utenteCorrente, type Utente } from "@/server/contesto";
import { datiArea, type DatiArea } from "@/server/moduli/area";
import { Colonne, Dato, ElencoDati, EtichettaStima, IntestazionePagina, PERCORSI_AREA, Pila, Sezione, type Parametri } from "@/ui";
import { MessaggioFlash } from "@/ui/server";
import {
  numeriPanoramica,
  operazioniPerFiltro,
  ordinaPartecipazioni,
  previstoAperte,
  prossimoIncasso,
  serieGrafico,
  statoArea,
  ultimoAggiornamento,
  type Incasso,
  type ScenarioIncasso,
} from "./_parti/calcoli";
import { BloccoStima, CaricamentoArea, Codice, ErroreCaricamento, Grafico, NonCollegato, Scenari, SenzaOperazioni } from "./_parti/componenti";
import {
  aggiornatoAl,
  cosaIncasso,
  dataLunga,
  enunciato,
  euro,
  nomeFormula,
  nomeStato,
  nomeTipo,
  riempi,
  sottoEnunciato,
  testoMese,
  valoreOperazioni,
} from "./_parti/frasi";
import { testiArea, type TestiArea } from "./_parti/testi";
import type { Lingua } from "@/lib/formato";
import stili from "./_parti/area.module.css";

export async function generateMetadata(): Promise<Metadata> {
  const utente = await utenteCorrente();
  return { title: testiArea(utente?.lingua ?? "it").panoramica.titoloPagina };
}

/** Il giorno di un incasso: la data per esteso se è certa, il mese se viene da una stima. */
function quando(scenario: ScenarioIncasso, lingua: Lingua) {
  return scenario.mese ? testoMese(scenario.data, lingua) : dataLunga(scenario.data, lingua);
}

function ProssimoIncasso({ incasso, t, lingua, nome }: { incasso: Incasso; t: TestiArea; lingua: Lingua; nome: string }) {
  const p = incasso.partecipazione.posizione;
  const uguali = incasso.peggiore.importo === incasso.target.importo && incasso.peggiore.data === incasso.target.data;
  return (
    <BloccoStima
      titolo={t.panoramica.prossimo.titolo}
      livello={3}
      etichetta={t.comune.stima}
      descrizione={
        <>
          {cosaIncasso(t, incasso.cosa)} ·{" "}
          <Link href={`${PERCORSI_AREA.operazioni}/${p.operazioneId}`} className={stili.link}>
            {nome} <Codice codice={p.operazioneCodice} t={t} />
          </Link>
        </>
      }
      note={[uguali ? t.panoramica.prossimo.uguali : null, incasso.scaduto ? t.panoramica.prossimoScaduto : null]}
    >
      <Scenari
        t={t}
        peggiore={{ valore: euro(incasso.peggiore.importo, lingua), sotto: quando(incasso.peggiore, lingua) }}
        target={{ valore: euro(incasso.target.importo, lingua), sotto: quando(incasso.target, lingua) }}
      />
    </BloccoStima>
  );
}

export default async function PaginaPanoramica({ searchParams }: { searchParams: Promise<Parametri> }) {
  const utente = await richiediUtente({ ruoli: ["investitore", "cliente"] }, PERCORSI_AREA.riepilogo);
  if (utente.ruolo === "cliente") redirect(PERCORSI_AREA.cantiere);
  return (
    <Suspense fallback={<CaricamentoArea t={testiArea(utente.lingua)} />}>
      <Panoramica utente={utente} searchParams={searchParams} />
    </Suspense>
  );
}

/** La panoramica vera e propria: legge i dati mentre la pagina mostra già il caricamento. */
async function Panoramica({ utente, searchParams }: { utente: Utente; searchParams: Promise<Parametri> }) {
  const parametri = await searchParams;
  const lingua = utente.lingua;
  const t = testiArea(lingua);

  let dati: DatiArea | null;
  try {
    dati = await datiArea(utente);
  } catch (errore) {
    // I segnali di Next (rendering dinamico, redirect) non sono errori: passano oltre.
    unstable_rethrow(errore);
    // Nel log solo il tipo dell'errore, mai dati della persona.
    console.error("[area] dati della panoramica non letti:", errore instanceof Error ? errore.name : typeof errore);
    return <ErroreCaricamento t={t} titolo={t.stati.errore.titoloPagina} riprova={PERCORSI_AREA.riepilogo} />;
  }
  if (!dati) return <NonCollegato t={t} titolo={t.panoramica.titoloPagina} />;
  const { partecipazioni, operazioni } = dati;
  if (partecipazioni.length === 0) return <SenzaOperazioni t={t} />;

  const oggi = dataIso(adesso());
  const numeri = numeriPanoramica(partecipazioni);
  const previsto = previstoAperte(partecipazioni);
  const prossimo = prossimoIncasso(partecipazioni, oggi);
  const serie = serieGrafico(partecipazioni, oggi);
  const aggiornato = ultimoAggiornamento(partecipazioni);
  const ordinate = ordinaPartecipazioni(partecipazioni, operazioni);

  // Il riepilogo da portare in dichiarazione: l'anno scorso, se il primo movimento è di quell'anno o
  // di prima; se no quello in corso (provvisorio). Senza movimenti registrati non c'è il link.
  const flussiFatti = partecipazioni.flatMap((x) => x.flussi).filter((f) => f.dataEffettiva !== null);
  const anni = flussiFatti.length > 0 ? anniDelRiepilogo(flussiFatti, oggi) : [];
  const annoInCorso = Number(oggi.slice(0, 4));
  const annoRiepilogo = anni.includes(annoInCorso - 1) ? annoInCorso - 1 : anni[0];

  // Le operazioni ancora senza stima col nome corto dei filtri: il Comune, col codice se si ripete.
  const nomiCorti = new Map(operazioniPerFiltro(partecipazioni, operazioni).map((o) => [o.codice, o.etichetta]));
  const senzaStima = [...new Set(previsto.senzaStima.map((x) => nomiCorti.get(x.posizione.operazioneCodice) ?? x.posizione.operazioneNome))];
  const p = t.panoramica;
  const bloccoPrevisto = (
    <BloccoStima
      titolo={p.previsto.titolo}
      livello={3}
      etichetta={t.comune.stima}
      descrizione={p.previsto.testo}
      note={[
        // Specifica §1, regola 2: se i due scenari coincidono si mostrano tutti e due, e una riga dice perché.
        previsto.scenari && previsto.scenari.peggiore === previsto.scenari.target ? t.comune.uguali : null,
        previsto.scenari && senzaStima.length > 0 ? riempi(p.previstoMancanti, { operazioni: senzaStima.join(", ") }) : null,
        previsto.daContratto ? p.previstoContratto : null,
      ]}
    >
      {previsto.scenari ? (
        <Scenari t={t} peggiore={{ valore: euro(previsto.scenari.peggiore, lingua) }} target={{ valore: euro(previsto.scenari.target, lingua) }} />
      ) : (
        <p className={stili.stimaAssente}>{p.previstoNessuno}</p>
      )}
    </BloccoStima>
  );

  return (
    <Pila spazio="sezioni">
      <IntestazionePagina
        sopratitolo={aggiornato ? `${utente.nome}. ${aggiornatoAl(t, lingua, aggiornato)}` : utente.nome}
        titolo={enunciato(t, lingua, numeri.aperte, numeri.investitoOggi)}
        sottotitolo={<p className={stili.grande}>{sottoEnunciato(t, lingua, numeri.chiuse, numeri.rientrato, numeri.incassati)}</p>}
      />
      <MessaggioFlash parametri={parametri} />

      <Sezione titolo={p.cifre.titolo}>
        <ElencoDati>
          <Dato
            termine={
              <>
                {p.cifre.investito}
                <span className={stili.notaVoce}>{p.cifre.investitoNota}</span>
              </>
            }
            numero
          >
            <span className={stili.cifra}>{euro(numeri.investitoOggi, lingua)}</span>
          </Dato>
          <Dato
            termine={
              <>
                {p.cifre.rientrato}
                <span className={stili.notaVoce}>{p.cifre.rientratoNota}</span>
              </>
            }
            numero
          >
            <span className={stili.cifra}>{euro(numeri.rientrato, lingua)}</span>
          </Dato>
          <Dato
            termine={
              <>
                {p.cifre.incassati}
                <span className={stili.notaVoce}>{p.cifre.incassatiNota}</span>
              </>
            }
            numero
          >
            <span className={stili.cifra}>{euro(numeri.incassati, lingua)}</span>
          </Dato>
          <Dato termine={p.cifre.operazioni} numero>
            <span className={stili.cifra}>{valoreOperazioni(t, lingua, numeri.aperte, numeri.chiuse)}</span>
          </Dato>
        </ElencoDati>
      </Sezione>

      {numeri.aperte > 0 ? (
        <Sezione titolo={p.previstoSezione}>
          {prossimo ? (
            <Colonne schema="2-1">
              {bloccoPrevisto}
              <ProssimoIncasso incasso={prossimo} t={t} lingua={lingua} nome={prossimo.partecipazione.posizione.operazioneNome} />
            </Colonne>
          ) : (
            bloccoPrevisto
          )}
        </Sezione>
      ) : null}

      {serie.length > 0 ? (
        <Sezione titolo={p.grafico.titolo} descrizione={p.grafico.testo}>
          <Grafico serie={serie} t={t} lingua={lingua} />
        </Sezione>
      ) : null}

      <Sezione titolo={p.operazioni.titolo}>
        <ul className={stili.righeOperazioni}>
          {ordinate.map((partecipazione) => {
            const pos = partecipazione.posizione;
            const operazione = operazioni[pos.operazioneId];
            const tipo = operazione ? nomeTipo(t, operazione.tipo, operazione.canale) : null;
            return (
              <li key={pos.id} className={stili.rigaOperazione}>
                <Link href={`${PERCORSI_AREA.operazioni}/${pos.operazioneId}`} className={stili.rigaCollegamento}>
                  <span className={stili.rigaSinistra}>
                    <span className={stili.rigaTitolo}>
                      {pos.operazioneNome} <Codice codice={pos.operazioneCodice} t={t} />
                    </span>
                    <span className={stili.rigaGrigia}>{[tipo, nomeFormula(t, pos.formula)].filter(Boolean).join(" · ")}</span>
                  </span>
                  <span className={stili.rigaDestra}>
                    <span>{operazione ? nomeStato(t, statoArea(operazione)) : null}</span>
                    <span className={stili.rigaCifra}>{euro(pos.capitale, lingua)}</span>
                  </span>
                </Link>
              </li>
            );
          })}
        </ul>
        <p className={stili.dopoElenco}>
          <Link href={PERCORSI_AREA.operazioni} className={stili.link}>
            {p.operazioni.tutte}
          </Link>
        </p>
      </Sezione>

      {annoRiepilogo !== undefined ? (
        <p className={stili.riepilogo}>
          <a href={`${PERCORSI_AREA.riepilogoAnnuale}?anno=${annoRiepilogo}`} className={stili.link}>
            {riempi(annoRiepilogo === annoInCorso ? t.documenti.provvisorio : t.documenti.riepilogoAnno, { anno: annoRiepilogo })}
          </a>{" "}
          <EtichettaStima className={stili.etichetta}>{t.comune.bozza}</EtichettaStima>
        </p>
      ) : null}
    </Pila>
  );
}
