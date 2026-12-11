// La scheda di un cliente Renovation: la trattativa (stato, servizio, budget, prossimo passo), i
// recapiti dalla rubrica, profilo e richieste, le note interne; poi le sue offerte, gli incarichi,
// i cantieri, i documenti, le note AI e lo storico. Lo stato si cambia da qui con un comando; la
// scheda si cancella solo se non ha offerte né incarichi (inserita per errore).
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { adesso, dataIso } from "@/lib/formato";
import { richiediInterno } from "@/server/contesto";
import { schedaCliente, type IncaricoBreve, type OffertaBreve } from "@/server/moduli/renovation";
import {
  Assente,
  Avviso,
  Data,
  DataRelativa,
  Dato,
  Dialogo,
  ElencoDati,
  Importo,
  IntestazionePagina,
  MenuAzioni,
  Pulsante,
  Selezione,
  Sezione,
  Tabella,
  VoceAzione,
  Vuoto,
  type Colonna,
  type Parametri,
} from "@/ui";
import { MessaggioFlash } from "@/ui/server";
import { NoteAi } from "../../../_parti/NoteAi";
import { Storico } from "../../../_parti/Storico";
import { Telefono } from "../../../_parti/Telefono";
import { SezioneDocumenti } from "../../../_parti/documenti/SezioneDocumenti";
import { cambiaStatoClienteAzione, eliminaClienteAzione } from "../../azioni";
import { NOMI_STATI_CANTIERE, STATI_CANTIERE } from "../../../cantieri/_lib/nomi";
import { EtichettaCliente, EtichettaIncarico, EtichettaOfferta, NomeCantiere, StatoCantiere } from "../../parti";
import { NOMI_STORICO_CLIENTE } from "../../tipi";
import { FASI_CLIENTE, NOMI_SERVIZI, NOMI_STATI_CLIENTE, STATI_CLIENTE, traI } from "../../valori";
import stili from "../../renovation.module.css";

export const metadata: Metadata = { title: "Cliente Renovation" };

const COLONNE_OFFERTE: Colonna<OffertaBreve>[] = [
  { chiave: "numero", titolo: "Offerta", principale: true, larghezza: "stretta", cella: (o) => o.numero },
  { chiave: "stato", titolo: "Stato", telefono: "testa", cella: (o) => <EtichettaOfferta stato={o.stato} /> },
  { chiave: "data", titolo: "Data", larghezza: "stretta", cella: (o) => <Data valore={o.data} /> },
  { chiave: "valida", titolo: "Valida fino al", larghezza: "stretta", cella: (o) => <Data valore={o.valida_fino} /> },
  { chiave: "imponibile", titolo: "Imponibile", tipo: "numero", cella: (o) => <Importo valore={o.imponibile} /> },
];

const COLONNE_INCARICHI: Colonna<IncaricoBreve>[] = [
  { chiave: "servizio", titolo: "Incarico", principale: true, cella: (i) => NOMI_SERVIZI[i.servizio] },
  { chiave: "stato", titolo: "Stato", telefono: "testa", cella: (i) => <EtichettaIncarico stato={i.stato} /> },
  { chiave: "firma", titolo: "Firmato il", larghezza: "stretta", cella: (i) => <Data valore={i.data_firma} /> },
  { chiave: "offerta", titolo: "Dall'offerta", larghezza: "stretta", cella: (i) => i.offerta_numero ?? <Assente /> },
  {
    chiave: "cantiere",
    titolo: "Cantiere",
    // La riga porta già all'incarico: il codice del cantiere è testo, non un secondo link (D-042).
    cella: (i) =>
      i.cantiere_id && i.cantiere_codice && i.cantiere_nome ? (
        <NomeCantiere id={i.cantiere_id} codice={i.cantiere_codice} nome={i.cantiere_nome} collegamento={false} />
      ) : (
        <Assente />
      ),
  },
  { chiave: "fee", titolo: "Fee concordata", tipo: "numero", cella: (i) => <Importo valore={i.fee_concordata} /> },
];

/** Solo indirizzi web veri diventano collegamenti (il valore viene dalla rubrica). */
function eIndirizzoWeb(testo: string | null): testo is string {
  return typeof testo === "string" && /^https?:\/\/[^\s]+$/i.test(testo);
}

