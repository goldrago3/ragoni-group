// Lo scadenzario: tutto quello che scade, una settimana sotto l'altra, come un'agenda. In cima le
// voci con la data passata e ancora aperte (filo rosso: da fare subito), poi questa settimana, la
// prossima e le seguenti fino all'orizzonte scelto; anche le settimane libere, in una riga sola,
// così si vede che lo sono. Ogni giorno ha il suo nome a sinistra («Oggi», «Venerdì») e le sue
// voci accanto, una per riga: tipo, che cosa, importo. Le voci vengono da più parti (vista public.scadenzario, 0010): scadenze scritte a mano,
// fatture da incassare o da pagare, versamenti e rimborsi degli investitori, aste e visite,
// prossime mosse, attività dei cantieri. Ognuna porta alla sua scheda; le scadenze scritte a mano
// si chiudono da qui con «Fatta». Filtri nell'indirizzo: ?mostra= (gruppo) e ?settimane=.
import type { Metadata } from "next";
import Link from "next/link";
import type { ReactNode } from "react";
import { adesso, dataIso, formatoGiorno } from "@/lib/formato";
import { richiediInterno } from "@/server/contesto";
import { scadenzario, scadenzeChiuse } from "@/server/moduli/fatture";
import {
  Assente,
  conParametri,
  Data,
  DataRelativa,
  EtichettaStato,
  GruppoKpi,
  Importo,
  IntestazionePagina,
  Kpi,
  Numero,
  parametroTra,
  Pulsante,
  Schede,
  Sezione,
  Vuoto,
  type Parametri,
} from "@/ui";
import { MessaggioFlash } from "@/ui/server";
import { notaSomma, riassuntoAgenda, valoreSomma } from "./_lib/riassunto";
import { dividiPerSettimana, nomeGiorno, perGiorno, type Giorno } from "./_lib/settimane";
import { statoScadenzaAzione } from "./azioni";
import {
  GRUPPI,
  GRUPPI_SCADENZARIO,
  indirizzoRiferimento,
  indirizzoVoce,
  NOMI_GRUPPI,
  NOMI_ORIZZONTI,
  NOMI_STATI_SCADENZA,
  NOMI_TIPI_SCADENZARIO,
  ORIZZONTI,
  PROSSIMI_ORIZZONTI,
  righeVoce,
  TONI_TIPI_SCADENZARIO,
  type GruppoScadenzario,
  type SommaScadenzario,
  type VoceScadenzario,
} from "./tipi";
import stili from "./scadenze.module.css";

export const metadata: Metadata = { title: "Scadenzario" };

const PERCORSO = "/scadenze";
const ORIZZONTE_PREDEFINITO = "8";

/** Una somma del riassunto: «—» se ci sono voci ma nessuna ha l'importo, perché lì 0 € sarebbe falso. */
function ValoreSomma({ somma }: { somma: SommaScadenzario }) {
  const valore = valoreSomma(somma);
  return valore === null ? <Assente /> : <Importo valore={valore} decimali={0} />;
}

