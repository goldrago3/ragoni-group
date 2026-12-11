// Il cruscotto (/): la prima pagina di amministratore e soci. In alto quattro numeri (scadenze,
// offerte aperte, cassa, capitale libero), poi un riquadro per tema con i collegamenti alle pagine
// dei moduli: scadenze e offerte aperte (le cose da fare, prime anche sul telefono), pipeline del
// mercato e delle aste, cassa e capitale, cantieri attivi, ROI e ROE delle operazioni, esiti delle
// aste. Tutto in sola lettura e con i permessi di chi guarda: i dati li legge e li calcola
// src/server/moduli/cruscotto.ts, con il motore dei conti; la pagina li mostra e basta.
// I collaboratori non lo vedono: richiediInterno li manda ai loro cantieri.
// Scelte nell'indirizzo (GET): ?entro=30 per le scadenze dei prossimi 30 giorni (di norma 7) e
// ?esiti=12mesi per gli esiti delle aste dell'ultimo anno (di norma tutti).
import type { Metadata } from "next";
import { adesso, dataIso } from "@/lib/formato";
import { richiediInterno } from "@/server/contesto";
import { datiCruscotto } from "@/server/moduli/cruscotto";
import { Colonne, Data, IntestazionePagina, MenuAzioni, parametroTra, Pila, Pulsante, VoceAzione, type Parametri } from "@/ui";
import { MessaggioFlash } from "@/ui/server";
import {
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
  ORIZZONTE_PREDEFINITO,
  ORIZZONTI,
  PERIODI_ESITI,
  PERIODO_ESITI_PREDEFINITO,
} from "./_cruscotto/valori";

export const metadata: Metadata = { title: "Cruscotto" };

export default async function PaginaCruscotto({ searchParams }: { searchParams: Promise<Parametri> }) {
  const utente = await richiediInterno();
  const parametri = await searchParams;
  // Oggi a Roma: scadenze, saldi «a oggi» e avanzamento dei cantieri contano da qui.
  const oggi = dataIso(adesso());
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
        titolo="Cruscotto"
        sottotitolo={
          <>
            Oggi, <Data valore={dati.oggi} formato="giorno" />: i numeri di tutti i moduli, in sola lettura.
          </>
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

      <Pila spazio="largo">
        <MessaggioFlash parametri={parametri} />
        <NumeriInAlto dati={dati} />

        <Colonne schema="1-1" stessaAltezza>
          <RiquadroScadenze scadenze={dati.scadenze} entro={entro} parametri={parametri} />
          <RiquadroOfferte offerte={dati.offerte} oggi={dati.oggi} />
        </Colonne>

        <Colonne schema="1-1" stessaAltezza>
          <RiquadroMercato pipeline={dati.pipeline} />
          <RiquadroAste pipeline={dati.pipeline} />
        </Colonne>

        <Colonne schema="1-1" stessaAltezza>
          <RiquadroCassa cassa={dati.cassa} />
          <RiquadroCapitale cassa={dati.cassa} />
        </Colonne>

        <RiquadroCantieri cantieri={dati.cantieri} />
        <RiquadroRendimenti rendimenti={dati.rendimenti} parametriEsempio={dati.parametriEsempio} />
        <RiquadroEsiti esiti={dati.esiti} periodo={periodoEsiti} parametri={parametri} />
      </Pila>
    </>
  );
}
