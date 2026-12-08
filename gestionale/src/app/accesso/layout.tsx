// Le pagine dell'accesso: marchio, una colonna, niente menu. Nessuna registrazione pubblica:
// si entra solo con un invito dell'amministratore.
import type { Metadata } from "next";
import type { ReactNode } from "react";
import stili from "./accesso.module.css";

export const metadata: Metadata = { title: "Accesso" };

export default function LayoutAccesso({ children }: { children: ReactNode }) {
  return (
    <div className={stili.pagina}>
      <main id="contenuto" className={stili.colonna}>
        <p className={`marchio ${stili.marchio}`}>
          RAGONI GROUP
          <span className={stili.sottomarchio}>Gestionale</span>
        </p>
        {children}
      </main>
      <footer className={stili.piede}>
        Area riservata. Si entra solo su invito.
        <br />
        Restricted area, by invitation only.
      </footer>
    </div>
  );
}
