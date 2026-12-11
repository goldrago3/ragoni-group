// Ragoni Renovation › Incarichi: i contratti firmati (e quelli in bozza) con la fee concordata,
// quanto è già incassato, quanto resta e la prossima tranche da fatturare o incassare. Le tranche
// scadute si vedono subito. Filtri, ordinamento e pagina sono nell'indirizzo (GET).
import type { Metadata } from "next";
import { adesso, dataIso } from "@/lib/formato";
import { richiediInterno } from "@/server/contesto";
import { elencoIncarichi, ORDINI_INCARICHI, type RigaElencoIncarico } from "@/server/moduli/renovation";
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
import { EtichettaIncarico, NomeCantiere, NomeCliente, SchedeRenovation } from "../parti";
import { NOMI_SERVIZI, NOMI_STATI_INCARICO, SERVIZI_INCARICO, STATI_INCARICO } from "../valori";
import stili from "../renovation.module.css";

export const metadata: Metadata = { title: "Incarichi Renovation" };

const PERCORSO = "/renovation/incarichi";
const PER_PAGINA = 25;
const FILTRI = ["q", "stato", "servizio"] as const;

/** Una tranche non incassata con la scadenza passata, su un incarico che si fattura. */
function inRitardo(i: RigaElencoIncarico, oggi: string): boolean {
  return i.stato === "attivo" && i.prossima_scadenza !== null && i.prossima_scadenza < oggi;
}

function colonne(oggi: string): Colonna<RigaElencoIncarico>[] {
  return [
    {
      chiave: "cliente",
      titolo: "Cliente",
      principale: true,
      ordinabile: true,
      primoVerso: "asc",
      cella: (i) => (
        <NomeCliente id={i.cliente_id} nome={i.cliente_nome} dettaglio={`${NOMI_SERVIZI[i.servizio]}${i.offerta_numero ? ` · offerta ${i.offerta_numero}` : ""}`} collegamento={false} />
      ),
    },
    { chiave: "stato", titolo: "Stato", telefono: "testa", cella: (i) => <EtichettaIncarico stato={i.stato} /> },
    { chiave: "firma", titolo: "Firmato il", ordinabile: true, larghezza: "stretta", cella: (i) => <Data valore={i.data_firma} /> },
    { chiave: "fee", titolo: "Fee concordata", tipo: "numero", ordinabile: true, cella: (i) => <Importo valore={i.fee_concordata} /> },
    { chiave: "incassato", titolo: "Incassato", tipo: "numero", cella: (i) => <Importo valore={i.incassato} /> },
    { chiave: "resta", titolo: "Da incassare", tipo: "numero", cella: (i) => <Importo valore={i.da_incassare} /> },
    {
      chiave: "scadenza",
      titolo: "Prossima tranche",
      ordinabile: true,
      primoVerso: "asc",
      larghezza: "stretta",
      cella: (i) =>
        i.prossima_scadenza ? (
          i.stato === "attivo" ? (
            <DataRelativa valore={i.prossima_scadenza} tipo="scadenza" oggi={oggi} />
          ) : (
            <Data valore={i.prossima_scadenza} />
          )
        ) : (
          <Assente />
        ),
    },
    {
      chiave: "cantiere",
      titolo: "Cantiere",
      telefono: "nascondi",
      // La riga porta già all'incarico: il codice del cantiere è testo, non un secondo link (D-042).
      cella: (i) =>
        i.cantiere_id && i.cantiere_codice && i.cantiere_nome ? (
          <NomeCantiere id={i.cantiere_id} codice={i.cantiere_codice} nome={i.cantiere_nome} collegamento={false} />
        ) : (
          <Assente />
        ),
    },
  ];
}

