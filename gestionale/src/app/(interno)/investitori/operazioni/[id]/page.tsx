// Il rendiconto di UNA operazione per soci e investitori: chi ha messo che cosa, che cosa ha già
// ricevuto e che cosa resta, posizione per posizione, con le somme dentro questa sola operazione.
// Sotto: le bozze, le ripartizioni salvate (dalla scheda dell'operazione) e una simulazione della
// ripartizione alla chiusura con la cassa che si scrive (?cassa=): la fa il motore dei conti ed è
// una stima per ragionare, non un conteggio definitivo né una promessa.
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { leggiNumero } from "@/lib/formato";
import { richiediInterno } from "@/server/contesto";
import { rendicontoOperazione, type PosizioneConConti, type RipartizioneSalvata } from "@/server/moduli/investitori";
import type { RigaRipartizione } from "@/conti";
import {
  Assente,
  Avviso,
  CampoImporto,
  conParametri,
  Data,
  EtichettaStato,
  EtichettaStima,
  GruppoKpi,
  Importo,
  IntestazionePagina,
  Kpi,
  parametro,
  Pulsante,
  Riquadro,
  Sezione,
  Tabella,
  Vuoto,
  type Colonna,
  type Parametri,
} from "@/ui";
import { MessaggioFlash } from "@/ui/server";
import { NOMI_STATI_OPERAZIONE } from "../../../immobili/valori";
import { EtichettaPosizione, NomePersona, RendimentoCella } from "../../parti";
import { dettaglioFormula, NOMI_FORMULE, simulaRipartizione } from "../../valori";
import stili from "../../investitori.module.css";

export const metadata: Metadata = { title: "Rendiconto per operazione" };

function somma(a: number, b: number): number {
  return Math.round((a + b) * 100) / 100;
}

const COLONNE_POSIZIONI: Colonna<PosizioneConConti>[] = [
  {
    chiave: "persona",
    titolo: "Persona",
    principale: true,
    cella: ({ posizione: p }) => <NomePersona id={p.contattoId} nome={p.contattoNome} dettaglio={`${NOMI_FORMULE[p.formula]}: ${dettaglioFormula(p)}`} />,
  },
  { chiave: "stato", titolo: "Stato", telefono: "testa", larghezza: "stretta", cella: ({ posizione: p }) => <EtichettaPosizione stato={p.stato} /> },
  { chiave: "versato", titolo: "Versato", tipo: "numero", cella: ({ rendiconto: r }) => <Importo valore={r.versato} decimali={0} /> },
  { chiave: "restituito", titolo: "Rimborsato", tipo: "numero", cella: ({ rendiconto: r }) => <Importo valore={r.restituito} decimali={0} /> },
  { chiave: "guadagno", titolo: "Interessi e utile", tipo: "numero", cella: ({ rendiconto: r }) => <Importo valore={r.guadagnoRealizzato} decimali={0} /> },
  { chiave: "inCorso", titolo: "In corso", tipo: "numero", cella: ({ rendiconto: r }) => <Importo valore={r.capitaleInCorso} decimali={0} /> },
  {
    chiave: "daRicevere",
    titolo: "Da ricevere (previsto)",
    tipo: "numero",
    telefono: "nascondi",
    cella: ({ rendiconto: r }) => <Importo valore={r.daRicevere} decimali={0} />,
  },
  { chiave: "rendimento", titolo: "Rendimento", cella: (p) => <RendimentoCella posizione={p} /> },
  {
    chiave: "azioni",
    titolo: <span className="solo-lettori">Comandi</span>,
    etichetta: "Comandi",
    tipo: "azioni",
    cella: ({ posizione: p }) => (
      <Pulsante href={`/investitori/posizioni/${p.id}`} variante="secondario" dimensione="piccolo">
        Apri<span className="solo-lettori"> la posizione di {p.contattoNome}</span>
      </Pulsante>
    ),
  },
];

