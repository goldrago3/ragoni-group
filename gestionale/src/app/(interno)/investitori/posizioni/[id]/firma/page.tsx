// La firma di una posizione in bozza: la data e la stima all'avvio, tutte le voci della formula,
// ognuna con peggiore e target. Si propone quello che dice già il contratto (prestito: interessi
// del piano, capitale, mese della scadenza, durata); utile e date di una quota li scrive chi
// firma. Dopo la firma la posizione è attiva, la persona la vede e la stima all'avvio non cambia.
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { adesso, dataIso } from "@/lib/formato";
import { richiediInterno } from "@/server/contesto";
import { schedaPosizione } from "@/server/moduli/investitori";
import { Avviso, Dato, ElencoDati, Importo, IntestazionePagina, Pulsante, Riquadro } from "@/ui";
import { ModuloStime } from "../../ModuloStime";
import { NomeOperazione } from "../../../parti";
import { dettaglioFormula, NOMI_FORMULE, stimeInVigore, stimeSuggerite, valoriModuloStime, VOCI_PER_FORMULA } from "../../../valori";
import stili from "../../../investitori.module.css";

export const metadata: Metadata = { title: "Firma della posizione" };

export default async function PaginaFirma({ params }: { params: Promise<{ id: string }> }) {
  const utente = await richiediInterno();
  const { id } = await params;
  const scheda = await schedaPosizione(utente, id);
  if (!scheda) notFound();
  const p = scheda.posizione;
  const base = `/investitori/posizioni/${p.id}`;
  const oggi = dataIso(adesso());
  const voci = VOCI_PER_FORMULA[p.formula];
  // Stime già scritte sulla bozza (rare) vincono su quelle proposte dal contratto.
  const sorgente = { ...stimeSuggerite(p, scheda.pianoPosizione), ...stimeInVigore(scheda.stime) };

  return (
    <>
      <IntestazionePagina
        briciole={[
          { etichetta: "Soci e investitori", href: "/investitori" },
          { etichetta: p.contattoNome, href: `/investitori/${p.contattoId}` },
          { etichetta: `Posizione in ${p.operazioneCodice}`, href: base },
        ]}
        titolo="Firma la posizione"
        sottotitolo={`${p.contattoNome} in ${p.operazioneCodice} · ${NOMI_FORMULE[p.formula]}`}
      />
      <div className={stili.pagina}>
        {p.stato !== "bozza" ? (
          <Avviso
            tipo="info"
            titolo="Questa posizione è già firmata"
            azioni={
              <Pulsante href={`${base}/stime`} variante="secondario">
                Aggiorna le stime
              </Pulsante>
            }
          >
            La stima all&apos;avvio è quella scritta alla firma e non cambia più. A ogni rendiconto si aggiornano le stime in vigore.
          </Avviso>
        ) : (
          <>
            <Riquadro titolo="Che cosa si firma" className={stili.riassunto}>
              <ElencoDati colonne={2} etichetta="La posizione da firmare">
                <Dato termine="Persona">{p.contattoNome}</Dato>
                <Dato termine="Operazione">
                  <NomeOperazione id={p.operazioneId} codice={p.operazioneCodice} nome={p.operazioneNome} />
                </Dato>
                <Dato termine="Formula" nota={dettaglioFormula(p)}>
                  {NOMI_FORMULE[p.formula]}
                </Dato>
                <Dato termine="Capitale" numero>
                  <Importo valore={p.capitale} decimali={2} />
                </Dato>
              </ElencoDati>
              <p className={stili.legenda}>
                Con la firma la posizione diventa attiva e, se la persona ha l&apos;accesso all&apos;area riservata, la vede con queste
                stime all&apos;avvio. Sono stime, non promesse: le scriviamo con prudenza, il peggiore davvero peggiore.
              </p>
            </Riquadro>
            {scheda.pianoPosizione.motivo && p.formula === "prestito" ? (
              <Avviso tipo="attenzione" titolo="Il piano del prestito non c'è ancora">
                {scheda.pianoPosizione.motivo} Le stime si possono scrivere a mano, ma conviene completare prima le condizioni.
              </Avviso>
            ) : null}
            <ModuloStime
              modo="firma"
              posizioneId={p.id}
              formula={p.formula}
              voci={voci}
              iniziali={{ data: oggi, ...valoriModuloStime(voci, sorgente) }}
              oggi={oggi}
              annulla={base}
            />
          </>
        )}
      </div>
    </>
  );
}
