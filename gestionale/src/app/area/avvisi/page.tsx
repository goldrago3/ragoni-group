// Avvisi: le novità sulle operazioni dell'investitore (pagamenti registrati, unità vendute,
// avanzamento dei lavori), dal più recente (specifica §6.11). Aprire la pagina non li segna come
// letti: li segna «Segna tutti come letti», oppure il clic sul singolo avviso, che apre anche la
// scheda dell'operazione. Il testo dice il fatto e il numero, senza commenti. Sotto, per quali
// avvisi vuole anche un'email: la scelta si salva, le email partiranno col servizio di posta.
import type { Metadata } from "next";
import { richiediUtente, utenteCorrente } from "@/server/contesto";
import { avvisiArea, avvisiEmailArea, nonCollegato, TIPI_AVVISO } from "@/server/moduli/area";
import { Casella, IntestazionePagina, PERCORSI_AREA, Pila, Pulsante, Sezione, Vuoto, type Parametri } from "@/ui";
import { MessaggioFlash } from "@/ui/server";
import { apriAvvisoAzione, salvaAvvisiEmailAzione, segnaTuttiLettiAzione } from "../_parti/azioni";
import { Codice, NonCollegato } from "../_parti/componenti";
import { dataLunga, riempi, testoAvviso, titoloAvviso } from "../_parti/frasi";
import { testiArea } from "../_parti/testi";
import stili from "../_parti/area.module.css";

export async function generateMetadata(): Promise<Metadata> {
  const utente = await utenteCorrente();
  return { title: testiArea(utente?.lingua ?? "it").avvisi.titoloPagina };
}

export default async function PaginaAvvisi({ searchParams }: { searchParams: Promise<Parametri> }) {
  const utente = await richiediUtente({ ruoli: ["investitore"] }, PERCORSI_AREA.avvisi);
  const parametri = await searchParams;
  const lingua = utente.lingua;
  const t = testiArea(lingua);
  const a = t.avvisi;
  if (nonCollegato(utente)) return <NonCollegato t={t} titolo={a.titolo} />;

  const avvisi = await avvisiArea(utente);
  const email = await avvisiEmailArea(utente);
  const daLeggere = avvisi.filter((avviso) => !avviso.letto).length;

  return (
    <Pila spazio="sezioni">
      <IntestazionePagina
        titolo={a.titolo}
        sottotitolo={
          <p>
            {a.intro}
            {daLeggere > 0 ? <strong className={stili.daLeggere}> {riempi(a.daLeggere, { n: daLeggere })}</strong> : null}
          </p>
        }
        azioni={
          daLeggere > 0 ? (
            <form action={segnaTuttiLettiAzione}>
              <Pulsante type="submit" variante="filo">
                {a.segna}
              </Pulsante>
            </form>
          ) : undefined
        }
      />
      <MessaggioFlash parametri={parametri} />

      {avvisi.length === 0 ? (
        <Vuoto titolo={a.vuoto}>{a.vuotoTesto}</Vuoto>
      ) : (
        <ol className={stili.avvisi} aria-label={a.didascalia}>
          {avvisi.map((avviso) => (
            <li key={avviso.id} className={stili.avviso} data-nuovo={avviso.letto ? undefined : ""}>
              <time dateTime={avviso.data} className={stili.avvisoData}>
                {dataLunga(avviso.data, lingua)}
              </time>
              <div className={stili.avvisoCorpo}>
                <p className={stili.avvisoTitolo}>
                  <strong>{titoloAvviso(t, avviso.tipo)}</strong>
                  {avviso.letto ? null : <span className={stili.nuovo}>{a.nuovo}</span>}
                </p>
                <p className={stili.avvisoTesto}>{testoAvviso(t, lingua, avviso.tipo, avviso.dettagli)}</p>
                {/* Il clic segna letto l'avviso e apre la scheda: è un modulo, perché scrive. Se
                    l'operazione non è più tra le sue, l'avviso resta senza collegamento. */}
                {avviso.codice && avviso.nome ? (
                  <form action={apriAvvisoAzione}>
                    <input type="hidden" name="avviso" value={avviso.id} />
                    <button type="submit" className={stili.apriAvviso}>
                      {avviso.nome} <Codice codice={avviso.codice} t={t} />
                    </button>
                  </form>
                ) : null}
              </div>
            </li>
          ))}
        </ol>
      )}

      <Sezione titolo={a.email.titolo}>
        <form action={salvaAvvisiEmailAzione} className={stili.modulo}>
          <fieldset className={stili.scelte}>
            <legend className={stili.legenda}>{a.email.legenda}</legend>
            {TIPI_AVVISO.map((tipo) => (
              <Casella key={tipo} nome="tipi" valore={tipo} etichetta={a.tipi[tipo]} defaultChecked={email.includes(tipo)} />
            ))}
          </fieldset>
          <p className={stili.nota}>{a.emailNota}</p>
          <div className={stili.comandi}>
            <Pulsante type="submit" variante="secondario">
              {t.comune.salva}
            </Pulsante>
          </div>
        </form>
      </Sezione>
    </Pila>
  );
}
