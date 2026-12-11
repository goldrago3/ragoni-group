// Profilo e sicurezza (specifica §6.10), per investitori e clienti. I dati personali si leggono e
// basta: per cambiarli si scrive a noi, che li verifichiamo. Del conto per i pagamenti arrivano al
// browser solo «registrato» e le ultime tre cifre dell'IBAN; del codice fiscale solo se c'è
// (funzione area_mio_profilo della 0036). Poi la verifica in due passaggi, il cambio della
// password, l'uscita da tutti i dispositivi (con conferma), la lingua, e la richiesta dei propri
// dati (GDPR, art. 15 e 20), che resta nel registro per l'amministratore.
import type { Metadata } from "next";
import { richiediUtente, utenteCorrente } from "@/server/contesto";
import { profiloArea } from "@/server/moduli/area";
import { Assente, Avviso, Dato, Dialogo, ElencoDati, IntestazionePagina, ModuloUscita, NOMI_LINGUE, PERCORSI_AREA, Pila, Pulsante, Sezione, type Parametri } from "@/ui";
import { MessaggioFlash } from "@/ui/server";
import { richiediDatiAzione, salvaLinguaAzione } from "../_parti/azioni";
import { cifreUnaAUna, indirizzoSuUnaRiga, riempi } from "../_parti/frasi";
import { ModuloPassword } from "../_parti/ModuloPassword";
import { testiArea } from "../_parti/testi";
import stili from "../_parti/area.module.css";

export async function generateMetadata(): Promise<Metadata> {
  const utente = await utenteCorrente();
  return { title: testiArea(utente?.lingua ?? "it").profilo.titoloPagina };
}

/** Le lingue dell'area, ognuna scritta nella sua lingua (con lang, per la pronuncia giusta). */
const LINGUE = ["it", "en"] as const;

