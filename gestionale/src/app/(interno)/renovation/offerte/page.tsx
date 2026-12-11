// Ragoni Renovation › Offerte: tutte le offerte, dalla bozza all'accettata, con il cliente, la
// validità e l'imponibile. Le inviate in scadenza si vedono subito. Filtri, ordinamento e pagina
// sono nell'indirizzo (GET).
import type { Metadata } from "next";
import { adesso, dataIso } from "@/lib/formato";
import { richiediInterno } from "@/server/contesto";
import { elencoOfferte, ORDINI_OFFERTE, type RigaElencoOfferta } from "@/server/moduli/renovation";
import {
  Assente,
  conParametri,
  Data,
  DataRelativa,
  Filtri,
  Importo,
  IntestazionePagina,
  leggiOrdinamento,
  MenuOrdina,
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
import { EtichettaOfferta, NomeCliente, SchedeRenovation } from "../parti";
import { NOMI_STATI_OFFERTA, STATI_OFFERTA } from "../valori";
import stili from "../renovation.module.css";

export const metadata: Metadata = { title: "Offerte Renovation" };

const PERCORSO = "/renovation/offerte";
const PER_PAGINA = 25;
const FILTRI = ["q", "stato"] as const;

function colonne(oggi: string): Colonna<RigaElencoOfferta>[] {
  return [
    {
      chiave: "numero",
      titolo: "Offerta",
      principale: true,
      ordinabile: true,
      larghezza: "stretta",
      cella: (o) => (
        <span className={stili.persona}>
          <span>{o.numero}</span>
          <span className={stili.dettagli}>{o.voci === 1 ? "1 voce" : `${o.voci} voci`}</span>
        </span>
      ),
    },
    // La riga porta già all'offerta: il nome del cliente è testo, non un secondo link (D-042).
    { chiave: "cliente", titolo: "Cliente", cella: (o) => <NomeCliente id={o.cliente_id} nome={o.cliente_nome} collegamento={false} /> },
    {
      chiave: "stato",
      titolo: "Stato",
      telefono: "testa",
      cella: (o) => (
        <span className={stili.persona}>
          <EtichettaOfferta stato={o.stato} />
          {o.incarico_id ? <span className={stili.dettagli}>Con incarico</span> : null}
        </span>
      ),
    },
    { chiave: "data", titolo: "Data", ordinabile: true, larghezza: "stretta", cella: (o) => <Data valore={o.data} /> },
    {
      chiave: "valida",
      titolo: "Valida fino al",
      ordinabile: true,
      primoVerso: "asc",
      larghezza: "stretta",
      cella: (o) => (o.valida_fino ? o.stato === "inviata" ? <DataRelativa valore={o.valida_fino} tipo="scadenza" oggi={oggi} /> : <Data valore={o.valida_fino} /> : <Assente />),
    },
    { chiave: "budget", titolo: "Budget lavori", tipo: "numero", cella: (o) => <Importo valore={o.budget_lavori} decimali={0} /> },
    { chiave: "imponibile", titolo: "Imponibile", tipo: "numero", ordinabile: true, cella: (o) => <Importo valore={o.imponibile} /> },
  ];
}

export default async function PaginaOfferte({ searchParams }: { searchParams: Promise<Parametri> }) {
  const utente = await richiediInterno();
  const parametri = await searchParams;
  const oggi = dataIso(adesso());

  const testo = parametro(parametri, "q")?.slice(0, 200);
  const stato = parametroTra(parametri, "stato", STATI_OFFERTA);
  const ordinamento = leggiOrdinamento(parametri, { percorso: PERCORSO, consentite: ORDINI_OFFERTE, predefinito: { chiave: "data", verso: "desc" } });
  const ordina = ORDINI_OFFERTE.find((o) => o === ordinamento.chiave) ?? "data";
  const pagina = paginaDa(parametri);
  const elenco = await elencoOfferte(utente, { testo, stato, ordina, verso: ordinamento.verso, pagina, perPagina: PER_PAGINA });

  const togli = (nome: string) => conParametri(PERCORSO, parametri, { [nome]: null, pagina: null, esito: null });
  const attivi: FiltroAttivo[] = [
    ...(testo ? [{ etichetta: `Cerca: ${testo}`, rimuovi: togli("q") }] : []),
    ...(stato ? [{ etichetta: NOMI_STATI_OFFERTA[stato], rimuovi: togli("stato") }] : []),
  ];
  const senzaFiltri = conParametri(PERCORSO, parametri, { ...Object.fromEntries(FILTRI.map((f) => [f, null])), pagina: null, esito: null });
  const tutte = Object.values(elenco.perStato).reduce((s, n) => s + (n ?? 0), 0);
  const cosa = elenco.totale === 1 ? "offerta" : "offerte";

  return (
    <>
      <IntestazionePagina
        sopratitolo="Ragoni Renovation"
        titolo="Offerte"
        sottotitolo="Le offerte dal listino: si preparano in bozza, si stampano, si mandano e si segnano accettate o rifiutate."
        azionePrincipale={
          <Pulsante href="/renovation/offerte/nuova" icona="piu">
            Nuova offerta
          </Pulsante>
        }
      >
        <SchedeRenovation attiva={PERCORSO} conteggi={{ offerte: tutte }} />
      </IntestazionePagina>

      <div className={stili.pagina}>
        <MessaggioFlash parametri={parametri} />

        <section aria-labelledby="titolo-offerte" className={stili.elenco}>
          <h2 id="titolo-offerte" className="solo-lettori">
            Elenco delle offerte
          </h2>
          <Filtri
            azione={PERCORSO}
            etichetta="Filtra le offerte"
            ricerca={{ etichetta: "Cerca per numero o cliente", valore: testo, segnaposto: "2026-004 o nome del cliente" }}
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
              opzioni={STATI_OFFERTA.map((s) => ({ valore: s, etichetta: `${NOMI_STATI_OFFERTA[s]} (${elenco.perStato[s] ?? 0})` }))}
            />
          </Filtri>

          <MenuOrdina
            ordinamento={ordinamento}
            opzioni={[
              { chiave: "data", verso: "desc", etichetta: "Più recenti" },
              { chiave: "numero", verso: "desc", etichetta: "Numero, dall'ultimo" },
              { chiave: "valida", verso: "asc", etichetta: "Validità in scadenza prima" },
              { chiave: "imponibile", verso: "desc", etichetta: "Imponibile più alto" },
            ]}
          />

          <Tabella
            didascalia={`Offerte Renovation: ${elenco.totale} ${cosa}, pagina ${pagina}`}
            colonne={colonne(oggi)}
            righe={elenco.righe}
            chiave={(o) => o.id}
            ordinamento={ordinamento}
            collegamento={(o) => `/renovation/offerte/${o.id}`}
            evidenzia={(o) => (o.stato === "inviata" && o.valida_fino !== null && o.valida_fino < oggi ? "Validità passata: segnala scaduta o rinnovala" : null)}
            vuoto={
              attivi.length > 0 ? (
                <Vuoto
                  titolo="Nessuna offerta con questi filtri"
                  azione={
                    <Pulsante href={senzaFiltri} variante="secondario">
                      Azzera filtri
                    </Pulsante>
                  }
                >
                  Prova a togliere un filtro o a cercare solo il numero.
                </Vuoto>
              ) : (
                <Vuoto
                  titolo="Ancora nessuna offerta"
                  azione={
                    <Pulsante href="/renovation/offerte/nuova" icona="piu">
                      Prepara la prima offerta
                    </Pulsante>
                  }
                >
                  Un&apos;offerta si compone dalle voci del listino per un cliente: advisory, pacchetto preventivi, project management.
                </Vuoto>
              )
            }
            nota={
              <div className={stili.legenda}>
                <p>Importi IVA esclusa. Su fondo grigio le offerte inviate con la validità già passata.</p>
              </div>
            }
          />

          <Paginazione pagina={pagina} totale={elenco.totale} perPagina={PER_PAGINA} percorso={PERCORSO} parametri={parametri} cosa={["offerta", "offerte"]} />
        </section>
      </div>
    </>
  );
}
