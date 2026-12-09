// Pezzi comuni alle pagine di soci e investitori: nome dell'operazione e della persona, stato di
// posizioni e flussi, valore di una stima, rendimento di UNA posizione, le schede che passano da
// una vista all'altra, il comando rapido «Pagato oggi». Componenti server: i comandi sono moduli
// con un'azione del server.
import Link from "next/link";
import { Assente, Data, EtichettaStato, Importo, Percentuale, Pulsante, Schede, type Tono } from "@/ui";
import { segnaFattoOggiAzione } from "./azioni";
import {
  annualizzatoDaMostrare,
  comandoFatto,
  DESCRIZIONE_VOCI,
  NOMI_STATI_POSIZIONE,
  nomeStatoFlusso,
  rendimentoDaMostrare,
  statoFlusso,
  type Flusso,
  type PosizioneConConti,
  type StatoFlusso,
  type StatoPosizione,
  type VoceStima,
} from "./valori";
import parti from "../_parti/parti.module.css";
import stili from "./investitori.module.css";

/**
 * Codice e nome dell'operazione, uguali in tutto il gestionale: il codice porta alla scheda
 * dell'operazione. Dentro una riga che è già un collegamento si passa collegamento={false}.
 */
export function NomeOperazione({ id, codice, nome, collegamento = true }: { id: string; codice: string; nome: string; collegamento?: boolean }) {
  return (
    <span className={parti.immobile}>
      {collegamento ? (
        <Link href={`/operazioni/${id}`} className={parti.immobileCodice}>
          {codice}
        </Link>
      ) : (
        <span className={parti.immobileCodice}>{codice}</span>
      )}
      <span className={parti.immobileNome}>{nome}</span>
    </span>
  );
}

/** Il nome della persona, che porta alla sua vista di gruppo; sotto, un dettaglio (categorie, formula). */
export function NomePersona({
  id,
  nome,
  dettaglio,
  collegamento = true,
}: {
  id: string;
  nome: string;
  dettaglio?: string | null;
  collegamento?: boolean;
}) {
  return (
    <span className={stili.persona}>
      {collegamento ? <Link href={`/investitori/${id}`}>{nome}</Link> : <span>{nome}</span>}
      {dettaglio ? <span className={stili.dettagli}>{dettaglio}</span> : null}
    </span>
  );
}

const TONI_POSIZIONE: Record<StatoPosizione, Tono> = {
  bozza: "attenzione",
  attiva: "positivo",
  rimborsata: "neutro",
  chiusa: "spento",
};

export function EtichettaPosizione({ stato }: { stato: StatoPosizione }) {
  return <EtichettaStato tono={TONI_POSIZIONE[stato]}>{NOMI_STATI_POSIZIONE[stato]}</EtichettaStato>;
}

const TONI_FLUSSO: Record<StatoFlusso, Tono> = {
  fatto: "positivo",
  scaduto: "negativo",
  in_scadenza: "attenzione",
  previsto: "neutro",
};

/** Ricevuto, pagato o trattenuto; da fare, in scadenza (7 giorni) o scaduto. */
export function EtichettaFlusso({ flusso, oggi }: { flusso: Pick<Flusso, "tipo" | "dataEffettiva" | "dataPrevista">; oggi: string }) {
  const stato = statoFlusso(flusso, oggi);
  return <EtichettaStato tono={TONI_FLUSSO[stato]}>{nomeStatoFlusso(flusso.tipo, stato)}</EtichettaStato>;
}

/** Il valore di una stima nel suo tipo: importo in euro, mese e anno, durata in mesi. */
export function ValoreStima({ voce, valore }: { voce: VoceStima; valore: string | null | undefined }) {
  if (valore === null || valore === undefined || valore === "") return <Assente />;
  const tipo = DESCRIZIONE_VOCI[voce].tipo;
  if (tipo === "euro") {
    const numero = Number(valore);
    return <Importo valore={numero} decimali={Number.isInteger(numero) ? 0 : 2} />;
  }
  if (tipo === "mese") return /^\d{4}-\d{2}$/.test(valore) ? <Data valore={`${valore}-01`} formato="mese" /> : <>{valore}</>;
  return <>{valore === "1" ? "1 mese" : `${valore} mesi`}</>;
}

