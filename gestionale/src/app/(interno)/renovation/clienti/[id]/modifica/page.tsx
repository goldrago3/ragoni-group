// Modifica della scheda di trattativa di un cliente. I recapiti (telefono, email, LinkedIn) stanno
// in rubrica e si cambiano lì: così sono uguali in tutto il gestionale.
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { richiediInterno } from "@/server/contesto";
import { opzioniCliente, schedaCliente } from "@/server/moduli/renovation";
import { IntestazionePagina, type Opzione } from "@/ui";
import { ModuloCliente } from "../../ModuloCliente";
import { testoImporto } from "../../../valori";
import stili from "../../../renovation.module.css";

export const metadata: Metadata = { title: "Modifica cliente Renovation" };

export default async function PaginaModificaCliente({ params }: { params: Promise<{ id: string }> }) {
  const utente = await richiediInterno();
  const { id } = await params;
  const [scheda, opzioni] = await Promise.all([schedaCliente(utente, id), opzioniCliente(utente)]);
  if (!scheda) notFound();
  const c = scheda.cliente;
  const partner: Opzione[] = opzioni.partner.map((p) => ({ valore: p.id, etichetta: p.nome }));
  // Il partner di adesso resta tra le scelte anche se in rubrica non ha più la categoria.
  if (c.partner_id && !partner.some((p) => p.valore === c.partner_id)) partner.unshift({ valore: c.partner_id, etichetta: c.partner_nome ?? "Partner di adesso" });
  const base = `/renovation/clienti/${c.id}`;

  return (
    <>
      <IntestazionePagina
        briciole={[
          { etichetta: "Clienti Renovation", href: "/renovation" },
          { etichetta: c.nome, href: base },
        ]}
        titolo="Modifica la scheda"
        sottotitolo={c.nome}
      />
      <div className={stili.pagina}>
        <ModuloCliente
          clienteId={c.id}
          persone={[]}
          partner={partner}
          persona={{ nome: c.nome, rubrica: `/rubrica/${c.contatto_id}/modifica` }}
          iniziali={{
            primoContatto: c.primo_contatto,
            comeCiHaConosciuti: c.come_ci_ha_conosciuti ?? "",
            partnerId: c.partner_id ?? "",
            profilo: c.profilo ?? "",
            cosaCerca: c.cosa_cerca ?? "",
            zona: c.zona ?? "",
            budget: testoImporto(c.budget),
            servizio: c.servizio ?? "",
            stato: c.stato,
            prossimoPasso: c.prossimo_passo ?? "",
            quando: c.quando ?? "",
            note: c.note ?? "",
          }}
          annulla={base}
        />
      </div>
    </>
  );
}
