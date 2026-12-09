// Il risultato di un calcolo salvato (Calcolo ROI o max veloce). I numeri chiave sono quelli
// salvati; il conto completo si rifà qui con i dati e i parametri salvati (non quelli di oggi), e
// se non torna con quanto salvato la pagina lo dice. Da qui: nuova versione, salva come
// Definitivo, tutte le versioni dell'immobile, eliminazione di questa versione (con conferma).
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { SCENARI } from "@/conti";
import { richiediInterno, utenteCorrente } from "@/server/contesto";
import { calcoloDaId, versioniDelBene, type RigaCalcolo } from "@/server/moduli/conti";
import {
  Avviso,
  conParametri,
  Data,
  Dialogo,
  Importo,
  IntestazionePagina,
  MenuAzioni,
  Percentuale,
  Pila,
  Pulsante,
  Schede,
  Sezione,
  Tabella,
  VoceAzione,
  parametroTra,
  type Colonna,
  type Parametri,
} from "@/ui";
import { MessaggioFlash } from "@/ui/server";
import { NomeImmobile } from "../../_parti/NomeImmobile";
import { eliminaCalcoloAzione, salvaDefinitivoAzione } from "../azioni";
import { NOMI_SCENARI } from "../modulo";
import { differenzeRoi, differenzeVeloce, elencoParole, rileggiRoi, rileggiVeloce } from "../risultato";
import { nomeCalcolo, REGOLA_MAX_IMMOBILE } from "../tipi";
import { EsitoCalcolo } from "../_parti/EsitoCalcolo";
import { RisultatoRoi } from "../_parti/RisultatoRoi";
import { RisultatoVeloce } from "../_parti/RisultatoVeloce";
import stili from "../conti.module.css";

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  const utente = await utenteCorrente();
  const { id } = await params;
  const calcolo = utente ? await calcoloDaId(utente, id) : null;
  return { title: calcolo ? `${nomeCalcolo(calcolo.tipo, calcolo.versione)} · ${calcolo.codice}` : "Calcolo" };
}

const COLONNE_VERSIONI: Colonna<RigaCalcolo>[] = [
  {
    chiave: "calcolo",
    titolo: "Calcolo",
    principale: true,
    cella: (r) => (
      <span className={stili.nomeCalcolo}>
        {nomeCalcolo(r.tipo, r.versione)}
        {r.titolo ? <span className={stili.titoloCalcolo}>{r.titolo}</span> : null}
      </span>
    ),
  },
  { chiave: "esito", titolo: "Esito", telefono: "testa", cella: (r) => <EsitoCalcolo riga={r} /> },
  { chiave: "offerta", titolo: "Offerta max", tipo: "numero", cella: (r) => <Importo valore={r.offertaMax} decimali={0} /> },
  { chiave: "roi", titolo: "ROI peggiore", tipo: "numero", telefono: "nascondi", cella: (r) => <Percentuale frazione={r.roiPeggiore} decimali={2} /> },
  { chiave: "data", titolo: "Salvato", cella: (r) => <Data valore={r.creatoIl} formato="breve" /> },
];

