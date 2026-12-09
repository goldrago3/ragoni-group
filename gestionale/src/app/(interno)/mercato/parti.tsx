// Pezzi comuni alle pagine del mercato (Pipeline, Chiamate, Archivio) e alla scheda immobile:
// il nome dell'immobile con il codice, il contatto con il telefono da toccare, il menu dei comandi
// rapidi di una riga. Componenti server: i comandi sono moduli con un'azione del server.
import Link from "next/link";
import type { ContattoBreve } from "@/server/moduli/mercato";
import { Assente, MenuAzioni, SeparatoreAzioni, VoceAzione } from "@/ui";
import { cambiaStatoAzione, rimettiAzione } from "./azioni";
import { collegamentoTelefono, NOMI_STATI, STATI_VIVI, type StatoAnnuncio } from "./valori";
import stili from "./mercato.module.css";

/** «ML-031 · Città Esempio - Via delle Prove 1 (Centro)»: il codice è il collegamento alla scheda. */
export function NomeImmobile({ beneId, codice, nome, collegamento = true }: { beneId: string; codice: string; nome: string; collegamento?: boolean }) {
  return (
    <span className={stili.immobile}>
      {collegamento ? (
        <Link href={`/immobili/${beneId}`} className={stili.codice}>
          {codice}
        </Link>
      ) : (
        <span className={stili.codice}>{codice}</span>
      )}
      <span className={stili.nome}>{nome}</span>
    </span>
  );
}

/** Il telefono come collegamento tel: (si chiama con un tocco); il numero scritto se non si può. */
export function Telefono({ numero, grande = false }: { numero: string | null; grande?: boolean }) {
  if (!numero) return null;
  const collegamento = collegamentoTelefono(numero);
  if (!collegamento) return <span className="cifre">{numero}</span>;
  return (
    <a href={collegamento} className={grande ? stili.telefonoGrande : stili.telefono}>
      <span className="solo-lettori">Chiama </span>
      <span className="cifre">{numero}</span>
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

/**
 * I comandi rapidi di una riga: cambio di stato (un pulsante per stato, tutti nello stesso
 * modulo), archiviazione con il motivo (pagina di conferma), modifica e scheda. Dopo il comando
 * si torna a `torna`, con filtri e pagina com'erano.
 */
export function MenuAnnuncio({ beneId, codice, stato, torna }: { beneId: string; codice: string; stato: StatoAnnuncio; torna: string }) {
  const archiviato = stato === "archiviato";
  return (
    <form action={cambiaStatoAzione} className={stili.menuRiga}>
      <input type="hidden" name="bene" value={beneId} />
      <input type="hidden" name="torna" value={torna} />
      <MenuAzioni etichetta={`Comandi per ${codice}`} soloIcona>
        {archiviato ? (
          <VoceAzione type="submit" formAction={rimettiAzione} icona="sinistra">
            Rimetti in Pipeline
          </VoceAzione>
        ) : (
          STATI_VIVI.filter((s) => s !== stato).map((s) => (
            <VoceAzione key={s} type="submit" name="stato" value={s}>
              Passa a «{NOMI_STATI[s]}»
            </VoceAzione>
          ))
        )}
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
