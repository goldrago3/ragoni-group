// «Cassa e soci»: il libro cassa del salvadanaio dell'operazione (budget, saldo, impegni,
// disponibile, budget residuo e margine, dal motore dei conti) e il capitale dei soci: chi ha
// messo che cosa, con quale formula (posizioni del modulo investitori). La regola: il conto
// comune coincide con la banca; quello che non passa dal conto è un prestito della persona.
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { adesso, dataIso } from "@/lib/formato";
import { richiediInterno } from "@/server/contesto";
import { rendicontoOperazione } from "@/server/moduli/investitori";
import { cassaOperazione, testataOperazione, type ApportoConNome, type RigaMovimento } from "@/server/moduli/operazioni";
import { Avviso, Data, EtichettaStato, GruppoKpi, Importo, Kpi, Pila, Pulsante, Riquadro, Sezione, Tabella, Vuoto, type Colonna, type Parametri } from "@/ui";
import { MessaggioFlash } from "@/ui/server";
import type { PosizioneConConti } from "../../../investitori/valori";
import { dettaglioFormula, NOMI_FORMULE, NOMI_STATI_POSIZIONE, risultatoPrevisto } from "../../../investitori/valori";
import { Testata } from "../../_parti/Testata";
import { NOMI_TIPI as NOMI_TIPI_MOVIMENTO, NOMI_VOCI as NOMI_VOCI_MOVIMENTO } from "../../../cassa/valori";
import { confrontoCapitali, eUuid, nomeDa } from "../../valori";
import stili from "../../operazioni.module.css";

export const metadata: Metadata = { title: "Cassa e soci" };

/** Quanti movimenti si vedono qui: il resto nel libro cassa completo. */
const ULTIMI = 30;

function dettaglioMovimento(m: RigaMovimento): string {
  // Le etichette sono quelle della Cassa: lo stesso movimento ha lo stesso nome in /cassa e qui.
  const parti = [nomeDa(NOMI_TIPI_MOVIMENTO, m.tipo) ?? m.tipo, m.voce ? (nomeDa(NOMI_VOCI_MOVIMENTO, m.voce) ?? m.voce) : null];
  if (m.altroSalvadanaio) parti.push(m.verso === "entrata" ? `da ${m.altroSalvadanaio}` : `verso ${m.altroSalvadanaio}`);
  return parti.filter((p): p is string => Boolean(p)).join(" · ");
}

const COLONNE_MOVIMENTI: readonly Colonna<RigaMovimento>[] = [
  { chiave: "data", titolo: "Data", cella: (m) => <Data valore={m.data} />, telefono: "testa" },
  {
    chiave: "movimento",
    titolo: "Movimento",
    principale: true,
    cella: (m) => (
      <span className={stili.nomeCella}>
        {m.descrizione}
        <span className="grigio piccolo">{dettaglioMovimento(m)}</span>
      </span>
    ),
  },
  { chiave: "persona", titolo: "Chi", cella: (m) => m.persona ?? "—" },
  {
    chiave: "segnali",
    titolo: "Come",
    cella: (m) =>
      m.fuoriBanca ? (
        <EtichettaStato tono="attenzione">Di tasca, fuori dal conto</EtichettaStato>
      ) : m.previsto ? (
        <EtichettaStato tono="neutro">Previsto</EtichettaStato>
      ) : (
        "Conto"
      ),
  },
  { chiave: "importo", titolo: "Importo", tipo: "numero", cella: (m) => <Importo valore={m.verso === "entrata" ? m.importo : -m.importo} segno /> },
];

const COLONNE_APPORTI: readonly Colonna<ApportoConNome>[] = [
  { chiave: "nome", titolo: "Persona", principale: true, cella: (a) => a.nome },
  { chiave: "versamenti", titolo: "Versato", tipo: "numero", cella: (a) => <Importo valore={a.versamenti + a.spostamentiDentro} /> },
  { chiave: "tasca", titolo: "Pagato di tasca", tipo: "numero", cella: (a) => <Importo valore={a.speseFuoriBanca} /> },
  { chiave: "restituito", titolo: "Restituito", tipo: "numero", cella: (a) => <Importo valore={-(a.restituzioni + a.spostamentiFuori + a.incassiFuoriBanca)} /> },
  { chiave: "netto", titolo: "Netto nell'operazione", tipo: "numero", cella: (a) => <Importo valore={a.netto} /> },
];

