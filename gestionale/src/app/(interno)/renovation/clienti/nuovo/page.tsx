// Nuovo cliente Renovation: una persona già in rubrica (prende la categoria «cliente») o una nuova,
// con la scheda di trattativa. Da qui partono offerte e incarichi.
import type { Metadata } from "next";
import { adesso, dataIso } from "@/lib/formato";
import { richiediInterno } from "@/server/contesto";
import { opzioniCliente } from "@/server/moduli/renovation";
import { IntestazionePagina, type GruppoOpzioni, type Opzione } from "@/ui";
import { ModuloCliente } from "../ModuloCliente";
import stili from "../../renovation.module.css";

export const metadata: Metadata = { title: "Nuovo cliente Renovation" };

export default async function PaginaNuovoCliente() {
  const utente = await richiediInterno();
  const opzioni = await opzioniCliente(utente);
  const clienti = opzioni.persone.filter((p) => p.cliente).map((p): Opzione => ({ valore: p.id, etichetta: p.nome }));
  const altri = opzioni.persone.filter((p) => !p.cliente).map((p): Opzione => ({ valore: p.id, etichetta: p.nome }));
  const persone: GruppoOpzioni[] = [
    ...(clienti.length > 0 ? [{ gruppo: "Con la categoria «cliente»", opzioni: clienti }] : []),
    ...(altri.length > 0 ? [{ gruppo: "Altre persone in rubrica", opzioni: altri }] : []),
  ];

  return (
    <>
      <IntestazionePagina
        briciole={[{ etichetta: "Clienti Renovation", href: "/renovation" }]}
        titolo="Nuovo cliente"
        sottotitolo="Dal primo contatto: chi è, come ci ha conosciuti, che cosa cerca e qual è il prossimo passo."
      />
      <div className={stili.pagina}>
        <ModuloCliente
          persone={persone}
          partner={opzioni.partner.map((p) => ({ valore: p.id, etichetta: p.nome }))}
          iniziali={{ primoContatto: dataIso(adesso()), stato: "nuovo" }}
          annulla="/renovation"
        />
      </div>
    </>
  );
}