/**
 * Il rendimento di UNA posizione (mai di più posizioni insieme): quello realizzato a posizione
 * conclusa, quello del contratto (prestito senza stime) o quello stimato nei due scenari.
 * Rendimento sul capitale e, sotto, quanto fa in un anno: per il contratto il suo tasso annuo,
 * com'è scritto; per il realizzato l'annualizzato, solo da tre mesi in su (annualizzatoDaMostrare,
 * lo stesso numero della scheda della posizione).
 */
export function RendimentoCella({ posizione }: { posizione: Pick<PosizioneConConti, "rendiconto" | "previsione"> }) {
  const rendimento = rendimentoDaMostrare(posizione);
  if (!rendimento) return <Assente />;
  if (rendimento.tipo === "stima") {
    return (
      <span className={stili.rendimento}>
        <span>
          <Percentuale frazione={rendimento.peggiore.rendimento} decimali={1} /> / <Percentuale frazione={rendimento.target.rendimento} decimali={1} />
        </span>
        <span className={stili.dettagli}>stima: peggiore / target</span>
      </span>
    );
  }
  const { valore } = rendimento;
  if (rendimento.tipo === "contratto") {
    const tasso = posizione.rendiconto.tassoContrattuale ?? valore.tassoAnnuoSemplice;
    return (
      <span className={stili.rendimento}>
        <Percentuale frazione={valore.rendimento} decimali={1} />
        <span className={stili.dettagli}>
          {tasso !== null ? (
            <>
              <Percentuale frazione={tasso} decimali={2} minimiDecimali={0} /> annuo,{" "}
            </>
          ) : null}
          da contratto
        </span>
      </span>
    );
  }
  const annualizzato = annualizzatoDaMostrare(valore, posizione.rendiconto.mesi);
  return (
    <span className={stili.rendimento}>
      <Percentuale frazione={valore.rendimento} decimali={1} />
      <span className={stili.dettagli}>
        {annualizzato !== null ? (
          <>
            <Percentuale frazione={annualizzato} decimali={1} /> annualizzato,{" "}
          </>
        ) : null}
        realizzato
      </span>
    </span>
  );
}

export type VistaInvestitori = "/investitori" | "/investitori/operazioni" | "/investitori/calendario";

/** Persone, Per operazione, Calendario: tre viste degli stessi numeri, a un tocco l'una dall'altra. */
export function SchedeInvestitori({ attiva, conteggi }: { attiva: VistaInvestitori; conteggi?: { persone?: number; operazioni?: number; scaduti?: number } }) {
  return (
    <Schede
      etichetta="Viste di soci e investitori"
      attiva={attiva}
      schede={[
        { etichetta: "Persone", href: "/investitori", conteggio: conteggi?.persone },
        { etichetta: "Per operazione", href: "/investitori/operazioni", conteggio: conteggi?.operazioni },
        { etichetta: "Calendario", href: "/investitori/calendario", conteggio: conteggi?.scaduti },
      ]}
    />
  );
}

/**
 * I comandi di un flusso in una riga: «Pagato oggi» (o Ricevuto, Trattenuto) con l'importo previsto
 * quando è da fare e la posizione è firmata; «Apri» porta al flusso (data e importo veri, modifica,
 * annullamento). Dopo il comando rapido si torna a `torna`.
 */
export function ComandiFlusso({ flusso, firmata, torna, descrizione }: { flusso: Flusso; firmata: boolean; torna: string; descrizione: string }) {
  const daFare = flusso.dataEffettiva === null;
  return (
    <span className={stili.comandiRiga}>
      {firmata && daFare ? (
        <form action={segnaFattoOggiAzione}>
          <input type="hidden" name="id" value={flusso.id} />
          <input type="hidden" name="torna" value={torna} />
          <Pulsante type="submit" variante="secondario" dimensione="piccolo">
            {comandoFatto(flusso.tipo)} oggi<span className="solo-lettori">: {descrizione}</span>
          </Pulsante>
        </form>
      ) : null}
      <Pulsante href={`/investitori/flussi/${flusso.id}`} variante="filo" dimensione="piccolo">
        Apri<span className="solo-lettori"> {descrizione}</span>
      </Pulsante>
    </span>
  );
}
