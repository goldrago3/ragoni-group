"use client";
// Il max veloce da annuncio: mq, zona (o uscita €/mq scritta a mano), pratiche, provvigione
// d'acquisto sì o no. Il risultato si aggiorna mentre si scrive con calcolaMaxVeloce e i parametri
// in vigore (gruppo max_veloce) passati dalla pagina: nessun valore è scritto qui. «Salva
// sull'immobile» manda solo i dati: il server rifà il conto e lo salva tra i calcoli del bene.
//
// Campi controllati e invio dentro una transizione, come nel modulo del Calcolo ROI: dopo un
// salvataggio con errori il modulo resta com'era.
import { startTransition, useActionState, useMemo, useState, type FormEvent } from "react";
import { calcolaMaxVeloce, type ParametriMaxVeloce } from "@/conti";
import { formatoEuroMq, leggiNumero } from "@/lib/formato";
import { STATO_VUOTO } from "@/lib/moduli";
import {
  BarraAzioni,
  CampoImporto,
  CampoNumero,
  Casella,
  EtichettaStima,
  GrigliaCampi,
  GruppoKpi,
  Importo,
  Kpi,
  Percentuale,
  Pila,
  Pulsante,
  Sezione,
  Selezione,
  type GruppoOpzioni,
} from "@/ui";
import { RiepilogoErrori } from "../../_parti/RiepilogoErrori";
import { idCampo } from "../../_parti/valori";
import { salvaMaxVeloceAzione } from "../azioni";
import { ElencoControlli } from "./ElencoControlli";
import stili from "../conti.module.css";

export interface ValoriMaxVeloce {
  bene: string;
  mq: string;
  zona: string;
  senza: boolean;
}

export interface CalcolatoreMaxVeloceProps {
  parametri: ParametriMaxVeloce;
  parametriEsempio: boolean;
  /** Gli immobili su cui si può salvare, raggruppati per canale. */
  beni: GruppoOpzioni[];
  iniziali: ValoriMaxVeloce;
}

const NOMI_CAMPI: Record<string, string> = {
  bene: "Immobile",
  mq: "Mq commerciali",
  zona: "Zona",
  uscita: "Uscita target al mq",
  pratiche: "Tecnico e pratiche",
};

/** Un numero scritto all'italiana; vuoto o scritto male = mancante (il server poi lo dice). */
function numero(testo: string): number | null {
  return testo.trim() === "" ? null : leggiNumero(testo);
}

