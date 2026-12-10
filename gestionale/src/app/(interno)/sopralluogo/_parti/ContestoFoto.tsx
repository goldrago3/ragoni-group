"use client";
// Le foto del sopralluogo, condivise da chi le scatta (il pulsante «Scatta foto» nella fascia in
// basso e la sezione Foto) e da chi deve saperlo (la fine del sopralluogo avvisa se ce ne sono
// ancora in caricamento). Il lavoro lo fa il motore (_lib/motore.ts); qui lo si collega al
// browser, al server e a React. Finché ci sono foto da caricare, chiudere la pagina chiede
// conferma; se la si chiude lo stesso, le foto restano nel telefono e ripartono alla riapertura.
import { useRouter } from "next/navigation";
import { createContext, use, useEffect, useMemo, useState, useSyncExternalStore, type ReactNode } from "react";
import { confermaFotoAzione, preparaFotoAzione } from "../azioni";
import { inviaConAvanzamento, memoriaFoto, riduci } from "../_lib/browser";
import { conteggi, type FotoInCoda } from "../_lib/coda";
import { MotoreFoto, type ServiziFoto } from "../_lib/motore";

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

/** Il browser e il server per il motore. */
function serviziDelBrowser(sopralluogoId: string, aggiornaPagina: () => void): ServiziFoto {
  return {
    sopralluogoId,
    riduci,
    prepara: preparaFotoAzione,
    invia: inviaConAvanzamento,
    conferma: confermaFotoAzione,
    memoria: memoriaFoto(sopralluogoId),
    anteprima: (file) => {
      try {
        return URL.createObjectURL(file);
      } catch {
        return null;
      }
    },
    liberaAnteprima: (indirizzo) => URL.revokeObjectURL(indirizzo),
    aggiornaPagina,
    adesso: () => Date.now(),
    inLinea: () => navigator.onLine,
    dopo: (ms, fn) => {
      const orologio = window.setTimeout(fn, ms);
      return () => window.clearTimeout(orologio);
    },
    nuovaChiave: () => crypto.randomUUID(),
  };
}

/** Avvolge la pagina del sopralluogo: da qui in giù si scattano e si caricano le foto. */
export function FotoSopralluogo({ sopralluogoId, children }: { sopralluogoId: string; children: ReactNode }) {
  const router = useRouter();
  const [motore] = useState(() => new MotoreFoto(serviziDelBrowser(sopralluogoId, () => router.refresh())));
  const coda = useSyncExternalStore(motore.iscrivi, motore.istantanea, codaSulServer);
  const inLinea = useSyncExternalStore(iscriviRete, reteAdesso, reteSulServer);
  const inSospeso = conteggi(coda).daCaricare > 0;

  useEffect(() => {
    void motore.avvia();
    return () => motore.ferma();
  }, [motore]);

  // La rete è tornata: le foto che aspettavano partono subito.
  useEffect(() => {
    if (inLinea) motore.riprendi();
  }, [inLinea, motore]);

  // Chiudere o ricaricare la pagina con foto ancora da caricare chiede conferma.
  useEffect(() => {
    if (!inSospeso) return;
    const avvisa = (evento: BeforeUnloadEvent) => evento.preventDefault();
    window.addEventListener("beforeunload", avvisa);
    return () => window.removeEventListener("beforeunload", avvisa);
  }, [inSospeso]);

  const valore = useMemo(() => ({ coda, inLinea, motore }), [coda, inLinea, motore]);
  return <Contesto value={valore}>{children}</Contesto>;
}

export function useFotoSopralluogo(): FotoDelSopralluogo {
  const valore = use(Contesto);
  if (!valore) throw new Error("useFotoSopralluogo va usato dentro <FotoSopralluogo>.");
  return valore;
}
