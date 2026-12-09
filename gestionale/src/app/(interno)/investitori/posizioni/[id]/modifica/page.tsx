// Modifica le condizioni di una posizione: formula, capitale, tasso o quota, compenso, inizio e
// durata, contratto, note. Persona e operazione restano quelle. Stime e flussi non cambiano da
// qui: si aggiornano dalla scheda.
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { formatoData } from "@/lib/formato";
import { richiediInterno } from "@/server/contesto";
import { contrattiPossibili, schedaPosizione } from "@/server/moduli/investitori";
import { IntestazionePagina } from "@/ui";
import { ModuloPosizione } from "../../ModuloPosizione";
import { mesiInteriTra, valoriModuloPosizione } from "../../../valori";
import stili from "../../../investitori.module.css";

export const metadata: Metadata = { title: "Modifica posizione" };

export default async function PaginaModificaPosizione({ params }: { params: Promise<{ id: string }> }) {
  const utente = await richiediInterno();
  const { id } = await params;
  const scheda = await schedaPosizione(utente, id);
  if (!scheda) notFound();
  const p = scheda.posizione;
  const contratti = await contrattiPossibili(utente, p.contattoId, p.operazioneId);
  const opzioniContratti = contratti.map((c) => ({ valore: c.id, etichetta: c.data ? `${c.titolo} (${formatoData(c.data)})` : c.titolo }));
  // Il contratto già collegato resta tra le scelte anche se non è più tra quelli della persona o dell'operazione.
  if (scheda.contratto && !contratti.some((c) => c.id === scheda.contratto?.id)) {
    opzioniContratti.unshift({ valore: scheda.contratto.id, etichetta: scheda.contratto.titolo });
  }
  const scadenzaStorta = p.dataInizio && p.scadenza && mesiInteriTra(p.dataInizio, p.scadenza) === null;
  const base = `/investitori/posizioni/${p.id}`;

  return (
    <>
      <IntestazionePagina
        briciole={[
          { etichetta: "Soci e investitori", href: "/investitori" },
          { etichetta: p.contattoNome, href: `/investitori/${p.contattoId}` },
          { etichetta: `Posizione in ${p.operazioneCodice}`, href: base },
        ]}
        titolo="Modifica le condizioni"
        sottotitolo={`${p.contattoNome} in ${p.operazioneCodice} · ${p.operazioneNome}`}
      />
      <div className={stili.pagina}>
        <ModuloPosizione
          posizioneId={p.id}
          persone={[]}
          operazioni={[]}
          contratti={opzioniContratti}
          fisse={{
            persona: p.contattoNome,
            operazione: `${p.operazioneCodice} · ${p.operazioneNome}`,
            formula: p.stato === "bozza" ? undefined : p.formula,
          }}
          iniziali={valoriModuloPosizione(p)}
          annulla={base}
          avviso={
            scadenzaStorta && p.scadenza
              ? `La scadenza registrata (${formatoData(p.scadenza)}) non cade a mesi interi dalla data di inizio: scrivi la durata in mesi per ricalcolarla. Se lasci la durata vuota, la scadenza si toglie.`
              : null
          }
        />
      </div>
    </>
  );
}
