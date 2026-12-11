// Una tranche in più per un incarico in bozza o attivo: prende il numero dopo l'ultima. Se le
// tranche non coprono ancora la fee concordata, l'importo proposto è quello che manca.
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { richiediInterno } from "@/server/contesto";
import { schedaIncarico } from "@/server/moduli/renovation";
import { Avviso, Importo, IntestazionePagina, Pulsante } from "@/ui";
import { riepilogoTranche } from "../../../../_lib/conti";
import { MASSIMO_TRANCHE, NOMI_SERVIZI, testoImporto } from "../../../../valori";
import { ModuloTranche } from "../../../ModuloTranche";
import stili from "../../../../renovation.module.css";

export const metadata: Metadata = { title: "Nuova tranche" };

export default async function PaginaNuovaTranche({ params }: { params: Promise<{ id: string }> }) {
  const utente = await richiediInterno();
  const { id } = await params;
  const scheda = await schedaIncarico(utente, id);
  if (!scheda) notFound();
  const { incarico: i, tranche } = scheda;
  const base = `/renovation/incarichi/${i.id}`;
  const riepilogo = riepilogoTranche(tranche, i.fee_concordata);
  const manca = riepilogo.differenza !== null && riepilogo.differenza > 0 ? riepilogo.differenza : null;
  const blocco =
    i.stato === "concluso" || i.stato === "annullato"
      ? "L'incarico è chiuso: dalla scheda si riapre, poi si aggiungono tranche."
      : tranche.length >= MASSIMO_TRANCHE
        ? `L'incarico ha già ${MASSIMO_TRANCHE} tranche, il massimo.`
        : null;

  return (
    <>
      <IntestazionePagina
        briciole={[
          { etichetta: "Incarichi Renovation", href: "/renovation/incarichi" },
          { etichetta: `${NOMI_SERVIZI[i.servizio]} per ${i.cliente_nome}`, href: base },
        ]}
        titolo="Nuova tranche"
        sottotitolo={
          <>
            Fee concordata: <Importo valore={i.fee_concordata} />; tranche già scritte: <Importo valore={riepilogo.totale} />.
          </>
        }
      />
      <div className={stili.pagina}>
        {blocco ? (
          <Avviso
            tipo="info"
            titolo="Non si aggiungono tranche"
            azioni={
              <Pulsante href={`${base}#tranche`} variante="secondario">
                Torna all&apos;incarico
              </Pulsante>
            }
          >
            {blocco}
          </Avviso>
        ) : (
          <ModuloTranche
            incaricoId={i.id}
            iniziali={{ descrizione: "", importo: testoImporto(manca), scadenza: "" }}
            annulla={`${base}#tranche`}
          />
        )}
      </div>
    </>
  );
}
