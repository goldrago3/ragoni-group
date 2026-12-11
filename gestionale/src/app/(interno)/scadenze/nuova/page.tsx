// Una scadenza nuova, scritta a mano: quello che non arriva da solo nello scadenzario (tasse, rate,
// rinnovi, consegne, appuntamenti). Dall'indirizzo si può partire con la data (?data=), il tipo
// (?tipo=) e che cosa riguarda (?legame=operazione:<id>), per esempio dalla scheda di un'operazione.
import type { Metadata } from "next";
import { richiediInterno } from "@/server/contesto";
import { scelteScadenza } from "@/server/moduli/fatture";
import { IntestazionePagina, parametro, type Parametri } from "@/ui";
import { MessaggioFlash } from "@/ui/server";
import { opzioniLegami, opzioniTipi, valoriNuovi } from "../_lib/opzioni";
import { ModuloScadenza } from "../ModuloScadenza";
import stili from "../scadenze.module.css";

export const metadata: Metadata = { title: "Nuova scadenza" };

export default async function PaginaNuovaScadenza({ searchParams }: { searchParams: Promise<Parametri> }) {
  const utente = await richiediInterno();
  const parametri = await searchParams;
  const legami = opzioniLegami(await scelteScadenza(utente));
  const valori = valoriNuovi(
    { data: parametro(parametri, "data"), tipo: parametro(parametri, "tipo"), legame: parametro(parametri, "legame") },
    legami,
  );

  return (
    <>
      <IntestazionePagina
        titolo="Nuova scadenza"
        briciole={[{ etichetta: "Documenti" }, { etichetta: "Scadenzario", href: "/scadenze" }]}
        sottotitolo="Quello che non arriva da solo: tasse, rate, rinnovi, consegne, appuntamenti. Fatture aperte, aste, visite e attività dei cantieri sono già nello scadenzario."
      />
      <div className={stili.pagina}>
        <MessaggioFlash parametri={parametri} />
        <ModuloScadenza valori={valori} tipi={opzioniTipi()} legami={legami} annulla="/scadenze" />
      </div>
    </>
  );
}
