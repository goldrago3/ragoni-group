// Nuovo Calcolo ROI per un immobile (/conti/nuovo?bene=ID). Il modulo parte dai dati che
// l'immobile ha già (superfici, rendita, link, canale); prezzi, durate e spese restano da
// scrivere. Senza immobile si sceglie da un elenco con ricerca.
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { richiediInterno, type Utente } from "@/server/contesto";
import { beneDaId, cercaBeni, eUuid, parametriConti, versioniDelBene, type BeneBreve, type ParametriModulo } from "@/server/moduli/conti";
import { messaggioDa } from "@/server/moduli/azioni";
import { Avviso, Data, Filtri, Importo, IntestazionePagina, Pila, Pulsante, Tabella, Vuoto, parametro, type Colonna, type Parametri } from "@/ui";
import { MessaggioFlash } from "@/ui/server";
import { NomeImmobile } from "../../_parti/NomeImmobile";
import { valoriIniziali } from "../modulo";
import { NOMI_FONTI, nomeCalcolo } from "../tipi";
import { ModuloCalcolo } from "../_parti/ModuloCalcolo";
import { prossimeVersioni } from "../valori";

export const metadata: Metadata = { title: "Nuovo calcolo" };

const PERCORSO = "/conti/nuovo";

const COLONNE_BENI: Colonna<BeneBreve>[] = [
  {
    chiave: "immobile",
    titolo: "Immobile",
    principale: true,
    larghezza: "larga",
    cella: (r) => <NomeImmobile beneId={r.id} codice={r.codice} nome={r.nome} />,
  },
  { chiave: "calcoli", titolo: "Calcoli salvati", tipo: "numero", cella: (r) => r.calcoli },
  {
    chiave: "comandi",
    titolo: <span className="solo-lettori">Comandi</span>,
    etichetta: "Comandi",
    tipo: "azioni",
    cella: (r) => (
      <Pulsante href={`${PERCORSO}?bene=${r.id}`} variante="secondario" icona="piu">
        Calcola<span className="solo-lettori"> {r.codice}</span>
      </Pulsante>
    ),
  },
];

async function SceltaImmobile({ utente, parametri }: { utente: Utente; parametri: Parametri }) {
  const testo = parametro(parametri, "q") ?? "";
  const beni = await cercaBeni(utente, testo, 50);
  return (
    <>
      <IntestazionePagina
        briciole={[{ etichetta: "Calcolo ROI", href: "/conti" }]}
        titolo="Nuovo calcolo"
        sottotitolo="Scegli l'immobile: il Calcolo ROI parte dai suoi dati."
        azioni={
          <Pulsante href="/conti/max-veloce" variante="secondario">
            Max veloce da annuncio
          </Pulsante>
        }
      />
      <Pila spazio="sezioni">
        <MessaggioFlash parametri={parametri} />
        <Filtri
          azione={PERCORSO}
          etichetta="Cerca l'immobile"
          ricerca={{ etichetta: "Cerca per indirizzo o codice", valore: testo, segnaposto: "Via, comune o codice (ML-031)" }}
          azzera={testo ? PERCORSO : undefined}
          attivi={testo ? [{ etichetta: `Testo: ${testo}`, rimuovi: PERCORSO }] : []}
          risultati={testo ? `${beni.length === 50 ? "Almeno 50" : beni.length} immobili` : "Gli immobili aggiornati di recente"}
        />
        <Tabella
          didascalia="Immobili da calcolare"
          colonne={COLONNE_BENI}
          righe={beni}
          chiave={(r) => r.id}
          vuoto={
            <Vuoto
              titolo={testo ? "Nessun immobile con questo testo" : "Nessun immobile ancora"}
              azione={
                <Pulsante href="/mercato" variante="secondario">
                  Vai al Mercato libero
                </Pulsante>
              }
            >
              Un immobile nuovo si aggiunge dal Mercato libero o dalle Aste. Per un annuncio al volo c&apos;è il max veloce.
            </Vuoto>
          }
        />
      </Pila>
    </>
  );
}

export default async function PaginaNuovoCalcolo({ searchParams }: { searchParams: Promise<Parametri> }) {
  const utente = await richiediInterno();
  const parametri = await searchParams;
  const beneId = parametro(parametri, "bene");
  if (!beneId) return <SceltaImmobile utente={utente} parametri={parametri} />;
  const bene = eUuid(beneId) ? await beneDaId(utente, beneId) : null;
  if (!bene) notFound();

  let parametriModulo: ParametriModulo | null = null;
  let problema: string | null = null;
  try {
    parametriModulo = await parametriConti(utente);
  } catch (errore) {
    problema = messaggioDa(errore);
  }
  const versioni = await versioniDelBene(utente, bene.id);
  // Le versioni arrivano dalla più recente: la prima di un Calcolo ROI è l'ultima salvata.
  const ultimaRoi = versioni.find((versione) => versione.tipo !== "veloce") ?? null;

  return (
    <>
      <IntestazionePagina
        briciole={[{ etichetta: "Calcolo ROI", href: "/conti" }]}
        sopratitolo={<NomeImmobile beneId={bene.id} codice={bene.codice} nome={bene.nome} />}
        titolo="Nuovo Calcolo ROI"
        sottotitolo={
          bene.offertaMax !== null ? (
            <>
              Oggi l&apos;immobile ha offerta max <Importo valore={bene.offertaMax} decimali={0} /> e prezzo limite{" "}
              <Importo valore={bene.prezzoLimite} decimali={0} />
              {bene.fonteMax ? `, ${NOMI_FONTI[bene.fonteMax]}` : ""}
              {bene.maxAggiornatoIl ? (
                <>
                  {" "}
                  (<Data valore={bene.maxAggiornatoIl} formato="breve" />)
                </>
              ) : null}
              .
            </>
          ) : (
            "Preventivo o definitivo: ogni salvataggio è una versione nuova."
          )
        }
      />
      <Pila spazio="sezioni">
        <MessaggioFlash parametri={parametri} />
        {ultimaRoi ? (
          <Avviso
            tipo="info"
            titolo={`C'è già ${nomeCalcolo(ultimaRoi.tipo, ultimaRoi.versione)}`}
            azioni={
              <Pulsante href={`/conti/${ultimaRoi.id}/modifica`} variante="secondario">
                Parti da {nomeCalcolo(ultimaRoi.tipo, ultimaRoi.versione)}
              </Pulsante>
            }
          >
            Salvato il <Data valore={ultimaRoi.creatoIl} formato="breve" />: per non riscrivere tutto puoi partire dai suoi dati.
          </Avviso>
        ) : null}
        {parametriModulo ? (
          <ModuloCalcolo
            iniziali={valoriIniziali(bene)}
            parametri={parametriModulo.calcoloRoi}
            parametriEsempio={parametriModulo.esempio.calcoloRoi}
            prossime={prossimeVersioni(versioni)}
            annulla={`/immobili/${bene.id}`}
          />
        ) : (
          <Avviso tipo="errore" titolo="Il calcolo non si può fare">
            {problema}
          </Avviso>
        )}
      </Pila>
    </>
  );
}
