// Cassa, Movimenti: tutti i movimenti, con i filtri per salvadanaio, tipo, voce e periodo
// nell'indirizzo (GET), i totali di quelli filtrati e, in alto, i numeri della cassa: somma dei
// salvadanai (quanto deve esserci in banca), ultima quadratura, righe della banca da abbinare.
// Solo per gli interni. I conti (saldi, effetto in banca) li fa il motore, non la pagina.
import type { Metadata } from "next";
import { formatoData } from "@/lib/formato";
import { richiediInterno } from "@/server/contesto";
import { elencoMovimenti, ORDINI_MOVIMENTI, panoramicaCassa, type OrdineMovimenti, type RigaMovimento } from "@/server/moduli/cassa";
import {
  Assente,
  Avviso,
  CampoData,
  conParametri,
  Data,
  Dato,
  ElencoDati,
  Filtri,
  GruppoKpi,
  Importo,
  IntestazionePagina,
  Kpi,
  leggiOrdinamento,
  MenuOrdina,
  Numero,
  paginaDa,
  Paginazione,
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
import { EffettoBanca, EtichettePagamento, EtichettaTipo, SalvadanaiMovimento, SchedeCassa } from "./_parti/parti";
import {
  dataDaFiltro,
  eUuid,
  eVoce,
  FILTRI_SOLO,
  gruppiSalvadanai,
  NOMI_FILTRI_SOLO,
  NOMI_TIPI,
  NOMI_VOCI,
  OPZIONI_VOCI,
  TIPI_MOVIMENTO,
  VOCI,
  type OpzioneSalvadanaio,
} from "./valori";
import stili from "./cassa.module.css";

export const metadata: Metadata = { title: "Cassa" };

const PERCORSO = "/cassa";
const PER_PAGINA = 50;
const ORDINI = Object.keys(ORDINI_MOVIMENTI) as OrdineMovimenti[];
const FILTRI = ["salvadanaio", "tipo", "voce", "dal", "al", "q", "solo"] as const;

const COLONNE: Colonna<RigaMovimento>[] = [
    {
      chiave: "descrizione",
      titolo: "Movimento",
      principale: true,
      larghezza: "larga",
      cella: (m) => (
        <>
          <span className={stili.descrizione}>{m.descrizione}</span>
          <span className={stili.dettagli}>
            {[m.voce && eVoce(m.voce) ? NOMI_VOCI[m.voce] : null, m.contatto_nome, m.abbinato ? "Abbinato alla banca" : null, m.documento_id ? "Con documento" : null]
              .filter(Boolean)
              .join(" · ")}
          </span>
        </>
      ),
    },
    { chiave: "data", titolo: "Data", ordinabile: true, primoVerso: "desc", telefono: "testa", cella: (m) => <Data valore={m.data} /> },
    {
      chiave: "tipo",
      titolo: "Tipo",
      cella: (m) => (
        <span className={stili.etichette}>
          <EtichettaTipo tipo={m.tipo} />
          <EtichettePagamento tipo={m.tipo} fuoriBanca={m.fuori_banca} previsto={m.previsto} />
        </span>
      ),
    },
    { chiave: "salvadanaio", titolo: "Salvadanaio", cella: (m) => <SalvadanaiMovimento salvadanaio={m.salvadanaio} arrivo={m.arrivo} collegamento={false} /> },
    { chiave: "importo", titolo: "Importo", tipo: "numero", ordinabile: true, primoVerso: "desc", cella: (m) => <Importo valore={m.importo} /> },
    {
      chiave: "effetto",
      titolo: "In banca",
      tipo: "numero",
      cella: (m) => <EffettoBanca effetto={m.effetto} fuoriBanca={m.fuori_banca} previsto={m.previsto} />,
    },
];

export default async function PaginaMovimenti({ searchParams }: { searchParams: Promise<Parametri> }) {
  const utente = await richiediInterno();
  const parametri = await searchParams;

  const conti = await panoramicaCassa(utente);
  const opzioniSalvadanai: OpzioneSalvadanaio[] = conti.salvadanai.map((s) => ({ id: s.id, tipo: s.tipo, nome: s.nomeVisibile, attivo: s.attivo }));

  // Filtri dall'indirizzo: solo valori permessi, il resto si ignora.
  const idSalvadanaio = parametro(parametri, "salvadanaio");
  const salvadanaio = eUuid(idSalvadanaio) ? conti.salvadanai.find((s) => s.id === idSalvadanaio) : undefined;
  const tipo = parametroTra(parametri, "tipo", TIPI_MOVIMENTO);
  const voce = parametroTra(parametri, "voce", VOCI);
  const dal = dataDaFiltro(parametro(parametri, "dal"));
  const al = dataDaFiltro(parametro(parametri, "al"));
  const testo = parametro(parametri, "q")?.trim().slice(0, 200) || undefined;
  const solo = parametroTra(parametri, "solo", FILTRI_SOLO);
  const ordinamento = leggiOrdinamento(parametri, { percorso: PERCORSO, consentite: ORDINI, predefinito: { chiave: "data", verso: "desc" } });
  const ordina = ORDINI.find((o) => o === ordinamento.chiave) ?? "data";
  const pagina = paginaDa(parametri);

  const { righe, totale, totali } = await elencoMovimenti(utente, {
    salvadanaio: salvadanaio?.id,
    tipo,
    voce,
    dal,
    al,
    testo,
    solo,
    ordina,
    verso: ordinamento.verso,
    pagina,
    perPagina: PER_PAGINA,
  });

  const togli = (nome: string) => conParametri(PERCORSO, parametri, { [nome]: null, pagina: null, esito: null });
  const attivi: FiltroAttivo[] = [
    ...(salvadanaio ? [{ etichetta: `Salvadanaio: ${salvadanaio.nomeVisibile}`, rimuovi: togli("salvadanaio") }] : []),
    ...(tipo ? [{ etichetta: `Tipo: ${NOMI_TIPI[tipo]}`, rimuovi: togli("tipo") }] : []),
    ...(voce ? [{ etichetta: `Voce: ${NOMI_VOCI[voce]}`, rimuovi: togli("voce") }] : []),
    ...(dal ? [{ etichetta: `Dal ${formatoData(dal)}`, rimuovi: togli("dal") }] : []),
    ...(al ? [{ etichetta: `Al ${formatoData(al)}`, rimuovi: togli("al") }] : []),
    ...(testo ? [{ etichetta: `Testo: ${testo}`, rimuovi: togli("q") }] : []),
    ...(solo ? [{ etichetta: NOMI_FILTRI_SOLO[solo], rimuovi: togli("solo") }] : []),
  ];
  const senzaFiltri = conParametri(PERCORSO, parametri, { ...Object.fromEntries(FILTRI.map((f) => [f, null])), pagina: null, esito: null });
  // Dalla scheda di un movimento si torna qui, con filtri, ordine e pagina com'erano.
  const torna = conParametri(PERCORSO, parametri, { esito: null });
  const nuovo = conParametri("/cassa/nuovo", {}, { salvadanaio: salvadanaio?.id, torna });
  const ultima = conti.ultimaQuadratura;
  const cosa = totale === 1 ? "movimento" : "movimenti";

  return (
    <>
      <IntestazionePagina
        titolo="Cassa"
        sottotitolo="Il conto comune è la banca: ogni euro sta in un salvadanaio, di una persona o di un'operazione."
        azionePrincipale={
          conti.salvadanai.length > 0 ? (
            <Pulsante href={nuovo} icona="piu">
              Nuovo movimento
            </Pulsante>
          ) : undefined
        }
      >
        <SchedeCassa attiva="/cassa" daAbbinare={conti.righeDaAbbinare} />
      </IntestazionePagina>

      <div className={stili.pagina}>
        <MessaggioFlash parametri={parametri} />

        {conti.salvadanai.length === 0 ? (
          <Vuoto
            titolo="Non c'è ancora nessun salvadanaio"
            azione={
              <Pulsante href="/cassa/salvadanai/nuovo" icona="piu">
                Crea il primo salvadanaio
              </Pulsante>
            }
          >
            Ogni movimento sta in un salvadanaio: uno per ogni socio o investitore (i soldi non ancora messi in un&apos;operazione) e uno per ogni
            operazione.
          </Vuoto>
        ) : (
          <>
            <GruppoKpi etichetta="La cassa in numeri">
              <Kpi
                etichetta="Somma dei salvadanai"
                valore={<Importo valore={conti.somma} />}
                nota="Deve essere uguale al saldo della banca"
                href="/cassa/salvadanai"
              />
              <Kpi
                etichetta="Ultima quadratura"
                valore={ultima ? <Importo valore={ultima.differenza} segno /> : <Assente />}
                tono={ultima ? (ultima.differenza === 0 ? "positivo" : "negativo") : "attenzione"}
                giudizio={ultima ? (ultima.differenza === 0 ? "quadra" : "non quadra") : "da fare"}
                nota={ultima ? <>Differenza al <Data valore={ultima.data} /></> : "Nessun controllo: confronta con la banca"}
                href="/cassa/quadratura"
              />
              <Kpi
                etichetta="Righe della banca da abbinare"
                valore={<Numero valore={conti.righeDaAbbinare} />}
                tono={conti.righeDaAbbinare > 0 ? "attenzione" : "neutro"}
                nota="Dagli estratti conto importati"
                href="/cassa/estratti"
              />
              <Kpi
                etichetta="Spese pagate di tasca"
                valore={<Importo valore={conti.speseDiTasca} />}
                nota="Prestiti delle persone alle operazioni"
                href="/cassa/salvadanai#chi-ha-messo-cosa"
              />
            </GruppoKpi>

            {conti.avvisi.length > 0 ? (
              <Avviso tipo="attenzione" titolo="Movimenti che non contano">
                {conti.avvisi.join(" ")}
              </Avviso>
            ) : null}

            <section aria-labelledby="titolo-movimenti" className={stili.elenco}>
              <h2 id="titolo-movimenti" className="solo-lettori">
                Movimenti
              </h2>
              <Filtri
                azione={PERCORSO}
                etichetta="Filtra i movimenti"
                ricerca={{ etichetta: "Cerca nella descrizione, nelle note o un importo", valore: testo, segnaposto: "Notaio, bonifico, 1.250,50" }}
                attivi={attivi}
                azzera={senzaFiltri}
                conservati={{ ordina: parametro(parametri, "ordina"), verso: parametro(parametri, "verso") }}
                risultati={`${totale} ${cosa}`}
              >
                <Selezione
                  etichetta="Salvadanaio"
                  nome="salvadanaio"
                  vuota="Tutti"
                  defaultValue={salvadanaio?.id ?? ""}
                  opzioni={gruppiSalvadanai(opzioniSalvadanai, { includi: opzioniSalvadanai.map((s) => s.id) })}
                />
                <Selezione
                  etichetta="Tipo"
                  nome="tipo"
                  vuota="Tutti"
                  defaultValue={tipo ?? ""}
                  opzioni={TIPI_MOVIMENTO.map((t) => ({ valore: t, etichetta: NOMI_TIPI[t] }))}
                />
                <Selezione etichetta="Voce" nome="voce" vuota="Tutte" defaultValue={voce ?? ""} opzioni={OPZIONI_VOCI} />
                <CampoData etichetta="Dal" nome="dal" defaultValue={dal ?? ""} larghezza="meta" />
                <CampoData etichetta="Al" nome="al" defaultValue={al ?? ""} larghezza="meta" />
                <Selezione
                  etichetta="Mostra"
                  nome="solo"
                  vuota="Tutti i movimenti"
                  defaultValue={solo ?? ""}
                  opzioni={FILTRI_SOLO.map((f) => ({ valore: f, etichetta: NOMI_FILTRI_SOLO[f] }))}
                />
              </Filtri>

              {salvadanaio ? (
                <Avviso
                  tipo="info"
                  variante="striscia"
                  titolo={`Solo «${salvadanaio.nomeVisibile}»`}
                  azioni={
                    <Pulsante href={`/cassa/salvadanai/${salvadanaio.id}`} variante="secondario" dimensione="piccolo">
                      Libro cassa
                    </Pulsante>
                  }
                >
                  Saldo a oggi: <Importo valore={salvadanaio.saldo} />
                </Avviso>
              ) : null}

              {totale > 0 ? (
                <ElencoDati colonne={2} etichetta={`Totali dei ${totale} ${cosa}`}>
                  <Dato termine="Entrate in banca" numero>
                    <Importo valore={totali.entrate} />
                  </Dato>
                  <Dato termine="Uscite dalla banca" numero>
                    <Importo valore={totali.uscite} />
                  </Dato>
                  <Dato termine="Da incassare" numero>
                    <Importo valore={totali.daIncassare} />
                  </Dato>
                  <Dato termine="Da pagare" numero>
                    <Importo valore={totali.daPagare} />
                  </Dato>
                  <Dato termine="Spese di tasca (prestiti)" numero>
                    <Importo valore={totali.diTasca} />
                  </Dato>
                </ElencoDati>
              ) : null}

              <MenuOrdina
                ordinamento={ordinamento}
                opzioni={[
                  { chiave: "data", verso: "desc", etichetta: "Più recenti" },
                  { chiave: "data", verso: "asc", etichetta: "Più vecchi" },
                  { chiave: "importo", verso: "desc", etichetta: "Importo più alto" },
                  { chiave: "importo", verso: "asc", etichetta: "Importo più basso" },
                ]}
              />
              <Tabella
                didascalia={`Movimenti, pagina ${pagina}`}
                colonne={COLONNE}
                righe={righe}
                chiave={(m) => m.id}
                ordinamento={ordinamento}
                collegamento={(m) => conParametri(`/cassa/${m.id}`, {}, { torna })}
                vuoto={
                  attivi.length > 0 ? (
                    <Vuoto
                      titolo="Nessun movimento con questi filtri"
                      azione={
                        <Pulsante href={senzaFiltri} variante="secondario">
                          Azzera i filtri
                        </Pulsante>
                      }
                    />
                  ) : (
                    <Vuoto
                      titolo="Nessun movimento"
                      azione={
                        <Pulsante href={nuovo} icona="piu">
                          Registra il primo movimento
                        </Pulsante>
                      }
                    >
                      Oppure importa un estratto conto: ogni riga della banca diventa un movimento con un tocco.
                    </Vuoto>
                  )
                }
              />
              <Paginazione pagina={pagina} totale={totale} perPagina={PER_PAGINA} percorso={PERCORSO} parametri={parametri} cosa={["movimento", "movimenti"]} />
            </section>
          </>
        )}
      </div>
    </>
  );
}
