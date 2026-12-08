// PAGINA MODELLO: modulo lungo diviso in gruppi, con errori dal server e comandi fissi in fondo.
// Da copiare per gli inserimenti dei moduli. La pagina è un componente server; il modulo è client
// solo per useActionState (ModuloImmobile.tsx); il controllo dei dati è nell'azione (azioni.ts).
import type { Metadata } from "next";
import { IntestazionePagina } from "@/ui";
import { ZONE } from "../../dati";
import { soloKit } from "../../guardia";
import { ModuloImmobile } from "./ModuloImmobile";

export const metadata: Metadata = { title: "Nuovo immobile" };

export default function PaginaNuovoImmobile() {
  soloKit();
  return (
    <>
      <IntestazionePagina
        briciole={[
          { etichetta: "Mercato libero", href: "/kit/pipeline" },
          { etichetta: "Pipeline", href: "/kit/pipeline" },
        ]}
        titolo="Nuovo immobile"
        sottotitolo="Bastano indirizzo, zona, tipologia, superficie e prezzo: il resto si completa dopo il sopralluogo."
      />
      <ModuloImmobile zone={ZONE.map((zona) => ({ valore: zona, etichetta: zona }))} />
    </>
  );
}
