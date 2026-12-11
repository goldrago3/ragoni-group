// La scheda di un'offerta Renovation: per chi è, le voci con imponibile, IVA e totale (stima), il
// controllo della fee di project management con il listino della sua data, le note per il cliente
// e i comandi per farla avanzare: inviata, accettata, l'incarico. Voci e dati si cambiano solo in
// bozza; quello che è stato mandato al cliente resta com'era.
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import type { ReactNode } from "react";
import { adesso, dataIso } from "@/lib/formato";
import { richiediInterno } from "@/server/contesto";
import { schedaOfferta, type RigaOfferta } from "@/server/moduli/renovation";
import {
  Assente,
  Avviso,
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
import { primoErrore, totaliOfferta, trancheDiFee, verificaProjectManagement, vociDaOffrire } from "../../_lib/conti";
import { cambiaStatoOffertaAzione, creaIncaricoAzione, eliminaOffertaAzione, ricalcolaProjectManagementAzione, togliVoceAzione } from "../../azioni";
import { AvvisoEsempio, EtichettaIncarico, EtichettaOfferta, FraseConsulente, NomeCliente } from "../../parti";
import { NOMI_STORICO_OFFERTA } from "../../tipi";
import { comandoOfferta, NOMI_SERVIZI, PASSAGGI_OFFERTA, SERVIZIO_DI_VOCE, type ServizioRiga, type StatoOfferta } from "../../valori";
import { ModuloVoce } from "../ModuloVoce";
import stili from "../../renovation.module.css";

export const metadata: Metadata = { title: "Offerta Renovation" };

const MODULO_STATO = "modulo-stato-offerta";

function colonneVoci(offertaId: string, bozza: boolean): Colonna<RigaOfferta>[] {
  const colonne: Colonna<RigaOfferta>[] = [
    {
      chiave: "descrizione",
      titolo: "Voce",
      principale: true,
      cella: (r) => (
        <span className={stili.persona}>
          <span>{r.descrizione}</span>
          <span className={stili.dettagli}>
            {NOMI_SERVIZI[r.servizio]}
            {r.scalabile ? " · si scala dalla fee se il cliente firma" : ""}
          </span>
        </span>
      ),
    },
    { chiave: "importo", titolo: "Importo", tipo: "numero", cella: (r) => <Importo valore={r.importo} /> },
  ];
  if (!bozza) return colonne;
  colonne.push({
    chiave: "azioni",
    titolo: <span className="solo-lettori">Comandi</span>,
    etichetta: "Comandi",
    tipo: "azioni",
    cella: (r) => (
      <Dialogo
        titolo="Togliere la voce?"
        descrizione={`«${r.descrizione}» esce dall'offerta e l'imponibile si ricalcola.`}
        apri={{ etichetta: "Togli", variante: "secondario", dimensione: "piccolo" }}
        azioni={
          <Pulsante type="submit" form={`togli-voce-${r.id}`} variante="pericolo">
            Togli la voce
          </Pulsante>
        }
      >
        <form id={`togli-voce-${r.id}`} action={togliVoceAzione}>
          <input type="hidden" name="id" value={r.id} />
          <input type="hidden" name="offertaId" value={offertaId} />
          <p>Se l&apos;offerta ha il project management, dopo ricalcolalo: gli scalati possono cambiare.</p>
        </form>
      </Dialogo>
    ),
  });
  return colonne;
}

export default async function PaginaOfferta({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Parametri> }) {
  const utente = await richiediInterno();
  const { id } = await params;
  const parametri = await searchParams;
  const scheda = await schedaOfferta(utente, id);
  if (!scheda) notFound(); // non esiste, o chi chiede non la può vedere: per l'utente è uguale
  const { offerta: o, righe, incarico, acquistati, renovation, listinoDal, esempio } = scheda;
  const oggi = dataIso(adesso());
  const base = `/renovation/offerte/${o.id}`;
  const bozza = o.stato === "bozza";
  const totali = totaliOfferta(righe, renovation.iva);
  const verifica = verificaProjectManagement(righe, o.budget_lavori, acquistati, renovation);
  // Project management e programma investitori vanno una volta sola (controllaVoci): se l'offerta
  // li ha già, non si offrono di nuovo, né dal listino né scritti a mano.
  const unici: readonly ServizioRiga[] = ["project_management", "programma_investitori"];
  const giaPresenti = unici.filter((s) => righe.some((r) => r.servizio === s));
  const daOffrire = vociDaOffrire(renovation).filter((v) => !giaPresenti.includes(SERVIZIO_DI_VOCE[v.voce]));
  const rate = verifica?.coerente ? trancheDiFee(verifica.scritta, "project_management", renovation).tranche : [];
  const scaduta = o.stato === "inviata" && o.valida_fino !== null && o.valida_fino < oggi;

  // Il comando principale dipende dallo stato; gli altri passaggi stanno nel menu.
  let principale: { stato: StatoOfferta | null; pulsante: ReactNode };
  if (bozza) {
    principale =
      righe.length > 0
        ? {
            stato: "inviata",
            pulsante: (
              <Pulsante type="submit" form={MODULO_STATO} name="stato" value="inviata" icona="destra">
                Segna come inviata
              </Pulsante>
            ),
          }
        : {
            stato: null,
            pulsante: (
              <Pulsante href="#nuova-voce" icona="piu">
                Aggiungi una voce
              </Pulsante>
            ),
          };
  } else if (o.stato === "inviata") {
    principale = {
      stato: "accettata",
      pulsante: (
        <Pulsante type="submit" form={MODULO_STATO} name="stato" value="accettata" icona="destra">
          Segna come accettata
        </Pulsante>
      ),
    };
  } else if (o.stato === "accettata") {
    principale = {
      stato: null,
      pulsante: incarico ? (
        <Pulsante href={`/renovation/incarichi/${incarico.id}`} icona="destra">
          Apri l&apos;incarico
        </Pulsante>
      ) : (
        <Pulsante type="submit" form="modulo-crea-incarico" icona="piu">
          Crea l&apos;incarico
        </Pulsante>
      ),
    };
  } else {
    principale = {
      stato: null,
      pulsante: (
        <Pulsante href={`/renovation/offerte/nuova?cliente=${o.cliente_id}`} icona="piu">
          Nuova offerta
        </Pulsante>
      ),
    };
  }
  const passaggi = PASSAGGI_OFFERTA[o.stato].filter((a) => a !== principale.stato && !(o.stato === "accettata" && incarico && a === "inviata"));

  return (
    <>
      <IntestazionePagina
        briciole={[
          { etichetta: "Offerte Renovation", href: "/renovation/offerte" },
          { etichetta: o.cliente_nome, href: `/renovation/clienti/${o.cliente_id}` },
        ]}
        sopratitolo={<EtichettaOfferta stato={o.stato} />}
        titolo={`Offerta ${o.numero}`}
        sottotitolo={
          <>
            Per {o.cliente_nome}, del <Data valore={o.data} />
          </>
        }
        azioni={
          <>
            <MenuAzioni etichetta="Altri comandi">
              <VoceAzione href={`${base}/stampa`} icona="documenti">
                Versione da stampare
              </VoceAzione>
              {bozza ? (
                <VoceAzione href={`${base}/modifica`} icona="matita">
                  Modifica data, budget e note
                </VoceAzione>
              ) : null}
              {passaggi.length > 0 ? <SeparatoreAzioni /> : null}
              {passaggi.map((a) => (
                <VoceAzione key={a} type="submit" form={MODULO_STATO} name="stato" value={a}>
                  {comandoOfferta(o.stato, a)}
                </VoceAzione>
              ))}
              <SeparatoreAzioni />
              <VoceAzione href={`/renovation/clienti/${o.cliente_id}`} icona="utente">
                Apri il cliente
              </VoceAzione>
            </MenuAzioni>
            {bozza ? (
              <Dialogo
                titolo={`Cancellare l'offerta ${o.numero}?`}
                descrizione="Serve per una bozza sbagliata o non più utile: si cancellano l'offerta e le sue voci. Lo storico resta nel registro."
                apri={{ etichetta: "Cancella", variante: "pericolo", dimensione: "piccolo" }}
                azioni={
                  <Pulsante type="submit" form="modulo-elimina-offerta" variante="pericolo">
                    Cancella l&apos;offerta
                  </Pulsante>
                }
              >
                <form id="modulo-elimina-offerta" action={eliminaOffertaAzione}>
                  <input type="hidden" name="id" value={o.id} />
                  <p>Il numero {o.numero} non torna libero se nel frattempo ne sono state create altre.</p>
                </form>
              </Dialogo>
            ) : null}
          </>
        }
        azionePrincipale={principale.pulsante}
      />

      {/* I moduli dei comandi, nascosti: i pulsanti stanno nella testa e nel menu (attributo form). */}
      <form id={MODULO_STATO} action={cambiaStatoOffertaAzione} hidden>
        <input type="hidden" name="id" value={o.id} />
      </form>
      {o.stato === "accettata" && !incarico ? (
        <form id="modulo-crea-incarico" action={creaIncaricoAzione} hidden>
          <input type="hidden" name="id" value={o.id} />
        </form>
      ) : null}

      <div className={stili.pagina}>
        <MessaggioFlash parametri={parametri} />
        <AvvisoEsempio gruppi={esempio} />
        {scaduta ? (
          <Avviso tipo="attenzione" titolo="Validità passata">
            L&apos;offerta valeva fino al <Data valore={o.valida_fino} />: chiedi una risposta al cliente o segnala come scaduta.
          </Avviso>
        ) : null}
        {o.stato === "accettata" && !incarico ? (
          <Avviso tipo="info" titolo="Accettata: ora l'incarico">
            Con «Crea l&apos;incarico» nasce l&apos;incarico in bozza: la fee concordata è il totale delle voci, nelle tranche del listino. Diventa
            attivo quando il contratto è firmato.
          </Avviso>
        ) : null}

        <Sezione titolo="Offerta">
          <ElencoDati colonne={2} etichetta="Dati dell'offerta">
            <Dato termine="Cliente">
              <NomeCliente id={o.cliente_id} nome={o.cliente_nome} />
            </Dato>
            <Dato termine="Stato">
              <EtichettaOfferta stato={o.stato} />
            </Dato>
            <Dato termine="Data">
              <Data valore={o.data} />
            </Dato>
            <Dato termine="Valida fino al">
              {o.valida_fino ? (
                o.stato === "inviata" ? (
                  <DataRelativa valore={o.valida_fino} tipo="scadenza" oggi={oggi} />
                ) : (
                  <Data valore={o.valida_fino} />
                )
              ) : (
                <Assente />
              )}
            </Dato>
            <Dato termine="Budget lavori" numero nota="La base della fee di project management">
              <Importo valore={o.budget_lavori} decimali={0} />
            </Dato>
            <Dato termine="Listino" nota="Prezzi e scaglioni sono quelli in vigore alla data dell'offerta">
              in vigore dal <Data valore={listinoDal} />
            </Dato>
            {incarico ? (
              <Dato termine="Incarico">
                <span className={stili.comandi}>
                  <Link href={`/renovation/incarichi/${incarico.id}`}>Apri l&apos;incarico</Link>
                  <EtichettaIncarico stato={incarico.stato} />
                </span>
              </Dato>
            ) : null}
          </ElencoDati>
        </Sezione>

        <Sezione titolo="Voci" id="voci" descrizione="Importi IVA esclusa. Il totale è quello che il cliente paga a Ragoni Renovation.">
          <Tabella
            didascalia={`Voci dell'offerta ${o.numero}`}
            colonne={colonneVoci(o.id, bozza)}
            righe={righe}
            chiave={(r) => r.id}
            totali={{ importo: <Importo valore={totali.imponibile} /> }}
            etichettaTotali="Imponibile"
            vuoto={
              <Vuoto
                titolo="Nessuna voce"
                compatto
                azione={
                  bozza ? (
                    <Pulsante href="#nuova-voce" variante="secondario" icona="piu">
                      Aggiungi una voce
                    </Pulsante>
                  ) : undefined
                }
              >
                Le voci si prendono dal listino, con il prezzo in vigore alla data dell&apos;offerta.
              </Vuoto>
            }
          />
          {righe.length > 0 ? (
            <ElencoDati colonne={2} etichetta="Totali dell'offerta">
              <Dato termine="Imponibile" numero>
                <Importo valore={totali.imponibile} />
              </Dato>
              <Dato
                termine={
                  <>
                    IVA <Percentuale frazione={totali.aliquota} decimali={2} minimiDecimali={0} />
                  </>
                }
                numero
                nota={<EtichettaStima />}
              >
                <Importo valore={totali.iva} />
              </Dato>
              <Dato termine="Totale" numero totale nota={<EtichettaStima />}>
                <Importo valore={totali.totale} />
              </Dato>
            </ElencoDati>
          ) : null}
        </Sezione>

        {verifica ? (
          <Sezione
            titolo="Fee di project management"
            id="fee"
            descrizione="A scaglioni sul budget lavori, con il minimo del listino; advisory e pacchetto acquistati si scalano."
          >
            {!verifica.coerente ? (
              <Avviso
                tipo="attenzione"
                titolo={verifica.attesa === null ? "La fee non si calcola" : "La voce non torna con il listino"}
                azioni={
                  bozza && verifica.attesa !== null ? (
                    <form action={ricalcolaProjectManagementAzione}>
                      <input type="hidden" name="id" value={o.id} />
                      <Pulsante type="submit" variante="secondario" dimensione="piccolo">
                        Ricalcola la voce
                      </Pulsante>
                    </form>
                  ) : undefined
                }
              >
                {verifica.attesa === null ? (
                  (primoErrore(verifica.controlli) ?? "Mancano dati per calcolarla.")
                ) : (
                  <>
                    Con questo budget e queste voci il listino dà <Importo valore={verifica.attesa} />; l&apos;offerta dice{" "}
                    <Importo valore={verifica.scritta} />.{" "}
                    {bozza ? "Ricalcola la voce, oppure lasciala se è un accordo diverso." : "L'offerta non è più in bozza: resta com'è stata mandata."}
                  </>
                )}
              </Avviso>
            ) : null}
            {verifica.dettaglio && verifica.netta ? (
              <ElencoDati colonne={2} etichetta="Come si calcola la fee">
                <Dato termine="Fee a scaglioni" numero>
                  <Importo valore={verifica.dettaglio.feeScaglioni} />
                </Dato>
                <Dato termine="Minimo" numero nota={verifica.dettaglio.minimoApplicato ? "Applicato: gli scaglioni danno meno" : undefined}>
                  <Importo valore={verifica.dettaglio.minimo} />
                </Dato>
                <Dato termine="Fee di listino" numero>
                  <Importo valore={verifica.dettaglio.fee} />
                </Dato>
                <Dato termine="Advisory scalato" numero>
                  <Importo valore={verifica.netta.advisoryScalato} />
                </Dato>
                <Dato termine="Pacchetto scalato" numero>
                  <Importo valore={verifica.netta.pacchettoScalato} />
                </Dato>
                <Dato termine="Fee netta" numero totale>
                  <Importo valore={verifica.netta.feeNetta} />
                </Dato>
              </ElencoDati>
            ) : null}
            {rate.length > 0 ? (
              <ElencoDati colonne={2} etichetta="Tranche della fee">
                {rate.map((t) => (
                  <Dato key={t.numero} termine={t.descrizione} numero>
                    <Importo valore={t.importo} />
                  </Dato>
                ))}
              </ElencoDati>
            ) : null}
          </Sezione>
        ) : null}

        {bozza ? (
          <Sezione titolo="Aggiungi una voce" id="nuova-voce">
            <ModuloVoce
              offertaId={o.id}
              voci={daOffrire}
              conBudget={o.budget_lavori !== null}
              giaPresenti={giaPresenti}
            />
          </Sezione>
        ) : null}

        <Sezione
          titolo="Note per il cliente"
          descrizione="Compaiono nell'offerta stampata e il cliente le legge."
          azioni={
            bozza ? (
              <Pulsante href={`${base}/modifica`} variante="filo" icona="matita" dimensione="piccolo">
                Modifica
              </Pulsante>
            ) : undefined
          }
        >
          {o.note ? <p className={stili.nota}>{o.note}</p> : <Assente />}
          <FraseConsulente />
        </Sezione>

        <Storico utente={utente} tabella="offerte_renovation" rigaId={o.id} nomi={NOMI_STORICO_OFFERTA} />
      </div>
    </>
  );
}
