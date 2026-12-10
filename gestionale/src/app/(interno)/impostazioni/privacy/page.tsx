// Impostazioni › Privacy: che cosa c'è di una persona, esportazione e cancellazione su richiesta
// (solo l'amministratore), le ultime richieste dal registro, i tempi di conservazione con le pulizie,
// il registro dei trattamenti e le informative in BOZZA. ?contatto=ID sceglie già la persona (arriva
// dalla Rubrica), ?q= cerca in rubrica. Titolare e tempi nei testi vengono dai parametri in vigore.
import type { Metadata } from "next";
import Link from "next/link";
import { richiediInterno } from "@/server/contesto";
import { cercaContatti, gruppoInVigore, personaPrivacy, richiestePrivacy, type PersonaPrivacy, type RichiestaPrivacy } from "@/server/moduli/privacy";
import { NOMI_RUOLI } from "@/server/ruoli";
import {
  Assente,
  Avviso,
  Campo,
  Data,
  Dato,
  Dialogo,
  ElencoDati,
  EtichettaBozza,
  EtichettaStato,
  IntestazionePagina,
  Numero,
  parametro,
  Pulsante,
  Riquadro,
  Sezione,
  Tabella,
  Vuoto,
  type Colonna,
  type Parametri,
} from "@/ui";
import { MessaggioFlash } from "@/ui/server";
import { Telefono } from "../../_parti/Telefono";
import { SchedeImpostazioni } from "../_parti/SchedeImpostazioni";
import { applicaConservazioneAzione, cancellaDatiSitoAzione } from "./azioni";
import { informativaClienti, informativaInvestitori, registroTrattamenti, titolareDa, type Paragrafo } from "./testi";
import { durata, nomeRichiesta, PAGINA_PRIVACY, paginaPrivacy, tempiDa, TEMPI_DI_RISERVA } from "./valori";
import stili from "../impostazioni.module.css";

export const metadata: Metadata = { title: "Privacy" };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const NOMI_RISERVA: Record<string, string> = {
  richiesteMesi: `richieste dal sito ${durata(TEMPI_DI_RISERVA.richiesteMesi, "mesi")}`,
  iscrittiDisiscrittiMesi: `iscritti disiscritti ${durata(TEMPI_DI_RISERVA.iscrittiDisiscrittiMesi, "mesi")}`,
  tentativiGiorni: `tentativi di accesso ${durata(TEMPI_DI_RISERVA.tentativiGiorni, "giorni")}`,
  fattureAnni: `fatture ${durata(TEMPI_DI_RISERVA.fattureAnni, "anni")}`,
};

const COLONNE_RICHIESTE: Colonna<RichiestaPrivacy>[] = [
  {
    chiave: "cosa",
    titolo: "Che cosa",
    principale: true,
    cella: (r) => (
      <>
        {nomeRichiesta(r)}
        {r.fonte === "sito" && r.richieste !== null && r.iscritti !== null ? (
          <span className={stili.descrizione}>
            {durata(r.richieste, "richieste")}, {durata(r.iscritti, "iscrizioni")}
          </span>
        ) : null}
      </>
    ),
  },
  {
    chiave: "persona",
    titolo: "Persona",
    larghezza: "larga",
    cella: (r) =>
      r.contattoId && r.contattoNome ? <Link href={paginaPrivacy(r.contattoId)}>{r.contattoNome}</Link> : r.fonte === "sito" ? "Dal sito (email non conservata)" : <Assente />,
  },
  { chiave: "quando", titolo: "Quando", larghezza: "stretta", cella: (r) => <Data valore={r.quando} formato="data-ora" /> },
  { chiave: "chi", titolo: "Da chi", telefono: "nascondi", cella: (r) => r.chi ?? <Assente /> },
];

function Testo({ paragrafi }: { paragrafi: Paragrafo[] }) {
  return (
    <>
      {paragrafi.map((p) => (
        <div key={p.titolo}>
          <h4>{p.titolo}</h4>
          {p.testi.map((t) => (
            <p key={t}>{t}</p>
          ))}
        </div>
      ))}
    </>
  );
}

