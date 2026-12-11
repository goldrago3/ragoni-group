// Modifica di un incarico in bozza o attivo: firma, fee, cantiere, contratto e note per il cliente.
// Concluso o annullato non si cambia: dalla scheda si riapre.
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { richiediInterno } from "@/server/contesto";
import { schedaIncarico } from "@/server/moduli/renovation";
import { Avviso, IntestazionePagina, Pulsante, type GruppoOpzioni, type Opzione } from "@/ui";
import { NOMI_SERVIZI, testoImporto } from "../../../valori";
import { ModuloIncarico } from "../../ModuloIncarico";
import stili from "../../../renovation.module.css";

export const metadata: Metadata = { title: "Modifica incarico Renovation" };

export default async function PaginaModificaIncarico({ params }: { params: Promise<{ id: string }> }) {
  const utente = await richiediInterno();
  const { id } = await params;
  const scheda = await schedaIncarico(utente, id);
  if (!scheda) notFound();
  const { incarico: i, cantieri, documenti } = scheda;
  const base = `/renovation/incarichi/${i.id}`;
  const modificabile = i.stato === "bozza" || i.stato === "attivo";
  const contratti = documenti.filter((d) => d.tipo === "contratto").map((d): Opzione => ({ valore: d.id, etichetta: d.nome }));
  const altri = documenti.filter((d) => d.tipo !== "contratto").map((d): Opzione => ({ valore: d.id, etichetta: d.nome }));
  const gruppiDocumenti: GruppoOpzioni[] = [
    ...(contratti.length > 0 ? [{ gruppo: "Contratti", opzioni: contratti }] : []),
    ...(altri.length > 0 ? [{ gruppo: "Altri documenti", opzioni: altri }] : []),
  ];

  return (
    <>
      <IntestazionePagina
        briciole={[
          { etichetta: "Incarichi Renovation", href: "/renovation/incarichi" },
          { etichetta: `${NOMI_SERVIZI[i.servizio]} per ${i.cliente_nome}`, href: base },
        ]}
        titolo="Modifica l'incarico"
        sottotitolo={`${NOMI_SERVIZI[i.servizio]} per ${i.cliente_nome}`}
      />
      <div className={stili.pagina}>
        {modificabile ? (
          <ModuloIncarico
            incaricoId={i.id}
            servizio={i.servizio}
            firmato={i.stato !== "bozza"}
            cantieri={cantieri.map((c) => ({ valore: c.id, etichetta: `${c.codice} · ${c.nome}` }))}
            documenti={gruppiDocumenti}
            iniziali={{
              dataFirma: i.data_firma ?? "",
              budgetLavori: testoImporto(i.budget_lavori),
              prezzoVendita: testoImporto(i.prezzo_vendita),
              scomputo: testoImporto(i.scomputo),
              feeConcordata: testoImporto(i.fee_concordata),
              cantiereId: i.cantiere_id ?? "",
              contrattoId: i.contratto_id ?? "",
              note: i.note ?? "",
            }}
            annulla={base}
          />
        ) : (
          <Avviso
            tipo="info"
            titolo="Questo incarico è chiuso"
            azioni={
              <Pulsante href={base} variante="secondario">
                Torna all&apos;incarico
              </Pulsante>
            }
          >
            Un incarico concluso o annullato non si cambia: dalla scheda si riapre, poi si modifica.
          </Avviso>
        )}
      </div>
    </>
  );
}
