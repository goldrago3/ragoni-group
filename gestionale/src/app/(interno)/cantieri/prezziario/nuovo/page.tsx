// Un prezzo nuovo nel prezziario. Da «Nuovo prezzo» nello storico di una lavorazione (?da=) i
// dati della lavorazione sono già scritti: si cambia solo prezzo e data. Il prezzo di prima
// resta nello storico.
import type { Metadata } from "next";
import { richiediInterno } from "@/server/contesto";
import { impreseOpzioni } from "@/server/moduli/cantieri";
import { leggiPrezzo, opzioniPrezziario } from "@/server/moduli/prezziario";
import { IntestazionePagina, parametro, type Parametri } from "@/ui";
import { MessaggioFlash } from "@/ui/server";
import { indirizzoLavorazione } from "../../_lib/nomi";
import { oggi } from "../../_parti/accesso";
import { ModuloPrezzo } from "../../_parti/ModuloPrezzo";
import stili from "../../cantieri.module.css";

export const metadata: Metadata = { title: "Nuovo prezzo" };

export default async function PaginaNuovoPrezzo({ searchParams }: { searchParams: Promise<Parametri> }) {
  const utente = await richiediInterno();
  const parametri = await searchParams;
  const da = parametro(parametri, "da");
  const [imprese, opzioni, partenza] = await Promise.all([impreseOpzioni(utente, null), opzioniPrezziario(utente), da ? leggiPrezzo(utente, da) : Promise.resolve(null)]);
  const iniziali: Record<string, string> = partenza
    ? {
        lavorazione: partenza.lavorazione,
        categoria: partenza.categoria,
        unitaMisura: partenza.unitaMisura,
        fonte: partenza.fonte,
        impresaId: partenza.impresaId ?? "",
        codiceRegionale: partenza.codiceRegionale ?? "",
        data: oggi(),
      }
    : { fonte: "preventivo", data: oggi() };

  return (
    <>
      <IntestazionePagina
        briciole={[
          { etichetta: "Cantieri", href: "/cantieri" },
          { etichetta: "Prezziario", href: "/cantieri/prezziario" },
        ]}
        titolo={partenza ? `Nuovo prezzo: ${partenza.lavorazione}` : "Nuovo prezzo"}
        sottotitolo="Prezzo unitario IVA esclusa. I prezzi di prima restano nello storico."
      />
      <div className={stili.pagina}>
        <MessaggioFlash parametri={parametri} />
        <ModuloPrezzo
          imprese={imprese.map((k) => ({ valore: k.id, etichetta: k.nome }))}
          categorie={opzioni.categorie}
          iniziali={iniziali}
          annulla={partenza ? indirizzoLavorazione(partenza.chiave) : "/cantieri/prezziario"}
        />
      </div>
    </>
  );
}