function SchedaPersona({ persona, eAdmin, tua }: { persona: PersonaPrivacy; eAdmin: boolean; tua: boolean }) {
  const cancellata = persona.anonimizzatoIl !== null;
  return (
    <Riquadro
      titolo={persona.nome}
      livello={3}
      azioni={
        <Pulsante href={`/rubrica/${persona.id}`} variante="filo" dimensione="piccolo">
          Apri in rubrica
        </Pulsante>
      }
    >
      <div className={stili.schedaPersona}>
        <ElencoDati colonne={2}>
          <Dato termine="Stato">
            {cancellata ? (
              <EtichettaStato tono="spento">
                Dati cancellati il <Data valore={persona.anonimizzatoIl} />
              </EtichettaStato>
            ) : persona.archiviato ? (
              <EtichettaStato tono="spento">Archiviata</EtichettaStato>
            ) : (
              <EtichettaStato tono="positivo">In rubrica</EtichettaStato>
            )}
          </Dato>
          <Dato termine="Categorie">{persona.categorie.length > 0 ? persona.categorie.join(", ") : <Assente />}</Dato>
          <Dato termine="Email">{persona.email ?? <Assente />}</Dato>
          <Dato termine="Telefono">{persona.telefono ? <Telefono numero={persona.telefono} /> : <Assente />}</Dato>
          <Dato termine="Accessi">
            {persona.accessi.length === 0
              ? "Nessuno"
              : persona.accessi.map((a) => `${a.nome} (${NOMI_RUOLI[a.ruolo].toLowerCase()}${a.attivo ? "" : ", sospeso"})`).join(", ")}
          </Dato>
          <Dato termine="Posizioni d'investimento" numero>
            <Numero valore={persona.posizioni} />
            {persona.posizioniAperte > 0 ? <span className={stili.descrizione}>{persona.posizioniAperte} in bozza o attive</span> : null}
          </Dato>
          <Dato termine="Fatture" numero>
            <Numero valore={persona.fatture} />
            {persona.ultimaFattura ? (
              <span className={stili.descrizione}>
                l&apos;ultima del <Data valore={persona.ultimaFattura} />
              </span>
            ) : null}
          </Dato>
          <Dato termine="Movimenti di cassa" numero>
            <Numero valore={persona.movimenti} />
          </Dato>
          <Dato termine="Documenti" numero>
            <Numero valore={persona.documenti} />
          </Dato>
          <Dato termine="Storico dei contatti" numero>
            <Numero valore={persona.storico} />
          </Dato>
          <Dato termine="Collegamenti" numero>
            <Numero valore={persona.collegamenti} />
          </Dato>
          <Dato termine="Cliente Renovation">{persona.clienteRenovation ? "Sì" : "No"}</Dato>
          {eAdmin ? <Dato termine="Codice fiscale, IBAN, documento">{persona.riservati ? "Presenti, cifrati" : "Nessuno"}</Dato> : null}
        </ElencoDati>

        {cancellata ? null : persona.obblighi.length > 0 ? (
          <Avviso tipo="attenzione" titolo="Una cancellazione oggi sarebbe parziale">
            <ul className={stili.elenco}>
              {persona.obblighi.map((obbligo) => (
                <li key={obbligo}>{obbligo}</li>
              ))}
            </ul>
          </Avviso>
        ) : (
          <Avviso tipo="info">Nessun obbligo di conservazione: una cancellazione oggi sarebbe completa.</Avviso>
        )}

        {eAdmin ? (
          <div className={stili.comandi}>
            <form method="post" action="/impostazioni/privacy/esporta">
              <input type="hidden" name="contatto" value={persona.id} />
              <Pulsante type="submit" variante="secondario" icona="scarica">
                Esporta i dati (JSON)
              </Pulsante>
            </form>
            {cancellata || tua ? null : (
              <Pulsante href={`/impostazioni/privacy/cancella?contatto=${persona.id}`} variante="pericolo">
                Cancella i dati…
              </Pulsante>
            )}
          </div>
        ) : (
          <p className={stili.nota}>Esportazione e cancellazione le fa l&apos;amministratore.</p>
        )}
        {eAdmin ? (
          <p className={stili.nota}>
            L&apos;esportazione è un file JSON con tutti i dati della persona, riservati compresi, da consegnarle in modo sicuro (non per email in
            chiaro). Resta nel registro chi l&apos;ha fatta e quando.
            {tua ? " È la scheda del tuo accesso: la cancellazione la fa un altro amministratore." : ""}
          </p>
        ) : null}
      </div>
    </Riquadro>
  );
}