export default async function PaginaIncarichi({ searchParams }: { searchParams: Promise<Parametri> }) {
  const utente = await richiediInterno();
  const parametri = await searchParams;
  const oggi = dataIso(adesso());

  const testo = parametro(parametri, "q")?.slice(0, 200);
  const stato = parametroTra(parametri, "stato", STATI_INCARICO);
  const servizio = parametroTra(parametri, "servizio", SERVIZI_INCARICO);
  const ordinamento = leggiOrdinamento(parametri, { percorso: PERCORSO, consentite: ORDINI_INCARICHI, predefinito: { chiave: "scadenza", verso: "asc" } });
  const ordina = ORDINI_INCARICHI.find((o) => o === ordinamento.chiave) ?? "scadenza";
  const pagina = paginaDa(parametri);
  const elenco = await elencoIncarichi(utente, { testo, stato, servizio, ordina, verso: ordinamento.verso, pagina, perPagina: PER_PAGINA });

  const togli = (nome: string) => conParametri(PERCORSO, parametri, { [nome]: null, pagina: null, esito: null });
  const attivi: FiltroAttivo[] = [
    ...(testo ? [{ etichetta: `Cerca: ${testo}`, rimuovi: togli("q") }] : []),
    ...(stato ? [{ etichetta: NOMI_STATI_INCARICO[stato], rimuovi: togli("stato") }] : []),
    ...(servizio ? [{ etichetta: NOMI_SERVIZI[servizio], rimuovi: togli("servizio") }] : []),
  ];
  const senzaFiltri = conParametri(PERCORSO, parametri, { ...Object.fromEntries(FILTRI.map((f) => [f, null])), pagina: null, esito: null });
  const cosa = elenco.totale === 1 ? "incarico" : "incarichi";

  return (
    <>
      <IntestazionePagina
        sopratitolo="Ragoni Renovation"
        titolo="Incarichi"
        sottotitolo="Gli incarichi nati dalle offerte accettate: fee, tranche da fatturare e incassare, cantiere."
        azionePrincipale={
          <Pulsante href="/renovation/offerte?stato=accettata" icona="destra">
            Offerte accettate
          </Pulsante>
        }
      >
        <SchedeRenovation attiva={PERCORSO} conteggi={attivi.length === 0 ? { incarichi: elenco.totale } : undefined} />
      </IntestazionePagina>

      <div className={stili.pagina}>
        <MessaggioFlash parametri={parametri} />

        <section aria-labelledby="titolo-incarichi" className={stili.elenco}>
          <h2 id="titolo-incarichi" className="solo-lettori">
            Elenco degli incarichi
          </h2>
          <Filtri
            azione={PERCORSO}
            etichetta="Filtra gli incarichi"
            ricerca={{ etichetta: "Cerca per cliente, offerta o cantiere", valore: testo, segnaposto: "Nome, 2026-004 o codice del cantiere" }}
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
              opzioni={STATI_INCARICO.map((s) => ({ valore: s, etichetta: NOMI_STATI_INCARICO[s] }))}
            />
            <Selezione
              etichetta="Servizio"
              nome="servizio"
              vuota="Tutti i servizi"
              defaultValue={servizio ?? ""}
              opzioni={SERVIZI_INCARICO.map((s) => ({ valore: s, etichetta: NOMI_SERVIZI[s] }))}
            />
          </Filtri>

          <MenuOrdina
            ordinamento={ordinamento}
            opzioni={[
              { chiave: "scadenza", verso: "asc", etichetta: "Prossima tranche prima" },
              { chiave: "firma", verso: "desc", etichetta: "Firmati più di recente" },
              { chiave: "fee", verso: "desc", etichetta: "Fee più alta" },
              { chiave: "cliente", verso: "asc", etichetta: "Cliente, dalla A" },
            ]}
          />

          {/* Otto colonne: a 1280 px con il menu accanto la tabella non ci sta (il giro delle pagine
              la trovava 60 px più larga dello schermo). Scorre di lato come quella delle operazioni,
              invece di perdere una colonna: fee, incassato e da incassare servono insieme. */}
          <Tabella
            larga
            didascalia={`Incarichi Renovation: ${elenco.totale} ${cosa}, pagina ${pagina}`}
            colonne={colonne(oggi)}
            righe={elenco.righe}
            chiave={(i) => i.id}
            ordinamento={ordinamento}
            collegamento={(i) => `/renovation/incarichi/${i.id}`}
            evidenzia={(i) => (inRitardo(i, oggi) ? "Tranche scaduta: da fatturare o da incassare" : null)}
            vuoto={
              attivi.length > 0 ? (
                <Vuoto
                  titolo="Nessun incarico con questi filtri"
                  azione={
                    <Pulsante href={senzaFiltri} variante="secondario">
                      Azzera filtri
                    </Pulsante>
                  }
                >
                  Prova a togliere un filtro o a cercare solo il nome del cliente.
                </Vuoto>
              ) : (
                <Vuoto
                  titolo="Ancora nessun incarico"
                  azione={
                    <Pulsante href="/renovation/offerte" icona="destra">
                      Vai alle offerte
                    </Pulsante>
                  }
                >
                  Un incarico nasce da un&apos;offerta accettata: dalla sua scheda, con «Crea l&apos;incarico». Fee e tranche arrivano dal listino.
                </Vuoto>
              )
            }
            nota={
              <div className={stili.legenda}>
                <p>Importi IVA esclusa. Su fondo grigio gli incarichi attivi con una tranche scaduta e non ancora incassata.</p>
              </div>
            }
          />

          <Paginazione pagina={pagina} totale={elenco.totale} perPagina={PER_PAGINA} percorso={PERCORSO} parametri={parametri} cosa={["incarico", "incarichi"]} />
        </section>
      </div>
    </>
  );
}
