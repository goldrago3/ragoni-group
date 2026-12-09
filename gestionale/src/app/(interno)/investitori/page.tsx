// Soci e investitori: le persone con capitale nelle nostre operazioni, con le somme delle loro
// posizioni firmate in euro (versato, rimborsato, ancora in corso, interessi e utile ricevuti) e
// il prossimo pagamento. Nessuna percentuale su più posizioni: il rendimento di ognuna sta nella
// sua scheda. Ogni persona si apre nella sua vista di gruppo, operazione per operazione.
// Filtri, ordinamento e pagina sono nell'indirizzo (GET): la vista si salva e si manda.
import type { Metadata } from "next";
import { adesso, dataIso } from "@/lib/formato";
import { richiediInterno } from "@/server/contesto";
import {
  elencoPersone,
  FILTRI_STATO_PERSONE,
  ORDINAMENTI_PERSONE,
  quadroScadenze,
  type FiltroStatoPersone,
  type RigaPersona,
} from "@/server/moduli/investitori";
import {
  Assente,
  conParametri,
  Data,
  Filtri,
  GruppoKpi,
  Importo,
  IntestazionePagina,
  Kpi,
  leggiOrdinamento,
  MenuOrdina,
  Numero,
  Paginazione,
  paginaDa,
  parametro,
  parametroTra,
  Pulsante,
  Selezione,
  Tabella,
  Vuoto,
  type Colonna,
  type FiltroAttivo,
  type Parametri,
} from "@/ui";
import { MessaggioFlash } from "@/ui/server";
import { NomePersona, SchedeInvestitori } from "./parti";
import { categorieDaMostrare, NOMI_TIPI_FLUSSO, piuGiorni } from "./valori";
import stili from "./investitori.module.css";

export const metadata: Metadata = { title: "Soci e investitori" };

const PERCORSO = "/investitori";
const PER_PAGINA = 25;
const CATEGORIE = ["socio", "investitore"] as const;
const NOMI_CATEGORIE_FILTRO: Record<(typeof CATEGORIE)[number], string> = { socio: "Soci", investitore: "Investitori" };
const NOMI_FILTRI_STATO: Record<FiltroStatoPersone, string> = {
  in_corso: "Con capitale investito",
  da_firmare: "Con posizioni da firmare",
  senza_posizioni: "Senza posizioni",
};
const FILTRI = ["q", "categoria", "stato"] as const;

const COLONNE: Colonna<RigaPersona>[] = [
  {
    chiave: "nome",
    titolo: "Persona",
    principale: true,
    ordinabile: true,
    primoVerso: "asc",
    cella: (r) => <NomePersona id={r.id} nome={r.nome} dettaglio={categorieDaMostrare(r.categorie)} collegamento={false} />,
  },
  {
    chiave: "posizioni",
    titolo: "Posizioni",
    tipo: "numero",
    cella: (r) => (
      <span className={stili.rendimento}>
        <Numero valore={r.posizioni - r.bozze} />
        {r.bozze > 0 ? <span className={stili.dettagli}>{r.bozze === 1 ? "1 da firmare" : `${r.bozze} da firmare`}</span> : null}
      </span>
    ),
  },
  { chiave: "versato", titolo: "Versato", tipo: "numero", ordinabile: true, cella: (r) => <Importo valore={r.versato} decimali={0} /> },
  { chiave: "restituito", titolo: "Rimborsato", tipo: "numero", cella: (r) => <Importo valore={r.restituito} decimali={0} /> },
  { chiave: "in_corso", titolo: "In corso", tipo: "numero", ordinabile: true, cella: (r) => <Importo valore={r.inCorso} decimali={0} /> },
  {
    chiave: "ricevuto",
    titolo: "Rendimento ricevuto",
    etichetta: "Rendimento ricevuto (interessi e utile)",
    tipo: "numero",
    ordinabile: true,
    cella: (r) => <Importo valore={r.interessiUtili} decimali={0} />,
  },
  {
    chiave: "prossimo",
    titolo: "Prossimo pagamento",
    ordinabile: true,
    primoVerso: "asc",
    cella: (r) =>
      r.prossimo ? (
        <span className={stili.flusso}>
          <Data valore={r.prossimo.data} />
          <span className={stili.dettagli}>
            {NOMI_TIPI_FLUSSO[r.prossimo.tipo]} · <Importo valore={r.prossimo.importo} decimali={0} />
          </span>
        </span>
      ) : (
        <Assente />
      ),
  },
];

