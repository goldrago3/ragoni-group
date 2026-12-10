// La scheda di una persona o società: recapiti da toccare (chiama, WhatsApp, email), storico dei
// contatti con l'aggiunta rapida dal telefono, dove compare (collegamenti scritti a mano e quelli
// che vengono dai dati: annunci, lotti, posizioni, cantieri, preventivi, SAL, varianti, pagamenti,
// cassa, prezziario, fatture),
// note, dati riservati (solo l'amministratore li vede e li scrive), Note AI, documenti e storico
// delle modifiche. Comandi verso i moduli secondo le categorie: posizioni per gli investitori,
// Pipeline e Chiamate per gli agenti, Aste per delegati e custodi.
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { richiediInterno, utenteCorrente } from "@/server/contesto";
import {
  collegamentiContatto,
  MASSIMO_RIFERIMENTI_PER_TIPO,
  MASSIMO_STORICO,
  nomeContatto,
  opzioniRiferimento,
  schedaContatto,
  storicoContatto,
  type CollegamentoDerivato,
  type CollegamentoEsplicito,
  type FatturaContatto,
} from "@/server/moduli/rubrica";
import { indirizzoDi } from "@/server/ricerca";
import { eInterno } from "@/server/ruoli";
import {
  Assente,
  Avviso,
  Colonne,
  conParametri,
  Data,
  Dato,
  Dialogo,
  ElencoDati,
  EtichettaStato,
  Importo,
  IntestazionePagina,
  MenuAzioni,
  NOMI_RUOLI,
  parametro,
  Pila,
  Pulsante,
  RUOLI,
  SeparatoreAzioni,
  Sezione,
  Tabella,
  VoceAzione,
  Vuoto,
  type Colonna,
  type GruppoOpzioni,
  type Parametri,
} from "@/ui";
import { MessaggioFlash } from "@/ui/server";
import { NoteAi } from "../../_parti/NoteAi";
import { Storico } from "../../_parti/Storico";
import { Telefono } from "../../_parti/Telefono";
import { collegamentoTelefono } from "../../_parti/valori";
import { SezioneDocumenti } from "../../_parti/documenti/SezioneDocumenti";
import { archiviaContattoAzione, togliCollegamentoAzione, togliVoceAzione } from "../azioni";
import { DatiRiservati } from "../_parti/DatiRiservati";
import { ModuloCollegamento } from "../_parti/ModuloCollegamento";
import { ModuloStorico } from "../_parti/ModuloStorico";
import { EmailCollegata, IndirizzoWeb, NomiCategorie, Riferimento, WhatsApp } from "../_parti/parti";
import { NOMI_STORICO_CONTATTO } from "../tipi";
import {
  descriviDerivato,
  eId,
  indirizzoCompleto,
  NOMI_RIFERIMENTI,
  NOMI_RUOLI_COLLEGAMENTO,
  NOMI_TIPI_CONTATTO,
  NOMI_TIPI_STORICO,
  nomiCategorie,
  percorsoDerivato,
  PLURALI_RIFERIMENTI,
  ruoloSuggerito,
  scriviRiferimento,
  TIPI_RIFERIMENTO,
  umano,
} from "../valori";
import stili from "../rubrica.module.css";

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  const { id } = await params;
  const utente = await utenteCorrente();
  if (!utente || !eInterno(utente.ruolo) || !eId(id)) return { title: "Contatto" };
  const nome = await nomeContatto(utente, id);
  return { title: nome ?? "Contatto" };
}

/** Dove porta una riga che viene dai dati: la pagina giusta (lotto, posizione, SAL, cassa…) o la scheda. */
function percorsoDi(d: CollegamentoDerivato, contattoId: string): string | undefined {
  const percorso = percorsoDerivato(d, contattoId);
  if (percorso) return percorso;
  return d.rif_tipo && d.rif_id ? indirizzoDi(d.rif_tipo, d.rif_id) : undefined;
}

