// La scheda di un incarico Renovation: il cliente, l'offerta da cui nasce, il cantiere e il
// contratto; la fee (di listino, scalati, concordata, con l'IVA stimata e gli scaglioni); le
// tranche da fatturare e incassare; il compenso del partner che ha segnalato il cliente. Nasce in
// bozza e diventa attivo quando il contratto è firmato.
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import type { ReactNode } from "react";
import { totaliConIva } from "@/conti";
import { adesso, dataIso } from "@/lib/formato";
import { richiediInterno } from "@/server/contesto";
import { schedaIncarico, type RigaTranche } from "@/server/moduli/renovation";
import {
  Assente,
  Avviso,
  CampoData,
  Data,
  DataRelativa,
  Dato,
  Dialogo,
  ElencoDati,
  EtichettaStima,
  Importo,
  IntestazionePagina,
  MenuAzioni,
  Percentuale,
  Pulsante,
  SeparatoreAzioni,
  Sezione,
  Tabella,
  VoceAzione,
  Vuoto,
  type Colonna,
  type Parametri,
} from "@/ui";
import { MessaggioFlash } from "@/ui/server";
import { Storico } from "../../../_parti/Storico";
import { compensiPartner, feeDiListino, primoErrore, riepilogoTranche, scostamentoFee, type CompensoTranche } from "../../_lib/conti";
import { cambiaStatoIncaricoAzione, cambiaStatoTrancheAzione, eliminaIncaricoAzione, firmaIncaricoAzione, ricalcolaTrancheAzione } from "../../azioni";
import { AvvisoEsempio, EtichettaIncarico, EtichettaTranche, FraseConsulente, NomeCantiere, NomeCliente, TabellaScaglioni } from "../../parti";
import { NOMI_STORICO_INCARICO } from "../../tipi";
import {
  comandoIncarico,
  comandoTranche,
  MASSIMO_TRANCHE,
  NOMI_SERVIZI,
  PASSAGGI_TRANCHE,
  passaggiIncarico,
  type StatoIncarico,
  type StatoTranche,
} from "../../valori";
import stili from "../../renovation.module.css";

export const metadata: Metadata = { title: "Incarico Renovation" };

const MODULO_STATO = "modulo-stato-incarico";

function moduloTranche(t: { id: string }): string {
  return `stato-tranche-${t.id}`;
}

/** Il passo successivo di una tranche non ancora incassata. */
function prossimoPasso(stato: StatoTranche): StatoTranche | null {
  return stato === "da_fatturare" ? "fatturata" : stato === "fatturata" ? "incassata" : null;
}

function colonneTranche(base: string, oggi: string, statoIncarico: StatoIncarico): Colonna<RigaTranche>[] {
  const modificabile = statoIncarico === "bozza" || statoIncarico === "attivo";
  const siFattura = statoIncarico === "attivo" || statoIncarico === "concluso";
  return [
    {
      chiave: "tranche",
      titolo: "Tranche",
      principale: true,
      cella: (t) => (
        <span className={stili.persona}>
          <span>
            {t.numero}. {t.descrizione}
          </span>
          {t.percentuale !== null ? (
            <span className={stili.dettagli}>
              <Percentuale frazione={t.percentuale} decimali={2} minimiDecimali={0} /> della fee
            </span>
          ) : null}
        </span>
      ),
    },
    { chiave: "stato", titolo: "Stato", telefono: "testa", cella: (t) => <EtichettaTranche stato={t.stato} /> },
    {
      chiave: "scadenza",
      titolo: "Scadenza",
      larghezza: "stretta",
      cella: (t) =>
        t.scadenza ? (
          t.stato !== "incassata" && statoIncarico === "attivo" ? (
            <DataRelativa valore={t.scadenza} tipo="scadenza" oggi={oggi} />
          ) : (
            <Data valore={t.scadenza} />
          )
        ) : (
          <Assente />
        ),
    },
    { chiave: "importo", titolo: "Importo", tipo: "numero", cella: (t) => <Importo valore={t.importo} /> },
    {
      chiave: "azioni",
      titolo: <span className="solo-lettori">Comandi</span>,
      etichetta: "Comandi",
      tipo: "azioni",
      cella: (t) =>
        siFattura || modificabile ? (
          <MenuAzioni etichetta={`Comandi della tranche ${t.numero}`} soloIcona>
            {siFattura
              ? PASSAGGI_TRANCHE[t.stato].map((a) => (
                  <VoceAzione key={a} type="submit" form={moduloTranche(t)} name="stato" value={a}>
                    {comandoTranche(t.stato, a)}
                  </VoceAzione>
                ))
              : null}
            {modificabile ? (
              <VoceAzione href={`${base}/tranche/${t.id}`} icona="matita">
                Modifica la tranche
              </VoceAzione>
            ) : null}
          </MenuAzioni>
        ) : null,
    },
  ];
}

