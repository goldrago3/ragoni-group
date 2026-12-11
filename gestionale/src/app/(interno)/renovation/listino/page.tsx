// Ragoni Renovation › Listino: il listino in vigore (voci e prezzi, scaglioni e minimo del project
// management, tranche, programma investitori, partner, IVA) e il calcolatore della fee: dal budget
// lavori alla fee per scaglione, il minimo, advisory e pacchetto scalati, le tranche e l'IVA. Il
// calcolatore è un modulo GET: i numeri stanno nell'indirizzo e la pagina si può mandare così com'è.
import type { Metadata } from "next";
import type { ReactNode } from "react";
import { feeProgrammaInvestitori, totaliConIva, vociListino, type ParametriRenovation } from "@/conti";
import { leggiNumero } from "@/lib/formato";
import { richiediInterno } from "@/server/contesto";
import { listinoInVigore } from "@/server/moduli/renovation";
import { nomeGruppo } from "@/server/parametri";
import {
  Avviso,
  CampoImporto,
  Casella,
  Data,
  Dato,
  ElencoDati,
  EtichettaStima,
  GrigliaCampi,
  Importo,
  IntestazionePagina,
  parametro,
  Percentuale,
  Pila,
  Pulsante,
  Sezione,
  Tabella,
  type Colonna,
  type Parametri,
} from "@/ui";
import { calcolaFee, prezzoDiListino, primoErrore, vociDaOffrire, type RataCalcolatore } from "../_lib/conti";
import { AvvisoEsempio, FraseConsulente, SchedeRenovation, TabellaScaglioni } from "../parti";
import stili from "../renovation.module.css";

export const metadata: Metadata = { title: "Listino Renovation" };

const PERCORSO = "/renovation/listino";

type RigaListino = { chiave: string; nome: string; prezzo: ReactNode; nota: string };

const COLONNE_LISTINO: Colonna<RigaListino>[] = [
  { chiave: "nome", titolo: "Servizio", principale: true, cella: (r) => r.nome },
  { chiave: "prezzo", titolo: "Prezzo", cella: (r) => r.prezzo },
  { chiave: "nota", titolo: "Come si applica", cella: (r) => <span className={stili.dettagli}>{r.nota}</span> },
];

const COLONNE_RATE: Colonna<RataCalcolatore>[] = [
  {
    chiave: "tranche",
    titolo: "Tranche",
    principale: true,
    cella: (t) => (
      <>
        Tranche {t.numero} (<Percentuale frazione={t.percentuale} decimali={2} minimiDecimali={0} />)
      </>
    ),
  },
  { chiave: "importo", titolo: "Imponibile", tipo: "numero", cella: (t) => <Importo valore={t.importo} /> },
  { chiave: "iva", titolo: "IVA", tipo: "numero", cella: (t) => <Importo valore={t.totali.iva} /> },
  { chiave: "totale", titolo: "Totale", tipo: "numero", cella: (t) => <Importo valore={t.totali.totale} /> },
];

/** Un importo scritto nell'indirizzo: null se manca, «non valido» se non è un numero non negativo. */
function importoDa(testo: string | undefined): number | null | "non_valido" {
  if (testo === undefined || testo.trim() === "") return null;
  const numero = leggiNumero(testo);
  return numero === null || numero < 0 ? "non_valido" : numero;
}

function righeListino(r: ParametriRenovation): RigaListino[] {
  const righe: RigaListino[] = vociDaOffrire(r).map((v) => ({ chiave: v.voce, nome: v.nome, prezzo: v.prezzo, nota: v.nota }));
  // Il partner non è una voce dell'offerta: è quanto paghiamo noi a chi ci segnala il cliente.
  const partner = vociListino(r).find((v) => v.codice === "partner");
  const percentuale = (r.partner as Partial<ParametriRenovation["partner"]> | undefined)?.percentuale ?? null;
  if (partner) {
    righe.push({
      chiave: "partner",
      nome: partner.nome,
      prezzo: (
        <>
          <Percentuale frazione={percentuale} decimali={2} minimiDecimali={0} /> della nostra fee
        </>
      ),
      nota: partner.nota,
    });
  }
  return righe;
}

