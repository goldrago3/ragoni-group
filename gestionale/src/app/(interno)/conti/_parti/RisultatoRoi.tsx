// Il risultato di un Calcolo ROI salvato: numeri chiave (quelli salvati), conto economico rifatto
// con i dati e i parametri salvati (colonne Target e Best, come il foglio), cessione del
// preliminare se c'è, controlli, vendite per unità, imposte d'acquisto, dati inseriti e parametri
// usati. Componente server.
import { NOMI_REGIMI, numeroValido, SCENARI_ROI, type Esito, type StatoAltriCosti } from "@/conti";
import { formatoEuroMq } from "@/lib/formato";
import type { Calcolo } from "@/server/moduli/conti";
import {
  Assente,
  Colonne,
  Data,
  Dato,
  ElencoDati,
  EtichettaStima,
  GruppoKpi,
  Importo,
  Kpi,
  Numero,
  Percentuale,
  Pila,
  Sezione,
  Superficie,
  Tabella,
  type Colonna,
} from "@/ui";
import { NOMI_SCENARI, NOMI_SUPERFICI, SUPERFICI } from "../modulo";
import { contoCessione, contoPerScenari, testoControlli, type RoiRiletto } from "../risultato";
import { NOMI_ESITI, SPIEGAZIONI_ESITI, TONI_ESITI } from "../tipi";
import { ElencoControlli } from "./ElencoControlli";
import { MatriceScenari } from "./MatriceScenari";
import stili from "../conti.module.css";

function oggettoDi(valore: unknown): Record<string, unknown> {
  return typeof valore === "object" && valore !== null && !Array.isArray(valore) ? (valore as Record<string, unknown>) : {};
}

function testoDi(valore: unknown): string | null {
  return typeof valore === "string" && valore.trim() !== "" ? valore : null;
}

type RigaVendita = RoiRiletto["risultato"]["vendite"]["unita"][number] & {
  chiave: string;
};

const COLONNE_VENDITE: Colonna<RigaVendita>[] = [
  // Il nome viene dal JSON salvato: se non è un testo (dati scritti a mano), si mostra com'è, mai un errore.
  {
    chiave: "nome",
    titolo: "Unità",
    principale: true,
    cella: (r) => (typeof r.nome === "string" ? r.nome : String(r.nome ?? "")),
  },
  {
    chiave: "mq",
    titolo: "Superficie",
    tipo: "numero",
    cella: (r) => <Superficie mq={r.mq} />,
  },
  {
    chiave: "target",
    titolo: "Target",
    tipo: "numero",
    cella: (r) => <Importo valore={r.target} decimali={0} />,
  },
  {
    chiave: "migliore",
    titolo: "Best",
    tipo: "numero",
    cella: (r) => (
      <>
        <Importo valore={r.migliore} decimali={0} />
        {r.miglioreScrittoAMano ? <span className={stili.autore}>scritto a mano</span> : null}
      </>
    ),
  },
  {
    chiave: "alMq",
    titolo: "Al mq",
    tipo: "numero",
    telefono: "nascondi",
    cella: (r) => <Importo valore={r.euroMq} decimali={0} alMq />,
  },
];

const TESTI_ALTRI_COSTI: Record<StatoAltriCosti, string> = {
  completo: "Completo",
  voci_vuote: "Parziale: ci sono voci vuote",
  solo_forfait: "Parziale: c'è solo il forfait",
  dettaglio_vuoto: "Manca: il dettaglio è vuoto",
};

export interface RisultatoRoiProps {
  calcolo: Calcolo;
  riletto: RoiRiletto;
}