function colonnePartner(tranche: readonly RigaTranche[]): Colonna<CompensoTranche>[] {
  const scadenza = new Map(tranche.map((t) => [t.numero, t.scadenza]));
  return [
    { chiave: "numero", titolo: "Tranche", principale: true, cella: (c) => `Tranche ${c.numero}` },
    { chiave: "scadenza", titolo: "Scadenza", larghezza: "stretta", cella: (c) => <Data valore={scadenza.get(c.numero) ?? null} /> },
    {
      chiave: "rientra",
      titolo: "Nei mesi",
      cella: (c) => (c.rientra === null ? <Assente /> : c.rientra ? "Sì" : "No, fuori periodo"),
    },
    { chiave: "compenso", titolo: "Compenso", tipo: "numero", cella: (c) => <Importo valore={c.compenso} /> },
  ];
}

export default async function PaginaIncarico({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Parametri> }) {
  const utente = await richiediInterno();
  const { id } = await params;
  const parametri = await searchParams;
  const scheda = await schedaIncarico(utente, id);
  if (!scheda) notFound(); // non esiste, o chi chiede non la può vedere: per l'utente è uguale
  const { incarico: i, tranche, cantieri, renovation, esempio, fuoriListino } = scheda;
  const oggi = dataIso(adesso());
  const base = `/renovation/incarichi/${i.id}`;
  const modificabile = i.stato === "bozza" || i.stato === "attivo";
  const tutteDaFatturare = tranche.every((t) => t.stato === "da_fatturare");
  // Si cancella solo una bozza senza niente di fatturato (lo controlla anche il server).
  const cancellabile = i.stato === "bozza" && tranche.every((t) => t.stato === "da_fatturare" && t.fattura_id === null);
  const riepilogo = riepilogoTranche(tranche, i.fee_concordata);
  const listino = feeDiListino(i.servizio, { budgetLavori: i.budget_lavori, prezzoVendita: i.prezzo_vendita, attuale: i.fee_calcolata }, renovation);
  const conIva = totaliConIva(i.fee_concordata, renovation.iva);
  const daIncassareConIva = totaliConIva(riepilogo.daIncassare, renovation.iva);
  const partner = i.partner_id ? compensiPartner(tranche, i.primo_contatto, renovation) : null;
  const scostamento = scostamentoFee({ feeCalcolata: i.fee_calcolata, scomputo: i.scomputo, feeConcordata: i.fee_concordata, fuoriListino });

  // Il comando principale: firmare la bozza, poi la prossima tranche da fatturare o incassare.
  const prossima = tranche.find((t) => t.stato !== "incassata");
  const passoProssima = prossima ? prossimoPasso(prossima.stato) : null;
  let principale: { stato: StatoIncarico | null; pulsante: ReactNode } = { stato: null, pulsante: null };
  if (i.stato === "bozza") {
    principale = {
      stato: "attivo",
      pulsante: (
        <Dialogo
          titolo="Segnare l'incarico come firmato?"
          descrizione="Diventa attivo: le tranche si possono fatturare e la trattativa del cliente passa a «Incarico firmato»."
          apri={{ etichetta: "Segna come firmato", variante: "principale", icona: "destra" }}
          azioni={
            <Pulsante type="submit" form="modulo-firma">
              Segna come firmato
            </Pulsante>
          }
        >
          <form id="modulo-firma" action={firmaIncaricoAzione}>
            <input type="hidden" name="id" value={i.id} />
            <CampoData etichetta="Data della firma" nome="dataFirma" defaultValue={i.data_firma ?? oggi} max={oggi} required />
          </form>
        </Dialogo>
      ),
    };
  } else if (i.stato === "attivo" && prossima && passoProssima) {
    principale = {
      stato: null,
      pulsante: (
        <Pulsante type="submit" form={moduloTranche(prossima)} name="stato" value={passoProssima} icona="destra">
          {passoProssima === "fatturata" ? `Segna fatturata la tranche ${prossima.numero}` : `Segna incassata la tranche ${prossima.numero}`}
        </Pulsante>
      ),
    };
  } else if (i.stato === "attivo" && tranche.length > 0) {
    principale = {
      stato: "concluso",
      pulsante: (
        <Pulsante type="submit" form={MODULO_STATO} name="stato" value="concluso" icona="destra">
          Segna come concluso
        </Pulsante>
      ),
    };
  } else if (i.stato === "attivo") {
    principale = {
      stato: null,
      pulsante: (
        <Pulsante href={`${base}/tranche/nuova`} icona="piu">
          Aggiungi una tranche
        </Pulsante>
      ),
    };
  }
  // Da bozza ad attivo si passa solo con la data della firma (il dialogo qui sopra). Annullato: in
  // bozza se non è mai stato firmato, riaperto se lo era (passaggiIncarico).
  const passaggi = passaggiIncarico(i.stato, i.data_firma !== null).filter((a) => a !== principale.stato && !(i.stato === "bozza" && a === "attivo"));

  return (
    <>
      <IntestazionePagina
        briciole={[
          { etichetta: "Incarichi Renovation", href: "/renovation/incarichi" },
          { etichetta: i.cliente_nome, href: `/renovation/clienti/${i.cliente_id}` },
        ]}
        sopratitolo={<EtichettaIncarico stato={i.stato} />}
        titolo={NOMI_SERVIZI[i.servizio]}
        sottotitolo={
          <>
            Per {i.cliente_nome}
            {i.data_firma ? (
              <>
                , firmato il <Data valore={i.data_firma} />
              </>
            ) : null}
          </>
        }
        azioni={
          <>
            <MenuAzioni etichetta="Altri comandi">
              {modificabile ? (
                <VoceAzione href={`${base}/modifica`} icona="matita">
                  Modifica fee, cantiere e contratto
                </VoceAzione>
              ) : null}
              {modificabile && tranche.length < MASSIMO_TRANCHE ? (
                <VoceAzione href={`${base}/tranche/nuova`} icona="piu">
                  Aggiungi una tranche
                </VoceAzione>
              ) : null}
              {passaggi.length > 0 ? <SeparatoreAzioni /> : null}
              {passaggi.map((a) => (
                <VoceAzione key={a} type="submit" form={MODULO_STATO} name="stato" value={a}>
                  {comandoIncarico(i.stato, a)}
                </VoceAzione>
              ))}
              <SeparatoreAzioni />
              <VoceAzione href={`/renovation/clienti/${i.cliente_id}`} icona="utente">
                Apri il cliente
              </VoceAzione>
              {i.offerta_id ? (
                <VoceAzione href={`/renovation/offerte/${i.offerta_id}`} icona="documenti">
                  Apri l&apos;offerta {i.offerta_numero}
                </VoceAzione>
              ) : null}
            </MenuAzioni>
            {cancellabile ? (
              <Dialogo
                titolo="Cancellare l'incarico in bozza?"
                descrizione="Si cancellano l'incarico e le sue tranche; l'offerta accettata resta e l'incarico si può ricreare. Lo storico resta nel registro."
                apri={{ etichetta: "Cancella", variante: "pericolo", dimensione: "piccolo" }}
                azioni={
                  <Pulsante type="submit" form="modulo-elimina-incarico" variante="pericolo">
                    Cancella l&apos;incarico
                  </Pulsante>
                }
              >
                <form id="modulo-elimina-incarico" action={eliminaIncaricoAzione}>
                  <input type="hidden" name="id" value={i.id} />
                  <p>Un incarico già firmato non si cancella: si annulla.</p>
                </form>
              </Dialogo>
            ) : null}
          </>
        }
        azionePrincipale={principale.pulsante ?? undefined}
      />

      {/* I moduli dei comandi, nascosti: i pulsanti stanno nella testa, nel menu e nelle righe delle tranche. */}
      <form id={MODULO_STATO} action={cambiaStatoIncaricoAzione} hidden>
        <input type="hidden" name="id" value={i.id} />
      </form>
      {tranche.map((t) => (
        <form key={t.id} id={moduloTranche(t)} action={cambiaStatoTrancheAzione} hidden>
          <input type="hidden" name="id" value={t.id} />
          <input type="hidden" name="incaricoId" value={i.id} />
        </form>
      ))}

      <div className={stili.pagina}>
        <MessaggioFlash parametri={parametri} />
        <AvvisoEsempio gruppi={esempio} />
        {i.stato === "bozza" ? (
          <Avviso tipo="info" titolo="In bozza">
            Controlla fee, tranche e cantiere. Quando il contratto è firmato, segnalo come firmato: l&apos;incarico diventa attivo e le tranche si fatturano.
          </Avviso>
        ) : null}

        <Sezione titolo="Incarico">
          <ElencoDati colonne={2} etichetta="Dati dell'incarico">
            <Dato termine="Cliente">
              <NomeCliente id={i.cliente_id} nome={i.cliente_nome} />
            </Dato>
            <Dato termine="Servizio">{NOMI_SERVIZI[i.servizio]}</Dato>
            <Dato termine="Firmato il">
              <Data valore={i.data_firma} />
            </Dato>
            <Dato termine="Dall'offerta">
              {i.offerta_id && i.offerta_numero ? <Link href={`/renovation/offerte/${i.offerta_id}`}>{i.offerta_numero}</Link> : <Assente />}
            </Dato>
            <Dato termine="Cantiere" nota={i.cantiere_id ? undefined : cantieri.length > 0 ? "Collegalo da «Modifica»." : "Il cliente non ha ancora un cantiere."}>
              {i.cantiere_id && i.cantiere_codice && i.cantiere_nome ? (
                <NomeCantiere id={i.cantiere_id} codice={i.cantiere_codice} nome={i.cantiere_nome} />
              ) : (
                <Assente />
              )}
            </Dato>
            <Dato termine="Contratto" nota={i.contratto_id ? undefined : "Caricalo tra i documenti del cliente, poi collegalo da «Modifica»."}>
              {i.contratto_id ? <Link href={`/documenti/${i.contratto_id}`}>{i.contratto_titolo ?? "Apri il contratto"}</Link> : <Assente />}
            </Dato>
          </ElencoDati>
          <FraseConsulente />
        </Sezione>

        <Sezione titolo="Fee" id="fee" descrizione="Importi IVA esclusa. La fee di listino usa il listino in vigore alla firma.">
          {i.fee_concordata === null ? (
            <Avviso
              tipo="attenzione"
              titolo="Manca la fee concordata"
              azioni={
                modificabile ? (
                  <Pulsante href={`${base}/modifica`} variante="secondario" dimensione="piccolo">
                    Scrivila
                  </Pulsante>
                ) : undefined
              }
            >
              {i.servizio === "programma_investitori"
                ? "Per il programma investitori si conosce con il prezzo di vendita finale: scrivilo, il listino dà la fee."
                : "Senza fee concordata le tranche non si calcolano."}
            </Avviso>
          ) : null}
          <ElencoDati colonne={2} etichetta="La fee dell'incarico">
            {i.servizio === "project_management" ? (
              <Dato termine="Budget lavori approvato" numero>
                <Importo valore={i.budget_lavori} decimali={0} />
              </Dato>
            ) : null}
            {i.servizio === "programma_investitori" ? (
              <Dato termine="Prezzo di vendita finale" numero>
                <Importo valore={i.prezzo_vendita} decimali={0} />
              </Dato>
            ) : null}
            <Dato termine="Fee di listino" numero nota={listino.dettaglio?.minimoApplicato ? "È la minima: gli scaglioni danno meno" : undefined}>
              <Importo valore={i.fee_calcolata} />
            </Dato>
            <Dato termine="Scalati" numero nota="Advisory e pacchetto pagati in offerte di prima">
              <Importo valore={i.scomputo} />
            </Dato>
            {fuoriListino !== 0 ? (
              <Dato termine="Altre voci dell'offerta" numero nota="Scritte a mano, fuori dal listino: si fatturano con la fee">
                <Importo valore={fuoriListino} />
              </Dato>
            ) : null}
            <Dato termine="Fee concordata" numero totale nota="Quella che si fattura, in tranche: tutte le voci dell'offerta">
              <Importo valore={i.fee_concordata} />
            </Dato>
            <Dato
              termine={
                <>
                  Con IVA <Percentuale frazione={conIva.aliquota} decimali={2} minimiDecimali={0} />
                </>
              }
              numero
              nota={<EtichettaStima />}
            >
              <Importo valore={conIva.totale} />
            </Dato>
          </ElencoDati>
          {scostamento !== null ? (
            <Avviso tipo="info" titolo="Fee diversa dal listino">
              {fuoriListino !== 0 ? "Listino meno scalati, più le altre voci dell'offerta, fa " : "Listino meno scalati fa "}
              <Importo valore={scostamento} />; la fee concordata è <Importo valore={i.fee_concordata} />. Va bene se è l&apos;accordo firmato.
            </Avviso>
          ) : null}
          {listino.fee === null && i.servizio !== "advisory" && i.servizio !== "pacchetto_preventivi" && i.fee_concordata !== null ? (
            <p className={stili.piccolo}>{primoErrore(listino.controlli) ?? "La fee di listino non si calcola."}</p>
          ) : null}
          {listino.dettaglio && listino.dettaglio.dettaglio.length > 0 ? (
            <TabellaScaglioni fee={listino.dettaglio} didascalia="Scaglioni del project management sul budget approvato" />
          ) : null}
        </Sezione>

        <Sezione
          titolo="Tranche"
          id="tranche"
          descrizione="Si fatturano dopo la firma. Importi IVA esclusa."
          azioni={
            modificabile && tranche.length < MASSIMO_TRANCHE ? (
              <Pulsante href={`${base}/tranche/nuova`} variante="secondario" icona="piu" dimensione="piccolo">
                Aggiungi
              </Pulsante>
            ) : undefined
          }
        >
          <Tabella
            didascalia={`Tranche dell'incarico di ${i.cliente_nome}`}
            colonne={colonneTranche(base, oggi, i.stato)}
            righe={tranche}
            chiave={(t) => t.id}
            evidenzia={(t) =>
              i.stato === "attivo" && t.stato !== "incassata" && t.scadenza !== null && t.scadenza < oggi ? "Scaduta: da fatturare o da incassare" : null
            }
            totali={{ importo: <Importo valore={riepilogo.totale} /> }}
            vuoto={
              <Vuoto
                titolo="Nessuna tranche"
                compatto
                azione={
                  modificabile ? (
                    <Pulsante href={`${base}/tranche/nuova`} variante="secondario" icona="piu">
                      Aggiungi una tranche
                    </Pulsante>
                  ) : undefined
                }
              >
                {i.fee_concordata === null
                  ? "Prima la fee concordata: poi le tranche si rifanno dal listino o si scrivono a mano."
                  : "Le tranche si rifanno dal listino o si scrivono a mano."}
              </Vuoto>
            }
          />
          {riepilogo.differenza !== null && Math.abs(riepilogo.differenza) >= 0.005 ? (
            <Avviso tipo="attenzione" titolo={riepilogo.differenza > 0 ? "Le tranche non coprono la fee" : "Le tranche superano la fee"}>
              Le tranche sommano <Importo valore={riepilogo.totale} />, la fee concordata è <Importo valore={i.fee_concordata} />:{" "}
              {riepilogo.differenza > 0 ? "mancano" : "avanzano"} <Importo valore={Math.abs(riepilogo.differenza)} />.
            </Avviso>
          ) : null}
          {tranche.length > 0 ? (
            <ElencoDati colonne={2} etichetta="Incassi">
              <Dato termine="Incassato" numero>
                <Importo valore={riepilogo.incassato} />
              </Dato>
              <Dato termine="Fatturato, da incassare" numero>
                <Importo valore={riepilogo.fatturato} />
              </Dato>
              <Dato termine="Da fatturare" numero>
                <Importo valore={riepilogo.daFatturare} />
              </Dato>
              <Dato termine="Resta da incassare, con IVA" numero nota={<EtichettaStima />}>
                <Importo valore={daIncassareConIva.totale} />
              </Dato>
            </ElencoDati>
          ) : null}
          {modificabile && tutteDaFatturare && i.fee_concordata !== null ? (
            <div className={stili.comandi}>
              <Dialogo
                titolo="Rifare le tranche dal listino?"
                descrizione="Le tranche tornano quelle del listino sulla fee concordata; le scadenze già scritte restano sulla tranche con lo stesso numero."
                apri={{ etichetta: "Rifai le tranche dal listino", variante: "secondario", dimensione: "piccolo" }}
                azioni={
                  <Pulsante type="submit" form="modulo-ricalcola-tranche">
                    Rifai le tranche
                  </Pulsante>
                }
              >
                <form id="modulo-ricalcola-tranche" action={ricalcolaTrancheAzione}>
                  <input type="hidden" name="id" value={i.id} />
                  <p>Le tranche scritte a mano si perdono. Si può solo finché nessuna è fatturata.</p>
                </form>
              </Dialogo>
            </div>
          ) : null}
        </Sezione>

        {partner ? (
          <Sezione
            titolo="Compenso del partner"
            id="partner"
            descrizione="Il partner che ha segnalato il cliente prende una percentuale della nostra fee sulle tranche che scadono entro i mesi dalla segnalazione (il primo contatto)."
          >
            {primoErrore(partner.controlli) ? (
              <Avviso tipo="attenzione" titolo="Compenso non calcolabile">
                {primoErrore(partner.controlli)}
              </Avviso>
            ) : null}
            <ElencoDati colonne={2} etichetta="Il compenso del partner">
              <Dato termine="Partner">{i.partner_id && i.partner_nome ? <Link href={`/rubrica/${i.partner_id}`}>{i.partner_nome}</Link> : <Assente />}</Dato>
              <Dato termine="Segnalato il">
                <Data valore={i.primo_contatto} />
              </Dato>
              <Dato termine="Percentuale" numero>
                <Percentuale frazione={partner.percentuale} decimali={2} minimiDecimali={0} />
              </Dato>
              <Dato termine="Fino al" nota={partner.mesi !== null ? `${partner.mesi} mesi dalla segnalazione` : undefined}>
                <Data valore={partner.scadenza} />
              </Dato>
              <Dato termine="Compenso" numero totale nota="Sulle tranche con la scadenza scritta">
                <Importo valore={partner.totale} />
              </Dato>
            </ElencoDati>
            {tranche.length > 0 ? (
              <Tabella
                didascalia="Compenso del partner per tranche"
                colonne={colonnePartner(tranche)}
                righe={partner.righe}
                chiave={(c) => String(c.numero)}
                densa
                nota={
                  <div className={stili.legenda}>
                    <p>Una tranche senza scadenza non si giudica: il compenso resta mancante finché non la scrivi.</p>
                  </div>
                }
              />
            ) : null}
          </Sezione>
        ) : null}

        <Sezione
          titolo="Note per il cliente"
          descrizione="Le legge anche il cliente. Le note interne stanno nella scheda del cliente."
          azioni={
            modificabile ? (
              <Pulsante href={`${base}/modifica`} variante="filo" icona="matita" dimensione="piccolo">
                Modifica
              </Pulsante>
            ) : undefined
          }
        >
          {i.note ? <p className={stili.nota}>{i.note}</p> : <Assente />}
        </Sezione>

        <Storico utente={utente} tabella="incarichi" rigaId={i.id} nomi={NOMI_STORICO_INCARICO} />
      </div>
    </>
  );
}
