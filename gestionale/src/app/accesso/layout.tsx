// Le pagine dell'accesso: due metà. A sinistra la metà color cementina con il nome e una riga, a
// destra il modulo dentro un pannello bianco; sul telefono la metà colorata diventa una fascia in
// alto e il pannello le sale sopra. Niente menu e nessuna registrazione pubblica: si entra solo
// con un invito dell'amministratore.
import type { Metadata } from "next";
import type { ReactNode } from "react";
import { SegnoMarchio } from "@/ui";
import stili from "./accesso.module.css";

export const metadata: Metadata = { title: "Accesso" };

export default function LayoutAccesso({ children }: { children: ReactNode }) {
  return (
    <div className={stili.pagina}>
      <header className={stili.fascia}>
        <SegnoMarchio className={stili.segno} />
        <p className={`marchio ${stili.marchio}`}>Ragoni Group</p>
        <p className={stili.riga}>Il gestionale di Ragoni Group</p>
      </header>
      <div className={stili.lato}>
        <main id="contenuto" className={stili.colonna}>
          {children}
        </main>
        <footer className={stili.piede}>
          <p>Area riservata. Si entra solo su invito.</p>
          <p lang="en">Restricted area, by invitation only.</p>
        </footer>
      </div>
    </div>
  );
}