export default async function PaginaInvestitori({ searchParams }: { searchParams: Promise<Parametri> }) {
  const utente = await richiediInterno();
  const parametri = await searchParams;
  const oggi = dataIso(adesso());

  // Filtri dall'indirizzo: solo valori permessi, il resto si ignora.
  const ricerca = parametro(parametri, "q")?.slice(0, 200);
  const categoria = parametroTra(parametri, "categoria", CATEGORIE);
  const stato = parametroTra(parametri, "stato", FILTRI_STATO_PERSONE);
  const ordinamento = leggiOrdinamento(parametri, { percorso: PERCORSO, consentite: ORDINAMENTI_PERSONE, predefinito: { chiave: "nome", verso: "asc" } });
  const ordina = ORDINAMENTI_PERSONE.find((o) => o === ordinamento.chiave) ?? "nome";
  const pagina = paginaDa(parametri);

  const [elenco, quadro] = await Promise.all([
    elencoPersone(utente, { ricerca, categoria, stato, ordina, verso: ordinamento.verso, pagina, perPagina: PER_PAGINA }),
    quadroScadenze(utente, oggi),
  ]);

  const togli = (nome: string) => conParametri(PERCORSO, parametri, { [nome]: null, pagina: null, esito: null });
  const attivi: FiltroAttivo[] = [
    ...(ricerca ? [{ etichetta: `Nome: ${ricerca}`, rimuovi: togli("q") }] : []),
    ...(categoria ? [{ etichetta: NOMI_CATEGORIE_FILTRO[categoria], rimuovi: togli("categoria") }] : []),
    ...(stato ? [{ etichetta: NOMI_FILTRI_STATO[stato], rimuovi: togli("stato") }] : []),
  ];
  const senzaFiltri = conParametri(PERCORSO, parametri, { ...Object.fromEntries(FILTRI.map((f) => [f, null])), pagina: null, esito: null });
  const fra30 = piuGiorni(oggi, 30);
  const cosa = elenco.totale === 1 ? "persona" : "persone";

  return (
    <>
      <IntestazionePagina
        titolo="Soci e investitori"
        sottotitolo="Chi ha messo capitale nelle nostre operazioni: le sue posizioni una per una, con quello che ha versato e ricevuto."
        azionePrincipale={
          <Pulsante href="/investitori/posizioni/nuova" icona="piu">
            Nuova posizione
          </Pulsante>
        }
      >
        <SchedeInvestitori attiva={PERCORSO} conteggi={{ persone: elenco.totale, scaduti: quadro.scaduti.numero || undefined }} />
      </IntestazionePagina>

      <div className={stili.pagina}>
        <MessaggioFlash parametri={parametri} />

        <GruppoKpi etichetta="Da firmare, da pagare, da ricevere">
          <Kpi
            etichetta="Persone con capitale investito"
            valore={<Numero valore={quadro.personeConCapitale} />}
            nota="Posizioni firmate non ancora rimborsate"
            href={conParametri(PERCORSO, {}, { stato: "in_corso" })}
          />
          <Kpi
            etichetta="Posizioni da firmare"
            valore={<Numero valore={quadro.daFirmare} />}
            tono={quadro.daFirmare > 0 ? "attenzione" : "neutro"}
            giudizio={quadro.daFirmare > 0 ? "la persona non le vede ancora" : undefined}
            nota="Bozze: si firmano con le stime all'avvio"
            href={conParametri(PERCORSO, {}, { stato: "da_firmare" })}
          />
          <Kpi
            etichetta="Pagamenti scaduti"
            valore={<Numero valore={quadro.scaduti.numero} />}
            tono={quadro.scaduti.numero > 0 ? "negativo" : "neutro"}
            giudizio={quadro.scaduti.numero > 0 ? "da pagare o da segnare" : undefined}
            nota={
              quadro.scaduti.numero > 0 ? (
                <>
                  Per <Importo valore={quadro.scaduti.importo} decimali={0} />: rimborsi, interessi e utile
                </>
              ) : (
                "Rimborsi, interessi e utile con la data passata"
              )
            }
            href={conParametri("/investitori/calendario", {}, { stato: "da_fare", al: piuGiorni(oggi, -1) })}
          />
          <Kpi
            etichetta="Da pagare nei prossimi 30 giorni"
            valore={<Importo valore={quadro.prossimi30.importo} decimali={0} />}
            nota={
              <>
                {quadro.prossimi30.numero === 1 ? "1 pagamento" : `${quadro.prossimi30.numero} pagamenti`}; versamenti attesi{" "}
                <Importo valore={quadro.versamenti30.importo} decimali={0} />
              </>
            }
            href={conParametri("/investitori/calendario", {}, { stato: "da_fare", dal: oggi, al: fra30 })}
          />
        </GruppoKpi>

        <section aria-labelledby="titolo-persone" className={stili.elenco}>
          <h2 id="titolo-persone" className="solo-lettori">
            Elenco di soci e investitori
          </h2>
          <Filtri
            azione={PERCORSO}
            etichetta="Filtra soci e investitori"
            ricerca={{ etichetta: "Cerca per nome", valore: ricerca, segnaposto: "Nome o parte del nome" }}
            attivi={attivi}
            azzera={senzaFiltri}
            conservati={{ ordina: parametro(parametri, "ordina"), verso: parametro(parametri, "verso") }}
            risultati={`${elenco.totale} ${cosa}`}
          >
            <Selezione
              etichetta="Categoria"
              nome="categoria"
              vuota="Soci e investitori"
              defaultValue={categoria ?? ""}
              opzioni={CATEGORIE.map((c) => ({ valore: c, etichetta: NOMI_CATEGORIE_FILTRO[c] }))}
            />
            <Selezione
              etichetta="Posizioni"
              nome="stato"
              vuota="Tutte le persone"
              defaultValue={stato ?? ""}
              opzioni={FILTRI_STATO_PERSONE.map((s) => ({ valore: s, etichetta: NOMI_FILTRI_STATO[s] }))}
            />
          </Filtri>

          <MenuOrdina
            ordinamento={ordinamento}
            opzioni={[
              { chiave: "nome", verso: "asc", etichetta: "Nome, dalla A" },
              { chiave: "in_corso", verso: "desc", etichetta: "Più capitale in corso" },
              { chiave: "versato", verso: "desc", etichetta: "Più capitale versato" },
              { chiave: "ricevuto", verso: "desc", etichetta: "Più interessi e utile ricevuti" },
              { chiave: "prossimo", verso: "asc", etichetta: "Prossimo pagamento prima" },
            ]}
          />

          <Tabella
            didascalia={`Soci e investitori: ${elenco.totale} ${cosa}, pagina ${pagina}`}
            colonne={COLONNE}
            righe={elenco.righe}
            chiave={(r) => r.id}
            ordinamento={ordinamento}
            collegamento={(r) => `/investitori/${r.id}`}
            evidenzia={(r) => (r.bozze > 0 ? "Ha posizioni da firmare" : null)}
            vuoto={
              attivi.length > 0 ? (
                <Vuoto
                  titolo="Nessuna persona con questi filtri"
                  azione={
                    <Pulsante href={senzaFiltri} variante="secondario">
                      Azzera filtri
                    </Pulsante>
                  }
                >
                  Prova a togliere un filtro o a cercare solo una parte del nome.
                </Vuoto>
              ) : (
                <Vuoto
                  titolo="Ancora nessun socio o investitore"
                  azione={
                    <Pulsante href="/investitori/posizioni/nuova" icona="piu">
                      Apri la prima posizione
                    </Pulsante>
                  }
                >
                  Una persona compare qui quando in rubrica ha la categoria «socio» o «investitore», oppure quando le si apre una posizione in
                  un&apos;operazione.
                </Vuoto>
              )
            }
            nota={
              <div className={stili.legenda}>
                <p>
                  Importi dai movimenti registrati, sulle posizioni firmate. «In corso» è il capitale versato e non ancora rimborsato;
                  «Rendimento ricevuto» sono interessi e utile già pagati. Il rendimento in percentuale sta nella scheda di ogni posizione:
                  qui non si somma tra operazioni diverse.
                </p>
                <p>Su fondo grigio le persone con posizioni ancora da firmare.</p>
              </div>
            }
          />

          <Paginazione pagina={pagina} totale={elenco.totale} perPagina={PER_PAGINA} percorso={PERCORSO} parametri={parametri} cosa={["persona", "persone"]} />
        </section>
      </div>
    </>
  );
}