function colonnePosizioni(): readonly Colonna<PosizioneConConti>[] {
  return [
    {
      chiave: "persona",
      titolo: "Persona",
      principale: true,
      cella: ({ posizione: p }) => (
        <span className={stili.nomeCella}>
          <Link href={`/investitori/${p.contattoId}`}>{p.contattoNome}</Link>
          <span className="grigio piccolo">
            {NOMI_FORMULE[p.formula]} · {dettaglioFormula(p)}
          </span>
        </span>
      ),
    },
    {
      chiave: "stato",
      titolo: "Stato",
      telefono: "testa",
      cella: ({ posizione: p }) => <EtichettaStato tono={p.stato === "bozza" ? "attenzione" : "neutro"}>{NOMI_STATI_POSIZIONE[p.stato]}</EtichettaStato>,
    },
    { chiave: "capitale", titolo: "Capitale (contratto)", tipo: "numero", cella: ({ posizione: p }) => <Importo valore={p.capitale} decimali={0} /> },
    { chiave: "versato", titolo: "Versato", tipo: "numero", cella: ({ rendiconto: r }) => <Importo valore={r.versato} /> },
    { chiave: "ricevuto", titolo: "Ricevuto", tipo: "numero", cella: ({ rendiconto: r }) => <Importo valore={r.ricevuto} /> },
    {
      chiave: "previsto",
      titolo: "Rendimento previsto",
      tipo: "numero",
      cella: ({ stimeInVigore }) => {
        const previsto = risultatoPrevisto(stimeInVigore);
        return previsto ? (
          <>
            <Importo valore={previsto.target} decimali={0} />
            <span className="grigio piccolo"> stima, peggiore <Importo valore={previsto.peggiore} decimali={0} /></span>
          </>
        ) : (
          "—"
        );
      },
    },
  ];
}

