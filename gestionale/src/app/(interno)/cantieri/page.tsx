// I cantieri. Per amministratore e soci: l'elenco di tutti, con i numeri che contano (in corso,
// in ritardo, SAL da approvare, pagamenti dei prossimi 30 giorni), filtri, ordine e pagine
// nell'indirizzo. Per i collaboratori è la pagina di casa: i loro cantieri come schede grandi,
// con i comandi del telefono (scrivi nel diario, SAL da presentare o da approvare).
import type { Metadata } from "next";
import Link from "next/link";
import type { Utente } from "@/server/contesto";
import { richiediUtente } from "@/server/contesto";
import { elencoCantieri, ORDINAMENTI_CANTIERI, quadroCantieri, type CantiereElenco } from "@/server/moduli/cantieri";
import { eInterno } from "@/server/ruoli";
import {
  Assente,
  conParametri,
  Data,
  DataRelativa,
  EtichettaStato,
  Filtri,
  GruppoKpi,
  Importo,
  IntestazionePagina,
  Kpi,
  leggiOrdinamento,
  MenuOrdina,
  Numero,
  Paginazione,
  PARAMETRO_ESITO,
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
import { indirizzoCantiere, NOMI_RUOLI_CANTIERE, NOMI_STATI_CANTIERE, STATI_CANTIERE } from "./_lib/nomi";
import { oggi, RUOLI_CANTIERI } from "./_parti/accesso";
import { Consulente, NomeCantiere } from "./_parti/parti";
import stili from "./cantieri.module.css";

export const metadata: Metadata = { title: "Cantieri" };

const PERCORSO = "/cantieri";
const PER_PAGINA = 25;
const COMMITTENTI = ["cliente", "operazione"] as const;
const NOMI_COMMITTENTI = { cliente: "Clienti (Ragoni Renovation)", operazione: "Nostre operazioni (Ragoni Group)" } as const;

function inRitardo(c: CantiereElenco, giorno: string): boolean {
  return c.stato !== "chiuso" && c.fine_effettiva === null && c.fine_prevista !== null && c.fine_prevista < giorno;
}

function colonne(giorno: string): Colonna<CantiereElenco>[] {
  return [
    {
      chiave: "codice",
      titolo: "Cantiere",
      principale: true,
      ordinabile: true,
      cella: (c) => <NomeCantiere id={c.id} codice={c.codice} nome={c.nome} collegamento={false} />,
    },
    {
      chiave: "stato",
      titolo: "Stato",
      telefono: "testa",
      cella: (c) => <EtichettaStato tono={NOMI_STATI_CANTIERE[c.stato].tono}>{NOMI_STATI_CANTIERE[c.stato].etichetta}</EtichettaStato>,
    },
    {
      chiave: "committente",
      titolo: "Per chi",
      cella: (c) => (c.operazione_codice ? `Operazione ${c.operazione_codice}` : (c.cliente_nome ?? <Assente />)),
    },
    { chiave: "inizio", titolo: "Inizio", larghezza: "stretta", ordinabile: true, cella: (c) => <Data valore={c.inizio} /> },
    {
      chiave: "fine",
      titolo: "Fine prevista",
      larghezza: "stretta",
      ordinabile: true,
      cella: (c) =>
        c.fine_effettiva ? (
          <Data valore={c.fine_effettiva} />
        ) : inRitardo(c, giorno) ? (
          <DataRelativa valore={c.fine_prevista} tipo="scadenza" oggi={giorno} />
        ) : (
          <Data valore={c.fine_prevista} />
        ),
    },
    { chiave: "budget", titolo: "Budget lavori", tipo: "numero", ordinabile: true, cella: (c) => <Importo valore={c.budget_lavori} decimali={0} /> },
    {
      chiave: "sal",
      titolo: "SAL da approvare",
      tipo: "numero",
      cella: (c) => <Numero valore={c.sal_da_approvare} tono={c.sal_da_approvare > 0 ? "attenzione" : "neutro"} conSegno={c.sal_da_approvare > 0} />,
    },
    { chiave: "diario", titolo: "Ultimo diario", larghezza: "stretta", telefono: "nascondi", cella: (c) => <Data valore={c.ultimo_diario} formato="breve" /> },
    {
      chiave: "aggiornato",
      titolo: "Aggiornato",
      larghezza: "stretta",
      ordinabile: true,
      primoVerso: "desc",
      telefono: "nascondi",
      cella: (c) => <DataRelativa valore={c.aggiornato_il} oggi={giorno} mostraData={false} />,
    },
  ];
}

export default async function PaginaCantieri({ searchParams }: { searchParams: Promise<Parametri> }) {
  const utente = await richiediUtente({ ruoli: RUOLI_CANTIERI });
  const parametri = await searchParams;
  if (!eInterno(utente.ruolo)) return <IMieiCantieri utente={utente} parametri={parametri} />;

  const giorno = oggi();
  const testo = parametro(parametri, "q")?.slice(0, 200);
  const stato = parametroTra(parametri, "stato", STATI_CANTIERE);
  const committente = parametroTra(parametri, "committente", COMMITTENTI);
  const ordinamento = leggiOrdinamento(parametri, { percorso: PERCORSO, consentite: ORDINAMENTI_CANTIERI, predefinito: { chiave: "aggiornato", verso: "desc" } });
  const ordina = ORDINAMENTI_CANTIERI.find((o) => o === ordinamento.chiave) ?? "aggiornato";
  const pagina = paginaDa(parametri);

  const [{ righe, totale }, quadro] = await Promise.all([
    elencoCantieri(utente, { testo, stato, committente, ordina, verso: ordinamento.verso, pagina, perPagina: PER_PAGINA }),
    quadroCantieri(utente),
  ]);

  const togli = (nome: string) => conParametri(PERCORSO, parametri, { [nome]: null, pagina: null, [PARAMETRO_ESITO]: null });
  const attivi: FiltroAttivo[] = [
    ...(testo ? [{ etichetta: `Testo: ${testo}`, rimuovi: togli("q") }] : []),
    ...(stato ? [{ etichetta: `Stato: ${NOMI_STATI_CANTIERE[stato].etichetta}`, rimuovi: togli("stato") }] : []),
    ...(committente ? [{ etichetta: NOMI_COMMITTENTI[committente], rimuovi: togli("committente") }] : []),
  ];
  const filtrato = attivi.length > 0;
  const azzera = conParametri(PERCORSO, parametri, { q: null, stato: null, committente: null, pagina: null, [PARAMETRO_ESITO]: null });

  return (
    <>
      <IntestazionePagina
        briciole={[{ etichetta: "Cantieri" }]}
        titolo="Cantieri"
        sottotitolo="Computo, preventivi a confronto, SAL, varianti, pagamenti, diario e cronoprogramma di ogni cantiere."
        azioni={
          <Pulsante href="/cantieri/prezziario" variante="secondario">
            Prezziario
          </Pulsante>
        }
        azionePrincipale={
          <Pulsante href="/cantieri/nuovo" icona="piu">
            Nuovo cantiere
          </Pulsante>
        }
      />
      <div className={stili.pagina}>
        <MessaggioFlash parametri={parametri} />

        <GruppoKpi etichetta="I cantieri oggi">
          <Kpi etichetta="In corso" valore={<Numero valore={quadro.in_corso} />} href={conParametri(PERCORSO, {}, { stato: "in_corso" })} />
          <Kpi
            etichetta="In ritardo"
            valore={<Numero valore={quadro.in_ritardo} />}
            tono={quadro.in_ritardo > 0 ? "negativo" : "neutro"}
            giudizio={quadro.in_ritardo > 0 ? "oltre la fine prevista" : "nessuno"}
            nota="Fine prevista passata, lavori non finiti"
          />
          <Kpi
            etichetta="SAL da approvare"
            valore={<Numero valore={quadro.sal_da_approvare} />}
            tono={quadro.sal_da_approvare > 0 ? "attenzione" : "neutro"}
            nota="Presentati dalle imprese, aspettano il direttore dei lavori"
          />
          <Kpi
            etichetta="Pagamenti nei prossimi 30 giorni"
            valore={<Importo valore={quadro.pagamenti_30} decimali={0} />}
            tono={quadro.pagamenti_scaduti_numero > 0 ? "attenzione" : "neutro"}
            nota={
              quadro.pagamenti_scaduti_numero > 0 ? (
                <>
                  {quadro.pagamenti_30_numero} previsti. In più {quadro.pagamenti_scaduti_numero === 1 ? "1 scaduto" : `${quadro.pagamenti_scaduti_numero} scaduti`}{" "}
                  per <Importo valore={quadro.pagamenti_scaduti} decimali={0} />:{" "}
                  {quadro.pagamenti_scaduti_numero === 1 ? "segnalo pagato o sposta la data" : "segnali pagati o sposta le date"}
                </>
              ) : (
                `${quadro.pagamenti_30_numero} previsti, dal committente alle imprese e ai tecnici`
              )
            }
          />
        </GruppoKpi>

        <Filtri
          azione={PERCORSO}
          etichetta="Filtra i cantieri"
          ricerca={{ nome: "q", etichetta: "Cerca un cantiere", valore: testo, segnaposto: "Codice, indirizzo o cliente" }}
          attivi={attivi}
          azzera={filtrato ? azzera : undefined}
          conservati={{ ordina: parametro(parametri, "ordina"), verso: parametro(parametri, "verso") }}
          risultati={`${totale} ${totale === 1 ? "cantiere" : "cantieri"}`}
        >
          <Selezione
            etichetta="Stato"
            nome="stato"
            vuota="Tutti gli stati"
            opzioni={STATI_CANTIERE.map((s) => ({ valore: s, etichetta: NOMI_STATI_CANTIERE[s].etichetta }))}
            defaultValue={stato ?? ""}
          />
          <Selezione
            etichetta="Per chi"
            nome="committente"
            vuota="Clienti e operazioni"
            opzioni={COMMITTENTI.map((c) => ({ valore: c, etichetta: NOMI_COMMITTENTI[c] }))}
            defaultValue={committente ?? ""}
          />
        </Filtri>

        {totale === 0 && !filtrato ? (
          <Vuoto
            titolo="Nessun cantiere"
            azione={
              <Pulsante href="/cantieri/nuovo" icona="piu">
                Nuovo cantiere
              </Pulsante>
            }
          >
            Un cantiere nasce dall&apos;immobile di un cliente o da una nostra operazione: computo, preventivi, SAL e diario stanno tutti lì.
          </Vuoto>
        ) : (
          <>
            <MenuOrdina
              ordinamento={ordinamento}
              opzioni={[
                { chiave: "aggiornato", verso: "desc", etichetta: "Aggiornati da poco" },
                { chiave: "fine", verso: "asc", etichetta: "Fine prevista più vicina" },
                { chiave: "inizio", verso: "desc", etichetta: "Iniziati da poco" },
                { chiave: "budget", verso: "desc", etichetta: "Budget più alto" },
                { chiave: "codice", verso: "asc", etichetta: "Codice" },
              ]}
            />
            <Tabella
              didascalia="Elenco dei cantieri"
              colonne={colonne(giorno)}
              righe={righe}
              chiave={(c) => c.id}
              ordinamento={ordinamento}
              collegamento={(c) => indirizzoCantiere(c.id)}
              larga
              evidenzia={(c) => (c.sal_da_approvare > 0 ? "SAL da approvare" : inRitardo(c, giorno) ? "In ritardo sulla fine prevista" : null)}
              vuoto={
                <Vuoto titolo="Nessun cantiere con questi filtri" compatto azione={<Link href={azzera}>Togli i filtri</Link>}>
                  Prova con meno filtri o un altro testo.
                </Vuoto>
              }
            />
            <Paginazione pagina={pagina} totale={totale} perPagina={PER_PAGINA} percorso={PERCORSO} parametri={parametri} cosa={["cantiere", "cantieri"]} />
          </>
        )}
        <Consulente />
      </div>
    </>
  );
}

/** La casa dei collaboratori: i cantieri a cui sono assegnati, da aprire col pollice. */
async function IMieiCantieri({ utente, parametri }: { utente: Utente; parametri: Parametri }) {
  const giorno = oggi();
  const { righe } = await elencoCantieri(utente, { ordina: "aggiornato", verso: "desc", pagina: 1, perPagina: 50 });
  const unico = righe.length === 1 ? righe[0] : undefined;

  return (
    <>
      <IntestazionePagina
        titolo="I miei cantieri"
        sottotitolo="I cantieri a cui sei assegnato: diario, SAL e cronoprogramma."
        azionePrincipale={
          unico ? (
            <Pulsante href={`${indirizzoCantiere(unico.id, "diario")}/nuova`} icona="piu">
              Scrivi nel diario
            </Pulsante>
          ) : undefined
        }
      />
      <div className={stili.pagina}>
        <MessaggioFlash parametri={parametri} />
        {righe.length === 0 ? (
          <Vuoto titolo="Nessun cantiere assegnato">
            Quando Ragoni ti assegna a un cantiere lo trovi qui, con il diario e i SAL. Se ti aspettavi di vederne uno, scrivi a Ragoni.
          </Vuoto>
        ) : (
          <ul className={stili.schedeCantieri}>
            {righe.map((c) => {
              const direttore = c.miei_ruoli.includes("direttore_lavori");
              const impresa = c.miei_ruoli.includes("impresa");
              const stato = NOMI_STATI_CANTIERE[c.stato];
              return (
                <li key={c.id} className={stili.schedaCantiere}>
                  <div className={stili.schedaTesta}>
                    <span className={stili.schedaCodice}>{c.codice}</span>
                    <EtichettaStato tono={stato.tono}>{stato.etichetta}</EtichettaStato>
                  </div>
                  <p className={stili.schedaNome}>
                    <Link href={indirizzoCantiere(c.id)}>{c.nome}</Link>
                  </p>
                  <p className={stili.nota}>Sei: {c.miei_ruoli.map((r) => NOMI_RUOLI_CANTIERE[r].toLowerCase()).join(", ")}</p>
                  <div className={stili.segnali}>
                    {direttore && c.sal_da_approvare > 0 ? (
                      <EtichettaStato tono="attenzione">{c.sal_da_approvare === 1 ? "1 SAL da approvare" : `${c.sal_da_approvare} SAL da approvare`}</EtichettaStato>
                    ) : null}
                    {impresa && c.sal_in_bozza > 0 ? (
                      <EtichettaStato tono="neutro">{c.sal_in_bozza === 1 ? "1 SAL in bozza" : `${c.sal_in_bozza} SAL in bozza`}</EtichettaStato>
                    ) : null}
                    {c.attivita_aperte > 0 ? <span>{c.attivita_aperte === 1 ? "1 attività in corso" : `${c.attivita_aperte} attività in corso`}</span> : null}
                    <span>
                      Diario: {c.ultimo_diario ? <DataRelativa valore={c.ultimo_diario} oggi={giorno} mostraData={false} /> : "nessuna voce"}
                    </span>
                  </div>
                  <div className={stili.comandiScheda}>
                    <Pulsante href={`${indirizzoCantiere(c.id, "diario")}/nuova`} icona="piu" pieno>
                      Scrivi nel diario
                    </Pulsante>
                    <Pulsante href={indirizzoCantiere(c.id, "sal")} variante="secondario" pieno>
                      {direttore && c.sal_da_approvare > 0 ? "Approva i SAL" : impresa ? "I miei SAL" : "SAL"}
                    </Pulsante>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </>
  );
}
