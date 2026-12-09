// Censimento: tutti i lotti del perimetro, anche scartati e chiusi, con € al mq all'offerta
// minima, max e limite veloci, triage e censimento (Nuovo, Promosso, Watchlist, Scartato, Chiuso).
// «Promuovi» porta un lotto tra i vivi. In testa l'inserimento rapido: link dell'avviso,
// indirizzo, mq, base, esperimento e date, con max e limite veloci calcolati mentre si scrive.
// Filtri, ordine e pagina sono nell'indirizzo (GET).
import type { Metadata } from "next";
import Link from "next/link";
import { adesso, dataIso } from "@/lib/formato";
import { richiediInterno } from "@/server/contesto";
import { lottiDelCensimento, type LottoConConti } from "@/server/moduli/aste";
import {
  conParametri,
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
  paginaDa,
  PARAMETRO_ESITO,
  parametro,
  parametroTra,
  Pulsante,
  Segno,
  Selezione,
  Superficie,
  Tabella,
  TESTO_STIMA,
  Vuoto,
  type Colonna,
  type FiltroAttivo,
  type Parametri,
} from "@/ui";
import { MessaggioFlash } from "@/ui/server";
import { NomeImmobile } from "../../_parti/NomeImmobile";
import { ModuloRapido } from "../_parti/ModuloRapido";
import { AvvisoParametri, LinkAvviso, MenuLotto, MinimaConTriage, SchedeAste } from "../_parti/parti";
import {
  CENSIMENTI,
  COLORI_TRIAGE,
  filtraLotti,
  NOMI_CENSIMENTO,
  NOMI_FONTE_MAX,
  NOMI_TRIAGE,
  ordinale,
  ordinaLotti,
  ORDINI_LOTTI,
  paginaValida,
  righeDellaPagina,
  type Censimento,
  type OrdineLotti,
} from "../_parti/regole";
import stili from "../aste.module.css";

export const metadata: Metadata = { title: "Censimento delle aste" };

const PERCORSO = "/aste/censimento";
const PER_PAGINA = 50;
const FILTRI = ["q", "censimento", "triage"] as const;

function colonne(oggi: string, torna: string): Colonna<LottoConConti>[] {
  return [
    {
      chiave: "immobile",
      titolo: "Immobile",
      principale: true,
      cella: (l) => <NomeImmobile beneId={l.beneId} codice={l.codice} nome={l.nome} collegamento={false} />,
    },
    { chiave: "link", titolo: "Link", larghezza: "stretta", telefono: "nascondi", cella: (l) => <LinkAvviso link={l.link} /> },
    { chiave: "esperimento", titolo: "Esperimento", tipo: "numero", telefono: "nascondi", cella: (l) => ordinale(l.esperimento) },
    { chiave: "base", titolo: "Prezzo base", tipo: "numero", telefono: "nascondi", cella: (l) => <Importo valore={l.prezzoBase} decimali={0} /> },
    {
      chiave: "minima",
      titolo: "Offerta minima",
      tipo: "numero",
      ordinabile: true,
      primoVerso: "asc",
      cella: (l) => <MinimaConTriage lotto={l} />,
    },
    { chiave: "mq", titolo: "MQ", tipo: "numero", cella: (l) => <Superficie mq={l.mq} /> },
    {
      chiave: "euromq",
      titolo: "€/mq alla minima",
      etichetta: "€/mq alla minima",
      tipo: "numero",
      ordinabile: true,
      primoVerso: "asc",
      cella: (l) => <Importo valore={l.euroMqMinima} alMq />,
    },
    {
      chiave: "max",
      titolo: "Max",
      tipo: "numero",
      cella: (l) => (
        <span className={stili.minima}>
          <Importo valore={l.offertaMax} decimali={0} />
          {l.fonteMax ? <span className={stili.triageParola}>{NOMI_FONTE_MAX[l.fonteMax]}</span> : null}
        </span>
      ),
    },
    { chiave: "limite", titolo: "Limite", tipo: "numero", cella: (l) => <Importo valore={l.prezzoLimite} decimali={0} /> },
    {
      chiave: "asta",
      titolo: "Data asta",
      ordinabile: true,
      primoVerso: "asc",
      larghezza: "stretta",
      cella: (l) => <DataRelativa valore={l.dataAsta} oggi={oggi} />,
    },
    {
      chiave: "censimento",
      titolo: "Censimento",
      telefono: "testa",
      cella: (l) => (
        <span className={stili.procedura}>
          <EtichettaStato tono={NOMI_CENSIMENTO[l.censimento].tono}>{NOMI_CENSIMENTO[l.censimento].etichetta}</EtichettaStato>
          {l.censimento === "scartato" && l.motivoScarto ? <span className={stili.dettaglio}>{l.motivoScarto}</span> : null}
        </span>
      ),
    },
    {
      chiave: "azioni",
      titolo: <span className="solo-lettori">Comandi</span>,
      etichetta: "Comandi",
      tipo: "azioni",
      cella: (l) => <MenuLotto lotto={l} torna={torna} />,
    },
  ];
}

