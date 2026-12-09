// Pezzi comuni alle pagine del mercato (Pipeline, Chiamate, Archivio) e alla scheda immobile: il
// contatto con il telefono da toccare, l'email, il menu dei comandi rapidi di una riga, le schede
// che passano da una vista all'altra. Componenti server: i comandi sono moduli con un'azione del
// server. Nome dell'immobile e telefono servono anche agli altri moduli: stanno in _parti.
import Link from "next/link";
import type { ContattoBreve } from "@/server/moduli/mercato";
import { Assente, MenuAzioni, Pulsante, Schede, SeparatoreAzioni, VoceAzione } from "@/ui";
import { Telefono } from "../_parti/Telefono";
import { cambiaStatoAzione, rimettiAzione } from "./azioni";
import { NOMI_STATI, STATI_VIVI, type StatoAnnuncio } from "./valori";
import stili from "./mercato.module.css";

/** L'email come collegamento mailto:, alta quanto un pollice quando si tocca con il dito. */
export function Email({ indirizzo }: { indirizzo: string | null }) {
  if (!indirizzo) return null;
  return (
    <a href={`mailto:${indirizzo}`} className={stili.email}>
      {indirizzo}
    </a>
  );
}

export function ContattoCella({ contatto }: { contatto: ContattoBreve | null }) {
  if (!contatto) return <Assente />;
  return (
    <span className={stili.contatto}>
      <Link href={`/rubrica/${contatto.id}`}>{contatto.nome}</Link>
      {contatto.azienda ? <span className={stili.dettagli}>{contatto.azienda}</span> : null}
      <Telefono numero={contatto.telefono} />
    </span>
  );
}

export type VistaMercato = "/mercato" | "/mercato/chiamate" | "/mercato/archivio";

/** Pipeline, Chiamate, Archivio: tre viste degli stessi annunci, a un tocco l'una dall'altra. */
export function SchedeMercato({ attiva, conteggi }: { attiva: VistaMercato; conteggi: { pipeline: number; chiamate: number; archivio: number } }) {
  return (
    <Schede
      etichetta="Viste del mercato libero"
      attiva={attiva}
      schede={[
        { etichetta: "Pipeline", href: "/mercato", conteggio: conteggi.pipeline },
        { etichetta: "Chiamate", href: "/mercato/chiamate", conteggio: conteggi.chiamate },
        { etichetta: "Archivio", href: "/mercato/archivio", conteggio: conteggi.archivio },
      ]}
    />
  );
}

/**
 * I comandi rapidi di una riga: cambio di stato (un pulsante per stato, tutti nello stesso
 * modulo), archiviazione con il motivo (pagina di conferma), modifica e scheda. Un archiviato
 * torna in Pipeline nello stato a cui eravamo arrivati, oppure in quello che si sceglie (il
 * database toglie motivo e data d'archivio). Dopo il comando si torna a `torna`, con filtri e
 * pagina com'erano.
 */
export function MenuAnnuncio({ beneId, codice, stato, torna }: { beneId: string; codice: string; stato: StatoAnnuncio; torna: string }) {
  const archiviato = stato === "archiviato";
  return (
    <form action={cambiaStatoAzione} className={stili.menuRiga}>
      <input type="hidden" name="bene" value={beneId} />
      <input type="hidden" name="torna" value={torna} />
      <MenuAzioni etichetta={`Comandi per ${codice}`} soloIcona>
        {archiviato ? (
          <>
            <VoceAzione type="submit" formAction={rimettiAzione} icona="sinistra">
              Rimetti in Pipeline
            </VoceAzione>
            <SeparatoreAzioni />
          </>
        ) : null}
        {STATI_VIVI.filter((s) => s !== stato).map((s) => (
          <VoceAzione key={s} type="submit" name="stato" value={s}>
            Passa a «{NOMI_STATI[s]}»
          </VoceAzione>
        ))}
        <SeparatoreAzioni />
        <VoceAzione href={`/immobili/${beneId}/annuncio`} icona="matita">
          Modifica annuncio
        </VoceAzione>
        <VoceAzione href={`/immobili/${beneId}`} icona="destra">
          Apri la scheda
        </VoceAzione>
        {archiviato ? null : (
          <>
            <SeparatoreAzioni />
            <VoceAzione href={`/immobili/${beneId}/archivia?torna=${encodeURIComponent(torna)}`} pericolo>
              Archivia…
            </VoceAzione>
          </>
        )}
      </MenuAzioni>
    </form>
  );
}

/** «Rimetti in Pipeline» come pulsante: torna nello stato a cui eravamo arrivati prima dell'Archivio. */
export function RimettiInPipeline({ beneId, codice, torna }: { beneId: string; codice: string; torna: string }) {
  return (
    <form action={rimettiAzione} className={stili.rimetti}>
      <input type="hidden" name="bene" value={beneId} />
      <input type="hidden" name="torna" value={torna} />
      <Pulsante type="submit" variante="secondario" dimensione="piccolo" icona="sinistra">
        Rimetti in Pipeline<span className="solo-lettori"> {codice}</span>
      </Pulsante>
    </form>
  );
}
