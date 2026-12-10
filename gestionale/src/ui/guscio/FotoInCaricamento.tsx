"use client";
// L'indicatore «N foto in caricamento» del guscio: le foto del sopralluogo che il motore carica
// in sottofondo mentre si è su un'altra pagina del gestionale (il motore vive quanto la scheda
// del browser, src/app/(interno)/sopralluogo/_lib/registro.ts). Un tocco riporta al sopralluogo;
// sulla sua pagina non serve, perché lì c'è l'avanzamento foto per foto.
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useSyncExternalStore } from "react";
import { caricamentiDaMostrare, caricamentiInCorso, caricamentiSulServer, iscriviCaricamenti } from "@/lib/sul-telefono";
import { Icona } from "../icone";
import stili from "./Guscio.module.css";

export function FotoInCaricamento({ utenteId }: { utenteId?: string }) {
  const percorso = usePathname();
  const caricamenti = useSyncExternalStore(iscriviCaricamenti, caricamentiInCorso, caricamentiSulServer);
  const indicatore = utenteId ? caricamentiDaMostrare(caricamenti, percorso, utenteId) : null;
  // Il contenitore c'è sempre, vuoto quando non serve: un'area «status» fa leggere ai lettori di
  // schermo solo i cambi di un elemento che esisteva già.
  return (
    <div role="status" className={stili.caricamenti} data-solo-schermo>
      {indicatore ? (
        <Link href={indicatore.href} className={stili.caricamentiLink}>
          <Icona nome="carica" dimensione={16} />
          {indicatore.testo}
        </Link>
      ) : null}
    </div>
  );
}