export default async function PaginaScadenze({ searchParams }: { searchParams: Promise<Parametri> }) {
  const utente = await richiediInterno();
  const parametri = await searchParams;
  const oggi = dataIso(adesso());
  const mostra = parametroTra(parametri, "mostra", GRUPPI);
  const orizzonte = parametroTra(parametri, "settimane", ORIZZONTI, ORIZZONTE_PREDEFINITO);
  const settimane = Number(orizzonte);

  const [{ voci, scadute: quanteScadute, fine, somme }, chiuse] = await Promise.all([
    scadenzario(utente, { settimane, gruppo: mostra, oggi }),
    scadenzeChiuse(utente, 10),
  ]);
  const agenda = dividiPerSettimana(voci, oggi, settimane);
  const riassunto = riassuntoAgenda(agenda);
  const questa = agenda.settimane[0];
  const conSoldi = !mostra || mostra === "soldi";
  const chiuseQui = chiuse.filter((c) => !mostra || (GRUPPI_SCADENZARIO[mostra] as readonly string[]).includes(c.tipo));
  const vuoto = voci.length === 0;

  const con = (modifiche: Record<string, string | null>) => conParametri(PERCORSO, parametri, { ...modifiche, esito: null });
  const ritorno = { mostra, settimane: orizzonte };

  return (
    <>
      <IntestazionePagina
        titolo="Scadenzario"
        briciole={[{ etichetta: "Documenti" }]}
        sottotitolo="Tutto quello che scade, settimana per settimana: fatture, tasse, rate degli investitori, aste, visite e lavori. Ogni voce porta alla sua scheda."
        azioni={
          <Pulsante href="/fatture" variante="secondario" icona="documenti">
            Fatture
          </Pulsante>
        }
        azionePrincipale={
          <Pulsante href={`${PERCORSO}/nuova`} icona="piu">
            Nuova scadenza
          </Pulsante>
        }
      />

      <div className={stili.pagina}>
        <MessaggioFlash parametri={parametri} />

        <GruppoKpi etichetta="Lo scadenzario in breve">
          <Kpi
            etichetta="Scadute"
            valore={<Numero valore={quanteScadute} />}
            nota="data passata, ancora aperte"
            tono={quanteScadute > 0 ? "negativo" : "positivo"}
            giudizio={quanteScadute > 0 ? "da chiudere" : "nessuna"}
            href={quanteScadute > 0 ? "#scadute" : undefined}
          />
          {questa ? (
            <Kpi etichetta="Questa settimana" valore={<Numero valore={riassunto.questaSettimana} />} nota="da oggi a domenica" href={`#settimana-${questa.inizio}`} />
          ) : null}
          {conSoldi ? (
            <>
              <Kpi
                etichetta="Da pagare"
                valore={<ValoreSomma somma={somme.daPagare} />}
                nota={notaSomma(somme.daPagare, `fisco compreso, fino a ${formatoGiorno(fine)}, scadute comprese`)}
              />
              <Kpi
                etichetta="Da incassare"
                valore={<ValoreSomma somma={somme.daIncassare} />}
                nota={notaSomma(somme.daIncassare, `fino a ${formatoGiorno(fine)}, scadute comprese`)}
              />
            </>
          ) : null}
        </GruppoKpi>

        <div className={stili.filtri}>
          <Schede
            etichetta="Che cosa mostrare"
            schede={[{ etichetta: "Tutto", href: con({ mostra: null }) }, ...GRUPPI.map((g) => ({ etichetta: NOMI_GRUPPI[g], href: con({ mostra: g }) }))]}
            attiva={con({ mostra: mostra ?? null })}
          />
          <div className={stili.orizzonte}>
            <span className={stili.orizzonteTitolo} aria-hidden="true">
              Fino a
            </span>
            <Schede
              className={stili.schedeOrizzonte}
              etichetta="Fin dove guardare"
              schede={ORIZZONTI.map((o) => ({ etichetta: NOMI_ORIZZONTI[o], href: con({ settimane: o === ORIZZONTE_PREDEFINITO ? null : o }) }))}
              attiva={con({ settimane: orizzonte === ORIZZONTE_PREDEFINITO ? null : orizzonte })}
            />
          </div>
        </div>

        {agenda.scadute.length > 0 ? (
          <Sezione
            id="scadute"
            titolo={`Scadute: ${quanteScadute}`}
            descrizione="La data è passata e sono ancora aperte: da fare, pagare o incassare. O da chiudere, se sono già fatte."
            className={stili.scadute}
          >
            {quanteScadute > agenda.scadute.length ? (
              <p className={stili.nota}>
                Ne mostriamo {agenda.scadute.length} su {quanteScadute}, dalle più vecchie.
              </p>
            ) : null}
            <Giorni
              giorni={perGiorno(agenda.scadute)}
              ritorno={ritorno}
              quando={(giorno) => (
                <>
                  <DataRelativa valore={giorno.data} tipo="scadenza" oggi={oggi} mostraData={false} />
                  <span className="solo-lettori">, </span>
                  <Data valore={giorno.data} formato="giorno" className={stili.quandoData} />
                </>
              )}
            />
          </Sezione>
        ) : null}

        {vuoto ? (
          <Vuoto
            titolo={mostra ? `Niente tra «${NOMI_GRUPPI[mostra]}» ${PROSSIMI_ORIZZONTI[orizzonte]}.` : `Niente in scadenza ${PROSSIMI_ORIZZONTI[orizzonte]}.`}
            azione={
              mostra ? (
                <Pulsante href={con({ mostra: null })} variante="secondario">
                  Mostra tutto
                </Pulsante>
              ) : (
                <Pulsante href={`${PERCORSO}/nuova`} icona="piu">
                  Aggiungi una scadenza
                </Pulsante>
              )
            }
          >
            Fatture aperte, aste, visite, rate degli investitori e attività dei cantieri compaiono qui da sole. Le altre scadenze (tasse,
            assicurazioni, rinnovi) si aggiungono a mano.
          </Vuoto>
        ) : (
          agenda.settimane.map((settimana) =>
            settimana.voci.length === 0 ? (
              // Una settimana libera: una riga sola, senza pannello.
              <section key={settimana.inizio} id={`settimana-${settimana.inizio}`} className={stili.libera} aria-labelledby={`titolo-${settimana.inizio}`}>
                <h2 id={`titolo-${settimana.inizio}`} className={stili.liberaTitolo}>
                  {settimana.titolo}
                </h2>
                <p className={stili.liberaTesto}>{settimana.periodo}: niente in scadenza.</p>
              </section>
            ) : (
              <Sezione key={settimana.inizio} id={`settimana-${settimana.inizio}`} titolo={settimana.titolo} descrizione={settimana.periodo}>
                <Giorni
                  giorni={perGiorno(settimana.voci)}
                  ritorno={ritorno}
                  oggi={oggi}
                  quando={(giorno) => {
                    const nome = nomeGiorno(giorno.data, oggi);
                    return (
                      <>
                        <span className={stili.quandoNome}>{nome.nome}</span>
                        <span className="solo-lettori">, </span>
                        <time dateTime={giorno.data} className={stili.quandoData}>
                          {nome.data}
                        </time>
                      </>
                    );
                  }}
                />
              </Sezione>
            ),
          )
        )}

        {chiuseQui.length > 0 ? (
          <details className={stili.chiuse}>
            <summary className={stili.chiuseTitolo}>Fatte o annullate di recente ({chiuseQui.length})</summary>
            <p className={stili.nota}>Le ultime scadenze scritte a mano chiuse. Se una è stata chiusa per sbaglio, dalla sua scheda si riapre.</p>
            <ul className={stili.elencoChiuse}>
              {chiuseQui.map((c) => (
                <li key={c.id}>
                  <Link href={`${PERCORSO}/${c.id}`} className={stili.collegamento}>
                    {c.titolo}
                  </Link>
                  <span className={stili.sotto}>
                    {NOMI_STATI_SCADENZA[c.stato]}, <Data valore={c.data} />
                  </span>
                </li>
              ))}
            </ul>
          </details>
        ) : null}
      </div>
    </>
  );
}