export default async function PaginaPrivacy({ searchParams }: { searchParams: Promise<Parametri> }) {
  const utente = await richiediInterno();
  const parametri = await searchParams;
  const q = parametro(parametri, "q")?.trim().slice(0, 100) ?? "";
  const scelto = parametro(parametri, "contatto");
  const contattoId = scelto && UUID.test(scelto) ? scelto : null;

  const [persona, trovati, richieste, conservazione, societa] = await Promise.all([
    contattoId ? personaPrivacy(utente, contattoId) : Promise.resolve(null),
    q ? cercaContatti(utente, q) : Promise.resolve([]),
    richiestePrivacy(utente, 15),
    gruppoInVigore(utente, "conservazione"),
    gruppoInVigore(utente, "societa"),
  ]);
  const tempi = tempiDa(conservazione?.valore);
  const trattamenti = registroTrattamenti(tempi);
  const titolareGroup = titolareDa(societa?.valore, "group");
  const titolareRenovation = titolareDa(societa?.valore, "renovation");
  const tua = persona !== null && persona.accessi.some((a) => a.id === utente.id);

  return (
    <>
      <IntestazionePagina
        titolo="Privacy"
        sottotitolo="I dati personali nel gestionale: che cosa c'è di una persona, esportazione e cancellazione su richiesta, tempi di conservazione, trattamenti e informative."
      >
        <SchedeImpostazioni attiva={PAGINA_PRIVACY} eAdmin={utente.eAdmin} />
      </IntestazionePagina>
      <div className={stili.pagina}>
        <MessaggioFlash parametri={parametri} />

        <Sezione
          titolo="Dati di una persona"
          descrizione="Per una richiesta di accesso, copia o cancellazione dei dati (artt. 15, 17 e 20 del GDPR): rispondi entro un mese."
        >
          <form method="get" action={PAGINA_PRIVACY} role="search" className={stili.cerca}>
            <Campo nome="q" etichetta="Cerca in rubrica" tipo="search" defaultValue={q} aiuto="Nome, email, telefono o azienda." autoComplete="off" />
            <Pulsante type="submit" variante="secondario" icona="cerca">
              Cerca
            </Pulsante>
          </form>

          {q ? (
            trovati.length === 0 ? (
              <Vuoto titolo={`Nessuna scheda per «${q}»`} compatto livello={3}>
                Prova con l&apos;email o il telefono. Se la persona ha solo scritto dal sito, usa «Cancella i dati di un&apos;email dal sito» qui sotto.
              </Vuoto>
            ) : (
              <ul className={stili.risultati} aria-label="Schede trovate">
                {trovati.map((k) => (
                  <li key={k.id} className={stili.risultato}>
                    <Link
                      href={`${paginaPrivacy(k.id)}&q=${encodeURIComponent(q)}`}
                      className={stili.collegamento}
                      aria-current={k.id === contattoId ? "true" : undefined}
                    >
                      {k.nome}
                      <span className={stili.descrizione}>
                        {[k.azienda, k.comune, k.categorie.join(", ")].filter(Boolean).join(" · ") || "—"}
                        {k.anonimizzato ? " · dati cancellati" : ""}
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            )
          ) : null}

          {contattoId && !persona ? (
            <Avviso tipo="attenzione" titolo="Persona non trovata">
              La scheda non c&apos;è più in rubrica, oppure non puoi vederla. Cercala per nome qui sopra.
            </Avviso>
          ) : null}
          {persona ? <SchedaPersona persona={persona} eAdmin={utente.eAdmin} tua={tua} /> : null}
          {!q && !persona && !contattoId ? (
            <p className={stili.nota}>Cerca la persona, oppure apri la sua scheda in rubrica e scegli «Privacy»: arrivi qui con la persona già scelta.</p>
          ) : null}
        </Sezione>

        <Sezione titolo="Ultime richieste" descrizione="Esportazioni e cancellazioni, dal registro attività: chi le ha fatte e quando.">
          <Tabella
            didascalia="Ultime esportazioni e cancellazioni di dati personali"
            colonne={COLONNE_RICHIESTE}
            righe={richieste}
            chiave={(r) => r.id}
            vuoto={<Vuoto titolo="Nessuna esportazione o cancellazione finora" compatto livello={3} />}
          />
          <div className={stili.comandi}>
            <Pulsante href="/impostazioni/registro?azione=evento&evento=cancellazione_dati" variante="filo">
              Tutte le cancellazioni
            </Pulsante>
            <Pulsante href="/impostazioni/registro?azione=evento&evento=esportazione_dati" variante="filo">
              Tutte le esportazioni
            </Pulsante>
          </div>
        </Sezione>

        <Sezione
          titolo="Tempi di conservazione"
          descrizione={
            conservazione ? (
              <>
                Dal gruppo di parametri «conservazione», in vigore dal <Data valore={conservazione.validoDal} />.
              </>
            ) : (
              "Il gruppo di parametri «conservazione» non ha una versione in vigore."
            )
          }
          azioni={
            <Pulsante href={utente.eAdmin ? "/impostazioni/parametri/conservazione/nuova" : "/impostazioni/parametri/conservazione"} variante="secondario" dimensione="piccolo">
              {utente.eAdmin ? "Cambia i tempi" : "Storico dei tempi"}
            </Pulsante>
          }
        >
          {conservazione?.esempio ? (
            <Avviso tipo="attenzione" titolo="Tempi di esempio">
              Sono i tempi proposti all&apos;installazione, da confermare con l&apos;avvocato prima di usarli come veri.
            </Avviso>
          ) : null}
          {tempi.diRiserva.length > 0 ? (
            <Avviso tipo="attenzione" titolo="Valori di riserva">
              Il parametro non dice tutto: per {tempi.diRiserva.map((chiave) => NOMI_RISERVA[chiave] ?? chiave).join(", ")} il database usa i valori di
              riserva.
            </Avviso>
          ) : null}
          <ElencoDati colonne={2}>
            <Dato termine="Richieste dal sito chiuse o spam" nota="Le toglie la pulizia di conservazione.">
              {durata(tempi.richiesteMesi, "mesi")}
            </Dato>
            <Dato termine="Iscritti che si sono disiscritti" nota="Li toglie la pulizia di conservazione.">
              {durata(tempi.iscrittiDisiscrittiMesi, "mesi")}
            </Dato>
            <Dato termine="Tentativi di accesso" nota="Li toglie la pulizia di conservazione.">
              {durata(tempi.tentativiGiorni, "giorni")}
            </Dato>
            <Dato termine="Fatture e scritture contabili" nota="Non si cancellano da sole: fermano la cancellazione completa di una persona.">
              {durata(tempi.fattureAnni, "anni")}
            </Dato>
            <Dato termine="Documenti delle operazioni" nota="Il gestionale non li cancella da solo: scaduto il tempo, vanno tolti a mano.">
              {tempi.documentiOperazioneAnni ? durata(tempi.documentiOperazioneAnni, "anni") : <Assente />}
            </Dato>
          </ElencoDati>
          {utente.eAdmin ? (
            <div className={stili.comandi}>
              <Dialogo
                titolo="Applicare adesso i tempi di conservazione?"
                apri={{ etichetta: "Applica adesso", variante: "secondario" }}
                descrizione="Quello che è scaduto si cancella per sempre. Il server non ha ancora un lavoro pianificato che la lanci ogni giorno: finché non c'è, lanciala da qui ogni tanto."
                azioni={
                  <Pulsante type="submit" form="applica-conservazione" variante="pericolo">
                    Applica e cancella
                  </Pulsante>
                }
              >
                <form id="applica-conservazione" action={applicaConservazioneAzione}>
                  <input type="hidden" name="contatto" value={persona?.id ?? ""} />
                  <ul className={stili.elenco}>
                    <li>Richieste dal sito chiuse o spam non toccate da {durata(tempi.richiesteMesi, "mesi")}.</li>
                    <li>Iscritti agli avvisi disiscritti da più di {durata(tempi.iscrittiDisiscrittiMesi, "mesi")}.</li>
                    <li>Tentativi di accesso più vecchi di {durata(tempi.tentativiGiorni, "giorni")}.</li>
                  </ul>
                </form>
              </Dialogo>
              <Dialogo
                titolo="Cancellare i dati di un'email arrivati dal sito?"
                apri={{ etichetta: "Cancella i dati di un'email dal sito", variante: "secondario" }}
                descrizione="Per chi ha scritto dal sito o si è iscritto agli avvisi e chiede di essere cancellato: tutte le sue richieste e la sua iscrizione, per sempre."
                larghezza="larga"
                azioni={
                  <Pulsante type="submit" form="cancella-sito" variante="pericolo">
                    Cancella i dati del sito
                  </Pulsante>
                }
              >
                <form id="cancella-sito" action={cancellaDatiSitoAzione} className={stili.modulo}>
                  <input type="hidden" name="contatto" value={persona?.id ?? ""} />
                  <Campo nome="email" etichetta="Email della persona" tipo="email" autoComplete="off" maxLength={254} required />
                  <p className={stili.nota}>Se la persona è anche in rubrica, cancella anche la sua scheda dalla sezione «Dati di una persona».</p>
                </form>
              </Dialogo>
            </div>
          ) : (
            <p className={stili.nota}>La pulizia di conservazione la lancia l&apos;amministratore da qui, finché il server non avrà un lavoro pianificato che la faccia ogni giorno.</p>
          )}
        </Sezione>

        <Sezione
          titolo={
            <span className={stili.titoloBozza}>
              Registro dei trattamenti <EtichettaBozza />
            </span>
          }
          descrizione="Che cosa fa il gruppo con i dati personali, perché e per quanto tempo (art. 30 del GDPR)."
        >
          <Avviso tipo="attenzione" titolo="Bozza da far rivedere all'avvocato">
            Non è ancora il registro ufficiale: va controllato e firmato prima di usarlo. I tempi vengono dai parametri in vigore.
          </Avviso>
          <div>
            {trattamenti.map((t) => (
              <details key={t.nome} className={stili.apribile}>
                <summary>{t.nome}</summary>
                <div className={stili.contenutoApribile}>
                  <ElencoDati>
                    <Dato termine="Titolare">
                      {t.titolare === "group"
                        ? (titolareGroup.denominazione ?? "Ragoni Group")
                        : t.titolare === "renovation"
                          ? (titolareRenovation.denominazione ?? "Ragoni Renovation")
                          : "Entrambe le società"}
                    </Dato>
                    <Dato termine="Finalità">{t.finalita}</Dato>
                    <Dato termine="Base giuridica">{t.base}</Dato>
                    <Dato termine="Interessati">{t.interessati}</Dato>
                    <Dato termine="Dati">{t.dati}</Dato>
                    <Dato termine="Destinatari">{t.destinatari}</Dato>
                    <Dato termine="Conservazione">{t.conservazione}</Dato>
                    <Dato termine="Misure di sicurezza">{t.misure}</Dato>
                  </ElencoDati>
                </div>
              </details>
            ))}
          </div>
        </Sezione>

        <Sezione
          titolo={
            <span className={stili.titoloBozza}>
              Informative <EtichettaBozza />
            </span>
          }
          descrizione="I testi da dare a investitori e clienti prima di raccogliere i loro dati (artt. 13 e 14 del GDPR)."
        >
          <Avviso tipo="attenzione" titolo="Bozze da far rivedere all'avvocato">
            Non mandarle a nessuno così come sono. La versione inglese si prepara dopo la revisione.
            {societa?.esempio ? " I dati delle società sono ancora di esempio: aggiornali nei parametri (gruppo «dati delle società»)." : ""}
          </Avviso>
          <div>
            <details className={stili.apribile}>
              <summary>
                Informativa per gli investitori <EtichettaBozza />
              </summary>
              <div className={`${stili.contenutoApribile} prosa`}>
                <Testo paragrafi={informativaInvestitori(titolareGroup, tempi)} />
              </div>
            </details>
            <details className={stili.apribile}>
              <summary>
                Informativa per i clienti Ragoni Renovation <EtichettaBozza />
              </summary>
              <div className={`${stili.contenutoApribile} prosa`}>
                <Testo paragrafi={informativaClienti(titolareRenovation, tempi)} />
              </div>
            </details>
          </div>
        </Sezione>
      </div>
    </>
  );
}