export function CalcolatoreMaxVeloce({ parametri, parametriEsempio, beni, iniziali }: CalcolatoreMaxVeloceProps) {
  const [bene, setBene] = useState(iniziali.bene);
  const [mq, setMq] = useState(iniziali.mq);
  const [aMano, setAMano] = useState(false);
  const [zona, setZona] = useState(iniziali.zona);
  const [uscita, setUscita] = useState("");
  const [pratiche, setPratiche] = useState("");
  const [senza, setSenza] = useState(iniziali.senza);
  const [stato, invia, inAttesa] = useActionState(salvaMaxVeloceAzione, STATO_VUOTO);
  const errore = (nome: string) => stato.errori?.[nome];

  const zone = useMemo(
    () =>
      Object.entries(parametri.uscitePerZona)
        .sort(([a], [b]) => a.localeCompare(b, "it"))
        .map(([nome, valore]) => ({
          valore: nome,
          etichetta: `${nome} (${formatoEuroMq(valore)})`,
        })),
    [parametri.uscitePerZona],
  );

  const risultato = useMemo(
    () =>
      calcolaMaxVeloce(
        {
          mq: numero(mq),
          zona: aMano ? null : zona || null,
          uscitaEuroMq: aMano ? numero(uscita) : null,
          pratiche: numero(pratiche),
          senzaProvvigioneAcquisto: senza,
        },
        parametri,
      ),
    [mq, aMano, zona, uscita, pratiche, senza, parametri],
  );
  const minimi = risultato.conLavoriMinimi;
  const massimi = risultato.conLavoriMassimi;

  function alInvio(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    const dati = new FormData(evento.currentTarget);
    startTransition(() => invia(dati));
  }

  return (
    <form action={invia} onSubmit={alInvio} noValidate className={stili.modulo}>
      <RiepilogoErrori stato={stato} nomi={NOMI_CAMPI} />
      <div className={stili.calcolatore}>
        <div className={stili.colonnaCalcolatore}>
          <Sezione titolo="Dall'annuncio" descrizione="Bastano i mq e la zona: il resto viene dai parametri in vigore.">
            <GrigliaCampi>
              <CampoNumero
                id={idCampo("mq")}
                nome="mq"
                etichetta="Mq commerciali"
                suffisso="m²"
                value={mq}
                onChange={(evento) => setMq(evento.target.value)}
                errore={errore("mq")}
                larghezza="meta"
              />
              {aMano ? (
                <CampoNumero
                  id={idCampo("uscita")}
                  nome="uscita"
                  etichetta="Uscita target al mq"
                  suffisso="€/m²"
                  aiuto="Il prezzo al mq a cui si chiude davvero: è il target."
                  value={uscita}
                  onChange={(evento) => setUscita(evento.target.value)}
                  errore={errore("uscita")}
                  larghezza="meta"
                />
              ) : (
                <Selezione
                  id={idCampo("zona")}
                  nome="zona"
                  etichetta="Zona"
                  vuota="Scegli la zona"
                  opzioni={zone}
                  aiuto="L'uscita target al mq della zona, dai parametri."
                  value={zona}
                  onChange={(evento) => setZona(evento.target.value)}
                  errore={errore("zona")}
                  larghezza="meta"
                />
              )}
              <Casella
                id={idCampo("aMano")}
                nome="aMano"
                etichetta="Scrivo io l'uscita €/mq"
                aiuto="Per una zona che non è nei parametri, o per un immobile fuori media."
                checked={aMano}
                onChange={(evento) => setAMano(evento.target.checked)}
              />
              <CampoImporto
                id={idCampo("pratiche")}
                nome="pratiche"
                etichetta="Tecnico e pratiche"
                facoltativo
                aiuto="Vuoto conta zero, con un avviso."
                value={pratiche}
                onChange={(evento) => setPratiche(evento.target.value)}
                errore={errore("pratiche")}
                larghezza="meta"
              />
              <Casella
                id={idCampo("senza")}
                nome="senza"
                etichetta="Asta, o privato senza agenzia"
                aiuto="Niente provvigione d'acquisto."
                checked={senza}
                onChange={(evento) => setSenza(evento.target.checked)}
              />
            </GrigliaCampi>
          </Sezione>

          <Sezione
            titolo="Salva sull'immobile"
            descrizione="Il max veloce finisce tra i calcoli dell'immobile. Offerta max e prezzo limite dell'immobile cambiano solo se sono vuoti o vengono già da un max veloce: un Calcolo ROI o un valore scritto a mano restano."
          >
            {beni.length > 0 ? (
              <Selezione
                id={idCampo("bene")}
                nome="bene"
                etichetta="Immobile"
                vuota="Scegli l'immobile"
                opzioni={beni}
                value={bene}
                onChange={(evento) => setBene(evento.target.value)}
                errore={errore("bene")}
              />
            ) : (
              <p className={stili.nota}>Non ci sono ancora immobili: aggiungine uno dal Mercato libero o dalle Aste, poi torna qui.</p>
            )}
          </Sezione>
        </div>

        <div className={stili.colonnaCalcolatore}>
          <Sezione
            titolo="Risultato"
            descrizione="Con i lavori al minimo e al massimo di riferimento. Si salva l'estremo prudente: lavori al massimo."
          >
            <Pila>
              {/* Solo i numeri chiave si annunciano mentre si scrive: tutta la colonna sarebbe troppo. */}
              <div aria-live="polite">
                <GruppoKpi colonne={3} etichetta="Numeri chiave del max veloce">
                  <Kpi
                    etichetta="Offerta max"
                    valore={<Importo valore={massimi?.prezzoMax ?? null} decimali={0} />}
                    nota={
                      minimi ? (
                        <>
                          Con lavori al minimo: <Importo valore={minimi.prezzoMax} decimali={0} />.
                        </>
                      ) : undefined
                    }
                  />
                  <Kpi
                    etichetta="Prezzo limite"
                    valore={<Importo valore={massimi?.prezzoLimite ?? null} decimali={0} />}
                    nota={
                      minimi ? (
                        <>
                          Con lavori al minimo: <Importo valore={minimi.prezzoLimite} decimali={0} />.
                        </>
                      ) : undefined
                    }
                  />
                  <Kpi
                    etichetta="Uscita target"
                    valore={<Importo valore={risultato.uscita} decimali={0} />}
                    nota={
                      <>
                        <Importo valore={risultato.uscitaEuroMq} decimali={0} alMq /> per i mq dell&apos;annuncio.
                      </>
                    }
                  />
                </GruppoKpi>
              </div>
              <div className={stili.scorrimento}>
                <table className={stili.estremi}>
                  <caption className="solo-lettori">Il max veloce con i lavori al minimo e al massimo</caption>
                  <thead>
                    <tr>
                      <th scope="col" className={stili.testaScenario}>
                        Voce
                      </th>
                      <th scope="col" className={stili.testaScenario}>
                        Lavori al minimo
                      </th>
                      <th scope="col" className={stili.testaScenario}>
                        Lavori al massimo
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    <tr className={stili.rigaConto} data-tipo="voce">
                      <th scope="row" className={stili.voceRiga}>
                        Lavori al mq
                      </th>
                      <td className={stili.cellaScenario}>
                        <Importo valore={minimi?.lavoriEuroMq ?? parametri.lavoriEuroMq.minimo} decimali={0} alMq />
                      </td>
                      <td className={stili.cellaScenario}>
                        <Importo valore={massimi?.lavoriEuroMq ?? parametri.lavoriEuroMq.massimo} decimali={0} alMq />
                      </td>
                    </tr>
                    <tr className={stili.rigaConto} data-tipo="voce">
                      <th scope="row" className={stili.voceRiga}>
                        Lavori
                      </th>
                      <td className={stili.cellaScenario}>
                        <Importo valore={minimi?.lavori ?? null} decimali={0} />
                      </td>
                      <td className={stili.cellaScenario}>
                        <Importo valore={massimi?.lavori ?? null} decimali={0} />
                      </td>
                    </tr>
                    <tr className={stili.rigaConto} data-tipo="totale">
                      <th scope="row" className={stili.voceRiga}>
                        Offerta max
                      </th>
                      <td className={stili.cellaScenario}>
                        <Importo valore={minimi?.prezzoMax ?? null} decimali={0} />
                      </td>
                      <td className={stili.cellaScenario}>
                        <Importo valore={massimi?.prezzoMax ?? null} decimali={0} />
                      </td>
                    </tr>
                    <tr className={stili.rigaConto} data-tipo="risultato">
                      <th scope="row" className={stili.voceRiga}>
                        Prezzo limite
                      </th>
                      <td className={stili.cellaScenario}>
                        <Importo valore={minimi?.prezzoLimite ?? null} decimali={0} />
                      </td>
                      <td className={stili.cellaScenario}>
                        <Importo valore={massimi?.prezzoLimite ?? null} decimali={0} />
                      </td>
                    </tr>
                  </tbody>
                </table>
              </div>
              {/* Che i parametri in vigore sono di esempio lo dice già l'avviso in testa alla pagina: qui basta una riga. */}
              <p className={stili.nota}>
                {parametriEsempio ? "Conto fatto con i parametri di esempio: non sono numeri veri. " : null}
                <EtichettaStima />
              </p>
              <div>
                <h3 className="titolo-3">Controlli</h3>
                <ElencoControlli controlli={risultato.controlli} />
              </div>
              <details className={stili.apribile}>
                <summary className={stili.apribileTitolo}>Come si calcola</summary>
                <div className={stili.apribileCorpo}>
                  <p>
                    L&apos;uscita target (mq × uscita al mq) si divide per 1 più il ROI voluto; si tolgono i lavori con il loro margine di
                    imprevisti, le pratiche, i costi fissi e la provvigione di vendita; il tutto si divide per 1 più imposte e provvigione
                    d&apos;acquisto. Il prezzo limite è lo stesso conto con il ROI del prezzo limite.
                  </p>
                  <ul className={stili.controlli}>
                    <li>
                      ROI voluto: <Percentuale frazione={parametri.roiMax} decimali={1} />; ROI del prezzo limite:{" "}
                      <Percentuale frazione={parametri.roiLimite} decimali={1} />.
                    </li>
                    <li>
                      Lavori di riferimento: da <Importo valore={parametri.lavoriEuroMq.minimo} decimali={0} alMq /> a{" "}
                      <Importo valore={parametri.lavoriEuroMq.massimo} decimali={0} alMq />, più il{" "}
                      <Percentuale frazione={parametri.imprevisti} decimali={1} /> di imprevisti.
                    </li>
                    <li>
                      Costi fissi: <Importo valore={parametri.forfait} decimali={0} />. Provvigione di vendita:{" "}
                      <Percentuale frazione={parametri.provvigioneVendita} decimali={1} />.
                    </li>
                    <li>
                      Imposte d&apos;acquisto: <Percentuale frazione={parametri.imposte} decimali={1} /> del prezzo (stima). Provvigione
                      d&apos;acquisto: <Percentuale frazione={parametri.provvigioneAcquisto} decimali={1} />, zero alle aste e con un privato senza
                      agenzia.
                    </li>
                  </ul>
                </div>
              </details>
            </Pila>
          </Sezione>
        </div>
      </div>

      <BarraAzioni nota="Il server rifà il conto con i parametri in vigore e lo salva tra i calcoli dell'immobile.">
        <Pulsante href="/conti" variante="secondario">
          Torna ai calcoli
        </Pulsante>
        <Pulsante type="submit" disabled={inAttesa || beni.length === 0}>
          {inAttesa ? "Salvataggio…" : "Salva sull'immobile"}
        </Pulsante>
      </BarraAzioni>
    </form>
  );
}