export default async function PaginaCalcolo({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Parametri> }) {
  const utente = await richiediInterno();
  const { id } = await params;
  const parametri = await searchParams;
  const calcolo = await calcoloDaId(utente, id);
  if (!calcolo) notFound(); // non esiste, o chi chiede non può vederlo: per l'utente è uguale
  const versioni = await versioniDelBene(utente, calcolo.beneId);
  const percorso = `/conti/${calcolo.id}`;
  const nome = nomeCalcolo(calcolo.tipo, calcolo.versione);
  const ultima = calcolo.ultima ? null : (versioni.find((v) => v.tipo === calcolo.tipo && v.ultima) ?? null);
  const veloce = calcolo.tipo === "veloce";

  // Sul telefono si vede uno scenario alla volta: la scelta sta nell'indirizzo (?scenario=).
  const scelto = parametroTra(parametri, "scenario", SCENARI, "peggiore");
  const schede = SCENARI.map((scenario) => ({
    etichetta: NOMI_SCENARI[scenario],
    href: conParametri(percorso, parametri, { scenario: scenario === "peggiore" ? null : scenario, esito: null }),
  }));
  const attiva = schede[SCENARI.indexOf(scelto)]?.href ?? percorso;

  const riletto = veloce ? null : rileggiRoi(calcolo.dati, calcolo.parametri);
  const rilettoVeloce = veloce ? rileggiVeloce(calcolo.dati, calcolo.parametri) : null;
  const differenze = riletto ? differenzeRoi(calcolo, riletto.risultato) : rilettoVeloce ? differenzeVeloce(calcolo, rilettoVeloce.risultato) : [];

  const altre = (
    <MenuAzioni>
      <VoceAzione href={`/conti?bene=${calcolo.beneId}&versioni=tutte`} icona="operazioni">
        Tutte le versioni dell&apos;immobile
      </VoceAzione>
      <VoceAzione href={`/immobili/${calcolo.beneId}`} icona="mercato">
        Scheda dell&apos;immobile
      </VoceAzione>
      {veloce ? (
        <VoceAzione href={`/conti/nuovo?bene=${calcolo.beneId}`} icona="piu">
          Calcolo ROI completo
        </VoceAzione>
      ) : (
        <VoceAzione href={`/conti/max-veloce?bene=${calcolo.beneId}`} icona="cruscotto">
          Max veloce per questo immobile
        </VoceAzione>
      )}
    </MenuAzioni>
  );

  return (
    <>
      <IntestazionePagina
        briciole={[{ etichetta: "Calcolo ROI", href: "/conti" }]}
        sopratitolo={<NomeImmobile beneId={calcolo.beneId} codice={calcolo.codice} nome={calcolo.nome} />}
        titolo={nome}
        sottotitolo={
          <>
            {calcolo.titolo ? `${calcolo.titolo}. ` : ""}Salvato il <Data valore={calcolo.creatoIl} formato="data-ora" />
            {calcolo.autore ? ` da ${calcolo.autore}` : ""}.
          </>
        }
        azioni={
          <>
            {calcolo.tipo === "preventivo" ? (
              <form action={salvaDefinitivoAzione} className={stili.formaInRiga}>
                <input type="hidden" name="id" value={calcolo.id} />
                <Pulsante type="submit" variante="secondario">
                  Salva come Definitivo
                </Pulsante>
              </form>
            ) : null}
            {veloce ? (
              <Pulsante href={`/conti/max-veloce?bene=${calcolo.beneId}`} variante="secondario">
                Rifai il max veloce
              </Pulsante>
            ) : null}
            {altre}
          </>
        }
        azionePrincipale={
          veloce ? (
            <Pulsante href={`/conti/nuovo?bene=${calcolo.beneId}`} icona="piu">
              Calcolo ROI completo
            </Pulsante>
          ) : (
            <Pulsante href={`${percorso}/modifica`} icona="matita">
              Nuova versione
            </Pulsante>
          )
        }
      />
      <Pila spazio="sezioni">
        <MessaggioFlash parametri={parametri} />
        {calcolo.parametriEsempio ? (
          <Avviso tipo="attenzione" titolo="Calcolato con parametri di esempio">
            Provvigioni, imposte e soglie erano ancora i valori di esempio: questi numeri non sono veri. Quando l&apos;amministratore avrà
            inserito i parametri veri in Impostazioni, salva una nuova versione.
          </Avviso>
        ) : null}
        {ultima ? (
          <Avviso
            tipo="info"
            titolo="C'è una versione più recente"
            azioni={
              <Pulsante href={`/conti/${ultima.id}`} variante="secondario">
                Apri {nomeCalcolo(ultima.tipo, ultima.versione)}
              </Pulsante>
            }
          >
            Questa versione è superata. {REGOLA_MAX_IMMOBILE}
          </Avviso>
        ) : null}
        {differenze.length > 0 ? (
          <Avviso tipo="info" titolo="Rifatti oggi, alcuni numeri non tornano">
            Con gli stessi dati e gli stessi parametri, {elencoParole(differenze)} {differenze.length > 1 ? "non tornano" : "non torna"} con
            quanto salvato: di solito il motore dei conti è
            cambiato dopo il salvataggio, oppure i dati salvati erano incompleti. In alto ci sono i numeri salvati, sotto il conto rifatto
            oggi. Salvando una nuova versione tornano allineati.
          </Avviso>
        ) : null}

        {riletto ? (
          <RisultatoRoi
            calcolo={calcolo}
            riletto={riletto}
            scelto={scelto}
            selettore={
              <div className={stili.soloTelefono}>
                <Schede etichetta="Scenario da vedere" attiva={attiva} schede={schede} />
              </div>
            }
          />
        ) : null}
        {rilettoVeloce ? <RisultatoVeloce calcolo={calcolo} riletto={rilettoVeloce} /> : null}

        <Sezione titolo="Versioni di questo immobile" descrizione="Ogni salvataggio è una versione: le vecchie restano, per confronto.">
          <Tabella
            didascalia={`Calcoli salvati di ${calcolo.codice}`}
            colonne={COLONNE_VERSIONI}
            righe={versioni}
            chiave={(r) => r.id}
            collegamento={(r) => `/conti/${r.id}`}
            evidenzia={(r) => r.id === calcolo.id && "questa versione"}
          />
        </Sezione>

        <Sezione titolo="Elimina questa versione" livello={3}>
          <div className={stili.zonaPericolo}>
            <p className={stili.nota}>
              Serve solo per un salvataggio sbagliato: le altre versioni restano. Offerta max e prezzo limite dell&apos;immobile si rifanno sui
              calcoli rimasti (l&apos;ultimo Calcolo ROI con un&apos;offerta, altrimenti l&apos;ultimo max veloce); quelli scritti a mano restano.
            </p>
            <Dialogo
              titolo={`Eliminare ${nome} di ${calcolo.codice}?`}
              descrizione="Non si può annullare. Le altre versioni dell'immobile restano."
              apri={{ etichetta: "Elimina questa versione", variante: "pericolo" }}
              azioni={
                <Pulsante type="submit" form="modulo-elimina-calcolo" variante="pericolo">
                  Elimina {nome}
                </Pulsante>
              }
            >
              <form id="modulo-elimina-calcolo" action={eliminaCalcoloAzione}>
                <input type="hidden" name="id" value={calcolo.id} />
                <p>
                  {nome} di {calcolo.nome} sparisce dai calcoli salvati.
                </p>
              </form>
            </Dialogo>
          </div>
        </Sezione>
      </Pila>
    </>
  );
}
