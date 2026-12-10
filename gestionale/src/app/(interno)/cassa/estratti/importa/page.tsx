// Importare un estratto conto: il CSV dell'home banking, letto e mostrato prima di salvare.
import type { Metadata } from "next";
import { richiediInterno } from "@/server/contesto";
import { IntestazionePagina, type Parametri } from "@/ui";
import { MessaggioFlash } from "@/ui/server";
import { ModuloImporta } from "../../_parti/ModuloImporta";
import stili from "../../cassa.module.css";

export const metadata: Metadata = { title: "Importa un estratto conto" };

export default async function PaginaImporta({ searchParams }: { searchParams: Promise<Parametri> }) {
  await richiediInterno();
  const parametri = await searchParams;
  return (
    <>
      <IntestazionePagina
        briciole={[
          { etichetta: "Cassa", href: "/cassa" },
          { etichetta: "Estratti conto", href: "/cassa/estratti" },
        ]}
        titolo="Importa un estratto conto"
        sottotitolo="Prima leggo il file e ti mostro che cosa ho capito: niente si salva finché non premi «Importa»."
      />
      <div className={stili.pagina}>
        <MessaggioFlash parametri={parametri} />
        <details className={stili.formatiBox}>
          <summary className={stili.riassunto}>Quali file vanno bene</summary>
          <ul className={stili.formati}>
            <li>Il CSV scaricato dall&apos;home banking, fino a 4 MB. Non vanno PDF né fogli Excel: in Excel, «Salva con nome» e scegli CSV.</li>
            <li>Campi separati da punto e virgola, virgola o tabulazione: si riconoscono da soli.</li>
            <li>Date come 31/01/2026 o 2026-01-31; importi come 1.234,56 (anche col meno) oppure in due colonne, dare e avere.</li>
            <li>Le righe sopra le intestazioni e quelle che non sono movimenti (saldi, totali) si saltano e si elencano.</li>
          </ul>
        </details>
        <ModuloImporta />
      </div>
    </>
  );
}
