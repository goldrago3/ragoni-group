// Nuovo salvadanaio: di una persona (uno per persona), di un'operazione (uno per operazione, con il
// budget) o generale. Dall'indirizzo possono arrivare tipo, persona e operazione già scelti (per
// esempio dall'avviso «Operazioni senza salvadanaio»).
import type { Metadata } from "next";
import { richiediInterno } from "@/server/contesto";
import { opzioniNuovoSalvadanaio } from "@/server/moduli/cassa";
import { IntestazionePagina, parametro, parametroTra, type Parametri } from "@/ui";
import { MessaggioFlash } from "@/ui/server";
import { ModuloNuovoSalvadanaio } from "../../_parti/ModuloSalvadanaio";
import { eUuid, TIPI_SALVADANAIO } from "../../valori";
import stili from "../../cassa.module.css";

export const metadata: Metadata = { title: "Nuovo salvadanaio" };

export default async function PaginaNuovoSalvadanaio({ searchParams }: { searchParams: Promise<Parametri> }) {
  const utente = await richiediInterno();
  const parametri = await searchParams;
  const opzioni = await opzioniNuovoSalvadanaio(utente);
  const persona = parametro(parametri, "persona");
  const operazione = parametro(parametri, "operazione");
  return (
    <>
      <IntestazionePagina
        briciole={[
          { etichetta: "Cassa", href: "/cassa" },
          { etichetta: "Salvadanai", href: "/cassa/salvadanai" },
        ]}
        titolo="Nuovo salvadanaio"
      />
      <div className={stili.pagina}>
        <MessaggioFlash parametri={parametri} />
        <ModuloNuovoSalvadanaio
          persone={opzioni.persone}
          operazioni={opzioni.operazioni}
          iniziali={{
            tipo: parametroTra(parametri, "tipo", TIPI_SALVADANAIO) ?? "",
            persona: eUuid(persona) && opzioni.persone.some((p) => p.id === persona) ? persona : "",
            operazione: eUuid(operazione) && opzioni.operazioni.some((o) => o.id === operazione) ? operazione : "",
          }}
        />
      </div>
    </>
  );
}
