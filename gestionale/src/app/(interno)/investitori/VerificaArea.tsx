// La verifica incrociata dell'area riservata, vista da chi lavora in Ragoni. Nella panoramica
// l'investitore legge il capitale investito oggi, calcolato dai movimenti registrati; la specifica
// (design/area-investitori/SPEC.md §3.2) chiede che torni anche con il versato meno il rimborsato e
// con il capitale dei contratti aperti. Se non torna l'investitore vede una cifra che non
// corrisponde ai suoi contratti: l'avviso sta nella sua scheda interna, mai nella sua area, e dice
// le tre cifre perché si trovi il movimento che manca.
import type { NumeriPanoramica } from "@/app/area/_parti/calcoli";
import { Avviso, Importo } from "@/ui";

export function VerificaArea({ numeri }: { numeri: Pick<NumeriPanoramica, "investitoOggi" | "verifica"> }) {
  const { verifica } = numeri;
  if (verifica.torna) return null;
  return (
    <Avviso tipo="attenzione" titolo="Nella sua area i conti non tornano">
      <p>
        Capitale investito oggi, come lo legge nella panoramica: <Importo valore={numeri.investitoOggi} decimali={0} />. Versato meno rimborsato:{" "}
        <Importo valore={verifica.daMovimenti} decimali={0} />. Capitale dei contratti aperti: <Importo valore={verifica.daContratti} decimali={0} />.
      </p>
      <p>
        Di solito manca un movimento: un versamento o un rimborso non segnato come fatto. Oppure in un&apos;operazione chiusa una parte del
        capitale non è tornata.
      </p>
    </Avviso>
  );
}
