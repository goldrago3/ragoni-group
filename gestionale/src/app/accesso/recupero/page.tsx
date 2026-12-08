// Password dimenticata: un link per email, valido per poco e una volta sola.
import type { Metadata } from "next";
import Link from "next/link";
import { ModuloRecupero } from "./ModuloRecupero";
import stili from "../accesso.module.css";

export const metadata: Metadata = { title: "Password dimenticata" };

export default function PaginaRecupero() {
  return (
    <>
      <div className={stili.testa}>
        <h1 className="titolo-1">Password dimenticata</h1>
        <p>
          Scrivi l&apos;email con cui entri: ti mandiamo un link per sceglierne una nuova. Se hai la seconda verifica attiva, ti servirà
          anche il telefono.
        </p>
      </div>
      <ModuloRecupero />
      <div className={stili.collegamenti}>
        <Link href="/accesso">Torna all&apos;accesso</Link>
      </div>
    </>
  );
}