export default async function PaginaProfilo({ searchParams }: { searchParams: Promise<Parametri> }) {
  const utente = await richiediUtente({ ruoli: ["investitore", "cliente"] }, PERCORSI_AREA.profilo);
  const parametri = await searchParams;
  const lingua = utente.lingua;
  const t = testiArea(lingua);
  const p = t.profilo;

  // Null se il profilo non è ancora collegato alla sua scheda: restano nome ed email dell'account.
  const profilo = await profiloArea(utente);
  const indirizzo = profilo ? indirizzoSuUnaRiga(profilo) : null;
  const mancante = <Assente lingua={lingua} />;
  // Dove tornare dopo l'attivazione della verifica: sempre questa pagina.
  const attivaVerifica = `/accesso/mfa?da=${encodeURIComponent(PERCORSI_AREA.profilo)}`;

  return (
    <Pila spazio="sezioni">
      <IntestazionePagina titolo={p.titolo} />
      <MessaggioFlash parametri={parametri} />

      <Sezione titolo={p.dati.titolo}>
        <Pila spazio="medio">
          {profilo ? null : <Avviso tipo="info" titolo={utente.ruolo === "cliente" ? t.stati.nonCollegatoCliente : t.stati.nonCollegato} />}
          <ElencoDati etichetta={p.dati.titolo}>
            <Dato termine={p.dati.nome}>{profilo?.nome ?? utente.nome}</Dato>
            <Dato termine={p.dati.email}>{profilo?.email ?? utente.email}</Dato>
            <Dato termine={p.dati.telefono}>{profilo?.telefono ?? mancante}</Dato>
            <Dato termine={p.dati.cf}>{profilo ? (profilo.codiceFiscale ? p.registrato : p.nonRegistrato) : mancante}</Dato>
            <Dato termine={p.dati.indirizzo}>{indirizzo ?? mancante}</Dato>
          </ElencoDati>
          <p className={stili.nota}>
            {p.dati.nota}{" "}
            <a href={t.contatti} className={stili.link}>
              {p.scrivici}
            </a>
          </p>
        </Pila>
      </Sezione>

      {utente.ruolo === "investitore" && profilo ? (
        <Sezione titolo={p.conto.titolo}>
          <Pila spazio="medio">
            <ElencoDati etichetta={p.conto.titolo}>
              <Dato termine={p.conto.iban}>
                {profilo.iban && profilo.ibanUltime ? (
                  <>
                    {/* Le cifre lette una per una: «IBAN che finisce con 4 2 1». */}
                    <span aria-hidden="true" className="cifre">
                      •••• {profilo.ibanUltime}
                    </span>
                    <span className="solo-lettori">{riempi(p.ibanFinale, { cifre: cifreUnaAUna(profilo.ibanUltime) })}</span>
                  </>
                ) : (
                  p.ibanAssente
                )}
              </Dato>
            </ElencoDati>
            <p className={stili.nota}>{p.conto.nota}</p>
          </Pila>
        </Sezione>
      ) : null}

      <Sezione titolo={p.sicurezza.titolo}>
        <Pila spazio="largo">
          <ElencoDati etichetta={p.sicurezza.titolo}>
            <Dato termine={p.sicurezza.verifica} nota={p.verificaNota}>
              {utente.mfaAttiva ? p.verificaAttiva : p.verificaNonAttiva}
            </Dato>
          </ElencoDati>
          {utente.mfaAttiva ? (
            <p className={stili.nota}>
              {p.verificaCambio}{" "}
              <a href={t.contatti} className={stili.link}>
                {p.scrivici}
              </a>
            </p>
          ) : (
            <div className={stili.comandi}>
              <Pulsante href={attivaVerifica} variante="secondario">
                {p.attivaVerifica}
              </Pulsante>
            </div>
          )}
          <details className={stili.apribile}>
            <summary className={stili.apribileTitolo}>{p.sicurezza.cambiaPassword}</summary>
            <div className={stili.apribileCorpo}>
              <ModuloPassword
                email={utente.email}
                testi={{
                  attuale: p.passwordAttuale,
                  nuova: p.passwordNuova,
                  regola: p.passwordRegola,
                  ripeti: p.passwordRipeti,
                  salva: p.passwordSalva,
                  inSalvataggio: p.inSalvataggio,
                  nota: p.passwordNota,
                }}
              />
            </div>
          </details>
        </Pila>
      </Sezione>

      <Sezione titolo={p.dispositivi.titolo}>
        <Pila spazio="medio">
          <p className={stili.nota}>{p.dispositivi.esciNota}</p>
          <div className={stili.comandi}>
            {/* Prima chiede conferma: chiude anche questa sessione. Poi un modulo POST verso
                /esci con ovunque=1, che manda Clear-Site-Data anche a questo dispositivo. */}
            <Dialogo
              apri={{ etichetta: p.dispositivi.esci, variante: "principale" }}
              titolo={p.esciTitolo}
              annulla={t.comune.annulla}
              azioni={
                <ModuloUscita esci={PERCORSI_AREA.esci} ovunque>
                  <Pulsante type="submit" variante="pericolo">
                    {p.esciConferma}
                  </Pulsante>
                </ModuloUscita>
              }
            >
              <p className={stili.nota}>{p.dispositivi.esciNota}</p>
            </Dialogo>
          </div>
        </Pila>
      </Sezione>

      <Sezione titolo={p.lingua.titolo}>
        <form action={salvaLinguaAzione} className={stili.modulo}>
          <fieldset className={stili.scelte}>
            <legend className={stili.legenda}>{p.lingua.legenda}</legend>
            {LINGUE.map((codice) => (
              <label key={codice} className={stili.sceltaRadio} lang={codice}>
                <input type="radio" name="lingua" value={codice} defaultChecked={codice === lingua} className={stili.radio} />
                <span>{NOMI_LINGUE[codice].nome}</span>
              </label>
            ))}
          </fieldset>
          <div className={stili.comandi}>
            <Pulsante type="submit" variante="secondario">
              {t.comune.salva}
            </Pulsante>
          </div>
        </form>
      </Sezione>

      {profilo ? (
        <Sezione titolo={p.tuoiDati.titolo}>
          <form action={richiediDatiAzione} className={stili.modulo}>
            <p className={stili.nota}>{p.tuoiDati.testo}</p>
            <div className={stili.comandi}>
              <Pulsante type="submit" variante="secondario">
                {p.richiedi}
              </Pulsante>
            </div>
          </form>
        </Sezione>
      ) : null}
    </Pila>
  );
}
