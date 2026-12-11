// Modifica di un'offerta in bozza: data, validità, budget lavori e note per il cliente. Un'offerta
// già mandata non si cambia: resta com'era, e dalla scheda si può riportare in bozza.
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { richiediInterno } from "@/server/contesto";
import { schedaOfferta } from "@/server/moduli/renovation";
import { Avviso, IntestazionePagina, Pulsante } from "@/ui";
import { testoImporto } from "../../../valori";
import { ModuloOfferta } from "../../ModuloOfferta";
import stili from "../../../renovation.module.css";

export const metadata: Metadata = { title: "Modifica offerta Renovation" };

export default async function PaginaModificaOfferta({ params }: { params: Promise<{ id: string }> }) {
  const utente = await richiediInterno();
  const { id } = await params;
  const scheda = await schedaOfferta(utente, id);
  if (!scheda) notFound();
  const { offerta: o } = scheda;
  const base = `/renovation/offerte/${o.id}`;

  return (
    <>
      <IntestazionePagina
        briciole={[
          { etichetta: "Offerte Renovation", href: "/renovation/offerte" },
          { etichetta: `Offerta ${o.numero}`, href: base },
        ]}
        titolo={`Modifica l'offerta ${o.numero}`}
        sottotitolo={`Per ${o.cliente_nome}`}
      />
      <div className={stili.pagina}>
        {o.stato === "bozza" ? (
          <ModuloOfferta
            offertaId={o.id}
            numero={o.numero}
            iniziali={{ data: o.data, validaFino: o.valida_fino ?? "", budgetLavori: testoImporto(o.budget_lavori), note: o.note ?? "" }}
            annulla={base}
          />
        ) : (
          <Avviso
            tipo="info"
            titolo="Questa offerta non è più in bozza"
            azioni={
              <Pulsante href={base} variante="secondario">
                Torna all&apos;offerta
              </Pulsante>
            }
          >
            Quello che è stato mandato al cliente resta com&apos;era. Per cambiarla, dalla scheda riportala in bozza (se è inviata) o prepara un&apos;offerta nuova.
          </Avviso>
        )}
      </div>
    </>
  );
}
