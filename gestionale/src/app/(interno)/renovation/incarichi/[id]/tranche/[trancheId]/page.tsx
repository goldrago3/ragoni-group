// Correggere una tranche: descrizione, importo (solo se ancora da fatturare) e scadenza. Da qui si
// cancella una tranche ancora da fatturare, dopo la conferma.
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { richiediInterno } from "@/server/contesto";
import { schedaTranche } from "@/server/moduli/renovation";
import { Avviso, Dialogo, IntestazionePagina, Pulsante } from "@/ui";
import { eliminaTrancheAzione } from "../../../../azioni";
import { EtichettaTranche } from "../../../../parti";
import { testoImporto } from "../../../../valori";
import { ModuloTranche } from "../../../ModuloTranche";
import stili from "../../../../renovation.module.css";

export const metadata: Metadata = { title: "Tranche" };

export default async function PaginaTranche({ params }: { params: Promise<{ id: string; trancheId: string }> }) {
  const utente = await richiediInterno();
  const { id, trancheId } = await params;
  const scheda = await schedaTranche(utente, trancheId);
  if (!scheda || scheda.incaricoId !== id) notFound();
  const { tranche: t, statoIncarico, clienteNome } = scheda;
  const base = `/renovation/incarichi/${id}`;
  const modificabile = statoIncarico === "bozza" || statoIncarico === "attivo";

  return (
    <>
      <IntestazionePagina
        briciole={[
          { etichetta: "Incarichi Renovation", href: "/renovation/incarichi" },
          { etichetta: `Incarico di ${clienteNome}`, href: base },
        ]}
        sopratitolo={<EtichettaTranche stato={t.stato} />}
        titolo={`Tranche ${t.numero}`}
        sottotitolo={t.descrizione}
        azioni={
          modificabile && t.stato === "da_fatturare" ? (
            <Dialogo
              titolo={`Cancellare la tranche ${t.numero}?`}
              descrizione="Le altre tengono il loro numero. Dopo, controlla che le tranche sommino alla fee concordata."
              apri={{ etichetta: "Cancella", variante: "pericolo", dimensione: "piccolo" }}
              azioni={
                <Pulsante type="submit" form="modulo-elimina-tranche" variante="pericolo">
                  Cancella la tranche
                </Pulsante>
              }
            >
              <form id="modulo-elimina-tranche" action={eliminaTrancheAzione}>
                <input type="hidden" name="id" value={t.id} />
                <input type="hidden" name="incaricoId" value={id} />
                <p>Si cancella solo una tranche ancora da fatturare.</p>
              </form>
            </Dialogo>
          ) : undefined
        }
      />
      <div className={stili.pagina}>
        {modificabile ? (
          <ModuloTranche
            incaricoId={id}
            trancheId={t.id}
            importoBloccato={t.stato !== "da_fatturare"}
            iniziali={{ descrizione: t.descrizione, importo: testoImporto(t.importo), scadenza: t.scadenza ?? "" }}
            annulla={`${base}#tranche`}
          />
        ) : (
          <Avviso
            tipo="info"
            titolo="L'incarico è chiuso"
            azioni={
              <Pulsante href={`${base}#tranche`} variante="secondario">
                Torna all&apos;incarico
              </Pulsante>
            }
          >
            Le tranche di un incarico concluso o annullato non si cambiano: dalla scheda si riapre.
          </Avviso>
        )}
      </div>
    </>
  );
}