export default async function PaginaListino({ searchParams }: { searchParams: Promise<Parametri> }) {
  const utente = await richiediInterno();
  const parametri = await searchParams;
  const listino = await listinoInVigore(utente);
  const r = listino.renovation;

  const testoBudget = parametro(parametri, "budget")?.slice(0, 40);
  const testoPrezzo = parametro(parametri, "prezzo")?.slice(0, 40);
  const advisory = parametro(parametri, "advisory") === "1";
  const pacchetto = parametro(parametri, "pacchetto") === "1";
  const budget = importoDa(testoBudget);
  const prezzo = importoDa(testoPrezzo);
  const conto = typeof budget === "number" ? calcolaFee(budget, { advisory, pacchetto }, r) : null;
  const errore = conto ? primoErrore(conto.controlli) : null;
  const avvisi = conto ? conto.controlli.filter((c) => c.livello === "avviso").map((c) => c.messaggio) : [];
  const feeProgramma = typeof prezzo === "number" ? feeProgrammaInvestitori(prezzo, r) : null;
  const programmaConIva = feeProgramma !== null ? totaliConIva(feeProgramma, r.iva) : null;
  const calcolato = budget !== null || prezzo !== null;
  const prezzoAdvisory = prezzoDiListino(r, "advisory");
  const prezzoPacchetto = prezzoDiListino(r, "pacchetto");

  return (
    <>
      <IntestazionePagina
        sopratitolo="Ragoni Renovation"
        titolo="Listino"
        sottotitolo={
          <>
            In vigore dal <Data valore={listino.validoDal} />. Prezzi IVA esclusa.
          </>
        }
        azioni={
          utente.eAdmin ? (
            <Pulsante href="/impostazioni/parametri" variante="secondario" icona="matita">
              Cambia il listino
            </Pulsante>
          ) : undefined
        }
        azionePrincipale={
          <Pulsante href="#calcolatore" icona="destra">
            Calcola una fee
          </Pulsante>
        }
      >
        <SchedeRenovation attiva={PERCORSO} />
      </IntestazionePagina>

      <div className={stili.pagina}>
        <AvvisoEsempio gruppi={listino.esempio ? [nomeGruppo("renovation")] : []} />
        {listino.problemi.length > 0 ? (
          <Avviso tipo="attenzione" titolo="Il listino è incompleto">
            <ul>
              {listino.problemi.map((p) => (
                <li key={p}>{p}</li>
              ))}
            </ul>
            Le voci senza prezzo non si possono offrire finché l&apos;amministratore non le imposta.
          </Avviso>
        ) : null}

        <Sezione titolo="Servizi" descrizione="Le voci con cui si compone un'offerta, più il compenso dei partner che segnalano.">
          <Tabella didascalia="Listino di Ragoni Renovation" colonne={COLONNE_LISTINO} righe={righeListino(r)} chiave={(v) => v.chiave} />
        </Sezione>

        <Sezione titolo="Project management" descrizione="La fee si calcola a scaglioni sul budget lavori approvato, con un minimo, e si paga in tranche.">
          <ElencoDati colonne={2} etichetta="Regole del project management">
            <Dato termine="Minimo" numero>
              <Importo valore={r.projectManagement?.minimo ?? null} />
            </Dato>
            <Dato termine="Tranche">
              {Array.isArray(r.tranche) && r.tranche.length > 0 ? (
                <span>
                  {r.tranche.map((t, indice) => (
                    <span key={indice}>
                      {indice > 0 ? ", " : null}
                      <Percentuale frazione={t} decimali={2} minimiDecimali={0} />
                    </span>
                  ))}
                </span>
              ) : (
                <span>mancanti</span>
              )}
            </Dato>
            <Dato termine="Programma investitori" numero nota="Del prezzo di vendita finale">
              <Percentuale frazione={r.programmaInvestitori} decimali={2} minimiDecimali={0} />
            </Dato>
            <Dato termine="IVA sui servizi" numero nota={<EtichettaStima />}>
              <Percentuale frazione={r.iva} decimali={2} minimiDecimali={0} />
            </Dato>
          </ElencoDati>
          {Array.isArray(r.projectManagement?.scaglioni) && r.projectManagement.scaglioni.length > 0 ? (
            <ul className={stili.voci}>
              {r.projectManagement.scaglioni.map((s, indice, tutti) => {
                const da = indice === 0 ? 0 : (tutti[indice - 1]?.fino ?? 0);
                return (
                  <li key={indice}>
                    <Percentuale frazione={s.aliquota} decimali={2} minimiDecimali={0} />{" "}
                    {s.fino === null ? (
                      <>
                        oltre <Importo valore={da} decimali={0} />
                      </>
                    ) : da === 0 ? (
                      <>
                        fino a <Importo valore={s.fino} decimali={0} />
                      </>
                    ) : (
                      <>
                        da <Importo valore={da} decimali={0} /> a <Importo valore={s.fino} decimali={0} />
                      </>
                    )}
                  </li>
                );
              })}
            </ul>
          ) : null}
        </Sezione>

        <Sezione
          titolo="Calcolatore della fee"
          id="calcolatore"
          descrizione="Dal budget lavori: fee per scaglione, minimo, advisory e pacchetto già pagati, tranche e IVA. Con il listino in vigore oggi."
        >
          <div className={stili.calcolatore}>
            <form action={`${PERCORSO}#calcolatore`} method="get" className={stili.moduloStretto}>
              <Pila>
                <GrigliaCampi>
                  <CampoImporto
                    etichetta="Budget lavori"
                    nome="budget"
                    larghezza="meta"
                    defaultValue={testoBudget}
                    errore={budget === "non_valido" ? "Scrivi un importo, per esempio 150.000." : undefined}
                    placeholder="150.000"
                    aiuto="Il budget approvato dei lavori, IVA esclusa."
                  />
                  <CampoImporto
                    etichetta="Prezzo di vendita"
                    nome="prezzo"
                    larghezza="meta"
                    defaultValue={testoPrezzo}
                    errore={prezzo === "non_valido" ? "Scrivi un importo, per esempio 300.000." : undefined}
                    placeholder="300.000"
                    aiuto="Solo per il programma investitori."
                    facoltativo
                  />
                  <Casella
                    etichetta="Ha già pagato l'advisory preliminare"
                    nome="advisory"
                    defaultChecked={advisory}
                    aiuto={prezzoAdvisory === null ? "Prezzo mancante nel listino." : "Si scala dalla fee."}
                  />
                  <Casella
                    etichetta="Ha già pagato il pacchetto preventivi e computo"
                    nome="pacchetto"
                    defaultChecked={pacchetto}
                    aiuto={prezzoPacchetto === null ? "Prezzo mancante nel listino." : "Si scala dalla fee."}
                  />
                </GrigliaCampi>
                <div className={stili.comandi}>
                  <Pulsante type="submit" icona="destra">
                    Calcola
                  </Pulsante>
                  {calcolato ? (
                    <Pulsante href={`${PERCORSO}#calcolatore`} variante="filo">
                      Azzera
                    </Pulsante>
                  ) : null}
                </div>
              </Pila>
            </form>

            <div className={stili.risultato} aria-live="polite">
              {!calcolato ? (
                <p className={stili.piccolo}>Scrivi il budget lavori e premi «Calcola»: qui compaiono fee, tranche e IVA.</p>
              ) : null}
              {conto && errore ? (
                <Avviso tipo="errore" titolo="La fee non si calcola">
                  {errore}
                </Avviso>
              ) : null}
              {conto && !errore && conto.netta && conto.totali ? (
                <Pila>
                  <ElencoDati colonne={2} etichetta="La fee calcolata">
                    <Dato termine="Fee di listino" numero nota={conto.fee.minimoApplicato ? "È la minima: gli scaglioni danno meno" : undefined}>
                      <Importo valore={conto.fee.fee} />
                    </Dato>
                    <Dato termine="Scalati" numero nota="Advisory e pacchetto già pagati">
                      <Importo valore={conto.scalati} />
                    </Dato>
                    <Dato termine="Fee netta" numero totale>
                      <Importo valore={conto.netta.feeNetta} />
                    </Dato>
                    <Dato
                      termine={
                        <>
                          Con IVA <Percentuale frazione={conto.totali.aliquota} decimali={2} minimiDecimali={0} />
                        </>
                      }
                      numero
                      nota={
                        <>
                          Somma delle tranche, ognuna con la sua IVA. <EtichettaStima />
                        </>
                      }
                    >
                      <Importo valore={conto.totali.totale} />
                    </Dato>
                  </ElencoDati>
                  {avvisi.map((a) => (
                    <Avviso key={a} tipo="attenzione">
                      {a}
                    </Avviso>
                  ))}
                  <TabellaScaglioni fee={conto.fee} didascalia="Fee per scaglione sul budget scritto" />
                  {conto.rate.length > 0 ? (
                    <Tabella
                      didascalia="Tranche della fee netta"
                      colonne={COLONNE_RATE}
                      righe={conto.rate}
                      chiave={(t) => String(t.numero)}
                      densa
                      totali={{ importo: <Importo valore={conto.totali.imponibile} />, iva: <Importo valore={conto.totali.iva} />, totale: <Importo valore={conto.totali.totale} /> }}
                      nota={
                        <div className={stili.legenda}>
                          <p>
                            IVA e totali: <EtichettaStima />
                          </p>
                        </div>
                      }
                    />
                  ) : null}
                </Pila>
              ) : null}
              {prezzo !== null && prezzo !== "non_valido" ? (
                feeProgramma !== null && programmaConIva ? (
                  <ElencoDati colonne={2} etichetta="Programma investitori">
                    <Dato termine="Fee del programma investitori" numero>
                      <Importo valore={feeProgramma} />
                    </Dato>
                    <Dato termine="Con IVA" numero nota={<EtichettaStima />}>
                      <Importo valore={programmaConIva.totale} />
                    </Dato>
                  </ElencoDati>
                ) : (
                  <Avviso tipo="attenzione" titolo="Programma investitori non calcolabile">
                    La percentuale del programma investitori manca nel listino.
                  </Avviso>
                )
              ) : null}
            </div>
          </div>
        </Sezione>

        <FraseConsulente />
      </div>
    </>
  );
}
