// CAMPIONARIO dei componenti di src/ui, con dati inventati. Solo in sviluppo (o con GESTIONALE_KIT=1).
// ?ruolo=socio o ?ruolo=collaboratore mostra il menu come lo vede quel ruolo.
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import {
  AreaTesto,
  Avviso,
  BarraAvanzamento,
  Campo,
  CampoData,
  CampoImporto,
  CampoNumero,
  CaricaFile,
  Casella,
  classi,
  Colonne,
  conParametri,
  Data,
  DataRelativa,
  Dato,
  Dialogo,
  ElencoDati,
  EtichettaBozza,
  EtichettaStato,
  EtichettaStima,
  Fila,
  Filtri,
  Galleria,
  GraficoBarre,
  GrigliaCampi,
  Gruppo,
  GruppoKpi,
  Guscio,
  Importo,
  IntestazionePagina,
  Interruttore,
  Kpi,
  leggiOrdinamento,
  MenuAzioni,
  NOMI_RUOLI,
  Numero,
  Paginazione,
  paginaDa,
  parametroTra,
  Percentuale,
  Pila,
  Pulsante,
  Riquadro,
  Scelta,
  Schede,
  Segno,
  Selezione,
  SeparatoreAzioni,
  Sezione,
  Sparkline,
  Superficie,
  Tabella,
  VoceAzione,
  Vuoto,
  type Colonna,
  type Flash,
  type Parametri,
  type Tono,
} from "@/ui";
import { MessaggioFlash } from "@/ui/server";
import { formatoMeseBreve, maiuscolaIniziale, formatoMese } from "@/lib/formato";
import { esciDiProva } from "./azioni";
import { CASSA_MENSILE, giorno, LOTTI, MARGINI_OPERAZIONI, SALDI_CASSA, STATI_ASTA, type LottoAsta } from "./dati";
import stili from "./kit.module.css";

export const metadata: Metadata = { title: "Componenti" };

const PERCORSO = "/kit";

const UTENTI = {
  amministratore: "Giulia Serra",
  socio: "Marco Atzeni",
  collaboratore: "Luca Pisano",
} as const;

const MESSAGGI: Record<string, Flash> = {
  prova: { tipo: "successo", testo: "Offerta su AS-010 salvata.", dettaglio: "Il messaggio compare una volta sola: ricaricando la pagina sparisce." },
};

const INDICE = [
  ["modelli", "Pagine modello"],
  ["caratteri", "Caratteri e colori"],
  ["comandi", "Pulsanti e comandi"],
  ["stati", "Stati"],
  ["numeri", "Numeri e date"],
  ["indicatori", "Indicatori"],
  ["tabelle", "Tabelle"],
  ["filtri", "Filtri"],
  ["moduli", "Moduli"],
  ["avvisi", "Avvisi"],
  ["grafici", "Grafici"],
  ["foto", "Foto e file"],
  ["navigazione", "Schede e pagine"],
] as const;

const STATI_ESEMPIO: { gruppo: string; stati: [string, Tono][] }[] = [
  {
    gruppo: "Pipeline",
    stati: [
      ["Nuovo", "neutro"],
      ["Da visitare", "neutro"],
      ["Offerta fatta", "attenzione"],
      ["In trattativa", "attenzione"],
      ["Acquistato", "positivo"],
      ["Scartato", "spento"],
    ],
  },
  {
    gruppo: "Aste",
    stati: [
      ["Da studiare", "neutro"],
      ["Offerta depositata", "attenzione"],
      ["Aggiudicata", "positivo"],
      ["Persa", "negativo"],
      ["Deserta", "spento"],
    ],
  },
  {
    gruppo: "Operazioni",
    stati: [
      ["In corso", "neutro"],
      ["Lavori in ritardo", "attenzione"],
      ["Venduta", "positivo"],
      ["Sotto target", "negativo"],
      ["Chiusa", "spento"],
    ],
  },
  {
    gruppo: "Fatture",
    stati: [
      ["Da inviare", "neutro"],
      ["In attesa di SDI", "attenzione"],
      ["Consegnata", "positivo"],
      ["Pagata", "positivo"],
      ["Scartata da SDI", "negativo"],
      ["Scaduta", "negativo"],
    ],
  },
];