const COLONNE_BOZZE: Colonna<PosizioneConConti>[] = [
  {
    chiave: "persona",
    titolo: "Persona",
    principale: true,
    cella: ({ posizione: p }) => <NomePersona id={p.contattoId} nome={p.contattoNome} dettaglio={`${NOMI_FORMULE[p.formula]}: ${dettaglioFormula(p)}`} />,
  },
  { chiave: "capitale", titolo: "Capitale", tipo: "numero", cella: ({ posizione: p }) => <Importo valore={p.capitale} decimali={0} /> },
  {
    chiave: "azioni",
    titolo: <span className="solo-lettori">Comandi</span>,
    etichetta: "Comandi",
    tipo: "azioni",
    cella: ({ posizione: p }) => (
      <span className={stili.comandiRiga}>
        <Pulsante href={`/investitori/posizioni/${p.id}/firma`} dimensione="piccolo">
          Firma<span className="solo-lettori"> la posizione di {p.contattoNome}</span>
        </Pulsante>
        <Pulsante href={`/investitori/posizioni/${p.id}`} variante="filo" dimensione="piccolo">
          Apri<span className="solo-lettori"> la bozza di {p.contattoNome}</span>
        </Pulsante>
      </span>
    ),
  },
];

const COLONNE_RIPARTIZIONI: Colonna<RipartizioneSalvata>[] = [
  { chiave: "versione", titolo: "Versione", principale: true, cella: (r) => `Versione ${r.versione}` },
  {
    chiave: "stato",
    titolo: "Stato",
    telefono: "testa",
    cella: (r) => <EtichettaStato tono={r.stato === "approvata" ? "positivo" : "neutro"}>{r.stato === "approvata" ? "Approvata" : "Bozza"}</EtichettaStato>,
  },
  { chiave: "ricavi", titolo: "Ricavi", tipo: "numero", cella: (r) => <Importo valore={r.ricavi} decimali={0} /> },
  { chiave: "costi", titolo: "Costi", tipo: "numero", cella: (r) => <Importo valore={r.costi} decimali={0} /> },
  { chiave: "utile", titolo: "Utile", tipo: "numero", cella: (r) => <Importo valore={r.utile} decimali={0} /> },
  { chiave: "il", titolo: "Salvata il", larghezza: "stretta", cella: (r) => <Data valore={r.creatoIl} /> },
];

const COLONNE_SIMULAZIONE: Colonna<RigaRipartizione>[] = [
  { chiave: "nome", titolo: "Posizione", principale: true, cella: (r) => r.nome },
  { chiave: "capitale", titolo: "Capitale in corso", tipo: "numero", cella: (r) => <Importo valore={r.capitaleVersato} decimali={0} /> },
  { chiave: "rientra", titolo: "Capitale che rientra", tipo: "numero", cella: (r) => <Importo valore={r.capitaleRestituito} decimali={0} /> },
  { chiave: "interessi", titolo: "Interessi", tipo: "numero", cella: (r) => <Importo valore={r.interessi} decimali={0} /> },
  { chiave: "utile", titolo: "Quota dell'utile", tipo: "numero", cella: (r) => <Importo valore={r.quotaUtile} decimali={0} /> },
  {
    chiave: "compenso",
    titolo: "Compenso trattenuto",
    tipo: "numero",
    telefono: "nascondi",
    cella: (r) => (r.compensoPagato > 0 ? <Importo valore={r.compensoPagato} decimali={0} /> : <Assente />),
  },
  { chiave: "totale", titolo: "Riceverebbe", tipo: "numero", cella: (r) => <Importo valore={r.totale} decimali={0} /> },
];

