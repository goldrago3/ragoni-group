"use client";
// I filtri dell'area come li vuole la specifica (§6.8 punto 3 e §7): un <form> GET con un
// <fieldset> per filtro e bottoni radio vestiti da testo, la scelta attiva sottolineata di 2 px.
// I radio dello stesso nome fanno da soli quello che chiede la tastiera: Tab entra nel gruppo con
// una fermata sola (non una per scelta) e le frecce si muovono tra le scelte. Ogni scelta porta
// subito all'indirizzo con il filtro (?tipo=interessi&operazione=OP-04), così la vista si salva e
// si manda; senza JavaScript resta un modulo GET normale, con il bottone in <noscript>.
import { useRouter } from "next/navigation";
import { startTransition, useOptimistic } from "react";
import { Pulsante } from "@/ui";
import stili from "./area.module.css";

export interface SceltaFiltro {
  etichetta: string;
  /** Il valore nell'indirizzo; "" per «Tutti» (parametroTra lo legge come nessun filtro). */
  valore: string;
  /** L'indirizzo della pagina con questa scelta e gli altri filtri come sono. */
  href: string;
}

export interface GruppoFiltro {
  /** Il nome del parametro nell'indirizzo: "tipo", "operazione". */
  nome: string;
  titolo: string;
  /** Il valore scelto ora, "" se il filtro non c'è. */
  attivo: string;
  scelte: readonly SceltaFiltro[];
}

export function FiltriScelte({
  azione,
  etichetta,
  gruppi,
  invia,
}: {
  /** La pagina filtrata, senza parametri: PERCORSI_AREA.movimenti. */
  azione: string;
  /** Il nome del modulo per i lettori di schermo, quando i filtri sono più di uno. */
  etichetta?: string;
  gruppi: readonly GruppoFiltro[];
  /** Il bottone per chi non ha JavaScript: «Mostra». */
  invia: string;
}) {
  return (
    <form
      action={azione}
      method="get"
      aria-label={etichetta}
      className={stili.filtri}
      // Con JavaScript ogni scelta porta già al suo indirizzo: Invio su un radio non deve
      // ricaricare la pagina con il modulo inviato (e i parametri vuoti nell'indirizzo).
      onSubmit={(evento) => evento.preventDefault()}
    >
      {gruppi.map((gruppo) => (
        <GruppoScelte key={gruppo.nome} gruppo={gruppo} />
      ))}
      <noscript>
        <Pulsante type="submit" variante="secondario" dimensione="piccolo">
          {invia}
        </Pulsante>
      </noscript>
    </form>
  );
}

function GruppoScelte({ gruppo }: { gruppo: GruppoFiltro }) {
  const router = useRouter();
  // La scelta si vede subito, mentre arriva la pagina filtrata; poi vale quella dell'indirizzo.
  const [scelto, scegli] = useOptimistic(gruppo.attivo);
  return (
    <fieldset className={stili.filtro}>
      <legend className={stili.filtroTitolo}>{gruppo.titolo}</legend>
      <div className={stili.filtroVoci}>
        {gruppo.scelte.map((scelta) => (
          <label key={scelta.valore} className={stili.filtroVoce}>
            <input
              type="radio"
              name={gruppo.nome}
              value={scelta.valore}
              checked={scelto === scelta.valore}
              onChange={() =>
                startTransition(() => {
                  scegli(scelta.valore);
                  // replace e non push: con le frecce si passa da una scelta all'altra, e la
                  // cronologia non deve riempirsi di filtri attraversati.
                  router.replace(scelta.href, { scroll: false });
                })
              }
              className={stili.filtroRadio}
            />
            <span className={stili.filtroTesto}>{scelta.etichetta}</span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}
