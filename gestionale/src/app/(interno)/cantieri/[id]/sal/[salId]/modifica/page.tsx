// Correggere un SAL in bozza: l'impresa il suo (il numero resta quello, presenta_sal lo
// riconosce così), un interno quello di qualunque impresa. Un SAL presentato o approvato non si
// corregge; uno rimandato si riapre prima dalla sua pagina.
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { centesimi, sommaImporti } from "@/conti";
import { richiediUtente } from "@/server/contesto";
import { baseSal, leggiSal, vociSal } from "@/server/moduli/cantieri";
import { Avviso, Pulsante, type Parametri } from "@/ui";
import { MessaggioFlash } from "@/ui/server";
import { inCampo, righeSal } from "../../../../_lib/campi";
import { indirizzoCantiere } from "../../../../_lib/nomi";
import { apriCantiere, idDallIndirizzo, RUOLI_CANTIERI } from "../../../../_parti/accesso";
import { ModuloSal } from "../../../../_parti/ModuliSal";
import { Consulente } from "../../../../_parti/parti";
import { TestaParte } from "../../../../_parti/TestaCantiere";
import stili from "../../../../cantieri.module.css";

export const metadata: Metadata = { title: "Correggi il SAL" };

export default async function PaginaModificaSal({ params, searchParams }: { params: Promise<{ id: string; salId: string }>; searchParams: Promise<Parametri> }) {
  const utente = await richiediUtente({ ruoli: RUOLI_CANTIERI });
  const { id, salId } = await params;
  const parametri = await searchParams;
  const aperto = await apriCantiere(utente, id);
  const { cantiere: c, interno, impresa } = aperto;
  const sal = await leggiSal(utente, c.id, idDallIndirizzo(salId));
  if (!sal) notFound();
  // Lo corregge l'impresa del SAL o un interno: per gli altri la pagina non c'è.
  if (!interno && !(impresa && sal.impresa_id === utente.contattoId)) notFound();
  const pagina = `${indirizzoCantiere(c.id, "sal")}/${sal.id}`;
  const titolo = `SAL n. ${sal.numero} di ${sal.impresa_nome ?? "impresa"}`;

  if (sal.stato !== "bozza") {
    return (
      <>
        <TestaParte aperto={aperto} parte="sal" titolo={titolo} />
        <div className={stili.pagina}>
          <Avviso
            tipo="info"
            titolo="Questo SAL non è in bozza"
            azioni={
              <Pulsante href={pagina} variante="secondario">
                Apri il SAL
              </Pulsante>
            }
          >
            {sal.stato === "respinto"
              ? "È stato rimandato all'impresa: riaprilo dalla sua pagina, poi correggilo."
              : "Si corregge solo un SAL in bozza: presentato, lo decide il direttore dei lavori."}
          </Avviso>
        </div>
      </>
    );
  }

  const [base, voci] = await Promise.all([baseSal(utente, c.id, sal.impresa_id, sal.id), vociSal(utente, c.id, sal.id)]);
  // Il totale si riscrive solo se era diverso dalla somma delle voci.
  const diverso = centesimi(sal.importo - sommaImporti(voci.map((v) => v.importo))) !== 0;

  return (
    <>
      <TestaParte aperto={aperto} parte="sal" titolo={`Correggi il ${titolo}`} />
      <div className={stili.pagina}>
        <MessaggioFlash parametri={parametri} />
        <ModuloSal
          cantiereId={c.id}
          salId={sal.id}
          interno={interno}
          impresa={{ id: sal.impresa_id, nome: sal.impresa_nome ?? "impresa" }}
          numeroFisso={!interno}
          iniziali={{
            numero: String(sal.numero),
            data: sal.data,
            periodoDal: sal.periodo_dal ?? "",
            periodoAl: sal.periodo_al ?? "",
            importo: diverso ? inCampo(sal.importo) : "",
            ritenuta: inCampo(sal.ritenuta),
            note: sal.note ?? "",
          }}
          righe={righeSal(base, voci)}
          annulla={pagina}
        />
        <Consulente />
      </div>
    </>
  );
}
