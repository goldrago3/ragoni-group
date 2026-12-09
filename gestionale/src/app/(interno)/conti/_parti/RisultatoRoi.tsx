// Il risultato di un Calcolo ROI salvato: numeri chiave (quelli salvati), tabella voci × scenari
// rifatta con i dati e i parametri salvati, vendite per unità, imposte d'acquisto, controlli,
// cessione del preliminare, dati inseriti e parametri usati. Componente server.
import type { ReactNode } from "react";
import { NOMI_REGIMI, numeroValido, SCENARI, type Esito } from "@/conti";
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
  Riquadro,
  Sezione,
  Superficie,
  Tabella,
  type Colonna,
} from "@/ui";
import { NOMI_SCENARI, NOMI_SUPERFICI, SUPERFICI } from "../modulo";
import { contoPerScenari, testoControlli, type RoiRiletto } from "../risultato";
import { NOMI_ESITI, SPIEGAZIONI_ESITI, TONI_ESITI } from "../tipi";
import { ContoCessione } from "./ContoCessione";
import { ElencoControlli } from "./ElencoControlli";
import { MatriceScenari } from "./MatriceScenari";
import stili from "../conti.module.css";

function oggettoDi(valore: unknown): Record<string, unknown> {
  return typeof valore === "object" && valore !== null && !Array.isArray(valore) ? (valore as Record<string, unknown>) : {};
}

function testoDi(valore: unknown): string | null {
  return typeof valore === "string" && valore.trim() !== "" ? valore : null;
}

type RigaVendita = RoiRiletto["risultato"]["vendite"]["unita"][number] & { chiave: string };

const COLONNE_VENDITE: Colonna<RigaVendita>[] = [
  // Il nome viene dal JSON salvato: se non è un testo (dati scritti a mano), si mostra com'è, mai un errore.
  { chiave: "nome", titolo: "Unità", principale: true, cella: (r) => (typeof r.nome === "string" ? r.nome : String(r.nome ?? "")) },
  { chiave: "mq", titolo: "Superficie", tipo: "numero", cella: (r) => <Superficie mq={r.mq} /> },
  { chiave: "peggiore", titolo: "Peggiore", tipo: "numero", cella: (r) => <Importo valore={r.peggiore} decimali={0} /> },
  { chiave: "prezzo", titolo: "Prezzo atteso", tipo: "numero", cella: (r) => <Importo valore={r.prezzo} decimali={0} /> },
  { chiave: "listino", titolo: "Listino", tipo: "numero", cella: (r) => <Importo valore={r.listino} decimali={0} /> },
  { chiave: "alMq", titolo: "Al mq", tipo: "numero", telefono: "nascondi", cella: (r) => <Importo valore={r.euroMq} decimali={0} alMq /> },
];

export interface RisultatoRoiProps {
  calcolo: Calcolo;
  riletto: RoiRiletto;
  /** Lo scenario che si vede sul telefono, dall'indirizzo. */
  scelto: (typeof SCENARI)[number];
  /** Le Schede degli scenari per il telefono. */
  selettore: ReactNode;
}