export default async function PaginaRendicontoOperazione({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Parametri> }) {
  const utente = await richiediInterno();
  const { id } = await params;
  const parametri = await searchParams;
  const rendiconto = await rendicontoOperazione(utente, id);
  if (!rendiconto) notFound(); // non esiste, o chi chiede non la può vedere: per l'utente è uguale
  const { operazione: o, posizioni, totali, ripartizioni } = rendiconto;
  const firmate = posizioni.filter((p) => p.posizione.stato !== "bozza");
  const bozze = posizioni.filter((p) => p.posizione.stato === "bozza");
  const percorso = `/investitori/operazioni/${o.id}`;

  // La simulazione: solo con una cassa scritta (numero non negativo) e almeno una posizione firmata.
  const cassaTesto = parametro(parametri, "cassa")?.slice(0, 30);
  const cassa = cassaTesto ? leggiNumero(cassaTesto) : null;
  const cassaValida = cassa !== null && Number.isFinite(cassa) && cassa >= 0 && cassa < 1e12;
  const simulazione = cassaValida && firmate.length > 0 ? simulaRipartizione(posizioni, cassa) : null;
  const allePosizioni = simulazione ? simulazione.righe.reduce((totale, r) => somma(totale, r.totale), 0) : 0;
  const nuova = conParametri("/investitori/posizioni/nuova", {}, { operazione: o.id });

  return (
    <>
      <IntestazionePagina
        briciole={[
          { etichetta: "Soci e investitori", href: "/investitori" },
          { etichetta: "Per operazione", href: "/investitori/operazioni" },
        ]}
        sopratitolo="Rendiconto per operazione"
        titolo={o.codice}
        sottotitolo={`${o.nome} · ${NOMI_STATI_OPERAZIONE[o.stato] ?? o.stato}`}
        azioni={
          <Pulsante href={`/operazioni/${o.id}`} variante="secondario" icona="operazioni">
            Scheda dell&apos;operazione
          </Pulsante>
        }
        azionePrincipale={
          <Pulsante href={nuova} icona="piu">
            Nuova posizione
          </Pulsante>
        }
      />

      <div className={stili.pagina}>
        <MessaggioFlash parametri={parametri} />

        <Sezione titolo="Posizioni firmate" descrizione={`Le somme sono dentro ${o.codice} soltanto.`}>
          <GruppoKpi etichetta={`Somme delle posizioni in ${o.codice}`}>
            <Kpi etichetta="Versato" valore={<Importo valore={totali.versato} decimali={0} />} nota="Da soci e investitori" />
            <Kpi etichetta="Rimborsato" valore={<Importo valore={totali.restituito} decimali={0} />} nota="Capitale già tornato" />
            <Kpi
              etichetta="Interessi e utile pagati"
              valore={<Importo valore={somma(totali.interessi, totali.utile)} decimali={0} />}
              nota="Importi lordi"
            />
            <Kpi
              etichetta="Capitale in corso"
              valore={<Importo valore={totali.capitaleInCorso} decimali={0} />}
              nota={
                <>
                  Da ricevere secondo il calendario: <Importo valore={totali.daRicevere} decimali={0} />
                </>
              }
            />
          </GruppoKpi>

          <Tabella
            didascalia={`Posizioni firmate in ${o.codice}`}
            colonne={COLONNE_POSIZIONI}
            righe={firmate}
            chiave={(p) => p.posizione.id}
            larga
            totali={{
              versato: <Importo valore={totali.versato} decimali={0} />,
              restituito: <Importo valore={totali.restituito} decimali={0} />,
              guadagno: <Importo valore={somma(totali.interessi, totali.utile)} decimali={0} />,
              inCorso: <Importo valore={totali.capitaleInCorso} decimali={0} />,
              daRicevere: <Importo valore={totali.daRicevere} decimali={0} />,
            }}
            etichettaTotali={`Totale in ${o.codice}`}
            vuoto={
              <Vuoto
                titolo="Nessuna posizione firmata"
                compatto
                azione={
                  <Pulsante href={nuova} variante="secondario" icona="piu">
                    Nuova posizione
                  </Pulsante>
                }
              >
                {bozze.length > 0 ? "Le bozze sono qui sotto: si firmano con le stime all'avvio." : "Nessun socio o investitore in questa operazione."}
              </Vuoto>
            }
            nota={
              <div className={stili.legenda}>
                <p>
                  Importi dai movimenti registrati. Il rendimento è di ogni posizione: realizzato a posizione conclusa, prima quello del
                  contratto o la stima in vigore (peggiore / target).
                </p>
                <p>
                  <EtichettaStima /> Interessi e utile sono lordi: le imposte dipendono dalla situazione di ogni persona e non si calcolano qui.
                </p>
              </div>
            }
          />
        </Sezione>

        {bozze.length > 0 ? (
          <Sezione titolo="Bozze da firmare" descrizione="Chi ha una bozza non la vede ancora nella sua area.">
            <Tabella didascalia={`Bozze in ${o.codice}`} colonne={COLONNE_BOZZE} righe={bozze} chiave={(p) => p.posizione.id} />
          </Sezione>
        ) : null}

        <Sezione titolo="Ripartizioni salvate" descrizione="Il prospetto della chiusura, preparato e approvato dalla scheda dell'operazione.">
          <Tabella
            didascalia={`Ripartizioni salvate di ${o.codice}`}
            colonne={COLONNE_RIPARTIZIONI}
            righe={ripartizioni}
            chiave={(r) => r.id}
            collegamento={(r) => `/operazioni/${o.id}/ripartizione?versione=${r.versione}`}
            vuoto={<p className={stili.legenda}>Nessuna ripartizione salvata: si prepara alla chiusura, dalla scheda dell&apos;operazione.</p>}
          />
        </Sezione>

        <Riquadro titolo="Simulazione della ripartizione alla chiusura" variante="carta">
          <p className={stili.legenda}>
            Scrivi la cassa che resterebbe alla chiusura, dopo vendita, costi e imposte dell&apos;operazione: il motore dei conti la divide
            tra le posizioni firmate secondo i loro contratti (capitale, interessi dei prestiti, quote dell&apos;utile, compenso di
            gestione). È una stima per ragionare, non un conteggio definitivo né una promessa.
          </p>
          <form method="get" action={percorso} className={stili.scarica}>
            <CampoImporto etichetta="Cassa alla chiusura" nome="cassa" defaultValue={cassaTesto ?? ""} placeholder="250.000" />
            <Pulsante type="submit" variante="secondario">
              Simula
            </Pulsante>
          </form>
          {cassaTesto && !cassaValida ? (
            <Avviso tipo="errore" variante="striscia">
              Scrivi la cassa in euro, un numero non negativo: per esempio 250.000.
            </Avviso>
          ) : null}
          {cassaValida && firmate.length === 0 ? (
            <Avviso tipo="info" variante="striscia">
              Nessuna posizione firmata da ripartire.
            </Avviso>
          ) : null}
          {simulazione ? (
            <>
              <Tabella
                didascalia={`Simulazione con cassa alla chiusura di ${cassaTesto}`}
                colonne={COLONNE_SIMULAZIONE}
                righe={simulazione.righe}
                chiave={(r) => r.id}
                densa
                totali={{ totale: <Importo valore={allePosizioni} decimali={0} /> }}
                etichettaTotali="Alle posizioni"
              />
              <div className={stili.legenda}>
                <p>
                  Cassa alla chiusura: <Importo valore={simulazione.cassaFinale} decimali={0} />.
                </p>
                {simulazione.beneficiariEsterni.map((b) => (
                  <p key={b.beneficiario}>
                    Compenso di gestione a {b.beneficiario}: <Importo valore={b.importo} decimali={0} />.
                  </p>
                ))}
                {simulazione.utileNonRipartito > 0 ? (
                  <p>
                    Utile senza quote a cui andare (resta da decidere): <Importo valore={simulazione.utileNonRipartito} decimali={0} />.
                  </p>
                ) : null}
                {simulazione.perditaTotale > 0 ? (
                  <p>
                    Capitale che non rientrerebbe: <Importo valore={simulazione.perditaTotale} decimali={0} />.
                  </p>
                ) : null}
              </div>
              {simulazione.controlli.length > 0 ? (
                <Avviso tipo={simulazione.controlli.some((c) => c.livello === "errore") ? "errore" : "attenzione"} titolo="Da sapere su questa simulazione">
                  <ul>
                    {simulazione.controlli.map((c, indice) => (
                      <li key={`${c.codice}-${indice}`}>{c.messaggio}</li>
                    ))}
                  </ul>
                </Avviso>
              ) : null}
            </>
          ) : null}
        </Riquadro>
      </div>
    </>
  );
}
