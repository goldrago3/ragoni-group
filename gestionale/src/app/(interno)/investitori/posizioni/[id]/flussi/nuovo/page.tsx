// Un flusso nuovo nel calendario di una posizione: versamento, rimborso del capitale, interessi
// (prestito), distribuzione dell'utile e compenso di gestione (quote): solo i tipi della formula.
// Su una posizione firmata si può segnare già fatto, con data e importo veri. ?tipo= lo sceglie.
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { adesso, dataIso } from "@/lib/formato";
import { richiediInterno } from "@/server/contesto";
import { schedaPosizione } from "@/server/moduli/investitori";
import { IntestazionePagina, parametroTra, type Parametri } from "@/ui";
import { ModuloFlusso } from "../../../../flussi/ModuloFlusso";
import { NOMI_FORMULE, TIPI_PER_FORMULA } from "../../../../valori";
import stili from "../../../../investitori.module.css";

export const metadata: Metadata = { title: "Nuovo flusso" };

export default async function PaginaNuovoFlusso({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Parametri> }) {
  const utente = await richiediInterno();
  const { id } = await params;
  const parametri = await searchParams;
  const scheda = await schedaPosizione(utente, id);
  if (!scheda) notFound();
  const p = scheda.posizione;
  const base = `/investitori/posizioni/${p.id}`;
  const tipi = TIPI_PER_FORMULA[p.formula];
  const tipo = parametroTra(parametri, "tipo", tipi);

  return (
    <>
      <IntestazionePagina
        briciole={[
          { etichetta: "Soci e investitori", href: "/investitori" },
          { etichetta: p.contattoNome, href: `/investitori/${p.contattoId}` },
          { etichetta: `Posizione in ${p.operazioneCodice}`, href: base },
        ]}
        titolo="Nuovo flusso"
        sottotitolo={`${p.contattoNome} in ${p.operazioneCodice} · ${NOMI_FORMULE[p.formula]}`}
      />
      <div className={stili.pagina}>
        <ModuloFlusso
          posizioneId={p.id}
          tipi={tipi}
          conFatto={p.stato !== "bozza"}
          oggi={dataIso(adesso())}
          annulla={base}
          iniziali={{ tipo: tipo ?? "" }}
        />
      </div>
    </>
  );
}
