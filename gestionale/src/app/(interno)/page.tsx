// «Oggi» (/): la prima pagina di amministratore e soci. In testa il saluto, secondo l'ora di Roma, e
// la data per esteso. Poi, nell'ordine della giornata: le cose da fare oggi (scadenze arretrate e
// di oggi, con il comando per aprirle), quattro numeri (scadenze, offerte aperte, cassa, capitale
// libero), le offerte aperte accanto alle prossime scadenze, ROI e ROE delle operazioni, e i
// pannelli dei moduli: pipeline del mercato e delle aste, cassa e capitale, cantieri attivi, esiti
// delle aste. Tutto in sola lettura e con i permessi di chi guarda: i dati li legge e li calcola
// src/server/moduli/cruscotto.ts, con il motore dei conti; la pagina li mostra e basta.
// I collaboratori non la vedono: richiediInterno li manda ai loro cantieri.
// Scelte nell'indirizzo (GET): ?entro=30 per le scadenze dei prossimi 30 giorni (di norma 7) e
// ?esiti=12mesi per gli esiti delle aste dell'ultimo anno (di norma tutti).
import type { Metadata } from "next";
import { adesso, dataIso, formatoGiorno, maiuscolaIniziale } from "@/lib/formato";
import { richiediInterno } from "@/server/contesto";
import { datiCruscotto } from "@/server/moduli/cruscotto";
import { Colonne, IntestazionePagina, MenuAzioni, parametroTra, Pila, Pulsante, VoceAzione, type Parametri } from "@/ui";
import { MessaggioFlash } from "@/ui/server";
import {
  DaFareOggi,
  NumeriInAlto,
  RiquadroAste,
  RiquadroCantieri,
  RiquadroCapitale,
  RiquadroCassa,
  RiquadroEsiti,
  RiquadroMercato,
  RiquadroOfferte,
  RiquadroRendimenti,
  RiquadroScadenze,
} from "./_cruscotto/sezioni";
import {
  giorniOrizzonte,
  inizioPeriodoEsiti,
  nomeDiBattesimo,
  ORIZZONTE_PREDEFINITO,
  ORIZZONTI,
  PERIODI_ESITI,
  PERIODO_ESITI_PREDEFINITO,
  saluto,
} from "./_cruscotto/valori";

export const metadata: Metadata = { title: "Oggi" };

export default async function PaginaOggi({ searchParams }: { searchParams: Promise<Parametri> }) {
  const utente = await richiediInterno();
  const parametri = await searchParams;
  // Adesso e oggi a Roma: il saluto segue l'ora, scadenze, saldi «a oggi» e avanzamento dei cantieri contano dal giorno.
  const ora = adesso();
  const oggi = dataIso(ora);
  const entro = parametroTra(parametri, "entro", ORIZZONTI, ORIZZONTE_PREDEFINITO);
  const periodoEsiti = parametroTra(parametri, "esiti", PERIODI_ESITI, PERIODO_ESITI_PREDEFINITO);

  const dati = await datiCruscotto(utente, {
    oggi,
    giorniScadenze: giorniOrizzonte(entro),
    esitiDal: inizioPeriodoEsiti(periodoEsiti, oggi),
  });

  return (
    <>
      <IntestazionePagina
        titolo={`${saluto(ora)}, ${nomeDiBattesimo(utente.nome)}`}
        sottotitolo={
          <time dateTime={dati.oggi}>
            {maiuscolaIniziale(formatoGiorno(dati.oggi))} {dati.oggi.slice(0, 4)}
          </time>
        }
        azionePrincipale={
          <Pulsante href="/mercato/nuovo" icona="piu">
            Nuovo immobile
          </Pulsante>
        }
        azioni={
          <MenuAzioni etichetta="Registra" allinea="destra">
            <VoceAzione href="/aste/nuovo" icona="aste">
              Lotto d&apos;asta
            </VoceAzione>
            <VoceAzione href="/cassa/nuovo" icona="cassa">
              Movimento di cassa
            </VoceAzione>
            <VoceAzione href="/cassa/quadratura" icona="cassa">
              Quadratura con la banca
            </VoceAzione>
            <VoceAzione href="/conti/nuovo" icona="operazioni">
              Calcolo ROI
            </VoceAzione>
          </MenuAzioni>
        }
      />

      <Pila spazio="sezioni">
        <MessaggioFlash parametri={parametri} />
        <DaFareOggi scadenze={dati.scadenze} />
        <NumeriInAlto dati={dati} />

        <Colonne schema="1-1" stessaAltezza>
          <RiquadroOfferte offerte={dati.offerte} oggi={dati.oggi} />
          <RiquadroScadenze scadenze={dati.scadenze} entro={entro} parametri={parametri} />
        </Colonne>

        <RiquadroRendimenti rendimenti={dati.rendimenti} parametriEsempio={dati.parametriEsempio} />

        <Colonne schema="1-1" stessaAltezza>
          <RiquadroMercato pipeline={dati.pipeline} />
          <RiquadroAste pipeline={dati.pipeline} />
        </Colonne>

        <Colonne schema="1-1" stessaAltezza>
          <RiquadroCassa cassa={dati.cassa} />
          <RiquadroCapitale cassa={dati.cassa} />
        </Colonne>

        <RiquadroCantieri cantieri={dati.cantieri} />
        <RiquadroEsiti esiti={dati.esiti} periodo={periodoEsiti} parametri={parametri} />
      </Pila>
    </>
  );
}
