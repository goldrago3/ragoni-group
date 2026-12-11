// Le mie operazioni: un blocco per ogni partecipazione dell'investitore, le aperte prima. Per
// ognuna tipo, formula con le condizioni del contratto, capitale e stato, la linea del tempo
// (con la chiusura stimata nei due scenari), i lavori e il collegamento alla scheda.
import type { Metadata } from "next";
import Link from "next/link";
import type { PosizioneConConti } from "@/app/(interno)/investitori/valori";
import type { Lingua } from "@/lib/formato";
import { richiediUtente, utenteCorrente } from "@/server/contesto";
import { datiArea } from "@/server/moduli/area";
import { IntestazionePagina, PERCORSI_AREA, Pila, Pulsante, type Parametri } from "@/ui";
import { MessaggioFlash } from "@/ui/server";
import { numeriPanoramica, ordinaPartecipazioni, statoArea, tappeOperazione, ultimoAggiornamento, type OperazioneArea } from "../_parti/calcoli";
import { Codice, Fatti, Lavori, NonCollegato, SenzaOperazioni, Tappe } from "../_parti/componenti";
import { aggiornatoAl, descriviLavori, dettaglioContratto, introOperazioni, nomeFormula, nomeStato, nomeTipo } from "../_parti/frasi";
import { testiArea, type TestiArea } from "../_parti/testi";
import stili from "../_parti/area.module.css";

export async function generateMetadata(): Promise<Metadata> {
  const utente = await utenteCorrente();
  return { title: testiArea(utente?.lingua ?? "it").operazioni.titoloPagina };
}

function BloccoOperazione({
  partecipazione,
  operazione,
  t,
  lingua,
}: {
  partecipazione: PosizioneConConti;
  operazione: OperazioneArea | undefined;
  t: TestiArea;
  lingua: Lingua;
}) {
  const pos = partecipazione.posizione;
  const scheda = `${PERCORSI_AREA.operazioni}/${pos.operazioneId}`;
  const tappe = operazione ? tappeOperazione(operazione, partecipazione.stimeInVigore.chiusura) : null;
  const lavori = operazione ? descriviLavori(t, lingua, operazione, "elenco") : null;
  return (
    <li className={stili.operazione}>
      <h2 className={stili.operazioneTitolo}>
        <Link href={scheda} className={stili.link}>
          {pos.operazioneNome}
        </Link>{" "}
        <Codice codice={pos.operazioneCodice} t={t} />
      </h2>
      <Fatti
        t={t}
        lingua={lingua}
        tipo={operazione ? nomeTipo(t, operazione.tipo, operazione.canale) : null}
        formule={[{ nome: nomeFormula(t, pos.formula), dettaglio: dettaglioContratto(pos, lingua) }]}
        capitale={pos.capitale}
        stato={operazione ? nomeStato(t, statoArea(operazione)) : null}
      />
      {tappe ? <Tappe tappe={tappe} t={t} lingua={lingua} compatte /> : null}
      {lavori ? <Lavori lavori={lavori} etichetta={t.operazioni.lavori} etichettaProssima={t.operazioni.prossima} /> : null}
      <div>
        <Pulsante href={scheda} variante="filo" dimensione="piccolo">
          {t.operazioni.apri}
          <span className="solo-lettori"> {pos.operazioneNome}</span>
        </Pulsante>
      </div>
    </li>
  );
}

export default async function PaginaOperazioni({ searchParams }: { searchParams: Promise<Parametri> }) {
  const utente = await richiediUtente({ ruoli: ["investitore"] }, PERCORSI_AREA.operazioni);
  const parametri = await searchParams;
  const lingua = utente.lingua;
  const t = testiArea(lingua);

  const dati = await datiArea(utente);
  if (!dati) return <NonCollegato t={t} titolo={t.operazioni.titolo} />;
  const { partecipazioni, operazioni } = dati;
  if (partecipazioni.length === 0) return <SenzaOperazioni t={t} />;

  const numeri = numeriPanoramica(partecipazioni);
  const aggiornato = ultimoAggiornamento(partecipazioni);
  return (
    <Pila spazio="sezioni">
      <IntestazionePagina
        titolo={t.operazioni.titolo}
        sopratitolo={aggiornato ? aggiornatoAl(t, lingua, aggiornato) : undefined}
        sottotitolo={introOperazioni(t, lingua, numeri.aperte, numeri.chiuse)}
      />
      <MessaggioFlash parametri={parametri} />
      <ol className={stili.operazioni}>
        {ordinaPartecipazioni(partecipazioni, operazioni).map((p) => (
          <BloccoOperazione key={p.posizione.id} partecipazione={p} operazione={operazioni[p.posizione.operazioneId]} t={t} lingua={lingua} />
        ))}
      </ol>
    </Pila>
  );
}
