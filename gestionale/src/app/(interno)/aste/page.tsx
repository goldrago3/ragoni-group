// Lotti vivi: i lotti promossi dal censimento che stiamo seguendo fino alla gara, con le colonne
// del foglio di lavoro (immobile, link, procedura, delegato e custode, mq, occupazione,
// esperimento, offerta minima, offerta max, prezzo limite, termine, data dell'asta, visita entro,
// visita, stato, prossima mossa, quando, nota). L'offerta minima porta il triage (verde entro il
// limite, giallo con un ribasso, grigio con due o più: segno e parola, non solo colore). Sotto,
// la watchlist: i lotti che oggi non reggono, con l'offerta minima e l'esperimento del rientro.
// Filtri e ordine sono nell'indirizzo (GET): la vista si salva e si manda. ?contatto=ID (dalla
// scheda della rubrica) tiene i lotti in cui quella persona è delegato o custode.
import type { Metadata } from "next";
import { adesso, dataIso, formatoOra, giorniTra } from "@/lib/formato";
import { eId } from "@/app/(interno)/rubrica/valori";
import { richiediInterno } from "@/server/contesto";
import { gareDaRegistrare, lottiViviEWatchlist, type LottoConConti } from "@/server/moduli/aste";
import { nomeContatto } from "@/server/moduli/rubrica";
import {
  Assente,
  Avviso,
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
  PARAMETRO_ESITO,
  parametro,
  parametroTra,
  Percentuale,
  Pulsante,
  Sezione,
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
import { NomeImmobile } from "../_parti/NomeImmobile";
import { AvvisoParametri, CellaRientro, LinkAvviso, MenuLotto, MinimaConTriage, PersoneLotto, Procedura, SchedeAste } from "./_parti/parti";
import {
  COLORI_TRIAGE,
  contaPerColore,
  filtraLotti,
  NOMI_FONTE_MAX,
  NOMI_OCCUPAZIONE,
  NOMI_STATO,
  NOMI_TRIAGE,
  ordinale,
  ordinaLotti,
  ORDINI_LOTTI,
  rientroDi,
  STATI_APERTI,
  type OrdineLotti,
} from "./_parti/regole";
import stili from "./aste.module.css";

export const metadata: Metadata = { title: "Lotti vivi" };

const PERCORSO = "/aste";
const FILTRI = ["q", "triage", "stato", "contatto"] as const;

/** Data e, sotto, l'ora: termine e gara hanno sempre un'ora nell'avviso. */
function DataConOra({ valore, oggi, tipo }: { valore: string | null; oggi: string; tipo: "evento" | "scadenza" }) {
  if (!valore) return <Assente />;
  return (
    <span className={stili.procedura}>
      <DataRelativa valore={valore} tipo={tipo} oggi={oggi} />
      <span className={stili.dettaglio}>ore {formatoOra(valore)}</span>
    </span>
  );
}

function colonneVivi(oggi: string, torna: string): Colonna<LottoConConti>[] {
  return [
    {
      chiave: "immobile",
      titolo: "Immobile",
      principale: true,
      cella: (l) => <NomeImmobile beneId={l.beneId} codice={l.codice} nome={l.nome} collegamento={false} />,
    },
    { chiave: "link", titolo: "Link", larghezza: "stretta", telefono: "nascondi", cella: (l) => <LinkAvviso link={l.link} /> },
    { chiave: "procedura", titolo: "Procedura", telefono: "nascondi", cella: (l) => <Procedura lotto={l} /> },
    { chiave: "contatto", titolo: "Contatto", cella: (l) => <PersoneLotto delegato={l.delegato} custode={l.custode} /> },
    { chiave: "mq", titolo: "MQ", tipo: "numero", telefono: "nascondi", cella: (l) => <Superficie mq={l.mq} /> },
    {
      chiave: "occupazione",
      titolo: "Occupazione",
      telefono: "nascondi",
      cella: (l) => (l.occupazione ? NOMI_OCCUPAZIONE[l.occupazione] : <Assente />),
    },
    { chiave: "esperimento", titolo: "Esperimento", tipo: "numero", telefono: "nascondi", cella: (l) => ordinale(l.esperimento) },
    {
      chiave: "minima",
      titolo: "Offerta minima",
      tipo: "numero",
      ordinabile: true,
      primoVerso: "asc",
      cella: (l) => <MinimaConTriage lotto={l} />,
    },
    {
      chiave: "max",
      titolo: "Offerta max",
      tipo: "numero",
      telefono: "nascondi",
      cella: (l) => (
        <span className={stili.minima}>
          <Importo valore={l.offertaMax} decimali={0} />
          {l.fonteMax ? <span className={stili.triageParola}>{NOMI_FONTE_MAX[l.fonteMax]}</span> : null}
        </span>
      ),
    },
    { chiave: "limite", titolo: "Prezzo limite", tipo: "numero", cella: (l) => <Importo valore={l.prezzoLimite} decimali={0} /> },
    {
      chiave: "termine",
      titolo: "Termine offerte",
      ordinabile: true,
      primoVerso: "asc",
      larghezza: "stretta",
      cella: (l) => <DataConOra valore={l.termineOfferte} oggi={oggi} tipo="scadenza" />,
    },
    {
      chiave: "asta",
      titolo: "Data asta",
      ordinabile: true,
      primoVerso: "asc",
      larghezza: "stretta",
      cella: (l) => <DataConOra valore={l.dataAsta} oggi={oggi} tipo="evento" />,
    },
    {
      chiave: "visitaEntro",
      titolo: "Visita entro",
      larghezza: "stretta",
      telefono: "nascondi",
      // Con la visita già fissata la scadenza per chiederla non conta più: resta la data, senza allarmi.
      cella: (l) => (l.visita ? <Data valore={l.visitaEntro} /> : <DataRelativa valore={l.visitaEntro} tipo="scadenza" oggi={oggi} />),
    },
    { chiave: "visita", titolo: "Visita", larghezza: "stretta", cella: (l) => <DataConOra valore={l.visita} oggi={oggi} tipo="evento" /> },
    {
      chiave: "stato",
      titolo: "Stato",
      telefono: "testa",
      larghezza: "stretta",
      cella: (l) => <EtichettaStato tono={NOMI_STATO[l.stato].tono}>{NOMI_STATO[l.stato].etichetta}</EtichettaStato>,
    },
    {
      chiave: "prossima",
      titolo: "Prossima mossa",
      cella: (l) => (l.prossimaMossa ? <span className={stili.prossima}>{l.prossimaMossa}</span> : <Assente />),
    },
    {
      chiave: "quando",
      titolo: "Quando",
      ordinabile: true,
      primoVerso: "asc",
      larghezza: "stretta",
      cella: (l) => <DataRelativa valore={l.quando} tipo="scadenza" oggi={oggi} />,
    },
    {
      chiave: "nota",
      titolo: "Nota",
      telefono: "nascondi",
      cella: (l) => (l.noteMie ? <span className={stili.nota}>{l.noteMie}</span> : <Assente />),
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

function colonneWatchlist(oggi: string, torna: string): Colonna<LottoConConti>[] {
  return [
    {
      chiave: "immobile",
      titolo: "Immobile",
      principale: true,
      cella: (l) => <NomeImmobile beneId={l.beneId} codice={l.codice} nome={l.nome} collegamento={false} />,
    },
    { chiave: "esperimento", titolo: "Esperimento", tipo: "numero", cella: (l) => ordinale(l.esperimento) },
    { chiave: "minima", titolo: "Offerta minima", tipo: "numero", cella: (l) => <MinimaConTriage lotto={l} /> },
    {
      chiave: "soglia",
      titolo: "Rientra sotto",
      tipo: "numero",
      cella: (l) => <Importo valore={l.triage.cifraRientro} decimali={0} />,
    },
    { chiave: "rientro", titolo: "Rientro", cella: (l) => <CellaRientro rientro={rientroDi(l)} /> },
    {
      chiave: "asta",
      titolo: "Data asta",
      larghezza: "stretta",
      cella: (l) => <DataConOra valore={l.dataAsta} oggi={oggi} tipo="evento" />,
    },
    {
      chiave: "prossima",
      titolo: "Prossima mossa",
      cella: (l) => (l.prossimaMossa ? <span className={stili.prossima}>{l.prossimaMossa}</span> : <Assente />),
    },
    {
      chiave: "quando",
      titolo: "Quando",
      larghezza: "stretta",
      cella: (l) => <DataRelativa valore={l.quando} tipo="scadenza" oggi={oggi} />,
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

/** Le righe da far notare: gara passata senza esito, termine per le offerte entro 7 giorni. */
function motivoEvidenza(lotto: LottoConConti, oggi: string, scaduti: ReadonlySet<string>): string | null {
  if (scaduti.has(lotto.id)) return "Gara passata: esito da registrare";
  if (lotto.termineOfferte) {
    const giorni = giorniTra(oggi, lotto.termineOfferte);
    if (giorni >= 0 && giorni <= 7) return "Termine per le offerte entro 7 giorni";
  }
  return null;
}

export default async function PaginaLottiVivi({ searchParams }: { searchParams: Promise<Parametri> }) {
  const utente = await richiediInterno();
  const parametri = await searchParams;
  const ora = adesso();
  const oggi = dataIso(ora);

  const testo = parametro(parametri, "q")?.slice(0, 200);
  const triage = parametroTra(parametri, "triage", COLORI_TRIAGE);
  const stato = parametroTra(parametri, "stato", STATI_APERTI);
  // Dalla scheda della rubrica: i lotti in cui quella persona è delegato o custode.
  const contattoScelto = parametro(parametri, "contatto")?.toLowerCase();
  const contatto = eId(contattoScelto) ? contattoScelto : undefined;
  const ordinamento = leggiOrdinamento(parametri, { percorso: PERCORSO, consentite: ORDINI_LOTTI, predefinito: { chiave: "asta", verso: "asc" } });
  const chiaveOrdine: OrdineLotti = ORDINI_LOTTI.find((o) => o === ordinamento.chiave) ?? "asta";

  const [{ vivi, watchlist, parametri: conti }, nomeDelContatto] = await Promise.all([
    lottiViviEWatchlist(utente, testo, contatto),
    contatto ? nomeContatto(utente, contatto) : null,
  ]);
  const ribasso = conti.aste?.ribasso ?? null;
  const viviFiltrati = ordinaLotti(filtraLotti(vivi, { triage, stato }), chiaveOrdine, ordinamento.verso);
  const watchlistFiltrata = ordinaLotti(filtraLotti(watchlist, { triage, stato }), "triage", "asc");
  const daRegistrare = gareDaRegistrare([...vivi, ...watchlist], ora);
  const scaduti = new Set(daRegistrare.map((l) => l.id));
  const colori = contaPerColore(vivi);

  const togli = (nome: string) => conParametri(PERCORSO, parametri, { [nome]: null, [PARAMETRO_ESITO]: null });
  const attivi: FiltroAttivo[] = [
    ...(testo ? [{ etichetta: `Testo: ${testo}`, rimuovi: togli("q") }] : []),
    ...(triage ? [{ etichetta: `Triage: ${NOMI_TRIAGE[triage].etichetta}`, rimuovi: togli("triage") }] : []),
    ...(stato ? [{ etichetta: `Stato: ${NOMI_STATO[stato].etichetta}`, rimuovi: togli("stato") }] : []),
    ...(contatto ? [{ etichetta: `Delegato o custode: ${nomeDelContatto ?? "persona non trovata"}`, rimuovi: togli("contatto") }] : []),
  ];
  const senzaFiltri = conParametri(PERCORSO, parametri, { ...Object.fromEntries(FILTRI.map((f) => [f, null])), [PARAMETRO_ESITO]: null });
  // Dopo un comando di riga si torna qui, con filtri e ordine com'erano.
  const torna = conParametri(PERCORSO, parametri, { [PARAMETRO_ESITO]: null });
  const conTriage = (colore: string) => conParametri(PERCORSO, {}, { triage: colore });
  const cosa = viviFiltrati.length === 1 ? "lotto vivo" : "lotti vivi";

  return (
    <>
      <IntestazionePagina
        briciole={[{ etichetta: "Aste" }]}
        titolo="Lotti vivi"
        sottotitolo="I lotti promossi dal censimento che seguiamo fino alla gara, e la watchlist di quelli che aspettano un ribasso."
        azioni={
          <Pulsante href="/aste/censimento?rapido=1#inserimento-rapido" variante="secondario" icona="piu">
            Inserimento rapido
          </Pulsante>
        }
        azionePrincipale={
          <Pulsante href="/aste/nuovo" icona="piu">
            Nuovo lotto
          </Pulsante>
        }
      >
        <SchedeAste attiva={PERCORSO} />
      </IntestazionePagina>

      <div className={stili.pagina}>
        <MessaggioFlash parametri={parametri} />
        <AvvisoParametri parametri={conti} />

        {daRegistrare.length > 0 ? (
          <Avviso
            tipo="attenzione"
            titolo={daRegistrare.length === 1 ? "Una gara è passata senza esito" : `${daRegistrare.length} gare sono passate senza esito`}
            azioni={
              <Pulsante href="/aste/esiti#da-registrare" variante="secondario" dimensione="piccolo">
                Registra gli esiti
              </Pulsante>
            }
          >
            {daRegistrare.map((l) => l.codice).join(", ")}: registra com&apos;è finita, così il lotto passa all&apos;archivio o all&apos;esperimento dopo.
          </Avviso>
        ) : null}

        <GruppoKpi etichetta="I lotti vivi per triage">
          <Kpi
            etichetta="Entro il limite"
            valore={<Numero valore={colori.verde} />}
            tono={colori.verde > 0 ? "positivo" : "neutro"}
            nota="L'offerta minima sta nel nostro prezzo limite"
            href={conTriage("verde")}
          />
          <Kpi
            etichetta="Con un ribasso"
            valore={<Numero valore={colori.giallo} />}
            tono={colori.giallo > 0 ? "attenzione" : "neutro"}
            nota={ribasso !== null ? <>Rientrano dopo un ribasso del <Percentuale frazione={ribasso} decimali={2} minimiDecimali={0} /></> : "Manca il ribasso dei parametri"}
            href={conTriage("giallo")}
          />
          <Kpi
            etichetta="Servono più ribassi"
            valore={<Numero valore={colori.grigio} />}
            nota={colori.nd > 0 ? `${colori.nd} senza i conti (manca il prezzo limite o l'offerta minima)` : "Due o più aste deserte"}
            href={conTriage("grigio")}
          />
          <Kpi etichetta="In watchlist" valore={<Numero valore={watchlist.length} />} nota="Aspettano il ribasso" href="#watchlist" />
        </GruppoKpi>

        <section aria-labelledby="titolo-vivi" className={stili.pagina}>
          <h2 id="titolo-vivi" className="solo-lettori">
            Elenco dei lotti vivi
          </h2>
          <Filtri
            azione={PERCORSO}
            etichetta="Filtra i lotti vivi"
            ricerca={{ etichetta: "Cerca per indirizzo, codice o RGE", valore: testo, segnaposto: "Indirizzo, codice (AS-010) o RGE (123/2024)" }}
            attivi={attivi}
            azzera={senzaFiltri}
            conservati={{ ordina: parametro(parametri, "ordina"), verso: parametro(parametri, "verso"), contatto }}
            risultati={`${viviFiltrati.length} ${cosa}`}
          >
            <Selezione
              etichetta="Triage"
              nome="triage"
              vuota="Tutti"
              defaultValue={triage ?? ""}
              opzioni={COLORI_TRIAGE.map((c) => ({ valore: c, etichetta: NOMI_TRIAGE[c].etichetta }))}
            />
            <Selezione
              etichetta="Stato"
              nome="stato"
              vuota="Tutti"
              defaultValue={stato ?? ""}
              opzioni={STATI_APERTI.map((s) => ({ valore: s, etichetta: NOMI_STATO[s].etichetta }))}
            />
          </Filtri>

          <MenuOrdina
            ordinamento={ordinamento}
            ancheSulComputer
            opzioni={[
              { chiave: "asta", verso: "asc", etichetta: "Asta più vicina" },
              { chiave: "termine", verso: "asc", etichetta: "Termine per le offerte più vicino" },
              { chiave: "triage", verso: "asc", etichetta: "Triage: prima i verdi" },
              { chiave: "minima", verso: "asc", etichetta: "Offerta minima più bassa" },
              { chiave: "quando", verso: "asc", etichetta: "Prossime mosse prima" },
              { chiave: "aggiornato", verso: "desc", etichetta: "Aggiornati di recente" },
            ]}
          />

          <Tabella
            didascalia={`Lotti vivi: ${viviFiltrati.length} ${cosa}`}
            colonne={colonneVivi(oggi, torna)}
            righe={viviFiltrati}
            chiave={(l) => l.id}
            ordinamento={ordinamento}
            collegamento={(l) => `/aste/${l.id}`}
            evidenzia={(l) => motivoEvidenza(l, oggi, scaduti)}
            larga
            vuoto={
              vivi.length === 0 && !testo ? (
                <Vuoto
                  titolo="Nessun lotto vivo"
                  azione={
                    <Pulsante href="/aste/censimento" icona="aste">
                      Apri il censimento
                    </Pulsante>
                  }
                >
                  Un lotto diventa vivo quando lo promuovi dal censimento, o quando lo aggiungi già tra i vivi con «Nuovo lotto».
                </Vuoto>
              ) : (
                <Vuoto
                  titolo="Nessun lotto vivo con questi filtri"
                  azione={
                    <Pulsante href={senzaFiltri} variante="secondario">
                      Azzera filtri
                    </Pulsante>
                  }
                >
                  Prova a togliere un filtro o a cercare solo una parte dell&apos;indirizzo. Scartati e chiusi sono nel censimento.
                </Vuoto>
              )
            }
            nota={
              <>
                <p>
                  Offerta minima rispetto al nostro prezzo limite: <Segno tono="positivo" /> entro il limite, <Segno tono="attenzione" /> rientra con un
                  ribasso, <Segno tono="spento" /> servono due o più ribassi; sotto il numero, il giudizio in parole.
                </p>
                <p>Su fondo grigio le gare passate senza esito e i termini per le offerte entro 7 giorni.</p>
                <p>Offerta max e prezzo limite vengono dal max veloce o dal Calcolo ROI: {TESTO_STIMA.toLowerCase()}.</p>
              </>
            }
          />
        </section>

        <Sezione
          id="watchlist"
          titolo="Watchlist"
          descrizione="I lotti che oggi non reggono: sotto quale cifra deve scendere l'offerta minima e a quale esperimento ci arriva, se le aste vanno deserte."
        >
          <Tabella
            larga
            didascalia={`Watchlist: ${watchlistFiltrata.length} lotti`}
            colonne={colonneWatchlist(oggi, torna)}
            righe={watchlistFiltrata}
            chiave={(l) => l.id}
            collegamento={(l) => `/aste/${l.id}`}
            evidenzia={(l) => (scaduti.has(l.id) ? "Gara passata: esito da registrare" : l.triage.colore === "verde" ? "Già entro il limite: da promuovere" : null)}
            vuoto={
              <Vuoto titolo={watchlist.length === 0 ? "La watchlist è vuota" : "Nessun lotto in watchlist con questi filtri"} livello={3} compatto>
                Ci vanno i lotti che oggi non reggono: dal menu di un lotto, «Sposta in watchlist». Restano nel calendario con gara e prossima mossa.
              </Vuoto>
            }
            nota={
              <p>
                «Rientra sotto» è il nostro prezzo limite: l&apos;offerta minima deve scendere fin lì. Il rientro conta i ribassi dei parametri in vigore
                {ribasso !== null ? (
                  <>
                    {" "}
                    (<Percentuale frazione={ribasso} decimali={2} minimiDecimali={0} /> a ogni asta deserta)
                  </>
                ) : null}
                : {TESTO_STIMA.toLowerCase()}.
              </p>
            }
          />
        </Sezione>
      </div>
    </>
  );
}