export function RisultatoRoi({ calcolo, riletto }: RisultatoRoiProps) {
  const { risultato, input, cessione } = riletto;
  const esito: Esito = calcolo.esito ?? "incompleto";
  const usati = risultato.parametri;
  const soglieRoi = usati
    ? {
        roiOffertaMax: usati.roiOffertaMax,
        roiPrezzoLimite: usati.roiPrezzoLimite,
      }
    : null;
  const regime = risultato.regime;
  const regola = regime ? oggettoDi(oggettoDi(oggettoDi(riletto.parametri.imposte as unknown).regimi)[regime]) : {};
  const target = risultato.scenari.target;
  const imposte = target.dettaglioImposte;
  const vendite: RigaVendita[] = risultato.vendite.unita.map((unita, indice) => ({ ...unita, chiave: `${indice}` }));
  const superfici = oggettoDi(input.superfici as unknown);
  const unitaIniziali = Array.isArray(input.unitaIniziali) ? input.unitaIniziali : [];
  const immobile = testoDi(input.immobile);
  const link = testoDi(input.link);
  const verifiche = risultato.controlliFoglio;
  const cessioneScritta = oggettoDi(riletto.cessioneInput as unknown);

  const datiCessione = cessione ? (
    <ElencoDati etichetta="Le celle scritte per la cessione">
      <Dato termine="Prezzo nel preliminare">
        {cessioneScritta.prezzoAcquisto === null || cessioneScritta.prezzoAcquisto === undefined ? "Quello dell'acquisto" : "Scritto per la cessione"}
      </Dato>
      <Dato termine="Caparra ai venditori" numero>
        <Importo valore={cessione.caparra} decimali={0} />
      </Dato>
      <Dato termine="Notaio e registrazione" numero>
        <Importo valore={cessione.notaioRegistrazione} decimali={0} />
      </Dato>
      <Dato termine="Utile minimo voluto" numero>
        <Importo valore={cessione.utileMinimo} decimali={0} />
      </Dato>
    </ElencoDati>
  ) : null;

  return (
    <Pila spazio="sezioni">
      <GruppoKpi etichetta="Numeri chiave salvati">
        <Kpi etichetta="Esito" valore={NOMI_ESITI[esito]} tono={TONI_ESITI[esito]} giudizio="" nota={SPIEGAZIONI_ESITI[esito]} />
        <Kpi
          etichetta="ROI del target"
          valore={<Percentuale frazione={calcolo.roiTarget} decimali={2} />}
          nota={
            <>
              Utile <Importo valore={target.utile} decimali={0} />, ROE annuo <Percentuale frazione={calcolo.roeTarget} decimali={2} />.
            </>
          }
        />
        <Kpi
          etichetta="Offerta max"
          valore={<Importo valore={calcolo.offertaMax} decimali={0} />}
          nota={
            usati ? (
              <>
                Il target fa il <Percentuale frazione={usati.roiOffertaMax} decimali={0} />.
              </>
            ) : undefined
          }
        />
        <Kpi
          etichetta="Prezzo limite"
          valore={<Importo valore={calcolo.prezzoLimite} decimali={0} />}
          nota={
            usati ? (
              <>
                Il target fa il <Percentuale frazione={usati.roiPrezzoLimite} decimali={0} />.
              </>
            ) : undefined
          }
        />
      </GruppoKpi>

      <Colonne schema="3-2">
        <Sezione titolo="Conto economico" descrizione="Le voci del foglio nei due scenari, rifatte con i dati e i parametri salvati.">
          <MatriceScenari
            gruppi={contoPerScenari(risultato)}
            didascalia="Conto economico: le voci in riga, Target e Best in colonna."
            soglieRoi={soglieRoi}
          />
        </Sezione>
        <Pila spazio="sezioni">
          <Sezione titolo="Controlli" descrizione={<>Come nel foglio. Avvisi del conto: {testoControlli(risultato.controlli)}.</>}>
            <ElencoDati>
              <Dato termine="Altri costi" numero>
                {TESTI_ALTRI_COSTI[verifiche.altriCosti.stato]}
              </Dato>
              <Dato
                termine="Lavori al mq"
                numero
                nota={
                  verifiche.lavori.sottoSoglia && verifiche.lavori.soglia !== null
                    ? `Sotto la soglia di ${formatoEuroMq(verifiche.lavori.soglia)}: computo da verificare.`
                    : undefined
                }
              >
                <Importo valore={verifiche.lavori.euroMq} decimali={0} alMq />
              </Dato>
              <Dato
                termine="Dati obbligatori"
                numero
                nota={verifiche.datiObbligatori.mancanti.length > 0 ? `Mancano: ${verifiche.datiObbligatori.mancanti.join(", ")}.` : undefined}
              >
                {verifiche.datiObbligatori.inseriti} su {verifiche.datiObbligatori.totale}
              </Dato>
            </ElencoDati>
            {risultato.controlli.length > 0 ? <ElencoControlli controlli={risultato.controlli} /> : null}
          </Sezione>
          <Sezione titolo="Imposte d'acquisto" descrizione="Scenario target.">
            {imposte ? (
              <ElencoDati>
                <Dato termine="Regime">{regime ? NOMI_REGIMI[regime] : <Assente />}</Dato>
                <Dato
                  termine={imposte.tipoBase === "valore_catastale" ? "Base: valore catastale" : "Base: prezzo"}
                  numero
                  nota={imposte.stimataSulPrezzo ? "Manca la rendita: stimate sul prezzo." : undefined}
                >
                  <Importo valore={imposte.base} decimali={0} />
                </Dato>
                <Dato termine="Parte proporzionale" numero nota={imposte.minimoApplicato ? "Si applica il minimo." : undefined}>
                  <Importo valore={imposte.proporzionale} decimali={0} />
                </Dato>
                {imposte.iva !== null && imposte.iva > 0 ? (
                  <Dato termine="IVA" numero>
                    <Importo valore={imposte.iva} decimali={0} />
                  </Dato>
                ) : null}
                {imposte.fisse.map((fissa) => (
                  <Dato key={fissa.nome} termine={fissa.nome} numero>
                    <Importo valore={fissa.importo} decimali={0} />
                  </Dato>
                ))}
                <Dato termine="Totale" numero totale>
                  <Importo valore={imposte.totale} decimali={0} />
                </Dato>
              </ElencoDati>
            ) : (
              <p className={stili.nota}>Le imposte non si calcolano: manca il prezzo d&apos;acquisto, o i parametri non sono validi.</p>
            )}
            {testoDi(regola.descrizione) ? <p className={stili.nota}>Regola: {testoDi(regola.descrizione)}.</p> : null}
            {imposte?.avvisi.map((avviso) => (
              <p key={avviso} className={stili.nota}>
                {avviso}
              </p>
            ))}
            <p className={stili.nota}>
              <EtichettaStima />
            </p>
          </Sezione>
          <Sezione
            titolo="Parametri usati"
            descrizione="I predefiniti in vigore al salvataggio, con sopra quelli scritti nel calcolo: restano col calcolo anche se poi cambiano."
          >
            {usati ? (
              <ElencoDati>
                <Dato termine="Predefiniti in vigore dal">
                  <Data valore={risultato.parametriValidiDal.calcolo} />
                </Dato>
                <Dato termine="Provvigione d'acquisto" numero>
                  <Percentuale frazione={usati.provvigioneAcquisto} decimali={2} />
                </Dato>
                <Dato termine="Provvigione di vendita" numero>
                  <Percentuale frazione={usati.provvigioneVendita} decimali={2} />
                </Dato>
                <Dato termine="Costo del denaro all'anno" numero>
                  <Percentuale frazione={usati.tassoDenaroAnnuo} decimali={2} />
                </Dato>
                <Dato termine="Acconto sulle opere" numero>
                  {usati.accontoOpereEuro !== null && usati.accontoOpereEuro > 0 ? (
                    <Importo valore={usati.accontoOpereEuro} decimali={0} />
                  ) : (
                    <Percentuale frazione={usati.accontoOperePercentuale} decimali={0} />
                  )}
                </Dato>
                <Dato termine="Soglia ROI dell'offerta max" numero>
                  <Percentuale frazione={usati.roiOffertaMax} decimali={1} />
                </Dato>
                <Dato termine="Soglia ROI del prezzo limite" numero>
                  <Percentuale frazione={usati.roiPrezzoLimite} decimali={1} />
                </Dato>
                <Dato termine="Imposta sull'utile" numero nota={<EtichettaStima />}>
                  <Percentuale frazione={usati.impostaUtile} decimali={1} />
                </Dato>
                <Dato termine="Soglia dei lavori al mq" numero>
                  <Importo valore={usati.sogliaLavoriEuroMq} decimali={0} alMq />
                </Dato>
              </ElencoDati>
            ) : (
              <p className={stili.nota}>I parametri salvati con questo calcolo non sono validi: i conti non si rifanno.</p>
            )}
          </Sezione>
        </Pila>
      </Colonne>

      {cessione ? (
        <Colonne schema="3-2">
          <Sezione
            titolo="Cessione del preliminare"
            descrizione="Firmiamo il preliminare versando la caparra, facciamo i lavori e cediamo il contratto ai compratori finali."
          >
            <MatriceScenari
              gruppi={contoCessione(cessione)}
              didascalia="Cessione del preliminare: le voci in riga, Target e Best in colonna."
              soglieRoi={soglieRoi}
            />
          </Sezione>
          <Sezione titolo="Celle della cessione" descrizione="Quello che è stato scritto: il resto viene dal conto dell'acquisto.">
            {datiCessione}
            {cessione.controlli.length > 0 ? <ElencoControlli controlli={cessione.controlli} /> : null}
          </Sezione>
        </Colonne>
      ) : null}

      <Colonne schema="3-2">
        <Sezione titolo="Vendite per unità">
          <Tabella
            didascalia="Vendite per unità finale"
            colonne={COLONNE_VENDITE}
            righe={vendite}
            chiave={(r) => r.chiave}
            etichettaTotali="Vendita"
            totali={{
              target: <Importo valore={risultato.vendite.totali.target} decimali={0} />,
              migliore: <Importo valore={risultato.vendite.totali.migliore} decimali={0} />,
            }}
            vuoto={<p className={stili.nota}>Nessuna unità finale nei dati salvati.</p>}
          />
        </Sezione>
        <Sezione titolo="Dati inseriti">
          <ElencoDati>
            <Dato termine="Immobile">{immobile ?? calcolo.nome}</Dato>
            <Dato termine="Link">
              {link && /^https?:\/\//.test(link) ? (
                <a href={link} target="_blank" rel="noopener noreferrer">
                  Apri l&apos;annuncio o la procedura
                </a>
              ) : (
                <Assente />
              )}
            </Dato>
            <Dato termine="Canale">
              {risultato.canale === "asta" ? "Asta" : risultato.canale === "mercato_libero" ? "Mercato libero" : <Assente />}
            </Dato>
            <Dato termine="Regime d'acquisto">{regime ? NOMI_REGIMI[regime] : <Assente />}</Dato>
            {SCENARI_ROI.map((scenario) => (
              <Dato key={`prezzo-${scenario}`} termine={`Prezzo d'acquisto, ${NOMI_SCENARI[scenario].toLowerCase()}`} numero>
                <Importo valore={risultato.scenari[scenario].voci.prezzoAcquisto} decimali={0} />
              </Dato>
            ))}
            {SCENARI_ROI.map((scenario) => (
              <Dato key={`durata-${scenario}`} termine={`Durata, ${NOMI_SCENARI[scenario].toLowerCase()}`} numero>
                <Numero valore={risultato.scenari[scenario].durataMesi} decimali={1} unita="mesi" />
              </Dato>
            ))}
            <Dato termine="Rendita catastale" numero>
              <Importo valore={numeroValido(input.renditaCatastale)} />
            </Dato>
            {SUPERFICI.map((superficie) => (
              <Dato key={superficie} termine={NOMI_SUPERFICI[superficie]} numero>
                <Superficie mq={numeroValido(superfici[superficie])} decimali={2} />
              </Dato>
            ))}
            <Dato termine="Unità iniziali" largo>
              {unitaIniziali.length > 0 ? (
                unitaIniziali.map((unita, indice) => {
                  const u = oggettoDi(unita as unknown);
                  const mq = numeroValido(u.mq);
                  return (
                    <span key={indice} className={stili.autore}>
                      {testoDi(u.nome) ?? `Unità ${indice + 1}`}
                      {mq !== null ? (
                        <>
                          {", "}
                          <Superficie mq={mq} decimali={2} />
                        </>
                      ) : null}
                    </span>
                  );
                })
              ) : (
                <Assente />
              )}
            </Dato>
          </ElencoDati>
        </Sezione>
      </Colonne>
    </Pila>
  );
}
