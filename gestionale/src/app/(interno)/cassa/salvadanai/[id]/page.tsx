// Il libro cassa di un salvadanaio: i suoi movimenti in ordine di data con il saldo progressivo.
// Il conto comune è la banca: il saldo è quello che c'è in banca per questo salvadanaio. Quello che
// non passa dalla banca (spese di tasca, contanti) sta in una colonna a parte ed è un prestito di
// chi l'ha pagato all'operazione: conta in «chi ha messo cosa» e nel totale delle spese di tasca.
// Per un'operazione, in alto budget, speso, disponibile, budget residuo e margine (motore).
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { richiediInterno } from "@/server/contesto";
import { libroCassa, type ApportoVisibile, type VoceLibro } from "@/server/moduli/cassa";
import {
  Assente,
  Avviso,
  BarraAvanzamento,
  conParametri,
  Data,
  Dato,
  ElencoDati,
  GruppoKpi,
  Importo,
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
import { formatoEuro } from "@/lib/formato";
import { Storico } from "../../../_parti/Storico";
import { EtichettePagamento, EtichettaTipo } from "../../_parti/parti";
import { NOMI_STORICO_SALVADANAIO } from "../../tipi";
import { eUuid, eVoce, NOMI_TIPI_SALVADANAIO, NOMI_VOCI } from "../../valori";
import stili from "../../cassa.module.css";

export const metadata: Metadata = { title: "Libro cassa" };

function colonneLibro(id: string, operazione: boolean): Colonna<VoceLibro>[] {
  const colonne: (Colonna<VoceLibro> | null)[] = [
    { chiave: "data", titolo: "Data", telefono: "testa", cella: (v) => <Data valore={v.movimento.data} /> },
    {
      chiave: "movimento",
      titolo: "Movimento",
      principale: true,
      larghezza: "larga",
      cella: (v) => {
        const m = v.movimento;
        // Per uno spostamento, l'altro salvadanaio: da dove arriva o dove va.
        const altro = m.arrivo ? (m.salvadanaio_id === id ? m.arrivo : m.salvadanaio) : null;
        const dettagli = [m.voce && eVoce(m.voce) ? NOMI_VOCI[m.voce] : null, m.contatto_nome].filter(Boolean).join(" · ");
        return (
          <>
            <span className={stili.descrizione}>{m.descrizione}</span>
            <span className={stili.dettagli}>
              {dettagli}
              {altro ? (
                <>
                  {dettagli ? " · " : ""}
                  {m.salvadanaio_id === id ? "verso " : "da "}
                  {altro.nome}
                </>
              ) : null}
            </span>
          </>
        );
      },
    },
    {
      chiave: "tipo",
      titolo: "Tipo",
      telefono: "nascondi",
      cella: (v) => (
        <span className={stili.etichette}>
          <EtichettaTipo tipo={v.movimento.tipo} />
          <EtichettePagamento tipo={v.movimento.tipo} fuoriBanca={v.movimento.fuori_banca} previsto={v.movimento.previsto} />
        </span>
      ),
    },
    {
      chiave: "effetto",
      titolo: "Entra o esce",
      tipo: "numero",
      cella: (v) =>
        v.movimento.previsto ? (
          <span className="piccolo grigio">
            Previsto: <Importo valore={v.movimento.importo} />
          </span>
        ) : v.effetto === 0 ? (
          <span className="piccolo grigio">{v.diTasca === null ? "Non cambia" : "Fuori banca"}</span>
        ) : (
          <Importo valore={v.effetto} segno tono={v.effetto > 0 ? "positivo" : "negativo"} conSegno={false} />
        ),
    },
    operazione
      ? {
          chiave: "tasca",
          titolo: "Di tasca (prestito)",
          tipo: "numero",
          cella: (v) => (v.diTasca === null ? null : <Importo valore={v.diTasca} />),
        }
      : null,
    { chiave: "saldo", titolo: "Saldo", tipo: "numero", cella: (v) => <Importo valore={v.saldo} /> },
  ];
  return colonne.filter((c): c is Colonna<VoceLibro> => c !== null);
}

const COLONNE_APPORTI: Colonna<ApportoVisibile>[] = [
  { chiave: "persona", titolo: "Persona", larghezza: "larga", cella: (a) => <Link href={`/rubrica/${a.persona}`}>{a.personaNome}</Link> },
  { chiave: "versamenti", titolo: "Versati", tipo: "numero", cella: (a) => <Importo valore={a.versamenti} /> },
  { chiave: "dentro", titolo: "Spostati dal suo salvadanaio", tipo: "numero", cella: (a) => <Importo valore={a.spostamentiDentro} /> },
  { chiave: "tasca", titolo: "Spese di tasca", tipo: "numero", cella: (a) => <Importo valore={a.speseFuoriBanca} /> },
  { chiave: "restituzioni", titolo: "Restituiti", tipo: "numero", cella: (a) => <Importo valore={a.restituzioni} /> },
  { chiave: "fuori", titolo: "Tornati al suo salvadanaio", tipo: "numero", telefono: "nascondi", cella: (a) => <Importo valore={a.spostamentiFuori} /> },
  { chiave: "incassi", titolo: "Incassi tenuti", tipo: "numero", telefono: "nascondi", cella: (a) => <Importo valore={a.incassiFuoriBanca} /> },
  { chiave: "netto", titolo: "Netto", tipo: "numero", cella: (a) => <strong><Importo valore={a.netto} /></strong> },
];

export default async function PaginaLibroCassa({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Parametri> }) {
  const utente = await richiediInterno();
  const { id } = await params;
  const parametri = await searchParams;
  const libro = eUuid(id) ? await libroCassa(utente, id) : null;
  if (!libro) notFound();
  const s = libro.salvadanaio;
  const percorso = `/cassa/salvadanai/${s.id}`;
  const operazione = s.tipo === "operazione" ? s.stato : null;
  const titolo = s.tipo === "operazione" ? (s.operazione_nome ?? s.nome) : s.tipo === "persona" ? (s.contatto_nome ?? s.nome) : s.nome;

  return (
    <>
      <IntestazionePagina
        briciole={[
          { etichetta: "Cassa", href: "/cassa" },
          { etichetta: "Salvadanai", href: "/cassa/salvadanai" },
        ]}
        sopratitolo={
          s.tipo === "operazione" && s.operazione_id && s.operazione_codice ? (
            <>
              Salvadanaio dell&apos;operazione <Link href={`/operazioni/${s.operazione_id}`}>{s.operazione_codice}</Link>
            </>
          ) : s.tipo === "persona" && s.contatto_id ? (
            <>
              Salvadanaio di una persona · <Link href={`/rubrica/${s.contatto_id}`}>scheda in rubrica</Link>
            </>
          ) : (
            `Salvadanaio: ${NOMI_TIPI_SALVADANAIO[s.tipo].toLowerCase()}`
          )
        }
        titolo={titolo}
        azioni={
          <>
            <Pulsante href={conParametri("/cassa", {}, { salvadanaio: s.id })} variante="secondario">
              Cerca nei movimenti
            </Pulsante>
            <Pulsante href={`${percorso}/modifica`} variante="secondario" icona="matita">
              Modifica
            </Pulsante>
          </>
        }
        azionePrincipale={
          s.attivo ? (
            <Pulsante href={conParametri("/cassa/nuovo", {}, { salvadanaio: s.id, torna: percorso })} icona="piu">
              Nuovo movimento
            </Pulsante>
          ) : undefined
        }
      />

      <div className={stili.pagina}>
        <MessaggioFlash parametri={parametri} />
        {s.attivo ? null : (
          <Avviso tipo="info" variante="striscia">
            Chiuso: resta qui con i suoi movimenti, ma non se ne possono registrare di nuovi.
          </Avviso>
        )}

        <GruppoKpi etichetta="Il salvadanaio in numeri">
          <Kpi etichetta="Saldo" valore={<Importo valore={s.saldo} />} nota={<>A oggi, in banca</>} />
          {operazione ? (
            <>
              <Kpi
                etichetta="Disponibile"
                valore={<Importo valore={operazione.disponibile} />}
                nota={
                  <>
                    Saldo meno bloccato (<Importo valore={operazione.bloccato} />)
                  </>
                }
              />
              <Kpi
                etichetta="Budget residuo"
                valore={<Importo valore={operazione.budgetResiduo} />}
                nota={
                  operazione.budget === null ? (
                    "Budget non ancora scritto"
                  ) : (
                    <>
                      Budget <Importo valore={operazione.budget} decimali={0} />, speso <Importo valore={operazione.speso} />
                    </>
                  )
                }
              />
              <Kpi
                etichetta="Margine"
                valore={<Importo valore={operazione.margine} segno />}
                tono={operazione.margine === null ? "neutro" : operazione.serveCapitale ? "negativo" : "positivo"}
                giudizio={operazione.margine === null ? undefined : operazione.serveCapitale ? "serve capitale" : "basta"}
                nota={
                  operazione.serveCapitale ? (
                    <>
                      Mancano <Importo valore={operazione.capitaleMancante} /> per finire il budget
                    </>
                  ) : (
                    "Saldo meno budget residuo"
                  )
                }
              />
            </>
          ) : (
            <Kpi etichetta="Ultimo movimento" valore={s.ultimo ? <Data valore={s.ultimo} /> : <Assente />} />
          )}
        </GruppoKpi>

        {operazione && operazione.budget !== null && operazione.budget > 0 ? (
          <BarraAvanzamento
            etichetta="Budget speso"
            valore={operazione.speso}
            massimo={operazione.budget}
            testo={`${formatoEuro(operazione.speso)} di ${formatoEuro(operazione.budget, { decimali: 0 })}`}
            tono={operazione.speso > operazione.budget ? "negativo" : "neutro"}
            tipo="misura"
          />
        ) : null}

        {libro.avvisi.length > 0 ? (
          <Avviso tipo="attenzione" titolo="Movimenti che non contano">
            {libro.avvisi.join(" ")}
          </Avviso>
        ) : null}

        <Sezione
          titolo="Libro cassa"
          descrizione={
            operazione
              ? "Il conto comune è la banca. Le spese di tasca non passano dalla banca: sono un prestito di chi le ha pagate all'operazione e stanno nella loro colonna."
              : "Il conto comune è la banca: il saldo è la parte dei soldi in banca che appartiene a questo salvadanaio."
          }
        >
          {libro.futuri > 0 ? (
            <Avviso tipo="info" variante="striscia">
              {libro.futuri === 1 ? "1 movimento ha" : `${libro.futuri} movimenti hanno`} una data futura: sono nel libro, ma non ancora nel saldo a oggi.
            </Avviso>
          ) : null}
          <ElencoDati colonne={2} etichetta="Totali del libro cassa">
            <Dato termine="Entrate" numero>
              <Importo valore={libro.totali.entrate} />
            </Dato>
            <Dato termine="Uscite" numero>
              <Importo valore={libro.totali.uscite} />
            </Dato>
            <Dato termine="Da incassare" numero>
              <Importo valore={libro.totali.daIncassare} />
            </Dato>
            <Dato termine="Da pagare" numero>
              <Importo valore={libro.totali.daPagare} />
            </Dato>
            {operazione ? (
              <Dato termine="Spese di tasca (prestiti)" numero>
                <Importo valore={libro.totali.diTasca} />
              </Dato>
            ) : null}
          </ElencoDati>
          <Tabella
            didascalia={`Libro cassa di ${s.nomeVisibile}`}
            mostraDidascalia={false}
            colonne={colonneLibro(s.id, operazione !== null)}
            righe={libro.voci}
            chiave={(v) => v.movimento.id}
            collegamento={(v) => conParametri(`/cassa/${v.movimento.id}`, {}, { torna: percorso })}
            evidenzia={(v) => (v.futuro ? "Data futura: non è ancora nel saldo" : null)}
            larga
            vuoto={
              <Vuoto
                titolo="Nessun movimento"
                azione={
                  s.attivo ? (
                    <Pulsante href={conParametri("/cassa/nuovo", {}, { salvadanaio: s.id, torna: percorso })} icona="piu">
                      Registra il primo movimento
                    </Pulsante>
                  ) : undefined
                }
              />
            }
          />
        </Sezione>

        {s.tipo === "operazione" ? (
          <Sezione
            titolo="Chi ha messo cosa"
            descrizione="Netto = versati + spostati dal suo salvadanaio + spese di tasca − restituiti − tornati al suo salvadanaio − incassi tenuti."
          >
            <Tabella
              didascalia="Chi ha messo cosa in questa operazione"
              mostraDidascalia={false}
              colonne={COLONNE_APPORTI}
              righe={libro.apporti}
              chiave={(a) => a.persona}
              larga
              vuoto={<Vuoto titolo="Nessuno ha ancora messo soldi in questa operazione" />}
            />
          </Sezione>
        ) : null}

        <Storico utente={utente} tabella="salvadanai" rigaId={s.id} nomi={NOMI_STORICO_SALVADANAIO} />
      </div>
    </>
  );
}