export default async function PaginaCassaOperazione({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Parametri> }) {
  const utente = await richiediInterno();
  const { id } = await params;
  const parametri = await searchParams;
  if (!eUuid(id)) notFound();
  const scheda = await testataOperazione(utente, id);
  if (!scheda) notFound();
  const [cassa, rendiconto] = await Promise.all([cassaOperazione(utente, id), rendicontoOperazione(utente, id)]);
  if (!cassa) notFound();
  const oggi = dataIso(adesso());

  const s = cassa.salvadanaio;
  const st = cassa.stato;
  const posizioni = rendiconto?.posizioni ?? [];
  const firmate = posizioni.filter((p) => p.posizione.stato !== "bozza");
  const differenze = confrontoCapitali(
    firmate.map((p) => ({ contattoId: p.posizione.contattoId, nome: p.posizione.contattoNome, capitale: Math.max(0, p.rendiconto.versato - p.rendiconto.restituito) })),
    cassa.apporti,
  );
  const ultimi = cassa.movimenti.slice(0, ULTIMI);
  const comandiSoci = (
    <div className={stili.comandi}>
      <Pulsante href={`/investitori/operazioni/${id}`} variante="secondario" icona="utente">
        Soci e investitori
      </Pulsante>
      <Pulsante href={`/investitori/posizioni/nuova?operazione=${id}`} variante="filo" icona="piu">
        Nuova posizione
      </Pulsante>
    </div>
  );

  return (
    <>
      <Testata
        scheda={scheda}
        sezione="cassa"
        oggi={oggi}
        azionePrincipale={
          s ? (
            <Pulsante href={`/cassa/nuovo?salvadanaio=${s.id}`} icona="piu">
              Registra movimento
            </Pulsante>
          ) : null
        }
      />
      <Pila spazio="sezioni">
        <MessaggioFlash parametri={parametri} />

        <Riquadro titolo="Come si tiene la cassa dell'operazione" variante="filo">
          <div className={stili.regola}>
            <p>
              Il salvadanaio dell&apos;operazione è il suo conto in banca: ogni entrata e ogni uscita del conto è un movimento qui, e il saldo deve
              coincidere con quello della banca.
            </p>
            <p>
              Quello che non passa dal conto (contanti, una spesa pagata con la carta personale) è un prestito della persona all&apos;operazione: si
              registra come spesa «fuori banca», con chi l&apos;ha pagata, e alla chiusura le rientra per prima, senza interessi.
            </p>
          </div>
        </Riquadro>

        {!s || !st ? (
          <Vuoto
            titolo="L'operazione non ha ancora un salvadanaio"
            azione={
              <Pulsante href={`/cassa/salvadanai/nuovo?tipo=operazione&operazione=${id}`} icona="piu">
                Crea il salvadanaio
              </Pulsante>
            }
          >
            Il salvadanaio di {scheda.codice} nasce già collegato all&apos;operazione: da lì si registrano versamenti, spese e incassi.
          </Vuoto>
        ) : (
          <>
            <GruppoKpi etichetta={`Cassa di ${scheda.codice}`} colonne={3}>
              <Kpi etichetta="Budget" valore={<Importo valore={st.budget} decimali={0} />} nota={st.budget === null ? "da scrivere nel salvadanaio" : "spese previste"} />
              <Kpi etichetta="Saldo del conto" valore={<Importo valore={st.saldo} decimali={0} />} nota="come in banca" />
              <Kpi
                etichetta="Disponibile"
                valore={<Importo valore={st.disponibile} decimali={0} />}
                nota={<>impegni da pagare <Importo valore={st.bloccato} decimali={0} /></>}
              />
              <Kpi etichetta="Speso" valore={<Importo valore={st.speso} decimali={0} />} nota="anche di tasca" />
              <Kpi
                etichetta="Budget residuo"
                valore={<Importo valore={st.budgetResiduo} decimali={0} />}
                tono={st.budgetResiduo !== null && st.budgetResiduo < 0 ? "negativo" : undefined}
                giudizio={st.budgetResiduo !== null && st.budgetResiduo < 0 ? "budget superato" : undefined}
              />
              <Kpi
                etichetta="Margine"
                valore={<Importo valore={st.margine} decimali={0} />}
                tono={st.margine === null ? undefined : st.margine < 0 ? "negativo" : "positivo"}
                giudizio={st.serveCapitale ? "serve capitale" : undefined}
                nota="saldo meno budget residuo"
              />
            </GruppoKpi>

            {st.serveCapitale ? (
              <Avviso
                tipo="attenzione"
                titolo="Serve altro capitale"
                azioni={
                  <Pulsante href={`/investitori/posizioni/nuova?operazione=${id}`} variante="secondario">
                    Nuova posizione
                  </Pulsante>
                }
              >
                Per finire il budget mancano <Importo valore={st.capitaleMancante} decimali={0} />: va versato nel conto dell&apos;operazione.
              </Avviso>
            ) : null}
            {st.controlli.length > 0 || st.scartati.length > 0 ? (
              <Avviso tipo={st.scartati.length > 0 ? "errore" : "attenzione"} titolo="Da controllare nel libro cassa">
                <ul>
                  {st.controlli.map((c, i) => (
                    <li key={`${c.codice}-${i}`}>{c.messaggio}</li>
                  ))}
                  {st.scartati.length > 0 ? (
                    <li>{st.scartati.length === 1 ? "Un movimento ha errori e non è contato." : `${st.scartati.length} movimenti hanno errori e non sono contati.`}</li>
                  ) : null}
                </ul>
              </Avviso>
            ) : null}

            <Sezione
              titolo="Movimenti"
              descrizione={cassa.movimenti.length > ULTIMI ? `Gli ultimi ${ULTIMI} di ${cassa.movimenti.length}.` : undefined}
              azioni={
                <Pulsante href={`/cassa?salvadanaio=${s.id}`} variante="filo" icona="cassa">
                  Libro cassa completo
                </Pulsante>
              }
            >
              <Tabella
                didascalia={`Movimenti di ${s.nome}`}
                colonne={COLONNE_MOVIMENTI}
                righe={ultimi}
                chiave={(m) => m.id}
                densa
                vuoto={
                  <Vuoto
                    titolo="Nessun movimento"
                    compatto
                    azione={
                      <Pulsante href={`/cassa/nuovo?salvadanaio=${s.id}`} variante="secondario" icona="piu">
                        Registra movimento
                      </Pulsante>
                    }
                  >
                    Il primo di solito è il versamento dei soci.
                  </Vuoto>
                }
              />
            </Sezione>

            {cassa.prestitiDiTasca.length > 0 ? (
              <Avviso tipo="info" titolo="Spese pagate di tasca: sono prestiti all'operazione">
                <ul>
                  {cassa.prestitiDiTasca.map((p) => (
                    <li key={p.contattoId}>
                      {p.nome}: <Importo valore={p.importo} />, rientra per primo alla chiusura, senza interessi.
                    </li>
                  ))}
                </ul>
              </Avviso>
            ) : null}

            <Sezione titolo="Chi ha messo che cosa" descrizione="Dal libro cassa: versamenti, spese di tasca e restituzioni, persona per persona.">
              <Tabella
                didascalia="Apporti per persona"
                colonne={COLONNE_APPORTI}
                righe={cassa.apporti}
                chiave={(a) => `${a.persona}-${a.salvadanaio}`}
                densa
                vuoto={<Vuoto titolo="Nessun apporto registrato" compatto />}
              />
            </Sezione>
          </>
        )}

        <Sezione
          titolo="Capitale e soci"
          id="soci"
          descrizione="Le posizioni firmate: chi ha messo che cosa e con quale formula. Le stime dei rendimenti non sono garantite."
          azioni={posizioni.length > 0 ? comandiSoci : undefined}
        >
          {posizioni.length === 0 ? (
            <Vuoto
              titolo="Nessuna posizione"
              azione={
                <Pulsante href={`/investitori/posizioni/nuova?operazione=${id}`} icona="piu">
                  Nuova posizione
                </Pulsante>
              }
            >
              Una posizione dice chi mette il capitale e con quale formula: prestito, quota dell&apos;utile o operazione per suo conto.
            </Vuoto>
          ) : (
            <Pila>
              <Tabella
                didascalia={`Posizioni di ${scheda.codice}`}
                colonne={colonnePosizioni()}
                righe={posizioni}
                chiave={(p) => p.posizione.id}
                totali={
                  rendiconto
                    ? {
                        versato: <Importo valore={rendiconto.totali.versato} />,
                        ricevuto: <Importo valore={rendiconto.totali.ricevuto} />,
                      }
                    : undefined
                }
                etichettaTotali="Posizioni firmate"
              />
              {differenze.length > 0 ? (
                <Avviso tipo="attenzione" titolo="Posizioni e libro cassa non coincidono">
                  <ul>
                    {differenze.map((d) => (
                      <li key={d.contattoId}>
                        {d.nome}: nelle posizioni <Importo valore={d.posizioni} />, nel libro cassa <Importo valore={d.libroCassa} />.
                      </li>
                    ))}
                  </ul>
                </Avviso>
              ) : null}
            </Pila>
          )}
          {cassa.senzaPosizione.length > 0 ? (
            <Avviso tipo="info" titolo="Capitale senza posizione">
              <ul>
                {cassa.senzaPosizione.map((p) => (
                  <li key={p.contattoId}>
                    {p.nome} ha versato <Importo valore={p.importo} /> nel conto ma non ha una posizione firmata: senza posizione non entra nel prospetto di
                    ripartizione. Firmala prima di chiudere.
                  </li>
                ))}
              </ul>
            </Avviso>
          ) : null}
        </Sezione>
      </Pila>
    </>
  );
}