const COLONNE_LOTTI: Colonna<LottoAsta>[] = [
  {
    chiave: "lotto",
    titolo: "Lotto",
    principale: true,
    larghezza: "larga",
    cella: (lotto) => (
      <>
        {lotto.indirizzo}
        <span className={stili.sotto}>
          {lotto.codice}, {lotto.procedura}
        </span>
      </>
    ),
  },
  {
    chiave: "stato",
    titolo: "Stato",
    telefono: "testa",
    cella: (lotto) => <EtichettaStato tono={STATI_ASTA[lotto.stato].tono}>{STATI_ASTA[lotto.stato].etichetta}</EtichettaStato>,
  },
  { chiave: "data", titolo: "Asta", ordinabile: true, primoVerso: "asc", larghezza: "stretta", cella: (lotto) => <DataRelativa valore={lotto.dataAsta} tipo="scadenza" /> },
  { chiave: "base", titolo: "Prezzo base", tipo: "numero", ordinabile: true, cella: (lotto) => <Importo valore={lotto.base} decimali={0} /> },
  { chiave: "minima", titolo: "Offerta minima", tipo: "numero", telefono: "nascondi", cella: (lotto) => <Importo valore={lotto.minima} decimali={0} /> },
  {
    chiave: "max",
    titolo: "Nostro max",
    tipo: "numero",
    cella: (lotto) => (
      <Importo valore={lotto.nostroMax} decimali={0} tono={lotto.nostroMax !== null && lotto.nostroMax < lotto.minima ? "negativo" : undefined} />
    ),
  },
  {
    chiave: "azioni",
    titolo: <span className="solo-lettori">Azioni</span>,
    etichetta: "Azioni",
    tipo: "azioni",
    cella: (lotto) => (
      <MenuAzioni etichetta={`Azioni sul lotto ${lotto.codice}`} soloIcona>
        <VoceAzione href="/kit/scheda" icona="matita">
          Apri la scheda
        </VoceAzione>
        <VoceAzione href="/kit/foto/4" scarica icona="scarica">
          Scarica la perizia
        </VoceAzione>
      </MenuAzioni>
    ),
  },
];

type RigaCassa = { voce: string; valori: number[] };
const RIGHE_CASSA: RigaCassa[] = [
  { voce: "Entrate", valori: CASSA_MENSILE.map((mese) => Math.max(mese.valore, 0) + 18_000) },
  { voce: "Uscite", valori: CASSA_MENSILE.map((mese) => -(Math.max(-mese.valore, 0) + 18_000)) },
  { voce: "Saldo del mese", valori: CASSA_MENSILE.map((mese) => mese.valore) },
];
const COLONNE_CASSA: Colonna<RigaCassa>[] = [
  { chiave: "voce", titolo: "Voce", principale: true, larghezza: "stretta", cella: (riga) => riga.voce },
  ...CASSA_MENSILE.map(
    (mese, indice): Colonna<RigaCassa> => ({
      chiave: mese.mese,
      titolo: maiuscolaIniziale(formatoMeseBreve(mese.mese)),
      etichetta: maiuscolaIniziale(formatoMese(mese.mese)),
      tipo: "numero",
      cella: (riga) => <Importo valore={riga.valori[indice]} decimali={0} />,
    }),
  ),
];

