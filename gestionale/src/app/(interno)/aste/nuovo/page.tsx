// Un lotto nuovo con il modulo completo: avviso e immobile, procedura con delegato e custode,
// condizioni dell'asta, visita, come lo seguiamo, max veloce. Di norma entra già tra i lotti vivi;
// dal censimento (?censimento=nuovo) entra tra i nuovi. Per inserire in fretta c'è l'inserimento
// rapido del censimento. Con ?bene=… il lotto va su un immobile che c'è già e non ne ha uno (un
// ML- del mercato libero finito all'asta): il modulo parte dai suoi dati e il codice resta il suo.
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { formatoNumero } from "@/lib/formato";
import { richiediInterno } from "@/server/contesto";
import { contattiDelleAste, immobilePerLotto, parametriDelleAste, type ImmobilePerLotto } from "@/server/moduli/aste";
import { Avviso, IntestazionePagina, parametro, parametroTra, Pulsante, type Parametri } from "@/ui";
import { NomeImmobile } from "../../_parti/NomeImmobile";
import { ModuloLotto } from "../_parti/ModuloLotto";
import { AvvisoParametri } from "../_parti/parti";
import { CENSIMENTI_INIZIALI, type Censimento } from "../_parti/regole";
import stili from "../aste.module.css";

export const metadata: Metadata = { title: "Nuovo lotto" };

/** Un numero scritto come lo scrive una persona («90», «85,5»); vuoto se manca. */
function numero(valore: number | null): string {
  return valore === null ? "" : formatoNumero(valore, { decimali: 2, minimiDecimali: 0 });
}

/** I valori di partenza: quelli dell'immobile, se il lotto va su uno che c'è già. */
function inizialiDa(immobile: ImmobilePerLotto | null, censimento: Censimento): Record<string, string> {
  const lotto = { esperimento: "1", censimento, stato: "da_studiare" };
  if (!immobile) return lotto;
  return {
    ...lotto,
    link: immobile.link ?? "",
    comune: immobile.comune,
    via: immobile.via ?? "",
    civico: immobile.civico ?? "",
    interno: immobile.interno ?? "",
    zona: immobile.zona ?? "",
    mq: numero(immobile.mq),
    occupazione: immobile.occupazione ?? "",
  };
}

export default async function PaginaNuovoLotto({ searchParams }: { searchParams: Promise<Parametri> }) {
  const utente = await richiediInterno();
  const parametri = await searchParams;
  const censimento = parametroTra(parametri, "censimento", CENSIMENTI_INIZIALI, "promosso");
  const beneId = parametro(parametri, "bene");
  const [contatti, conti, immobile] = await Promise.all([
    contattiDelleAste(utente),
    parametriDelleAste(utente),
    beneId ? immobilePerLotto(utente, beneId) : Promise.resolve(null),
  ]);
  if (beneId && !immobile) notFound();
  const zone = conti.maxVeloce ? Object.keys(conti.maxVeloce.uscitePerZona).sort((a, b) => a.localeCompare(b, "it")) : [];
  const annulla = immobile ? `/immobili/${immobile.id}` : censimento === "promosso" ? "/aste" : "/aste/censimento";

  return (
    <>
      <IntestazionePagina
        briciole={
          censimento === "promosso"
            ? [{ etichetta: "Aste", href: "/aste" }]
            : [
                { etichetta: "Aste", href: "/aste" },
                { etichetta: "Censimento", href: "/aste/censimento" },
              ]
        }
        sopratitolo={immobile ? <NomeImmobile beneId={immobile.id} codice={immobile.codice} nome={immobile.nome} /> : undefined}
        titolo={immobile ? "Nuovo lotto su questo immobile" : "Nuovo lotto"}
        sottotitolo={
          immobile
            ? "L'immobile resta lo stesso, con il suo codice: i campi lasciati vuoti non cancellano i suoi dati."
            : "Dall'avviso di vendita: i doppioni si riconoscono dal link, dall'indirizzo e da tribunale, RGE e lotto."
        }
        azioni={
          immobile ? undefined : (
            <Pulsante href="/aste/censimento?rapido=1#inserimento-rapido" variante="secondario">
              Inserimento rapido
            </Pulsante>
          )
        }
      />
      <div className={stili.pagina}>
        {immobile?.lottoId ? (
          <Avviso
            tipo="info"
            titolo={`${immobile.codice} ha già un lotto d'asta`}
            azioni={
              <Pulsante href={`/aste/${immobile.lottoId}`} variante="secondario" dimensione="piccolo">
                Apri il lotto
              </Pulsante>
            }
          >
            Un immobile ha un lotto solo: aggiorna quello, anche per un esperimento nuovo.
          </Avviso>
        ) : (
          <>
            <AvvisoParametri parametri={conti} />
            <ModuloLotto
              lottoId={null}
              iniziali={inizialiDa(immobile, censimento)}
              delegati={contatti.delegati}
              custodi={contatti.custodi}
              zone={zone}
              frazioneMinima={conti.aste?.offertaMinima ?? null}
              statoModificabile
              eAdmin={utente.eAdmin}
              annulla={annulla}
              immobile={immobile ? { id: immobile.id, codice: immobile.codice } : null}
            />
          </>
        )}
      </div>
    </>
  );
}
