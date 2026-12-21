// Un progetto nuovo nella vetrina del sito: nasce in bozza, online quando lo si spunta.
import type { Metadata } from "next";
import { richiediInterno } from "@/server/contesto";
import { IntestazionePagina } from "@/ui";
import { ModuloProgettoSito } from "../../ModuloVetrina";
import stili from "../../sito.module.css";

export const metadata: Metadata = { title: "Nuovo progetto sul sito" };

export default async function PaginaNuovoProgettoSito() {
  await richiediInterno();
  return (
    <>
      <IntestazionePagina titolo="Nuovo progetto sul sito" briciole={[{ etichetta: "Sito" }, { etichetta: "Progetti", href: "/sito/progetti" }]} />
      <div className={stili.pagina}>
        <ModuloProgettoSito valori={{ anno: String(new Date().getFullYear()) }} annulla="/sito/progetti" />
      </div>
    </>
  );
}