export function RisultatoRoi({ calcolo, riletto, scelto, selettore }: RisultatoRoiProps) {
  const { risultato, input } = riletto;
  const esito: Esito = calcolo.esito ?? "incompleto";
  const pc = oggettoDi(riletto.parametri.calcolo as unknown);
  const pv = oggettoDi(riletto.parametri.vendite as unknown);
  const roiOfferta = numeroValido(pc.roiOffertaMax);
  const roiLimite = numeroValido(pc.roiPrezzoLimite);
  const soglieRoi = roiOfferta !== null && roiLimite !== null ? { obiettivo: roiOfferta, limite: roiLimite, meglio: "alto" as const } : null;
  const acconto = oggettoDi(pc.accontoOpere);
  const regime = risultato.regime;
  const regola = regime ? oggettoDi(oggettoDi(oggettoDi(riletto.parametri.imposte as unknown).regimi)[regime]) : {};
  const imposte = risultato.scenari.target.dettaglioImposte;
  const imposteAMano = SCENARI.filter((scenario) => risultato.scenari[scenario].sovrascritte.includes("imposte"));
  const vendite: RigaVendita[] = risultato.vendite.unita.map((unita, indice) => ({ ...unita, chiave: `${indice}` }));
  const superfici = oggettoDi(input.superfici as unknown);
  const unitaIniziali = Array.isArray(input.unitaIniziali) ? input.unitaIniziali : [];
  const immobile = testoDi(input.immobile);
  const link = testoDi(input.link);

  return (
    <Pila spazio="sezioni">
      <GruppoKpi etichetta="Numeri chiave salvati">
        <Kpi etichetta="Esito" valore={NOMI_ESITI[esito]} tono={TONI_ESITI[esito]} giudizio="" nota={SPIEGAZIONI_ESITI[esito]} />
        <Kpi
          etichetta="Offerta max"
          valore={<Importo valore={calcolo.offertaMax} decimali={0} />}
          nota={
            roiOfferta !== null ? (
              <>
                Il peggiore fa il <Percentuale frazione={roiOfferta} decimali={0} />.
              </>
            ) : undefined
          }
          stima
        />
        <Kpi
          etichetta="Prezzo limite"
          valore={<Importo valore={calcolo.prezzoLimite} decimali={0} />}
          nota={
            roiLimite !== null ? (
              <>
                Il peggiore fa il <Percentuale frazione={roiLimite} decimali={0} />.
              </>
            ) : undefined
          }
          stima
        />
        <Kpi
          etichetta="ROI del peggiore"
          valore={<Percentuale frazione={calcolo.roiPeggiore} decimali={2} soglie={soglieRoi ?? undefined} />}
          nota={
            <>
              Target <Percentuale frazione={calcolo.roiTarget} decimali={2} />, ROE annuo del target{" "}
              <Percentuale frazione={calcolo.roeTarget} decimali={2} />.
            </>
          }
        />
      </GruppoKpi>

      <Sezione
        titolo="Conto per scenario"
        descrizione={
          <>
            Le voci del foglio, scenario per scenario. Controlli: {testoControlli(risultato.controlli)}. <EtichettaStima />
          </>
        }
      >
        <MatriceScenari
          gruppi={contoPerScenari(risultato)}
          didascalia="Voci e risultati per scenario: peggiore, target e migliore"
          scelto={scelto}
          selettore={selettore}
          soglieRoi={soglieRoi}
        />
      </Sezione>

      <Sezione titolo="Controlli" descrizione="Dati mancanti, voci non compilate, computo da verificare: come li vede il motore dei conti.">
        <ElencoControlli controlli={risultato.controlli} />
      </Sezione>

      <Colonne schema="3-2">
        <Sezione
          titolo="Vendite per unità"
          descrizione={
            numeroValido(pv.coefficientePeggiore) !== null ? (
              <>
                Peggiore: prezzo × <Numero valore={numeroValido(pv.coefficientePeggiore)} decimali={3} />, per difetto a{" "}
                <Importo valore={numeroValido(pv.arrotondamentoPeggiore)} decimali={0} />. Listino: prezzo ×{" "}
                <Numero valore={numeroValido(pv.coefficienteListino)} decimali={3} />, per eccesso a{" "}
                <Importo valore={numeroValido(pv.arrotondamentoListino)} decimali={0} />.
              </>
            ) : undefined
          }
        >
          <Tabella
            didascalia="Vendite per unità finale"
            colonne={COLONNE_VENDITE}
            righe={vendite}
            chiave={(r) => r.chiave}
            etichettaTotali="Vendita"
            totali={{
              peggiore: <Importo valore={risultato.vendite.totali.peggiore} decimali={0} />,
              prezzo: <Importo valore={risultato.vendite.totali.target} decimali={0} />,
              listino: <Importo valore={risultato.vendite.totali.migliore} decimali={0} />,
            }}
            vuoto={<p className={stili.nota}>Nessuna unità finale nei dati salvati.</p>}
          />
        </Sezione>
        <Riquadro titolo="Imposte d'acquisto" piede={<EtichettaStima />}>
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
          {imposteAMano.length > 0 ? (
            <p className={stili.nota}>
              Scritte a mano negli scenari: {imposteAMano.map((scenario) => NOMI_SCENARI[scenario].toLowerCase()).join(", ")}.
            </p>
          ) : null}
          {imposte?.avvisi.map((avviso) => (
            <p key={avviso} className={stili.nota}>
              {avviso}
            </p>
          ))}
        </Riquadro>
      </Colonne>

      {riletto.cessioneInput && riletto.cessione ? (
        <Sezione titolo="Cessione del preliminare" descrizione="Firmiamo il preliminare versando la caparra, poi cediamo il contratto a chi subentra.">
          <ContoCessione input={riletto.cessioneInput} risultato={riletto.cessione} />
        </Sezione>
      ) : null}

      <Colonne schema="1-1">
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
            <Dato termine="Canale">{risultato.canale === "asta" ? "Asta" : risultato.canale === "mercato_libero" ? "Mercato libero" : <Assente />}</Dato>
            {risultato.canale === "mercato_libero" ? (
              <Dato termine="Vende un privato senza agenzia">{input.vendutoDaPrivatoSenzaAgenzia === true ? "Sì" : "No"}</Dato>
            ) : null}
            <Dato termine="Prezzo d'acquisto" numero>
              <Importo valore={numeroValido(input.prezzoAcquisto)} decimali={0} />
            </Dato>
            <Dato termine="Rendita catastale" numero>
              <Importo valore={numeroValido(input.renditaCatastale)} />
            </Dato>
            {SUPERFICI.map((superficie) => (
              <Dato key={superficie} termine={NOMI_SUPERFICI[superficie]} numero>
                <Superficie mq={numeroValido(superfici[superficie])} decimali={2} />
              </Dato>
            ))}
            <Dato termine="Unità iniziali" largo>
              {unitaIniziali.length > 0
                ? unitaIniziali.map((unita, indice) => {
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
                : <Assente />}
            </Dato>
          </ElencoDati>
        </Sezione>
        <Sezione titolo="Parametri usati" descrizione="Quelli in vigore al salvataggio: restano col calcolo anche se poi cambiano.">
          <ElencoDati>
            <Dato termine="In vigore dal">
              <Data valore={risultato.parametriValidiDal.calcolo} />
            </Dato>
            <Dato termine="Provvigione d'acquisto" numero>
              <Percentuale frazione={numeroValido(pc.provvigioneAcquisto)} decimali={2} />
            </Dato>
            <Dato termine="Provvigione di vendita" numero>
              <Percentuale frazione={numeroValido(pc.provvigioneVendita)} decimali={2} />
            </Dato>
            <Dato termine="Costo del denaro, l'anno" numero>
              <Percentuale frazione={numeroValido(pc.tassoDenaroAnnuo)} decimali={2} />
            </Dato>
            <Dato termine="Acconto sulle opere" numero>
              {acconto.tipo === "percentuale" ? (
                <Percentuale frazione={numeroValido(acconto.valore)} decimali={0} />
              ) : (
                <Importo valore={numeroValido(acconto.valore)} decimali={0} />
              )}
            </Dato>
            <Dato termine="ROI del peggiore per l'offerta max" numero>
              <Percentuale frazione={roiOfferta} decimali={1} />
            </Dato>
            <Dato termine="ROI del peggiore per il prezzo limite" numero>
              <Percentuale frazione={roiLimite} decimali={1} />
            </Dato>
            <Dato termine="Imposta sull'utile" numero nota={<EtichettaStima />}>
              <Percentuale frazione={numeroValido(pc.impostaUtile)} decimali={1} />
            </Dato>
            <Dato termine="Soglia dei lavori al mq" numero>
              <Importo valore={numeroValido(pc.sogliaLavoriEuroMq)} decimali={0} alMq />
            </Dato>
            <Dato termine="Obiettivi di ROI e ROE annuo" numero>
              <Percentuale frazione={numeroValido(pc.obiettivoRoi)} decimali={0} /> e{" "}
              <Percentuale frazione={numeroValido(pc.obiettivoRoeAnnuo)} decimali={0} />
            </Dato>
          </ElencoDati>
        </Sezione>
      </Colonne>
    </Pila>
  );
}
