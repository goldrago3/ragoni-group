// La testata di ogni pagina della scheda operazione: codice, stato e nome leggibile, i comandi
// e le schede (Riepilogo, Cassa e soci, Cronoprogramma, Vendite, Ripartizione, Documenti). Il
// comando principale, se la pagina non ne dà un altro, è il passo successivo del percorso.
import Link from "next/link";
import type { ReactNode } from "react";
import type { SchedaOperazione } from "@/server/moduli/operazioni";
import { DataRelativa, EtichettaStato, IntestazionePagina, MenuAzioni, Pulsante, Schede, SeparatoreAzioni, VoceAzione } from "@/ui";
import { comandoPassaggio, NOMI_STATI, NOMI_STRUTTURE, NOMI_TIPI, prossimoPasso, TONI_STATI } from "../valori";
import stili from "../operazioni.module.css";

export type SezioneScheda = "riepilogo" | "cassa" | "cronoprogramma" | "vendite" | "ripartizione" | "documenti";

export function percorsoSezione(id: string, sezione: SezioneScheda): string {
  return sezione === "riepilogo" ? `/operazioni/${id}` : `/operazioni/${id}/${sezione}`;
}

/** Il comando del passo successivo (o il prospetto, a operazione chiusa). */
export function ComandoPasso({ scheda }: { scheda: Pick<SchedaOperazione, "id" | "stato" | "struttura" | "tipo"> }) {
  if (scheda.stato === "chiusa") {
    return (
      <Pulsante href={percorsoSezione(scheda.id, "ripartizione")} icona="documenti">
        Prospetto di ripartizione
      </Pulsante>
    );
  }
  const prossimo = prossimoPasso(scheda.stato, scheda.struttura, scheda.tipo);
  if (!prossimo) return null;
  return (
    <Pulsante href={`/operazioni/${scheda.id}/stato?verso=${prossimo}`} icona="destra">
      {comandoPassaggio(scheda.stato, prossimo)}
    </Pulsante>
  );
}

export function MenuOperazione({ scheda }: { scheda: SchedaOperazione }) {
  return (
    <MenuAzioni>
      <VoceAzione href={`/operazioni/${scheda.id}/modifica`} icona="matita">
        Modifica dati
      </VoceAzione>
      <VoceAzione href={`/operazioni/${scheda.id}/stato`} icona="destra">
        Cambia stato
      </VoceAzione>
      <SeparatoreAzioni />
      <VoceAzione href={`/immobili/${scheda.beneId}`} icona="documenti">
        Scheda dell&apos;immobile {scheda.codice}
      </VoceAzione>
      {scheda.bene.lottoId ? (
        <VoceAzione href={`/aste/${scheda.bene.lottoId}`} icona="aste">
          Lotto d&apos;asta
        </VoceAzione>
      ) : null}
      {scheda.salvadanaioId ? (
        <VoceAzione href={`/cassa?salvadanaio=${scheda.salvadanaioId}`} icona="cassa">
          Libro cassa completo
        </VoceAzione>
      ) : null}
      <VoceAzione href={`/investitori/operazioni/${scheda.id}`} icona="utente">
        Soci e investitori
      </VoceAzione>
    </MenuAzioni>
  );
}

export function Testata({
  scheda,
  sezione,
  oggi,
  azioni,
  azionePrincipale,
}: {
  scheda: SchedaOperazione;
  sezione: SezioneScheda;
  oggi: string;
  /** Comandi secondari; senza, il menu dell'operazione. */
  azioni?: ReactNode;
  /** Il comando principale; senza, il passo successivo; null = nessuno. */
  azionePrincipale?: ReactNode | null;
}) {
  const schede = [
    { etichetta: "Riepilogo", href: percorsoSezione(scheda.id, "riepilogo") },
    { etichetta: "Cassa e soci", href: percorsoSezione(scheda.id, "cassa"), conteggio: scheda.conteggi.posizioni || undefined },
    { etichetta: "Cronoprogramma", href: percorsoSezione(scheda.id, "cronoprogramma"), conteggio: scheda.conteggi.attivita || undefined },
    { etichetta: "Vendite", href: percorsoSezione(scheda.id, "vendite"), conteggio: scheda.conteggi.unita || undefined },
    { etichetta: "Ripartizione", href: percorsoSezione(scheda.id, "ripartizione"), conteggio: scheda.conteggi.ripartizioni || undefined },
    { etichetta: "Documenti", href: percorsoSezione(scheda.id, "documenti"), conteggio: scheda.conteggi.documenti || undefined },
  ];
  const sottotitolo = [
    scheda.tipo ? NOMI_TIPI[scheda.tipo] : "Tipo da scegliere",
    NOMI_STRUTTURE[scheda.struttura],
    scheda.durataPrevistaMesi ? `durata prevista ${scheda.durataPrevistaMesi} mesi` : null,
  ]
    .filter((parte): parte is string => Boolean(parte))
    .join(" · ");

  return (
    <IntestazionePagina
      briciole={[{ etichetta: "Operazioni", href: "/operazioni" }]}
      sopratitolo={
        <>
          {/* Codice e nome sono quelli dell'immobile: il codice porta alla sua scheda, il nome è il titolo. */}
          <Link href={`/immobili/${scheda.beneId}`} className={stili.codice} title="Apri la scheda dell'immobile">
            {scheda.codice}
          </Link>
          <EtichettaStato tono={TONI_STATI[scheda.stato]}>{NOMI_STATI[scheda.stato]}</EtichettaStato>
          {scheda.bene.lottoId ? <EtichettaStato tono="neutro">Da asta</EtichettaStato> : null}
          <span className="grigio">
            Aggiornata <DataRelativa valore={scheda.aggiornatoIl} mostraData={false} oggi={oggi} />
          </span>
        </>
      }
      titolo={scheda.nome}
      sottotitolo={sottotitolo}
      azioni={azioni ?? <MenuOperazione scheda={scheda} />}
      azionePrincipale={azionePrincipale === undefined ? <ComandoPasso scheda={scheda} /> : azionePrincipale}
    >
      <div data-solo-schermo="">
        <Schede schede={schede} attiva={percorsoSezione(scheda.id, sezione)} etichetta={`Sezioni dell'operazione ${scheda.codice}`} />
      </div>
    </IntestazionePagina>
  );
}