export default async function Campionario({ searchParams }: { searchParams: Promise<Parametri> }) {
  // Il campionario non esiste in produzione (a meno di GESTIONALE_KIT=1).
  if (process.env.NODE_ENV === "production" && process.env.GESTIONALE_KIT !== "1") notFound();

  const parametri = await searchParams;
  const ruolo = parametroTra(parametri, "ruolo", ["amministratore", "socio", "collaboratore"] as const, "amministratore");
  const ordinamento = leggiOrdinamento(parametri, { percorso: PERCORSO, consentite: ["data", "base"], predefinito: { chiave: "data", verso: "asc" } });
  const lotti = [...LOTTI].sort(
    (a, b) => (ordinamento.chiave === "base" ? a.base - b.base : a.dataAsta.localeCompare(b.dataAsta)) * (ordinamento.verso === "asc" ? 1 : -1),
  );
  const paginaEsempio = paginaDa(parametri, "esempio");

  return (
    <Guscio
      utente={{ nome: UTENTI[ruolo], ruolo }}
      esci={esciDiProva}
      alias={{ "/kit": "/" }}
      ambiente="Campionario: dati inventati"
      avvisi={
        <Avviso variante="striscia" tipo="attenzione" titolo="Parametri di esempio.">
          I conti usano valori di prova, non quelli approvati dai soci.
        </Avviso>
      }
    >
      <IntestazionePagina
        briciole={[{ etichetta: "Sviluppo", href: PERCORSO }]}
        sopratitolo={
          <>
            <EtichettaBozza />
            <span className="grigio">Menu visto da: {NOMI_RUOLI[ruolo].toLowerCase()}</span>
          </>
        }
        titolo="Campionario"
        sottotitolo="I componenti del gestionale con dati inventati, e tre pagine modello da copiare. Questa pagina non esiste in produzione."
        azioni={
          <MenuAzioni etichetta="Vedi il menu come">
            {(["amministratore", "socio", "collaboratore"] as const).map((nome) => (
              <VoceAzione key={nome} href={conParametri(PERCORSO, parametri, { ruolo: nome === "amministratore" ? null : nome })}>
                {NOMI_RUOLI[nome]}
              </VoceAzione>
            ))}
          </MenuAzioni>
        }
        azionePrincipale={
          <Pulsante href="/kit/modulo" icona="piu">
            Nuovo immobile
          </Pulsante>
        }
      >
        <nav aria-label="Indice del campionario" className={stili.indice}>
          <ul>
            {INDICE.map(([ancora, nome]) => (
              <li key={ancora}>
                <a href={`#${ancora}`}>{nome}</a>
              </li>
            ))}
          </ul>
        </nav>
      </IntestazionePagina>

      <Pila spazio="sezioni">
        <MessaggioFlash parametri={parametri} messaggi={MESSAGGI} />

        {/* ---------- Pagine modello ---------- */}
        <Sezione id="modelli" titolo="Pagine modello" descrizione="Pagine complete da copiare per i moduli: cambiano dati e colonne, restano struttura e componenti.">
          <Colonne schema="1-1-1" stessaAltezza>
            <Riquadro titolo="Elenco con filtri" piede={<Link href="/kit/pipeline">Apri la pipeline</Link>}>
              <p className={stili.descrizione}>Filtri GET, etichette dei filtri attivi, ordinamento, prezzi giudicati dai conti, riga evidenziata, paginazione.</p>
            </Riquadro>
            <Riquadro titolo="Scheda di dettaglio" piede={<Link href="/kit/scheda">Apri la scheda ML-031</Link>}>
              <p className={stili.descrizione}>Schede come collegamenti, indicatori, dati, conto economico stimato, scadenze, documenti, cronologia.</p>
            </Riquadro>
            <Riquadro titolo="Modulo di inserimento" piede={<Link href="/kit/modulo">Apri il modulo</Link>}>
              <p className={stili.descrizione}>Gruppi di campi, errori dal server con riepilogo, comandi fissi in fondo, foto dal telefono.</p>
            </Riquadro>
          </Colonne>
          <p className={stili.riga}>
            Area riservata: <Link href="/kit/area">investitore in italiano</Link>, <Link href="/kit/area?lingua=en&ruolo=cliente">cliente in inglese</Link>.
          </p>
        </Sezione>

        {/* ---------- Caratteri e colori ---------- */}
        <Sezione id="caratteri" titolo="Caratteri e colori" descrizione="Gli stessi del sito: Bodoni Moda per i titoli, Hanken Grotesk per i testi e le cifre, Cormorant Garamond per il marchio.">
          <Colonne schema="1-1">
            <dl className={stili.campioni} aria-label="Scala dei caratteri">
              <div>
                <dt>Titolo della pagina: Bodoni Moda, da 30 a 42 px</dt>
                <dd className="titolo-1">Via Esempio 12</dd>
              </div>
              <div>
                <dt>Titolo di sezione: da 21 a 25 px</dt>
                <dd className="titolo-2">Conto economico stimato</dd>
              </div>
              <div>
                <dt>Titolo di riquadro: 19 px</dt>
                <dd className="titolo-3">Prossime scadenze</dd>
              </div>
              <div>
                <dt>Testo: Hanken Grotesk, 15 px</dt>
                <dd className="prosa">
                  Le note dei sopralluoghi, le descrizioni, gli avvisi. Righe di 68 caratteri al massimo: si leggono senza perdere il filo.
                </dd>
              </div>
              <div>
                <dt>Testo secondario: 13 px, grigio</dt>
                <dd className="piccolo grigio">Date, fonti, spiegazioni sotto i numeri.</dd>
              </div>
              <div>
                <dt>Cifre tabellari, allineate a destra</dt>
                <dd className={stili.cifre}>
                  <span>1.234,56 €</span>
                  <span>98.700,00 €</span>
                  <span>−12.450,00 €</span>
                </dd>
              </div>
              <div>
                <dt>Marchio: Cormorant Garamond spaziato</dt>
                <dd className={classi("marchio", stili.marchioGrande)}>RAGONI GROUP</dd>
              </div>
            </dl>
            <div>
              <h3 className={stili.sottotitolo}>Colori del sito</h3>
              <p className={stili.spiegazione}>Bianco e nero; il grigio per il testo secondario, la carta per le righe evidenziate.</p>
              <ul className={stili.palette}>
                {(
                  [
                    ["nero", "Nero", "Testo, filetti di struttura, pulsanti principali", "000000"],
                    ["grigio", "Grigio", "Testo secondario: 6,7:1 sul bianco", "5c5c5c"],
                    ["grigioChiaro", "Grigio chiaro", "Filetti tra le righe, mai testo", "d6d6d6"],
                    ["carta", "Carta", "Righe evidenziate, passaggio del mouse", "f3f3f1"],
                  ] as const
                ).map(([classe, nome, uso, codice]) => (
                  <li key={nome}>
                    <svg width="28" height="28" aria-hidden="true" focusable="false" className={classi(stili.campione, stili[classe])}>
                      <rect x="0.5" y="0.5" width="27" height="27" />
                    </svg>
                    <span className={stili.nomeColore}>
                      <strong>{nome}</strong>
                      <span className="grigio piccolo">{uso}</span>
                    </span>
                    <span className={stili.codiceColore}>#{codice}</span>
                  </li>
                ))}
              </ul>
              <h3 className={stili.sottotitolo}>Palette semantica</h3>
              <p className={stili.spiegazione}>Solo testo, filetti e piccoli segni, mai campiture. Ogni tono ha un segno di forma diversa e una parola.</p>
              <ul className={stili.toni}>
                {(
                  [
                    ["positivo", "In target, reggono", "verde #1e6b3c"],
                    ["attenzione", "Borderline, da attenzionare", "ambra #9a5b00"],
                    ["negativo", "Sotto target, errore, scaduto", "rosso #b42318"],
                    ["spento", "Non disponibile, chiuso senza esito", "grigio #5c5c5c"],
                    ["neutro", "In corso, nessun giudizio", "nero"],
                  ] as const satisfies readonly (readonly [Tono, string, string])[]
                ).map(([tono, significato, colore]) => (
                  <li key={tono}>
                    <EtichettaStato tono={tono}>{significato}</EtichettaStato>
                    <span className={stili.codiceColore}>{colore}</span>
                  </li>
                ))}
              </ul>
            </div>
          </Colonne>
        </Sezione>

        {/* ---------- Pulsanti e comandi ---------- */}
        <Sezione id="comandi" titolo="Pulsanti e comandi" descrizione="Uno solo principale per pagina. Il testo dice che cosa succede: «Salva immobile», non «Invia».">
          <Pila spazio="largo">
            <Fila>
              <Pulsante icona="piu">Nuovo immobile</Pulsante>
              <Pulsante variante="secondario" icona="matita">
                Modifica
              </Pulsante>
              <Pulsante variante="filo">Annulla</Pulsante>
              <Pulsante variante="pericolo">Elimina offerta</Pulsante>
              <Pulsante disabled>Salvataggio…</Pulsante>
            </Fila>
            <Fila>
              <Pulsante dimensione="piccolo" icona="scarica" variante="secondario">
                Scarica PDF
              </Pulsante>
              <Pulsante dimensione="piccolo" variante="filo" href="/kit/scheda">
                Vedi la scheda
              </Pulsante>
              <Pulsante dimensione="piccolo" href="/kit/pipeline" icona="destra" iconaDopo>
                Vai alla pipeline
              </Pulsante>
            </Fila>
            <Fila>
              <MenuAzioni>
                <VoceAzione href="/kit/modulo" icona="piu">
                  Duplica
                </VoceAzione>
                <VoceAzione href="/kit/foto/4" scarica icona="scarica">
                  Scarica la scheda
                </VoceAzione>
                <SeparatoreAzioni />
                <VoceAzione type="button" pericolo>
                  Elimina
                </VoceAzione>
              </MenuAzioni>
              <MenuAzioni etichetta="Altre azioni sulla riga" soloIcona allinea="sinistra">
                <VoceAzione href="/kit/scheda">Apri</VoceAzione>
              </MenuAzioni>
              <Dialogo
                titolo="Registrare l'offerta su AS-010?"
                descrizione="L'offerta si deposita in cancelleria entro le 12 del giorno prima dell'asta."
                apri={{ etichetta: "Apri un dialogo", variante: "secondario" }}
                azioni={
                  <Pulsante type="submit" form="dialogo-prova">
                    Registra offerta
                  </Pulsante>
                }
              >
                <form id="dialogo-prova" action="/kit" method="get">
                  <input type="hidden" name="esito" value="prova" />
                  <GrigliaCampi>
                    <CampoImporto etichetta="Importo dell'offerta" nome="offerta" larghezza="meta" defaultValue="88.500" decimali={false} />
                    <CampoData etichetta="Data del deposito" nome="deposito" larghezza="meta" defaultValue={giorno(2)} />
                  </GrigliaCampi>
                </form>
              </Dialogo>
            </Fila>
          </Pila>
        </Sezione>

        {/* ---------- Stati ---------- */}
        <Sezione id="stati" titolo="Stati" descrizione="Testo nero e segno colorato: si leggono anche in bianco e nero.">
          <ElencoDati>
            {STATI_ESEMPIO.map((gruppo) => (
              <Dato key={gruppo.gruppo} termine={gruppo.gruppo}>
                <Fila spazio="medio">
                  {gruppo.stati.map(([nome, tono]) => (
                    <EtichettaStato key={nome} tono={tono}>
                      {nome}
                    </EtichettaStato>
                  ))}
                </Fila>
              </Dato>
            ))}
            <Dato termine="Etichette fisse">
              <Fila spazio="medio">
                <EtichettaStima />
                <EtichettaBozza />
              </Fila>
            </Dato>
          </ElencoDati>
        </Sezione>

        {/* ---------- Numeri e date ---------- */}
        <Sezione id="numeri" titolo="Numeri e date" descrizione="Euro all'italiana con cifre tabellari, meno tipografico, date nel fuso di Roma.">
          <Colonne schema="1-1">
            <ElencoDati etichetta="Importi">
              <Dato termine="Prezzo entro il max" numero nota="Max 172.000 €, limite 181.000 €">
                <Importo valore={168_000} decimali={0} soglie={{ obiettivo: 172_000, limite: 181_000, meglio: "basso" }} />
              </Dato>
              <Dato termine="Tra max e limite" numero>
                <Importo valore={176_500} decimali={0} soglie={{ obiettivo: 172_000, limite: 181_000, meglio: "basso" }} />
              </Dato>
              <Dato termine="Oltre il limite" numero>
                <Importo valore={189_000} decimali={0} soglie={{ obiettivo: 172_000, limite: 181_000, meglio: "basso" }} />
              </Dato>
              <Dato termine="Prezzo max non calcolato" numero>
                <Importo valore={null} />
              </Dato>
              <Dato termine="Scostamento dal preventivo" numero>
                <Importo valore={1_240.5} segno />
              </Dato>
              <Dato termine="Movimento in uscita" numero>
                <Importo valore={-850} />
              </Dato>
              <Dato termine="Prezzo al metro quadro" numero>
                <Importo valore={2_223.53} alMq />
              </Dato>
              <Dato termine="ROI annualizzato" numero nota="Obiettivo 25%, minimo 15%">
                <Fila spazio="medio" allinea="fine">
                  <Percentuale frazione={0.274} decimali={1} soglie={{ obiettivo: 0.25, limite: 0.15, meglio: "alto" }} />
                  <Percentuale frazione={0.182} decimali={1} soglie={{ obiettivo: 0.25, limite: 0.15, meglio: "alto" }} />
                  <Percentuale frazione={0.096} decimali={1} soglie={{ obiettivo: 0.25, limite: 0.15, meglio: "alto" }} />
                </Fila>
              </Dato>
              <Dato termine="Conteggi" numero>
                <Fila spazio="medio" allinea="fine">
                  <Numero valore={12} unita="lotti" />
                  <Superficie mq={85} />
                </Fila>
              </Dato>
            </ElencoDati>
            <ElencoDati etichetta="Date">
              <Dato termine="Data" numero>
                <Data valore={giorno(0)} />
              </Dato>
              <Dato termine="Estesa" numero>
                <Data valore={giorno(0)} formato="estesa" />
              </Dato>
              <Dato termine="Giorno" numero>
                <Data valore={giorno(1)} formato="giorno" />
              </Dato>
              <Dato termine="Con l'ora" numero>
                <Data valore="2026-12-07T17:30:00Z" formato="data-ora" />
              </Dato>
              <Dato termine="Scadenza lontana" numero>
                <DataRelativa valore={giorno(18)} tipo="scadenza" />
              </Dato>
              <Dato termine="Scadenza vicina" numero>
                <DataRelativa valore={giorno(3)} tipo="scadenza" />
              </Dato>
              <Dato termine="Scade oggi" numero>
                <DataRelativa valore={giorno(0)} tipo="scadenza" />
              </Dato>
              <Dato termine="Scaduta" numero>
                <DataRelativa valore={giorno(-2)} tipo="scadenza" />
              </Dato>
              <Dato termine="Evento passato" numero>
                <DataRelativa valore={giorno(-23)} />
              </Dato>
            </ElencoDati>
          </Colonne>
        </Sezione>

        {/* ---------- Indicatori ---------- */}
        <Sezione id="indicatori" titolo="Indicatori" descrizione="Un numero grande, che cosa misura, il riferimento. Il giudizio ha sempre una parola.">
          <GruppoKpi etichetta="Indicatori di esempio">
            <Kpi
              etichetta="Cassa disponibile"
              valore={<Importo valore={86_400} decimali={0} />}
              nota="Al 30 novembre, tutti i conti"
              andamento={<Sparkline valori={SALDI_CASSA} etichetta="Saldo di cassa negli ultimi 12 mesi: da 41.000 € a 86.400 €" />}
            />
            <Kpi etichetta="Capitale investito" valore={<Importo valore={412_000} decimali={0} />} nota="In 5 operazioni aperte" />
            <Kpi etichetta="ROI medio annualizzato" valore={<Percentuale frazione={0.198} decimali={1} />} tono="attenzione" giudizio="sotto l'obiettivo del 25%" nota="Operazioni chiuse nel 2026" />
            <Kpi etichetta="Imposte dell'anno" valore={<Importo valore={23_850} decimali={0} />} nota="IRES e IRAP" stima />
            <Kpi etichetta="Aste nei prossimi 7 giorni" valore={<Numero valore={2} />} tono="negativo" giudizio="1 offerta da depositare" href="#tabelle" />
            <Kpi etichetta="Lavori in ritardo" valore={<Numero valore={0} />} tono="positivo" giudizio="tutti nei tempi" />
          </GruppoKpi>
        </Sezione>

        {/* ---------- Tabelle ---------- */}
        <Sezione
          id="tabelle"
          titolo="Tabelle"
          descrizione="Ordinamento con collegamenti, riga evidenziata, azioni sulla riga. Sul telefono le righe diventano schede, oppure la tabella scorre con la prima colonna ferma."
        >
          <Pila spazio="largo">
            <Tabella
              didascalia="Lotti all'asta seguiti, ordinati per data dell'asta"
              mostraDidascalia
              colonne={COLONNE_LOTTI}
              righe={lotti}
              chiave={(lotto) => lotto.codice}
              ordinamento={ordinamento}
              collegamento={() => "/kit/scheda"}
              evidenzia={(lotto) => lotto.codice === "AS-010" && "offerta da depositare entro domani"}
              totali={{ base: <Importo valore={LOTTI.reduce((somma, lotto) => somma + lotto.base, 0)} decimali={0} /> }}
              etichettaTotali="Totale basi d'asta"
              nota={
                <p>
                  In evidenza il lotto con l&apos;offerta da depositare. <Segno tono="negativo" /> Nostro max sotto l&apos;offerta minima: non si partecipa.
                </p>
              }
            />
            <Tabella
              didascalia="Cassa per mese, in euro"
              mostraDidascalia
              colonne={COLONNE_CASSA}
              righe={RIGHE_CASSA}
              chiave={(riga) => riga.voce}
              suTelefono="scorri"
              larga
              densa
            />
            <Tabella didascalia="Tabella senza righe" colonne={COLONNE_LOTTI} righe={[]} chiave={(lotto) => lotto.codice} vuoto={<Vuoto titolo="Nessun lotto seguito" compatto livello={3} azione={<Pulsante href="/aste/censimento" variante="secondario">Apri il censimento</Pulsante>}>I lotti si aggiungono dal censimento delle aste.</Vuoto>} />
          </Pila>
        </Sezione>

        {/* ---------- Filtri ---------- */}
        <Sezione id="filtri" titolo="Filtri" descrizione="Modulo GET: l'indirizzo dice sempre che cosa si sta guardando. Sul telefono i campi si aprono con «Filtri».">
          <Filtri
            azione={PERCORSO}
            etichetta="Filtri di esempio"
            ricerca={{ etichetta: "Cerca nei lotti", segnaposto: "Indirizzo, procedura o codice" }}
            attivi={[
              { etichetta: "Tribunale: Cagliari", rimuovi: `${PERCORSO}#filtri` },
              { etichetta: "Asta entro 30 giorni", rimuovi: `${PERCORSO}#filtri` },
            ]}
            azzera={`${PERCORSO}#filtri`}
            risultati="5 lotti"
          >
            <Selezione etichetta="Tribunale" nome="tribunale" vuota="Tutti" opzioni={[{ valore: "cagliari", etichetta: "Cagliari" }, { valore: "oristano", etichetta: "Oristano" }]} defaultValue="cagliari" />
            <Selezione etichetta="Stato" nome="stato" vuota="Tutti gli stati" opzioni={Object.entries(STATI_ASTA).map(([valore, stato]) => ({ valore, etichetta: stato.etichetta }))} />
            <CampoData etichetta="Asta entro il" nome="entro" />
          </Filtri>
        </Sezione>

        {/* ---------- Moduli ---------- */}
        <Sezione id="moduli" titolo="Moduli" descrizione="Linea sotto come sul sito, testo a 16 px, errori con il triangolo e la spiegazione. Si segnano i campi facoltativi.">
          <form action={PERCORSO} method="get" className={stili.modulo}>
            <Pila spazio="sezioni">
              <Gruppo legenda="Campi di testo e numeri" descrizione="I numeri si scrivono all'italiana: 185.000 o 12,5.">
                <GrigliaCampi>
                  <Campo etichetta="Indirizzo" nome="indirizzo" larghezza="due-terzi" defaultValue="Via Esempio 12" aiuto="Via e numero civico, come nell'annuncio." />
                  <Selezione
                    etichetta="Zona"
                    nome="zona"
                    larghezza="terzo"
                    opzioni={[
                      { gruppo: "Cagliari", opzioni: ["Marina", "Castello", "Stampace", "Villanova"].map((zona) => ({ valore: zona, etichetta: zona })) },
                      { gruppo: "Hinterland", opzioni: ["Quartu Sant'Elena", "Selargius"].map((zona) => ({ valore: zona, etichetta: zona })) },
                    ]}
                  />
                  <CampoImporto etichetta="Prezzo richiesto" nome="prezzo" larghezza="terzo" defaultValue="189.000" decimali={false} />
                  <CampoNumero etichetta="Superficie" nome="superficie" larghezza="terzo" suffisso="m²" defaultValue="85" decimali={false} />
                  <CampoNumero etichetta="Rendita catastale" nome="rendita" larghezza="terzo" suffisso="€" defaultValue="abc" errore="Scrivi un importo in euro, per esempio 1.032,91." />
                  <Campo etichetta="Email del referente" nome="email" tipo="email" larghezza="meta" placeholder="nome@agenzia.it" facoltativo />
                  <Campo etichetta="Codice" nome="codice" larghezza="quarto" defaultValue="ML-031" disabled aiuto="Lo assegna il gestionale." />
                  <CampoData etichetta="Data del sopralluogo" nome="sopralluogo" larghezza="quarto" defaultValue={giorno(2)} />
                  <AreaTesto etichetta="Note" nome="note" defaultValue="Infissi originali, impianto elettrico da rifare." facoltativo />
                </GrigliaCampi>
              </Gruppo>
              <Gruppo legenda="Scelte">
                <GrigliaCampi>
                  <Scelta
                    legenda="Canale"
                    nome="canale"
                    valore="mercato"
                    inRiga
                    opzioni={[
                      { valore: "mercato", etichetta: "Mercato libero" },
                      { valore: "asta", etichetta: "Asta giudiziaria" },
                      { valore: "privata", etichetta: "Trattativa privata" },
                    ]}
                  />
                  <Scelta
                    legenda="Chi paga le spese di agenzia"
                    nome="agenzia"
                    errore="Scegli chi paga: serve per il conto economico."
                    opzioni={[
                      { valore: "noi", etichetta: "Noi", descrizione: "La provvigione entra nei costi di acquisto." },
                      { valore: "venditore", etichetta: "Il venditore" },
                    ]}
                  />
                  <Casella etichetta="C'è l'ascensore" nome="ascensore" defaultChecked larghezza="meta" />
                  <Casella etichetta="Ho letto la perizia" nome="perizia" larghezza="meta" errore="Va letta prima di depositare l'offerta." />
                  <Interruttore etichetta="Avvisami se il prezzo scende" nome="avviso" aiuto="Un'email quando l'annuncio cambia prezzo." defaultChecked />
                  <Interruttore etichetta="Mostra nel sito" nome="sito" aiuto="L'immobile compare nella pagina pubblica dei progetti." />
                </GrigliaCampi>
              </Gruppo>
            </Pila>
          </form>
        </Sezione>

        {/* ---------- Avvisi ---------- */}
        <Sezione id="avvisi" titolo="Avvisi e stati vuoti" descrizione="Che cosa è successo e che cosa fare. Gli errori non chiedono scusa e non restano vaghi.">
          <Pila>
            <Avviso tipo="info" titolo="Il calcolo usa i parametri di esempio.">
              I soci non hanno ancora approvato aliquote e costi standard.
            </Avviso>
            <Avviso tipo="successo" titolo="Offerta su AS-010 salvata." />
            <Avviso
              tipo="attenzione"
              titolo="Perizia non ancora letta."
              azioni={
                <Pulsante dimensione="piccolo" variante="secondario" href="/kit/scheda">
                  Apri la perizia
                </Pulsante>
              }
            >
              L&apos;asta è tra 3 giorni: l&apos;offerta va depositata entro le 12 del giorno prima.
            </Avviso>
            <Avviso tipo="errore" titolo="Fattura FT-2026-118 scartata da SDI.">
              Codice errore 00305: la partita IVA del cliente non è valida. Correggila nella rubrica e invia di nuovo.
            </Avviso>
            <Avviso variante="striscia" tipo="attenzione" titolo="Parametri di esempio.">
              Così appare in testa a tutte le pagine finché i parametri veri non sono approvati.
            </Avviso>
            <Fila>
              <Pulsante href={`${PERCORSO}?esito=prova`} variante="secondario">
                Prova il messaggio flash
              </Pulsante>
            </Fila>
            <Vuoto
              titolo="Nessuna operazione aperta"
              azione={
                <Pulsante href="/kit/modulo" icona="piu">
                  Nuova operazione
                </Pulsante>
              }
            >
              Un&apos;operazione si apre quando un immobile della pipeline o un lotto viene acquistato.
            </Vuoto>
          </Pila>
        </Sezione>

        {/* ---------- Grafici ---------- */}
        <Sezione id="grafici" titolo="Grafici" descrizione="In SVG, con le misure negli attributi. Una serie per grafico, barre nere su base zero, il colore solo per un giudizio.">
          <Pila spazio="largo">
            <Colonne schema="1-1-1">
              <BarraAvanzamento etichetta="Lavori in Largo Prova 4" valore={0.62} riferimento={0.7} etichettaRiferimento="previsto a oggi: 70%" tono="attenzione" />
              <BarraAvanzamento etichetta="Budget lavori speso" tipo="misura" valore={31_200} massimo={40_000} testo="78%" nota="31.200 € di 40.000 €" />
              <BarraAvanzamento etichetta="Budget arredo speso" tipo="misura" valore={4_480} massimo={4_000} testo="112%" tono="negativo" nota="480 € oltre il budget" />
            </Colonne>
            <Colonne schema="1-1">
              <GraficoBarre
                titolo="ROI annualizzato delle operazioni chiuse"
                formato="percentuale"
                dati={MARGINI_OPERAZIONI.map((operazione) => ({ ...operazione }))}
                riferimento={{ valore: 0.25, etichetta: "Obiettivo" }}
                nota="Il colore dice se l'operazione ha raggiunto l'obiettivo."
              />
              <GraficoBarre
                titolo="Flusso di cassa netto per mese"
                orientamento="verticale"
                formato="euro"
                dati={CASSA_MENSILE.map((mese) => ({
                  etichetta: maiuscolaIniziale(formatoMese(mese.mese)),
                  breve: formatoMeseBreve(mese.mese).slice(0, 3),
                  valore: mese.valore,
                }))}
                nota="Entrate meno uscite di tutti i conti."
              />
            </Colonne>
            <dl className={stili.linee} aria-label="Linee di tendenza">
              <div>
                <dt>Linea di tendenza: niente assi, l&apos;ultimo punto segnato</dt>
                <dd>
                  <Sparkline valori={SALDI_CASSA} etichetta="Saldo di cassa in 12 mesi, in salita" />
                </dd>
              </div>
              <div>
                <dt>Con un giudizio, nel colore del tono</dt>
                <dd>
                  <Sparkline valori={[0.31, 0.28, 0.27, 0.22, 0.19, 0.18]} etichetta="ROI medio in calo da 31% a 18%" tono="negativo" larghezza={96} />
                </dd>
              </div>
            </dl>
          </Pila>
        </Sezione>

        {/* ---------- Foto e file ---------- */}
        <Sezione id="foto" titolo="Foto e file" descrizione="Sul telefono il caricamento apre la fotocamera posteriore.">
          <Colonne schema="2-1">
            <Galleria
              etichetta="Foto di esempio"
              foto={[0, 1, 2, 3, 4, 5].map((numero) => ({
                src: `/kit/foto/${numero}`,
                alt: ["Soggiorno", "Bagno", "Facciata", "Cucina", "Pianta", "Umidità sotto la finestra"][numero] ?? "Foto",
                larghezza: 800,
                altezza: 600,
                didascalia: numero === 5 ? "Da far vedere all'impresa" : undefined,
              }))}
            />
            <Pila>
              <CaricaFile nome="foto" etichetta="Foto del sopralluogo" accetta="image/*" multiplo fotocamera aiuto="Fino a 4 MB per foto." />
              <CaricaFile nome="perizia" etichetta="Perizia" accetta=".pdf" errore="Il file è di 12 MB: il massimo è 4 MB." />
            </Pila>
          </Colonne>
        </Sezione>

        {/* ---------- Schede e pagine ---------- */}
        <Sezione id="navigazione" titolo="Schede e pagine" descrizione="Le schede sono collegamenti: funzionano il tasto indietro e i segnalibri.">
          <Pila spazio="largo">
            <Schede
              etichetta="Schede di esempio"
              attiva="/kit/scheda"
              schede={[
                { etichetta: "Riepilogo", href: "/kit/scheda" },
                { etichetta: "Conti", href: "/kit/scheda?scheda=conti" },
                { etichetta: "Documenti", href: "/kit/scheda?scheda=documenti", conteggio: 4 },
                { etichetta: "Sopralluoghi", href: "/kit/scheda?scheda=sopralluoghi", conteggio: 2 },
                { etichetta: "Cronologia", href: "/kit/scheda?scheda=cronologia" },
              ]}
            />
            <Paginazione pagina={paginaEsempio} totale={238} perPagina={50} percorso={PERCORSO} parametri={parametri} nome="esempio" cosa={["movimento", "movimenti"]} />
          </Pila>
        </Sezione>
      </Pila>
    </Guscio>
  );
}
