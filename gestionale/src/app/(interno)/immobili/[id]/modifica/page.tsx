// «Dati dell'immobile»: il modulo per correggere indirizzo, superfici, catasto, occupazione, link,
// offerta max e prezzo limite. I doppioni (stesso indirizzo o stesso link) si controllano al
// salvataggio, come quando l'immobile entra in Pipeline.
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { formatoNumero } from "@/lib/formato";
import { richiediInterno } from "@/server/contesto";
import { leggiBene } from "@/server/moduli/immobili";
import { IntestazionePagina } from "@/ui";
import { eUuid } from "../../valori";
import { ModuloImmobile } from "./ModuloImmobile";

export const metadata: Metadata = { title: "Dati dell'immobile" };

/** Un numero scritto come lo scrive una persona («90», «85,5», «210.000»); vuoto se manca. */
function numero(valore: number | null): string {
  return valore === null ? "" : formatoNumero(valore, { decimali: 2, minimiDecimali: 0 });
}

export default async function PaginaModificaImmobile({ params }: { params: Promise<{ id: string }> }) {
  const utente = await richiediInterno();
  const { id } = await params;
  if (!eUuid(id)) notFound();
  const bene = await leggiBene(utente, id);
  if (!bene) notFound();

  const iniziali: Record<string, string> = {
    comune: bene.comune,
    via: bene.via ?? "",
    civico: bene.civico ?? "",
    interno: bene.interno ?? "",
    zona: bene.zona ?? "",
    provincia: bene.provincia ?? "",
    cap: bene.cap ?? "",
    tipologia: bene.tipologia ?? "",
    piano: bene.piano ?? "",
    unitaIniziali: numero(bene.unitaIniziali),
    mqCommerciali: numero(bene.mqCommerciali),
    mqNetti: numero(bene.mqNetti),
    mqLordi: numero(bene.mqLordi),
    mqBalconi: numero(bene.mqBalconi),
    mqGiardino: numero(bene.mqGiardino),
    occupazione: bene.occupazione ?? "",
    foglio: bene.foglio ?? "",
    particella: bene.particella ?? "",
    subalterno: bene.subalterno ?? "",
    categoriaCatastale: bene.categoriaCatastale ?? "",
    rendita: numero(bene.rendita),
    link: bene.link ?? "",
    offertaMax: numero(bene.offertaMax),
    prezzoLimite: numero(bene.prezzoLimite),
  };

  return (
    <>
      <IntestazionePagina
        briciole={[{ etichetta: "Immobili" }, { etichetta: bene.codice, href: `/immobili/${id}` }]}
        titolo="Dati dell'immobile"
        sottotitolo={`${bene.codice} · ${bene.nome}`}
      />
      <ModuloImmobile beneId={id} iniziali={iniziali} />
    </>
  );
}
