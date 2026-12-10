"use client";
// Le foto del sopralluogo, condivise da chi le scatta (il pulsante «Scatta foto» nella fascia in
// basso e la sezione Foto) e da chi deve saperlo (la fine del sopralluogo e il comando principale
// del concluso dicono se ce ne sono ancora in caricamento). Il lavoro lo fa il motore
// (_lib/motore.ts); qui lo si collega al browser, al server e a React. Il motore è della scheda
// del browser, non della pagina (_lib/registro.ts): uscendo dalla pagina le foto continuano a
// salire, tornando si ritrova lo stesso motore. Chiudere la scheda con foto da caricare chiede
// conferma; se la si chiude lo stesso, le foto restano nel telefono e ripartono alla riapertura.
import { useRouter } from "next/navigation";
import { createContext, use, useEffect, useMemo, useState, useSyncExternalStore, type ReactNode } from "react";
import { confermaFotoAzione, preparaFotoAzione } from "../azioni";
import { inviaConAvanzamento, memoriaFoto, riduci } from "../_lib/browser";
import type { FotoInCoda } from "../_lib/coda";
import { MotoreFoto, type ServiziFoto } from "../_lib/motore";
import { motoreDi } from "../_lib/registro";

interface FotoDelSopralluogo {
  coda: readonly FotoInCoda[];
  /** Il telefono dice di avere la rete (se dice di no, di sicuro non c'è). */
  inLinea: boolean;
  motore: MotoreFoto;
}

const Contesto = createContext<FotoDelSopralluogo | null>(null);

const CODA_VUOTA: readonly FotoInCoda[] = [];
const codaSulServer = () => CODA_VUOTA;

function iscriviRete(avvisa: () => void): () => void {
  window.addEventListener("online", avvisa);
  window.addEventListener("offline", avvisa);
  return () => {
    window.removeEventListener("online", avvisa);
    window.removeEventListener("offline", avvisa);
  };
}
const reteAdesso = () => navigator.onLine;
const reteSulServer = () => true;

/** Il browser e il server per il motore: le foto in memoria sono di chi le scatta, per questo sopralluogo. */
function serviziDelBrowser(utenteId: string, sopralluogoId: string, etichetta: string): ServiziFoto {
  return {
    sopralluogoId,
    riduci,
    prepara: preparaFotoAzione,
    invia: inviaConAvanzamento,
    conferma: confermaFotoAzione,
    memoria: memoriaFoto(utenteId, sopralluogoId, etichetta),
    anteprima: (file) => {
      try {
        return URL.createObjectURL(file);
      } catch {
        return null;
      }
    },
    liberaAnteprima: (indirizzo) => URL.revokeObjectURL(indirizzo),
    adesso: () => Date.now(),
    inLinea: () => navigator.onLine,
    dopo: (ms, fn) => {
      const orologio = window.setTimeout(fn, ms);
      return () => window.clearTimeout(orologio);
    },
    nuovaChiave: () => crypto.randomUUID(),
  };
}

export interface FotoSopralluogoProps {
  utenteId: string;
  sopralluogoId: string;
  /** Il codice dell'immobile, per riconoscere le foto rimaste nel telefono. */
  etichetta: string;
  children: ReactNode;
}

/** Avvolge la pagina del sopralluogo: da qui in giù si scattano e si caricano le foto. */
export function FotoSopralluogo({ utenteId, sopralluogoId, etichetta, children }: FotoSopralluogoProps) {
  const router = useRouter();
  // Nel browser il motore della scheda, che sopravvive alla pagina. Sul server uno usa e getta
  // che non parte mai: serve solo a disegnare la pagina con la coda vuota.
  const [motore] = useState(() => {
    const crea = () => new MotoreFoto(serviziDelBrowser(utenteId, sopralluogoId, etichetta));
    return typeof window === "undefined" ? crea() : motoreDi(utenteId, sopralluogoId, crea);
  });
  const coda = useSyncExternalStore(motore.iscrivi, motore.istantanea, codaSulServer);
  const inLinea = useSyncExternalStore(iscriviRete, reteAdesso, reteSulServer);

  // La prima volta il motore riprende le foto rimaste nel telefono e parte; la pagina si collega
  // per rileggere la galleria. Smontandosi si scollega soltanto: il motore va avanti.
  useEffect(() => {
    void motore.avvia();
    return motore.collega(() => router.refresh());
  }, [motore, router]);

  const valore = useMemo(() => ({ coda, inLinea, motore }), [coda, inLinea, motore]);
  return <Contesto value={valore}>{children}</Contesto>;
}

export function useFotoSopralluogo(): FotoDelSopralluogo {
  const valore = use(Contesto);
  if (!valore) throw new Error("useFotoSopralluogo va usato dentro <FotoSopralluogo>.");
  return valore;
}
