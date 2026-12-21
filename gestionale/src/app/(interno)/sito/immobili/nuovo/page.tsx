// Un immobile nuovo nella vetrina del sito: nasce in bozza, online quando lo si spunta.
import type { Metadata } from "next";
import { richiediInterno } from "@/server/contesto";
import { IntestazionePagina } from "@/ui";
import { ModuloImmobileSito } from "../../ModuloVetrina";
import stili from "../../sito.module.css";

export const metadata: Metadata = { title: "Nuovo immobile sul sito" };

export default async function PaginaNuovoImmobileSito() {
  await richiediInterno();
  return (
    <>
      <IntestazionePagina titolo="Nuovo immobile sul sito" briciole={[{ etichetta: "Sito" }, { etichetta: "Immobili", href: "/sito/immobili" }]} />
      <div className={stili.pagina}>
        <ModuloImmobileSito valori={{}} annulla="/sito/immobili" />
      </div>
    </>
  );
}