export default async function PaginaCliente({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Parametri> }) {
  const utente = await richiediInterno();
  const { id } = await params;
  const parametri = await searchParams;
  const scheda = await schedaCliente(utente, id);
  if (!scheda) notFound(); // non esiste, o chi chiede non la può vedere: per l'utente è uguale
  const { cliente: c, offerte, incarichi, cantieri } = scheda;
  const oggi = dataIso(adesso());
  const base = `/renovation/clienti/${c.id}`;
  const nuovaOfferta = `/renovation/offerte/nuova?cliente=${c.id}`;
  const chiuso = (FASI_CLIENTE.chiusi as readonly string[]).includes(c.stato);
  const eliminabile = offerte.length === 0 && incarichi.length === 0;

  return (
    <>
      <IntestazionePagina
        briciole={[{ etichetta: "Clienti Renovation", href: "/renovation" }]}
        sopratitolo="Cliente Renovation"
        titolo={c.nome}
        sottotitolo={c.zona ? `Zona: ${c.zona}` : undefined}
        azioni={
          <>
            <MenuAzioni etichetta="Altri comandi">
              <VoceAzione href={`${base}/modifica`} icona="matita">
                Modifica la scheda
              </VoceAzione>
              <VoceAzione href={`/rubrica/${c.contatto_id}`} icona="utente">
                Apri in rubrica
              </VoceAzione>
            </MenuAzioni>
            {eliminabile ? (
              <Dialogo
                titolo={`Cancellare la scheda di ${c.nome}?`}
                descrizione="Serve per un cliente inserito per errore. La persona resta in rubrica; lo storico resta nel registro."
                apri={{ etichetta: "Cancella", variante: "pericolo", dimensione: "piccolo" }}
                azioni={
                  <Pulsante type="submit" form="modulo-elimina-cliente" variante="pericolo">
                    Cancella la scheda
                  </Pulsante>
                }
              >
                <form id="modulo-elimina-cliente" action={eliminaClienteAzione}>
                  <input type="hidden" name="id" value={c.id} />
                  <p>Si cancella la scheda di trattativa: stato, profilo, budget e note.</p>
                </form>
              </Dialogo>
            ) : null}
          </>
        }
        azionePrincipale={
          <Pulsante href={nuovaOfferta} icona="piu">
            Nuova offerta
          </Pulsante>
        }
      />

      <div className={stili.pagina}>
        <MessaggioFlash parametri={parametri} />

        {c.anonimizzato || c.archiviato ? (
          <Avviso tipo="attenzione" titolo={c.anonimizzato ? "Dati personali cancellati" : "Archiviata in rubrica"}>
            {c.anonimizzato
              ? "I dati personali di questa persona sono stati cancellati su sua richiesta: restano solo i dati della trattativa."
              : "In rubrica la persona è archiviata: non compare nelle ricerche, ma la scheda resta."}
          </Avviso>
        ) : null}

        <Sezione titolo="Trattativa" azioni={<EtichettaCliente stato={c.stato} />}>
          <ElencoDati colonne={2} etichetta="La trattativa">
            <Dato termine="Servizio">{c.servizio ? NOMI_SERVIZI[c.servizio] : <Assente />}</Dato>
            <Dato termine="Budget" numero nota="Quello che ha detto il cliente">
              <Importo valore={c.budget} decimali={0} />
            </Dato>
            <Dato termine="Primo contatto">
              <Data valore={c.primo_contatto} />
            </Dato>
            <Dato termine="Come ci ha conosciuti">{c.come_ci_ha_conosciuti ?? <Assente />}</Dato>
            <Dato termine="Partner che l'ha segnalato">
              {c.partner_id && c.partner_nome ? <Link href={`/rubrica/${c.partner_id}`}>{c.partner_nome}</Link> : <Assente />}
            </Dato>
            <Dato termine="Zona">{c.zona ?? <Assente />}</Dato>
            <Dato termine="Prossimo passo" largo>
              {c.prossimo_passo || c.quando ? (
                <span className={stili.persona}>
                  <span>{c.prossimo_passo ?? "Da decidere"}</span>
                  {c.quando ? (
                    <span className={stili.dettagli}>
                      <DataRelativa valore={c.quando} tipo={chiuso ? "evento" : "scadenza"} oggi={oggi} />
                    </span>
                  ) : null}
                </span>
              ) : (
                <Assente />
              )}
            </Dato>
          </ElencoDati>
          <form action={cambiaStatoClienteAzione} className={stili.comandi}>
            <input type="hidden" name="id" value={c.id} />
            <Selezione
              etichetta="Stato della trattativa"
              nome="stato"
              larghezza="meta"
              defaultValue={c.stato}
              opzioni={STATI_CLIENTE.map((s) => ({ valore: s, etichetta: NOMI_STATI_CLIENTE[s] }))}
            />
            <Pulsante type="submit" variante="secondario">
              Cambia stato
            </Pulsante>
          </form>
        </Sezione>

        <Sezione
          titolo="Recapiti"
          descrizione="Dalla rubrica: si cambiano lì, per tutto il gestionale."
          azioni={
            <Pulsante href={`/rubrica/${c.contatto_id}/modifica`} variante="filo" icona="matita" dimensione="piccolo">
              Modifica in rubrica
            </Pulsante>
          }
        >
          <ElencoDati colonne={2} etichetta="Recapiti del cliente">
            <Dato termine="Telefono">{c.telefono ? <Telefono numero={c.telefono} /> : <Assente />}</Dato>
            <Dato termine="Email">{c.email ? <a href={`mailto:${c.email}`}>{c.email}</a> : <Assente />}</Dato>
            <Dato termine="LinkedIn">
              {eIndirizzoWeb(c.linkedin) ? (
                <a href={c.linkedin} target="_blank" rel="noopener noreferrer">
                  Profilo LinkedIn
                </a>
              ) : (
                <Assente />
              )}
            </Dato>
            <Dato termine="Nazionalità">{c.nazionalita ?? <Assente />}</Dato>
          </ElencoDati>
        </Sezione>

        <Sezione titolo="Profilo e richieste">
          <ElencoDati etichetta="Profilo e richieste">
            <Dato termine="Profilo" largo>
              {c.profilo ? <p className={stili.nota}>{c.profilo}</p> : <Assente />}
            </Dato>
            <Dato termine="Cosa cerca" largo>
              {c.cosa_cerca ? <p className={stili.nota}>{c.cosa_cerca}</p> : <Assente />}
            </Dato>
            <Dato termine="Note interne" largo nota="Solo per noi: il cliente non le vede.">
              {c.note ? <p className={stili.nota}>{c.note}</p> : <Assente />}
            </Dato>
          </ElencoDati>
        </Sezione>

        <Sezione
          titolo="Offerte"
          id="offerte"
          azioni={
            <Pulsante href={nuovaOfferta} variante="secondario" icona="piu" dimensione="piccolo">
              Nuova offerta
            </Pulsante>
          }
        >
          <Tabella
            didascalia={`Offerte di ${c.nome}`}
            colonne={COLONNE_OFFERTE}
            righe={offerte}
            chiave={(o) => o.id}
            collegamento={(o) => `/renovation/offerte/${o.id}`}
            vuoto={
              <Vuoto
                titolo="Ancora nessuna offerta"
                compatto
                azione={
                  <Pulsante href={nuovaOfferta} icona="piu">
                    Prepara l&apos;offerta dal listino
                  </Pulsante>
                }
              >
                Dopo la call: l&apos;offerta si compone dalle voci del listino, con la fee calcolata sul budget dei lavori.
              </Vuoto>
            }
          />
        </Sezione>

        <Sezione titolo="Incarichi" id="incarichi">
          <Tabella
            didascalia={`Incarichi di ${c.nome}`}
            colonne={COLONNE_INCARICHI}
            righe={incarichi}
            chiave={(i) => i.id}
            collegamento={(i) => `/renovation/incarichi/${i.id}`}
            vuoto={
              <Vuoto titolo="Nessun incarico" compatto>
                Un incarico nasce da un&apos;offerta accettata: dalla sua scheda, con il comando «Crea l&apos;incarico».
              </Vuoto>
            }
          />
        </Sezione>

        <Sezione titolo="Cantieri" id="cantieri" descrizione="I cantieri in cui il cliente è il committente.">
          {cantieri.length > 0 ? (
            <ul className={stili.voci}>
              {cantieri.map((k) => (
                <li key={k.id} className={stili.comandi}>
                  <NomeCantiere id={k.id} codice={k.codice} nome={k.nome} />
                  {traI(STATI_CANTIERE, k.stato) ? <StatoCantiere nome={NOMI_STATI_CANTIERE[k.stato]} /> : null}
                </li>
              ))}
            </ul>
          ) : (
            <Vuoto
              titolo="Nessun cantiere"
              compatto
              azione={
                <Pulsante href={`/cantieri/nuovo?cliente=${c.contatto_id}`} variante="secondario" icona="cantieri">
                  Apri un cantiere
                </Pulsante>
              }
            >
              Il cantiere del cliente si apre tra i Cantieri, con lui come committente; poi si collega all&apos;incarico.
            </Vuoto>
          )}
        </Sezione>

        <SezioneDocumenti utente={utente} legame={{ contattoId: c.contatto_id }} percorso={base} tipoPredefinito="contratto" />

        <NoteAi utente={utente} legame={{ contattoId: c.contatto_id }} />

        <Storico utente={utente} tabella="clienti_renovation" rigaId={c.id} nomi={NOMI_STORICO_CLIENTE} />
      </div>
    </>
  );
}
