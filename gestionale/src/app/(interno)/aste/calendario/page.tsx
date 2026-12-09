// Calendario delle aste: termini per le offerte, visite (da chiedere entro e fissate), gare e
// prossime mosse dei lotti vivi e della watchlist, come agenda giorno per giorno che si legge
// bene sul telefono. Di norma i prossimi 30 giorni (più le mosse in ritardo); con ?mese=AAAA-MM
// un mese intero, con i prossimi 30 giorni in evidenza. Ogni voce porta al lotto.
import type { Metadata } from "next";
import Link from "next/link";
import { adesso, dataIso, formatoGiorno, formatoMese, formatoOra, maiuscolaIniziale } from "@/lib/formato";
import { richiediInterno } from "@/server/contesto";
import { gareDaRegistrare, lottiDelCalendario, raggruppaPerGiorno, vociDelCalendario, type GiornoCalendario, type VoceCalendario } from "@/server/moduli/aste";
import {
  Avviso,
  conParametri,
  Filtri,
  GruppoKpi,
  Importo,
  IntestazionePagina,
  Kpi,
  Numero,
  parametro,
  parametroTra,
  Pulsante,
  Sezione,
  Selezione,
  Vuoto,
  type FiltroAttivo,
  type Parametri,
} from "@/ui";
import { MessaggioFlash } from "@/ui/server";
import { SchedeAste } from "../_parti/parti";
import {
  aggiungiGiorni,
  GIORNI_IN_EVIDENZA,
  meseValido,
  mesiTra,
  NOMI_SCADENZA,
  spostaMese,
  TIPI_SCADENZA,
  type TipoScadenza,
} from "../_parti/regole";
import stili from "../aste.module.css";

export const metadata: Metadata = { title: "Calendario delle aste" };

const PERCORSO = "/aste/calendario";

function nomeMese(mese: string): string {
  return maiuscolaIniziale(formatoMese(`${mese}-01`));
}

function Voce({ voce }: { voce: VoceCalendario }) {
  const conMinima = (voce.tipo === "termine" || voce.tipo === "gara") && voce.offertaMinima !== null;
  return (
    <li className={stili.voce} data-tipo={voce.tipo}>
      <Link href={`/aste/${voce.lottoId}`} className={stili.voceLink}>
        <span className={stili.voceOra}>
          {voce.istante ? (
            formatoOra(voce.istante)
          ) : (
            <>
              <span aria-hidden="true">—</span>
              <span className="solo-lettori">In giornata</span>
            </>
          )}
        </span>
        <span className={stili.voceCorpo}>
          <span className={stili.voceTipo}>{NOMI_SCADENZA[voce.tipo].etichetta}</span>
          <span className={stili.voceNome}>
            {voce.codice} · {voce.nome}
          </span>
          {voce.tipo === "mossa" && voce.testo ? <span className={stili.voceTesto}>{voce.testo}</span> : null}
          {conMinima || voce.censimento === "watchlist" ? (
            <span className={stili.voceTesto}>
              {conMinima ? (
                <>
                  Offerta minima <Importo valore={voce.offertaMinima} decimali={0} />
                </>
              ) : null}
              {conMinima && voce.censimento === "watchlist" ? " · " : null}
              {voce.censimento === "watchlist" ? "In watchlist" : null}
            </span>
          ) : null}
        </span>
      </Link>
    </li>
  );
}

function Giorno({ giorno, oggi, fine, livello }: { giorno: GiornoCalendario; oggi: string; fine: string; livello: 2 | 3 }) {
  const Titolo = livello === 2 ? "h2" : "h3";
  const eOggi = giorno.giorno === oggi;
  const domani = giorno.giorno === aggiungiGiorni(oggi, 1);
  const passato = giorno.giorno < oggi;
  const prossimo = !passato && giorno.giorno <= fine;
  return (
    <li
      id={`giorno-${giorno.giorno}`}
      className={stili.giorno}
      data-oggi={eOggi ? "" : undefined}
      data-prossimi={prossimo ? "" : undefined}
      data-passato={passato ? "" : undefined}
    >
      <Titolo className={stili.giornoTitolo}>
        <time dateTime={giorno.giorno}>{formatoGiorno(giorno.giorno)}</time>
        {eOggi ? <span className={stili.segnaGiorno}>Oggi</span> : domani ? <span className={stili.segnaGiorno}>Domani</span> : null}
        {passato ? <span className={stili.segnaGiorno}>Passato</span> : null}
      </Titolo>
      <ul className={stili.voci}>
        {giorno.voci.map((voce) => (
          <Voce key={voce.chiave} voce={voce} />
        ))}
      </ul>
    </li>
  );
}

function Agenda({ voci, oggi, fine, etichetta }: { voci: readonly VoceCalendario[]; oggi: string; fine: string; etichetta: string }) {
  return (
    <ol className={stili.agenda} aria-label={etichetta}>
      {raggruppaPerGiorno(voci).map((giorno) => (
        <Giorno key={giorno.giorno} giorno={giorno} oggi={oggi} fine={fine} livello={3} />
      ))}
    </ol>
  );
}

