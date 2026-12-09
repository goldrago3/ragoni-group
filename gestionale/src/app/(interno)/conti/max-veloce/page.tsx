// Max veloce da annuncio (/conti/max-veloce): offerta max e prezzo limite in un minuto, da mq e
// zona. Tutti i numeri della formula vengono dai parametri in vigore (gruppi max_veloce e
// calcolo), mai dal codice. Con ?bene=ID il modulo parte dai dati dell'immobile.
import type { Metadata } from "next";
import { richiediInterno } from "@/server/contesto";
import { beneDaId, cercaBeni, eUuid, parametriConti, type BeneBreve, type ParametriModulo } from "@/server/moduli/conti";
import { messaggioDa } from "@/server/moduli/azioni";
import { Avviso, Data, Importo, IntestazionePagina, Pila, Pulsante, parametro, type Parametri } from "@/ui";
import { MessaggioFlash } from "@/ui/server";
import { NomeImmobile } from "../../_parti/NomeImmobile";
import { testoNumero } from "../modulo";
import { NOMI_FONTI } from "../tipi";
import { CalcolatoreMaxVeloce, type ValoriMaxVeloce } from "../_parti/CalcolatoreMaxVeloce";
import { opzioniBeni, zonaDeiParametri } from "../valori";

export const metadata: Metadata = { title: "Max veloce" };

export default async function PaginaMaxVeloce({ searchParams }: { searchParams: Promise<Parametri> }) {
  const utente = await richiediInterno();
  const parametri = await searchParams;
  const beneId = parametro(parametri, "bene");
  const [bene, beni] = await Promise.all([beneId && eUuid(beneId) ? beneDaId(utente, beneId) : null, cercaBeni(utente, "", 1000)]);

  let parametriModulo: ParametriModulo | null = null;
  let problema: string | null = null;
  try {
    parametriModulo = await parametriConti(utente);
  } catch (errore) {
    problema = messaggioDa(errore);
  }

  // L'immobile dell'indirizzo deve esserci tra le scelte anche se non è tra i più recenti.
  const scelte: BeneBreve[] =
    bene && !beni.some((b) => b.id === bene.id) ? [{ id: bene.id, codice: bene.codice, nome: bene.nome, canale: bene.canale, calcoli: 0 }, ...beni] : beni;
  const iniziali: ValoriMaxVeloce = {
    bene: bene?.id ?? "",
    mq: testoNumero(bene?.mqCommerciali ?? null),
    zona: parametriModulo ? zonaDeiParametri(bene?.zona ?? null, parametriModulo.maxVeloce.uscitePerZona) : "",
    // All'asta di solito non c'è agenzia: si parte senza provvigione d'acquisto (si può cambiare).
    senza: bene?.canale === "asta",
  };

  return (
    <>
      <IntestazionePagina
        briciole={[{ etichetta: "Calcolo ROI", href: "/conti" }]}
        sopratitolo={bene ? <NomeImmobile beneId={bene.id} codice={bene.codice} nome={bene.nome} /> : undefined}
        titolo="Max veloce da annuncio"
        sottotitolo={
          bene && bene.offertaMax !== null ? (
            <>
              Oggi l&apos;immobile ha offerta max <Importo valore={bene.offertaMax} decimali={0} /> e prezzo limite{" "}
              <Importo valore={bene.prezzoLimite} decimali={0} />
              {bene.fonteMax ? `, ${NOMI_FONTI[bene.fonteMax]}` : ""}
              {bene.maxAggiornatoIl ? (
                <>
                  {" "}
                  (<Data valore={bene.maxAggiornatoIl} formato="breve" />)
                </>
              ) : null}
              .
            </>
          ) : (
            "Bastano mq e zona: è una stima prudente per scartare o tenere un annuncio. Prima di offrire serve il Calcolo ROI completo."
          )
        }
        azioni={
          <Pulsante href={bene ? `/conti/nuovo?bene=${bene.id}` : "/conti/nuovo"} variante="secondario">
            Calcolo ROI completo
          </Pulsante>
        }
      />
      <Pila spazio="sezioni">
        <MessaggioFlash parametri={parametri} />
        {beneId && !bene ? (
          <Avviso tipo="attenzione" titolo="Immobile non trovato">
            L&apos;immobile dell&apos;indirizzo non c&apos;è più o non si può vedere: scegline uno dall&apos;elenco prima di salvare.
          </Avviso>
        ) : null}
        {parametriModulo ? (
          <CalcolatoreMaxVeloce
            parametri={parametriModulo.maxVeloce}
            parametriEsempio={parametriModulo.esempio.maxVeloce}
            beni={opzioniBeni(scelte)}
            iniziali={iniziali}
          />
        ) : (
          <Avviso tipo="errore" titolo="Il max veloce non si può fare">
            {problema}
          </Avviso>
        )}
      </Pila>
    </>
  );
}