export default async function PaginaContatto({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Parametri> }) {
  const utente = await richiediInterno();
  const { id } = await params;
  const parametri = await searchParams;
  if (!eId(id)) notFound();
  const tuttoLoStorico = parametro(parametri, "storico") === "tutto";

  const [c, storico, legami] = await Promise.all([
    schedaContatto(utente, id),
    storicoContatto(utente, id, tuttoLoStorico ? MASSIMO_STORICO : 30),
    collegamentiContatto(utente, id),
  ]);
  if (!c) notFound();

  const percorso = `/rubrica/${c.id}`;
  const anonimizzato = c.anonimizzato_il !== null;
  const scrivibile = !anonimizzato;
  // Le scelte di «Riguarda» e «Collega a…» servono solo ai due moduli, che ci sono se la scheda si scrive.
  const riferimenti = scrivibile ? await opzioniRiferimento(utente) : [];
  const telefonoDaChiamare = c.telefono && collegamentoTelefono(c.telefono) ? c.telefono : null;
  const indirizzo = indirizzoCompleto(c);
  const lavoro = [c.ruolo_aziendale, c.azienda].filter(Boolean).join(" · ");
  const ruoloUtente = RUOLI.find((r) => r === c.utente_ruolo);

  // Le scelte per «Riguarda» e per i collegamenti: immobili, operazioni e cantieri, raggruppati.
  // Di ogni tipo arrivano solo i più recenti: quando il tetto è pieno, il nome del gruppo lo dice.
  const gruppi: GruppoOpzioni[] = TIPI_RIFERIMENTO.map((tipo) => {
    const opzioni = riferimenti.filter((r) => r.tipo === tipo).map((r) => ({ valore: scriviRiferimento(r.tipo, r.id), etichetta: `${r.codice} · ${r.nome}` }));
    const pieno = opzioni.length >= MASSIMO_RIFERIMENTI_PER_TIPO;
    return { gruppo: pieno ? `${PLURALI_RIFERIMENTI[tipo]} (${MASSIMO_RIFERIMENTI_PER_TIPO} più recenti)` : PLURALI_RIFERIMENTI[tipo], opzioni };
  }).filter((g) => g.opzioni.length > 0);

  // I comandi verso gli altri moduli: dalle categorie, o perché la persona compare già là.
  const origini = new Set(legami.derivati.map((d) => d.origine));
  const categorie = new Set(c.categorie);
  const investitore = categorie.has("investitore") || categorie.has("socio") || origini.has("posizione");
  const agente = categorie.has("agente") || categorie.has("venditore") || origini.has("annuncio");
  const daChiamare = legami.derivati.some((d) => d.origine === "annuncio" && d.stato === "da_chiamare");
  const aste = categorie.has("delegato") || categorie.has("custode") || origini.has("lotto_delegato") || origini.has("lotto_custode");
  const comandiModuli = [
    ...(investitore
      ? [
          <Pulsante key="investitore" href={`/investitori/${c.id}`} variante="secondario" icona="operazioni">
            Scheda investitore
          </Pulsante>,
          ...(scrivibile
            ? [
                <Pulsante key="posizione" href={`/investitori/posizioni/nuova?contatto=${c.id}`} variante="filo" icona="piu">
                  Nuova posizione
                </Pulsante>,
              ]
            : []),
        ]
      : []),
    ...(agente
      ? [
          // Per id, non per nome: due persone con lo stesso nome non si mescolano.
          <Pulsante key="pipeline" href={conParametri("/mercato", {}, { contatto: c.id })} variante="secondario" icona="mercato">
            Immobili in Pipeline
          </Pulsante>,
          ...(daChiamare
            ? [
                <Pulsante key="chiamate" href="/mercato/chiamate" variante="filo">
                  Da chiamare
                </Pulsante>,
              ]
            : []),
        ]
      : []),
    ...(aste
      ? [
          <Pulsante key="aste" href={conParametri("/aste", {}, { contatto: c.id })} variante="secondario" icona="aste">
            Aste
          </Pulsante>,
        ]
      : []),
  ];

  const colonneEspliciti: Colonna<CollegamentoEsplicito>[] = [
    {
      chiave: "riferimento",
      titolo: "Immobile, operazione o cantiere",
      principale: true,
      cella: (r) => <Riferimento href={indirizzoDi(r.rif_tipo, r.rif_id)} codice={r.codice} nome={r.nome} collegamento={false} />,
    },
    { chiave: "tipo", titolo: "Che cos'è", telefono: "nascondi", cella: (r) => NOMI_RIFERIMENTI[r.rif_tipo] },
    { chiave: "ruolo", titolo: "Ruolo", telefono: "testa", cella: (r) => <EtichettaStato tono="neutro">{NOMI_RUOLI_COLLEGAMENTO[r.ruolo]}</EtichettaStato> },
    { chiave: "note", titolo: "Nota", cella: (r) => (r.note ? <span className={stili.testo}>{r.note}</span> : <Assente />) },
    ...(scrivibile
      ? [
          {
            chiave: "comandi",
            titolo: <span className="solo-lettori">Comandi</span>,
            etichetta: "Comandi",
            tipo: "azioni",
            cella: (r: CollegamentoEsplicito) => (
              <Dialogo
                titolo={`Togliere il collegamento con ${r.codice}?`}
                apri={{ etichetta: "Togli", variante: "filo", dimensione: "piccolo" }}
                descrizione={`${c.nome} non comparirà più tra le persone di ${r.codice} come ${NOMI_RUOLI_COLLEGAMENTO[r.ruolo].toLowerCase()}. Lo storico delle modifiche lo ricorda.`}
                azioni={
                  <Pulsante type="submit" form={`togli-collegamento-${r.id}`} variante="pericolo">
                    Togli il collegamento
                  </Pulsante>
                }
              >
                <form id={`togli-collegamento-${r.id}`} action={togliCollegamentoAzione}>
                  <input type="hidden" name="collegamento" value={r.id} />
                  <input type="hidden" name="contatto" value={c.id} />
                </form>
              </Dialogo>
            ),
          } satisfies Colonna<CollegamentoEsplicito>,
        ]
      : []),
  ];

  const colonneDerivati: Colonna<CollegamentoDerivato>[] = [
    {
      chiave: "riferimento",
      titolo: "Dove",
      principale: true,
      cella: (d) => <Riferimento href={percorsoDi(d, c.id) ?? null} codice={d.codice} nome={d.nome} collegamento={false} />,
    },
    { chiave: "come", titolo: "Come", cella: (d) => descriviDerivato(d) },
    { chiave: "stato", titolo: "Stato", telefono: "testa", cella: (d) => (d.stato ? <EtichettaStato tono="neutro">{umano(d.stato)}</EtichettaStato> : <Assente />) },
    { chiave: "data", titolo: "Data", larghezza: "stretta", cella: (d) => (d.data ? <Data valore={d.data} /> : <Assente />) },
  ];

  const colonneFatture: Colonna<FatturaContatto>[] = [
    { chiave: "numero", titolo: "Numero", principale: true, cella: (f) => <span className="cifre">{f.numero}</span> },
    { chiave: "direzione", titolo: "Fattura", cella: (f) => (f.direzione === "attiva" ? "Emessa da noi" : "Ricevuta") },
    { chiave: "data", titolo: "Data", larghezza: "stretta", cella: (f) => <Data valore={f.data} /> },
    { chiave: "totale", titolo: "Totale", tipo: "numero", cella: (f) => <Importo valore={f.totale} /> },
    { chiave: "stato", titolo: "Stato", telefono: "testa", cella: (f) => <EtichettaStato tono="neutro">{umano(f.stato)}</EtichettaStato> },
  ];

  return (
    <>
      <IntestazionePagina
        briciole={[{ etichetta: "Rubrica", href: "/rubrica" }]}
        sopratitolo={nomiCategorie(c.categorie) || NOMI_TIPI_CONTATTO[c.tipo]}
        titolo={c.nome}
        sottotitolo={lavoro || undefined}
        azionePrincipale={
          scrivibile ? (
            telefonoDaChiamare ? (
              <Telefono numero={telefonoDaChiamare} grande />
            ) : (
              <Pulsante href={`${percorso}/modifica`} icona="matita">
                Modifica
              </Pulsante>
            )
          ) : undefined
        }
        azioni={
          scrivibile ? (
            <>
              {telefonoDaChiamare ? (
                <Pulsante href={`${percorso}/modifica`} variante="secondario" icona="matita">
                  Modifica
                </Pulsante>
              ) : null}
              <MenuAzioni>
                <VoceAzione href="#nuova-voce" icona="piu">
                  Segna un contatto
                </VoceAzione>
                <VoceAzione href="#collegamenti" icona="operazioni">
                  Collega a un immobile o un cantiere
                </VoceAzione>
                <VoceAzione href="#documenti" icona="documenti">
                  Documenti
                </VoceAzione>
                {utente.eAdmin ? (
                  <>
                    <SeparatoreAzioni />
                    <VoceAzione href={`/impostazioni/privacy?contatto=${c.id}`} icona="scarica">
                      Esporta o cancella i dati
                    </VoceAzione>
                  </>
                ) : null}
              </MenuAzioni>
            </>
          ) : utente.eAdmin ? (
            <Pulsante href={`/impostazioni/privacy?contatto=${c.id}`} variante="secondario">
              Privacy
            </Pulsante>
          ) : undefined
        }
      />

      <div className={stili.pagina}>
        <MessaggioFlash parametri={parametri} />

        {anonimizzato ? (
          <Avviso tipo="info" titolo={<>Dati personali cancellati il <Data valore={c.anonimizzato_il} /></>}>
            La scheda resta solo per ciò che la legge chiede di conservare (fatture, movimenti): non si modifica e non si aggiunge più niente.
          </Avviso>
        ) : c.archiviato ? (
          <Avviso
            tipo="attenzione"
            titolo="Archiviato"
            azioni={
              <form action={archiviaContattoAzione}>
                <input type="hidden" name="contatto" value={c.id} />
                <Pulsante type="submit" variante="secondario">
                  Rimetti in rubrica
                </Pulsante>
              </form>
            }
          >
            Non compare nella rubrica di lavoro. Storico, collegamenti e documenti restano.
          </Avviso>
        ) : null}

        <Colonne schema="2-1">
          <Pila spazio="sezioni">
            <Sezione titolo="Recapiti">
              <div className={stili.recapiti}>
                <div className={stili.recapito}>
                  <span className="grigio piccolo">Telefono</span>
                  {c.telefono ? (
                    <>
                      <Telefono numero={c.telefono} className={stili.collegamento} />
                      <WhatsApp numero={c.telefono} />
                    </>
                  ) : (
                    <Assente />
                  )}
                </div>
                <div className={stili.recapito}>
                  <span className="grigio piccolo">Email</span>
                  <EmailCollegata indirizzo={c.email} />
                </div>
                {c.pec ? (
                  <div className={stili.recapito}>
                    <span className="grigio piccolo">PEC</span>
                    <EmailCollegata indirizzo={c.pec} />
                  </div>
                ) : null}
                {c.sito ? (
                  <div className={stili.recapito}>
                    <span className="grigio piccolo">Sito</span>
                    <IndirizzoWeb indirizzo={c.sito} />
                  </div>
                ) : null}
                {c.linkedin ? (
                  <div className={stili.recapito}>
                    <span className="grigio piccolo">LinkedIn</span>
                    <IndirizzoWeb indirizzo={c.linkedin} />
                  </div>
                ) : null}
                <div className={stili.recapito}>
                  <span className="grigio piccolo">Indirizzo</span>
                  {indirizzo ? <span>{indirizzo}</span> : <Assente />}
                </div>
              </div>
            </Sezione>

            <Sezione
              titolo="Storico dei contatti"
              id="storico"
              descrizione={
                storico.totale > 0
                  ? `${storico.totale} ${storico.totale === 1 ? "voce" : "voci"}: chiamate, messaggi, email, incontri. La più recente in alto.`
                  : "Chiamate, messaggi, email e incontri con questa persona."
              }
            >
              <Pila spazio="largo">
                {scrivibile ? (
                  <div id="nuova-voce">
                    <ModuloStorico contattoId={c.id} riferimenti={gruppi} />
                  </div>
                ) : null}
                {storico.voci.length === 0 ? (
                  <Vuoto titolo="Nessun contatto segnato" compatto livello={3}>
                    Dopo una telefonata o un incontro scrivi qui com&apos;è andata, anche in due parole: chi lavora con questa persona lo trova subito.
                  </Vuoto>
                ) : (
                  <ol className={stili.voci}>
                    {storico.voci.map((v) => (
                      <li key={v.id} className={stili.voce}>
                        <p className={stili.voceTesta}>
                          <span className={stili.voceTipo}>{NOMI_TIPI_STORICO[v.tipo]}</span>
                          <Data valore={v.quando} formato="data-ora" />
                          <span className="grigio">· {v.autore ?? "persona non più nel gestionale"}</span>
                        </p>
                        {scrivibile ? (
                          <div className={stili.voceComandi}>
                            <Dialogo
                              titolo="Togliere questa voce dallo storico?"
                              apri={{ etichetta: "Togli", variante: "filo", dimensione: "piccolo" }}
                              descrizione="Serve per una voce scritta per sbaglio o sulla persona sbagliata. Non si torna indietro: resta solo nel registro attività, senza il testo."
                              azioni={
                                <Pulsante type="submit" form={`togli-voce-${v.id}`} variante="pericolo">
                                  Togli la voce
                                </Pulsante>
                              }
                            >
                              <form id={`togli-voce-${v.id}`} action={togliVoceAzione}>
                                <input type="hidden" name="voce" value={v.id} />
                                <input type="hidden" name="contatto" value={c.id} />
                              </form>
                            </Dialogo>
                          </div>
                        ) : null}
                        <p className={stili.voceTesto}>{v.testo}</p>
                        {v.rif_tipo && v.rif_id ? (
                          <div className={stili.voceTesto}>
                            <Riferimento href={indirizzoDi(v.rif_tipo, v.rif_id)} codice={v.rif_codice} nome={v.rif_nome} />
                          </div>
                        ) : null}
                      </li>
                    ))}
                  </ol>
                )}
                {storico.totale > storico.voci.length ? (
                  <p className={stili.altri}>
                    {tuttoLoStorico ? (
                      // Già tutte quelle che una pagina mostra: un altro link non porterebbe niente di nuovo.
                      `Qui ci sono le ${storico.voci.length} voci più recenti di ${storico.totale}.`
                    ) : (
                      <Link href={`${conParametri(percorso, parametri, { storico: "tutto", esito: null })}#storico`}>
                        {storico.totale > MASSIMO_STORICO
                          ? `Mostra le ${MASSIMO_STORICO} voci più recenti di ${storico.totale}`
                          : `Mostra tutte le ${storico.totale} voci`}
                      </Link>
                    )}
                  </p>
                ) : null}
              </Pila>
            </Sezione>

            <Sezione titolo="Dove compare" id="collegamenti" descrizione="Gli immobili, le operazioni e i cantieri di questa persona, e i comandi dei moduli.">
              <Pila spazio="largo">
                {comandiModuli.length > 0 ? <div className={stili.comandi}>{comandiModuli}</div> : null}

                <Sezione titolo="Collegamenti scritti a mano" livello={3}>
                  <Pila spazio="medio">
                    <Tabella
                      didascalia={`Collegamenti di ${c.nome}`}
                      colonne={colonneEspliciti}
                      righe={legami.espliciti}
                      chiave={(r) => r.id}
                      collegamento={(r) => indirizzoDi(r.rif_tipo, r.rif_id)}
                      vuoto={
                        <Vuoto titolo="Nessun collegamento" compatto livello={3}>
                          Per esempio l&apos;agente di un immobile senza annuncio, il notaio di un&apos;operazione, il tecnico di un cantiere.
                        </Vuoto>
                      }
                    />
                    {scrivibile ? (
                      gruppi.length > 0 ? (
                        <details className={stili.aggiungi} id="nuovo-collegamento">
                          <summary className={stili.aggiungiTitolo}>Collega a un immobile, un&apos;operazione o un cantiere</summary>
                          <div className={stili.aggiungiCorpo}>
                            <ModuloCollegamento contattoId={c.id} riferimenti={gruppi} ruolo={ruoloSuggerito(c.categorie)} />
                          </div>
                        </details>
                      ) : (
                        <p className={stili.nota}>Non ci sono ancora immobili, operazioni o cantieri a cui collegare la persona.</p>
                      )
                    ) : null}
                  </Pila>
                </Sezione>

                <Sezione titolo="Dai dati degli altri moduli" livello={3} descrizione="Si cambiano nel loro modulo: annunci, aste, posizioni, cassa, cantieri e prezziario.">
                  <Tabella
                    didascalia={`Dove compare ${c.nome} negli altri moduli`}
                    colonne={colonneDerivati}
                    righe={legami.derivati}
                    chiave={(d) => `${d.origine}:${d.riga_id ?? d.rif_id ?? "-"}`}
                    collegamento={(d) => percorsoDi(d, c.id)}
                    vuoto={
                      <Vuoto titolo="Non compare negli altri moduli" compatto livello={3}>
                        Compare qui quando è contatto di un annuncio, delegato o custode di un lotto, investitore di un&apos;operazione, impresa di un
                        cantiere, o quando ha movimenti in cassa.
                      </Vuoto>
                    }
                  />
                </Sezione>

                {legami.fattureTotali > 0 ? (
                  <Sezione
                    titolo="Fatture"
                    livello={3}
                    descrizione={
                      legami.fattureTotali > legami.fatture.length
                        ? `Le ${legami.fatture.length} più recenti di ${legami.fattureTotali}.`
                        : `${legami.fattureTotali} ${legami.fattureTotali === 1 ? "fattura" : "fatture"}.`
                    }
                  >
                    {/* Righe senza link finché non c'è la scheda della fattura (/fatture/[id]): il modulo Fatture è ancora da fare. */}
                    <Tabella didascalia={`Fatture con ${c.nome}`} colonne={colonneFatture} righe={legami.fatture} chiave={(f) => f.id} />
                  </Sezione>
                ) : null}
              </Pila>
            </Sezione>
          </Pila>

          <Pila spazio="sezioni">
            <Sezione titolo="In breve">
              <ElencoDati>
                <Dato termine="Persona o società">{NOMI_TIPI_CONTATTO[c.tipo]}</Dato>
                <Dato termine="Categorie">
                  <NomiCategorie categorie={c.categorie} />
                </Dato>
                <Dato termine="Azienda o studio">{c.azienda ?? <Assente />}</Dato>
                <Dato termine="Ruolo">{c.ruolo_aziendale ?? <Assente />}</Dato>
                <Dato termine="Partita IVA">{c.partita_iva ? <span className="cifre">{c.partita_iva}</span> : <Assente />}</Dato>
                <Dato termine="Codice destinatario">{c.codice_destinatario ? <span className="cifre">{c.codice_destinatario}</span> : <Assente />}</Dato>
                <Dato termine="Nazionalità">{c.nazionalita ?? <Assente />}</Dato>
                <Dato termine="Ultimo contatto">{c.ultimo_contatto ? <Data valore={c.ultimo_contatto} /> : <Assente />}</Dato>
                <Dato termine="In rubrica dal">
                  <Data valore={c.creato_il} />
                </Dato>
                <Dato termine="Accesso al gestionale">
                  {ruoloUtente ? (
                    <>
                      {NOMI_RUOLI[ruoloUtente]}
                      {c.utente_attivo === false ? " (sospeso)" : null}
                    </>
                  ) : (
                    "No"
                  )}
                </Dato>
              </ElencoDati>
            </Sezione>

            <Sezione titolo="Note">
              {c.note ? <p className={stili.testo}>{c.note}</p> : <Assente />}
            </Sezione>

            <Sezione titolo="Dati riservati" descrizione="Codice fiscale, IBAN e documento d'identità: cifrati, li vede e li modifica solo l'amministratore.">
              {anonimizzato ? (
                <p className={stili.nota}>Cancellati con gli altri dati personali.</p>
              ) : c.riservati ? (
                <DatiRiservati contattoId={c.id} presenza={c.riservati} />
              ) : c.riservatiPresenti ? (
                // Il socio sa soltanto se ci sono (riservati_presenti, 0035): il dato resta all'amministratore.
                <>
                  <ElencoDati>
                    <Dato termine="Codice fiscale">{c.riservatiPresenti.codiceFiscale ? "Presente" : <Assente />}</Dato>
                    <Dato termine="IBAN">{c.riservatiPresenti.iban ? "Presente" : <Assente />}</Dato>
                    <Dato termine="Documento d'identità">{c.riservatiPresenti.documento ? "Presente" : <Assente />}</Dato>
                  </ElencoDati>
                  <p className={stili.nota}>
                    {c.riservatiPresenti.codiceFiscale || c.riservatiPresenti.iban || c.riservatiPresenti.documento
                      ? "Presenti, li vede solo l'amministratore: se servono per un contratto o un bonifico, chiediglieli."
                      : "Non ci sono: se servono per un contratto o un bonifico, chiedili all'amministratore."}
                  </p>
                </>
              ) : (
                <p className={stili.nota}>Se servono per un contratto o un bonifico, chiedili all&apos;amministratore.</p>
              )}
            </Sezione>
          </Pila>
        </Colonne>

        <NoteAi utente={utente} legame={{ contattoId: c.id }} />

        <div id="documenti">
          <SezioneDocumenti
            utente={utente}
            legame={{ contattoId: c.id }}
            percorso={percorso}
            titolo="Documenti"
            tipoPredefinito={utente.eAdmin ? "identita" : "altro"}
            carica={scrivibile}
          />
        </div>

        {scrivibile && !c.archiviato ? (
          <Sezione titolo="Archivio" livello={2} descrizione="Chi non sentiamo più esce dalla rubrica di lavoro; storico, collegamenti e documenti restano.">
            <div className={stili.comandi}>
              <Dialogo
                titolo={`Archiviare ${c.nome}?`}
                apri={{ etichetta: "Archivia", variante: "secondario" }}
                descrizione="Non comparirà più nella rubrica di lavoro, ma resta tra gli archiviati con storico e collegamenti: si rimette in rubrica dalla scheda."
                azioni={
                  <Pulsante type="submit" form="archivia-contatto" variante="pericolo">
                    Archivia
                  </Pulsante>
                }
              >
                <form id="archivia-contatto" action={archiviaContattoAzione}>
                  <input type="hidden" name="contatto" value={c.id} />
                  <input type="hidden" name="archiviato" value="1" />
                </form>
              </Dialogo>
              {utente.eAdmin ? (
                <Pulsante href={`/impostazioni/privacy?contatto=${c.id}`} variante="filo">
                  Esporta o cancella i dati
                </Pulsante>
              ) : null}
            </div>
          </Sezione>
        ) : null}

        <Storico utente={utente} tabella="contatti" rigaId={c.id} nomi={NOMI_STORICO_CONTATTO} />
      </div>
    </>
  );
}