export default async function PaginaCensimento({ searchParams }: { searchParams: Promise<Parametri> }) {
  const utente = await richiediInterno();
  const parametri = await searchParams;
  const oggi = dataIso(adesso());

  const testo = parametro(parametri, "q")?.slice(0, 200);
  const censimento = parametroTra(parametri, "censimento", CENSIMENTI);
  const triage = parametroTra(parametri, "triage", COLORI_TRIAGE);
  const evidenzia = parametro(parametri, "evidenzia");
  const ordinamento = leggiOrdinamento(parametri, {
    percorso: PERCORSO,
    consentite: ORDINI_LOTTI,
    predefinito: { chiave: "aggiornato", verso: "desc" },
  });
  const chiaveOrdine: OrdineLotti = ORDINI_LOTTI.find((o) => o === ordinamento.chiave) ?? "aggiornato";

  const { lotti, parametri: conti } = await lottiDelCensimento(utente, testo);
  const filtrati = ordinaLotti(filtraLotti(lotti, { censimento, triage }), chiaveOrdine, ordinamento.verso);
  const pagina = paginaValida(paginaDa(parametri), filtrati.length, PER_PAGINA);
  const righe = righeDellaPagina(filtrati, pagina, PER_PAGINA);

  const quanti = (stato: Censimento) => lotti.filter((l) => l.censimento === stato).length;
  const togli = (nome: string) => conParametri(PERCORSO, parametri, { [nome]: null, pagina: null, evidenzia: null, [PARAMETRO_ESITO]: null });
  const attivi: FiltroAttivo[] = [
    ...(testo ? [{ etichetta: `Testo: ${testo}`, rimuovi: togli("q") }] : []),
    ...(censimento ? [{ etichetta: `Censimento: ${NOMI_CENSIMENTO[censimento].etichetta}`, rimuovi: togli("censimento") }] : []),
    ...(triage ? [{ etichetta: `Triage: ${NOMI_TRIAGE[triage].etichetta}`, rimuovi: togli("triage") }] : []),
  ];
  const senzaFiltri = conParametri(PERCORSO, parametri, {
    ...Object.fromEntries(FILTRI.map((f) => [f, null])),
    pagina: null,
    evidenzia: null,
    rapido: null,
    [PARAMETRO_ESITO]: null,
  });
  const torna = conParametri(PERCORSO, parametri, { [PARAMETRO_ESITO]: null, evidenzia: null, rapido: null });
  const conCensimento = (stato: Censimento) => conParametri(PERCORSO, {}, { censimento: stato });
  const vuotoDelTutto = lotti.length === 0 && !testo;
  const rapidoAperto = parametro(parametri, "rapido") === "1" || vuotoDelTutto;
  const cosa = filtrati.length === 1 ? "lotto" : "lotti";

  return (
    <>
      <IntestazionePagina
        briciole={[{ etichetta: "Aste", href: "/aste" }]}
        titolo="Censimento"
        sottotitolo="Tutti i lotti del perimetro: i nuovi da studiare, i promossi tra i vivi, la watchlist, gli scartati col motivo e i chiusi."
        azioni={
          <Pulsante href="/aste/nuovo?censimento=nuovo" variante="secondario">
            Lotto completo
          </Pulsante>
        }
        azionePrincipale={
          <Pulsante href="/aste/censimento?rapido=1#inserimento-rapido" icona="piu">
            Inserimento rapido
          </Pulsante>
        }
      >
        <SchedeAste attiva={PERCORSO} />
      </IntestazionePagina>

      <div className={stili.pagina}>
        <MessaggioFlash parametri={parametri} />
        <AvvisoParametri parametri={conti} />

        {/* Si richiude dopo ogni inserimento (la chiave cambia con il lotto appena aggiunto). */}
        <details key={evidenzia ?? "rapido"} id="inserimento-rapido" className={stili.rapido} open={rapidoAperto}>
          <summary className={stili.rapidoTitolo}>Inserimento rapido</summary>
          <div className={stili.rapidoCorpo}>
            <p className={stili.oppure}>
              Il lotto entra tra i nuovi, da studiare. Per delegato, custode, visita e note usa il{" "}
              <Link href="/aste/nuovo?censimento=nuovo">modulo completo</Link>.
            </p>
            <ModuloRapido
              frazioneMinima={conti.aste?.offertaMinima ?? null}
              ribasso={conti.aste?.ribasso ?? null}
              maxVeloce={conti.maxVeloce}
              diEsempio={conti.diEsempio.aste || conti.diEsempio.maxVeloce}
            />
          </div>
        </details>

        <GruppoKpi etichetta="Il censimento in numeri">
          <Kpi etichetta="Nuovi" valore={<Numero valore={quanti("nuovo")} />} nota="Da studiare" href={conCensimento("nuovo")} />
          <Kpi etichetta="Promossi" valore={<Numero valore={quanti("promosso")} />} nota="Tra i lotti vivi" href={conCensimento("promosso")} />
          <Kpi etichetta="Watchlist" valore={<Numero valore={quanti("watchlist")} />} nota="Aspettano un ribasso" href={conCensimento("watchlist")} />
          <Kpi
            etichetta="Scartati"
            valore={<Numero valore={quanti("scartato")} />}
            nota={quanti("chiuso") === 1 ? "Più 1 chiuso dopo la gara" : `Più ${quanti("chiuso")} chiusi dopo la gara`}
            href={conCensimento("scartato")}
          />
        </GruppoKpi>

        <section aria-labelledby="titolo-censimento" className={stili.pagina}>
          <h2 id="titolo-censimento" className="solo-lettori">
            Elenco dei lotti del censimento
          </h2>
          <Filtri
            azione={PERCORSO}
            etichetta="Filtra il censimento"
            ricerca={{ etichetta: "Cerca per indirizzo, codice, RGE o tribunale", valore: testo, segnaposto: "Indirizzo, codice (AS-010) o RGE (123/2024)" }}
            attivi={attivi}
            azzera={senzaFiltri}
            conservati={{ ordina: parametro(parametri, "ordina"), verso: parametro(parametri, "verso") }}
            risultati={`${filtrati.length} ${cosa}`}
          >
            <Selezione
              etichetta="Censimento"
              nome="censimento"
              vuota="Tutti"
              defaultValue={censimento ?? ""}
              opzioni={CENSIMENTI.map((c) => ({ valore: c, etichetta: NOMI_CENSIMENTO[c].etichetta }))}
            />
            <Selezione
              etichetta="Triage"
              nome="triage"
              vuota="Tutti"
              defaultValue={triage ?? ""}
              opzioni={COLORI_TRIAGE.map((c) => ({ valore: c, etichetta: NOMI_TRIAGE[c].etichetta }))}
            />
          </Filtri>

          <MenuOrdina
            ordinamento={ordinamento}
            ancheSulComputer
            opzioni={[
              { chiave: "aggiornato", verso: "desc", etichetta: "Aggiornati di recente" },
              { chiave: "euromq", verso: "asc", etichetta: "€/mq alla minima più basso" },
              { chiave: "triage", verso: "asc", etichetta: "Triage: prima i verdi" },
              { chiave: "minima", verso: "asc", etichetta: "Offerta minima più bassa" },
              { chiave: "asta", verso: "asc", etichetta: "Asta più vicina" },
            ]}
          />

          <Tabella
            didascalia={`Censimento delle aste: ${filtrati.length} ${cosa}, pagina ${pagina}`}
            colonne={colonne(oggi, torna)}
            righe={righe}
            chiave={(l) => l.id}
            ordinamento={ordinamento}
            collegamento={(l) => `/aste/${l.id}`}
            evidenzia={(l) =>
              l.id === evidenzia
                ? "Appena aggiunto"
                : l.censimento === "nuovo" && l.triage.colore === "verde"
                  ? "Nuovo ed entro il limite: da guardare"
                  : null
            }
            larga
            vuoto={
              vuotoDelTutto ? (
                <Vuoto
                  titolo="Il censimento è vuoto"
                  azione={
                    <Pulsante href="/aste/censimento?rapido=1#inserimento-rapido" icona="piu">
                      Inserisci il primo lotto
                    </Pulsante>
                  }
                >
                  Inserisci i lotti del perimetro dall&apos;inserimento rapido qui sopra: bastano link, indirizzo, mq, base ed esperimento.
                </Vuoto>
              ) : (
                <Vuoto
                  titolo="Nessun lotto con questi filtri"
                  azione={
                    <Pulsante href={senzaFiltri} variante="secondario">
                      Azzera filtri
                    </Pulsante>
                  }
                >
                  Prova a togliere un filtro o a cercare solo una parte dell&apos;indirizzo o del numero di procedura.
                </Vuoto>
              )
            }
            nota={
              <>
                <p>
                  Triage sull&apos;offerta minima: <Segno tono="positivo" /> entro il limite, <Segno tono="attenzione" /> rientra con un ribasso,{" "}
                  <Segno tono="spento" /> servono due o più ribassi. Su fondo grigio il lotto appena aggiunto e i nuovi già entro il limite.
                </p>
                <p>Max e limite veloci: lavori al massimo, senza provvigione d&apos;acquisto; {TESTO_STIMA.toLowerCase()}.</p>
              </>
            }
          />

          <Paginazione pagina={pagina} totale={filtrati.length} perPagina={PER_PAGINA} percorso={PERCORSO} parametri={parametri} cosa={["lotto", "lotti"]} />
        </section>
      </div>
    </>
  );
}