/** Una chiave stabile: la stessa asta dà più voci (termine, gara, visita), con la stessa fonte. */
function chiave(voce: VoceScadenzario, indice: number): string {
  return `${voce.fonte}-${voce.fonte_id}-${voce.tipo}-${voce.data}-${indice}`;
}

type Ritorno = { mostra: GruppoScadenzario | undefined; settimane: string };

/** I giorni di un gruppo: a sinistra quando (lo scrive chi chiama), accanto le voci di quel giorno. */
function Giorni({
  giorni,
  quando,
  ritorno,
  oggi,
}: {
  giorni: Giorno<VoceScadenzario>[];
  quando: (giorno: Giorno<VoceScadenzario>) => ReactNode;
  /** I filtri della pagina, per tornare dove si era dopo «Fatta». */
  ritorno: Ritorno;
  /** Il giorno da segnare come oggi, dove serve. */
  oggi?: string;
}) {
  return (
    <ol className={stili.giorni}>
      {giorni.map((giorno) => (
        <li key={giorno.data} className={stili.giorno}>
          <h3 className={stili.quando} data-oggi={giorno.data === oggi ? "" : undefined}>
            {quando(giorno)}
          </h3>
          <ul className={stili.voci}>
            {giorno.voci.map((voce, i) => (
              <VoceAgenda key={chiave(voce, i)} voce={voce} ritorno={ritorno} />
            ))}
          </ul>
        </li>
      ))}
    </ol>
  );
}

function VoceAgenda({ voce, ritorno }: { voce: VoceScadenzario; ritorno: Ritorno }) {
  const scheda = indirizzoVoce(voce);
  const cosa = indirizzoRiferimento(voce);
  // Il titolo e, sotto in piccolo, di chi o dove e il codice con il nome (tipi.ts, righeVoce).
  const { principale, dove, nome } = righeVoce(voce);
  const asta = voce.tipo === "asta_termine" || voce.tipo === "asta_gara";
  return (
    <li className={stili.voce}>
      <div className={stili.voceTipo}>
        <EtichettaStato tono={TONI_TIPI_SCADENZARIO[voce.tipo] ?? "neutro"}>{NOMI_TIPI_SCADENZARIO[voce.tipo] ?? "Altro"}</EtichettaStato>
        {voce.ora ? <span className={stili.ora}>ore {voce.ora}</span> : null}
      </div>
      <div className={stili.voceCorpo}>
        <p className={stili.voceTitolo}>{scheda ? <Link href={scheda}>{principale}</Link> : principale}</p>
        {dove || voce.codice ? (
          <p className={stili.sottoVoce}>
            {dove}
            {dove && voce.codice ? ", " : null}
            {voce.codice ? (
              cosa ? (
                <Link href={cosa} className={stili.codice}>
                  {voce.codice}
                </Link>
              ) : (
                <span className={stili.codice}>{voce.codice}</span>
              )
            ) : null}
            {nome ? ` ${nome}` : null}
          </p>
        ) : null}
      </div>
      {voce.importo !== null || voce.fonte === "scadenze" ? (
        <div className={stili.voceFine}>
          {voce.importo !== null ? (
            <span className={stili.importo}>
              <Importo valore={voce.importo} />
              {asta ? <span className={stili.importoNota}>offerta minima</span> : null}
            </span>
          ) : null}
          {voce.fonte === "scadenze" ? (
            <form action={statoScadenzaAzione}>
              <input type="hidden" name="scadenza" value={voce.fonte_id} />
              <input type="hidden" name="stato" value="fatta" />
              <input type="hidden" name="ritorno" value="elenco" />
              {ritorno.mostra ? <input type="hidden" name="mostra" value={ritorno.mostra} /> : null}
              <input type="hidden" name="settimane" value={ritorno.settimane} />
              <Pulsante type="submit" variante="secondario" dimensione="piccolo" aria-label={`Segna fatta: ${voce.titolo}`}>
                Fatta
              </Pulsante>
            </form>
          ) : null}
        </div>
      ) : null}
    </li>
  );
}
