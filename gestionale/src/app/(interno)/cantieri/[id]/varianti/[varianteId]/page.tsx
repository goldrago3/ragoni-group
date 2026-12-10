// Una variante: nuova (indirizzo «nuova») o da correggere e decidere. Solo amministratore e
// soci le scrivono; la squadra e il cliente le leggono. Approvata, il suo importo entra nella
// spesa prevista e nel margine.
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { richiediInterno } from "@/server/contesto";
import { impreseOpzioni, leggiVariante, prossimoNumeroVariante } from "@/server/moduli/cantieri";
import { BarraAzioni, Pulsante, Sezione, type Parametri } from "@/ui";
import { MessaggioFlash } from "@/ui/server";
import { inCampo } from "../../../_lib/campi";
import { indirizzoCantiere, NOMI_STATI_VARIANTE, type StatoVariante } from "../../../_lib/nomi";
import { apriCantiere, idDallIndirizzo, oggi } from "../../../_parti/accesso";
import { ModuloVariante } from "../../../_parti/ModuliCantiere";
import { Conferma, Stato } from "../../../_parti/parti";
import { TestaParte } from "../../../_parti/TestaCantiere";
import { decidiVarianteAzione, eliminaVarianteAzione } from "../../../azioni";
import stili from "../../../cantieri.module.css";

export const metadata: Metadata = { title: "Variante" };

/** Le decisioni possibili da ogni stato: si torna indietro con un'altra decisione. */
const DECISIONI: Record<StatoVariante, { decisione: StatoVariante; etichetta: string }[]> = {
  proposta: [
    { decisione: "approvata", etichetta: "Approva la variante" },
    { decisione: "respinta", etichetta: "Respingi" },
  ],
  approvata: [{ decisione: "proposta", etichetta: "Rimetti tra le proposte" }],
  respinta: [{ decisione: "proposta", etichetta: "Rimetti tra le proposte" }],
};

export default async function PaginaVariante({
  params,
  searchParams,
}: {
  params: Promise<{ id: string; varianteId: string }>;
  searchParams: Promise<Parametri>;
}) {
  const utente = await richiediInterno();
  const { id, varianteId } = await params;
  const parametri = await searchParams;
  const aperto = await apriCantiere(utente, id);
  const c = aperto.cantiere;
  const nuova = varianteId === "nuova";
  const [variante, imprese, numero] = await Promise.all([
    nuova ? Promise.resolve(null) : leggiVariante(utente, c.id, idDallIndirizzo(varianteId)),
    impreseOpzioni(utente, c.id),
    nuova ? prossimoNumeroVariante(utente, c.id) : Promise.resolve(0),
  ]);
  if (!nuova && !variante) notFound();
  const elenco = indirizzoCantiere(c.id, "varianti");
  const opzioni = imprese.map((k) => ({ valore: k.id, etichetta: k.nome }));

  return (
    <>
      <TestaParte
        aperto={aperto}
        parte="varianti"
        titolo={variante ? `Variante n. ${variante.numero}` : "Nuova variante"}
        sottotitolo={variante ? <Stato nome={NOMI_STATI_VARIANTE[variante.stato]} /> : undefined}
        azioni={
          variante ? (
            <Conferma
              id="elimina-variante"
              titolo={`Eliminare la variante n. ${variante.numero}?`}
              descrizione="Si toglie dall'elenco e dai conti del cantiere. Se è stata decisa, meglio respingerla: resta la traccia."
              apri={{ etichetta: "Elimina", variante: "secondario" }}
              conferma="Elimina la variante"
              azione={eliminaVarianteAzione}
              campi={{ cantiereId: c.id, varianteId: variante.id }}
            />
          ) : undefined
        }
      />
      <div className={stili.pagina}>
        <MessaggioFlash parametri={parametri} />
        {variante ? (
          <Sezione titolo="Decisione" livello={2} descrizione="Approvata, il suo importo entra nella spesa prevista e nel margine; i giorni spostano i tempi.">
            <BarraAzioni>
              {DECISIONI[variante.stato].map((d) => (
                <form key={d.decisione} action={decidiVarianteAzione}>
                  <input type="hidden" name="cantiereId" value={c.id} />
                  <input type="hidden" name="varianteId" value={variante.id} />
                  <input type="hidden" name="decisione" value={d.decisione} />
                  <input type="hidden" name="data" value={oggi()} />
                  <Pulsante type="submit" variante={d.decisione === "approvata" ? "principale" : "secondario"}>
                    {d.etichetta}
                  </Pulsante>
                </form>
              ))}
            </BarraAzioni>
          </Sezione>
        ) : null}
        <Sezione titolo={variante ? "Dati della variante" : "Che cosa cambia"}>
          <ModuloVariante
            cantiereId={c.id}
            varianteId={variante?.id}
            imprese={opzioni}
            iniziali={
              variante
                ? {
                    numero: String(variante.numero),
                    data: variante.data,
                    descrizione: variante.descrizione,
                    impresaId: variante.impresa_id ?? "",
                    importo: inCampo(variante.importo),
                    giorni: inCampo(variante.giorni),
                    note: variante.note ?? "",
                  }
                : { numero: String(numero), data: oggi() }
            }
            annulla={elenco}
          />
        </Sezione>
      </div>
    </>
  );
}
