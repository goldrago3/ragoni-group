// Ragoni Renovation › Clienti: le persone in trattativa e con incarico, con lo stato, il servizio,
// il budget e il prossimo passo. In testa i numeri che contano (trattative aperte, passi scaduti,
// offerte in attesa, tranche da incassare). Filtri, ordinamento e pagina sono nell'indirizzo (GET):
// la vista si salva e si manda.
import type { Metadata } from "next";
import { adesso, dataIso } from "@/lib/formato";
import { richiediInterno } from "@/server/contesto";
import { elencoClienti, ORDINI_CLIENTI, quadroRenovation, type RigaCliente } from "@/server/moduli/renovation";
import {
  Assente,
  conParametri,
  Data,
  DataRelativa,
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
import { EtichettaCliente, NomeCliente, SchedeRenovation } from "./parti";
import { FASI_CLIENTE, NOMI_FASI_CLIENTE, NOMI_SERVIZI, NOMI_STATI_CLIENTE, SERVIZI_CLIENTE, STATI_CLIENTE, type FaseCliente } from "./valori";
import stili from "./renovation.module.css";

export const metadata: Metadata = { title: "Clienti Renovation" };

const PERCORSO = "/renovation";
const PER_PAGINA = 25;
const FASI = Object.keys(FASI_CLIENTE) as FaseCliente[];
/** Nel filtro «Stato» si sceglie una fase (più stati insieme) o uno stato preciso. */
const FILTRI_STATO = [...FASI, ...STATI_CLIENTE];
const FILTRI = ["q", "stato", "servizio"] as const;
const CHIUSI: readonly string[] = FASI_CLIENTE.chiusi;

function colonne(oggi: string): Colonna<RigaCliente>[] {
  return [
    {
      chiave: "nome",
      titolo: "Cliente",
      principale: true,
      ordinabile: true,
      primoVerso: "asc",
      cella: (r) => <NomeCliente id={r.id} nome={r.nome} dettaglio={r.zona} collegamento={false} />,
    },
    { chiave: "stato", titolo: "Stato", ordinabile: true, primoVerso: "asc", telefono: "testa", cella: (r) => <EtichettaCliente stato={r.stato} /> },
    { chiave: "servizio", titolo: "Servizio", cella: (r) => (r.servizio ? NOMI_SERVIZI[r.servizio] : <Assente />) },
    { chiave: "budget", titolo: "Budget", tipo: "numero", ordinabile: true, cella: (r) => <Importo valore={r.budget} decimali={0} /> },
    {
      chiave: "prossimo",
      titolo: "Prossimo passo",
      ordinabile: true,
      primoVerso: "asc",
      larghezza: "larga",
      cella: (r) =>
        r.prossimo_passo || r.quando ? (
          <span className={stili.persona}>
            <span>{r.prossimo_passo ?? "Da decidere"}</span>
            {r.quando ? (
              <span className={stili.dettagli}>
                <DataRelativa valore={r.quando} tipo={CHIUSI.includes(r.stato) ? "evento" : "scadenza"} oggi={oggi} />
              </span>
            ) : null}
          </span>
        ) : (
          <Assente />
        ),
    },
    { chiave: "offerte", titolo: "Offerte", tipo: "numero", cella: (r) => <Numero valore={r.offerte} /> },
    { chiave: "primo", titolo: "Primo contatto", ordinabile: true, larghezza: "stretta", cella: (r) => <Data valore={r.primo_contatto} /> },
  ];
}

export default async function PaginaClienti({ searchParams }: { searchParams: Promise<Parametri> }) {
  const utente = await richiediInterno();
  const parametri = await searchParams;
  const oggi = dataIso(adesso());

  // Filtri dall'indirizzo: solo valori permessi, il resto si ignora.
  const testo = parametro(parametri, "q")?.slice(0, 200);
  const stato = parametroTra(parametri, "stato", FILTRI_STATO);
  const servizio = parametroTra(parametri, "servizio", SERVIZI_CLIENTE);
  const ordinamento = leggiOrdinamento(parametri, { percorso: PERCORSO, consentite: ORDINI_CLIENTI, predefinito: { chiave: "prossimo", verso: "asc" } });
  const ordina = ORDINI_CLIENTI.find((o) => o === ordinamento.chiave) ?? "prossimo";
  const pagina = paginaDa(parametri);

  const [elenco, quadro] = await Promise.all([
    elencoClienti(utente, { testo, stato, servizio, ordina, verso: ordinamento.verso, pagina, perPagina: PER_PAGINA }),
    quadroRenovation(utente),
  ]);

  const togli = (nome: string) => conParametri(PERCORSO, parametri, { [nome]: null, pagina: null, esito: null });
  const nomeStato = (s: string) => (s in FASI_CLIENTE ? NOMI_FASI_CLIENTE[s as FaseCliente] : NOMI_STATI_CLIENTE[s as keyof typeof NOMI_STATI_CLIENTE]);
  const attivi: FiltroAttivo[] = [
    ...(testo ? [{ etichetta: `Cerca: ${testo}`, rimuovi: togli("q") }] : []),
    ...(stato ? [{ etichetta: nomeStato(stato), rimuovi: togli("stato") }] : []),
    ...(servizio ? [{ etichetta: NOMI_SERVIZI[servizio], rimuovi: togli("servizio") }] : []),
  ];
  const senzaFiltri = conParametri(PERCORSO, parametri, { ...Object.fromEntries(FILTRI.map((f) => [f, null])), pagina: null, esito: null });
  const cosa = elenco.totale === 1 ? "cliente" : "clienti";

  return (
    <>
      <IntestazionePagina
        sopratitolo="Ragoni Renovation"
        titolo="Clienti"
        sottotitolo="Chi ci ha chiesto una consulenza per la casa: la trattativa, le offerte e gli incarichi, fino al cantiere."
        azionePrincipale={
          <Pulsante href="/renovation/clienti/nuovo" icona="piu">
            Nuovo cliente
          </Pulsante>
        }
      >
        <SchedeRenovation attiva={PERCORSO} conteggi={{ clienti: quadro.trattativa + quadro.conIncarico + quadro.chiusi }} />
      </IntestazionePagina>

      <div className={stili.pagina}>
        <MessaggioFlash parametri={parametri} />

        <GruppoKpi etichetta="Trattative, offerte e incassi">
          <Kpi
            etichetta="In trattativa"
            valore={<Numero valore={quadro.trattativa} />}
            nota="Dal primo contatto all'offerta"
            href={conParametri(PERCORSO, {}, { stato: "trattativa" })}
          />
          <Kpi
            etichetta="Prossimi passi scaduti"
            valore={<Numero valore={quadro.passiScaduti} />}
            tono={quadro.passiScaduti > 0 ? "negativo" : "neutro"}
            giudizio={quadro.passiScaduti > 0 ? "da richiamare" : undefined}
            nota="Clienti aperti con la data del prossimo passo già passata"
            href={conParametri(PERCORSO, {}, { ordina: "prossimo", verso: "asc" })}
          />
          <Kpi
            etichetta="Offerte in attesa di risposta"
            valore={<Numero valore={quadro.offerteInviate} />}
            tono={quadro.offerteInviate > 0 ? "attenzione" : "neutro"}
            nota="Inviate, non ancora accettate né rifiutate"
            href={conParametri("/renovation/offerte", {}, { stato: "inviata" })}
          />
          <Kpi
            etichetta="Fee da incassare"
            valore={<Importo valore={quadro.daIncassare} decimali={0} />}
            nota={`Tranche non incassate di ${quadro.incarichiAttivi === 1 ? "1 incarico attivo" : `${quadro.incarichiAttivi} incarichi attivi`}, IVA esclusa`}
            href={conParametri("/renovation/incarichi", {}, { stato: "attivo" })}
          />
        </GruppoKpi>

        <section aria-labelledby="titolo-clienti" className={stili.elenco}>
          <h2 id="titolo-clienti" className="solo-lettori">
            Elenco dei clienti
          </h2>
          <Filtri
            azione={PERCORSO}
            etichetta="Filtra i clienti"
            ricerca={{ etichetta: "Cerca per nome o zona", valore: testo, segnaposto: "Nome o zona" }}
            attivi={attivi}
            azzera={senzaFiltri}
            conservati={{ ordina: parametro(parametri, "ordina"), verso: parametro(parametri, "verso") }}
            risultati={`${elenco.totale} ${cosa}`}
          >
            <Selezione
              etichetta="Stato"
              nome="stato"
              vuota="Tutti gli stati"
              defaultValue={stato ?? ""}
              opzioni={[
                { gruppo: "Fasi", opzioni: FASI.map((f) => ({ valore: f, etichetta: NOMI_FASI_CLIENTE[f] })) },
                { gruppo: "Stati", opzioni: STATI_CLIENTE.map((s) => ({ valore: s, etichetta: NOMI_STATI_CLIENTE[s] })) },
              ]}
            />
            <Selezione
              etichetta="Servizio"
              nome="servizio"
              vuota="Tutti i servizi"
              defaultValue={servizio ?? ""}
              opzioni={SERVIZI_CLIENTE.map((s) => ({ valore: s, etichetta: NOMI_SERVIZI[s] }))}
            />
          </Filtri>

          <MenuOrdina
            ordinamento={ordinamento}
            opzioni={[
              { chiave: "prossimo", verso: "asc", etichetta: "Prossimo passo prima" },
              { chiave: "stato", verso: "asc", etichetta: "Per stato della trattativa" },
              { chiave: "nome", verso: "asc", etichetta: "Nome, dalla A" },
              { chiave: "primo", verso: "desc", etichetta: "Primo contatto più recente" },
              { chiave: "budget", verso: "desc", etichetta: "Budget più alto" },
              { chiave: "aggiornato", verso: "desc", etichetta: "Aggiornati di recente" },
            ]}
          />

          <Tabella
            didascalia={`Clienti Renovation: ${elenco.totale} ${cosa}, pagina ${pagina}`}
            colonne={colonne(oggi)}
            righe={elenco.righe}
            chiave={(r) => r.id}
            ordinamento={ordinamento}
            collegamento={(r) => `/renovation/clienti/${r.id}`}
            evidenzia={(r) => (r.quando && r.quando < oggi && !CHIUSI.includes(r.stato) ? "Prossimo passo scaduto" : null)}
            vuoto={
              attivi.length > 0 ? (
                <Vuoto
                  titolo="Nessun cliente con questi filtri"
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
                  titolo="Ancora nessun cliente Renovation"
                  azione={
                    <Pulsante href="/renovation/clienti/nuovo" icona="piu">
                      Aggiungi il primo cliente
                    </Pulsante>
                  }
                >
                  Un cliente nasce dal primo contatto: da qui si seguono la call, l&apos;offerta dal listino e l&apos;incarico.
                </Vuoto>
              )
            }
            nota={
              <div className={stili.legenda}>
                <p>Su fondo grigio i clienti aperti con il prossimo passo già scaduto. Il budget è quello che il cliente ha detto, non un preventivo.</p>
              </div>
            }
          />

          <Paginazione pagina={pagina} totale={elenco.totale} perPagina={PER_PAGINA} percorso={PERCORSO} parametri={parametri} cosa={["cliente", "clienti"]} />
        </section>
      </div>
    </>
  );
}