export default async function PaginaCalendario({ searchParams }: { searchParams: Promise<Parametri> }) {
  const utente = await richiediInterno();
  const parametri = await searchParams;
  const ora = adesso();
  const oggi = dataIso(ora);
  const fine = aggiungiGiorni(oggi, GIORNI_IN_EVIDENZA - 1);
  const meseCorrente = oggi.slice(0, 7);
  const mese = meseValido(parametro(parametri, "mese"));
  const tipo = parametroTra(parametri, "tipo", TIPI_SCADENZA);

  const lotti = await lottiDelCalendario(utente);
  const tutte = vociDelCalendario(lotti);
  const scelte = tipo ? tutte.filter((v) => v.tipo === tipo) : tutte;
  const daRegistrare = gareDaRegistrare(lotti, ora);

  // I mesi del filtro: da un anno fa (o dalla prima voce, se più tardi) all'ultima voce, almeno tre mesi avanti.
  const mesiVoci = tutte.map((v) => v.giorno.slice(0, 7)).sort();
  const primoMese = [mesiVoci[0] ?? meseCorrente, meseCorrente].sort()[0] ?? meseCorrente;
  const unAnnoFa = spostaMese(meseCorrente, -12);
  const ultimoMese = [mesiVoci.at(-1) ?? meseCorrente, spostaMese(meseCorrente, 2)].sort().at(-1) ?? meseCorrente;
  const mesi = mesiTra(primoMese < unAnnoFa ? unAnnoFa : primoMese, ultimoMese);
  if (mese && !mesi.includes(mese)) mesi.push(mese);

  // Prossimi 30 giorni (con le cose da fare rimaste indietro) o un mese intero.
  const inRitardo = scelte.filter((v) => v.giorno < oggi && (v.tipo === "mossa" || v.tipo === "visita_entro"));
  const prossimi = scelte.filter((v) => v.giorno >= oggi && v.giorno <= fine);
  const delMese = mese ? scelte.filter((v) => v.giorno.startsWith(`${mese}-`)) : [];
  const piuAvanti = new Map<string, number>();
  for (const voce of scelte) {
    if (voce.giorno > fine) piuAvanti.set(voce.giorno.slice(0, 7), (piuAvanti.get(voce.giorno.slice(0, 7)) ?? 0) + 1);
  }

  const nelPeriodo = (t: TipoScadenza) => tutte.filter((v) => v.tipo === t && v.giorno >= oggi && v.giorno <= fine).length;
  const conTipo = (t: TipoScadenza) => conParametri(PERCORSO, parametri, { tipo: t });
  const attivi: FiltroAttivo[] = [
    ...(mese ? [{ etichetta: `Mese: ${nomeMese(mese)}`, rimuovi: conParametri(PERCORSO, parametri, { mese: null }) }] : []),
    ...(tipo ? [{ etichetta: `Solo: ${NOMI_SCADENZA[tipo].plurale}`, rimuovi: conParametri(PERCORSO, parametri, { tipo: null }) }] : []),
  ];

  return (
    <>
      <IntestazionePagina
        briciole={[{ etichetta: "Aste", href: "/aste" }]}
        titolo="Calendario"
        sottotitolo="Termini per le offerte, visite, gare e prossime mosse dei lotti vivi e della watchlist."
        azionePrincipale={
          mese ? (
            <Pulsante href={conParametri(PERCORSO, parametri, { mese: null })} icona="calendario">
              Prossimi 30 giorni
            </Pulsante>
          ) : (
            <Pulsante href={conParametri(PERCORSO, parametri, { mese: meseCorrente })} icona="calendario">
              Tutto il mese
            </Pulsante>
          )
        }
      >
        <SchedeAste attiva={PERCORSO} />
      </IntestazionePagina>

      <div className={stili.pagina}>
        <MessaggioFlash parametri={parametri} />

        {daRegistrare.length > 0 ? (
          <Avviso
            tipo="attenzione"
            titolo={daRegistrare.length === 1 ? "Una gara è passata senza esito" : `${daRegistrare.length} gare sono passate senza esito`}
            azioni={
              <Pulsante href="/aste/esiti#da-registrare" variante="secondario" dimensione="piccolo">
                Registra gli esiti
              </Pulsante>
            }
          >
            Finché l&apos;esito non è registrato il lotto resta con le date vecchie.
          </Avviso>
        ) : null}

        <GruppoKpi etichetta={`Nei prossimi ${GIORNI_IN_EVIDENZA} giorni`}>
          <Kpi etichetta="Termini per le offerte" valore={<Numero valore={nelPeriodo("termine")} />} nota={`Prossimi ${GIORNI_IN_EVIDENZA} giorni`} href={conTipo("termine")} />
          <Kpi
            etichetta="Visite"
            valore={<Numero valore={nelPeriodo("visita")} />}
            nota={`E ${nelPeriodo("visita_entro")} da chiedere`}
            href={conTipo("visita")}
          />
          <Kpi etichetta="Gare" valore={<Numero valore={nelPeriodo("gara")} />} nota={`Prossimi ${GIORNI_IN_EVIDENZA} giorni`} href={conTipo("gara")} />
          <Kpi
            etichetta="Prossime mosse"
            valore={<Numero valore={nelPeriodo("mossa")} />}
            tono={inRitardo.length > 0 ? "negativo" : "neutro"}
            giudizio={inRitardo.length > 0 ? "alcune in ritardo" : undefined}
            nota={inRitardo.length > 0 ? `${inRitardo.length} in ritardo` : `Prossimi ${GIORNI_IN_EVIDENZA} giorni`}
            href={conTipo("mossa")}
          />
        </GruppoKpi>

        <Filtri azione={PERCORSO} etichetta="Filtra il calendario" attivi={attivi} azzera={PERCORSO}>
          <Selezione
            etichetta="Mese"
            nome="mese"
            vuota={`Prossimi ${GIORNI_IN_EVIDENZA} giorni`}
            defaultValue={mese ?? ""}
            opzioni={mesi.map((m) => ({ valore: m, etichetta: nomeMese(m) }))}
          />
          <Selezione
            etichetta="Scadenze"
            nome="tipo"
            vuota="Tutte"
            defaultValue={tipo ?? ""}
            opzioni={TIPI_SCADENZA.map((t) => ({ valore: t, etichetta: NOMI_SCADENZA[t].plurale }))}
          />
        </Filtri>

        {tutte.length === 0 ? (
          <Vuoto
            titolo="Nessuna scadenza in calendario"
            azione={
              <Pulsante href="/aste" icona="aste">
                Apri i lotti vivi
              </Pulsante>
            }
          >
            Il calendario si riempie con le date dei lotti vivi e della watchlist: termine per le offerte, visita, gara e prossima mossa.
          </Vuoto>
        ) : mese ? (
          <Sezione
            titolo={nomeMese(mese)}
            descrizione={`In evidenza, con il filo nero, i prossimi ${GIORNI_IN_EVIDENZA} giorni.`}
            azioni={
              <span className={stili.mesi}>
                <Pulsante href={conParametri(PERCORSO, parametri, { mese: spostaMese(mese, -1) })} variante="filo" dimensione="piccolo" icona="sinistra">
                  {nomeMese(spostaMese(mese, -1))}
                </Pulsante>
                <Pulsante href={conParametri(PERCORSO, parametri, { mese: spostaMese(mese, 1) })} variante="filo" dimensione="piccolo" icona="destra">
                  {nomeMese(spostaMese(mese, 1))}
                </Pulsante>
              </span>
            }
          >
            {delMese.length > 0 ? (
              <Agenda voci={delMese} oggi={oggi} fine={fine} etichetta={`Scadenze di ${nomeMese(mese)}`} />
            ) : (
              <Vuoto titolo="Niente in questo mese" livello={3} compatto>
                {tipo ? "Nessuna scadenza di questo tipo: prova con «Tutte»." : "Nessuna scadenza: prova il mese dopo."}
              </Vuoto>
            )}
          </Sezione>
        ) : (
          <>
            {inRitardo.length > 0 ? (
              <Sezione titolo="In ritardo" descrizione="Prossime mosse e richieste di visita con la data già passata: fatte o da spostare.">
                <Agenda voci={inRitardo} oggi={oggi} fine={fine} etichetta="Scadenze in ritardo" />
              </Sezione>
            ) : null}
            <Sezione titolo={`Prossimi ${GIORNI_IN_EVIDENZA} giorni`} descrizione="Giorno per giorno, a cominciare da oggi.">
              {prossimi.length > 0 ? (
                <Agenda voci={prossimi} oggi={oggi} fine={fine} etichetta={`Scadenze dei prossimi ${GIORNI_IN_EVIDENZA} giorni`} />
              ) : (
                <Vuoto titolo={`Niente nei prossimi ${GIORNI_IN_EVIDENZA} giorni`} livello={3} compatto>
                  {tipo ? "Nessuna scadenza di questo tipo: prova con «Tutte»." : "Le prossime date sono più avanti: guarda i mesi qui sotto."}
                </Vuoto>
              )}
            </Sezione>
            {piuAvanti.size > 0 ? (
              <Sezione titolo="Più avanti" livello={2}>
                <ul className={stili.elenco}>
                  {[...piuAvanti.entries()].map(([m, quante]) => (
                    <li key={m}>
                      <Link href={conParametri(PERCORSO, parametri, { mese: m })}>{nomeMese(m)}</Link>: {quante === 1 ? "una scadenza" : `${quante} scadenze`}
                    </li>
                  ))}
                </ul>
              </Sezione>
            ) : null}
          </>
        )}
      </div>
    </>
  );
}
